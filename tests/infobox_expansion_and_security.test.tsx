import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: vi.fn(function () {
    return { setCustomParameters: vi.fn() };
  }),
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocs: vi.fn(async () => ({ forEach: () => {} })),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import { BUILTIN_MEDIAWIKI_TEMPLATES } from '../src/data/defaultTemplates';
import { clientParsoid } from '../src/services/parsoid';
import { templateService } from '../src/services/templateService';
import { parsoidService } from '../server/services/parsoid';
import {
  isSafeWikiHref,
  sanitizeWikiHtml,
} from '../src/utils/htmlSanitizer';
import { wrapExternalUrl } from '../src/utils/urlHelper';
import { expandWikidotSyntax } from '../src/utils/wikidotSyntax';
import { ArticleViewer } from '../src/components/ArticleViewer';
import { createExpressApp } from '../server/app';

describe('NMW.C.C.214815.7EA — Implementação de novos infoboxes ainda não cadastrados', () => {
  const expectedNewInfoboxIds = [
    'tpl-infocaixa-monumento',
    'tpl-infocaixa-estrela',
    'tpl-infocaixa-galaxia',
    'tpl-infocaixa-medicamento',
    'tpl-infocaixa-orgao-publico',
    'tpl-infocaixa-tratado',
    'tpl-infocaixa-legislacao',
    'tpl-infocaixa-site',
    'tpl-infocaixa-sistema-operacional',
    'tpl-infocaixa-podcast',
    'tpl-infocaixa-peca-teatral',
    'tpl-infocaixa-sitio-arqueologico',
    'tpl-infocaixa-esporte',
    'tpl-infocaixa-farol',
    'tpl-infocaixa-castelo',
    'tpl-infocaixa-ecossistema',
  ];

  it('cadastra todos os 16 novos infoboxes na categoria infocaixa em BUILTIN_MEDIAWIKI_TEMPLATES', () => {
    const byId = new Map(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => [t.id, t]));
    for (const id of expectedNewInfoboxIds) {
      const tpl = byId.get(id);
      expect(tpl, `Esperado infobox ${id} cadastrado`).toBeDefined();
      expect(tpl?.category).toBe('infocaixa');
      expect((tpl?.params?.length || 0)).toBeGreaterThanOrEqual(4);
      expect(tpl?.exampleWikitext).toContain('{{');
    }
  });

  it('renderiza os novos infoboxes com aliases em PT e EN e etiquetas traduzidas via ClientParsoidService', () => {
    const cases: Array<{ wikitext: string; expectedTokens: string[] }> = [
      {
        wikitext: '{{Info/Monumento|nome=Cristo Redentor|localização=Rio de Janeiro|altura=38 m|arquiteto=Paul Landowski}}',
        expectedTokens: ['Cristo Redentor', 'Rio de Janeiro', '38 m', 'Paul Landowski'],
      },
      {
        wikitext: '{{Infobox star|nome=Sírius|constelação=Canis Major|tipo_espectral=A1V|distância=8,6 anos-luz}}',
        expectedTokens: ['Sírius', 'Canis Major', 'A1V', '8,6 anos-luz', 'Constelação', 'Tipo espectral'],
      },
      {
        wikitext: '{{Infocaixa galáxia|nome=Via Láctea|tipo=Espiral barrada|constelação=Sagitário|diâmetro=105.700 anos-luz}}',
        expectedTokens: ['Via Láctea', 'Espiral barrada', 'Diâmetro'],
      },
      {
        wikitext: '{{Drugbox|nome=Dipirona|fórmula=C13H16N3NaO4S|vias=Oral e intravenosa|atccode=N02BB02}}',
        expectedTokens: ['Dipirona', 'C13H16N3NaO4S', 'Código ATC', 'Vias de administração'],
      },
      {
        wikitext: '{{Infocaixa órgão público|nome=ANVISA|sigla=ANVISA|jurisdição=Brasil|sede=Brasília}}',
        expectedTokens: ['ANVISA', 'Jurisdição', 'Brasília'],
      },
      {
        wikitext: '{{Infobox treaty|nome=Acordo de Paris|assinatura=12 de dezembro de 2015|vigor=4 de novembro de 2016|signatários=195 partes}}',
        expectedTokens: ['Acordo de Paris', 'Entrada em vigor', 'Signatários'],
      },
      {
        wikitext: '{{Info/Lei|nome=LGPD|número=Lei nº 13.709/2018|aprovação=14 de agosto de 2018|status=Em vigor}}',
        expectedTokens: ['LGPD', 'Número', 'Promulgação'],
      },
      {
        wikitext: '{{Infobox website|nome=NotMediaWiki|tipo=Enciclopédia colaborativa|lançamento=2025|url=https://wazzimagiygg.com}}',
        expectedTokens: ['NotMediaWiki', 'Enciclopédia colaborativa', 'wazzimagiygg.com'],
      },
      {
        wikitext: '{{Infobox OS|nome=Debian|desenvolvedor=Projeto Debian|núcleo=Linux|licença=GPL / DFSG}}',
        expectedTokens: ['Debian', 'Núcleo', 'Linux'],
      },
      {
        wikitext: '{{Info/Podcast|nome=Ciência em Pauta|apresentador=Equipe Editorial|gênero=Divulgação científica|episódios=120}}',
        expectedTokens: ['Ciência em Pauta', 'Apresentador', 'Episódios'],
      },
      {
        wikitext: '{{Infocaixa peça teatral|nome=Auto da Compadecida|autor=Ariano Suassuna|estreia=1956|gênero=Comédia dramática}}',
        expectedTokens: ['Auto da Compadecida', 'Ariano Suassuna', 'Estreia'],
      },
      {
        wikitext: '{{Infocaixa sítio arqueológico|nome=Serra da Capivara|localização=Piauí|escavações=Niède Guidon|patrimônio=UNESCO}}',
        expectedTokens: ['Serra da Capivara', 'Escavações', 'Patrimônio'],
      },
      {
        wikitext: '{{Infobox sport|nome=Capoeira|federação=CBC|jogadores=Individual ou roda|contato=Semiprofissional}}',
        expectedTokens: ['Capoeira', 'Federação'],
      },
      {
        wikitext: '{{Info/Farol|nome=Farol da Barra|altura=22 m|alcance=38 milhas náuticas|construção=1698}}',
        expectedTokens: ['Farol da Barra', 'Alcance luminoso'],
      },
      {
        wikitext: '{{Infobox castle|nome=Castelo de Guimarães|tipo=Medieval|localização=Guimarães|construção=Século X}}',
        expectedTokens: ['Castelo de Guimarães', 'Medieval'],
      },
      {
        wikitext: '{{Infocaixa ecossistema|nome=Pantanal|bioma=Áreas úmidas|biodiversidade=Muito alta|clima=Tropical}}',
        expectedTokens: ['Pantanal', 'Biodiversidade'],
      },
    ];

    for (const item of cases) {
      const parsed = clientParsoid.parse(item.wikitext, 'Teste_Infobox');
      for (const token of item.expectedTokens) {
        expect(parsed.html).toContain(token);
      }
      expect(parsed.html).toContain('infobox');
    }
  });

  it('emite diagnóstico de parâmetro ausente quando nome obrigatório não é informado e escapa XSS em campos de infobox', () => {
    const expandedMissing = templateService.expandTemplates('{{Infocaixa monumento|localização=Ouro Preto}}', {
      pageTitle: 'Ouro Preto',
    });
    expect(
      expandedMissing.diagnostics.some(
        d => d.type === 'missing_required_param' && d.missingParams?.includes('nome')
      )
    ).toBe(true);

    const parsedXss = clientParsoid.parse(
      '{{Infocaixa monumento|nome=<script>alert(1)</script>Obelisco|localização=<img src=x onerror=alert(2)>São Paulo}}',
      'XSS_Infobox_Test'
    );
    expect(parsedXss.html).not.toContain('<script>');
    expect(parsedXss.html).not.toContain('<img ');
    expect(parsedXss.html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(parsedXss.html).toContain('Obelisco');
    expect(parsedXss.html).toContain('São Paulo');
  });
});

describe('NMW.C.C.2148.7EA — Amadurecimento na segurança da Wiki', () => {
  it('sanitiza HTML perigoso preservando conteúdo editorial e forçando noopener noreferrer', () => {
    const dirty = [
      '<h2>Título Seguro</h2>',
      '<p class="editorial">Texto válido</p>',
      '<script>alert("xss")</script>',
      '<scr<script>ipt>alert(2)</script>',
      '<img src="https://example.com/a.png" onerror="fetch(\'https://evil.example\')" />',
      '<svg onload="alert(3)"><circle /></svg>',
      '<iframe src="https://evil.example" srcdoc="<script>alert(4)</script>"></iframe>',
      '<a href="JaVa&#x09;ScRiPt:alert(5)" target="_blank">Link Malicioso</a>',
      '<a href="https://wazzimagiygg.com" target="_blank">Link Seguro</a>',
      '<div style="color:red;background:url(javascript:alert(6))">Bloco</div>',
    ].join('');

    const clean = sanitizeWikiHtml(dirty);
    expect(clean).toContain('<h2>Título Seguro</h2>');
    expect(clean).toContain('<p class="editorial">Texto válido</p>');
    expect(clean).not.toMatch(/<script/i);
    expect(clean).not.toMatch(/<iframe/i);
    expect(clean).not.toMatch(/<svg/i);
    expect(clean).not.toMatch(/onerror\s*=/i);
    expect(clean).not.toMatch(/onload\s*=/i);
    expect(clean).not.toMatch(/srcdoc\s*=/i);
    expect(clean).not.toMatch(/javascript:/i);
    expect(clean).toContain('href="#" target="_blank" rel="noopener noreferrer"');
    expect(clean).toContain('href="https://wazzimagiygg.com" target="_blank" rel="noopener noreferrer"');
  });

  it('bloqueia esquemas perigosos ofuscados em wrapExternalUrl e isSafeWikiHref', () => {
    expect(isSafeWikiHref('https://wazzimagiygg.com/wiki')).toBe(true);
    expect(isSafeWikiHref('/#/wiki/MediaWiki')).toBe(true);
    expect(isSafeWikiHref('javascript:alert(1)')).toBe(false);
    expect(isSafeWikiHref('  JaVa\tScRiPt:alert(1)')).toBe(false);
    expect(isSafeWikiHref('java&#x0a;script:alert(1)')).toBe(false);
    expect(isSafeWikiHref('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeWikiHref('data:text/html,<script>alert(1)</script>')).toBe(false);

    expect(wrapExternalUrl('JaVa\tScRiPt:alert(1)')).toBe('#');
    expect(wrapExternalUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe('#');
    expect(wrapExternalUrl('//evil.example/payload')).not.toBe('//evil.example/payload');
    expect(wrapExternalUrl('/wiki/MediaWiki')).toBe('/wiki/MediaWiki');
    expect(wrapExternalUrl('https://wazzimagiygg.com')).toBe('https://wazzimagiygg.com');
  });

  it('neutraliza XSS em sintaxe Wikidot, Parsoid servidor/cliente e ArticleViewer', () => {
    const wikidotHtml = expandWikidotSyntax(
      '[[size 999px;background:url(javascript:alert(1))]]Texto[[/size]] [[collapsible show="<img src=x onerror=alert(1)>Abrir"]]Corpo <script>alert(2)</script>[[/collapsible]]'
    );
    expect(wikidotHtml).not.toContain('<script>');
    expect(wikidotHtml).not.toContain('<img ');
    expect(wikidotHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(wikidotHtml).not.toContain('javascript:');

    const serverParsed = parsoidService.parse(
      `{{Infobox software\n| nome = <img src="x" onerror="alert(1)" />SafeApp\n| site = <a href="javascript:alert(2)">Clique</a>\n}}`,
      'Server_XSS_Test'
    );
    expect(serverParsed.html).not.toContain('<img ');
    expect(serverParsed.html).not.toContain('<a href="javascript:');
    expect(serverParsed.html).toContain('&lt;img src="x" onerror="alert(1)" /&gt;SafeApp');
    expect(serverParsed.html).toContain('SafeApp');

    const viewerHtml = renderToStaticMarkup(
      <ArticleViewer
        title="XSS_Viewer_Test"
        wikitext={'Conteúdo seguro <a href="javascript:alert(1)">Link Ruim</a> <script>alert(9)</script>'}
      />
    );
    expect(viewerHtml).not.toContain('<script>');
    expect(viewerHtml).not.toContain('javascript:alert');
    expect(viewerHtml).toContain('href="#"');
    expect(viewerHtml).toContain('Conteúdo seguro');
  });

  it('aplica cabeçalhos HTTP de segurança e política CORS estrita sem quebrar o preview do AI Studio', async () => {
    const app = createExpressApp();

    const okRes = await request(app)
      .get('/health')
      .set('Origin', 'https://core.wazzimagiygg.com');
    expect(okRes.status).toBe(200);
    expect(okRes.headers['access-control-allow-origin']).toBe('https://core.wazzimagiygg.com');
    expect(okRes.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(okRes.headers['permissions-policy']).toContain('camera=()');
    expect(okRes.headers['x-permitted-cross-domain-policies']).toBe('none');
    expect(okRes.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
    expect(okRes.headers['x-frame-options']).toBeUndefined();
    expect(okRes.headers['content-security-policy']).toContain('https://aistudio.google.com');

    const evilRes = await request(app)
      .get('/health')
      .set('Origin', 'https://wazzimagiygg.com.evil-attacker.example');
    expect(evilRes.status).toBe(200);
    expect(evilRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('impõe RBAC e autenticação nas rotas sensíveis de bots, valida payloads e protege /auth/users', async () => {
    const app = createExpressApp();

    // Rotas críticas de bot devem rejeitar anônimos e editores comuns
    const unauthRevert = await request(app)
      .post('/api/v1/bots/auto-revert')
      .send({ articleSlug: 'MediaWiki' });
    expect(unauthRevert.status).toBe(401);

    const editorRevert = await request(app)
      .post('/api/v1/bots/auto-revert')
      .set('Authorization', 'Bearer test-token-editor-plain:editor@example.com')
      .send({ articleSlug: 'MediaWiki' });
    expect(editorRevert.status).toBe(403);

    const unauthScan = await request(app)
      .post('/api/v1/bots/scan')
      .send({ selectedBots: ['citation_bot'] });
    expect(unauthScan.status).toBe(401);

    const unauthCitations = await request(app)
      .post('/api/v1/bots/verify-citations')
      .send({ title: 'Teste', wikitext: 'Texto qualquer' });
    expect(unauthCitations.status).toBe(401);

    const editorBotUsers = await request(app)
      .post('/api/v1/bots/users')
      .set('Authorization', 'Bearer test-token-editor-plain:editor@example.com')
      .send({ id: 'bot-x', username: 'BotX' });
    expect(editorBotUsers.status).toBe(403);

    const editorAudits = await request(app)
      .get('/api/v1/bots/user-audits')
      .set('Authorization', 'Bearer test-token-editor-plain:editor@example.com');
    expect(editorAudits.status).toBe(403);

    // /parsoid/tokenize deve validar limite máximo de payload
    const hugeTokenize = await request(app)
      .post('/api/v1/parsoid/tokenize')
      .send({ wikitext: 'a'.repeat(200010) });
    expect(hugeTokenize.status).toBe(400);

    // /auth/users/upsert não deve permitir sobrescrever conta existente sem autenticação nem reivindicar e-mail superadmin
    const spoofSuperAdmin = await request(app)
      .post('/api/v1/auth/users/upsert')
      .send({
        id: `spoof-uid-${Date.now()}`,
        username: 'Impostor',
        email: 'pedrohenriquecardonaperes@gmail.com',
      });
    expect(spoofSuperAdmin.status).toBe(403);

    const uniqueId = `upsert-guard-${Date.now()}`;
    const firstCreate = await request(app)
      .post('/api/v1/auth/users/upsert')
      .send({
        id: uniqueId,
        username: 'ContaOriginal',
        email: 'original@example.com',
      });
    expect(firstCreate.status).toBe(200);

    const hijackAttempt = await request(app)
      .post('/api/v1/auth/users/upsert')
      .send({
        id: uniqueId,
        username: 'ContaSequestrada',
      });
    expect(hijackAttempt.status).toBe(401);

    // GET /auth/users não expõe e-mails para chamadas anônimas
    const publicUsers = await request(app).get('/api/v1/auth/users');
    expect(publicUsers.status).toBe(200);
    expect(Array.isArray(publicUsers.body.users)).toBe(true);
    expect(publicUsers.body.users.every((u: any) => u.email === undefined)).toBe(true);
  });
});

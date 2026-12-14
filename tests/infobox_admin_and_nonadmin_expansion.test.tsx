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
import { templateService } from '../src/services/templateService';
import { clientParsoid } from '../src/services/parsoid';

const NEW_ADMIN_INFOBOX_IDS = [
  'tpl-infocaixa-politica-wiki',
  'tpl-infocaixa-grupo-usuarios',
  'tpl-infocaixa-caso-arbitragem',
  'tpl-infocaixa-processo-eliminacao',
  'tpl-infocaixa-protecao-pagina',
  'tpl-infocaixa-registro-bloqueio',
  'tpl-infocaixa-bot-wiki',
  'tpl-infocaixa-filtro-abuso',
  'tpl-infocaixa-auditoria-checkuser',
  'tpl-infocaixa-candidatura-admin',
];

const NEW_NON_ADMIN_INFOBOX_IDS = [
  'tpl-infocaixa-artista-visual',
  'tpl-infocaixa-personagem',
  'tpl-infocaixa-divisao-adm',
  'tpl-infocaixa-entidade-civil',
  'tpl-infocaixa-obra-arte',
  'tpl-infocaixa-instrumento',
  'tpl-infocaixa-hardware',
  'tpl-infocaixa-protocolo',
  'tpl-infocaixa-algoritmo',
  'tpl-infocaixa-formato-arquivo',
  'tpl-infocaixa-religiao',
  'tpl-infocaixa-filosofo',
  'tpl-infocaixa-anatomia',
  'tpl-infocaixa-periodo-geologico',
];

describe('Expansion: 24 Administrative & Non-Administrative Infobox Templates', () => {
  it('registers all 10 administrative infoboxes and 14 non-administrative infoboxes with unique IDs and valid schemas', () => {
    const ids = BUILTIN_MEDIAWIKI_TEMPLATES.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);

    const byId = new Map(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => [t.id, t]));
    const adminTemplates = BUILTIN_MEDIAWIKI_TEMPLATES.filter(t => t.category === 'administracao');
    expect(adminTemplates.length).toBe(127);

    for (const id of NEW_ADMIN_INFOBOX_IDS) {
      const tpl = byId.get(id);
      expect(tpl).toBeDefined();
      expect(tpl?.category).toBe('administracao');
      expect(tpl?.kind).toBe('block');
      expect(tpl?.exampleWikitext.trim().length).toBeGreaterThan(0);
      expect(tpl?.params.length).toBeGreaterThan(0);
    }

    for (const id of NEW_NON_ADMIN_INFOBOX_IDS) {
      const tpl = byId.get(id);
      expect(tpl).toBeDefined();
      expect(tpl?.category).toBe('infocaixa');
      expect(tpl?.kind).toBe('block');
      expect(tpl?.exampleWikitext.trim().length).toBeGreaterThan(0);
      expect(tpl?.params.length).toBeGreaterThan(0);
    }
  });

  it('renders exampleWikitext and PT/EN Info/* and Infobox/* aliases cleanly for all 24 infoboxes', () => {
    const byId = new Map(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => [t.id, t]));
    const allNewIds = [...NEW_ADMIN_INFOBOX_IDS, ...NEW_NON_ADMIN_INFOBOX_IDS];

    for (const id of allNewIds) {
      const tpl = byId.get(id)!;
      const res = clientParsoid.parse(tpl.exampleWikitext, 'Artigo Infobox Teste');
      expect(res.missingTemplates).toEqual([]);
      expect(res.html).toContain('<aside class="wiki-template infobox');
      expect(res.html).toContain(`data-template="${tpl.name}"`);
      expect(res.html).not.toContain('border-l-4');
    }

    const aliasWikitext = [
      '{{Infobox policy|nome=Política Editorial|tipo=Política oficial|escopo=Geral|status=Em vigor|atalho=WP:PE}}',
      '{{Info/Grupo de usuários|nome=Burocratas|nível=Local|concessão=Stewards|permissões=Nomear administradores}}',
      '{{Infobox arbitration case|nome=Caso 2026-10|código=ARB-10|partes=EditorA × EditorB|status=Concluído}}',
      '{{Info/Eliminação|nome=PE: Verbete X|modalidade=Consenso|regra=WP:N|desfecho=Mantido}}',
      '{{Infobox page protection|nome=Artigo Destaque|nível=Semiproteção|escopo=Edição|validade=30 dias}}',
      '{{Info/Bloqueio|nome=Registro #99|alvo=ContaSpam|duração=Indefinido|motivo=Spam automatizado}}',
      '{{Infobox bot|nome=CatBot|operador=DevWiki|linguagem=TypeScript|tarefa=Categorias|status=Ativo}}',
      '{{Infobox abuse filter|nome=Filtro #21|número=#21|ação=Etiquetar|status=Habilitado}}',
      '{{Info/CheckUser|nome=CU-2026-08|caso=CU-08|parecer=Negativo|verificador=CU1}}',
      '{{Infobox RfA|nome=RfA Exemplo|cargo=Administrador|candidato=Editor1|quórum=92%|resultado=Aprovada}}',
      '{{Infobox artist|nome=Portinari|nascimento=1903|nacionalidade=Brasileira|movimento=Modernismo}}',
      '{{Infobox character|nome=Macunaíma|obra=Macunaíma|criador=Mário de Andrade}}',
      '{{Info/Estado|nome=Bahia|país=Brasil|capital=Salvador|população=14,1 milhões}}',
      '{{Infobox non-profit|nome=Instituto Aberto|tipo=ONG|fundação=2010|sede=Brasília}}',
      '{{Infobox painting|nome=Operários|autor=Tarsila do Amaral|ano=1933|técnica=Óleo sobre tela}}',
      '{{Infobox musical instrument|nome=Berimbau|classificação=Cordofone|origem=África / Brasil}}',
      '{{Infobox computer|nome=MSX|fabricante=ASCII / Microsoft|lançamento=1983|arquitetura=Z80}}',
      '{{Infobox network protocol|nome=TLS 1.3|camada=Transporte / Sessão|porta=443|especificação=RFC 8446}}',
      '{{Infobox algorithm|nome=Busca Binária|categoria=Busca|pior_caso=O(log n)}}',
      '{{Infobox file format|nome=SVG|extensão=.svg|mime=image/svg+xml|desenvolvedor=W3C}}',
      '{{Infobox religion|nome=Xintoísmo|classificação=Tradição étnica japonesa|origem=Japão}}',
      '{{Infobox philosopher|nome=Hannah Arendt|época=Filosofia contemporânea|escola=Teoria política}}',
      '{{Infobox anatomy|nome=Fígado|sistema=Sistema digestório|ta98=A05.8.01.001}}',
      '{{Infobox geological period|nome=Período Jurássico|era=Era Mesozoica|duração=201 – 145 Ma}}',
    ].join('\n\n');

    const aliasRes = clientParsoid.parse(aliasWikitext, 'Aliases Infoboxes');
    expect(aliasRes.missingTemplates).toEqual([]);
    expect(aliasRes.html).toContain('data-template="Infocaixa política wiki"');
    expect(aliasRes.html).toContain('data-template="Infocaixa grupo de usuários"');
    expect(aliasRes.html).toContain('data-template="Infocaixa bot wiki"');
    expect(aliasRes.html).toContain('data-template="Infocaixa candidatura administrativa"');
    expect(aliasRes.html).toContain('data-template="Infocaixa artista visual"');
    expect(aliasRes.html).toContain('data-template="Infocaixa divisão administrativa"');
    expect(aliasRes.html).toContain('data-template="Infocaixa protocolo"');
    expect(aliasRes.html).toContain('data-template="Infocaixa algoritmo"');
    expect(aliasRes.html).toContain('data-template="Infocaixa formato de arquivo"');
    expect(aliasRes.html).toContain('data-template="Infocaixa anatomia"');
    expect(aliasRes.html).toContain('data-template="Infocaixa período geológico"');
  });

  it('reports missing_required_param diagnostics and sanitizes XSS payloads and unsafe image URLs', () => {
    const incomplete = [
      '{{Infocaixa política wiki|tipo=Política oficial}}',
      '{{Infocaixa bot wiki|operador=Admin1}}',
      '{{Infocaixa protocolo|porta=443}}',
      '{{Infocaixa algoritmo|pior_caso=O(n)}}',
    ].join('\n');

    const expanded = templateService.expandTemplates(incomplete, {
      pageTitle: 'Diagnóstico Infobox',
      highlightDiagnostics: true,
    });
    const missing = expanded.diagnostics.filter(d => d.type === 'missing_required_param');
    expect(missing.map(d => d.templateName)).toEqual([
      'Infocaixa política wiki',
      'Infocaixa bot wiki',
      'Infocaixa protocolo',
      'Infocaixa algoritmo',
    ]);
    for (const diag of missing) {
      expect(diag.missingParams).toEqual(['nome']);
    }

    const unsafe = [
      '{{Infocaixa política wiki|nome=<script>alert(1)</script>|imagem=javascript:alert(1)}}',
      '{{Infocaixa artista visual|nome=<img src=x onerror=alert(1)>|imagem=javascript:alert(2)}}',
      '{{Infocaixa hardware|nome=Teste|fabricante=<script>xss()</script>}}',
    ].join('\n\n');

    const safeRes = clientParsoid.parse(unsafe, 'Segurança Infobox');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).not.toContain('javascript:');
    expect(safeRes.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

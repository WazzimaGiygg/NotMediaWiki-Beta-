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

const NEW_ADMIN_TEMPLATE_IDS = [
  'tpl-boas-vindas',
  'tpl-aviso-vandalismo',
  'tpl-aviso-spam',
  'tpl-aviso-direito-autoral',
  'tpl-aviso-teste-edicao',
  'tpl-conflito-de-interesses',
  'tpl-pedido-revisao-bloqueio',
  'tpl-aviso-remocao-conteudo',
  'tpl-registro-consenso',
  'tpl-aviso-3rr',
  'tpl-aviso-ataque-pessoal',
  'tpl-solicitacao-oauth-bot',
];

const NEW_NON_ADMIN_TEMPLATE_IDS = [
  'tpl-blp-sem-fontes',
  'tpl-desatualizado-secao',
  'tpl-parcialidade-secao',
  'tpl-conteudo-ia-revisao',
  'tpl-subtitulo-escopo',
  'tpl-ir-para-rodape',
  'tpl-ver-lista-completa',
  'tpl-spoiler-dobravel',
  'tpl-legenda-cor',
  'tpl-termo-tecnico',
  'tpl-citar-preprint',
  'tpl-citar-publicacao-social',
];

describe('Expansion: 24 Administrative & Non-Administrative Built-in Wiki Templates', () => {
  it('registers all 12 new administrative and 12 new non-administrative templates with unique IDs and valid schemas', () => {
    const ids = BUILTIN_MEDIAWIKI_TEMPLATES.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);

    const byId = new Map(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => [t.id, t]));
    const adminTemplates = BUILTIN_MEDIAWIKI_TEMPLATES.filter(t => t.category === 'administracao');
    expect(adminTemplates.length).toBeGreaterThanOrEqual(117);

    for (const id of NEW_ADMIN_TEMPLATE_IDS) {
      const tpl = byId.get(id);
      expect(tpl).toBeDefined();
      expect(tpl?.category).toBe('administracao');
      expect(tpl?.exampleWikitext.trim().length).toBeGreaterThan(0);
      expect(tpl?.params.length).toBeGreaterThan(0);
    }

    const expectedCategories: Record<string, string> = {
      'tpl-blp-sem-fontes': 'avisos',
      'tpl-desatualizado-secao': 'avisos',
      'tpl-parcialidade-secao': 'avisos',
      'tpl-conteudo-ia-revisao': 'avisos',
      'tpl-subtitulo-escopo': 'navegacao',
      'tpl-ir-para-rodape': 'navegacao',
      'tpl-ver-lista-completa': 'navegacao',
      'tpl-spoiler-dobravel': 'editorial',
      'tpl-legenda-cor': 'editorial',
      'tpl-termo-tecnico': 'editorial',
      'tpl-citar-preprint': 'dados',
      'tpl-citar-publicacao-social': 'dados',
    };

    for (const id of NEW_NON_ADMIN_TEMPLATE_IDS) {
      const tpl = byId.get(id);
      expect(tpl).toBeDefined();
      expect(tpl?.category).toBe(expectedCategories[id]);
      expect(tpl?.exampleWikitext.trim().length).toBeGreaterThan(0);
      expect(tpl?.params.length).toBeGreaterThan(0);
    }
  });

  it('renders exampleWikitext and PT/EN aliases cleanly for all 24 newly added templates', () => {
    const byId = new Map(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => [t.id, t]));
    const allNewIds = [...NEW_ADMIN_TEMPLATE_IDS, ...NEW_NON_ADMIN_TEMPLATE_IDS];

    for (const id of allNewIds) {
      const tpl = byId.get(id)!;
      const res = clientParsoid.parse(tpl.exampleWikitext, 'Artigo Teste');
      expect(res.missingTemplates).toEqual([]);
      expect(res.html).toContain(`data-template="${tpl.name}"`);
      expect(res.html).not.toContain('border-l-4');
    }

    const aliasWikitext = [
      '{{Welcome|usuário=EditoraNova|assinante=Admin1}}',
      '{{Uw-vandalism1|artigo=Brasil|nível=2|responsável=Patrulha1|data=2026}}',
      '{{Uw-spam1|artigo=Portal Teste|domínio=promo.example|data=2026}}',
      '{{Uw-copyright|artigo=História Local|fonte=Obra Protegida|data=2026}}',
      '{{Uw-test1|artigo=Física|usuário=Iniciante}}',
      '{{Uw-coi|artigo=Empresa Beta|usuário=Representante}}',
      '{{Unblock reviewed|status=Aceito|motivo=Esclarecimento aceito|administrador=Sysop1}}',
      '{{Uw-delete1|artigo=Economia|nível=1}}',
      '{{Consensus reached|título=Reforma Editorial|decisão=Aprovado por consenso|encerrado_por=Burocrata1}}',
      '{{Uw-3rr-warn|artigo=Clássico|reversões=4}}',
      '{{Uw-npa1|página=Discussão:Clássico|nível=3}}',
      '{{Bot approval|robô=ArchiveBot|operador=DevBot|escopo=Arquivamento|status=Ativo}}',
      '{{BLP unsourced|data=2026|nota=Inserir referências confiáveis.}}',
      '{{Update section|seção=População|motivo=Censo recente}}',
      '{{POV-section|seção=Críticas|motivo=Incluir outras fontes}}',
      '{{AI-generated|seção=Introdução|nota=Checar DOIs}}',
      '{{Scope note|texto=Apenas a acepção moderna.|veja=Acepcão clássica}}',
      '{{Skip to bottom|rótulo=Ir às referências|alvo=Referências}}',
      '{{Main list|lista=Anexo:Versões|descrição=Lista cronológica}}',
      '{{Expandable box|título=Detalhes extras|conteúdo=Texto oculto detalhado|aberto=sim}}',
      '{{Table legend|#10b981|Ativo}}',
      '{{Tech term|termo=Idempotência|definição=Mesmo efeito ao repetir}}',
      '{{Cite preprint|autor=Souza, A.|título=Redes Distribuídas|servidor=arXiv|id=2601.0001|ano=2026|url=https://arxiv.org/abs/2601.0001}}',
      '{{Cite social media|autor=Observatório|conta=@obs|plataforma=Mastodon|título=Nota técnica|data=2026|url=https://mastodon.social}}',
    ].join('\n\n');

    const aliasRes = clientParsoid.parse(aliasWikitext, 'Aliases Bilíngues');
    expect(aliasRes.missingTemplates).toEqual([]);
    expect(aliasRes.html).toContain('data-template="Boas-vindas"');
    expect(aliasRes.html).toContain('data-template="Aviso de vandalismo"');
    expect(aliasRes.html).toContain('data-template="Parecer de desbloqueio"');
    expect(aliasRes.html).toContain('data-template="Credencial de bot"');
    expect(aliasRes.html).toContain('data-template="Nota de escopo"');
    expect(aliasRes.html).toContain('href="#/wiki/Anexo%3AVers%C3%B5es"');
    expect(aliasRes.html).toContain('<details open');
    expect(aliasRes.html).toContain('<summary');
    expect(aliasRes.html).toContain('background-color:#10b981');
    expect(aliasRes.html).toContain('<abbr title="Mesmo efeito ao repetir"');
    expect(aliasRes.html).toContain('<cite class="wiki-template-citation');
    expect(aliasRes.html).toContain('https://arxiv.org/abs/2601.0001');
  });

  it('reports missing_required_param diagnostics for incomplete required arguments', () => {
    const incompleteWikitext = [
      '{{Aviso de vandalismo}}',
      '{{Parecer de desbloqueio|status=Recusado}}',
      '{{Nota de escopo}}',
      '{{Caixa expansível|título=Somente título}}',
      '{{Termo técnico|termo=HTTP}}',
      '{{Citar publicação social|autor=Equipe}}',
    ].join('\n');

    const expansion = templateService.expandTemplates(incompleteWikitext, {
      pageTitle: 'Diagnóstico',
      highlightDiagnostics: true,
    });

    const missingDiags = expansion.diagnostics.filter(d => d.type === 'missing_required_param');
    expect(missingDiags.map(d => d.templateName)).toEqual([
      'Aviso de vandalismo',
      'Parecer de desbloqueio',
      'Nota de escopo',
      'Caixa expansível',
      'Termo técnico',
      'Citar publicação social',
    ]);
    expect(missingDiags[0].missingParams).toEqual(['artigo']);
    expect(missingDiags[1].missingParams).toEqual(['motivo']);
    expect(missingDiags[2].missingParams).toEqual(['texto']);
    expect(missingDiags[3].missingParams).toEqual(['conteúdo']);
    expect(missingDiags[4].missingParams).toEqual(['definição']);
    expect(missingDiags[5].missingParams).toEqual(['título']);

    const suggestions = templateService.analyzeTemplateSyntaxSuggestions(incompleteWikitext);
    expect(suggestions.suggestions.length).toBe(6);
  });

  it('escapes HTML payloads, blocks javascript: URLs, and sanitizes CSS color values', () => {
    const hostileWikitext = [
      '{{Boas-vindas|usuário=<script>alert(1)</script>|mensagem=<img src=x onerror=alert(1)>}}',
      '{{Aviso de vandalismo|artigo=<img src=x onerror=alert(1)>|responsável=<script>xss()</script>}}',
      '{{Caixa expansível|título=<script>t()</script>|conteúdo=<img src=x onerror=alert(2)>}}',
      '{{Legenda de tabela|red;background:url(javascript:alert(1))|<script>lbl()</script>}}',
      '{{Termo técnico|termo=<script>term()</script>|definição=" onmouseover="alert(1)}}',
      '{{Citar pre-print|título=<script>p()</script>|url=javascript:alert(1)}}',
      '{{Citar publicação social|autor=Teste|título=<img src=x onerror=alert(3)>|url=javascript:alert(2)}}',
    ].join('\n\n');

    const res = clientParsoid.parse(hostileWikitext, 'Segurança');
    expect(res.html).not.toContain('<script>');
    expect(res.html).not.toContain('<img ');
    expect(res.html).not.toContain('javascript:');
    expect(res.html).toContain('background-color:#2563eb');
    expect(res.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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

import { clientParsoid } from '../src/services/parsoid';
import { templateService } from '../src/services/templateService';
import { BUILTIN_MEDIAWIKI_TEMPLATES } from '../src/data/defaultTemplates';
import { ArticleViewer } from '../src/components/ArticleViewer';
import { TemplateManagerModal } from '../src/components/TemplateManagerModal';

describe('Popular Wikipedia / Wikipédia PT Built-in Templates', () => {
  it('exposes the expanded catalog of widely used Wikipedia templates across all 5 categories', () => {
    const builtins = templateService.listBuiltinTemplates();
    expect(builtins.length).toBeGreaterThanOrEqual(50);

    const names = new Set(builtins.map(t => t.name));
    for (const expectedName of [
      'Mais fontes',
      'Wikificação',
      'Fusão',
      'Atualizar',
      'Publicidade',
      'Controverso',
      'Protegido',
      'Redireciona',
      'Sobre',
      'Distinguir',
      'Portal',
      'Correlatos',
      'Controle de autoridade',
      'Infocaixa país',
      'Infocaixa município',
      'Infocaixa filme',
      'Infocaixa livro',
      'Infocaixa jogo',
      'Infocaixa álbum',
      'Infocaixa taxonomia',
      'Quem?',
      'Quando?',
      'Por quê?',
      'Caixa de diálogo',
      'Sem quebra',
      'Símbolo',
      'Citar livro',
      'Citar periódico',
      'Citar notícia',
      'Coord',
      'Converter',
      'Dni',
      'Lang',
      'Site oficial',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }
  });

  it('renders Wikipedia maintenance, hatnote, navigation, and authority control templates cleanly', () => {
    const wikitext = [
      '{{Redireciona|WikiEngine|Wiki (desambiguação)}}',
      '{{Sobre|o motor wiki|outras acepções|MediaWiki (desambiguação)}}',
      '{{Distinguir|JavaScript|TypeScript}}',
      '{{Mais fontes|data=Novembro de 2026|assunto=Histórico}}',
      '{{Wikificação|data=2026}}',
      '{{Fusão|MediaWiki|data=2026|motivo=Escopo idêntico}}',
      '{{Atualizar|data=2026|parte=Estatísticas}}',
      '{{Publicidade|data=2026}}',
      '{{Controverso|motivo=Divergência de fontes|data=2026}}',
      '{{Protegido|nível=semiproteção|motivo=Alta visibilidade}}',
      '{{Portal|Tecnologia|Software livre}}',
      '{{Correlatos|commons=MediaWiki|wikiquote=Conhecimento}}',
      '{{Controle de autoridade|VIAF=12345678|ORCID=0000-0002-1825-0097|Wikidata=Q52}}',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Artigo Enciclopédico');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Redireciona"');
    expect(res.html).toContain('redireciona para este artigo');
    expect(res.html).toContain('data-template="Sobre"');
    expect(res.html).toContain('data-template="Distinguir"');
    expect(res.html).toContain('Não confundir com');
    expect(res.html).toContain('data-template="Mais fontes"');
    expect(res.html).toContain('data-template="Wikificação"');
    expect(res.html).toContain('data-template="Fusão"');
    expect(res.html).toContain('data-template="Atualizar"');
    expect(res.html).toContain('data-template="Publicidade"');
    expect(res.html).toContain('data-template="Controverso"');
    expect(res.html).toContain('data-template="Protegido"');
    expect(res.html).toContain('data-template="Portal"');
    expect(res.html).toContain('Portal%3ATecnologia');
    expect(res.html).toContain('Portal Tecnologia');
    expect(res.html).toContain('data-template="Correlatos"');
    expect(res.html).toContain('commons.wikimedia.org/wiki/MediaWiki');
    expect(res.html).toContain('data-template="Controle de autoridade"');
    expect(res.html).toContain('viaf.org/viaf/12345678');
    expect(res.html).not.toContain('border-l-4');
  });

  it('renders specialized Wikipedia Infoboxes (País, Município, Filme, Livro, Jogo, Álbum, Taxonomia) and Info/* aliases', () => {
    const wikitext = [
      '{{Info/País|nome=Brasil|capital=Brasília|idioma=Português|moeda=Real}}',
      '{{Infocaixa município|nome=Curitiba|estado=Paraná|país=Brasil|fuso=UTC−3}}',
      '{{Info/Filme|título=Cidade de Deus|direção=Fernando Meirelles|ano=2002}}',
      '{{Infocaixa livro|título=Dom Casmurro|autor=Machado de Assis|ano=1899}}',
      '{{Info/Jogo|título=Horizon Chase Turbo|desenvolvedora=Aquiris|lançamento=2018}}',
      '{{Infocaixa álbum|nome=Clube da Esquina|artista=Milton Nascimento|lançamento=1972}}',
      '{{Infocaixa taxonomia|nome=Onça-pintada|reino=Animalia|espécie=Panthera onca}}',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Infocaixas Wikipédia');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Infocaixa país"');
    expect(res.html).toContain('Brasília');
    expect(res.html).toContain('data-template="Infocaixa município"');
    expect(res.html).toContain('Curitiba');
    expect(res.html).toContain('data-template="Infocaixa filme"');
    expect(res.html).toContain('Fernando Meirelles');
    expect(res.html).toContain('data-template="Infocaixa livro"');
    expect(res.html).toContain('Dom Casmurro');
    expect(res.html).toContain('data-template="Infocaixa jogo"');
    expect(res.html).toContain('Horizon Chase Turbo');
    expect(res.html).toContain('data-template="Infocaixa álbum"');
    expect(res.html).toContain('Clube da Esquina');
    expect(res.html).toContain('data-template="Infocaixa taxonomia"');
    expect(res.html).toContain('Panthera onca');
  });

  it('renders inline editorial markers, collapsible box, citations, Coord, Converter, Dni, Lang, and Site oficial (PT + EN aliases)', () => {
    const wikitext = [
      'Alguns autores afirmam{{Quem?|data=2026}} que houve avanços recentes{{Quando?}} por razões técnicas{{Por quê?|razão=Latência}}.',
      'Velocidade: {{Sem quebra|100 km/h}} · {{Converter|100|km|mi}} · {{Convert|20|C|F}}.',
      'Data: {{Dni|15|1|2001}} · Termo: {{Lang|en|open knowledge}} · Mapa: {{Coord|-15.793889|-47.882778|nome=Brasília}}.',
      'Status: {{Feito}} e {{Não feito}} · Portal: {{Site oficial|https://www.mediawiki.org|nome=MediaWiki.org}}.',
      '{{Caixa de diálogo|título=Detalhes Técnicos|1=Lista expandida de módulos}}',
      'Livros: {{Cite book|author=Cunningham, Ward|title=The Wiki Way|publisher=Addison-Wesley|year=2001|isbn=978-0-201-71499-9}}',
      'Artigos: {{Citar periódico|autor=Silva, A.|título=Wikis|jornal=Nature|volume=14|número=2|ano=2026|doi=10.1000/wiki}}',
      'Imprensa: {{Cite news|title=Lançamento|newspaper=Folha Técnica|date=2026|url=https://exemplo.org/n}}',
    ].join('\n\n');

    const html = renderToStaticMarkup(
      <ArticleViewer title="Utilidades e Citações" wikitext={wikitext} />
    );

    expect(html).toContain('quem?');
    expect(html).toContain('quando?');
    expect(html).toContain('por quê?');
    expect(html).toContain('whitespace-nowrap');
    expect(html).toContain('100 km (62.14 mi)');
    expect(html).toContain('20 °C (68 °F)');
    expect(html).toContain('15 de janeiro de 2001');
    expect(html).toContain('lang="en"');
    expect(html).toContain('open knowledge');
    expect(html).toContain('openstreetmap.org/?mlat=-15.793889&amp;mlon=-47.882778');
    expect(html).toContain('Feito');
    expect(html).toContain('Não feito');
    expect(html).toContain('MediaWiki.org');
    expect(html).toContain('<details');
    expect(html).toContain('Detalhes Técnicos');
    expect(html).toContain('The Wiki Way');
    expect(html).toContain('ISBN 978-0-201-71499-9');
    expect(html).toContain('doi.org/10.1000/wiki');
    expect(html).toContain('Folha Técnica');
  });

  it('escapes untrusted HTML and blocks non-http URLs inside template parameters', () => {
    const malicious = [
      '{{Site oficial|javascript:alert(1)|nome=<script>alert(1)</script>}}',
      '{{Infocaixa livro|título=<img src=x onerror=alert(1)>|autor=Teste}}',
      '{{Caixa de diálogo|título=<b>Titulo</b>|1=<script>bad()</script>}}',
    ].join('\n\n');

    const res = clientParsoid.parse(malicious, 'Segurança');
    expect(res.html).not.toContain('<script>');
    expect(res.html).not.toContain('javascript:alert');
    expect(res.html).not.toContain('<img src=x onerror=alert(1)>');
  });

  it('validates expected parameters and English/Portuguese aliases in templateService syntax analyzer and TemplateManagerModal', () => {
    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Citar livro|autor=Leuf}}',
        '{{Fusão}}',
        '{{Cite journal|title=Valid|journal=IEEE|year=2026}}',
      ].join('\n')
    );

    expect(analysis.suggestions.map(s => s.templateName)).toEqual(['Citar livro', 'Fusão']);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['título']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['1']);

    const modalHtml = renderToStaticMarkup(
      <TemplateManagerModal
        isOpen={true}
        onClose={() => {}}
        onInsertTemplate={() => {}}
        pageTitle="Artigo"
      />
    );
    expect(modalHtml).toContain('Dados &amp; Ref.');
    expect(modalHtml).toContain('{{Controle de autoridade}}');
    expect(modalHtml).toContain('{{Infocaixa país}}');
    expect(BUILTIN_MEDIAWIKI_TEMPLATES.some(t => t.name === 'Citar livro')).toBe(true);
  });

  it('registers and renders the 29 additional Wikipedia templates (Múltiplos problemas, Sucessão, Ill, Menu lateral, Infocaixas, Editorial e Dados)', () => {
    const builtins = templateService.listBuiltinTemplates();
    expect(builtins.length).toBeGreaterThanOrEqual(75);

    const names = new Set(builtins.map(t => t.name));
    for (const expectedName of [
      'Múltiplos problemas',
      'Sem contexto',
      'Autobiografia',
      'Sem imagem',
      'Violação de direitos autorais',
      'Outro significado',
      'Sucessão',
      'Ligação interlinguística',
      'Menu lateral',
      'Infocaixa político',
      'Infocaixa cientista',
      'Infocaixa clube de futebol',
      'Infocaixa série de televisão',
      'Infocaixa elemento químico',
      'Infocaixa canção',
      'Sic',
      'Carece de página',
      'Fonte não confiável?',
      'Poema',
      'Legenda',
      'Lista horizontal',
      'Falecimento e idade',
      'Calcular idade',
      'Citar vídeo',
      'Citar tese',
      'ArXiv',
      'ISSN',
      'Fração',
      'Porcentagem',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{Múltiplos problemas|data=Novembro de 2026|fontes=sim|wikificar=sim|atualizar=sim}}',
      '{{Ctx|área=Física|data=2026}}',
      '{{COI|motivo=Texto institucional|data=2026}}',
      '{{Sem imagem|tema=Edifício principal|data=2026}}',
      '{{VDA|url=https://exemplo.org/original|data=2026}}',
      '{{For|a linguagem de programação|Python (desambiguação)}}',
      '{{Sucessão|título=Presidência|anos=2022–2026|antes=[[Maria]]|depois=[[Carlos]]}}',
      '{{Ill|Teoria dos grafos|en|Graph theory}}',
      '{{Sidebar|título=Série Wiki|tópico1=Núcleo|lista1=[[MediaWiki]] · [[Parsoid]]}}',
      '{{Info/Político|nome=Maria Tavares|cargo=Ministra|mandato=2023–2026|partido=Independente}}',
      '{{Info/Cientista|nome=César Lattes|campo=Física nuclear|instituição=USP}}',
      '{{Info/Clube de futebol|nome=Clube Modelo|alcunha=Tricolor|estádio=Estádio Municipal|liga=Série A}}',
      '{{Info/Série|título=Crônicas|criador=Ana Ribeiro|temporadas=3|episódios=24}}',
      '{{Info/Elemento químico|nome=Carbono|símbolo=C|número=6|massa=12,011 u|estado=Sólido}}',
      '{{Info/Canção|nome=Águas de Março|artista=Elis & Tom|duração=3:32|lançamento=1974}}',
      'Citação literal "sciencia{{Sic}} antiga"{{Carece de página|data=2026}} em fonte questionada{{Fonte não confiável?}}.',
      '{{Poema|autor=Pessoa|obra=Tabacaria|texto=Linha 1\nLinha 2}}',
      '{{Legenda|#2563eb|Áreas urbanas}} · {{Hlist|Brasil · Portugal · Angola}}',
      'Óbito: {{Falecimento e idade|18|4|1955|14|3|1879}} · Duração: {{Age|2001|1|15|unidade=sim}}.',
      '{{Citar vídeo|autor=Acervo|título=Documentário|formato=Vídeo|data=2026|url=https://exemplo.org/v}}',
      '{{Citar tese|autor=Oliveira, M.|título=Wikis Abertas|tipo=Tese de Doutorado|instituição=USP|ano=2025}}',
      'Preprint: {{ArXiv|2301.00001}} · Revista: {{ISSN|0028-0836}} · Razão: {{Frac|3|4}} ({{Pct|45|200|1}}).',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Expandida');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Múltiplos problemas"');
    expect(res.html).toContain('Carece de fontes');
    expect(res.html).toContain('data-template="Sem contexto"');
    expect(res.html).toContain('data-template="Autobiografia"');
    expect(res.html).toContain('data-template="Sem imagem"');
    expect(res.html).toContain('data-template="Violação de direitos autorais"');
    expect(res.html).toContain('data-template="Outro significado"');
    expect(res.html).toContain('Para a linguagem de programação');
    expect(res.html).toContain('data-template="Sucessão"');
    expect(res.html).toContain('Precedido por');
    expect(res.html).toContain('data-template="Ligação interlinguística"');
    expect(res.html).toContain('en.wikipedia.org/wiki/Graph_theory');
    expect(res.html).toContain('data-template="Menu lateral"');
    expect(res.html).toContain('data-template="Infocaixa político"');
    expect(res.html).toContain('data-template="Infocaixa cientista"');
    expect(res.html).toContain('data-template="Infocaixa clube de futebol"');
    expect(res.html).toContain('data-template="Infocaixa série de televisão"');
    expect(res.html).toContain('data-template="Infocaixa elemento químico"');
    expect(res.html).toContain('12,011 u');
    expect(res.html).toContain('data-template="Infocaixa canção"');
    expect(res.html).toContain('data-template="Sic"');
    expect(res.html).toContain('página necessária');
    expect(res.html).toContain('fonte não confiável?');
    expect(res.html).toContain('data-template="Poema"');
    expect(res.html).toContain('Linha 1<br />Linha 2');
    expect(res.html).toContain('data-template="Legenda"');
    expect(res.html).toContain('#2563eb');
    expect(res.html).toContain('data-template="Lista horizontal"');
    expect(res.html).toContain('18 de abril de 1955 (76 anos)');
    expect(res.html).toContain('data-template="Calcular idade"');
    expect(res.html).toContain('data-template="Citar vídeo"');
    expect(res.html).toContain('data-template="Citar tese"');
    expect(res.html).toContain('arxiv.org/abs/2301.00001');
    expect(res.html).toContain('portal.issn.org/resource/ISSN/0028-0836');
    expect(res.html).toContain('data-template="Fração"');
    expect(res.html).toContain('22,5%');
    expect(res.html).not.toContain('border-l-4');
  });

  it('sanitizes XSS and CSS injection inside newly added Wikipedia templates and validates required parameters', () => {
    const unsafe = [
      '{{Legenda|red;background:url(javascript:alert(1))|<script>alert(1)</script>}}',
      '{{Poema|texto=<img src=x onerror=alert(1)>}}',
      '{{VDA|url=javascript:alert(1)}}',
    ].join('\n\n');

    const res = clientParsoid.parse(unsafe, 'Segurança');
    expect(res.html).not.toContain('<script>');
    expect(res.html).not.toContain('javascript:alert');
    expect(res.html).not.toContain('<img src=x onerror=alert(1)>');
    expect(res.html).toContain('#64748b');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Sucessão|anos=2026}}',
        '{{Citar tese|autor=Oliveira}}',
        '{{Outro significado|a cidade}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Sucessão',
      'Citar tese',
      'Outro significado',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['título']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['título']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['2']);
  });

  it('registers, renders, and sanitizes the 32 expanded Wikipedia templates (Avisos, Navegação, Infocaixas, Editorial & Dados)', () => {
    const builtins = templateService.listBuiltinTemplates();
    expect(builtins.length).toBeGreaterThanOrEqual(115);

    const names = new Set(builtins.map(t => t.name));
    for (const expectedName of [
      'Eliminar',
      'Falta de notabilidade',
      'Artigo órfão',
      'Pesquisa inédita',
      'Seção vazia',
      'Expandir por idioma',
      'Índice alfabético',
      'Arquivo de discussão',
      'Caixa de usuário',
      'Artigo relacionado',
      'Voltar ao topo',
      'Infocaixa planeta',
      'Infocaixa doença',
      'Infocaixa linguagem de programação',
      'Infocaixa aeronave',
      'Infocaixa edifício',
      'Infocaixa conflito militar',
      'Infocaixa rio',
      'Texto pequeno',
      'Abreviatura',
      'Lista com marcadores',
      'Centralizar',
      'Texto grande',
      'Lista de tarefas',
      'Citar enciclopédia',
      'Citar conferência',
      'Citar episódio',
      'PubMed',
      'Formatar número',
      'Há quanto tempo',
      'Wikidata',
      'ORCID',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{ESR|motivo=Sem fontes independentes|data=Novembro de 2026}}',
      '{{Notability|assunto=software|data=2026}}',
      '{{Orphan|data=2026}}',
      '{{Original research|motivo=Síntese inédita|data=2026}}',
      '{{Empty section|tema=Recepção|data=2026}}',
      '{{Expand language|en|Wiki software|data=2026}}',
      '{{Compact ToC|título=Índice A–Z|numeros=sim}}',
      '{{Archive box|título=Arquivos|arquivo1=Discussão:Wiki/Arquivo 1|arquivo2=Discussão:Wiki/Arquivo 2}}',
      '{{Userbox|pt-N|Este usuário fala português.|cor=#2563eb}}',
      '{{Further|MediaWiki|Parsoid}}',
      '{{Voltar ao topo}}',
      '{{Info/Planeta|nome=Marte|tipo=Planeta telúrico|sistema=Sistema Solar|satélites=2}}',
      '{{Info/Doença|nome=Enxaqueca|especialidade=Neurologia|cid10=G43}}',
      '{{Info/Linguagem de programação|nome=TypeScript|criador=Anders Hejlsberg|lançamento=2012|licença=Apache-2.0}}',
      '{{Info/Aeronave|nome=Embraer E195-E2|fabricante=Embraer|velocidade=870 km/h}}',
      '{{Info/Edifício|nome=MASP|localização=São Paulo|arquiteto=Lina Bo Bardi|inauguração=1968}}',
      '{{Info/Batalha|nome=Batalha de Tuiuti|conflito=Guerra do Paraguai|data=24 de maio de 1866}}',
      '{{Info/Rio|nome=Rio São Francisco|países=Brasil|comprimento=2 830 km}}',
      'Nota {{Small|(dados de 2026)}} · Sigla {{Abbr|HTTP|HyperText Transfer Protocol}} · {{Large|Destaque}}.',
      '{{Plainlist|Item A; Item B; Item C}}',
      '{{Center|Conteúdo centralizado}}',
      '{{To do|título=Pendências|item1=Adicionar fontes|item2=Revisar seções}}',
      '{{Cite encyclopedia|autor=Silva, M.|verbete=Hipertexto|enciclopédia=Enciclopédia Web|ano=2025}}',
      '{{Cite conference|autor=Costa, R.|título=Indexação|evento=WikiSym|ano=2026|doi=10.1145/123}}',
      '{{Cite episode|título=Origem|série=História Digital|temporada=1|episódio=3|data=2026}}',
      'Biomedicina: {{PMID|12345678|pmc=PMC7654321}} · População: {{Formatnum|1234567.89}}.',
      'Lançado {{Time ago|2021-01-15}} · {{Wikidata|Q52|Wikipédia}} · {{ORCID|0000-0002-1825-0097}}.',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Completa');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Eliminar"');
    expect(res.html).toContain('data-template="Falta de notabilidade"');
    expect(res.html).toContain('data-template="Artigo órfão"');
    expect(res.html).toContain('data-template="Pesquisa inédita"');
    expect(res.html).toContain('data-template="Seção vazia"');
    expect(res.html).toContain('data-template="Expandir por idioma"');
    expect(res.html).toContain('en.wikipedia.org/wiki/Wiki_software');
    expect(res.html).toContain('data-template="Índice alfabético"');
    expect(res.html).toContain('data-template="Arquivo de discussão"');
    expect(res.html).toContain('data-template="Caixa de usuário"');
    expect(res.html).toContain('data-template="Artigo relacionado"');
    expect(res.html).toContain('data-template="Voltar ao topo"');
    expect(res.html).toContain('data-template="Infocaixa planeta"');
    expect(res.html).toContain('data-template="Infocaixa doença"');
    expect(res.html).toContain('data-template="Infocaixa linguagem de programação"');
    expect(res.html).toContain('data-template="Infocaixa aeronave"');
    expect(res.html).toContain('data-template="Infocaixa edifício"');
    expect(res.html).toContain('data-template="Infocaixa conflito militar"');
    expect(res.html).toContain('data-template="Infocaixa rio"');
    expect(res.html).toContain('data-template="Texto pequeno"');
    expect(res.html).toContain('data-template="Abreviatura"');
    expect(res.html).toContain('HyperText Transfer Protocol');
    expect(res.html).toContain('data-template="Texto grande"');
    expect(res.html).toContain('data-template="Lista com marcadores"');
    expect(res.html).toContain('data-template="Centralizar"');
    expect(res.html).toContain('data-template="Lista de tarefas"');
    expect(res.html).toContain('data-template="Citar enciclopédia"');
    expect(res.html).toContain('data-template="Citar conferência"');
    expect(res.html).toContain('data-template="Citar episódio"');
    expect(res.html).toContain('pubmed.ncbi.nlm.nih.gov/12345678/');
    expect(res.html).toContain('pmc.ncbi.nlm.nih.gov/articles/PMC7654321/');
    expect(res.html).toContain('1.234.567,89');
    expect(res.html).toContain('data-template="Há quanto tempo"');
    expect(res.html).toContain('wikidata.org/wiki/Q52');
    expect(res.html).toContain('orcid.org/0000-0002-1825-0097');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Caixa de usuário|pt|Texto|cor=red;background:url(javascript:alert(1))}}',
      '{{Abreviatura|<script>alert(1)</script>|Significado}}',
      '{{Citar enciclopédia|verbete=Teste|enciclopédia=Enc|url=javascript:alert(1)}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('javascript:alert');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Expandir por idioma}}',
        '{{Abreviatura|HTML}}',
        '{{Citar episódio|título=Episódio 1}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Expandir por idioma',
      'Abreviatura',
      'Citar episódio',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['2']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['série']);
  });

  it('registers, renders, and sanitizes the 30 Wave 3 Wikipedia templates (Dividir, Mapa, Infocaixas, Editorial & Dados)', () => {
    const builtins = templateService.listBuiltinTemplates();
    expect(builtins.length).toBeGreaterThanOrEqual(145);

    const names = new Set(builtins.map(t => t.name));
    for (const expectedName of [
      'Dividir',
      'Tradução automática',
      'Mais técnico',
      'Lista incompleta',
      'Revisão por pares',
      'Aviso médico',
      'Cabeçalho de discussão',
      'Navegação sequencial',
      'Mapa de localização',
      'Wikiprojeto',
      'Árvore de categorias',
      'Infocaixa atleta',
      'Infocaixa montanha',
      'Infocaixa automóvel',
      'Infocaixa estação',
      'Infocaixa prêmio',
      'Infocaixa idioma',
      'Infocaixa moeda',
      'Texto riscado',
      'Texto sublinhado',
      'Texto marcado',
      'Caixa de rolagem',
      'Limpar fluxo',
      'Nota explicativa',
      'Citar lei',
      'Citar mapa',
      'Citar comunicado',
      'Fuso horário',
      'Duração',
      'Variação percentual',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{Split|artigo1=História do Wiki|artigo2=Arquitetura|data=2026}}',
      '{{Machine translation|idioma=alemão|data=2026}}',
      '{{Technical|assunto=introdução|data=2026}}',
      '{{Incomplete list|tema=obras posteriores a 2020|data=2026}}',
      '{{Peer review|data=2026|nota=Clareza e fontes}}',
      '{{Medical disclaimer}}',
      '{{Talk header|artigo=MediaWiki}}',
      '{{Previous-next|anterior=Capítulo 1|atual=Capítulo 2|proximo=Capítulo 3}}',
      '{{Location map|país=Brasil|rótulo=Brasília|lat=-15.7939|lon=-47.8828}}',
      '{{WikiProject|nome=Computação|qualidade=AB|importância=Alta}}',
      '{{Category tree|raiz=Tecnologia|subcategorias=Software livre; Enciclopédias}}',
      '{{Info/Atleta|nome=Marta|modalidade=Futebol|nacionalidade=Brasileira|clube=Orlando Pride}}',
      '{{Info/Montanha|nome=Pico da Neblina|altitude=2 995,3 m|localização=Amazonas, Brasil}}',
      '{{Info/Automóvel|nome=Volkswagen Tipo 1|fabricante=Volkswagen|produção=1938–2003}}',
      '{{Info/Estação|nome=Estação da Luz|cidade=São Paulo|código=LUZ}}',
      '{{Info/Prêmio|nome=Prêmio Turing|outorgado_por=ACM|primeira_edição=1966}}',
      '{{Info/Idioma|nome=Língua portuguesa|família=Indo-europeia|falantes=260 milhões|iso639=pt / por}}',
      '{{Info/Moeda|nome=Real brasileiro|código=BRL|símbolo=R$|banco_central=Banco Central do Brasil}}',
      '{{Strike|versão obsoleta}} · {{Underline|morfema}} · {{Highlight|cláusula livre}}.',
      '{{Scroll box|título=Registros|1=Linha 1\nLinha 2}}',
      '{{Clear}}',
      'Censo oficial{{Efn|Dados de 2023.|rótulo=nota 1}}.',
      '{{Cite act|número=Lei nº 12.965|título=Marco Civil da Internet|jurisdição=Brasil|data=2014|url=https://www.planalto.gov.br/}}',
      '{{Cite map|autor=IBGE|título=Carta do Brasil|escala=1:1 000 000|ano=2022}}',
      '{{Cite press release|título=Relatório Anual|organização=Fundação Aberta|data=2026|url=https://exemplo.org/nota}}',
      '{{Timezone|-3|Horário de Brasília}} · {{Duration|h=1|m=42|s=15}} · Alta {{Change|120|100}} e queda {{Delta|75|100}}.',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Expandida');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Dividir"');
    expect(res.html).toContain('data-template="Tradução automática"');
    expect(res.html).toContain('data-template="Mais técnico"');
    expect(res.html).toContain('data-template="Lista incompleta"');
    expect(res.html).toContain('data-template="Revisão por pares"');
    expect(res.html).toContain('data-template="Aviso médico"');
    expect(res.html).toContain('data-template="Cabeçalho de discussão"');
    expect(res.html).toContain('data-template="Navegação sequencial"');
    expect(res.html).toContain('data-template="Mapa de localização"');
    expect(res.html).toContain('openstreetmap.org/?mlat=-15.7939&amp;mlon=-47.8828');
    expect(res.html).toContain('data-template="Wikiprojeto"');
    expect(res.html).toContain('data-template="Árvore de categorias"');
    expect(res.html).toContain('data-template="Infocaixa atleta"');
    expect(res.html).toContain('data-template="Infocaixa montanha"');
    expect(res.html).toContain('data-template="Infocaixa automóvel"');
    expect(res.html).toContain('data-template="Infocaixa estação"');
    expect(res.html).toContain('data-template="Infocaixa prêmio"');
    expect(res.html).toContain('data-template="Infocaixa idioma"');
    expect(res.html).toContain('data-template="Infocaixa moeda"');
    expect(res.html).toContain('data-template="Texto riscado"');
    expect(res.html).toContain('<del ');
    expect(res.html).toContain('data-template="Texto sublinhado"');
    expect(res.html).toContain('<u ');
    expect(res.html).toContain('data-template="Texto marcado"');
    expect(res.html).toContain('<mark ');
    expect(res.html).toContain('data-template="Caixa de rolagem"');
    expect(res.html).toContain('data-template="Limpar fluxo"');
    expect(res.html).toContain('clear-both');
    expect(res.html).toContain('data-template="Nota explicativa"');
    expect(res.html).toContain('[nota 1]');
    expect(res.html).toContain('data-template="Citar lei"');
    expect(res.html).toContain('data-template="Citar mapa"');
    expect(res.html).toContain('data-template="Citar comunicado"');
    expect(res.html).toContain('data-template="Fuso horário"');
    expect(res.html).toContain('UTC-3');
    expect(res.html).toContain('data-template="Duração"');
    expect(res.html).toContain('1:42:15');
    expect(res.html).toContain('data-template="Variação percentual"');
    expect(res.html).toContain('+20,0%');
    expect(res.html).toContain('−25,0%');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Texto marcado|<script>alert(1)</script>}}',
      '{{Citar lei|título=Norma|url=javascript:alert(1)}}',
      '{{Mapa de localização|país=BR|rótulo=Teste|lat=bad|lon=bad}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Wave 3');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('javascript:alert');
    expect(safeRes.html).not.toContain('openstreetmap.org');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Dividir}}',
        '{{Navegação sequencial|anterior=Cap 1}}',
        '{{Citar comunicado|título=Nota oficial}}',
        '{{Variação percentual|120}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Dividir',
      'Navegação sequencial',
      'Citar comunicado',
      'Variação percentual',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['artigo1']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['atual']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['organização']);
    expect(analysis.suggestions[3].missingRequiredParams).toEqual(['2']);
  });

  it('registers, renders, and validates the 105 administrative and bureaucrat action templates (including Diff and expanded governance actions)', () => {
    const builtins = templateService.listBuiltinTemplates();
    const adminTemplates = builtins.filter(t => t.category === 'administracao');
    expect(adminTemplates.length).toBeGreaterThanOrEqual(105);

    const names = new Set(adminTemplates.map(t => t.name));
    for (const expectedName of [
      'Eliminação rápida',
      'Eliminação por consenso',
      'Bloqueado',
      'Aviso de bloqueio',
      'Bloqueio de IP',
      'Bloqueio desfeito',
      'Proteção em cascata',
      'Pedido de proteção',
      'Histórico fundido',
      'Ocultação de revisão',
      'Decisão administrativa',
      'Verificação de contas',
      'Estatuto concedido',
      'Remoção de estatuto',
      'Conta renomeada',
      'Conta de bot',
      'Pedido a burocrata',
      'Conta alternativa',
      'Proteção por criação',
      'Proteção de movimentação',
      'Filtro de edições',
      'Bloqueio parcial',
      'Isenção de bloqueio de IP',
      'Revisão editorial',
      'Restauro de página',
      'Movimentação administrativa',
      'Importação transwiki',
      'Encerramento de discussão',
      'Sancionamento comunitário',
      'Aprovação de steward',
      'Diff',
      'Proteção de predefinição',
      'Proteção estendida',
      'Proteção pendente',
      'Pedido de edição',
      'Pedido de desbloqueio',
      'Aviso de guerra de edições',
      'Reversão administrativa',
      'Lista negra de spam',
      'Supressão de conta',
      'Conta trancada globalmente',
      'Administrador de interface',
      'Usurpação de conta',
      'Teste de bot',
      'Inatividade administrativa',
      'Lista negra de títulos',
      'Bloqueio automático',
      'Alteração de filtro global',
      'Edição em massa autorizada',
      'Verificador de contas nomeado',
      'Supervisor nomeado',
      'Pedido de verificação',
      'Arquivamento administrativo',
      'Isenção de filtro de taxa',
      'Mediação administrativa',
      'Revisão de eliminação',
      'Fusão de contas',
      'Registro de importação em massa',
      'Renúncia de estatuto',
      'Semiproteção',
      'Proteção total',
      'Desproteção de página',
      'Bloqueio de proxy aberto',
      'Bloqueio por vandalismo',
      'Aviso de conta imprópria',
      'Omissão de redirecionamento',
      'Eliminação em massa',
      'Alteração de etiqueta de edição',
      'Burocrata nomeado',
      'Administrador nomeado',
      'Ocultação de registro administrativo',
      'Sanção discricionária',
      'Decisão de arbitragem',
      'Contribuição paga não declarada',
      'Bloqueio de criação de conta',
      'Restrição de comunicação',
      'Eliminação de arquivo',
      'Reversão de arquivo',
      'Bloqueio de mídia externa',
      'Exceção de filtro de edições',
      'Desbloqueio condicionado',
      'Sanção por violação autoral',
      'Renomeação global',
      'Redefinição de autenticação 2FA',
      'Autorização de bot global',
      'Banimento comunitário',
      'Remoção emergencial de estatuto',
      'Desvio de bloqueio',
      'Revisão de texto oculto',
      'Proteção por vandalismo em massa',
      'Estatuto de importador',
      'Estatuto de isento de captcha',
      'Estatuto de criador de contas',
      'Estatuto de patrulheiro',
      'Estatuto de eliminador',
      'Alteração de configuração local',
      'Lista branca de spam',
      'Lista branca de títulos',
      'Desbloqueio global',
      'Auditoria de CheckUser concluída',
      'Concessão temporária de estatuto',
      'Desbloqueio de e-mail',
      'Transferência de histórico administrativa',
      'Bloqueio de faixa IPv6',
      'Homologação de candidatura burocrata',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{ER|regra=ER 20 · Teste em domínio principal|motivo=Página experimental|autor=Admin1|data=2026}}',
      '{{EC|página=Verbete Teste|motivo=Verificar notoriedade|prazo=7 dias|status=Em discussão}}',
      '{{Blocked|duração=7 dias|motivo=Vandalismo persistente|tipo=total|administrador=Sysop1|data=2026}}',
      '{{Uw-block|nível=Último aviso|motivo=Guerra de edições|página=Artigo X|data=2026}}',
      '{{Rangeblock|faixa=192.0.2.0/24|duração=30 dias|motivo=Abuso anônimo|data=2026}}',
      '{{Unblock|motivo=Compromisso de edição construtiva|administrador=Sysop2|data=2026}}',
      '{{Pp-cascade|origem=Página Principal|data=2026}}',
      '{{RFPP|página=História Global|nível=semiproteção|status=Atendido|administrador=Sysop1}}',
      '{{Merged history|origem=Rascunho antigo|destino=Artigo Principal|administrador=Sysop1|data=2026}}',
      '{{RevDel|revisão=rev-94821|motivo=Dados pessoais sensíveis|responsável=Supervisor1|data=2026}}',
      '{{Admin decision|assunto=Restauração|decisão=Aprovado|justificativa=Consenso claro.|responsável=Sysop1|data=2026}}',
      '{{CheckUser|caso=Inquérito 2026-14|resultado=Confirmado|verificador=CU1|data=2026}}',
      '{{Userright|usuário=EditoraExemplo|estatuto=Administrador|burocrata=Burocrata1|consenso=94% apoio|data=2026}}',
      '{{Desysop|usuário=ExSysop|estatuto=Administrador|motivo=Renúncia voluntária|burocrata=Burocrata1|data=2026}}',
      '{{User renamed|antigo=NomeAntigo|novo=NomeNovo|burocrata=Burocrata1|data=2026}}',
      '{{Bot|operador=OperadorWiki|tarefa=Categorização automática|status=Ativo|burocrata=Burocrata1|aprovação=Pedido #42}}',
      '{{Bureaucrat notice|solicitante=ContribuidorX|tipo=Flag de Revisor|status=Aprovado|despacho=Critérios cumpridos|burocrata=Burocrata1}}',
      '{{Sockpuppet|conta_principal=EditorPrincipal|situação=Autorizada|verificação=Conta de testes|data=2026}}',
      '{{Salted|motivo=Recriações sucessivas após eliminação por consenso|nível=proteção total|administrador=Sysop1|data=2026}}',
      '{{Pp-move|nível=administradores|motivo=Guerra de movimentações|prazo=indefinido|data=2026}}',
      '{{AbuseFilter|filtro=#14 · Branqueamento|ação=Impedido|página=MediaWiki|usuário=TesteIP|data=2026}}',
      '{{Partial block|escopo=Artigo X e Discussão|duração=15 dias|motivo=Conflito localizado|administrador=Sysop1|data=2026}}',
      '{{IPBE|usuário=ViajanteWiki|motivo=Faixa CIDR bloqueada|administrador=Sysop1|validade=6 meses|data=2026}}',
      '{{Patrolled|revisão=rev-55|página=MediaWiki|status=Verificada|revisor=Revisor1|data=2026}}',
      '{{Undeleted|página=Enciclopédia Aberta|motivo=Fontes independentes apresentadas|administrador=Sysop2|data=2026}}',
      '{{Movimentação administrativa|origem=Titulo Velho|destino=Título Novo|motivo=Convenção terminológica|administrador=Sysop1|data=2026}}',
      '{{Transwiki|origem=Wikipedia:Wiki|projeto=pt.wikipedia.org|importador=Burocrata1|data=2026}}',
      '{{Closed discussion|resultado=Consenso aprovado|justificativa=Maioria qualificada favorável.|encerrador=Burocrata1|data=2026}}',
      '{{Topic ban|usuário=EditorEmConflito|restrição=Restrição temática em verbetes de política|duração=6 meses|decisão=Arbitragem #18|data=2026}}',
      '{{Steward action|usuário=ContaGlobal|ação=Bloqueio global desfeito|justificativa=Meta-Wiki #99|steward=StewardGlobal|data=2026}}',
      'Veja a revisão em {{Diff|página=MediaWiki|revisão=rev-2|anterior=rev-1|rótulo=comparação direta}}.',
      '{{Pp-template|motivo=Alta transclusão em artigos principais|transclusões=12 400 páginas|administrador=Sysop1|data=2026}}',
      '{{Pp-extended|motivo=Disputas editoriais recorrentes|prazo=30 dias|administrador=Sysop1|data=2026}}',
      '{{Pp-pc|motivo=Prevenir vandalismo ocasional|nível=nível 1 (revisores)|prazo=60 dias|data=2026}}',
      '{{Edit protected|página=MediaWiki|alteração=Atualizar referência técnica|nível=proteção total|status=Atendido|administrador=Sysop1|data=2026}}',
      '{{Unblock request|usuário=EditorExemplo|motivo=Compromisso editorial|status=Pendente|data=2026}}',
      '{{Uw-3rr|página=Enciclopédia Livre|reversões=3 reversões em 24h|administrador=Sysop1|data=2026}}',
      '{{Rollback|página=MediaWiki|revisão=rev-88|motivo=Vandalismo evidente|responsável=Reversor1|data=2026}}',
      '{{Spam blacklist|domínio=spam-exemplo.invalid|motivo=Links promocionais automatizados|administrador=SysopAntiSpam|referência=SBL #04|data=2026}}',
      '{{HideUser|identificador=CasoHideUser#409|motivo=Exposição de dados privados|supervisor=Oversight1|data=2026}}',
      '{{Global lock|usuário=ContaAbusivaGlobal|motivo=Abuso transwiki recorrente|steward=StewardGlobal|data=2026}}',
      '{{IntAdmin|usuário=DevInterface|ação=Concedido|escopo=Common.css e Gadgets|burocrata=Burocrata1|data=2026}}',
      '{{User usurpation|conta=NomeDesejado|solicitante=EditorRequerente|status=Aprovada|burocrata=Burocrata1|data=2026}}',
      '{{Bot trial|robô=WikiManutencaoBot|operador=EngenheiroWiki|edições=50 edições|burocrata=Burocrata1|data=2026}}',
      '{{Inactive admin|usuário=AdminAusente|estatuto=Administrador|prazo=30 dias|burocrata=Burocrata1|data=2026}}',
      '{{Title blacklist|padrão=^Usuário:.*AdminFalso.*|motivo=Prevenir contas impostoras|administrador=Sysop1|data=2026}}',
      '{{Autoblock|id_bloqueio=#84219|usuário=EditorInocente|motivo=IP compartilhado|administrador=Sysop2|data=2026}}',
      '{{Global abuse filter|filtro=Global #42|ação=Impedir|escopo=Todas as wikis|steward=StewardTecnico|data=2026}}',
      '{{AWB|usuário=EditorPadronizador|escopo=Padronização ortográfica|ferramenta=AutoWikiBrowser (AWB)|administrador=Sysop1|data=2026}}',
      '{{CheckUser appointed|usuário=CheckUserEleito|ação=Concedido|quórum=92% de apoio|burocrata=Burocrata1|data=2026}}',
      '{{Oversight appointed|usuário=SupervisorEleito|ação=Concedido|mandato=2026–2028|burocrata=Burocrata1|data=2026}}',
      '{{SPI|conta_suspeita=ContaNova99|indícios=Evasão de bloqueio coordenada|status=Aberto|relator=Patrulheiro1|data=2026}}',
      '{{Speedy close|discussão=Proposta #12|motivo=WP:SNOW|encerrador=Burocrata1|data=2026}}',
      '{{Flood flag|usuário=EditorMutirao|tipo=Flood flag|duração=24 horas|motivo=Recategorização|administrador=Burocrata1|data=2026}}',
      '{{Admin mediation|página=História Política|mediador=SysopMediador|termos=Consenso na discussão|status=Em mediação|data=2026}}',
      '{{DRV|página=Enciclopédia Regional|decisão_original=EC 2025|status=Endossada|administrador=SysopRevisor|data=2026}}',
      '{{User merge|conta_local=EditorLegado~ptwiki|conta_destino=EditorUnificado|burocrata=Burocrata1|status=Concluída|data=2026}}',
      '{{Bulk import|origem=Arquivo XML Técnico|quantidade=48 páginas|responsável=Importador1|data=2026}}',
      '{{Self desysop|usuário=AdminVeterano|estatuto=Administrador|condição=Em boas condições (good standing)|burocrata=Burocrata1|data=2026}}',
      '{{Pp-semi|motivo=Vandalismo persistente|prazo=14 dias|administrador=SysopGuardiao|data=2026}}',
      '{{Pp-protected|motivo=Guerra de edições contínua|prazo=7 dias|administrador=SysopModerador|data=2026}}',
      '{{Unprotect|página=História Contemporânea|motivo=Consenso alcançado|administrador=SysopPrincipal|data=2026}}',
      '{{Open proxy|faixa=198.51.100.0/24|duração=2 anos|serviço=Proxy aberto|administrador=SysopSeguranca|data=2026}}',
      '{{Uw-vaublock|usuário=ContaVandalismo|motivo=Uso exclusivo para vandalismo|administrador=SysopPatrulha|data=2026}}',
      '{{Uw-ublock|usuário=EmpresaMarketingSA|critério=Nome promocional|administrador=SysopPrincipal|data=2026}}',
      '{{Suppress redirect|origem=TituloComErroGrafico|destino=Título Correto|motivo=Grafia incorreta|administrador=SysopPrincipal|data=2026}}',
      '{{Nuke|alvo=ContaSpammer|quantidade=27 páginas|motivo=Spam automatizado|administrador=SysopAntiSpam|data=2026}}',
      '{{Change tags|etiqueta=reversao-manual-verificada|ação=Aplicada à revisão|revisão=rev-9120|administrador=SysopPrincipal|data=2026}}',
      '{{RFB|usuário=NovoBurocrata|quórum=95% de apoio (57/60)|executor=StewardGlobal|data=2026}}',
      '{{RFA|usuário=NovoSysop|votos=48 a favor / 3 contra|burocrata=BurocrataGeral|data=2026}}',
      '{{LogRevDel|registro=Log #40918|motivo=Dados pessoais sensíveis|campos=Comentário|responsável=Supervisor1|data=2026}}',
      '{{Ds/alert|tema=Política Eleitoral|regra=1 reversão por 24h|usuário=EditorParticipante|administrador=SysopArbitral|data=2026}}',
      '{{ArbCom|caso=Caso 2026-07|deliberação=Restrição mútua por 12 meses|relator=ArbitroCoordenador|status=Finalizada|data=2026}}',
      '{{Undisclosed paid|usuário=AssessorComercial|alvo=Empresa Exemplo|administrador=Sysop1|data=2026}}',
      '{{Nocreate|faixa=203.0.113.0/24|duração=90 dias|motivo=Spam automatizado|administrador=Sysop1|data=2026}}',
      '{{Notalk|usuário=ContaAbusiva|motivo=Abuso na contestação|escopo=Discussão e e-mail|administrador=Sysop1|data=2026}}',
      '{{File deletion|arquivo=Ficheiro:LogoExemplo.png|critério=F4 · Sem licença|administrador=SysopMidia|data=2026}}',
      '{{File revert|arquivo=Ficheiro:MapaHistorico.svg|motivo=Sobrescrita indevida|versão=2025-11-10T14:20Z|administrador=SysopMidia|data=2026}}',
      '{{Bad image list|arquivo=Ficheiro:ImagemVandalizada.jpg|motivo=Vandalismo em lote|administrador=Sysop1|data=2026}}',
      '{{AbuseFilter exemption|filtro=Filtro #28|motivo=Falso positivo em ISBN|beneficiário=EditorBibliotecario|administrador=Sysop1|data=2026}}',
      '{{Standard offer|usuário=EditorRetorno|condição=Tolerância zero|prazo=12 meses|administrador=Sysop2|data=2026}}',
      '{{Copyvio block|usuário=EditorCopiador|ocorrências=4 verbetes|administrador=Sysop1|data=2026}}',
      '{{Global rename|antigo=NomeAntigoGlobal|novo=NomeNovoGlobal|executor=RenomeadorGlobal|data=2026}}',
      '{{2FA reset|usuário=AdminRecuperado|motivo=Perda de autenticador verificada|executor=Steward1|data=2026}}',
      '{{Global bot|robô=InterwikiSyncBot|operador=MantenedorGlobal|tarefa=Sincronização interwiki|steward=StewardGlobal|data=2026}}',
      '{{Community ban|usuário=UsuarioBanido|origem=Consenso #29|administrador=Burocrata1|data=2026}}',
      '{{Emergency desysop|usuário=ContaComprometida|estatuto=Administrador|motivo=Suspeita de invasão|executor=Steward1|data=2026}}',
      '{{Block evasion|usuário=ContaSecundaria|conta_original=UsuarioBloqueado|administrador=Sysop1|data=2026}}',
      '{{BLP suppression|página=Biografia Exemplo|motivo=Alegação sem fontes (BPV)|responsável=Supervisor1|data=2026}}',
      '{{Emergency protect|página=Evento Atual|nível=autoconfirmados|prazo=72 horas|administrador=Sysop1|data=2026}}',
      '{{Importer flag|usuário=EditorImportador|ação=Concedido|escopo=Importação XML|burocrata=Burocrata1|data=2026}}',
      '{{Confirmed flag|usuário=PesquisadorNovo|motivo=Editatona acadêmica verificada|administrador=Sysop1|data=2026}}',
      '{{Account creator|usuário=OrganizadorEvento|evento=Editatona 2026|prazo=7 dias|burocrata=Burocrata1|data=2026}}',
      '{{Patroller flag|usuário=GuardiaoWiki|estatuto=Reversor|ação=Concedido|administrador=Sysop1|data=2026}}',
      '{{Eliminator flag|usuário=EliminadorEleito|ação=Concedido|consenso=89% apoio|burocrata=Burocrata1|data=2026}}',
      '{{Site notice|recurso=MediaWiki:Sitenotice|alteração=Banner da votação anual|responsável=IntAdmin1|data=2026}}',
      '{{Spam whitelist|domínio=repositorio.academico.example|motivo=Fonte primária confiável|administrador=Sysop1|data=2026}}',
      '{{Title whitelist|padrão=Artigo Técnico Especial|motivo=Título legítimo publicado|administrador=Sysop1|data=2026}}',
      '{{Global unblock|usuário=ContaReabilitada|motivo=Titularidade verificada|steward=StewardGlobal|data=2026}}',
      '{{CU audit|usuário=EditorVerificado|caso=Inquérito 2026-22|verificador=CU1|data=2026}}',
      '{{Temp userright|usuário=CoordenadorMutirao|estatuto=Administrador|validade=30 dias|burocrata=Burocrata1|data=2026}}',
      '{{Email unblock|usuário=EditorExemplo|motivo=Canal restabelecido|administrador=Sysop1|data=2026}}',
      '{{History split|origem=Artigo Composto|destino=Subtema Derivado|administrador=Sysop1|data=2026}}',
      '{{IPv6 rangeblock|faixa=2001:db8:abcd::/64|duração=14 dias|motivo=Vandalismo rotativo|administrador=Sysop1|data=2026}}',
      '{{Bureaucrat certification|candidatura=MariaSilva (Admin)|resultado=Aprovada|quórum=91% apoio|burocrata=BurocrataGeral|data=2026}}',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Painel Administrativo');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Eliminação rápida"');
    expect(res.html).toContain('data-template="Eliminação por consenso"');
    expect(res.html).toContain('data-template="Bloqueado"');
    expect(res.html).toContain('data-template="Aviso de bloqueio"');
    expect(res.html).toContain('data-template="Bloqueio de IP"');
    expect(res.html).toContain('192.0.2.0/24');
    expect(res.html).toContain('data-template="Bloqueio desfeito"');
    expect(res.html).toContain('data-template="Proteção em cascata"');
    expect(res.html).toContain('data-template="Pedido de proteção"');
    expect(res.html).toContain('Status: Atendido');
    expect(res.html).toContain('data-template="Histórico fundido"');
    expect(res.html).toContain('data-template="Ocultação de revisão"');
    expect(res.html).toContain('rev-94821');
    expect(res.html).toContain('data-template="Decisão administrativa"');
    expect(res.html).toContain('Decisão: Aprovado');
    expect(res.html).toContain('data-template="Verificação de contas"');
    expect(res.html).toContain('Resultado: Confirmado');
    expect(res.html).toContain('data-template="Estatuto concedido"');
    expect(res.html).toContain('data-template="Remoção de estatuto"');
    expect(res.html).toContain('data-template="Conta renomeada"');
    expect(res.html).toContain('data-template="Conta de bot"');
    expect(res.html).toContain('data-template="Pedido a burocrata"');
    expect(res.html).toContain('data-template="Conta alternativa"');
    expect(res.html).toContain('data-template="Proteção por criação"');
    expect(res.html).toContain('data-template="Proteção de movimentação"');
    expect(res.html).toContain('data-template="Filtro de edições"');
    expect(res.html).toContain('data-template="Bloqueio parcial"');
    expect(res.html).toContain('data-template="Isenção de bloqueio de IP"');
    expect(res.html).toContain('data-template="Revisão editorial"');
    expect(res.html).toContain('#/history/MediaWiki?diff=rev-55');
    expect(res.html).toContain('data-template="Restauro de página"');
    expect(res.html).toContain('data-template="Movimentação administrativa"');
    expect(res.html).toContain('data-template="Importação transwiki"');
    expect(res.html).toContain('data-template="Encerramento de discussão"');
    expect(res.html).toContain('data-template="Sancionamento comunitário"');
    expect(res.html).toContain('data-template="Aprovação de steward"');
    expect(res.html).toContain('data-template="Diff"');
    expect(res.html).toContain('#/history/MediaWiki?diff=rev-2&amp;old=rev-1');
    expect(res.html).toContain('data-template="Proteção de predefinição"');
    expect(res.html).toContain('12 400 páginas');
    expect(res.html).toContain('data-template="Proteção estendida"');
    expect(res.html).toContain('data-template="Proteção pendente"');
    expect(res.html).toContain('data-template="Pedido de edição"');
    expect(res.html).toContain('data-template="Pedido de desbloqueio"');
    expect(res.html).toContain('data-template="Aviso de guerra de edições"');
    expect(res.html).toContain('data-template="Reversão administrativa"');
    expect(res.html).toContain('#/history/MediaWiki?diff=rev-88');
    expect(res.html).toContain('data-template="Lista negra de spam"');
    expect(res.html).toContain('spam-exemplo.invalid');
    expect(res.html).toContain('data-template="Supressão de conta"');
    expect(res.html).toContain('data-template="Conta trancada globalmente"');
    expect(res.html).toContain('data-template="Administrador de interface"');
    expect(res.html).toContain('data-template="Usurpação de conta"');
    expect(res.html).toContain('data-template="Teste de bot"');
    expect(res.html).toContain('WikiManutencaoBot');
    expect(res.html).toContain('data-template="Inatividade administrativa"');
    expect(res.html).toContain('data-template="Lista negra de títulos"');
    expect(res.html).toContain('data-template="Bloqueio automático"');
    expect(res.html).toContain('#84219');
    expect(res.html).toContain('data-template="Alteração de filtro global"');
    expect(res.html).toContain('data-template="Edição em massa autorizada"');
    expect(res.html).toContain('data-template="Verificador de contas nomeado"');
    expect(res.html).toContain('data-template="Supervisor nomeado"');
    expect(res.html).toContain('data-template="Pedido de verificação"');
    expect(res.html).toContain('data-template="Arquivamento administrativo"');
    expect(res.html).toContain('data-template="Isenção de filtro de taxa"');
    expect(res.html).toContain('data-template="Mediação administrativa"');
    expect(res.html).toContain('data-template="Revisão de eliminação"');
    expect(res.html).toContain('data-template="Fusão de contas"');
    expect(res.html).toContain('data-template="Registro de importação em massa"');
    expect(res.html).toContain('data-template="Renúncia de estatuto"');
    expect(res.html).toContain('data-template="Semiproteção"');
    expect(res.html).toContain('data-template="Proteção total"');
    expect(res.html).toContain('data-template="Desproteção de página"');
    expect(res.html).toContain('data-template="Bloqueio de proxy aberto"');
    expect(res.html).toContain('198.51.100.0/24');
    expect(res.html).toContain('data-template="Bloqueio por vandalismo"');
    expect(res.html).toContain('data-template="Aviso de conta imprópria"');
    expect(res.html).toContain('data-template="Omissão de redirecionamento"');
    expect(res.html).toContain('data-template="Eliminação em massa"');
    expect(res.html).toContain('data-template="Alteração de etiqueta de edição"');
    expect(res.html).toContain('data-template="Burocrata nomeado"');
    expect(res.html).toContain('data-template="Administrador nomeado"');
    expect(res.html).toContain('data-template="Ocultação de registro administrativo"');
    expect(res.html).toContain('data-template="Sanção discricionária"');
    expect(res.html).toContain('data-template="Decisão de arbitragem"');
    expect(res.html).toContain('data-template="Contribuição paga não declarada"');
    expect(res.html).toContain('data-template="Bloqueio de criação de conta"');
    expect(res.html).toContain('203.0.113.0/24');
    expect(res.html).toContain('data-template="Restrição de comunicação"');
    expect(res.html).toContain('data-template="Eliminação de arquivo"');
    expect(res.html).toContain('data-template="Reversão de arquivo"');
    expect(res.html).toContain('data-template="Bloqueio de mídia externa"');
    expect(res.html).toContain('data-template="Exceção de filtro de edições"');
    expect(res.html).toContain('data-template="Desbloqueio condicionado"');
    expect(res.html).toContain('data-template="Sanção por violação autoral"');
    expect(res.html).toContain('data-template="Renomeação global"');
    expect(res.html).toContain('data-template="Redefinição de autenticação 2FA"');
    expect(res.html).toContain('data-template="Autorização de bot global"');
    expect(res.html).toContain('data-template="Banimento comunitário"');
    expect(res.html).toContain('data-template="Remoção emergencial de estatuto"');
    expect(res.html).toContain('data-template="Desvio de bloqueio"');
    expect(res.html).toContain('data-template="Revisão de texto oculto"');
    expect(res.html).toContain('data-template="Proteção por vandalismo em massa"');
    expect(res.html).toContain('data-template="Estatuto de importador"');
    expect(res.html).toContain('data-template="Estatuto de isento de captcha"');
    expect(res.html).toContain('data-template="Estatuto de criador de contas"');
    expect(res.html).toContain('data-template="Estatuto de patrulheiro"');
    expect(res.html).toContain('data-template="Estatuto de eliminador"');
    expect(res.html).toContain('data-template="Alteração de configuração local"');
    expect(res.html).toContain('data-template="Lista branca de spam"');
    expect(res.html).toContain('data-template="Lista branca de títulos"');
    expect(res.html).toContain('data-template="Desbloqueio global"');
    expect(res.html).toContain('data-template="Auditoria de CheckUser concluída"');
    expect(res.html).toContain('data-template="Concessão temporária de estatuto"');
    expect(res.html).toContain('data-template="Desbloqueio de e-mail"');
    expect(res.html).toContain('data-template="Transferência de histórico administrativa"');
    expect(res.html).toContain('data-template="Bloqueio de faixa IPv6"');
    expect(res.html).toContain('2001:db8:abcd::/64');
    expect(res.html).toContain('data-template="Homologação de candidatura burocrata"');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Bloqueado|duração=7 dias|motivo=<script>alert(1)</script>}}',
      '{{Estatuto concedido|usuário=<img src=x onerror=alert(1)>|estatuto=Administrador}}',
      '{{Diff|página=Artigo|revisão=rev-2|rótulo=<script>xss()</script>}}',
      '{{Lista negra de spam|domínio=<script>xss()</script>|motivo=Spam}}',
      '{{Administrador de interface|usuário=<img src=x onerror=alert(1)>}}',
      '{{Lista negra de títulos|padrão=<script>xss()</script>|motivo=Teste}}',
      '{{Fusão de contas|conta_local=<img src=x onerror=alert(1)>|conta_destino=Destino}}',
      '{{Semiproteção|motivo=<script>alert(2)</script>}}',
      '{{Eliminação em massa|alvo=<img src=x onerror=alert(1)>|quantidade=5 páginas}}',
      '{{Decisão de arbitragem|caso=<script>xss()</script>|deliberação=Ok}}',
      '{{Contribuição paga não declarada|usuário=<script>xss()</script>|alvo=Empresa}}',
      '{{Banimento comunitário|usuário=<img src=x onerror=alert(1)>|origem=Caso 1}}',
      '{{Desvio de bloqueio|usuário=<script>xss()</script>|conta_original=Alvo}}',
      '{{Bloqueio de faixa IPv6|faixa=2001:db8::/64|duração=7 dias|motivo=<img src=x onerror=alert(1)>}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Admin');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).toContain('&lt;img src=x onerror=alert(1)&gt;');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Eliminação rápida}}',
        '{{Estatuto concedido|usuário=Editor1}}',
        '{{Conta de bot|operador=Dev1}}',
        '{{Bloqueio parcial|escopo=Artigo A}}',
        '{{Diff|página=MediaWiki}}',
        '{{Pedido de edição|página=MediaWiki}}',
        '{{Teste de bot|robô=WikiBot}}',
        '{{Fusão de contas|conta_local=ContaA}}',
        '{{Mediação administrativa|página=Artigo B}}',
        '{{Eliminação em massa|alvo=ContaSpam}}',
        '{{Decisão de arbitragem|caso=Caso-1}}',
        '{{Autorização de bot global|robô=GlobalBot}}',
        '{{Banimento comunitário|usuário=Banido1}}',
        '{{Desvio de bloqueio|usuário=ContaSecundaria}}',
        '{{Concessão temporária de estatuto|usuário=Coord1|estatuto=Administrador}}',
        '{{Homologação de candidatura burocrata|candidatura=CandidatoX}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Eliminação rápida',
      'Estatuto concedido',
      'Conta de bot',
      'Bloqueio parcial',
      'Diff',
      'Pedido de edição',
      'Teste de bot',
      'Fusão de contas',
      'Mediação administrativa',
      'Eliminação em massa',
      'Decisão de arbitragem',
      'Autorização de bot global',
      'Banimento comunitário',
      'Desvio de bloqueio',
      'Concessão temporária de estatuto',
      'Homologação de candidatura burocrata',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['regra']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['estatuto']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['tarefa']);
    expect(analysis.suggestions[3].missingRequiredParams).toEqual(['duração']);
    expect(analysis.suggestions[4].missingRequiredParams).toEqual(['revisão']);
    expect(analysis.suggestions[5].missingRequiredParams).toEqual(['alteração']);
    expect(analysis.suggestions[6].missingRequiredParams).toEqual(['operador']);
    expect(analysis.suggestions[7].missingRequiredParams).toEqual(['conta_destino']);
    expect(analysis.suggestions[8].missingRequiredParams).toEqual(['mediador']);
    expect(analysis.suggestions[9].missingRequiredParams).toEqual(['quantidade']);
    expect(analysis.suggestions[10].missingRequiredParams).toEqual(['deliberação']);
    expect(analysis.suggestions[11].missingRequiredParams).toEqual(['operador']);
    expect(analysis.suggestions[12].missingRequiredParams).toEqual(['origem']);
    expect(analysis.suggestions[13].missingRequiredParams).toEqual(['conta_original']);
    expect(analysis.suggestions[14].missingRequiredParams).toEqual(['validade']);
    expect(analysis.suggestions[15].missingRequiredParams).toEqual(['resultado']);
  });

  it('registers, renders, and validates the 20 new encyclopedic built-in templates across avisos, navegacao, infocaixa, editorial, and dados', () => {
    const builtins = templateService.listBuiltinTemplates();
    const names = new Set(builtins.map(t => t.name));

    for (const expectedName of [
      'Em uso',
      'Prosa',
      'Copidesque',
      'Aviso legal',
      'Navegação por ano',
      'Glossário',
      'Árvore genealógica',
      'Infocaixa rodovia',
      'Infocaixa museu',
      'Infocaixa escritor',
      'Infocaixa navio',
      'Infocaixa hospital',
      'Caixa de citação',
      'Etimologia',
      'Etiqueta de versão',
      'Nota de tradução',
      'Citar relatório',
      'Citar software',
      'Citar patente',
      'OCLC',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{In use|usuário=EditorAtivo|prazo=2 horas|tema=Referências}}',
      '{{Prose|seção=Cronologia|data=2026}}',
      '{{Copy edit|foco=Fluidez textual|data=2026}}',
      '{{Legal disclaimer|jurisdição=Direito Civil}}',
      '{{Year nav|ano=2026|prefixo=Eventos em }}',
      '{{Glossary link|artigo=Glossário de computação|termo=Hipertexto}}',
      '{{Family tree|título=Linhagem|ancestrais=Ascendente A|sujeito=Figura Central|descendentes=Sucessor 1}}',
      '{{Info/Rodovia|nome=BR-116|extensão=4 660 km|início=Fortaleza|término=Jaguarão|jurisdição=Federal}}',
      '{{Info/Museu|nome=Museu Aberto|localização=São Paulo|fundação=1948|acervo=5 000 obras|website=https://exemplo.org}}',
      '{{Info/Escritor|nome=Clarice Lispector|nascimento=1920|nacionalidade=Brasileira|gênero=Romance|obras=A Hora da Estrela}}',
      '{{Info/Navio|nome=NPo Maximiano|tipo=Navio polar|operador=Marinha do Brasil|comprimento=93,4 m|lançamento=1974}}',
      '{{Info/Hospital|nome=Hospital das Clínicas|localização=São Paulo|leitos=2 400|especialidades=Quaternário|fundação=1944}}',
      '{{Quote box|texto=O conhecimento permanece acessível.|autor=Maria Silva|fonte=Ensaios (2025)|alinhamento=centro}}',
      'Raiz {{Etymology|latim|encyclopaedia|instrução geral}}.',
      'Recurso {{Release badge|v2.4.0|status=estável}}.',
      'Expressão ({{Lit|instrução circular|idioma=grego}}).',
      '{{Cite report|autor=IPEA|título=Panorama Digital|número=NT 18|ano=2026|url=https://exemplo.org/relatorio}}',
      '{{Cite software|título=MediaWiki|desenvolvedor=Wikimedia Foundation|versão=1.43|ano=2026|url=https://www.mediawiki.org}}',
      '{{Cite patent|número=BR 10 2024 001234-5|título=Indexação distribuída|titular=Instituto Tecnológico|ano=2025}}',
      'Catálogo {{WorldCat|1023456789}}.',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Teste');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Em uso"');
    expect(res.html).toContain('data-template="Prosa"');
    expect(res.html).toContain('data-template="Copidesque"');
    expect(res.html).toContain('data-template="Aviso legal"');
    expect(res.html).toContain('data-template="Navegação por ano"');
    expect(res.html).toContain('data-template="Glossário"');
    expect(res.html).toContain('data-template="Árvore genealógica"');
    expect(res.html).toContain('data-template="Infocaixa rodovia"');
    expect(res.html).toContain('data-template="Infocaixa museu"');
    expect(res.html).toContain('data-template="Infocaixa escritor"');
    expect(res.html).toContain('data-template="Infocaixa navio"');
    expect(res.html).toContain('data-template="Infocaixa hospital"');
    expect(res.html).toContain('data-template="Caixa de citação"');
    expect(res.html).toContain('data-template="Etimologia"');
    expect(res.html).toContain('data-template="Etiqueta de versão"');
    expect(res.html).toContain('data-template="Nota de tradução"');
    expect(res.html).toContain('data-template="Citar relatório"');
    expect(res.html).toContain('data-template="Citar software"');
    expect(res.html).toContain('data-template="Citar patente"');
    expect(res.html).toContain('data-template="OCLC"');
    expect(res.html).toContain('https://www.worldcat.org/oclc/1023456789');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Em uso|usuário=<script>xss()</script>}}',
      '{{Citar relatório|título=Relatório|url=javascript:alert(1)}}',
      '{{Citar software|título=<img src=x onerror=alert(1)>|url=javascript:alert(2)}}',
      '{{Caixa de citação|texto=<script>alert(3)</script>}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Geral');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).not.toContain('javascript:');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Em uso}}',
        '{{Copidesque}}',
        '{{Etimologia|latim}}',
        '{{Citar patente|número=BR-1}}',
        '{{OCLC}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Em uso',
      'Copidesque',
      'Etimologia',
      'Citar patente',
      'OCLC',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['usuário']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['foco']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['2']);
    expect(analysis.suggestions[3].missingRequiredParams).toEqual(['título']);
    expect(analysis.suggestions[4].missingRequiredParams).toEqual(['1']);
  });

  it('registers, renders, sanitizes, and validates the 25 Wave 5 encyclopedic built-in templates across all categories', () => {
    const builtins = templateService.listBuiltinTemplates();
    const names = new Set(builtins.map(t => t.name));

    for (const expectedName of [
      'Falta de categorização',
      'Tom ensaístico',
      'Muito longo',
      'Enredo longo',
      'Aviso de ficção',
      'Navegação por século',
      'Mapa de rota',
      'Barra de predefinição',
      'Redirecionamento suave',
      'Infocaixa ilha',
      'Infocaixa ponte',
      'Infocaixa usina',
      'Infocaixa telescópio',
      'Infocaixa revista',
      'Infocaixa teatro',
      'Ruby',
      'Amostra de cor',
      'Fórmula química',
      'Botão',
      'Verificar fonte',
      'Arquivo web',
      'Citar discurso',
      'Citar entrevista',
      'Bibcode',
      'LCCN',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{Uncategorized|tema=História|data=2026}}',
      '{{Essay-like|seção=Análise|data=2026}}',
      '{{Very long|tamanho=185 KB|sugestão=Dividir cronologia|data=2026}}',
      '{{Plot|seção=Sinopse|data=2026}}',
      '{{In-universe|obra=Crônicas Estelares|data=2026}}',
      '{{Century nav|século=20|prefixo=Século }}',
      '{{Routemap|título=Linha Norte-Sul|origem=Central|paradas=Praça da Luz; Campus Norte|destino=Terminal}}',
      '{{Navbar|Navbox|rótulo=Atalhos}}',
      '{{Soft redirect|destino=Enciclopedismo|motivo=Título consolidado}}',
      '{{Info/Ilha|nome=Ilha de Santa Catarina|arquipélago=Litoral Catarinense|área=424,4 km²|país=Brasil}}',
      '{{Info/Ponte|nome=Ponte Hercílio Luz|atravessa=Canal do Estreito|comprimento=821 m|inauguração=1926}}',
      '{{Info/Usina|nome=Usina de Itaipu|tipo=Hidrelétrica|potência=14 000 MW|país=Brasil}}',
      '{{Info/Telescópio|nome=James Webb|tipo=Infravermelho|abertura=6,5 m|operação=2022}}',
      '{{Info/Revista|título=Revista Ciência|área=Física|editora=Academia|frequência=Trimestral|issn=1234-5678}}',
      '{{Info/Teatro|nome=Teatro Amazonas|localização=Manaus|capacidade=701 lugares|inauguração=1896}}',
      'Capital {{Furigana|東京|とうきょう}}.',
      'Tom {{Color box|#2563eb|Azul Cobalto}}.',
      'Molécula {{Chem|H2O}} e íon {{Chem2|Ca^2+}}.',
      'Clique em {{Button|Publicar|cor=blue}}.',
      'Trecho disputado{{Verify source|motivo=Conferir tabela|data=2026}}.',
      'Cópia ({{Wayback|url=https://web.archive.org/web/20250101000000/https://exemplo.org|data=2025-01-01}}).',
      '{{Cite speech|orador=Ana Ribeiro|título=Enciclopédias Abertas|evento=Simpósio|local=São Paulo|data=2026|url=https://exemplo.org/fala}}',
      '{{Cite interview|entrevistado=Carlos Mendes|título=Arquitetura Moderna|entrevistador=Luciana Costa|veículo=Jornal|data=2026|url=https://exemplo.org/ent}}',
      'Artigo {{ADS|2024ApJ...960...12A}}.',
      'Autoridade {{Library of Congress|n79021164}}.',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Wave 5');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Falta de categorização"');
    expect(res.html).toContain('data-template="Tom ensaístico"');
    expect(res.html).toContain('data-template="Muito longo"');
    expect(res.html).toContain('data-template="Enredo longo"');
    expect(res.html).toContain('data-template="Aviso de ficção"');
    expect(res.html).toContain('data-template="Navegação por século"');
    expect(res.html).toContain('XVIII');
    expect(res.html).toContain('XXII');
    expect(res.html).toContain('data-template="Mapa de rota"');
    expect(res.html).toContain('data-template="Barra de predefinição"');
    expect(res.html).toContain('data-template="Redirecionamento suave"');
    expect(res.html).toContain('data-template="Infocaixa ilha"');
    expect(res.html).toContain('data-template="Infocaixa ponte"');
    expect(res.html).toContain('data-template="Infocaixa usina"');
    expect(res.html).toContain('data-template="Infocaixa telescópio"');
    expect(res.html).toContain('data-template="Infocaixa revista"');
    expect(res.html).toContain('data-template="Infocaixa teatro"');
    expect(res.html).toContain('data-template="Ruby"');
    expect(res.html).toContain('<ruby');
    expect(res.html).toContain('data-template="Amostra de cor"');
    expect(res.html).toContain('data-template="Fórmula química"');
    expect(res.html).toContain('H<sub>2</sub>O');
    expect(res.html).toContain('data-template="Botão"');
    expect(res.html).toContain('data-template="Verificar fonte"');
    expect(res.html).toContain('data-template="Arquivo web"');
    expect(res.html).toContain('data-template="Citar discurso"');
    expect(res.html).toContain('data-template="Citar entrevista"');
    expect(res.html).toContain('data-template="Bibcode"');
    expect(res.html).toContain('https://ui.adsabs.harvard.edu/abs/2024ApJ...960...12A');
    expect(res.html).toContain('data-template="LCCN"');
    expect(res.html).toContain('https://lccn.loc.gov/n79021164');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Amostra de cor|red;background:url(javascript:alert(1))|<script>xss()</script>}}',
      '{{Arquivo web|url=javascript:alert(1)|título=<img src=x onerror=alert(1)>}}',
      '{{Citar discurso|orador=<script>xss()</script>|título=Teste|url=javascript:alert(2)}}',
      '{{Citar entrevista|entrevistado=A|título=<img src=x onerror=alert(1)>|url=javascript:alert(3)}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Wave 5');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).not.toContain('javascript:');
    expect(safeRes.html).toContain('background-color:#64748b');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Navegação por século}}',
        '{{Mapa de rota|título=Linha 1}}',
        '{{Ruby|東京}}',
        '{{Citar discurso|título=Palestra}}',
        '{{Bibcode}}',
        '{{LCCN}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Navegação por século',
      'Mapa de rota',
      'Ruby',
      'Citar discurso',
      'Bibcode',
      'LCCN',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['século']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['paradas']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['2']);
    expect(analysis.suggestions[3].missingRequiredParams).toEqual(['orador']);
    expect(analysis.suggestions[4].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[5].missingRequiredParams).toEqual(['1']);
  });

  it('registers, renders, sanitizes, and validates the 25 Wave 6 encyclopedic built-in templates across all categories', () => {
    const builtins = templateService.listBuiltinTemplates();
    const names = new Set(builtins.map(t => t.name));

    for (const expectedName of [
      'Revisão por especialista',
      'Contexto temporal',
      'Excesso de citações',
      'Tradução incompleta',
      'Sem notas de rodapé',
      'Navegação por década',
      'Artigo principal da categoria',
      'Ver subpáginas',
      'Série de artigos',
      'Infocaixa aeroporto',
      'Infocaixa ferrovia',
      'Infocaixa vulcão',
      'Infocaixa lago',
      'Infocaixa satélite',
      'Infocaixa partido político',
      'Revelação oculta',
      'Lista ordenada',
      'Caixa de fórmula',
      'Citação em bloco',
      'Bloco de código',
      'Citar áudio',
      'Citar documento oficial',
      'Handle',
      'S2CID',
      'SSRN',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{Expert needed|área=Física Quântica|motivo=Conferir equações|data=2026}}',
      '{{Time-context|trecho=Seção História|data=2026}}',
      '{{Over-quotation|seção=Crítica|data=2026}}',
      '{{Incomplete translation|idioma=inglês|seção=Biografia|data=2026}}',
      '{{No footnotes|artigo=Imprensa|data=2026}}',
      '{{Decade nav|década=2000|prefixo=Década de }}',
      '{{Cat main|artigo=Arquitetura moderna|título=Arquitetura Moderna}}',
      '{{Subpages|raiz=Projeto Enciclopédia|itens=Regras; Arquivo}}',
      '{{Part of a series|título=História da Computação|itens=Ábaco; ENIAC; Transistor|atual=ENIAC}}',
      '{{Info/Aeródromo|nome=Aeroporto de Guarulhos|iata=GRU|icao=SBGR|cidade=São Paulo|inauguração=1985}}',
      '{{Info/Ferrovia|nome=Estrada de Ferro Carajás|extensão=892 km|bitola=1 600 mm|estações=15}}',
      '{{Info/Vulcão|nome=Monte Fuji|altitude=3 776 m|país=Japão|tipo=Estratovulcão}}',
      '{{Info/Lago|nome=Lago Titicaca|área=8 372 km²|profundidade=281 m|país=Peru / Bolívia}}',
      '{{Info/Satélite|nome=SCD-1|agência=INPE|lançamento=1993|órbita=LEO}}',
      '{{Info/Partido político|nome=Partido Exemplo|sigla=PE|ideologia=Social-democracia|país=Brasil}}',
      'Final revelado: {{Inline spoiler|O narrador era o autor|aviso=Ver revelação}}.',
      '{{Ordered list|Passo 1; Passo 2; Passo 3|início=2}}',
      '{{Mathbox|equação=E = mc²|rótulo=Eq. 1|descrição=Relação massa-energia}}',
      '{{Blockquote|texto=Instrumentos de memória coletiva.|autor=Autor Exemplo|obra=Ensaios}}',
      '{{Code block|código=const x = 42;|linguagem=typescript}}',
      '{{Cite audio|autor=Tom Jobim|título=Águas de Março|gravadora=Philips|ano=1972|url=https://exemplo.org/audio}}',
      '{{Cite document|órgão=Arquivo Nacional|título=Ata nº 42|protocolo=AN-2026|data=2026|url=https://exemplo.org/ata}}',
      'Repositório {{HDL|10183/12345}}.',
      'Corpus {{Semantic Scholar|215416146}}.',
      'Paper {{Social Science Research Network|4123456}}.',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Wave 6');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Revisão por especialista"');
    expect(res.html).toContain('data-template="Contexto temporal"');
    expect(res.html).toContain('data-template="Excesso de citações"');
    expect(res.html).toContain('data-template="Tradução incompleta"');
    expect(res.html).toContain('data-template="Sem notas de rodapé"');
    expect(res.html).toContain('data-template="Navegação por década"');
    expect(res.html).toContain('1980');
    expect(res.html).toContain('2020');
    expect(res.html).toContain('data-template="Artigo principal da categoria"');
    expect(res.html).toContain('data-template="Ver subpáginas"');
    expect(res.html).toContain('data-template="Série de artigos"');
    expect(res.html).toContain('data-template="Infocaixa aeroporto"');
    expect(res.html).toContain('data-template="Infocaixa ferrovia"');
    expect(res.html).toContain('data-template="Infocaixa vulcão"');
    expect(res.html).toContain('data-template="Infocaixa lago"');
    expect(res.html).toContain('data-template="Infocaixa satélite"');
    expect(res.html).toContain('data-template="Infocaixa partido político"');
    expect(res.html).toContain('data-template="Revelação oculta"');
    expect(res.html).toContain('data-template="Lista ordenada"');
    expect(res.html).toContain('start="2"');
    expect(res.html).toContain('data-template="Caixa de fórmula"');
    expect(res.html).toContain('data-template="Citação em bloco"');
    expect(res.html).toContain('data-template="Bloco de código"');
    expect(res.html).toContain('data-template="Citar áudio"');
    expect(res.html).toContain('data-template="Citar documento oficial"');
    expect(res.html).toContain('data-template="Handle"');
    expect(res.html).toContain('https://hdl.handle.net/10183/12345');
    expect(res.html).toContain('data-template="S2CID"');
    expect(res.html).toContain('https://api.semanticscholar.org/CorpusID:215416146');
    expect(res.html).toContain('data-template="SSRN"');
    expect(res.html).toContain('https://papers.ssrn.com/sol3/papers.cfm?abstract_id=4123456');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Revelação oculta|<script>xss()</script>|aviso=<img src=x onerror=alert(1)>}}',
      '{{Citar áudio|autor=<script>xss()</script>|título=Disco|url=javascript:alert(1)}}',
      '{{Citar documento oficial|órgão=Órgão|título=<img src=x onerror=alert(1)>|url=javascript:alert(2)}}',
      '{{Bloco de código|código=<script>alert(1)</script>|linguagem=<img src=x onerror=alert(1)>}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Wave 6');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).not.toContain('javascript:');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Navegação por década}}',
        '{{Série de artigos|título=Série X}}',
        '{{Citar áudio|título=Disco}}',
        '{{Citar documento oficial|título=Ata 1}}',
        '{{Handle}}',
        '{{S2CID}}',
        '{{SSRN}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Navegação por década',
      'Série de artigos',
      'Citar áudio',
      'Citar documento oficial',
      'Handle',
      'S2CID',
      'SSRN',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['década']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['itens']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['autor']);
    expect(analysis.suggestions[3].missingRequiredParams).toEqual(['órgão']);
    expect(analysis.suggestions[4].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[5].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[6].missingRequiredParams).toEqual(['1']);
  });

  it('registers and renders Wave 7 built-in Wiki templates (avisos, navegacao, infocaixas, editorial, dados) cleanly', () => {
    const names = new Set(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => t.name));
    const adminTemplates = BUILTIN_MEDIAWIKI_TEMPLATES.filter(t => t.category === 'administracao');
    expect(adminTemplates.length).toBeGreaterThanOrEqual(105);

    for (const expectedName of [
      'Peso indevido',
      'Falta de introdução',
      'Texto em tópicos',
      'Evento futuro',
      'Revisão gramatical',
      'Navegação de portais',
      'Ver categoria',
      'Sumário compacto',
      'Âncora',
      'Infocaixa gênero musical',
      'Infocaixa prato culinário',
      'Infocaixa constelação',
      'Infocaixa mineral',
      'Infocaixa unidade de medida',
      'Infocaixa fonte tipográfica',
      'Árvore de diretórios',
      'Lista de definições',
      'Cartão de diálogo',
      'Separador ponto',
      'Badge de status',
      'Citar boletim',
      'Citar conjunto de dados',
      'JSTOR',
      'Zbl',
      'VIAF',
    ]) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{Undue weight|seção=Controvérsias|motivo=Poucas fontes independentes|data=2026}}',
      '{{Lead missing|tema=Tipografia|data=2026}}',
      '{{Prose timeline|seção=Cronologia|data=2026}}',
      '{{Future|tipo=missão espacial|previsão=2028|data=2026}}',
      '{{Grammar check|seção=Desenvolvimento|observação=Concordância verbal|data=2026}}',
      '{{Portal bar|portais=Ciência; Tecnologia; Software Livre}}',
      '{{Cat see also|categoria=Linguagens de programação|descrição=Verbetes por paradigma}}',
      '{{Compact contents|título=Índice|seções=Introdução; Sintaxe; Referências}}',
      '{{Anchor|def-formal|título=Definição}} Texto marcado.',
      '{{Info/Gênero musical|nome=Bossa Nova|origens=Samba; Jazz|período=Década de 1950|instrumentos=Violão; Piano|subgêneros=Sambalanço}}',
      '{{Info/Prato|nome=Moqueca|origem=Brasil|tipo=Prato principal|ingredientes=Peixe; Leite de coco|temperatura=Quente}}',
      '{{Info/Constelação|nome=Crux|abreviação=Cru|área=68 deg²|estrela_principal=Acrux|hemisfério=Sul}}',
      '{{Info/Mineral|nome=Quartzo|fórmula=SiO₂|classe=Tectossilicato|dureza=7|cor=Incolor}}',
      '{{Info/Unidade|nome=Newton|símbolo=N|grandeza=Força|sistema=SI|equivalência=1 kg·m/s²}}',
      '{{Info/Fonte tipográfica|nome=Helvetica|classificação=Sem serifa|designer=Max Miedinger|ano=1957|fundidora=Haas}}',
      '{{Dir tree|raiz=wiki/|itens=src/; package.json}}',
      '{{Glossary list|título=Glossário|itens=Parsoid: Conversor wikitexto-HTML; Transclusão: Inclusão de predefinição}}',
      '{{Dialogue|falante=Historiador|fala=Manuscritos raros confirmam a data.|contexto=Simpósio}}',
      'Item A {{Middot}} Item B {{Bullet|estilo=dash}} Item C',
      'Estado: {{Status badge|Estável|tom=success}}.',
      '{{Cite mailing list|autor=Núcleo Dev|título=Versão LTS|lista=dev-announce|data=2026-04-12|url=https://exemplo.org/lista}}',
      '{{Cite dataset|publicador=IBGE|título=Censo Consolidado|versão=v2.1|ano=2025|url=https://exemplo.org/dataset}}',
      'Artigo {{Jstor|10.2307/409142}}.',
      'Resenha {{zbMATH|1485.68001}}.',
      'Autoridade {{Autoridade VIAF|76318082}}.',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Wave 7');
    expect(res.missingTemplates).toEqual([]);
    expect(res.html).toContain('data-template="Peso indevido"');
    expect(res.html).toContain('data-template="Falta de introdução"');
    expect(res.html).toContain('data-template="Texto em tópicos"');
    expect(res.html).toContain('data-template="Evento futuro"');
    expect(res.html).toContain('data-template="Revisão gramatical"');
    expect(res.html).toContain('data-template="Navegação de portais"');
    expect(res.html).toContain('Portal Ciência');
    expect(res.html).toContain('data-template="Ver categoria"');
    expect(res.html).toContain('Categoria:Linguagens de programação');
    expect(res.html).toContain('data-template="Sumário compacto"');
    expect(res.html).toContain('data-template="Âncora"');
    expect(res.html).toContain('data-template="Infocaixa gênero musical"');
    expect(res.html).toContain('data-template="Infocaixa prato culinário"');
    expect(res.html).toContain('data-template="Infocaixa constelação"');
    expect(res.html).toContain('data-template="Infocaixa mineral"');
    expect(res.html).toContain('data-template="Infocaixa unidade de medida"');
    expect(res.html).toContain('data-template="Infocaixa fonte tipográfica"');
    expect(res.html).toContain('data-template="Árvore de diretórios"');
    expect(res.html).toContain('data-template="Lista de definições"');
    expect(res.html).toContain('data-template="Cartão de diálogo"');
    expect(res.html).toContain('data-template="Separador ponto"');
    expect(res.html).toContain('data-template="Badge de status"');
    expect(res.html).toContain('data-template="Citar boletim"');
    expect(res.html).toContain('data-template="Citar conjunto de dados"');
    expect(res.html).toContain('data-template="JSTOR"');
    expect(res.html).toContain('https://www.jstor.org/stable/10.2307/409142');
    expect(res.html).toContain('data-template="Zbl"');
    expect(res.html).toContain('https://zbmath.org/?q=an:1485.68001');
    expect(res.html).toContain('data-template="VIAF"');
    expect(res.html).toContain('https://viaf.org/viaf/76318082');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Citar boletim|autor=<script>xss()</script>|título=Boletim|url=javascript:alert(1)}}',
      '{{Citar conjunto de dados|publicador=Org|título=<img src=x onerror=alert(1)>|url=javascript:alert(2)}}',
      '{{Badge de status|<script>alert(1)</script>}}',
      '{{Cartão de diálogo|falante=<script>xss()</script>|fala=<img src=x onerror=alert(1)>}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Wave 7');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).not.toContain('javascript:');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Navegação de portais}}',
        '{{Ver categoria}}',
        '{{Sumário compacto}}',
        '{{Âncora}}',
        '{{Árvore de diretórios|raiz=app/}}',
        '{{Badge de status}}',
        '{{Citar boletim|título=Aviso}}',
        '{{Citar conjunto de dados|título=Base}}',
        '{{JSTOR}}',
        '{{Zbl}}',
        '{{VIAF}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Navegação de portais',
      'Ver categoria',
      'Sumário compacto',
      'Âncora',
      'Árvore de diretórios',
      'Badge de status',
      'Citar boletim',
      'Citar conjunto de dados',
      'JSTOR',
      'Zbl',
      'VIAF',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['portais']);
    expect(analysis.suggestions[4].missingRequiredParams).toEqual(['itens']);
    expect(analysis.suggestions[6].missingRequiredParams).toEqual(['autor']);
    expect(analysis.suggestions[7].missingRequiredParams).toEqual(['publicador']);
    expect(analysis.suggestions[8].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[9].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[10].missingRequiredParams).toEqual(['1']);
  });

  it('registers and renders Wave 8 built-in Wiki templates (avisos, navegacao, infocaixas, editorial, dados) cleanly', () => {
    const names = new Set(BUILTIN_MEDIAWIKI_TEMPLATES.map(t => t.name));
    const ids = BUILTIN_MEDIAWIKI_TEMPLATES.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);

    const adminTemplates = BUILTIN_MEDIAWIKI_TEMPLATES.filter(t => t.category === 'administracao');
    expect(adminTemplates.length).toBeGreaterThanOrEqual(105);

    const wave8Names = [
      'Falta de relevância',
      'Estilo jornalístico',
      'Fusão reversa',
      'Links externos excessivos',
      'Reciclagem de texto',
      'Navegação de capítulo',
      'Página de discussão',
      'Ver seção',
      'Índice alfabético numérico',
      'Infocaixa composto químico',
      'Infocaixa festival',
      'Infocaixa reserva natural',
      'Infocaixa satélite artificial',
      'Infocaixa emissora',
      'Infocaixa ordem religiosa',
      'Nota lateral',
      'Lista de prós e contras',
      'Fala com tradução',
      'Atalho de teclado',
      'Comparação lado a lado',
      'MR',
      'OL',
      'HAL',
      'Citar norma técnica',
      'Citar tratado',
    ];
    for (const expectedName of wave8Names) {
      expect(names.has(expectedName)).toBe(true);
    }

    const wikitext = [
      '{{Undue prominence|seção=Curiosidades|motivo=Detalhes triviais|data=2026}}',
      '{{News release|seção=Lançamento|data=2026}}',
      '{{Merge from|origem=Subartigo Técnico|motivo=Unificar conteúdo|data=2026}}',
      '{{External links|seção=Ligações externas|data=2026}}',
      '{{Cleanup rewrite|seção=História|motivo=Padronizar prosa|data=2026}}',
      '{{Chapter nav|anterior=Cap I|atual=Cap II|próximo=Cap III}}',
      '{{Talk header link|página=Discussão:Wikitext|assunto=Convenção de nomes}}',
      '{{See section|artigo=Arquitetura Web|seção=Camada de Dados}}',
      '{{Numeric ToC|título=Índice Geral|prefixo=idx}}',
      '{{Chembox|nome=Etanol|fórmula=C₂H₅OH|massa_molar=46,07 g/mol|cas=64-17-5|aparência=Líquido incolor}}',
      '{{Info/Festival|nome=Festival de Gramado|local=Gramado|datas=Agosto|gênero=Cinema|fundação=1973}}',
      '{{Info/Reserva natural|nome=Parque da Tijuca|país=Brasil|área=39,58 km²|bioma=Mata Atlântica|criação=1961}}',
      '{{Info/Satélite artificial|nome=SCD-1|operador=INPE|lançamento=1993|órbita=LEO|missão=Meteorologia}}',
      '{{Info/Emissora|nome=TV Cultura|país=Brasil|fundação=1969|sede=São Paulo|slogan=Educação e cultura}}',
      '{{Info/Ordem religiosa|nome=Ordem de São Bento|fundador=Bento de Núrsia|fundação=529|sede=Monte Cassino|carisma=Ora et labora}}',
      '{{Sidenote|título=Observação|Texto de apoio lateral.}}',
      '{{Pros and cons|título=Comparativo|prós=Rápido; Simples|contras=Rígido; Limitado}}',
      '{{Interlinear|idioma=Latim|original=Cogito, ergo sum|tradução=Penso, logo existo}}',
      'Atalho: {{Key combo|Ctrl|Shift|S}}.',
      '{{Side by side|esquerda_título=Antes|esquerda=Texto inicial|direita_título=Depois|direita=Texto revisado}}',
      'Resenha {{MathSciNet|1485001}}.',
      'Livro {{Open Library|OL7353617M}}.',
      'Depósito {{HAL-SHS|hal-01234567}}.',
      '{{Cite standard|órgão=ABNT|código=NBR 6023|título=Referências|ano=2018|url=https://exemplo.org/nbr6023}}',
      '{{Cite treaty|título=Tratado de Tordesilhas|signatários=Portugal e Castela|local=Tordesilhas|ano=1494|url=https://exemplo.org/tratado}}',
    ].join('\n\n');

    const res = clientParsoid.parse(wikitext, 'Enciclopédia Wave 8');
    expect(res.missingTemplates).toEqual([]);
    for (const expectedName of wave8Names) {
      expect(res.html).toContain(`data-template="${expectedName}"`);
    }
    expect(res.html).toContain('https://mathscinet.ams.org/mathscinet-getitem?mr=1485001');
    expect(res.html).toContain('https://openlibrary.org/books/OL7353617M');
    expect(res.html).toContain('https://hal.science/hal-01234567');
    expect(res.html).not.toContain('border-l-4');

    const unsafe = [
      '{{Citar norma técnica|código=<script>xss()</script>|título=Norma|url=javascript:alert(1)}}',
      '{{Citar tratado|título=<img src=x onerror=alert(1)>|url=javascript:alert(2)}}',
      '{{Nota lateral|<script>alert(1)</script>}}',
      '{{Lista de prós e contras|prós=<script>x()</script>|contras=<img src=x onerror=alert(1)>}}',
    ].join('\n\n');
    const safeRes = clientParsoid.parse(unsafe, 'Segurança Wave 8');
    expect(safeRes.html).not.toContain('<script>');
    expect(safeRes.html).not.toContain('<img ');
    expect(safeRes.html).not.toContain('javascript:');

    const analysis = templateService.analyzeTemplateSyntaxSuggestions(
      [
        '{{Fusão reversa}}',
        '{{Navegação de capítulo}}',
        '{{Página de discussão}}',
        '{{Ver seção|artigo=Wiki}}',
        '{{Nota lateral}}',
        '{{Lista de prós e contras|prós=Bom}}',
        '{{Fala com tradução|original=Hello}}',
        '{{Atalho de teclado}}',
        '{{Comparação lado a lado|esquerda=A}}',
        '{{MR}}',
        '{{OL}}',
        '{{HAL}}',
        '{{Citar norma técnica|código=ISO 8601}}',
        '{{Citar tratado}}',
      ].join('\n')
    );
    expect(analysis.suggestions.map(s => s.templateName)).toEqual([
      'Fusão reversa',
      'Navegação de capítulo',
      'Página de discussão',
      'Ver seção',
      'Nota lateral',
      'Lista de prós e contras',
      'Fala com tradução',
      'Atalho de teclado',
      'Comparação lado a lado',
      'MR',
      'OL',
      'HAL',
      'Citar norma técnica',
      'Citar tratado',
    ]);
    expect(analysis.suggestions[0].missingRequiredParams).toEqual(['origem']);
    expect(analysis.suggestions[1].missingRequiredParams).toEqual(['atual']);
    expect(analysis.suggestions[2].missingRequiredParams).toEqual(['página']);
    expect(analysis.suggestions[3].missingRequiredParams).toEqual(['seção']);
    expect(analysis.suggestions[4].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[5].missingRequiredParams).toEqual(['contras']);
    expect(analysis.suggestions[6].missingRequiredParams).toEqual(['tradução']);
    expect(analysis.suggestions[7].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[8].missingRequiredParams).toEqual(['direita']);
    expect(analysis.suggestions[9].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[10].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[11].missingRequiredParams).toEqual(['1']);
    expect(analysis.suggestions[12].missingRequiredParams).toEqual(['título']);
    expect(analysis.suggestions[13].missingRequiredParams).toEqual(['título']);
  });
});

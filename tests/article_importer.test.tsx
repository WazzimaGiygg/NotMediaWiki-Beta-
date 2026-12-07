import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';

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
  getDocs: vi.fn(async () => ({ forEach: () => {}, docs: [] })),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import app from '../server/app';
import { centralAuthService } from '../server/services/auth';
import {
  assertSafePublicNonWikipediaUrl,
  discoverTrendingInternetArticlesForWiki,
  importExternalUrlToWiki,
} from '../server/services/articleImporter';
import {
  convertArticleMetadataConfigToArticle,
  convertExtensionConfigToArticle,
  convertSiteConfigurationsToMasterArticle,
  extractWikiContentFromHtml,
  filterNonWikipediaSources,
  formatExternalArticleAsWikitext,
  isExcludedWikipediaHost,
} from '../src/utils/wikiArticleImporter';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import { INITIAL_ARTICLES } from '../server/data/seedData';
import { WikiArticleImporter } from '../src/components/WikiArticleImporter';
import { SpecialPagesHub } from '../src/components/SpecialPagesHub';
import { FirebaseSync } from '../src/components/FirebaseSync';
import { ImportPage } from '../src/components/ImportPage';
import { HomeScreen } from '../src/components/HomeScreen';
import { BureaucratPage } from '../src/components/BureaucratPage';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { Header } from '../src/components/Header';

describe('Wiki Article Importer, Configuration Converter & Non-Wikipedia Internet Importer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strictly detects and excludes Wikipedia and sister Wikimedia domains from URLs and citations', () => {
    expect(isExcludedWikipediaHost('https://pt.wikipedia.org/wiki/Brasil')).toBe(true);
    expect(isExcludedWikipediaHost('https://en.m.wikipedia.org/wiki/Quantum_computing')).toBe(true);
    expect(isExcludedWikipediaHost('https://commons.wikimedia.org/wiki/Main_Page')).toBe(true);
    expect(isExcludedWikipediaHost('https://www.wikidata.org/wiki/Q42')).toBe(true);
    expect(isExcludedWikipediaHost('https://pt.wiktionary.org/wiki/wiki')).toBe(true);

    expect(isExcludedWikipediaHost('https://agenciabrasil.ebc.com.br/geral/noticia/2026')).toBe(false);
    expect(isExcludedWikipediaHost('https://www.bbc.com/portuguese/articles/c12345')).toBe(false);
    expect(isExcludedWikipediaHost('https://www.nature.com/articles/s41586-026-0001')).toBe(false);

    const filtered = filterNonWikipediaSources([
      { title: 'Artigo - Wikipédia', url: 'https://pt.wikipedia.org/wiki/Ciencia' },
      { title: 'Wikimedia Commons', url: 'https://commons.wikimedia.org/wiki/File:Test.png' },
      { title: 'Descoberta Científica — Nature', url: 'https://www.nature.com/articles/test-1', publisher: 'Nature' },
      { title: 'Reportagem Especial — BBC', url: 'https://www.bbc.com/portuguese/articles/test-2', publisher: 'BBC' },
    ]);

    expect(filtered).toHaveLength(2);
    expect(filtered.every(s => !isExcludedWikipediaHost(s.url))).toBe(true);

    expect(() =>
      formatExternalArticleAsWikitext({
        title: 'Somente Wikipédia',
        summary: 'Teste',
        sources: [{ title: 'Wikipédia', url: 'https://en.wikipedia.org/wiki/Test' }],
      })
    ).toThrow(/Wikipédia/i);
  });

  it('converts active Wiki-site configurations, extensions, and current articles into Wiki articles', () => {
    const extArticle = convertExtensionConfigToArticle(DEFAULT_EXTENSIONS[0]);
    expect(extArticle.slug).toContain('Projeto:Configuracao_');
    expect(extArticle.namespace).toBe(4);
    expect(extArticle.wikitext).toContain('== Parâmetros de Configuração ==');
    expect(extArticle.wikitext).toContain('class="wikitable"');
    expect(extArticle.wikitext).toContain('[[Categoria:Configurações do Sistema]]');

    const masterArticle = convertSiteConfigurationsToMasterArticle({
      siteName: 'NotMediaWiki | Projetos WazzimaGiygg',
      siteSubtitle: 'Enciclopédia colaborativa oficial',
      activeThemeName: 'Vector Light',
      extensions: DEFAULT_EXTENSIONS,
      allowedDomains: [{ domain: 'wazzimagiygg.com', status: 'trusted', description: 'Domínio principal' }],
      geoIpBlockedCities: ["Santa Bárbara d'Oeste"],
      antiSpamEnabled: true,
      antiSpamSensitivity: 'balanced',
    });

    expect(masterArticle.slug).toBe('Projeto:Configuracoes_do_Wiki-site');
    expect(masterArticle.wikitext).toContain("Santa Bárbara d'Oeste");
    expect(masterArticle.wikitext).toContain('Matriz de Extensões Instaladas');
    expect(masterArticle.wikitext).toContain('wazzimagiygg.com');

    const articleConfig = convertArticleMetadataConfigToArticle(INITIAL_ARTICLES[0]);
    expect(articleConfig.slug).toContain('Projeto:Configuracao_Artigo_');
    expect(articleConfig.wikitext).toContain(INITIAL_ARTICLES[0].slug);
    expect(articleConfig.wikitext).toContain('[[Categoria:Configurações de Artigos]]');
  });

  it('extracts HTML content and formats external articles into Wiki format without Wikipedia links', () => {
    const html = `
      <html>
        <head>
          <title>Avanços em Fusão Nuclear | Revista Ciência Hoje</title>
          <meta name="description" content="Novo marco experimental em energia limpa." />
          <meta name="author" content="Marina Costa" />
          <meta property="article:published_time" content="2026-10-15" />
        </head>
        <body>
          <main>
            <h1>Avanços em Fusão Nuclear</h1>
            <h2>Resultados Recentes</h2>
            <p>Pesquisadores alcançaram ganho líquido de energia sustentado em reator experimental de alto desempenho.</p>
            <p>Mais detalhes em <a href="https://pt.wikipedia.org/wiki/Fusao_nuclear">artigo na Wikipédia</a> e no <a href="https://www.nature.com/articles/fusion-2026">relatório técnico oficial</a>.</p>
          </main>
        </body>
      </html>
    `;

    const extracted = extractWikiContentFromHtml(html, 'https://cienciahoje.org.br/fusao-nuclear-2026');
    expect(extracted.title).toContain('Avanços em Fusão Nuclear');
    expect(extracted.author).toBe('Marina Costa');
    expect(extracted.sources.some(s => s.url.includes('cienciahoje.org.br'))).toBe(true);
    expect(extracted.sources.some(s => s.url.includes('nature.com'))).toBe(true);
    expect(extracted.sources.some(s => s.url.includes('wikipedia.org'))).toBe(false);

    const formatted = formatExternalArticleAsWikitext({
      title: extracted.title,
      summary: extracted.summary,
      author: extracted.author,
      publishedAt: extracted.publishedAt,
      sections: extracted.sections,
      sources: extracted.sources,
      topic: 'Ciência & Energia',
    });

    expect(formatted.wikitext).toContain('{{Infobox artigo');
    expect(formatted.wikitext).toContain('<ref name="fonte-1">');
    expect(formatted.wikitext).toContain('== Fontes e Referências ==');
    expect(formatted.wikitext).toContain('<references />');
    expect(formatted.wikitext).not.toContain('wikipedia.org');
  });

  it('discovers most-read internet articles via mocked Gemini Search Grounding while filtering out Wikipedia', async () => {
    const mockAiClient = {
      models: {
        generateContent: vi.fn(async () => ({
          text: JSON.stringify([
            {
              title: 'Missão Espacial Europa Clipper',
              topic: 'Ciência & Astronomia',
              summary: 'Sonda inicia mapeamento detalhado de oceano subterrâneo em lua de Júpiter.',
              estimatedPopularity: 'Top 5 mundial em ciência',
              publishedAt: '2026',
              categories: ['Astronomia', 'Exploração Espacial'],
              sections: [
                {
                  heading: 'Objetivos Científicos',
                  body: 'A missão analisa assinaturas térmicas e químicas na superfície congelada de Europa.',
                },
              ],
            },
          ]),
          candidates: [
            {
              groundingMetadata: {
                webSearchQueries: ['artigos mais lidos ciência exploração espacial'],
                groundingChunks: [
                  { web: { uri: 'https://en.wikipedia.org/wiki/Europa_Clipper', title: 'Europa Clipper - Wikipedia' } },
                  { web: { uri: 'https://www.nasa.gov/europa-clipper', title: 'NASA Europa Clipper Official Portal' } },
                  { web: { uri: 'https://www.bbc.com/news/science-europa-2026', title: 'BBC Science Report' } },
                ],
              },
            },
          ],
        })),
      },
    } as any;

    const result = await discoverTrendingInternetArticlesForWiki({
      topic: 'Ciência & Astronomia',
      language: 'pt',
      limit: 3,
      aiClient: mockAiClient,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].slug).toBe('Missao_Espacial_Europa_Clipper');
    expect(result.items[0].wikitext).toContain('nasa.gov');
    expect(result.items[0].wikitext).not.toContain('wikipedia.org');
    expect(result.groundingSources.every(s => !isExcludedWikipediaHost(s.url))).toBe(true);
  });

  it('enforces SSRF protection, Wikipedia domain exclusion, and strict bureaucrat/admin RBAC on Express routes', async () => {
    // 1. Unauthenticated requests blocked with 401
    const unauthRes = await request(app)
      .post('/api/v1/import/from-url')
      .send({ url: 'https://www.bbc.com/portuguese' });
    expect(unauthRes.status).toBe(401);

    // 1b. Non-admin editor blocked with 403 across all /import/* endpoints
    const editorToken = 'Bearer test-token-regular-editor:editor@example.com';
    const editorUrlRes = await request(app)
      .post('/api/v1/import/from-url')
      .set('Authorization', editorToken)
      .send({ url: 'https://www.bbc.com/portuguese' });
    expect(editorUrlRes.status).toBe(403);

    const editorTrendingRes = await request(app)
      .post('/api/v1/import/trending-internet')
      .set('Authorization', editorToken)
      .send({ topic: 'Geral', language: 'pt' });
    expect(editorTrendingRes.status).toBe(403);

    const editorBatchRes = await request(app)
      .post('/api/v1/import/batch')
      .set('Authorization', editorToken)
      .send({
        articles: [{ slug: 'Teste_Editor', title: 'Teste Editor', wikitext: 'Texto de teste.' }],
      });
    expect(editorBatchRes.status).toBe(403);

    // 1c. centralAuthService import permission matrix
    expect(
      centralAuthService.checkPermission(
        { id: 'u-editor', username: 'Editor', role: 'editor', editCount: 1, avatar: 'ED' },
        'import'
      ).allowed
    ).toBe(false);
    expect(
      centralAuthService.checkPermission(
        { id: 'u-mod', username: 'Mod', role: 'moderator', editCount: 1, avatar: 'MO' },
        'import'
      ).allowed
    ).toBe(false);
    expect(
      centralAuthService.checkPermission(
        { id: 'u-sysop', username: 'Admin', role: 'sysop', editCount: 1, avatar: 'AD' },
        'import'
      ).allowed
    ).toBe(true);
    expect(
      centralAuthService.checkPermission(
        { id: 'u-bur', username: 'Burocrata', role: 'bureaucrat', editCount: 1, avatar: 'BU' },
        'import'
      ).allowed
    ).toBe(true);

    const adminToken = 'Bearer test-token-importer-admin:pedrohenriquecardonaperes@gmail.com';

    // 2. Wikipedia URL explicitly rejected for bureaucrats/admins as well
    const wikiUrlRes = await request(app)
      .post('/api/v1/import/from-url')
      .set('Authorization', adminToken)
      .send({ url: 'https://pt.wikipedia.org/wiki/MediaWiki' });
    expect(wikiUrlRes.status).toBe(400);
    expect(wikiUrlRes.body.code).toBe('WIKIPEDIA_EXCLUDED');

    // 3. SSRF loopback & cloud metadata IPs blocked
    const loopbackRes = await request(app)
      .post('/api/v1/import/from-url')
      .set('Authorization', adminToken)
      .send({ url: 'http://127.0.0.1:3000/api/v1/content/articles' });
    expect(loopbackRes.status).toBe(403);
    expect(loopbackRes.body.code).toBe('SSRF_BLOCKED');

    const metadataRes = await request(app)
      .post('/api/v1/import/from-url')
      .set('Authorization', adminToken)
      .send({ url: 'http://169.254.169.254/latest/meta-data/' });
    expect(metadataRes.status).toBe(403);
    expect(metadataRes.body.code).toBe('SSRF_BLOCKED');

    await expect(assertSafePublicNonWikipediaUrl('http://10.0.0.1/internal')).rejects.toThrow(/SSRF/i);

    // 4. Redirect to Wikipedia caught during importExternalUrlToWiki
    const mockRedirectToWikiFetch = vi.fn(async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'https://en.wikipedia.org/wiki/Main_Page' },
      })
    ) as unknown as typeof fetch;

    await expect(
      importExternalUrlToWiki({
        url: 'https://1.1.1.1/redirect-test',
        fetchImpl: mockRedirectToWikiFetch,
      })
    ).rejects.toThrow(/Wikipédia/i);

    // 5. Batch import of current/config articles saves cleanly for bureaucrat/sysop
    const masterConfig = convertSiteConfigurationsToMasterArticle({
      siteName: 'NotMediaWiki',
      extensions: DEFAULT_EXTENSIONS.slice(0, 3),
    });

    const batchRes = await request(app)
      .post('/api/v1/import/batch')
      .set('Authorization', adminToken)
      .send({
        articles: [
          {
            slug: masterConfig.slug,
            title: masterConfig.title,
            wikitext: masterConfig.wikitext,
            summary: masterConfig.summary,
            comment: masterConfig.comment,
            namespace: masterConfig.namespace,
          },
        ],
      });

    expect(batchRes.status).toBe(201);
    expect(batchRes.body.success).toBe(true);
    expect(batchRes.body.importedSlugs).toContain(masterConfig.slug);
  });

  it('allows WikiArticleImporter and Special:Import only for bureaucrats and administrators', () => {
    const regularEditor = {
      id: 'usr-ed',
      username: 'EditorComum',
      role: 'editor' as const,
      editCount: 5,
      avatar: 'EC',
    };
    const moderator = {
      id: 'usr-mod',
      username: 'Moderador',
      role: 'moderator' as const,
      editCount: 15,
      avatar: 'MO',
    };
    const sysopUser = {
      id: 'usr-sysop',
      username: 'AdminSysop',
      role: 'sysop' as const,
      editCount: 40,
      avatar: 'AS',
    };
    const bureaucratUser = {
      id: 'usr-bur',
      username: 'Burocrata',
      role: 'bureaucrat' as const,
      editCount: 99,
      avatar: 'BU',
    };

    // Unauthenticated, editor, and moderator see restricted notice
    const anonImporterHtml = renderToStaticMarkup(<WikiArticleImporter currentUser={null} />);
    expect(anonImporterHtml).toContain('wiki-article-importer-restricted');
    expect(anonImporterHtml).toContain('Acesso Restrito');
    expect(anonImporterHtml).not.toContain('Buscar Artigos Mais Lidos da Internet');

    const editorSpecialHtml = renderToStaticMarkup(
      <SpecialPagesHub
        initialSpecialPage="Import"
        currentUser={regularEditor}
        onNavigateArticle={() => {}}
        onOpenEdit={() => {}}
        onOpenHistory={() => {}}
      />
    );
    expect(editorSpecialHtml).toContain('special-import-restricted');
    expect(editorSpecialHtml).not.toContain('wiki-article-importer');
    expect(editorSpecialHtml).not.toContain('Ingestão Avançada de Dump XML');

    const modFirebaseHtml = renderToStaticMarkup(
      <FirebaseSync currentUser={moderator} onNavigateArticle={() => {}} />
    );
    expect(modFirebaseHtml).toContain('wiki-article-importer-restricted');

    // Administrator (sysop) and Bureaucrat receive full importer & config converter UI
    const sysopImporterHtml = renderToStaticMarkup(<WikiArticleImporter currentUser={sysopUser} />);
    expect(sysopImporterHtml).toContain('Importador Universal de Artigos Wiki');
    expect(sysopImporterHtml).toContain('Wikipédia Excluída');
    expect(sysopImporterHtml).toContain('Mais Lidos da Internet');
    expect(sysopImporterHtml).toContain('Artigos Atuais');

    const bureaucratSpecialHtml = renderToStaticMarkup(
      <SpecialPagesHub
        initialSpecialPage="Import"
        currentUser={bureaucratUser}
        onNavigateArticle={() => {}}
        onOpenEdit={() => {}}
        onOpenHistory={() => {}}
      />
    );
    expect(bureaucratSpecialHtml).toContain('wiki-article-importer');
    expect(bureaucratSpecialHtml).toContain('Ingestão Avançada de Dump XML');

    const bureaucratFirebaseHtml = renderToStaticMarkup(
      <FirebaseSync currentUser={bureaucratUser} onNavigateArticle={() => {}} />
    );
    expect(bureaucratFirebaseHtml).toContain('Importar Todos os Artigos Atuais + Configurações para o Banco');
  });

  it('renders dedicated ImportPage and navigation entry buttons strictly for bureaucrats and administrators', () => {
    const editorUser = {
      id: 'usr-ed2',
      username: 'EditorNormal',
      role: 'editor' as const,
      editCount: 3,
      avatar: 'EN',
    };
    const sysopUser = {
      id: 'usr-sysop2',
      username: 'AdminGeral',
      role: 'sysop' as const,
      editCount: 25,
      avatar: 'AG',
    };
    const bureaucratUser = {
      id: 'usr-bur2',
      username: 'BurocrataMaster',
      role: 'bureaucrat' as const,
      editCount: 55,
      avatar: 'BM',
    };

    // Dedicated ImportPage blocks anonymous & editor users
    const anonImportPageHtml = renderToStaticMarkup(
      <ImportPage
        currentUser={null}
        onNavigateArticle={() => {}}
        onBackToWiki={() => {}}
      />
    );
    expect(anonImportPageHtml).toContain('import-page-restricted');
    expect(anonImportPageHtml).toContain('Acesso Restrito');
    expect(anonImportPageHtml).not.toContain('Ingestão e Exportação de Dump XML');

    const editorImportPageHtml = renderToStaticMarkup(
      <ImportPage
        currentUser={editorUser}
        onNavigateArticle={() => {}}
        onBackToWiki={() => {}}
      />
    );
    expect(editorImportPageHtml).toContain('import-page-restricted');

    // Bureaucrat & Sysop render the full dedicated ImportPage
    const bureaucratImportPageHtml = renderToStaticMarkup(
      <ImportPage
        currentUser={bureaucratUser}
        onNavigateArticle={() => {}}
        onBackToWiki={() => {}}
      />
    );
    expect(bureaucratImportPageHtml).toContain('data-testid="import-page"');
    expect(bureaucratImportPageHtml).toContain('Página de Importação de Artigos');
    expect(bureaucratImportPageHtml).toContain('Ingestão e Exportação de Dump XML');
    expect(bureaucratImportPageHtml).toContain('Importador Universal de Artigos Wiki');

    // Header, HomeScreen, BureaucratPage, and DevAdminDashboard hide import shortcuts for editors and show them for sysop/bureaucrat
    const editorHeaderHtml = renderToStaticMarkup(
      <Header
        currentView="home"
        onSelectView={() => {}}
        currentUser={editorUser}
        onUserChanged={() => {}}
        onNavigateArticle={() => {}}
        onOpenSearch={() => {}}
        onOpenNewArticle={() => {}}
        activeArticleSlug="MediaWiki"
      />
    );
    expect(editorHeaderHtml).not.toContain('nav-item-import');

    const sysopHeaderHtml = renderToStaticMarkup(
      <Header
        currentView="home"
        onSelectView={() => {}}
        currentUser={sysopUser}
        onUserChanged={() => {}}
        onNavigateArticle={() => {}}
        onOpenSearch={() => {}}
        onOpenNewArticle={() => {}}
        activeArticleSlug="MediaWiki"
      />
    );
    expect(sysopHeaderHtml).toContain('nav-item-import');

    const editorHomeHtml = renderToStaticMarkup(
      <HomeScreen
        currentUser={editorUser}
        onNavigateArticle={() => {}}
        onEditArticle={() => {}}
        onOpenNewArticle={() => {}}
      />
    );
    expect(editorHomeHtml).not.toContain('home-import-button');

    const bureaucratHomeHtml = renderToStaticMarkup(
      <HomeScreen
        currentUser={bureaucratUser}
        onNavigateArticle={() => {}}
        onEditArticle={() => {}}
        onOpenNewArticle={() => {}}
      />
    );
    expect(bureaucratHomeHtml).toContain('home-import-button');

    const bureaucratPageHtml = renderToStaticMarkup(
      <BureaucratPage
        currentUser={bureaucratUser}
        onBackToWiki={() => {}}
      />
    );
    expect(bureaucratPageHtml).toContain('bureaucrat-import-button');

    const adminDashboardImportHtml = renderToStaticMarkup(
      <DevAdminDashboard
        activeArticleSlug="MediaWiki"
        currentUser={sysopUser}
        onNavigateArticle={() => {}}
        onBackToReader={() => {}}
        initialTab="import_articles"
      />
    );
    expect(adminDashboardImportHtml).toContain('Abrir Página de Importação');
    expect(adminDashboardImportHtml).toContain('wiki-article-importer');
  });
});

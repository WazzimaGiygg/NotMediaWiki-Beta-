import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  WIKI_UPDATES_REGISTRY,
  WIKI_UPDATES_SOURCE_PDF,
  getWikiUpdateRecord,
} from '../src/data/updateRegistry';
import {
  ADMIN_CATEGORY_SCOPE_ROOT,
  ADMINISTRATIVE_CATEGORY_TREE,
  GENERAL_CATEGORY_TREE,
  buildCategoryIndex,
  buildFullCategoryDirectory,
  extractInlineSubcategoryEdges,
  getAdminCategoryMeta,
  getCategoryPageDetails,
  isAdministrativeCategory,
  isKnownGeneralCategory,
  parseCategoryTag,
} from '../src/utils/wikiCategories';
import { ArticleCategories } from '../src/components/ArticleCategories';
import { ArticleCategoriesSidebar } from '../src/components/ArticleCategoriesSidebar';
import { CategoryExplorer } from '../src/components/CategoryExplorer';
import { CategoryTreeView } from '../src/components/CategoryTreeView';
import { UpdatesReportModal } from '../src/components/UpdateIdBadge';
import { addWikitextCategory, removeWikitextCategory } from '../src/components/PageMetadataModal';
import type { Article } from '../src/types';

function makeArticle(overrides: Partial<Article>): Article {
  return {
    id: overrides.id || `id-${overrides.slug || 'a'}`,
    slug: overrides.slug || 'Artigo_Teste',
    title: overrides.title || 'Artigo Teste',
    namespace: overrides.namespace ?? 0,
    wikitext: overrides.wikitext || '',
    summary: overrides.summary || 'Resumo de teste',
    categories: overrides.categories || [],
    createdAt: '2026-12-25T13:00:00.000Z',
    updatedAt: '2026-12-25T13:20:00.000Z',
    latestRevisionId: 'rev-1',
    views: 10,
    isProtected: overrides.isProtected ?? false,
  };
}

describe('GEW Updates (notmediawiki_dcd91ea8.pdf)', () => {
  it('GEW.19.C.132458.7EA — registers all 4 exact update IDs and source PDF', () => {
    const ids = WIKI_UPDATES_REGISTRY.map(r => r.id);
    expect(ids).toEqual([
      'GEW.19.C.132458.7EA',
      'GEW.19.C.1324.7EA',
      'GEW.19.C.1323.7EA',
      'GEW.19.C.1322.7EA',
    ]);
    expect(WIKI_UPDATES_SOURCE_PDF).toBe('/assets/aistudio/notmediawiki_dcd91ea8.pdf');
    expect(getWikiUpdateRecord('GEW.19.C.1324.7EA').description).toMatch(/desbloqueio/i);
    expect(getWikiUpdateRecord('GEW.19.C.1324.7EA').description).toMatch(/verificação de contas/i);
  });

  it('GEW.19.C.1323.7EA — parses hierarchical [[Categoria:Pai > Subcategoria]] tags and edges', () => {
    expect(parseCategoryTag('Software > Software Livre')).toEqual({
      name: 'Software Livre',
      sortKey: undefined,
    });
    expect(parseCategoryTag('Ciência > Física > Física Quântica|Quantica')).toEqual({
      name: 'Física Quântica',
      sortKey: 'Quantica',
    });

    const edges = extractInlineSubcategoryEdges(
      'Texto [[Categoria:Ciências > Biologia > Botânica]] e [[Categoria:Tecnologia > Web]]'
    );
    expect(edges).toEqual([
      { parent: 'Ciências', child: 'Biologia' },
      { parent: 'Biologia', child: 'Botânica' },
      { parent: 'Tecnologia', child: 'Web' },
    ]);

    const next = addWikitextCategory('Corpo', 'Software > Software Livre');
    expect(next).toBe('Corpo\n[[Categoria:Software > Software Livre]]');
    expect(removeWikitextCategory(next, 'Software Livre')).toBe('Corpo');
  });

  it('GEW.19.C.1324.7EA — provides expanded administrative & general taxonomies while preserving default index compatibility', () => {
    const articles = [
      makeArticle({
        slug: 'Node.js',
        title: 'Node.js',
        wikitext: '[[Categoria:Software > Node.js software]]',
      }),
    ];

    const defaultIndex = buildCategoryIndex(articles);
    expect(defaultIndex.has('administracao da wiki')).toBe(false);
    expect(defaultIndex.has('artes, cultura e midia')).toBe(false);

    const fullIndex = buildCategoryIndex(articles, {
      includeAdminTaxonomy: true,
      includeGeneralTaxonomy: true,
    });
    expect(fullIndex.has('administracao da wiki')).toBe(true);
    expect(fullIndex.has('discussao e desbloqueio')).toBe(true);
    expect(fullIndex.has('pedidos de desbloqueio')).toBe(true);
    expect(fullIndex.has('verificacao de contas')).toBe(true);
    expect(fullIndex.has('suporte e atendimento administrativo')).toBe(true);
    expect(fullIndex.has('auditoria e logs do sistema')).toBe(true);
    expect(fullIndex.has('artes, cultura e midia')).toBe(true);
    expect(fullIndex.has('entretenimento, jogos e esportes')).toBe(true);
    expect(fullIndex.has('saude e medicina')).toBe(true);

    expect(ADMINISTRATIVE_CATEGORY_TREE.length).toBe(9);
    expect(GENERAL_CATEGORY_TREE.length).toBe(13);
    expect(isAdministrativeCategory('Discussão e Desbloqueio')).toBe(true);
    expect(isAdministrativeCategory('Auditoria e Logs do Sistema')).toBe(true);
    expect(isKnownGeneralCategory('Saúde e Medicina')).toBe(true);
    expect(isAdministrativeCategory('Botânica')).toBe(false);

    const meta = getAdminCategoryMeta('Pedidos de desbloqueio');
    expect(meta?.parentName).toBe('Discussão e Desbloqueio');
    expect(meta?.adminHash).toBe('#/admin');

    const details = getCategoryPageDetails('Discussão e Desbloqueio', articles);
    expect(details.parentCategories).toContain(ADMIN_CATEGORY_SCOPE_ROOT);
    expect(details.subcategories.some(s => s.name === 'Pedidos de desbloqueio')).toBe(true);
    expect(details.subcategories.some(s => s.name === 'Reabilitação de contas')).toBe(true);
  });

  it('GEW.19.C.1322.7EA — builds complete directory of categories and subcategories across all pages', () => {
    const articles = [
      makeArticle({
        slug: 'Wikipedia',
        title: 'Wikipédia',
        wikitext: '[[Categoria:Software > Software de Wiki]]',
      }),
      makeArticle({
        slug: 'Pedido_1',
        title: 'Pedido de Desbloqueio #1',
        wikitext: '[[Categoria:Discussão e Desbloqueio > Pedidos de desbloqueio]]',
      }),
    ];

    const dir = buildFullCategoryDirectory(articles);
    expect(dir.adminParents.length).toBe(9);
    expect(dir.generalParents.length).toBeGreaterThanOrEqual(13);
    expect(dir.totalSubcategories).toBeGreaterThanOrEqual(100);
    expect(dir.totalArticlesIndexed).toBe(2);
  });

  it('renders ArticleCategoriesSidebar with categories/subcategories instead of listing all articles at once', () => {
    const articles = [
      makeArticle({
        slug: 'Artigo_Oculto_1',
        title: 'Artigo Secreto Alfa',
        wikitext: '[[Categoria:Ciência e Tecnologia > Software]]',
      }),
      makeArticle({
        slug: 'Artigo_Oculto_2',
        title: 'Artigo Secreto Beta',
        wikitext: '[[Categoria:Artes, Cultura e Mídia > Música]]',
      }),
    ];

    const html = renderToStaticMarkup(
      <ArticleCategoriesSidebar
        allArticles={articles}
        currentSlug="Artigo_Oculto_1"
        currentCategories={['Software']}
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('article-categories-sidebar');
    expect(html).toContain('GEW.19.C.1322.7EA');
    expect(html).toContain('Ciência e Tecnologia');
    expect(html).toContain('Artes, Cultura e Mídia');
    expect(html).toContain('Discussão e Desbloqueio');
    expect(html).toContain('Auditoria e Logs do Sistema');
    // Articles must NOT be dumped all at once in the sidebar before expanding a category
    expect(html).not.toContain('Artigo Secreto Alfa');
    expect(html).not.toContain('Artigo Secreto Beta');
  });

  it('renders full directory, scope tabs, and Update ID badges in ArticleCategories', () => {
    const articles = [
      makeArticle({
        slug: 'Artigo_A',
        title: 'Artigo A',
        wikitext: '[[Categoria:Software > Software Livre]]',
      }),
      makeArticle({
        slug: 'Apelacao_1',
        title: 'Apelação de Conta Teste',
        wikitext: '[[Categoria:Discussão e Desbloqueio > Pedidos de desbloqueio]]',
      }),
    ];

    const html = renderToStaticMarkup(
      <ArticleCategories
        categories={['Software Livre']}
        allArticles={articles}
        currentSlug="Artigo_A"
        onNavigate={() => {}}
      />
    );

    expect(html).toContain('article-all-categories-directory');
    expect(html).toContain('GEW.19.C.1322.7EA');
    expect(html).toContain('GEW.19.C.1323.7EA');
    expect(html).toContain('Software Livre');
    expect(html).toContain('Discussão e Desbloqueio');
    expect(html).toContain('Pedidos de desbloqueio');
    expect(html).toContain('Verificação de Contas');
    expect(html).toContain('Suporte e Atendimento Administrativo');
    expect(html).toContain('Administrativas (9)');
  });

  it('renders CategoryExplorer, CategoryTreeView, and UpdatesReportModal with admin taxonomy and GEW IDs', () => {
    const articles = [
      makeArticle({
        slug: 'Artigo_X',
        title: 'Artigo X',
        wikitext: '[[Categoria:Ciência > Física]]',
      }),
    ];

    const explorerHtml = renderToStaticMarkup(
      <CategoryExplorer articles={articles} onNavigateArticle={() => {}} />
    );
    expect(explorerHtml).toContain('GEW.19.C.1323.7EA');
    expect(explorerHtml).toContain('GEW.19.C.1324.7EA');
    expect(explorerHtml).toContain('Verificação de Contas');
    expect(explorerHtml).toContain('Saúde e Medicina');
    expect(explorerHtml).toContain('Administrativas');

    const treeHtml = renderToStaticMarkup(
      <CategoryTreeView articles={articles} onNavigateArticle={() => {}} />
    );
    expect(treeHtml).toContain('GEW.19.C.1323.7EA');
    expect(treeHtml).toContain('GEW.19.C.1324.7EA');
    expect(treeHtml).toContain('Administração da Wiki');
    expect(treeHtml).toContain('Discussão e Desbloqueio');
    expect(treeHtml).toContain('Entretenimento, Jogos e Esportes');

    const modalHtml = renderToStaticMarkup(<UpdatesReportModal isOpen onClose={() => {}} />);
    expect(modalHtml).toContain('updates-report-modal');
    expect(modalHtml).toContain('GEW.19.C.132458.7EA');
    expect(modalHtml).toContain('GEW.19.C.1324.7EA');
    expect(modalHtml).toContain('GEW.19.C.1323.7EA');
    expect(modalHtml).toContain('GEW.19.C.1322.7EA');
  });
});

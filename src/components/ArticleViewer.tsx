import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Article, UserSession } from '../types';
import { auth } from '../firebase';
import { clientParsoid } from '../services/parsoid';
import { templateService } from '../services/templateService';
import { parseFootnoteTagsInHtml } from '../utils/citationParser';
import { sanitizeWikiHtml } from '../utils/htmlSanitizer';
import {
  handleYouTubeEmbedClick,
  handleYouTubeEmbedKeyDown,
} from '../utils/youtubeEmbed';
import { hydrateJsonImageContainers } from '../services/jsonImageService';
import { parseTitle } from '../utils/namespaces';
import { ArticleFootnotes } from './ArticleFootnotes';
import { WikiReader } from './WikiReader';
import { useExtensions } from '../context/ExtensionsContext';
import {
  TemplateDebugInspector,
  jumpToTemplateDiagnosticElement,
} from './TemplateDebugInspector';
import {
  buildCategorySlug,
  categoryLookupKey,
  extractCategoriesAndSortKeys,
  normalizeCategoryName,
} from '../utils/wikiCategories';
import { buildArticleDiffHash, parseArticleDiffHash } from '../utils/diffLinks';

export interface ArticleViewerProps {
  /** Slug do artigo (modo leitor completo conectado ao WikiReader + Firestore) */
  slug?: string;
  /** Conteúdo Wikitext bruto (modo visualizador direto com expansão {{Predefinição|parâmetro}}) */
  wikitext?: string;
  /** Título exibido no modo Wikitext direto */
  title?: string;
  /** Lista opcional de predefinições personalizadas (Namespace 10) para transclusão imediata */
  customTemplates?: Article[];
  /** Parâmetros dinâmicos opcionais aplicados em placeholders {{{chave|padrão}}} */
  dynamicParams?: Record<string, string>;
  /** Nome do site utilizado na palavra mágica {{SITENAME}} */
  siteName?: string;
  onNavigate?: (slug: string) => void;
  onEdit?: (slug: string) => void;
  onHistory?: (slug: string) => void;
  onDiff?: (slug: string, revId?: string, oldRevId?: string) => void;
  onNewArticle?: () => void;
  currentUser?: UserSession | null;
  onProgressChange?: (progress: number) => void;
  onOpenChecklist?: () => void;
  onRandomArticle?: () => void;
  onSearch?: (query: string) => void;
  isZenMode?: boolean;
  onZenModeChange?: (enabled: boolean) => void;
  /** Destaca visualmente chaves de pré-definições inválidas ou com parâmetros ausentes (padrão: true) */
  highlightTemplateDiagnostics?: boolean;
  className?: string;
}

/**
 * ArticleViewer — Visualizador de artigos Wikitext integrado ao templateService.
 * Expande pré-definições {{Nome|parâmetro}} com suporte a parâmetros dinâmicos
 * antes da renderização final do conteúdo pelo Parsoid.
 */
export const ArticleViewer: React.FC<ArticleViewerProps> = ({
  slug,
  wikitext,
  title = 'Artigo',
  customTemplates,
  dynamicParams,
  siteName,
  onNavigate = target => {
    window.location.hash = `#/wiki/${encodeURIComponent(target.replace(/\s+/g, '_'))}`;
  },
  onEdit = target => {
    window.location.hash = `#/edit/${encodeURIComponent(target.replace(/\s+/g, '_'))}`;
  },
  onHistory = target => {
    window.location.hash = `#/history/${encodeURIComponent(target.replace(/\s+/g, '_'))}`;
  },
  onDiff = (target, revId, oldRevId) => {
    window.location.hash = buildArticleDiffHash(target.replace(/\s+/g, '_'), revId, oldRevId);
  },
  onNewArticle,
  currentUser,
  onProgressChange,
  onOpenChecklist,
  onRandomArticle,
  onSearch,
  isZenMode,
  onZenModeChange,
  highlightTemplateDiagnostics = true,
  className = '',
}) => {
  const { isExtensionEnabled } = useExtensions();
  const isParsoidEnabled = isExtensionEnabled ? isExtensionEnabled('ParsoidCompiler', true) : true;
  const isTemplatesEnabled = isExtensionEnabled ? isExtensionEnabled('MediaWikiTemplates', true) : true;
  const isCiteEnabled = isExtensionEnabled ? isExtensionEnabled('Cite', true) : true;
  const isInfoboxEnabled = isExtensionEnabled ? isExtensionEnabled('InfoboxBuilder', true) : true;

  const [highlightDebugEnabled, setHighlightDebugEnabled] = useState<boolean>(
    highlightTemplateDiagnostics
  );
  const articleContainerRef = useRef<HTMLElement>(null);

  const [liveTemplates, setLiveTemplates] = useState<Article[]>(() =>
    customTemplates && customTemplates.length > 0
      ? customTemplates
      : templateService.getCachedCustomTemplates()
  );

  // Hidrata e sincroniza pré-definições do Firestore via templateService antes da renderização
  useEffect(() => {
    if (wikitext === undefined || !isTemplatesEnabled) return;
    if (customTemplates && customTemplates.length > 0) {
      setLiveTemplates(customTemplates);
      return;
    }

    let mounted = true;
    templateService
      .getAllTemplates()
      .then(list => {
        if (mounted && list.length > 0) {
          setLiveTemplates(list);
        }
      })
      .catch(() => {});

    let unsubscribe: (() => void) | undefined;
    if (auth.currentUser) {
      unsubscribe = templateService.subscribeTemplates(
        list => {
          if (mounted) {
            setLiveTemplates(list);
          }
        },
        () => {}
      );
    }

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [wikitext, customTemplates, isTemplatesEnabled]);

  // Processa o wikitexto via templateService expandindo {{Nome|params}} antes da renderização Parsoid
  const directParsed = useMemo(() => {
    if (wikitext === undefined) return null;

    if (!isParsoidEnabled) {
      return clientParsoid.parse(wikitext, title, {
        parsoidEnabled: false,
        citeEnabled: isCiteEnabled,
        templatesEnabled: isTemplatesEnabled,
        infoboxEnabled: isInfoboxEnabled,
      });
    }

    const isTemplatePage = parseTitle(title).namespaceId === 10;
    const expanded = isTemplatesEnabled
        ? templateService.expandTemplates(wikitext, {
            customTemplates: customTemplates || liveTemplates,
            pageTitle: title,
            siteName,
            isTemplatePage,
            dynamicParams,
            highlightDiagnostics: true,
          })
        : {
            wikitext,
            usedTemplates: [],
            missingTemplates: [],
            errors: [],
            diagnostics: [],
          };

    const parsed = clientParsoid.parse(expanded.wikitext, title, {
      customTemplates: customTemplates || liveTemplates,
      siteName,
      isTemplatePage,
      skipTemplateExpansion: true,
      parsoidEnabled: isParsoidEnabled,
      citeEnabled: isCiteEnabled,
      templatesEnabled: isTemplatesEnabled,
      infoboxEnabled: isInfoboxEnabled,
      preExpandedTemplates: {
        usedTemplates: expanded.usedTemplates,
        missingTemplates: expanded.missingTemplates,
        diagnostics: expanded.diagnostics,
      },
    });

    const htmlWithFootnotes = isCiteEnabled
      ? parseFootnoteTagsInHtml(parsed.html).html
      : parsed.html;

    return {
      ...parsed,
      usedTemplates: expanded.usedTemplates,
      missingTemplates: expanded.missingTemplates,
      templateDiagnostics: expanded.diagnostics,
      html: htmlWithFootnotes,
    };
  }, [
    wikitext,
    title,
    customTemplates,
    liveTemplates,
    siteName,
    dynamicParams,
    isParsoidEnabled,
    isTemplatesEnabled,
    isCiteEnabled,
    isInfoboxEnabled,
  ]);

  useEffect(() => {
    if (!articleContainerRef.current || !directParsed?.html) return;
    void hydrateJsonImageContainers(articleContainerRef.current);
  }, [directParsed?.html]);

  const directCategories = useMemo(() => {
    if (wikitext === undefined) return [];
    const fromWikitext = extractCategoriesAndSortKeys(wikitext).categories.map(c => c.name);
    const fromParsed = (directParsed?.categories || []).map(normalizeCategoryName).filter(Boolean);
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const cat of [...fromParsed, ...fromWikitext]) {
      const key = categoryLookupKey(cat);
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(cat);
      }
    }
    return merged;
  }, [wikitext, directParsed?.categories]);

  // Modo A: Leitor enciclopédico completo conectado ao Firestore via slug
  if (wikitext === undefined && slug) {
    return (
      <WikiReader
        slug={slug}
        onNavigate={onNavigate}
        onEdit={onEdit}
        onHistory={onHistory}
        onDiff={onDiff}
        onNewArticle={onNewArticle}
        currentUser={currentUser}
        onProgressChange={onProgressChange}
        onOpenChecklist={onOpenChecklist}
        onRandomArticle={onRandomArticle}
        onSearch={onSearch}
        isZenMode={isZenMode}
        onZenModeChange={onZenModeChange}
      />
    );
  }

  // Modo B: Visualizador direto de Wikitext com expansão prévia via templateService
  const handleContentClick = (e: React.MouseEvent<HTMLElement>) => {
    if (handleYouTubeEmbedClick(e)) return;
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href) return;

    if (href.startsWith('#/wiki/')) {
      e.preventDefault();
      onNavigate(decodeURIComponent(href.replace('#/wiki/', '')));
    } else if (href.startsWith('#/history/') || href.startsWith('#/diff/')) {
      e.preventDefault();
      const parsedDiff = parseArticleDiffHash(href);
      if (parsedDiff?.diffRevId) {
        onDiff(parsedDiff.slug, parsedDiff.diffRevId, parsedDiff.oldRevId);
      } else if (parsedDiff) {
        onHistory(parsedDiff.slug);
      } else {
        window.location.hash = href;
      }
    } else if (href.startsWith('#/edit/')) {
      e.preventDefault();
      onEdit(decodeURIComponent(href.replace('#/edit/', '')));
    }
  };

  return (
    <div data-testid="article-viewer" className={`article-viewer ${className}`.trim()}>
      {isParsoidEnabled &&
        isTemplatesEnabled &&
        (directParsed?.templateDiagnostics?.length ?? 0) > 0 && (
          <TemplateDebugInspector
            diagnostics={directParsed?.templateDiagnostics || []}
            highlightEnabled={highlightDebugEnabled}
            onToggleHighlight={() => setHighlightDebugEnabled(prev => !prev)}
            onJumpToDiagnostic={diagId =>
              jumpToTemplateDiagnosticElement(articleContainerRef.current, diagId)
            }
          />
        )}
      <article
        ref={articleContainerRef}
        className={`wiki-content text-justify prose max-w-none text-slate-800 dark:text-slate-200 font-serif text-base leading-relaxed ${
          !highlightDebugEnabled ? 'hide-template-debug-highlights' : ''
        }`.trim()}
        onClick={handleContentClick}
        onKeyDown={handleYouTubeEmbedKeyDown}
        dangerouslySetInnerHTML={{ __html: sanitizeWikiHtml(directParsed?.html || '') }}
      />
      {wikitext && isParsoidEnabled && isCiteEnabled && (
        <ArticleFootnotes
          ast={directParsed?.ast}
          references={directParsed?.references}
          wikitext={wikitext}
          articleTitle={title}
          onNavigate={onNavigate}
        />
      )}
      {directCategories.length > 0 && (
        <div
          data-testid="direct-article-catlinks"
          className="mt-6 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs"
        >
          <nav
            aria-label="Categorias da página"
            className="bg-stone-50/75 dark:bg-slate-900/75 border border-slate-200 dark:border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5"
          >
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {directCategories.length === 1 ? 'Categoria:' : 'Categorias:'}
            </span>
            {directCategories.map((cat, idx) => (
              <React.Fragment key={cat}>
                {idx > 0 && (
                  <span className="text-slate-300 dark:text-slate-600 select-none" aria-hidden="true">
                    |
                  </span>
                )}
                <a
                  href={`#/wiki/${encodeURIComponent(buildCategorySlug(cat))}`}
                  onClick={e => {
                    e.preventDefault();
                    onNavigate(buildCategorySlug(cat));
                  }}
                  className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                >
                  {cat}
                </a>
              </React.Fragment>
            ))}
          </nav>
        </div>
      )}
    </div>
  );
};

export default ArticleViewer;

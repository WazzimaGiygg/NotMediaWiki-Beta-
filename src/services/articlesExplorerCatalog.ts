import type { Article } from '../types';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from './firestoreExplorerService';
import {
  formatMonthLabelPtBr,
  formatShortMonthLabelPtBr,
  getCurrentMonthKey,
} from './specialPagesExplorerCatalog';
import { parseTitle } from '../utils/namespaces';

export const SYSTEM_ADMIN_ARTICLES_FOLDER_PATH = 'sistema/administracao/artigos';
export const ARTICLES_DEFAULT_MONTH_LIMIT = 100;

export interface ArticleClassification {
  classification: string;
  extension: string;
  mimeType: string;
  fileName: string;
  namespaceId: number;
}

export interface ArticleMonthlyBucket {
  monthKey: string; // YYYY-MM or 'unknown'
  label: string; // e.g. 'Dezembro de 2026'
  shortLabel: string; // e.g. 'Dez/2026'
  folderPath: string;
  items: Article[];
  totalBytes: number;
  protectedCount: number;
}

export function getArticleMonthKey(article: Pick<Article, 'updatedAt' | 'createdAt'>): string {
  const raw = article.updatedAt || article.createdAt;
  if (!raw) return 'unknown';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return 'unknown';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function sanitizeFileSlug(value: string): string {
  return (value || 'artigo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'artigo';
}

export function classifyArticleDocument(article: Article): ArticleClassification {
  const parsed = parseTitle(article.title || article.slug || '');
  const nsId = typeof article.namespace === 'number' ? article.namespace : parsed.namespaceId;
  const baseName = sanitizeFileSlug(parsed.baseTitle || article.slug || article.title);

  if (nsId === 10) {
    return {
      classification: 'Predefinição (NS10)',
      extension: '.tpl.wiki',
      mimeType: 'text/x-wiki-template',
      fileName: `${baseName}.tpl.wiki`,
      namespaceId: nsId,
    };
  }
  if (nsId === 14) {
    return {
      classification: 'Categoria',
      extension: '.cat.wiki',
      mimeType: 'text/x-wiki-category',
      fileName: `${baseName}.cat.wiki`,
      namespaceId: nsId,
    };
  }
  if (nsId === 1 || nsId % 2 === 1) {
    return {
      classification: 'Página de discussão',
      extension: '.talk.wiki',
      mimeType: 'text/x-wiki-talk',
      fileName: `${baseName}.talk.wiki`,
      namespaceId: nsId,
    };
  }
  if (nsId === 12 || nsId === 4 || nsId === 8) {
    return {
      classification: 'Ajuda / Sistema',
      extension: '.sys.wiki',
      mimeType: 'text/x-wiki-system',
      fileName: `${baseName}.sys.wiki`,
      namespaceId: nsId,
    };
  }
  if (nsId === 2) {
    return {
      classification: 'Página de usuário',
      extension: '.user.wiki',
      mimeType: 'text/x-wiki-userpage',
      fileName: `${baseName}.user.wiki`,
      namespaceId: nsId,
    };
  }

  return {
    classification: 'Artigo enciclopédico',
    extension: '.wiki',
    mimeType: 'text/x-mediawiki',
    fileName: `${baseName}.wiki`,
    namespaceId: nsId,
  };
}

export function groupArticlesByMonth(articles: Article[]): ArticleMonthlyBucket[] {
  const map = new Map<string, ArticleMonthlyBucket>();

  for (const article of articles) {
    const key = getArticleMonthKey(article);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        monthKey: key,
        label: formatMonthLabelPtBr(key),
        shortLabel: formatShortMonthLabelPtBr(key),
        folderPath: `${SYSTEM_ADMIN_ARTICLES_FOLDER_PATH}/${key}`,
        items: [],
        totalBytes: 0,
        protectedCount: 0,
      };
      map.set(key, bucket);
    }
    bucket.items.push(article);
    bucket.totalBytes += (article.wikitext || '').length;
    if (article.isProtected) bucket.protectedCount += 1;
  }

  // Sort items alphabetically inside each month for predictable navigation
  for (const bucket of map.values()) {
    bucket.items.sort((a, b) => (a.title || a.slug).localeCompare(b.title || b.slug, 'pt-BR'));
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.monthKey === 'unknown') return 1;
    if (b.monthKey === 'unknown') return -1;
    return b.monthKey.localeCompare(a.monthKey);
  });
}

export function getMonthlyLimitedArticles(
  articles: Article[],
  requestedMonthKey?: string
): {
  activeMonthKey: string;
  activeBucket: ArticleMonthlyBucket | null;
  months: ArticleMonthlyBucket[];
  visibleArticles: Article[];
  hiddenArticlesCount: number;
} {
  const months = groupArticlesByMonth(articles);
  if (months.length === 0) {
    const fallbackKey = requestedMonthKey || getCurrentMonthKey();
    return {
      activeMonthKey: fallbackKey,
      activeBucket: null,
      months: [],
      visibleArticles: [],
      hiddenArticlesCount: 0,
    };
  }

  const matched =
    requestedMonthKey && months.find(m => m.monthKey === requestedMonthKey);
  const activeBucket = matched || months[0];
  const visibleArticles = activeBucket.items;
  const hiddenArticlesCount = Math.max(0, articles.length - visibleArticles.length);

  return {
    activeMonthKey: activeBucket.monthKey,
    activeBucket,
    months,
    visibleArticles,
    hiddenArticlesCount,
  };
}

export function getArticlesExplorerBreadcrumbs(
  folderPath: string
): Array<{ label: string; path: string }> {
  const base: Array<{ label: string; path: string }> = [
    { label: 'sistema', path: SYSTEM_ROOT_FOLDER_PATH },
    { label: 'administração', path: SYSTEM_ADMIN_FOLDER_PATH },
    { label: 'Artigos', path: SYSTEM_ADMIN_ARTICLES_FOLDER_PATH },
  ];

  if (!folderPath || folderPath === SYSTEM_ADMIN_ARTICLES_FOLDER_PATH) {
    return base;
  }

  if (folderPath.startsWith(`${SYSTEM_ADMIN_ARTICLES_FOLDER_PATH}/`)) {
    const monthKey = folderPath.slice(SYSTEM_ADMIN_ARTICLES_FOLDER_PATH.length + 1);
    return [
      ...base,
      { label: formatMonthLabelPtBr(monthKey), path: folderPath },
    ];
  }

  return base;
}

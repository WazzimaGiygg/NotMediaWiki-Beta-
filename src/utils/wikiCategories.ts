import { Article } from '../types';
import { parseTitle } from './namespaces';

/**
 * Mapeamento de relações pai-filho convencionais de enciclopédia (pt/en),
 * complementado dinamicamente por tags [[Categoria:Pai]] nas próprias páginas Categoria:.
 */
export const CATEGORY_HIERARCHY_PARENTS: Record<string, string> = {
  'Software Livre': 'Software',
  'Free software': 'Software',
  'Software de Wiki': 'Software',
  'Wiki software': 'Software',
  'Node.js software': 'Software',
  'Server software': 'Software',
  'Software architecture': 'Computação',
  'Arquitetura de software': 'Computação',
  'Sistemas Operacionais': 'Computação',
  'Sistemas distribuídos': 'Computação',
  'Distributed computing': 'Computação',
  'Computer systems': 'Computação',
  'Linguagens de Programação': 'Ciência da Computação',
  'JavaScript': 'Linguagens de Programação',
  'Inteligência Artificial': 'Ciência da Computação',
  'Algoritmos': 'Ciência da Computação',
  'Parsers': 'Wikimedia technology',
  'Wikimedia technology': 'Wikimedia Foundation',
  'História do Brasil': 'Brasil',
  'Geografia do Brasil': 'Brasil',
  'Física Quântica': 'Física',
  'Astrofísica': 'Física',
  'História': 'Ciências Humanas',
  'Geografia': 'Ciências Humanas',
  'Biologia': 'Ciências da Natureza',
  'Química': 'Ciências da Natureza',
  'Matemática': 'Ciências Exatas',
  'Física': 'Ciências Exatas',
  'Tecnologia': 'Ciência e Tecnologia',
  'Ciência da Computação': 'Ciência e Tecnologia',
  'Computação': 'Ciência e Tecnologia',
  'Software': 'Tecnologia',
  // Categorias e subcategorias administrativas (GEW.19.C.1324.7EA)
  'Discussão e Desbloqueio': 'Administração da Wiki',
  'Pedidos de desbloqueio': 'Discussão e Desbloqueio',
  'Revisão de bloqueios': 'Discussão e Desbloqueio',
  'Discussões de apelação': 'Discussão e Desbloqueio',
  'Sanções e suspensões temporárias': 'Discussão e Desbloqueio',
  'Verificação de Contas': 'Administração da Wiki',
  'CheckUser e auditoria de contas': 'Verificação de Contas',
  'Contas alternativas declaradas': 'Verificação de Contas',
  'Investigação de fantoches': 'Verificação de Contas',
  'Bloqueios de faixa CIDR e ASN': 'Verificação de Contas',
  'Arbitragem e Mediação': 'Administração da Wiki',
  'Casos do Conselho de Arbitragem': 'Arbitragem e Mediação',
  'Mediação de conflitos editoriais': 'Arbitragem e Mediação',
  'Decisões vinculativas': 'Arbitragem e Mediação',
  'Segurança e Anti-Vandalismo': 'Administração da Wiki',
  'Alertas de possível vandalismo': 'Segurança e Anti-Vandalismo',
  'Incidentes de anti-spam': 'Segurança e Anti-Vandalismo',
  'Proteção de páginas': 'Segurança e Anti-Vandalismo',
  'Verificação de VPN e proxy': 'Segurança e Anti-Vandalismo',
  'Privacidade e Conformidade Legal': 'Administração da Wiki',
  'Remoção de dados (LGPD)': 'Privacidade e Conformidade Legal',
  'Notificações DSA e Marco Civil': 'Privacidade e Conformidade Legal',
  'Supressão e Oversight': 'Privacidade e Conformidade Legal',
  'Ética e biografias de pessoas vivas': 'Privacidade e Conformidade Legal',
  'Governança e Permissões': 'Administração da Wiki',
  'Ações de burocratas e sysops': 'Governança e Permissões',
  'Gestão de extensões e módulos': 'Governança e Permissões',
  'Políticas e diretrizes internas': 'Governança e Permissões',
  'Discussões de consenso comunitário': 'Governança e Permissões',
  'Manutenção Editorial': 'Administração da Wiki',
  'Eliminação rápida': 'Manutenção Editorial',
  'Fusões e redirecionamentos': 'Manutenção Editorial',
  'Páginas sem fontes': 'Manutenção Editorial',
};

export interface AdminCategorySubDefinition {
  name: string;
  description: string;
  adminHash?: string;
}

export interface AdminCategoryGroupDefinition {
  name: string;
  description: string;
  adminHash?: string;
  subcategories: AdminCategorySubDefinition[];
}

export const ADMIN_CATEGORY_SCOPE_ROOT = 'Administração da Wiki';

/**
 * Taxonomia oficial de categorias e subcategorias administrativas (GEW.19.C.1324.7EA).
 */
export const ADMINISTRATIVE_CATEGORY_TREE: AdminCategoryGroupDefinition[] = [
  {
    name: 'Discussão e Desbloqueio',
    description:
      'Discussões, revisões e pedidos de desbloqueio de contas, IPs e faixas bloqueadas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Pedidos de desbloqueio',
        description: 'Fila de solicitações formais de desbloqueio enviadas por usuários.',
        adminHash: '#/admin',
      },
      {
        name: 'Revisão de bloqueios',
        description: 'Análise administrativa de bloqueios contestados ou expirados.',
        adminHash: '#/admin',
      },
      {
        name: 'Discussões de apelação',
        description: 'Registros deliberativos entre editores e administradores sobre recursos.',
        adminHash: '#/admin',
      },
      {
        name: 'Sanções e suspensões temporárias',
        description: 'Acompanhamento de medidas disciplinares e restrições parciais.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Verificação de Contas',
    description:
      'Auditorias CheckUser, verificação de vínculos entre contas e controle de contas alternativas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'CheckUser e auditoria de contas',
        description: 'Consultas técnicas registradas para prevenção de abuso e evasão de bloqueio.',
        adminHash: '#/admin',
      },
      {
        name: 'Contas alternativas declaradas',
        description: 'Registro transparente de contas secundárias legítimas vinculadas.',
        adminHash: '#/admin',
      },
      {
        name: 'Investigação de fantoches',
        description: 'Casos de suspeita de sockpuppet em análise pela equipe CheckUser.',
        adminHash: '#/admin',
      },
      {
        name: 'Bloqueios de faixa CIDR e ASN',
        description: 'Políticas de contenção de sub-redes e provedores abusivos.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Arbitragem e Mediação',
    description:
      'Processos do Conselho de Arbitragem, mediação editorial e decisões vinculativas.',
    adminHash: '#/admin',
    subcategories: [
      {
        name: 'Casos do Conselho de Arbitragem',
        description: 'Dossiês em votação ou encerrados pelos árbitros da wiki.',
        adminHash: '#/admin',
      },
      {
        name: 'Mediação de conflitos editoriais',
        description: 'Tentativas formais de consenso em disputas de conteúdo.',
        adminHash: '#/admin',
      },
      {
        name: 'Decisões vinculativas',
        description: 'Deliberações finais e precedentes normativos da comunidade.',
        adminHash: '#/admin',
      },
    ],
  },
  {
    name: 'Segurança e Anti-Vandalismo',
    description:
      'Monitoramento de vandalismo, filtros anti-spam, proteção de páginas e verificação de VPN.',
    adminHash: '#/antispam',
    subcategories: [
      {
        name: 'Alertas de possível vandalismo',
        description: 'Revisão de edições publicadas após ignorar o alerta preventivo.',
        adminHash: '#/admin',
      },
      {
        name: 'Incidentes de anti-spam',
        description: 'Registros bloqueados ou sinalizados pelo motor anti-spam.',
        adminHash: '#/antispam',
      },
      {
        name: 'Proteção de páginas',
        description: 'Páginas em semiproteção, proteção total ou exclusiva de sysops.',
        adminHash: '#/admin',
      },
      {
        name: 'Verificação de VPN e proxy',
        description: 'Controles preventivos contra proxies abertos e anonimizadores.',
        adminHash: '#/vpn',
      },
    ],
  },
  {
    name: 'Privacidade e Conformidade Legal',
    description:
      'Demandas LGPD, Marco Civil da Internet, DSA/RGPD europeu e diretrizes éticas de BLP.',
    adminHash: '#/privacidade',
    subcategories: [
      {
        name: 'Remoção de dados (LGPD)',
        description: 'Solicitações de exclusão ou anonimização de dados pessoais.',
        adminHash: '#/direitos-lgpd',
      },
      {
        name: 'Notificações DSA e Marco Civil',
        description: 'Comunicações legais de conteúdo ilícito e decisões motivadas.',
        adminHash: '#/dsa',
      },
      {
        name: 'Supressão e Oversight',
        description: 'Ocultação técnica de revisões com exposição indevida de dados.',
        adminHash: '#/admin',
      },
      {
        name: 'Ética e biografias de pessoas vivas',
        description: 'Revisões sensíveis sob as políticas de BLP e difamação.',
        adminHash: '#/blp',
      },
    ],
  },
  {
    name: 'Governança e Permissões',
    description:
      'Gestão administrativa de burocratas, sysops, extensões e políticas internas.',
    adminHash: '#/burocratas',
    subcategories: [
      {
        name: 'Ações de burocratas e sysops',
        description: 'Concessão de cargos, registros globais e avisos do sistema.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Gestão de extensões e módulos',
        description: 'Configuração de extensões ativas no motor da wiki.',
        adminHash: '#/burocratas',
      },
      {
        name: 'Políticas e diretrizes internas',
        description: 'Regras oficiais de conduta, edição e uso administrativo.',
        adminHash: '#/transparencia',
      },
      {
        name: 'Discussões de consenso comunitário',
        description: 'Consultas e propostas estruturais em debate.',
        adminHash: '#/burocratas',
      },
    ],
  },
  {
    name: 'Manutenção Editorial',
    description:
      'Filas administrativas de higiene editorial, eliminação, fusões e verificabilidade.',
    adminHash: '#/special/SpecialPages',
    subcategories: [
      {
        name: 'Eliminação rápida',
        description: 'Páginas propostas para remoção sumária conforme critérios.',
      },
      {
        name: 'Fusões e redirecionamentos',
        description: 'Organização de títulos duplicados e redirecionamentos.',
      },
      {
        name: 'Páginas sem fontes',
        description: 'Artigos sinalizados que precisam de referências verificáveis.',
      },
    ],
  },
];

const ADMIN_CATEGORY_META_MAP = new Map<
  string,
  { description: string; adminHash?: string; parentName: string; isGroup: boolean }
>();

ADMIN_CATEGORY_META_MAP.set(categoryLookupKeyInternal(ADMIN_CATEGORY_SCOPE_ROOT), {
  description:
    'Raiz de todas as categorias e subcategorias administrativas e de uso interno (GEW.19.C.1324.7EA).',
  adminHash: '#/admin',
  parentName: '',
  isGroup: true,
});

for (const group of ADMINISTRATIVE_CATEGORY_TREE) {
  ADMIN_CATEGORY_META_MAP.set(categoryLookupKeyInternal(group.name), {
    description: group.description,
    adminHash: group.adminHash,
    parentName: ADMIN_CATEGORY_SCOPE_ROOT,
    isGroup: true,
  });
  for (const sub of group.subcategories) {
    ADMIN_CATEGORY_META_MAP.set(categoryLookupKeyInternal(sub.name), {
      description: sub.description,
      adminHash: sub.adminHash || group.adminHash,
      parentName: group.name,
      isGroup: false,
    });
  }
}

function categoryLookupKeyInternal(raw: string): string {
  return (raw || '')
    .split('|')[0]
    .trim()
    .replace(/^:?(?:Categoria|Category):/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function isAdministrativeCategory(rawName: string): boolean {
  const key = categoryLookupKeyInternal(rawName);
  return ADMIN_CATEGORY_META_MAP.has(key);
}

export function getAdminCategoryMeta(rawName: string): {
  description: string;
  adminHash?: string;
  parentName: string;
  isGroup: boolean;
} | null {
  return ADMIN_CATEGORY_META_MAP.get(categoryLookupKeyInternal(rawName)) || null;
}

export interface ParsedCategoryTag {
  name: string;
  sortKey?: string;
}

export interface CategoryIndexEntry {
  key: string; // normalized lowercase accent-folded key
  displayName: string;
  slug: string;
  categoryArticle?: Article;
  isHidden: boolean;
  memberArticles: Article[];
  memberMatchSources: Map<string, 'tag' | 'link' | 'both'>;
  subcategoryKeys: Set<string>;
  parentNames: string[];
  isAdministrative?: boolean;
  description?: string;
  adminHash?: string;
}

export interface CategoryDirectoryNode {
  key: string;
  displayName: string;
  slug: string;
  isHidden: boolean;
  isAdministrative: boolean;
  description?: string;
  adminHash?: string;
  pageCount: number;
  memberArticles: Article[];
  subcategories: CategoryDirectoryNode[];
}

export interface FullCategoryDirectory {
  allParents: CategoryDirectoryNode[];
  generalParents: CategoryDirectoryNode[];
  adminParents: CategoryDirectoryNode[];
  totalCategories: number;
  totalSubcategories: number;
  totalArticlesIndexed: number;
}

export interface CategoryMemberPageItem {
  article: Article;
  sortKey: string;
  matchSource?: 'tag' | 'link' | 'both';
}

export interface CategorySubcategoryItem {
  name: string;
  slug: string;
  sortKey: string;
  pageCount: number;
  subCount: number;
  exists: boolean;
  isHidden: boolean;
  summary?: string;
}

export interface LetterGroup<T> {
  letter: string;
  items: T[];
}

export interface CategoryPageDetails {
  categoryName: string;
  slug: string;
  categoryArticle?: Article;
  isVirtual: boolean;
  isHidden: boolean;
  parentCategories: string[];
  subcategories: CategorySubcategoryItem[];
  subcategoryGroups: LetterGroup<CategorySubcategoryItem>[];
  pages: CategoryMemberPageItem[];
  pageGroups: LetterGroup<CategoryMemberPageItem>[];
  totalSubcategories: number;
  totalPages: number;
}

/**
 * Normaliza o nome de uma categoria removendo prefixo de namespace, sortKey e underscores.
 */
export function normalizeCategoryName(raw: string): string {
  const withoutSort = (raw || '').split('|')[0] || '';
  return withoutSort
    .trim()
    .replace(/^:?(?:Categoria|Category):/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function categoryCanonicalKey(raw: string): string {
  return normalizeCategoryName(raw).toLowerCase();
}

/**
 * Chave canônica sem diacríticos para correspondência resiliente entre tags, links e páginas de categoria.
 */
export function categoryLookupKey(raw: string): string {
  return normalizeCategoryName(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Constrói o slug canônico MediaWiki (Namespace 14) para uma categoria.
 */
export function buildCategorySlug(categoryName: string): string {
  const clean = normalizeCategoryName(categoryName);
  return `Categoria:${clean.replace(/\s+/g, '_')}`;
}

/**
 * Faz o parse do conteúdo interno de [[Categoria:Nome|ChaveDeOrdenação]]
 * ou de caminhos hierárquicos [[Categoria:Pai > Subcategoria]].
 */
export function parseCategoryTag(rawInner: string): ParsedCategoryTag {
  const pipeIdx = (rawInner || '').indexOf('|');
  const rawPath = pipeIdx === -1 ? rawInner : rawInner.slice(0, pipeIdx);
  const rawSort = pipeIdx === -1 ? undefined : rawInner.slice(pipeIdx + 1).trim();

  if (rawPath.includes('>')) {
    const segments = rawPath
      .split('>')
      .map(s => normalizeCategoryName(s))
      .filter(Boolean);
    if (segments.length >= 2) {
      return {
        name: segments[segments.length - 1],
        sortKey: rawSort,
      };
    }
  }

  return {
    name: normalizeCategoryName(rawPath),
    ...(rawSort !== undefined ? { sortKey: rawSort } : {}),
  };
}

/**
 * Extrai arestas explícitas pai -> subcategoria de tags [[Categoria:Pai > Subcategoria]] no wikitexto.
 */
export function extractInlineSubcategoryEdges(
  wikitext: string
): Array<{ parent: string; child: string }> {
  const cleaned = stripMaskedCodeForCategoryScan(wikitext);
  const edges: Array<{ parent: string; child: string }> = [];
  const regex = /\[\[\s*(?:Category|Categoria)\s*:([^\]|]+)(?:\|[^\]]*)?\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const rawPath = match[1];
    if (!rawPath.includes('>')) continue;
    const segments = rawPath
      .split('>')
      .map(s => normalizeCategoryName(s))
      .filter(Boolean);
    for (let i = 0; i < segments.length - 1; i += 1) {
      edges.push({ parent: segments[i], child: segments[i + 1] });
    }
  }
  return edges;
}

/**
 * Verifica se o wikitexto de uma página de categoria marca __HIDDENCAT__.
 */
export function isHiddenCategoryWikitext(wikitext?: string): boolean {
  if (!wikitext) return false;
  return /__HIDDENCAT__|\{\{\s*(?:Categoria\s+oculta|Hidden\s+category|HIDDENCAT)\s*\}\}/i.test(
    wikitext
  );
}

function stripMaskedCodeForCategoryScan(wikitext: string): string {
  return (wikitext || '')
    .replace(/<nowiki>[\s\S]*?<\/nowiki>/gi, '')
    .replace(/<(?:syntaxhighlight|source)(?:\s+[^>]*)?>[\s\S]*?<\/(?:syntaxhighlight|source)>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<pre(?:\s+[^>]*)?>[\s\S]*?<\/pre>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Extrai categorias (ignorando links inline [[:Categoria:...]]) e {{DEFAULTSORT:...}} de um wikitexto.
 */
export function extractCategoriesAndSortKeys(wikitext: string): {
  categories: ParsedCategoryTag[];
  defaultSort?: string;
} {
  const cleaned = stripMaskedCodeForCategoryScan(wikitext);
  const defaultSortMatch = cleaned.match(/\{\{\s*DEFAULTSORT\s*:([^}]+)\}\}/i);
  const defaultSort = defaultSortMatch ? defaultSortMatch[1].trim() : undefined;

  const categories: ParsedCategoryTag[] = [];
  const seen = new Set<string>();
  const regex = /\[\[\s*(Category|Categoria)\s*:([^\]]+)\]\]/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(cleaned)) !== null) {
    const parsed = parseCategoryTag(match[2]);
    if (!parsed.name) continue;
    const key = categoryLookupKey(parsed.name);
    if (!seen.has(key)) {
      seen.add(key);
      categories.push(parsed);
    }
  }

  return { categories, defaultSort };
}

/**
 * Extrai links explícitos para páginas de categoria inseridos dentro do corpo do artigo
 * ([[:Categoria:Nome]], [[:Category:Nome]], {{#categorytree:Nome}}, links #/wiki/Categoria:Nome).
 */
export function extractCategoryLinksFromWikitext(wikitext: string): ParsedCategoryTag[] {
  const cleaned = stripMaskedCodeForCategoryScan(wikitext);
  const results: ParsedCategoryTag[] = [];
  const seen = new Set<string>();

  const pushCategory = (rawName: string) => {
    const clean = normalizeCategoryName(rawName);
    if (!clean) return;
    const key = categoryLookupKey(clean);
    if (!seen.has(key)) {
      seen.add(key);
      results.push({ name: clean });
    }
  };

  // 1. Inline MediaWiki category links: [[:Categoria:Foo]] or [[:Category:Foo|Label]]
  const inlineLinkRegex = /\[\[\s*:\s*(?:Category|Categoria)\s*:([^\]]+)\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = inlineLinkRegex.exec(cleaned)) !== null) {
    const parsed = parseCategoryTag(match[1]);
    if (parsed.name) pushCategory(parsed.name);
  }

  // 2. {{#categorytree:Foo}} or {{#categorytree:Categoria:Foo|...}}
  const treeRegex = /\{\{\s*#categorytree\s*:([^|}]+)[^}]*\}\}/gi;
  while ((match = treeRegex.exec(cleaned)) !== null) {
    pushCategory(match[1]);
  }

  // 3. HTML/Markdown links targeting #/wiki/Categoria:Foo or /wiki/Category:Foo
  const hrefRegex = /(?:href\s*=\s*["']|\]\()([^"')\s>]*\/wiki\/([^"'#?\s)>]+))/gi;
  while ((match = hrefRegex.exec(cleaned)) !== null) {
    const rawSlug = match[2];
    let decoded = rawSlug;
    try {
      decoded = decodeURIComponent(rawSlug);
    } catch {
      decoded = rawSlug;
    }
    const parsed = parseTitle(decoded);
    if (parsed.namespaceId === 14 && parsed.baseTitle) {
      pushCategory(parsed.baseTitle);
    }
  }

  return results;
}

/**
 * Resolve a chave de ordenação efetiva de um artigo dentro de uma categoria alvo.
 */
export function resolvePageSortKey(article: Article, targetCategoryName: string): string {
  const targetKey = categoryLookupKey(targetCategoryName);
  const { categories, defaultSort } = extractCategoriesAndSortKeys(article.wikitext || '');

  const explicit = categories.find(c => categoryLookupKey(c.name) === targetKey);
  if (explicit?.sortKey !== undefined && explicit.sortKey !== '') {
    return explicit.sortKey;
  }

  if (defaultSort) {
    return defaultSort;
  }

  const parsedTitle = parseTitle(article.title || article.slug);
  if (parsedTitle.namespaceId === 14) {
    return parsedTitle.baseTitle || article.title;
  }

  return (article.title || article.slug || '').trim();
}

/**
 * Determina o cabeçalho de índice alfabético ao estilo Wikipédia (*, 0-9, A-Z).
 */
export function getInitialBucket(sortKey: string): string {
  const trimmed = (sortKey || '').trim();
  if (!trimmed) return '*';

  const firstChar = trimmed.charAt(0);
  if (/[0-9]/.test(firstChar)) return '0–9';

  const normalized = firstChar
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  if (/[A-Z]/.test(normalized)) {
    return normalized;
  }

  return '*';
}

/**
 * Ordena e agrupa itens por letra inicial (como nas páginas de categoria da Wikipédia).
 */
export function groupByInitialLetter<T>(
  items: T[],
  getSortKey: (item: T) => string
): LetterGroup<T>[] {
  const sorted = [...items].sort((a, b) => {
    const keyA = getSortKey(a);
    const keyB = getSortKey(b);
    return keyA.localeCompare(keyB, 'pt-BR', { sensitivity: 'base', numeric: true });
  });

  const buckets = new Map<string, T[]>();
  for (const item of sorted) {
    const bucket = getInitialBucket(getSortKey(item));
    if (!buckets.has(bucket)) {
      buckets.set(bucket, []);
    }
    buckets.get(bucket)!.push(item);
  }

  const bucketKeys = Array.from(buckets.keys()).sort((a, b) => {
    if (a === '*') return -1;
    if (b === '*') return 1;
    if (a === '0–9') return -1;
    if (b === '0–9') return 1;
    return a.localeCompare(b, 'pt-BR');
  });

  return bucketKeys.map(letter => ({
    letter,
    items: buckets.get(letter)!,
  }));
}

/**
 * Retorna a lista efetiva de categorias de um artigo (combinando wikitexto e array persistido).
 */
export function getEffectiveArticleCategories(article: Article): string[] {
  const fromWikitext = extractCategoriesAndSortKeys(article.wikitext || '').categories.map(c => c.name);
  const fromField = (article.categories || []).map(normalizeCategoryName).filter(Boolean);

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const cat of [...fromWikitext, ...fromField]) {
    const key = categoryLookupKey(cat);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(cat);
    }
  }
  return merged;
}

/**
 * Resolve as categorias para exibição em leitores e pré-visualizações combinando
 * tags extraídas diretamente do wikitexto, categorias vindas de templates (Parsoid)
 * e fallback de metadados do artigo quando o wikitexto não possui tags próprias.
 */
export function resolveArticleDisplayCategories(
  article?: Partial<Article> | null,
  parsedCategories?: string[]
): string[] {
  const fromWikitext = article?.wikitext
    ? extractCategoriesAndSortKeys(article.wikitext).categories.map(c => c.name)
    : [];
  const fromParsed = (parsedCategories || []).map(normalizeCategoryName).filter(Boolean);
  const fromField = (article?.categories || []).map(normalizeCategoryName).filter(Boolean);

  const authoritative = [...fromParsed, ...fromWikitext];
  const source = authoritative.length > 0 ? authoritative : fromField;

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const cat of source) {
    const key = categoryLookupKey(cat);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(cat);
    }
  }
  return merged;
}

/**
 * Constrói o índice completo de categorias, membros e hierarquia pai/filho de toda a wiki.
 * Quando `includeAdminTaxonomy` está ativo, inclui também todas as categorias e subcategorias
 * administrativas (GEW.19.C.1324.7EA) mesmo antes de receberem páginas vinculadas.
 */
export function buildCategoryIndex(
  allArticles: Article[],
  options?: { includeAdminTaxonomy?: boolean }
): Map<string, CategoryIndexEntry> {
  const index = new Map<string, CategoryIndexEntry>();

  const ensureEntry = (rawName: string): CategoryIndexEntry | null => {
    const displayName = normalizeCategoryName(rawName);
    if (!displayName) return null;
    const key = categoryLookupKey(displayName);
    if (!index.has(key)) {
      const adminMeta = getAdminCategoryMeta(displayName);
      index.set(key, {
        key,
        displayName,
        slug: buildCategorySlug(displayName),
        isHidden: false,
        memberArticles: [],
        memberMatchSources: new Map<string, 'tag' | 'link' | 'both'>(),
        subcategoryKeys: new Set<string>(),
        parentNames: [],
        isAdministrative: Boolean(adminMeta),
        description: adminMeta?.description,
        adminHash: adminMeta?.adminHash,
      });
    }
    return index.get(key)!;
  };

  // 0. Registrar taxonomia administrativa oficial quando solicitado (GEW.19.C.1324.7EA)
  if (options?.includeAdminTaxonomy) {
    const rootAdmin = ensureEntry(ADMIN_CATEGORY_SCOPE_ROOT);
    for (const group of ADMINISTRATIVE_CATEGORY_TREE) {
      const groupEntry = ensureEntry(group.name);
      if (rootAdmin && groupEntry && groupEntry.key !== rootAdmin.key) {
        rootAdmin.subcategoryKeys.add(groupEntry.key);
        if (!groupEntry.parentNames.some(p => categoryLookupKey(p) === rootAdmin.key)) {
          groupEntry.parentNames.push(rootAdmin.displayName);
        }
      }
      for (const sub of group.subcategories) {
        const subEntry = ensureEntry(sub.name);
        if (groupEntry && subEntry && subEntry.key !== groupEntry.key) {
          groupEntry.subcategoryKeys.add(subEntry.key);
          if (!subEntry.parentNames.some(p => categoryLookupKey(p) === groupEntry.key)) {
            subEntry.parentNames.push(groupEntry.displayName);
          }
        }
      }
    }
  }

  // 1. Registrar páginas explícitas do namespace 14 (Categoria: / Category:)
  for (const art of allArticles) {
    const parsed = parseTitle(art.slug || art.title);
    if (parsed.namespaceId === 14 || art.namespace === 14) {
      const catBase =
        parsed.namespaceId === 14
          ? parsed.baseTitle
          : normalizeCategoryName(art.title || art.slug);
      const entry = ensureEntry(catBase);
      if (entry) {
        entry.categoryArticle = art;
        entry.displayName = catBase.trim() || entry.displayName;
        entry.slug = buildCategorySlug(entry.displayName);
        entry.isHidden = isHiddenCategoryWikitext(art.wikitext);
        if (art.summary && !entry.description) {
          entry.description = art.summary;
        }
      }
    }
  }

  // 2. Registrar associações de artigos (tag, article.categories, link e caminho Pai > Sub)
  for (const art of allArticles) {
    const parsed = parseTitle(art.slug || art.title);
    const effectiveCats = getEffectiveArticleCategories(art);
    const linkedCats = extractCategoryLinksFromWikitext(art.wikitext || '').map(c => c.name);
    const inlineEdges = extractInlineSubcategoryEdges(art.wikitext || '');
    const isCategoryNamespace = parsed.namespaceId === 14 || art.namespace === 14;

    for (const edge of inlineEdges) {
      const parentEntry = ensureEntry(edge.parent);
      const childEntry = ensureEntry(edge.child);
      if (parentEntry && childEntry && parentEntry.key !== childEntry.key) {
        parentEntry.subcategoryKeys.add(childEntry.key);
        if (!childEntry.parentNames.some(p => categoryLookupKey(p) === parentEntry.key)) {
          childEntry.parentNames.push(parentEntry.displayName);
        }
      }
    }

    if (isCategoryNamespace) {
      const catBase =
        parsed.namespaceId === 14
          ? parsed.baseTitle
          : normalizeCategoryName(art.title || art.slug);
      const childEntry = ensureEntry(catBase);
      if (!childEntry) continue;

      for (const parentCat of effectiveCats) {
        const parentEntry = ensureEntry(parentCat);
        if (parentEntry && parentEntry.key !== childEntry.key) {
          parentEntry.subcategoryKeys.add(childEntry.key);
          if (!childEntry.parentNames.some(p => categoryLookupKey(p) === parentEntry.key)) {
            childEntry.parentNames.push(parentEntry.displayName);
          }
        }
      }
    } else {
      const registerMember = (catName: string, source: 'tag' | 'link') => {
        const entry = ensureEntry(catName);
        if (!entry) return;
        const slugKey = art.slug.toLowerCase();
        const prevSource = entry.memberMatchSources.get(slugKey);
        if (!prevSource) {
          entry.memberMatchSources.set(slugKey, source);
          entry.memberArticles.push(art);
        } else if (prevSource !== source && prevSource !== 'both') {
          entry.memberMatchSources.set(slugKey, 'both');
        }
      };

      for (const cat of effectiveCats) {
        registerMember(cat, 'tag');
      }
      for (const linkedCat of linkedCats) {
        registerMember(linkedCat, 'link');
      }
    }
  }

  // 3. Aplicar relações convencionais conhecidas para categorias que existem na wiki
  for (const entry of Array.from(index.values())) {
    const mappedParent =
      CATEGORY_HIERARCHY_PARENTS[entry.displayName] ||
      Object.entries(CATEGORY_HIERARCHY_PARENTS).find(
        ([child]) => categoryLookupKey(child) === entry.key
      )?.[1];

    if (mappedParent && entry.parentNames.length === 0) {
      const parentEntry = ensureEntry(mappedParent);
      if (parentEntry && parentEntry.key !== entry.key) {
        parentEntry.subcategoryKeys.add(entry.key);
        entry.parentNames.push(parentEntry.displayName);
      }
    }
  }

  // 4. Ordenar membros e pais alfabeticamente por padrão
  for (const entry of Array.from(index.values())) {
    entry.memberArticles.sort((a, b) =>
      resolvePageSortKey(a, entry.displayName).localeCompare(
        resolvePageSortKey(b, entry.displayName),
        'pt-BR',
        { sensitivity: 'base', numeric: true }
      )
    );
    entry.parentNames.sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true })
    );
  }

  return index;
}

/**
 * Monta o diretório hierárquico completo de categorias e subcategorias (gerais + administrativas)
 * de todas as páginas e artigos (GEW.19.C.1322.7EA / GEW.19.C.1323.7EA / GEW.19.C.1324.7EA).
 */
export function buildFullCategoryDirectory(
  allArticles: Article[],
  options?: { includeHidden?: boolean }
): FullCategoryDirectory {
  const index = buildCategoryIndex(allArticles, { includeAdminTaxonomy: true });
  const includeHidden = Boolean(options?.includeHidden);

  const buildNode = (entry: CategoryIndexEntry, visited: Set<string>): CategoryDirectoryNode => {
    const nextVisited = new Set(visited);
    nextVisited.add(entry.key);

    const subcategories: CategoryDirectoryNode[] = [];
    for (const subKey of entry.subcategoryKeys) {
      if (nextVisited.has(subKey)) continue;
      const subEntry = index.get(subKey);
      if (!subEntry) continue;
      if (!includeHidden && subEntry.isHidden) continue;
      subcategories.push(buildNode(subEntry, nextVisited));
    }

    subcategories.sort((a, b) =>
      a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' })
    );

    return {
      key: entry.key,
      displayName: entry.displayName,
      slug: entry.slug,
      isHidden: entry.isHidden,
      isAdministrative: Boolean(entry.isAdministrative),
      description: entry.description,
      adminHash: entry.adminHash,
      pageCount: entry.memberArticles.length,
      memberArticles: entry.memberArticles,
      subcategories,
    };
  };

  const visibleEntries = Array.from(index.values()).filter(
    entry => includeHidden || !entry.isHidden
  );
  const adminRootKey = categoryLookupKey(ADMIN_CATEGORY_SCOPE_ROOT);

  const generalParents = visibleEntries
    .filter(
      entry =>
        !entry.isAdministrative &&
        entry.parentNames.filter(p => index.has(categoryLookupKey(p))).length === 0
    )
    .map(entry => buildNode(entry, new Set()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }));

  const adminParents = visibleEntries
    .filter(
      entry =>
        entry.isAdministrative &&
        entry.key !== adminRootKey &&
        entry.parentNames.some(p => categoryLookupKey(p) === adminRootKey)
    )
    .map(entry => buildNode(entry, new Set([adminRootKey])))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }));

  const allParents = [...generalParents, ...adminParents];

  let totalSubcategories = 0;
  const countSubs = (nodes: CategoryDirectoryNode[]) => {
    for (const node of nodes) {
      totalSubcategories += node.subcategories.length;
      countSubs(node.subcategories);
    }
  };
  countSubs(allParents);

  const uniqueArticleSlugs = new Set<string>();
  for (const entry of visibleEntries) {
    for (const art of entry.memberArticles) {
      uniqueArticleSlugs.add(art.slug.toLowerCase());
    }
  }

  return {
    allParents,
    generalParents,
    adminParents,
    totalCategories: allParents.length,
    totalSubcategories,
    totalArticlesIndexed: uniqueArticleSlugs.size,
  };
}

/**
 * Gera todos os dados estruturados para exibir uma página Categoria:<Nome> no estilo Wikipédia.
 */
export function getCategoryPageDetails(
  rawCategoryName: string,
  allArticles: Article[]
): CategoryPageDetails {
  const categoryName = normalizeCategoryName(rawCategoryName);
  const key = categoryLookupKey(categoryName);
  const isAdmin = isAdministrativeCategory(categoryName);
  const index = buildCategoryIndex(allArticles, { includeAdminTaxonomy: isAdmin });
  const currentEntry = index.get(key);

  const subcategories: CategorySubcategoryItem[] = [];
  if (currentEntry) {
    for (const subKey of currentEntry.subcategoryKeys) {
      const subEntry = index.get(subKey);
      if (!subEntry) continue;
      const sortKey = subEntry.categoryArticle
        ? resolvePageSortKey(subEntry.categoryArticle, categoryName)
        : subEntry.displayName;

      subcategories.push({
        name: subEntry.displayName,
        slug: subEntry.slug,
        sortKey,
        pageCount: subEntry.memberArticles.length,
        subCount: subEntry.subcategoryKeys.size,
        exists: Boolean(subEntry.categoryArticle && subEntry.categoryArticle.latestRevisionId !== 'virtual-category'),
        isHidden: subEntry.isHidden,
        summary: subEntry.categoryArticle?.summary,
      });
    }
  }

  subcategories.sort((a, b) =>
    a.sortKey.localeCompare(b.sortKey, 'pt-BR', { sensitivity: 'base', numeric: true })
  );

  const pages: CategoryMemberPageItem[] = (currentEntry?.memberArticles || [])
    .map(article => ({
      article,
      sortKey: resolvePageSortKey(article, categoryName),
      matchSource: currentEntry?.memberMatchSources.get(article.slug.toLowerCase()) || 'tag',
    }))
    .sort((a, b) =>
      a.sortKey.localeCompare(b.sortKey, 'pt-BR', { sensitivity: 'base', numeric: true })
    );

  const categoryArticle =
    currentEntry?.categoryArticle &&
    currentEntry.categoryArticle.latestRevisionId !== 'virtual-category'
      ? currentEntry.categoryArticle
      : undefined;

  return {
    categoryName: currentEntry?.displayName || categoryName,
    slug: buildCategorySlug(currentEntry?.displayName || categoryName),
    categoryArticle,
    isVirtual: !categoryArticle,
    isHidden: currentEntry?.isHidden || false,
    parentCategories: currentEntry?.parentNames || [],
    subcategories,
    subcategoryGroups: groupByInitialLetter(subcategories, item => item.sortKey),
    pages,
    pageGroups: groupByInitialLetter(pages, item => item.sortKey),
    totalSubcategories: subcategories.length,
    totalPages: pages.length,
  };
}

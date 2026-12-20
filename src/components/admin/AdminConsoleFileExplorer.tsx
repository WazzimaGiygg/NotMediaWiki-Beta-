import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Blocks,
  BookOpen,
  Bot,
  ChevronRight,
  Clock,
  Cloud,
  CloudUpload,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileCode2,
  FileText,
  Fingerprint,
  Folder,
  FolderOpen,
  FolderTree,
  Globe,
  HardDrive,
  HeartHandshake,
  History,
  Home,
  Layers,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Megaphone,
  MessageSquare,
  Puzzle,
  Radio,
  Scale,
  ScrollText,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldBan,
  Shuffle,
  Siren,
  Sparkles,
  Star,
  Tag,
  Terminal,
  Trash2,
  Unlock,
  Upload,
  User,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import {
  ADMIN_EXPLORER_FOLDERS,
  ADMIN_EXPLORER_GROUP_LABELS,
  ADMIN_EXPLORER_MODULES,
  AdminExplorerCategoryGroup,
  AdminExplorerFolderNode,
  AdminExplorerModuleNode,
  AdminExplorerNode,
  countModulesInsideFolder,
  getAdminExplorerBreadcrumbs,
  getAdminExplorerChildren,
  getAdminExplorerFolderByPath,
  getAdminExplorerModuleByTabId,
  SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
  SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
  SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
  SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
  SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
  SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH,
  SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
  SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
  SYSTEM_DATABASE_FIREBASE_FOLDER_PATH,
  SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
} from '../../services/adminConsoleExplorerCatalog';
import {
  groupArticlesByMonth,
} from '../../services/articlesExplorerCatalog';
import {
  groupUsersByMonth,
} from '../../services/directoryExplorerCatalog';
import type { Article, UserSession } from '../../types';
import {
  SPECIAL_PAGE_EXPLORER_ITEMS,
  SpecialPageExplorerItem,
  formatMonthLabelPtBr,
  getCurrentMonthKey,
} from '../../services/specialPagesExplorerCatalog';
import {
  USER_PAGE_EXPLORER_ITEMS,
  UserPageExplorerItem,
} from '../../services/userPageExplorerCatalog';
import type { UserPageTab } from '../UserPageView';
import {
  SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
  SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
  SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ADMIN_LGPD_FOLDER_PATH,
  SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
  SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
  SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
  SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
  SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
} from '../../services/firestoreExplorerService';
import {
  UnifiedRootNavId,
  getUnifiedRootNavEntries,
  getUnifiedRootNavEntryById,
  navigateToUnifiedRootEntry,
} from '../../services/unifiedRootExplorerCatalog';

export interface AdminConsoleFileExplorerProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  tabEnabledMap: Record<string, boolean>;
  canImportArticles: boolean;
  onOpenUserPageTab?: (tab: UserPageTab) => void;
  onOpenSpecialPage?: (pageId: string) => void;
  onOpenRecentChanges?: () => void;
  onOpenUserDirectory?: () => void;
  onOpenRecentArticles?: () => void;
  onOpenBureaucratsDirectory?: () => void;
  onOpenNavView?: (viewId: UnifiedRootNavId) => void;
  initialFolderPath?: string;
  articles?: Article[];
  users?: UserSession[];
}

type SortField = 'name' | 'classification' | 'group' | 'status';
type SortDirection = 'asc' | 'desc';
type ViewMode = 'details' | 'grid';

const TAB_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  arbitration: Scale,
  checkuser: Fingerprint,
  unblock: Unlock,
  data_removal: Trash2,
  emergency: Siren,
  lgpd_rules: Shield,
  blp_ethics: HeartHandshake,
  import_articles: Upload,
  site_notice: Megaphone,
  templates: Blocks,
  users: Users,
  antispam: ShieldBan,
  domains: Globe,
  bots: Bot,
  daily_checklist: Award,
  vpn_checker: ShieldAlert,
  extensions: Puzzle,
  firebase: Cloud,
  history: Clock,
  logs: ScrollText,
  mesh: Server,
  events: Radio,
  migration: Layers,
  workbench: Terminal,
};

const USER_PAGE_TAB_ICON_MAP: Record<
  UserPageTab,
  React.ComponentType<{ className?: string }>
> = {
  pagina: User,
  contribuicoes: History,
  karma: Zap,
  userboxes: Sparkles,
  discussao: MessageSquare,
  checklist: Award,
  tutorial: BookOpen,
};

function convertUserPageItemToExplorerModule(
  item: UserPageExplorerItem
): AdminExplorerModuleNode {
  return {
    id: item.id,
    tabId: `userpage:${item.tabId}`,
    kind: 'module',
    name: item.name,
    fileName: item.fileName,
    path: item.path,
    parentPath: item.parentPath,
    categoryGroup: 'pagina_do_usuario',
    classification: item.classification,
    mimeType: item.mimeType,
    extension: item.extension,
    badge: item.badge,
    description: item.description,
    physicalFirestorePath: item.sourceCollection,
    sortOrder: 100 + item.sortOrder,
  };
}

const USER_PAGE_MODULE_NODES: AdminExplorerModuleNode[] =
  USER_PAGE_EXPLORER_ITEMS.map(convertUserPageItemToExplorerModule);

function isUserPageModule(tabId: string): boolean {
  return tabId.startsWith('userpage:');
}

function extractUserPageTab(tabId: string): UserPageTab {
  return tabId.replace('userpage:', '') as UserPageTab;
}

const SPECIAL_PAGE_ICON_MAP: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  SpecialPages: Layers,
  RecentChanges: Clock,
  AllPages: FileText,
  Templates: Blocks,
  CategoryExplorer: Tag,
  Categories: FolderTree,
  SemanticData: Database,
  WhatLinksHere: Link2,
  Contributions: Users,
  Watchlist: Star,
  Random: Shuffle,
  Upload: CloudUpload,
  ExportXml: Download,
  Import: Upload,
  Bureaucrats: Shield,
};

function convertSpecialPageToExplorerModule(
  item: SpecialPageExplorerItem
): AdminExplorerModuleNode {
  return {
    id: item.id,
    tabId: `special:${item.pageId}`,
    kind: 'module',
    name: item.name,
    fileName: item.fileName,
    path: item.path,
    parentPath: item.parentPath,
    categoryGroup: 'paginas_especiais',
    classification: item.classification,
    mimeType: item.mimeType,
    extension: item.extension,
    badge: item.badge,
    description: item.description,
    physicalFirestorePath: item.sourceCollection,
    sortOrder: 200 + item.sortOrder,
  };
}

const SPECIAL_PAGE_MODULE_NODES: AdminExplorerModuleNode[] =
  SPECIAL_PAGE_EXPLORER_ITEMS.map(convertSpecialPageToExplorerModule);

function buildRecentChangesMonthModuleNode(): AdminExplorerModuleNode {
  const monthKey = getCurrentMonthKey();
  const label = formatMonthLabelPtBr(monthKey);
  return {
    id: `rc_month_${monthKey}`,
    tabId: 'recent_changes',
    kind: 'module',
    name: `Mudanças Recentes — ${label}`,
    fileName: `MudancasRecentes_${monthKey}.rc.log.json`,
    path: `${SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}/${monthKey}`,
    parentPath: SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
    categoryGroup: 'mudancas_recentes',
    classification: 'Registro mensal de mudanças',
    mimeType: 'application/x-wiki-recentchanges+json',
    extension: '.rc.log.json',
    badge: 'Por mês',
    description:
      'Pasta mensal das alterações recentes do Wiki. Abre Especial:MudançasRecentes com limite automático de 1 mês por vez para evitar sobrecarga.',
    physicalFirestorePath: 'revisions',
    sortOrder: 300,
  };
}

const RECENT_CHANGES_MONTH_NODES: AdminExplorerModuleNode[] = [
  buildRecentChangesMonthModuleNode(),
];

function isSpecialPageModule(tabId: string): boolean {
  return tabId.startsWith('special:');
}

function isRecentChangesModule(tabId: string): boolean {
  return tabId === 'recent_changes';
}

function isArticlesMonthModule(tabId: string): boolean {
  return tabId === 'all_articles_month';
}

function isRecentArticlesMonthModule(tabId: string): boolean {
  return tabId === 'recent_articles_month';
}

function isAllUsersMonthModule(tabId: string): boolean {
  return tabId === 'all_users_month';
}

function isBureaucratsMonthModule(tabId: string): boolean {
  return tabId === 'bureaucrats_month';
}

function isRootNavModule(tabId: string): boolean {
  return tabId.startsWith('nav:');
}

function extractRootNavId(tabId: string): UnifiedRootNavId {
  return tabId.replace('nav:', '') as UnifiedRootNavId;
}

const ROOT_NAV_ICON_MAP: Record<
  UnifiedRootNavId,
  React.ComponentType<{ className?: string }>
> = {
  home: Home,
  reader: FileText,
  recent_changes: Clock,
  special: Layers,
  directory: Users,
  bureaucrats: Shield,
  editor: Edit3,
  promo_video: Video,
  import: Upload,
  dev_admin: Terminal,
};

function isExternalDirectoryModule(tabId: string): boolean {
  return (
    isRootNavModule(tabId) ||
    isUserPageModule(tabId) ||
    isSpecialPageModule(tabId) ||
    isRecentChangesModule(tabId) ||
    isArticlesMonthModule(tabId) ||
    isRecentArticlesMonthModule(tabId) ||
    isAllUsersMonthModule(tabId) ||
    isBureaucratsMonthModule(tabId)
  );
}

function buildArticleMonthNodes(articles: Article[]): AdminExplorerModuleNode[] {
  const buckets = groupArticlesByMonth(articles);
  if (buckets.length === 0) {
    const monthKey = getCurrentMonthKey();
    const label = formatMonthLabelPtBr(monthKey);
    return [
      {
        id: `art_month_${monthKey}`,
        tabId: 'all_articles_month',
        kind: 'module',
        name: `Artigos — ${label}`,
        fileName: `Artigos_${monthKey}.wiki.idx.json`,
        path: `${SYSTEM_ADMIN_ARTICLES_FOLDER_PATH}/${monthKey}`,
        parentPath: SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
        categoryGroup: 'artigos',
        classification: 'Pasta mensal de artigos',
        mimeType: 'application/x-wiki-articles-month+json',
        extension: '.wiki.idx.json',
        badge: 'Por mês',
        description:
          'Índice mensal dos artigos do Wiki. Abre Especial:TodasAsPáginas com limite automático de 1 mês por vez para evitar sobrecarga.',
        physicalFirestorePath: 'articles',
        sortOrder: 400,
      },
    ];
  }

  return buckets.map((bucket, idx) => ({
    id: `art_month_${bucket.monthKey}`,
    tabId: 'all_articles_month',
    kind: 'module',
    name: `Artigos — ${bucket.label}`,
    fileName: `Artigos_${bucket.monthKey}.wiki.idx.json`,
    path: bucket.folderPath,
    parentPath: SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
    categoryGroup: 'artigos',
    classification: `Pasta mensal (${bucket.items.length} artigo(s))`,
    mimeType: 'application/x-wiki-articles-month+json',
    extension: '.wiki.idx.json',
    badge: `${bucket.items.length} art.`,
    description: `${bucket.items.length} artigo(s) atualizado(s) em ${bucket.label} (${bucket.totalBytes.toLocaleString('pt-BR')} bytes). Abre Especial:TodasAsPáginas limitado por mês.`,
    physicalFirestorePath: 'articles',
    sortOrder: 400 + idx,
  }));
}

function buildRecentArticlesMonthNodes(articles: Article[]): AdminExplorerModuleNode[] {
  const buckets = groupArticlesByMonth(articles);
  if (buckets.length === 0) {
    const monthKey = getCurrentMonthKey();
    const label = formatMonthLabelPtBr(monthKey);
    return [
      {
        id: `rec_art_month_${monthKey}`,
        tabId: 'recent_articles_month',
        kind: 'module',
        name: `Artigos Recentes — ${label}`,
        fileName: `ArtigosRecentes_${monthKey}.wiki.idx.json`,
        path: `${SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH}/${monthKey}`,
        parentPath: SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
        categoryGroup: 'artigos_recentes',
        classification: 'Pasta mensal de artigos recentes',
        mimeType: 'application/x-wiki-recent-articles-month+json',
        extension: '.wiki.idx.json',
        badge: 'Por mês',
        description:
          'Índice mensal dos artigos recentes da página inicial com limite de 1 mês por vez para evitar sobrecarga.',
        physicalFirestorePath: 'articles',
        sortOrder: 450,
      },
    ];
  }

  return buckets.map((bucket, idx) => ({
    id: `rec_art_month_${bucket.monthKey}`,
    tabId: 'recent_articles_month',
    kind: 'module',
    name: `Artigos Recentes — ${bucket.label}`,
    fileName: `ArtigosRecentes_${bucket.monthKey}.wiki.idx.json`,
    path: `${SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH}/${bucket.monthKey}`,
    parentPath: SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
    categoryGroup: 'artigos_recentes',
    classification: `Pasta mensal (${bucket.items.length} artigo(s))`,
    mimeType: 'application/x-wiki-recent-articles-month+json',
    extension: '.wiki.idx.json',
    badge: `${bucket.items.length} art.`,
    description: `${bucket.items.length} artigo(s) recente(s) em ${bucket.label}. Abre a seção Artigos Recentes limitada por mês.`,
    physicalFirestorePath: 'articles',
    sortOrder: 450 + idx,
  }));
}

function buildUsersMonthNodes(users: UserSession[]): AdminExplorerModuleNode[] {
  const buckets = groupUsersByMonth(users, 'all_users');
  if (buckets.length === 0) {
    const monthKey = getCurrentMonthKey();
    const label = formatMonthLabelPtBr(monthKey);
    return [
      {
        id: `usr_month_${monthKey}`,
        tabId: 'all_users_month',
        kind: 'module',
        name: `Todos os Usuários — ${label}`,
        fileName: `Usuarios_${monthKey}.users.idx.json`,
        path: `${SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH}/${monthKey}`,
        parentPath: SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
        categoryGroup: 'todos_os_usuarios',
        classification: 'Pasta mensal de usuários',
        mimeType: 'application/x-wiki-users-month+json',
        extension: '.users.idx.json',
        badge: 'Por mês',
        description:
          'Diretório mensal de todos os usuários do Wiki com limite de 1 mês por vez para evitar sobrecarga.',
        physicalFirestorePath: 'users',
        sortOrder: 500,
      },
    ];
  }

  return buckets.map((bucket, idx) => ({
    id: `usr_month_${bucket.monthKey}`,
    tabId: 'all_users_month',
    kind: 'module',
    name: `Todos os Usuários — ${bucket.label}`,
    fileName: `Usuarios_${bucket.monthKey}.users.idx.json`,
    path: bucket.folderPath,
    parentPath: SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
    categoryGroup: 'todos_os_usuarios',
    classification: `Pasta mensal (${bucket.items.length} conta(s))`,
    mimeType: 'application/x-wiki-users-month+json',
    extension: '.users.idx.json',
    badge: `${bucket.items.length} usr.`,
    description: `${bucket.items.length} conta(s) ativa(s) em ${bucket.label}. Abre o Diretório de Usuários limitado por mês.`,
    physicalFirestorePath: 'users',
    sortOrder: 500 + idx,
  }));
}

function buildBureaucratsMonthNodes(users: UserSession[]): AdminExplorerModuleNode[] {
  const bureaucratUsers = users.filter(u => u.role === 'bureaucrat' || u.role === 'sysop');
  const buckets = groupUsersByMonth(bureaucratUsers, 'bureaucrats');
  if (buckets.length === 0) {
    const monthKey = getCurrentMonthKey();
    const label = formatMonthLabelPtBr(monthKey);
    return [
      {
        id: `bur_month_${monthKey}`,
        tabId: 'bureaucrats_month',
        kind: 'module',
        name: `Burocratas — ${label}`,
        fileName: `Burocratas_${monthKey}.bur.idx.json`,
        path: `${SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH}/${monthKey}`,
        parentPath: SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
        categoryGroup: 'burocratas',
        classification: 'Pasta mensal de burocratas',
        mimeType: 'application/x-wiki-bureaucrats-month+json',
        extension: '.bur.idx.json',
        badge: 'Por mês',
        description:
          'Corpo mensal de burocratas e administradores do Wiki com limite de 1 mês por vez para evitar sobrecarga.',
        physicalFirestorePath: 'users',
        sortOrder: 550,
      },
    ];
  }

  return buckets.map((bucket, idx) => ({
    id: `bur_month_${bucket.monthKey}`,
    tabId: 'bureaucrats_month',
    kind: 'module',
    name: `Burocratas — ${bucket.label}`,
    fileName: `Burocratas_${bucket.monthKey}.bur.idx.json`,
    path: bucket.folderPath,
    parentPath: SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
    categoryGroup: 'burocratas',
    classification: `Pasta mensal (${bucket.items.length} membro(s))`,
    mimeType: 'application/x-wiki-bureaucrats-month+json',
    extension: '.bur.idx.json',
    badge: `${bucket.items.length} bur.`,
    description: `${bucket.items.length} burocrata(s)/admin(s) em ${bucket.label}. Abre Especial:Burocratas limitado por mês.`,
    physicalFirestorePath: 'users',
    sortOrder: 550 + idx,
  }));
}

function extractSpecialPageId(tabId: string): string {
  return tabId.replace('special:', '');
}

function getModuleIcon(tabId: string) {
  if (isRootNavModule(tabId)) {
    return ROOT_NAV_ICON_MAP[extractRootNavId(tabId)] || ExternalLink;
  }
  if (isUserPageModule(tabId)) {
    return USER_PAGE_TAB_ICON_MAP[extractUserPageTab(tabId)] || FileText;
  }
  if (isSpecialPageModule(tabId)) {
    return SPECIAL_PAGE_ICON_MAP[extractSpecialPageId(tabId)] || FileText;
  }
  if (isRecentChangesModule(tabId)) {
    return Clock;
  }
  if (isArticlesMonthModule(tabId) || isRecentArticlesMonthModule(tabId)) {
    return FileText;
  }
  if (isAllUsersMonthModule(tabId)) {
    return Users;
  }
  if (isBureaucratsMonthModule(tabId)) {
    return Shield;
  }
  return TAB_ICON_MAP[tabId] || FileText;
}

function getModuleIconColor(group: AdminExplorerCategoryGroup): string {
  switch (group) {
    case 'navegacao_raiz':
      return 'text-blue-600 dark:text-blue-400';
    case 'pedidos_documentos':
      return 'text-purple-600 dark:text-purple-400';
    case 'normas_etica':
      return 'text-amber-600 dark:text-amber-400';
    case 'moderacao_config':
      return 'text-blue-600 dark:text-blue-400';
    case 'operacao_gamificacao':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'pagina_do_usuario':
      return 'text-sky-600 dark:text-sky-400';
    case 'paginas_especiais':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'mudancas_recentes':
      return 'text-blue-600 dark:text-blue-400';
    case 'artigos':
    case 'artigos_recentes':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'todos_os_usuarios':
      return 'text-indigo-600 dark:text-indigo-400';
    case 'burocratas':
      return 'text-purple-600 dark:text-purple-400';
    case 'infraestrutura':
      return 'text-slate-600 dark:text-slate-300';
    case 'modulos_sistema':
    default:
      return 'text-indigo-600 dark:text-indigo-400';
  }
}

export const AdminConsoleFileExplorer: React.FC<AdminConsoleFileExplorerProps> = ({
  activeTab,
  onSelectTab,
  tabEnabledMap,
  canImportArticles,
  onOpenUserPageTab,
  onOpenSpecialPage,
  onOpenRecentChanges,
  onOpenUserDirectory,
  onOpenRecentArticles,
  onOpenBureaucratsDirectory,
  onOpenNavView,
  initialFolderPath,
  articles = [],
  users = [],
}) => {
  const rootNavNodes = useMemo<AdminExplorerModuleNode[]>(() => {
    const entries = getUnifiedRootNavEntries({
      isAdminOrBureaucrat: canImportArticles,
    });
    return entries.map(entry => ({
      id: `nav_${entry.id}`,
      tabId: `nav:${entry.id}`,
      kind: 'module',
      name: entry.label,
      fileName: entry.fileName,
      path: entry.path,
      parentPath: '',
      categoryGroup: 'navegacao_raiz',
      classification: entry.classification,
      mimeType: entry.mimeType,
      extension: entry.extension,
      badge: entry.hash.replace('#', ''),
      description: entry.description,
      sortOrder: entry.sortOrder,
    }));
  }, [canImportArticles]);
  const articleMonthNodes = useMemo(
    () => buildArticleMonthNodes(articles),
    [articles]
  );
  const recentArticleMonthNodes = useMemo(
    () => buildRecentArticlesMonthNodes(articles),
    [articles]
  );
  const usersMonthNodes = useMemo(
    () => buildUsersMonthNodes(users),
    [users]
  );
  const bureaucratsMonthNodes = useMemo(
    () => buildBureaucratsMonthNodes(users),
    [users]
  );
  const initialModule = getAdminExplorerModuleByTabId(activeTab);
  const initialFolder =
    initialFolderPath !== undefined
      ? initialFolderPath
      : initialModule?.parentPath || SYSTEM_ADMIN_FOLDER_PATH;

  const [currentPath, setCurrentPath] = useState<string>(initialFolder);
  const [historyStack, setHistoryStack] = useState<string[]>([initialFolder]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [selectedPath, setSelectedPath] = useState<string>(
    initialModule?.path || initialFolder
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Keep selected item synced when activeTab changes externally (e.g. "Manage Extensions" button)
  useEffect(() => {
    const mod = getAdminExplorerModuleByTabId(activeTab);
    if (!mod) return;
    setSelectedPath(mod.path);
  }, [activeTab]);

  const navigateToFolder = (path: string) => {
    if (path === currentPath) return;
    const nextStack = historyStack.slice(0, historyIndex + 1);
    nextStack.push(path);
    setHistoryStack(nextStack);
    setHistoryIndex(nextStack.length - 1);
    setCurrentPath(path);
    setSearchQuery('');
    const folder = getAdminExplorerFolderByPath(path);
    setSelectedPath(folder?.path || path);
  };

  const handleGoBack = () => {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    setCurrentPath(historyStack[nextIndex]);
  };

  const handleGoForward = () => {
    if (historyIndex >= historyStack.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    setCurrentPath(historyStack[nextIndex]);
  };

  const handleGoUp = () => {
    if (!currentPath) return;
    const currentFolder = getAdminExplorerFolderByPath(currentPath);
    navigateToFolder(currentFolder?.parentPath || '');
  };

  const handleSortHeaderClick = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const currentFolder = useMemo(
    () => getAdminExplorerFolderByPath(currentPath) || null,
    [currentPath]
  );

  const breadcrumbs = useMemo(
    () => getAdminExplorerBreadcrumbs(currentPath),
    [currentPath]
  );

  const visibleEntries = useMemo<AdminExplorerNode[]>(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    let list: AdminExplorerNode[];

    if (trimmed) {
      const folderMatches = ADMIN_EXPLORER_FOLDERS.filter(
        f =>
          f.name.toLowerCase().includes(trimmed) ||
          f.classification.toLowerCase().includes(trimmed) ||
          f.description.toLowerCase().includes(trimmed) ||
          f.path.toLowerCase().includes(trimmed)
      );
      const moduleMatches = [
        ...rootNavNodes,
        ...ADMIN_EXPLORER_MODULES,
        ...USER_PAGE_MODULE_NODES,
        ...SPECIAL_PAGE_MODULE_NODES,
        ...RECENT_CHANGES_MONTH_NODES,
        ...articleMonthNodes,
        ...recentArticleMonthNodes,
        ...usersMonthNodes,
        ...bureaucratsMonthNodes,
      ].filter(
        m =>
          (!m.bureaucratOnly || canImportArticles) &&
          (m.name.toLowerCase().includes(trimmed) ||
            m.fileName.toLowerCase().includes(trimmed) ||
            m.classification.toLowerCase().includes(trimmed) ||
            m.badge.toLowerCase().includes(trimmed) ||
            m.extension.toLowerCase().includes(trimmed) ||
            m.description.toLowerCase().includes(trimmed) ||
            ADMIN_EXPLORER_GROUP_LABELS[m.categoryGroup].toLowerCase().includes(trimmed))
      );
      list = [...folderMatches, ...moduleMatches];
    } else if (currentPath === '') {
      list = [
        ...getAdminExplorerChildren('', { canImportArticles }),
        ...rootNavNodes,
      ];
    } else if (currentPath === SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH) {
      list = USER_PAGE_MODULE_NODES;
    } else if (currentPath === SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH) {
      list = SPECIAL_PAGE_MODULE_NODES;
    } else if (currentPath === SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH) {
      list = RECENT_CHANGES_MONTH_NODES;
    } else if (currentPath === SYSTEM_ADMIN_ARTICLES_FOLDER_PATH) {
      list = articleMonthNodes;
    } else if (currentPath === SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH) {
      list = recentArticleMonthNodes;
    } else if (currentPath === SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH) {
      list = usersMonthNodes;
    } else if (currentPath === SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH) {
      list = bureaucratsMonthNodes;
    } else {
      list = getAdminExplorerChildren(currentPath, { canImportArticles });
    }

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === 'folder' ? -1 : 1;
      }
      if (sortField === 'classification') {
        return a.classification.localeCompare(b.classification, 'pt-BR') * dir;
      }
      if (sortField === 'group') {
        return (
          ADMIN_EXPLORER_GROUP_LABELS[a.categoryGroup].localeCompare(
            ADMIN_EXPLORER_GROUP_LABELS[b.categoryGroup],
            'pt-BR'
          ) * dir
        );
      }
      if (sortField === 'status') {
        const aEnabled = a.kind === 'folder' ? 1 : tabEnabledMap[a.tabId] !== false ? 1 : 0;
        const bEnabled = b.kind === 'folder' ? 1 : tabEnabledMap[b.tabId] !== false ? 1 : 0;
        if (aEnabled !== bEnabled) return (bEnabled - aEnabled) * dir;
      }
      return a.name.localeCompare(b.name, 'pt-BR') * dir;
    });
  }, [
    articleMonthNodes,
    bureaucratsMonthNodes,
    canImportArticles,
    currentPath,
    recentArticleMonthNodes,
    rootNavNodes,
    searchQuery,
    sortDirection,
    sortField,
    tabEnabledMap,
    usersMonthNodes,
  ]);

  const selectedNode = useMemo<AdminExplorerNode | null>(() => {
    const mod = [
      ...rootNavNodes,
      ...ADMIN_EXPLORER_MODULES,
      ...USER_PAGE_MODULE_NODES,
      ...SPECIAL_PAGE_MODULE_NODES,
      ...RECENT_CHANGES_MONTH_NODES,
      ...articleMonthNodes,
      ...recentArticleMonthNodes,
      ...usersMonthNodes,
      ...bureaucratsMonthNodes,
    ].find(m => m.path === selectedPath);
    if (mod) return mod;
    const folder = ADMIN_EXPLORER_FOLDERS.find(f => f.path === selectedPath);
    if (folder) return folder;
    return currentFolder;
  }, [
    articleMonthNodes,
    bureaucratsMonthNodes,
    currentFolder,
    recentArticleMonthNodes,
    rootNavNodes,
    selectedPath,
    usersMonthNodes,
  ]);

  const folderCount = useMemo(
    () => visibleEntries.filter(e => e.kind === 'folder').length,
    [visibleEntries]
  );
  const moduleCount = useMemo(
    () => visibleEntries.filter(e => e.kind === 'module').length,
    [visibleEntries]
  );

  const handleOpenNode = (node: AdminExplorerNode) => {
    if (node.kind === 'folder') {
      navigateToFolder(node.path);
    } else if (isRootNavModule(node.tabId)) {
      setSelectedPath(node.path);
      const entry = getUnifiedRootNavEntryById(extractRootNavId(node.tabId));
      if (entry) {
        navigateToUnifiedRootEntry(entry, onOpenNavView);
      }
    } else if (isUserPageModule(node.tabId)) {
      setSelectedPath(node.path);
      if (onOpenUserPageTab) {
        onOpenUserPageTab(extractUserPageTab(node.tabId));
      }
    } else if (isSpecialPageModule(node.tabId)) {
      setSelectedPath(node.path);
      const pageId = extractSpecialPageId(node.tabId);
      if (pageId === 'RecentChanges' && onOpenRecentChanges) {
        onOpenRecentChanges();
      } else if (onOpenSpecialPage) {
        onOpenSpecialPage(pageId);
      }
    } else if (isRecentChangesModule(node.tabId)) {
      setSelectedPath(node.path);
      if (onOpenRecentChanges) {
        onOpenRecentChanges();
      }
    } else if (isArticlesMonthModule(node.tabId)) {
      setSelectedPath(node.path);
      if (onOpenSpecialPage) {
        onOpenSpecialPage('AllPages');
      }
    } else if (isRecentArticlesMonthModule(node.tabId)) {
      setSelectedPath(node.path);
      if (onOpenRecentArticles) {
        onOpenRecentArticles();
      }
    } else if (isAllUsersMonthModule(node.tabId)) {
      setSelectedPath(node.path);
      if (onOpenUserDirectory) {
        onOpenUserDirectory();
      }
    } else if (isBureaucratsMonthModule(node.tabId)) {
      setSelectedPath(node.path);
      if (onOpenBureaucratsDirectory) {
        onOpenBureaucratsDirectory();
      } else if (onOpenSpecialPage) {
        onOpenSpecialPage('Bureaucrats');
      }
    } else {
      setSelectedPath(node.path);
      onSelectTab(node.tabId);
    }
  };

  const getFolderItemCount = (folderPath: string): number => {
    if (folderPath === SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH) {
      return USER_PAGE_MODULE_NODES.length;
    }
    if (folderPath === SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH) {
      return SPECIAL_PAGE_MODULE_NODES.length;
    }
    if (folderPath === SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH) {
      return RECENT_CHANGES_MONTH_NODES.length;
    }
    if (folderPath === SYSTEM_ADMIN_ARTICLES_FOLDER_PATH) {
      return articleMonthNodes.length;
    }
    if (folderPath === SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH) {
      return recentArticleMonthNodes.length;
    }
    if (folderPath === SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH) {
      return usersMonthNodes.length;
    }
    if (folderPath === SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH) {
      return bureaucratsMonthNodes.length;
    }
    const baseCount = countModulesInsideFolder(folderPath, { canImportArticles });
    if (
      folderPath === '' ||
      folderPath === SYSTEM_ROOT_FOLDER_PATH ||
      folderPath === SYSTEM_ADMIN_FOLDER_PATH
    ) {
      return (
        baseCount +
        (folderPath === '' ? rootNavNodes.length : 0) +
        USER_PAGE_MODULE_NODES.length +
        SPECIAL_PAGE_MODULE_NODES.length +
        RECENT_CHANGES_MONTH_NODES.length +
        articleMonthNodes.length +
        recentArticleMonthNodes.length +
        usersMonthNodes.length +
        bureaucratsMonthNodes.length
      );
    }
    return baseCount;
  };

  const renderTreeFolderButton = (
    path: string,
    label: string,
    indentClass = '',
    isSub = false
  ) => {
    const isActive = currentPath === path;
    const isAncestor = path !== '' && currentPath.startsWith(`${path}/`);
    const count = getFolderItemCount(path);

    return (
      <button
        key={path}
        type="button"
        onClick={() => navigateToFolder(path)}
        className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${indentClass} ${
          isActive
            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
        }`}
      >
        {isActive || isAncestor ? (
          <FolderOpen
            className={`${isSub ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 ${
              isActive ? 'text-amber-300 dark:text-amber-600' : 'text-amber-500'
            }`}
          />
        ) : (
          <Folder
            className={`${isSub ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-amber-500`}
          />
        )}
        <span className="truncate flex-1">{label}</span>
        <span
          className={`text-[10px] font-mono tabular-nums shrink-0 ${
            isActive ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400'
          }`}
        >
          {count}
        </span>
      </button>
    );
  };

  const SelectedModuleIcon =
    selectedNode?.kind === 'module' ? getModuleIcon(selectedNode.tabId) : FileCode2;

  return (
    <section
      data-testid="admin-console-file-explorer"
      aria-label="Navegador de arquivos das categorias e configurações administrativas"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* OS Top Toolbar: Back/Forward/Up + Breadcrumb + Search + View Switch */}
      <div className="px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleGoBack}
            disabled={historyIndex <= 0}
            title="Voltar"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoForward}
            disabled={historyIndex >= historyStack.length - 1}
            title="Avançar"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoUp}
            disabled={!currentPath}
            title="Subir um nível"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Clickable Address Bar / Breadcrumbs */}
        <nav
          aria-label="Caminho no navegador de arquivos"
          className="flex-1 min-w-[200px] px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded flex items-center gap-1 overflow-x-auto text-xs"
        >
          <button
            type="button"
            onClick={() => navigateToFolder('')}
            className="flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5 text-slate-500" />
            <span>Meu Sistema (/)</span>
          </button>
          {breadcrumbs.map(crumb => (
            <React.Fragment key={crumb.path}>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <button
                type="button"
                onClick={() => navigateToFolder(crumb.path)}
                className={`whitespace-nowrap shrink-0 cursor-pointer hover:underline ${
                  crumb.path === currentPath
                    ? 'font-semibold text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {crumb.label}
              </button>
            </React.Fragment>
          ))}
        </nav>

        {/* Live Search Filter */}
        <div className="relative min-w-[200px] sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar categorias e arquivos..."
            aria-label="Filtrar categorias e configurações"
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:focus:border-slate-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* View Mode Switch: Detalhes vs Ícones */}
        <div
          className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded shrink-0"
          role="group"
          aria-label="Modo de visualização da lista"
        >
          <button
            type="button"
            onClick={() => setViewMode('details')}
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'details'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ListIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Detalhes</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              viewMode === 'grid'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ícones</span>
          </button>
        </div>
      </div>

      {/* 3-Pane OS File Explorer Body */}
      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_290px] min-h-[380px]">
        {/* Left Pane: OS Directory Tree */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1 overflow-y-auto max-h-[420px]">
          <div className="px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Árvore da Administração
          </div>
          {renderTreeFolderButton('', 'Meu Sistema (/)')}
          <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
            <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
              Navegação (/)
            </div>
            {rootNavNodes.map(navNode => {
              const NavIcon = getModuleIcon(navNode.tabId);
              return (
                <button
                  key={navNode.path}
                  type="button"
                  onClick={() => handleOpenNode(navNode)}
                  className="w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80 cursor-pointer transition-colors"
                >
                  <NavIcon className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span className="truncate flex-1">{navNode.name}</span>
                </button>
              );
            })}
            <div className="pt-1">
              {renderTreeFolderButton(SYSTEM_ROOT_FOLDER_PATH, 'sistema')}
            </div>
            <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
              {renderTreeFolderButton(SYSTEM_ADMIN_FOLDER_PATH, 'administração')}
              <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
                  'Moderação & Configurações',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
                  'Normas, LGPD & Ética',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH,
                  'Operação & Gamificação',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
                  'Página do Usuário',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
                  'Páginas Especiais',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
                  'Mudanças Recentes',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
                  'Artigos',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
                  'Artigos Recentes',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
                  'Todos os Usuários',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
                  'Burocratas',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
                  'Conselho de Arbitragem',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
                  'Verificação de Contas',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
                  'Avaliação de Desbloqueio',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_LGPD_FOLDER_PATH,
                  'Exclusão LGPD / Oversight',
                  '',
                  true
                )}
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
                  'Emergência & Plantão 24/7',
                  '',
                  true
                )}
              </div>

              {renderTreeFolderButton(
                SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
                'Infraestrutura & Telemetria'
              )}
              {renderTreeFolderButton(
                SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
                'extensões'
              )}
              <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
                {renderTreeFolderButton(
                  SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
                  'Pasta das extensões',
                  '',
                  true
                )}
              </div>
              {renderTreeFolderButton(
                SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
                'Verificadores de Bots'
              )}
              {renderTreeFolderButton(
                SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
                'VPN, Proxies & Telemetria'
              )}
              {renderTreeFolderButton(
                SYSTEM_DATABASE_FIREBASE_FOLDER_PATH,
                'Firebase Cloud'
              )}
            </div>
          </div>
        </aside>

        {/* Center Pane: Directory Contents */}
        <div className="min-w-0 flex flex-col bg-white dark:bg-slate-900">
          {visibleEntries.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Folder className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <div className="font-medium text-slate-700 dark:text-slate-300">
                Nenhum item encontrado para &ldquo;{searchQuery}&rdquo;
              </div>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-1 px-3 py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Limpar filtro
              </button>
            </div>
          ) : viewMode === 'details' ? (
            <div className="overflow-x-auto flex-1 max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 z-10">
                  <tr>
                    <th className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('name')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Nome {sortField === 'name' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('classification')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Tipo / Classificação{' '}
                        {sortField === 'classification'
                          ? sortDirection === 'asc'
                            ? '↑'
                            : '↓'
                          : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 hidden sm:table-cell">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('group')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Categoria{' '}
                        {sortField === 'group' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('status')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Status{' '}
                        {sortField === 'status' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleEntries.map(entry => {
                    const isSelected = selectedNode?.path === entry.path;
                    const isCurrentActiveModule =
                      entry.kind === 'module' && entry.tabId === activeTab;
                    const isEnabled =
                      entry.kind === 'folder' || tabEnabledMap[entry.tabId] !== false;
                    const ModIcon =
                      entry.kind === 'module' ? getModuleIcon(entry.tabId) : Folder;

                    return (
                      <tr
                        key={entry.path}
                        onClick={() => {
                          setSelectedPath(entry.path);
                          if (
                            entry.kind === 'module' &&
                            !isExternalDirectoryModule(entry.tabId)
                          ) {
                            onSelectTab(entry.tabId);
                          }
                        }}
                        onDoubleClick={() => handleOpenNode(entry)}
                        className={`cursor-pointer transition-colors ${
                          isCurrentActiveModule
                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                            : isSelected
                              ? 'bg-slate-100/90 dark:bg-slate-800/70'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {entry.kind === 'folder' ? (
                              <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                            ) : (
                              <ModIcon
                                className={`w-4 h-4 shrink-0 ${getModuleIconColor(
                                  entry.categoryGroup
                                )}`}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {entry.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400 truncate">
                                {entry.kind === 'folder' ? entry.path : entry.fileName}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {entry.classification}
                        </td>
                        <td className="py-2 px-3 text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {ADMIN_EXPLORER_GROUP_LABELS[entry.categoryGroup]}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          {entry.kind === 'folder' ? (
                            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                              {getFolderItemCount(entry.path)} item(ns)
                            </span>
                          ) : (
                            <span
                              className={`text-[11px] font-medium ${
                                isCurrentActiveModule
                                  ? 'text-blue-700 dark:text-blue-300'
                                  : isEnabled
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {isCurrentActiveModule
                                ? 'Aberto'
                                : isEnabled
                                  ? 'Ativo'
                                  : 'Desativado'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 overflow-y-auto max-h-[420px]">
              {visibleEntries.map(entry => {
                const isSelected = selectedNode?.path === entry.path;
                const isCurrentActiveModule =
                  entry.kind === 'module' && entry.tabId === activeTab;
                const ModIcon =
                  entry.kind === 'module' ? getModuleIcon(entry.tabId) : Folder;

                return (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => {
                      setSelectedPath(entry.path);
                      if (
                        entry.kind === 'module' &&
                        !isExternalDirectoryModule(entry.tabId)
                      ) {
                        onSelectTab(entry.tabId);
                      }
                    }}
                    onDoubleClick={() => handleOpenNode(entry)}
                    className={`p-3 rounded-lg border text-center flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                      isCurrentActiveModule
                        ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700'
                        : isSelected
                          ? 'border-slate-400 bg-slate-100/70 dark:bg-slate-800 dark:border-slate-600'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {entry.kind === 'folder' ? (
                      <Folder className="w-8 h-8 text-amber-500" />
                    ) : (
                      <ModIcon
                        className={`w-7 h-7 ${getModuleIconColor(entry.categoryGroup)}`}
                      />
                    )}
                    <div className="w-full min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {entry.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {entry.classification}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Pane: OS Properties / Inspector */}
        <aside className="border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 flex flex-col justify-between gap-4">
          {selectedNode ? (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5">
                {selectedNode.kind === 'folder' ? (
                  <FolderOpen className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                ) : (
                  <SelectedModuleIcon
                    className={`w-6 h-6 shrink-0 mt-0.5 ${getModuleIconColor(
                      selectedNode.categoryGroup
                    )}`}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {selectedNode.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedNode.classification}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedNode.description}
              </p>

              <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-[11px] border-t border-b border-slate-200/80 dark:border-slate-800">
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Caminho</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[165px]" title={selectedNode.path}>
                    /{selectedNode.path || ''}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Categoria</dt>
                  <dd className="text-slate-800 dark:text-slate-200 text-right">
                    {ADMIN_EXPLORER_GROUP_LABELS[selectedNode.categoryGroup]}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Tipo MIME</dt>
                  <dd
                    className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[165px]"
                    title={selectedNode.mimeType}
                  >
                    {selectedNode.mimeType}
                  </dd>
                </div>
                {selectedNode.kind === 'module' && (
                  <>
                    <div className="py-1.5 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Extensão</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200">
                        {selectedNode.extension}
                      </dd>
                    </div>
                    {selectedNode.physicalFirestorePath && (
                      <div className="py-1.5 flex items-center justify-between gap-2">
                        <dt className="text-slate-500 dark:text-slate-400">Coleção</dt>
                        <dd className="font-mono text-slate-800 dark:text-slate-200">
                          /{selectedNode.physicalFirestorePath}
                        </dd>
                      </div>
                    )}
                    <div className="py-1.5 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Estado</dt>
                      <dd
                        className={`font-medium ${
                          tabEnabledMap[selectedNode.tabId] !== false
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {tabEnabledMap[selectedNode.tabId] !== false ? 'Ativo' : 'Desativado'}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <button
                type="button"
                onClick={() => handleOpenNode(selectedNode)}
                className="w-full py-2 px-4 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-opacity whitespace-nowrap"
              >
                {selectedNode.kind === 'folder' ? (
                  <>
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Abrir Pasta</span>
                  </>
                ) : (
                  <>
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>
                      {isRootNavModule(selectedNode.tabId)
                        ? 'Abrir Página'
                        : isUserPageModule(selectedNode.tabId)
                          ? 'Abrir Aba na Página do Usuário'
                          : isSpecialPageModule(selectedNode.tabId)
                            ? 'Abrir Página Especial'
                            : isRecentChangesModule(selectedNode.tabId)
                              ? 'Abrir Mudanças Recentes (Por Mês)'
                              : isArticlesMonthModule(selectedNode.tabId)
                                ? 'Abrir Artigos (Por Mês)'
                                : isRecentArticlesMonthModule(selectedNode.tabId)
                                  ? 'Abrir Artigos Recentes (Por Mês)'
                                  : isAllUsersMonthModule(selectedNode.tabId)
                                    ? 'Abrir Todos os Usuários (Por Mês)'
                                    : isBureaucratsMonthModule(selectedNode.tabId)
                                      ? 'Abrir Burocratas (Por Mês)'
                                      : selectedNode.tabId === activeTab
                                        ? 'Painel Aberto Abaixo'
                                        : 'Abrir Configuração'}
                    </span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Selecione uma pasta ou arquivo de configuração para ver suas propriedades e abrir o painel correspondente.
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            Todas as configurações normais permanecem preservadas abaixo — apenas a exibição foi organizada em pastas.
          </div>
        </aside>
      </div>

      {/* Quiet Status Bar */}
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {folderCount} pasta(s) · {moduleCount} item(ns)
          {selectedNode ? ` · Selecionado: ${selectedNode.name}` : ''}
        </div>
        <div>
          Exibição ativa:{' '}
          {getAdminExplorerModuleByTabId(activeTab)?.name ||
            (currentPath === '' ? 'Diretório raiz (/)' : activeTab || 'Diretório raiz (/)')}
        </div>
      </div>
    </section>
  );
};

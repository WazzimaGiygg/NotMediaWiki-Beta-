import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  ChevronRight,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  History,
  LayoutGrid,
  List as ListIcon,
  MessageSquare,
  Search,
  Sparkles,
  User,
  X,
  Zap,
} from 'lucide-react';
import type { UserPageTab } from './UserPageView';
import {
  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
  USER_PAGE_EXPLORER_CATEGORY_LABELS,
  USER_PAGE_EXPLORER_ITEMS,
  UserPageExplorerItem,
  getUserPageExplorerBreadcrumbs,
  getUserPageExplorerFolderByPath,
  getUserPageExplorerItemByTab,
} from '../services/userPageExplorerCatalog';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from '../services/firestoreExplorerService';

export interface UserPageFileExplorerProps {
  activeTab: UserPageTab;
  onSelectTab: (tab: UserPageTab) => void;
  contributionsCount: number;
  karmaPoints: number;
  userboxesCount: number;
  talkPostsCount: number;
  checklistPoints: number;
}

type SortField = 'order' | 'name' | 'classification' | 'category';
type SortDirection = 'asc' | 'desc';
type ViewMode = 'details' | 'grid';

const TAB_ICON_MAP: Record<UserPageTab, React.ComponentType<{ className?: string }>> = {
  pagina: User,
  contribuicoes: History,
  karma: Zap,
  userboxes: Sparkles,
  discussao: MessageSquare,
  checklist: Award,
  tutorial: BookOpen,
};

const TAB_ICON_COLOR_MAP: Record<UserPageTab, string> = {
  pagina: 'text-indigo-600 dark:text-indigo-400',
  contribuicoes: 'text-blue-600 dark:text-blue-400',
  karma: 'text-amber-500 dark:text-amber-400',
  userboxes: 'text-purple-600 dark:text-purple-400',
  discussao: 'text-emerald-600 dark:text-emerald-400',
  checklist: 'text-amber-600 dark:text-amber-400',
  tutorial: 'text-sky-600 dark:text-sky-400',
};

export const UserPageFileExplorer: React.FC<UserPageFileExplorerProps> = ({
  activeTab,
  onSelectTab,
  contributionsCount,
  karmaPoints,
  userboxesCount,
  talkPostsCount,
  checklistPoints,
}) => {
  const [currentPath, setCurrentPath] = useState<string>(SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH);
  const [historyStack, setHistoryStack] = useState<string[]>([SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [selectedTab, setSelectedTab] = useState<UserPageTab>(activeTab);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<SortField>('order');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  useEffect(() => {
    setSelectedTab(activeTab);
  }, [activeTab]);

  const navigateToFolder = (path: string) => {
    if (path === currentPath) return;
    const nextStack = historyStack.slice(0, historyIndex + 1);
    nextStack.push(path);
    setHistoryStack(nextStack);
    setHistoryIndex(nextStack.length - 1);
    setCurrentPath(path);
    setSearchQuery('');
  };

  const handleGoBack = () => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setCurrentPath(historyStack[nextIdx]);
  };

  const handleGoForward = () => {
    if (historyIndex >= historyStack.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setCurrentPath(historyStack[nextIdx]);
  };

  const handleGoUp = () => {
    if (currentPath === SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH) {
      navigateToFolder(SYSTEM_ADMIN_FOLDER_PATH);
    } else if (currentPath === SYSTEM_ADMIN_FOLDER_PATH) {
      navigateToFolder(SYSTEM_ROOT_FOLDER_PATH);
    } else if (currentPath === SYSTEM_ROOT_FOLDER_PATH) {
      navigateToFolder('');
    }
  };

  const handleSortHeaderClick = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const getMetricLabel = (tabId: UserPageTab): string => {
    switch (tabId) {
      case 'contribuicoes':
        return `${contributionsCount} edição(ões)`;
      case 'karma':
        return `${karmaPoints} pts`;
      case 'userboxes':
        return `${userboxesCount} item(ns)`;
      case 'discussao':
        return `${talkPostsCount} msg`;
      case 'checklist':
        return `${checklistPoints.toFixed(2)} pts`;
      case 'tutorial':
        return 'Guia interativo';
      case 'pagina':
      default:
        return 'Wikitext';
    }
  };

  const breadcrumbs = useMemo(
    () => getUserPageExplorerBreadcrumbs(currentPath),
    [currentPath]
  );

  const visibleItems = useMemo<UserPageExplorerItem[]>(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    let list = USER_PAGE_EXPLORER_ITEMS;

    if (trimmed) {
      list = list.filter(
        item =>
          item.name.toLowerCase().includes(trimmed) ||
          item.fileName.toLowerCase().includes(trimmed) ||
          item.classification.toLowerCase().includes(trimmed) ||
          item.extension.toLowerCase().includes(trimmed) ||
          item.description.toLowerCase().includes(trimmed) ||
          USER_PAGE_EXPLORER_CATEGORY_LABELS[item.categoryGroup].toLowerCase().includes(trimmed)
      );
    }

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === 'name') {
        return a.name.localeCompare(b.name, 'pt-BR') * dir;
      }
      if (sortField === 'classification') {
        return a.classification.localeCompare(b.classification, 'pt-BR') * dir;
      }
      if (sortField === 'category') {
        return (
          USER_PAGE_EXPLORER_CATEGORY_LABELS[a.categoryGroup].localeCompare(
            USER_PAGE_EXPLORER_CATEGORY_LABELS[b.categoryGroup],
            'pt-BR'
          ) * dir
        );
      }
      return (a.sortOrder - b.sortOrder) * dir;
    });
  }, [searchQuery, sortDirection, sortField]);

  const isViewingParentFolder =
    !searchQuery.trim() && currentPath !== SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH;

  const selectedItem =
    getUserPageExplorerItemByTab(selectedTab) || USER_PAGE_EXPLORER_ITEMS[0];
  const SelectedIcon = TAB_ICON_MAP[selectedItem.tabId] || FileText;

  const renderTreeFolderButton = (path: string, label: string, count?: number) => {
    const isActive = currentPath === path;
    const isAncestor = path !== '' && currentPath.startsWith(`${path}/`);
    return (
      <button
        key={path}
        type="button"
        onClick={() => navigateToFolder(path)}
        className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
          isActive
            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
        }`}
      >
        {isActive || isAncestor ? (
          <FolderOpen
            className={`w-3.5 h-3.5 shrink-0 ${
              isActive ? 'text-amber-300 dark:text-amber-600' : 'text-amber-500'
            }`}
          />
        ) : (
          <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500" />
        )}
        <span className="truncate flex-1">{label}</span>
        {typeof count === 'number' && (
          <span
            className={`text-[10px] font-mono tabular-nums shrink-0 ${
              isActive ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400'
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );
  };

  const parentFolderTarget =
    currentPath === ''
      ? {
          path: SYSTEM_ROOT_FOLDER_PATH,
          name: 'sistema',
          description: getUserPageExplorerFolderByPath(SYSTEM_ROOT_FOLDER_PATH)?.description || '',
        }
      : currentPath === SYSTEM_ROOT_FOLDER_PATH
      ? {
          path: SYSTEM_ADMIN_FOLDER_PATH,
          name: 'administração',
          description: getUserPageExplorerFolderByPath(SYSTEM_ADMIN_FOLDER_PATH)?.description || '',
        }
      : {
          path: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
          name: 'Página do Usuário',
          description:
            getUserPageExplorerFolderByPath(SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH)?.description || '',
        };

  return (
    <section
      data-testid="userpage-file-explorer"
      aria-label="Navegador de arquivos das abas da Página do Usuário"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* OS Toolbar */}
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

        {/* Address Bar / Breadcrumbs */}
        <nav
          aria-label="Caminho da Página do Usuário"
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
        <div className="relative min-w-[180px] sm:w-56">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar abas e arquivos..."
            aria-label="Filtrar abas da página do usuário"
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:focus:border-slate-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar filtro"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* View Toggle */}
        <div
          className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded shrink-0"
          role="group"
          aria-label="Modo de visualização"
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

      {/* 3-Pane Explorer Body */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_270px] min-h-[300px]">
        {/* Left Tree Sidebar */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1 overflow-y-auto max-h-[380px]">
          <div className="px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Estrutura no Sistema
          </div>
          {renderTreeFolderButton('', 'Meu Sistema (/)', USER_PAGE_EXPLORER_ITEMS.length)}
          <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
            {renderTreeFolderButton(
              SYSTEM_ROOT_FOLDER_PATH,
              'sistema',
              USER_PAGE_EXPLORER_ITEMS.length
            )}
            <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
              {renderTreeFolderButton(
                SYSTEM_ADMIN_FOLDER_PATH,
                'administração',
                USER_PAGE_EXPLORER_ITEMS.length
              )}
              <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
                {renderTreeFolderButton(
                  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
                  'Página do Usuário',
                  USER_PAGE_EXPLORER_ITEMS.length
                )}
              </div>
            </div>
          </div>

          <div className="pt-2.5 mt-2 border-t border-slate-200/80 dark:border-slate-800 px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Acesso Rápido (Abas)
          </div>
          <div className="space-y-0.5">
            {USER_PAGE_EXPLORER_ITEMS.map(item => {
              const Icon = TAB_ICON_MAP[item.tabId] || FileText;
              const isActive = activeTab === item.tabId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setCurrentPath(SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH);
                    setSelectedTab(item.tabId);
                    onSelectTab(item.tabId);
                  }}
                  className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className={`w-3 h-3 shrink-0 ${TAB_ICON_COLOR_MAP[item.tabId]}`} />
                  <span className="truncate">{item.name}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center Pane */}
        <div className="min-w-0 flex flex-col bg-white dark:bg-slate-900">
          {isViewingParentFolder ? (
            <div className="p-4 flex-1">
              <button
                type="button"
                onClick={() => navigateToFolder(parentFolderTarget.path)}
                onDoubleClick={() => navigateToFolder(parentFolderTarget.path)}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Folder className="w-6 h-6 text-amber-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {parentFolderTarget.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {parentFolderTarget.description}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {USER_PAGE_EXPLORER_ITEMS.length} aba(s)
                </span>
              </button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Folder className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <div className="font-medium text-slate-700 dark:text-slate-300">
                Nenhuma aba encontrada para &ldquo;{searchQuery}&rdquo;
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
            <div className="overflow-x-auto flex-1 max-h-[380px] overflow-y-auto">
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
                        onClick={() => handleSortHeaderClick('category')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Categoria{' '}
                        {sortField === 'category'
                          ? sortDirection === 'asc'
                            ? '↑'
                            : '↓'
                          : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Dados / Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleItems.map(item => {
                    const Icon = TAB_ICON_MAP[item.tabId] || FileText;
                    const isActive = activeTab === item.tabId;
                    const isSelected = selectedItem.tabId === item.tabId;
                    return (
                      <tr
                        key={item.id}
                        data-testid={`userpage-tab-${item.tabId}`}
                        onClick={() => {
                          setSelectedTab(item.tabId);
                          onSelectTab(item.tabId);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                            : isSelected
                            ? 'bg-slate-100/90 dark:bg-slate-800/70'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${TAB_ICON_COLOR_MAP[item.tabId]}`}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] font-mono text-slate-400 truncate">
                                {item.fileName}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                          {item.classification}
                        </td>
                        <td className="py-2 px-3 text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {USER_PAGE_EXPLORER_CATEGORY_LABELS[item.categoryGroup]}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <span
                            className={`text-[11px] font-mono tabular-nums ${
                              isActive
                                ? 'text-blue-700 dark:text-blue-300 font-semibold'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {isActive ? 'Aberta · ' : ''}
                            {getMetricLabel(item.tabId)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 overflow-y-auto max-h-[380px]">
              {visibleItems.map(item => {
                const Icon = TAB_ICON_MAP[item.tabId] || FileText;
                const isActive = activeTab === item.tabId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`userpage-tab-${item.tabId}`}
                    onClick={() => {
                      setSelectedTab(item.tabId);
                      onSelectTab(item.tabId);
                    }}
                    className={`p-3 rounded-lg border text-center flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                      isActive
                        ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className={`w-7 h-7 ${TAB_ICON_COLOR_MAP[item.tabId]}`} />
                    <div className="w-full min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {getMetricLabel(item.tabId)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector Pane */}
        <aside className="border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-start gap-2.5">
              <SelectedIcon
                className={`w-5 h-5 shrink-0 mt-0.5 ${TAB_ICON_COLOR_MAP[selectedItem.tabId]}`}
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {selectedItem.name}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedItem.classification}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedItem.description}
            </p>

            <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-[11px] border-t border-b border-slate-200/80 dark:border-slate-800">
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Caminho</dt>
                <dd
                  className="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[155px]"
                  title={selectedItem.path}
                >
                  /{selectedItem.path}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Extensão</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {selectedItem.extension}
                </dd>
              </div>
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Tipo MIME</dt>
                <dd
                  className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[155px]"
                  title={selectedItem.mimeType}
                >
                  {selectedItem.mimeType}
                </dd>
              </div>
              {selectedItem.sourceCollection && (
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Coleção</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">
                    /{selectedItem.sourceCollection}
                  </dd>
                </div>
              )}
              <div className="py-1.5 flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Resumo</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {getMetricLabel(selectedItem.tabId)}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => onSelectTab(selectedItem.tabId)}
              className="w-full py-2 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-opacity whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>
                {selectedItem.tabId === activeTab ? 'Aba Aberta Abaixo' : 'Abrir Aba'}
              </span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            Todas as configurações e conteúdos originais da Página do Usuário permanecem preservados abaixo — apenas o modo de exibição foi alterado.
          </div>
        </aside>
      </div>

      {/* Quiet Status Bar */}
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {visibleItems.length} aba(s) classificada(s) · Pasta: /{SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH}
        </div>
        <div>
          Aba ativa: {getUserPageExplorerItemByTab(activeTab)?.name || activeTab}
        </div>
      </div>
    </section>
  );
};

export default UserPageFileExplorer;

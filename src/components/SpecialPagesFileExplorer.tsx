import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Blocks,
  ChevronRight,
  Clock,
  CloudUpload,
  Database,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  FolderTree,
  HardDrive,
  Layers,
  LayoutGrid,
  Link2,
  List as ListIcon,
  Search,
  Shield,
  Shuffle,
  Star,
  Tag,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  SPECIAL_PAGE_EXPLORER_ITEMS,
  SPECIAL_PAGE_GROUP_LABELS,
  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
  SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
  SpecialPageExplorerGroup,
  SpecialPageExplorerItem,
  getSpecialPageExplorerItem,
  getSpecialPagesBreadcrumbs,
} from '../services/specialPagesExplorerCatalog';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from '../services/firestoreExplorerService';

export interface SpecialPagesFileExplorerProps {
  activePage: string;
  visiblePageIds: string[];
  onSelectPage: (item: SpecialPageExplorerItem) => void;
}

type SortField = 'order' | 'name' | 'classification' | 'group';
type SortDirection = 'asc' | 'desc';
type ViewMode = 'details' | 'grid';

const PAGE_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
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

function getGroupColor(group: SpecialPageExplorerGroup): string {
  switch (group) {
    case 'mudancas_registros':
      return 'text-blue-600 dark:text-blue-400';
    case 'paginas_conteudo':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'interoperabilidade':
    default:
      return 'text-purple-600 dark:text-purple-400';
  }
}

export const SpecialPagesFileExplorer: React.FC<SpecialPagesFileExplorerProps> = ({
  activePage,
  visiblePageIds,
  onSelectPage,
}) => {
  const [currentPath, setCurrentPath] = useState<string>(SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH);
  const [historyStack, setHistoryStack] = useState<string[]>([SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const [selectedPageId, setSelectedPageId] = useState<string>(activePage);
  const [groupFilter, setGroupFilter] = useState<SpecialPageExplorerGroup | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<SortField>('order');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  useEffect(() => {
    setSelectedPageId(activePage);
  }, [activePage]);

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
    if (currentPath === SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH) {
      navigateToFolder(SYSTEM_ADMIN_FOLDER_PATH);
    } else if (currentPath === SYSTEM_ADMIN_FOLDER_PATH) {
      navigateToFolder(SYSTEM_ROOT_FOLDER_PATH);
    } else if (currentPath === SYSTEM_ROOT_FOLDER_PATH) {
      navigateToFolder('');
    }
  };

  const allowedSet = useMemo(() => new Set(visiblePageIds), [visiblePageIds]);

  const availableItems = useMemo(
    () => SPECIAL_PAGE_EXPLORER_ITEMS.filter(item => allowedSet.has(item.pageId)),
    [allowedSet]
  );

  const visibleItems = useMemo(() => {
    const trimmed = searchQuery.trim().toLowerCase();
    let list = availableItems;
    if (groupFilter !== 'all') {
      list = list.filter(item => item.categoryGroup === groupFilter);
    }
    if (trimmed) {
      list = list.filter(
        item =>
          item.name.toLowerCase().includes(trimmed) ||
          item.fileName.toLowerCase().includes(trimmed) ||
          item.classification.toLowerCase().includes(trimmed) ||
          item.extension.toLowerCase().includes(trimmed) ||
          item.description.toLowerCase().includes(trimmed) ||
          SPECIAL_PAGE_GROUP_LABELS[item.categoryGroup].toLowerCase().includes(trimmed)
      );
    }

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === 'name') return a.name.localeCompare(b.name, 'pt-BR') * dir;
      if (sortField === 'classification') {
        return a.classification.localeCompare(b.classification, 'pt-BR') * dir;
      }
      if (sortField === 'group') {
        return (
          SPECIAL_PAGE_GROUP_LABELS[a.categoryGroup].localeCompare(
            SPECIAL_PAGE_GROUP_LABELS[b.categoryGroup],
            'pt-BR'
          ) * dir
        );
      }
      return (a.sortOrder - b.sortOrder) * dir;
    });
  }, [availableItems, groupFilter, searchQuery, sortDirection, sortField]);

  const breadcrumbs = useMemo(
    () => getSpecialPagesBreadcrumbs(currentPath),
    [currentPath]
  );

  const selectedItem =
    availableItems.find(item => item.pageId === selectedPageId) ||
    availableItems[0] ||
    SPECIAL_PAGE_EXPLORER_ITEMS[0];
  const SelectedIcon = PAGE_ICON_MAP[selectedItem.pageId] || FileText;

  const handleSortClick = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const isViewingParent =
    !searchQuery.trim() && currentPath !== SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH;

  return (
    <section
      data-testid="special-pages-file-explorer"
      aria-label="Navegador de arquivos OS das Páginas Especiais"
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

        {/* Clickable Address Bar */}
        <nav
          aria-label="Caminho no navegador de páginas especiais"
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

        {/* Search */}
        <div className="relative min-w-[180px] sm:w-56">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar páginas especiais..."
            aria-label="Filtrar páginas especiais"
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

      {/* 3-Pane Body */}
      <div className="grid grid-cols-1 lg:grid-cols-[245px_minmax(0,1fr)_275px] min-h-[340px]">
        {/* Left Tree Sidebar */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1 overflow-y-auto max-h-[420px]">
          <div className="px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Estrutura no Sistema
          </div>
          <div className="space-y-0.5 text-xs text-slate-500 dark:text-slate-400 px-2 py-0.5">
            <div className="flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">{SYSTEM_ROOT_FOLDER_PATH}</span>
            </div>
            <div className="flex items-center gap-1.5 pl-3">
              <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">administração</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCurrentPath(SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH);
              setGroupFilter('all');
            }}
            className={`w-full px-2 py-1.5 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
              groupFilter === 'all' && currentPath === SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate flex-1">Páginas Especiais</span>
            <span className="text-[10px] font-mono tabular-nums opacity-75 shrink-0">
              {availableItems.length}
            </span>
          </button>

          <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3 pt-0.5">
            {(['mudancas_registros', 'paginas_conteudo', 'interoperabilidade'] as SpecialPageExplorerGroup[]).map(
              groupKey => {
                const count = availableItems.filter(i => i.categoryGroup === groupKey).length;
                if (count === 0) return null;
                const isSelected = groupFilter === groupKey;
                return (
                  <button
                    key={groupKey}
                    type="button"
                    onClick={() => {
                      setCurrentPath(SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH);
                      setGroupFilter(groupKey);
                    }}
                    className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="truncate flex-1">{SPECIAL_PAGE_GROUP_LABELS[groupKey]}</span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                      {count}
                    </span>
                  </button>
                );
              }
            )}
          </div>

          {allowedSet.has('RecentChanges') && (
            <div className="pt-2.5 mt-2 border-t border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const rc = getSpecialPageExplorerItem('RecentChanges');
                  if (rc) onSelectPage(rc);
                }}
                className="w-full px-2 py-1.5 rounded text-left text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="truncate flex-1">Mudanças Recentes</span>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">Por mês</span>
              </button>
            </div>
          )}
        </aside>

        {/* Center Pane */}
        <div className="min-w-0 flex flex-col bg-white dark:bg-slate-900">
          {isViewingParent ? (
            <div className="p-4 flex-1">
              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH)}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Folder className="w-6 h-6 text-amber-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Páginas Especiais
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      /{SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                  {availableItems.length} item(ns)
                </span>
              </button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Folder className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <div className="font-medium text-slate-700 dark:text-slate-300">
                Nenhuma página especial encontrada para &ldquo;{searchQuery}&rdquo;
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setGroupFilter('all');
                }}
                className="mt-1 px-3 py-1.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Limpar filtros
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
                        onClick={() => handleSortClick('name')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Nome {sortField === 'name' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => handleSortClick('classification')}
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
                        onClick={() => handleSortClick('group')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Grupo{' '}
                        {sortField === 'group' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleItems.map(item => {
                    const Icon = PAGE_ICON_MAP[item.pageId] || FileText;
                    const isActive = activePage === item.pageId;
                    const isSelected = selectedItem.pageId === item.pageId;
                    return (
                      <tr
                        key={item.id}
                        data-testid={`special-explorer-row-${item.pageId}`}
                        onClick={() => {
                          setSelectedPageId(item.pageId);
                          onSelectPage(item);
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
                            <Icon className={`w-4 h-4 shrink-0 ${getGroupColor(item.categoryGroup)}`} />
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
                          {SPECIAL_PAGE_GROUP_LABELS[item.categoryGroup]}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap text-[11px] font-medium">
                          {isActive ? (
                            <span className="text-blue-700 dark:text-blue-300">Aberta</span>
                          ) : item.monthlyPartitioned ? (
                            <span className="text-emerald-700 dark:text-emerald-400">Por mês</span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">{item.badge}</span>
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
              {visibleItems.map(item => {
                const Icon = PAGE_ICON_MAP[item.pageId] || FileText;
                const isActive = activePage === item.pageId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`special-explorer-row-${item.pageId}`}
                    onClick={() => {
                      setSelectedPageId(item.pageId);
                      onSelectPage(item);
                    }}
                    className={`p-3 rounded-lg border text-center flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                      isActive
                        ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className={`w-7 h-7 ${getGroupColor(item.categoryGroup)}`} />
                    <div className="w-full min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.classification}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Inspector */}
        <aside className="border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div className="flex items-start gap-2.5">
              <SelectedIcon
                className={`w-5 h-5 shrink-0 mt-0.5 ${getGroupColor(selectedItem.categoryGroup)}`}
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
              {selectedItem.monthlyPartitioned && (
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Partição</dt>
                  <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                    Limitado por mês
                  </dd>
                </div>
              )}
            </dl>

            <button
              type="button"
              onClick={() => onSelectPage(selectedItem)}
              className="w-full py-2 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-opacity whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>
                {selectedItem.pageId === activePage
                  ? 'Página Aberta Abaixo'
                  : 'Abrir Página Especial'}
              </span>
            </button>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            Todas as configurações normais permanecem preservadas abaixo — apenas a exibição foi organizada em pastas.
          </div>
        </aside>
      </div>

      {/* Status Bar */}
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {visibleItems.length} página(s) especial(is) · Pasta: /{SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH}
        </div>
        <div>
          Ativa: {availableItems.find(item => item.pageId === activePage)?.name || activePage}
        </div>
      </div>

      {/* Hidden quick link hint */}
      <span className="sr-only">{SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}</span>
    </section>
  );
};

export default SpecialPagesFileExplorer;

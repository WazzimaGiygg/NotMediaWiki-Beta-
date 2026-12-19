import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Calendar,
  ChevronRight,
  Clock,
  ExternalLink,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  History,
  LayoutGrid,
  List as ListIcon,
  Search,
  User,
  X,
} from 'lucide-react';
import type { WikiEvent } from '../types';
import {
  MonthlyEventBucket,
  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
  formatMonthLabelPtBr,
  getSpecialPagesBreadcrumbs,
} from '../services/specialPagesExplorerCatalog';
import {
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from '../services/firestoreExplorerService';
import { buildArticleDiffHash } from '../utils/diffLinks';

export interface RecentChangesFileExplorerProps {
  months: MonthlyEventBucket[];
  activeMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
  eventsInMonth: WikiEvent[];
  totalEventsCount: number;
  hiddenEventsCount: number;
  onNavigateArticle: (slug: string) => void;
  onOpenHistory: (slug: string) => void;
  onOpenDiff?: (slug: string, revId?: string, oldRevId?: string) => void;
  onOpenUser?: (username: string) => void;
}

type ViewMode = 'details' | 'grid';
type SortField = 'time' | 'title' | 'author' | 'size';
type SortDirection = 'asc' | 'desc';

function formatTitle(slug: string): string {
  try {
    return decodeURIComponent(slug).replace(/_/g, ' ');
  } catch {
    return slug.replace(/_/g, ' ');
  }
}

function isBotAuthor(userText: string): boolean {
  const lower = (userText || '').toLowerCase();
  return lower.includes('bot') || lower.includes('robô') || lower.includes('robo');
}

function classifyEvent(evt: WikiEvent): {
  classification: string;
  extension: string;
  mimeType: string;
} {
  if (evt.type === 'new') {
    return {
      classification: 'Página nova',
      extension: '.rc.new.log',
      mimeType: 'application/x-wiki-rc-new+json',
    };
  }
  if (isBotAuthor(evt.user_text)) {
    return {
      classification: 'Edição por robô',
      extension: '.rc.bot.log',
      mimeType: 'application/x-wiki-rc-bot+json',
    };
  }
  if (evt.rev_minor_edit) {
    return {
      classification: 'Edição menor',
      extension: '.rc.minor.log',
      mimeType: 'application/x-wiki-rc-minor+json',
    };
  }
  return {
    classification: 'Revisão',
    extension: '.rc.edit.log',
    mimeType: 'application/x-wiki-rc-edit+json',
  };
}

export const RecentChangesFileExplorer: React.FC<RecentChangesFileExplorerProps> = ({
  months,
  activeMonthKey,
  onSelectMonth,
  eventsInMonth,
  totalEventsCount,
  hiddenEventsCount,
  onNavigateArticle,
  onOpenHistory,
  onOpenDiff,
  onOpenUser,
}) => {
  const [browsingRoot, setBrowsingRoot] = useState<boolean>(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [localSearch, setLocalSearch] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<SortField>('time');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const currentFolderPath = browsingRoot
    ? SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH
    : `${SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}/${activeMonthKey}`;

  const breadcrumbs = useMemo(
    () => getSpecialPagesBreadcrumbs(currentFolderPath),
    [currentFolderPath]
  );

  const activeMonthIndex = months.findIndex(m => m.monthKey === activeMonthKey);
  const canGoNewerMonth = activeMonthIndex > 0;
  const canGoOlderMonth = activeMonthIndex >= 0 && activeMonthIndex < months.length - 1;

  const visibleEvents = useMemo(() => {
    const trimmed = localSearch.trim().toLowerCase();
    let list = eventsInMonth;
    if (trimmed) {
      list = list.filter(evt => {
        const title = formatTitle(evt.page_title || '').toLowerCase();
        const author = (evt.user_text || '').toLowerCase();
        const comment = (evt.comment || '').toLowerCase();
        return (
          title.includes(trimmed) ||
          author.includes(trimmed) ||
          comment.includes(trimmed)
        );
      });
    }

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === 'title') {
        return formatTitle(a.page_title).localeCompare(formatTitle(b.page_title), 'pt-BR') * dir;
      }
      if (sortField === 'author') {
        return (a.user_text || '').localeCompare(b.user_text || '', 'pt-BR') * dir;
      }
      if (sortField === 'size') {
        return ((a.rev_len || 0) - (b.rev_len || 0)) * dir;
      }
      return (
        (new Date(a.rev_timestamp).getTime() - new Date(b.rev_timestamp).getTime()) * dir
      );
    });
  }, [eventsInMonth, localSearch, sortDirection, sortField]);

  const selectedEvent = useMemo(() => {
    if (browsingRoot) return null;
    if (selectedEventId) {
      const found = visibleEvents.find(e => e.id === selectedEventId);
      if (found) return found;
    }
    return visibleEvents[0] || null;
  }, [browsingRoot, selectedEventId, visibleEvents]);

  const activeBucket = months.find(m => m.monthKey === activeMonthKey) || null;

  const handleSortClick = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'time' ? 'desc' : 'asc');
    }
  };

  const renderEventIcon = (evt: WikiEvent, className = 'w-4 h-4 shrink-0') => {
    if (evt.type === 'new') {
      return <FilePlus2 className={`${className} text-emerald-600 dark:text-emerald-400`} />;
    }
    if (isBotAuthor(evt.user_text)) {
      return <Bot className={`${className} text-amber-600 dark:text-amber-400`} />;
    }
    return <FileText className={`${className} text-blue-600 dark:text-blue-400`} />;
  };

  return (
    <section
      data-testid="recent-changes-file-explorer"
      aria-label="Navegador de arquivos OS de Mudanças Recentes por mês"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden"
    >
      {/* OS Toolbar */}
      <div className="px-3 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (canGoOlderMonth) {
                setBrowsingRoot(false);
                onSelectMonth(months[activeMonthIndex + 1].monthKey);
              }
            }}
            disabled={!canGoOlderMonth}
            title="Mês anterior"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (canGoNewerMonth) {
                setBrowsingRoot(false);
                onSelectMonth(months[activeMonthIndex - 1].monthKey);
              }
            }}
            disabled={!canGoNewerMonth}
            title="Próximo mês"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setBrowsingRoot(true)}
            disabled={browsingRoot}
            title="Listar pastas mensais"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Clickable Address Bar / Breadcrumbs */}
        <nav
          aria-label="Caminho no navegador de mudanças recentes"
          className="flex-1 min-w-[200px] px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded flex items-center gap-1 overflow-x-auto text-xs"
        >
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap shrink-0">
            <HardDrive className="w-3.5 h-3.5" />
            <span>Meu Sistema (/)</span>
          </span>
          {breadcrumbs.map(crumb => {
            const isRcRoot = crumb.path === SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH;
            const isCurrent = crumb.path === currentFolderPath;
            return (
              <React.Fragment key={crumb.path}>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {isRcRoot ? (
                  <button
                    type="button"
                    onClick={() => setBrowsingRoot(true)}
                    className={`whitespace-nowrap shrink-0 cursor-pointer hover:underline ${
                      isCurrent
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {crumb.label}
                  </button>
                ) : (
                  <span
                    className={`whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Search inside current month */}
        <div className="relative min-w-[175px] sm:w-52">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={e => setLocalSearch(e.target.value)}
            placeholder="Filtrar neste mês..."
            aria-label="Filtrar alterações do mês exibido"
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:focus:border-slate-500"
          />
          {localSearch && (
            <button
              type="button"
              onClick={() => setLocalSearch('')}
              aria-label="Limpar filtro do mês"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* View toggle */}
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
      <div className="grid grid-cols-1 lg:grid-cols-[245px_minmax(0,1fr)_280px] min-h-[340px]">
        {/* Left Tree Sidebar: Monthly Folders */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1 overflow-y-auto max-h-[420px]">
          <div className="px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1">
            <span>Pastas por Mês</span>
            <span className="font-mono tabular-nums text-[10px]">{months.length}</span>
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
            onClick={() => setBrowsingRoot(true)}
            className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
              browsingRoot
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
            }`}
          >
            <FolderOpen
              className={`w-3.5 h-3.5 shrink-0 ${
                browsingRoot ? 'text-amber-300 dark:text-amber-600' : 'text-amber-500'
              }`}
            />
            <span className="truncate flex-1">Mudanças Recentes</span>
            <span className="text-[10px] font-mono tabular-nums opacity-75 shrink-0">
              {totalEventsCount}
            </span>
          </button>

          <div className="pl-2 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3 pt-0.5">
            {months.length === 0 ? (
              <div className="px-2 py-1 text-[11px] text-slate-400">
                Nenhum mês disponível
              </div>
            ) : (
              months.map(bucket => {
                const isSelected = !browsingRoot && bucket.monthKey === activeMonthKey;
                return (
                  <button
                    key={bucket.monthKey}
                    type="button"
                    data-testid={`rc-month-folder-${bucket.monthKey}`}
                    onClick={() => {
                      setBrowsingRoot(false);
                      onSelectMonth(bucket.monthKey);
                    }}
                    className={`w-full px-2 py-1.5 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-600 text-white font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <Calendar
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-blue-100' : 'text-blue-500 dark:text-blue-400'
                      }`}
                    />
                    <span className="truncate flex-1">{bucket.label}</span>
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        isSelected ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {bucket.items.length}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Pane: Monthly Folders OR Events of Active Month */}
        <div className="min-w-0 flex flex-col bg-white dark:bg-slate-900">
          {browsingRoot ? (
            <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 overflow-y-auto max-h-[420px]">
              {months.map(bucket => (
                <button
                  key={bucket.monthKey}
                  type="button"
                  onClick={() => {
                    setBrowsingRoot(false);
                    onSelectMonth(bucket.monthKey);
                  }}
                  className={`p-3 rounded-lg border text-left flex items-start gap-2.5 cursor-pointer transition-colors ${
                    bucket.monthKey === activeMonthKey
                      ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Folder className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {bucket.label}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      {bucket.items.length} edição(ões) · {bucket.newPagesCount} nova(s)
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : visibleEvents.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Clock className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <div className="font-medium text-slate-700 dark:text-slate-300">
                Nenhuma alteração encontrada em {formatMonthLabelPtBr(activeMonthKey)}
              </div>
              {localSearch && (
                <button
                  type="button"
                  onClick={() => setLocalSearch('')}
                  className="mt-1 px-3 py-1.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Limpar filtro
                </button>
              )}
            </div>
          ) : viewMode === 'details' ? (
            <div className="overflow-x-auto flex-1 max-h-[420px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 z-10">
                  <tr>
                    <th className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => handleSortClick('title')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Página / Arquivo{' '}
                        {sortField === 'title' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 hidden sm:table-cell">Tipo</th>
                    <th className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => handleSortClick('author')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Editor{' '}
                        {sortField === 'author' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right hidden md:table-cell">
                      <button
                        type="button"
                        onClick={() => handleSortClick('size')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Bytes{' '}
                        {sortField === 'size' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortClick('time')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Data / Hora{' '}
                        {sortField === 'time' ? (sortDirection === 'asc' ? '↑' : '↓') : ''}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleEvents.map(evt => {
                    const cls = classifyEvent(evt);
                    const isSelected = selectedEvent?.id === evt.id;
                    const displayTitle = formatTitle(evt.page_title || '');
                    const evtDate = new Date(evt.rev_timestamp);
                    const dateLabel = Number.isNaN(evtDate.getTime())
                      ? '--/-- --:--'
                      : evtDate.toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        });

                    return (
                      <tr
                        key={evt.id}
                        onClick={() => setSelectedEventId(evt.id)}
                        onDoubleClick={() => onNavigateArticle(evt.page_title)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {renderEventIcon(evt)}
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {displayTitle}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {evt.rev_id || evt.id}
                                {cls.extension}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300 hidden sm:table-cell whitespace-nowrap">
                          {cls.classification}
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300 truncate max-w-[140px]">
                          {evt.user_text}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 hidden md:table-cell">
                          {(evt.rev_len || 0).toLocaleString('pt-BR')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {dateLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 overflow-y-auto max-h-[420px]">
              {visibleEvents.map(evt => {
                const cls = classifyEvent(evt);
                const isSelected = selectedEvent?.id === evt.id;
                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => setSelectedEventId(evt.id)}
                    onDoubleClick={() => onNavigateArticle(evt.page_title)}
                    className={`p-3 rounded-lg border text-center flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-blue-400 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-700'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {renderEventIcon(evt, 'w-7 h-7')}
                    <div className="w-full min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {formatTitle(evt.page_title)}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {cls.classification} · {evt.user_text}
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
          {browsingRoot && activeBucket ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <FolderOpen className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Mudanças Recentes
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Particionado por mês (AAAA-MM)
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Cada pasta representa um mês de atividade. Apenas o mês selecionado é exibido para não sobrecarregar a página.
              </p>
              <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-[11px] border-t border-b border-slate-200/80 dark:border-slate-800">
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Meses disponíveis</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {months.length}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Mês ativo</dt>
                  <dd className="text-slate-800 dark:text-slate-200">{activeBucket.label}</dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => setBrowsingRoot(false)}
                className="w-full py-2 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer hover:opacity-90"
              >
                Abrir {activeBucket.label}
              </button>
            </div>
          ) : selectedEvent ? (
            <div className="space-y-3.5">
              <div className="flex items-start gap-2.5">
                {renderEventIcon(selectedEvent, 'w-5 h-5 shrink-0 mt-0.5')}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                    {formatTitle(selectedEvent.page_title)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {classifyEvent(selectedEvent).classification}
                  </div>
                </div>
              </div>

              {selectedEvent.comment && (
                <p className="text-xs text-slate-600 dark:text-slate-300 italic leading-relaxed">
                  &ldquo;{selectedEvent.comment}&rdquo;
                </p>
              )}

              <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-[11px] border-t border-b border-slate-200/80 dark:border-slate-800">
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Pasta mensal</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">
                    {activeMonthKey}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Extensão</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">
                    {classifyEvent(selectedEvent).extension}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Editor</dt>
                  <dd className="text-slate-800 dark:text-slate-200 truncate max-w-[155px]">
                    {onOpenUser ? (
                      <button
                        type="button"
                        onClick={() => onOpenUser(selectedEvent.user_text)}
                        className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <User className="w-3 h-3" />
                        <span>{selectedEvent.user_text}</span>
                      </button>
                    ) : (
                      selectedEvent.user_text
                    )}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Tamanho</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {(selectedEvent.rev_len || 0).toLocaleString('pt-BR')} bytes
                  </dd>
                </div>
              </dl>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => onNavigateArticle(selectedEvent.page_title)}
                  className="w-full py-2 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir Artigo</span>
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenHistory(selectedEvent.page_title)}
                    className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <History className="w-3 h-3" />
                    <span>Histórico</span>
                  </button>
                  {selectedEvent.type !== 'new' && selectedEvent.rev_id ? (
                    <a
                      href={buildArticleDiffHash(selectedEvent.page_title, selectedEvent.rev_id)}
                      onClick={e => {
                        if (onOpenDiff) {
                          e.preventDefault();
                          onOpenDiff(selectedEvent.page_title, selectedEvent.rev_id);
                        }
                      }}
                      className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <span>Ver Dif</span>
                    </a>
                  ) : (
                    <span className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/40 text-slate-400 text-[11px] text-center">
                      Página nova
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Selecione uma pasta mensal ou uma alteração para ver suas propriedades e ações rápidas.
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            Exibição limitada ao mês selecionado para evitar sobrecarga da página.
          </div>
        </aside>
      </div>

      {/* Status Bar */}
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          Mês ativo: {formatMonthLabelPtBr(activeMonthKey)} · {visibleEvents.length} exibição(ões)
          {hiddenEventsCount > 0 ? ` · ${hiddenEventsCount} em outros meses` : ''}
        </div>
        <div>/{currentFolderPath}</div>
      </div>
    </section>
  );
};

export default RecentChangesFileExplorer;

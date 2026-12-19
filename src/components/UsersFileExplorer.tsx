import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bot,
  Calendar,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderOpen,
  HardDrive,
  History,
  LayoutGrid,
  List as ListIcon,
  MessageSquare,
  Search,
  Shield,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import type { UserSession } from '../types';
import {
  SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
  SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
  UserExplorerScope,
  UserMonthlyBucket,
  classifyUserDocument,
  getUserDirectoryBreadcrumbs,
} from '../services/directoryExplorerCatalog';
import { SYSTEM_ROOT_FOLDER_PATH } from '../services/firestoreExplorerService';
import { formatMonthLabelPtBr } from '../services/specialPagesExplorerCatalog';

export interface UsersFileExplorerProps {
  scope: UserExplorerScope;
  months: UserMonthlyBucket[];
  activeMonthKey: string;
  onSelectMonth: (monthKey: string) => void;
  usersInMonth: UserSession[];
  totalUsersCount: number;
  hiddenUsersCount: number;
  currentUserId?: string;
  onOpenUserPage?: (user: UserSession) => void;
  onOpenUserContributions?: (user: UserSession) => void;
  onStartChatWithUser?: (user: UserSession) => void;
}

type ViewMode = 'details' | 'grid';
type SortField = 'name' | 'role' | 'edits' | 'karma';
type SortDirection = 'asc' | 'desc';

export const UsersFileExplorer: React.FC<UsersFileExplorerProps> = ({
  scope,
  months,
  activeMonthKey,
  onSelectMonth,
  usersInMonth,
  totalUsersCount,
  hiddenUsersCount,
  currentUserId,
  onOpenUserPage,
  onOpenUserContributions,
  onStartChatWithUser,
}) => {
  const [browsingRoot, setBrowsingRoot] = useState<boolean>(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [localSearch, setLocalSearch] = useState<string>('');
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<SortField>('edits');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const isBureaucrats = scope === 'bureaucrats';
  const rootFolderPath = isBureaucrats
    ? SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH
    : SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH;
  const scopeLabel = isBureaucrats ? 'Burocratas' : 'Todos os Usuários';
  const testIdPrefix = isBureaucrats ? 'bureaucrats' : 'users';

  const currentFolderPath = browsingRoot
    ? rootFolderPath
    : `${rootFolderPath}/${activeMonthKey}`;

  const breadcrumbs = useMemo(
    () => getUserDirectoryBreadcrumbs(currentFolderPath, scope),
    [currentFolderPath, scope]
  );

  const activeMonthIndex = months.findIndex(m => m.monthKey === activeMonthKey);
  const canGoNewerMonth = activeMonthIndex > 0;
  const canGoOlderMonth =
    activeMonthIndex >= 0 && activeMonthIndex < months.length - 1;

  const visibleUsers = useMemo(() => {
    const trimmed = localSearch.trim().toLowerCase();
    let list = usersInMonth;
    if (trimmed) {
      list = list.filter(u => {
        const cls = classifyUserDocument(u, scope);
        return (
          u.username.toLowerCase().includes(trimmed) ||
          (u.userTag || '').toLowerCase().includes(trimmed) ||
          (u.email || '').toLowerCase().includes(trimmed) ||
          (u.bio || '').toLowerCase().includes(trimmed) ||
          cls.fileName.toLowerCase().includes(trimmed) ||
          cls.classification.toLowerCase().includes(trimmed)
        );
      });
    }

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === 'name') {
        return a.username.localeCompare(b.username, 'pt-BR') * dir;
      }
      if (sortField === 'role') {
        return (
          classifyUserDocument(a, scope).classification.localeCompare(
            classifyUserDocument(b, scope).classification,
            'pt-BR'
          ) * dir
        );
      }
      if (sortField === 'karma') {
        return ((a.karma ?? 0) - (b.karma ?? 0)) * dir;
      }
      return ((a.editCount || 0) - (b.editCount || 0)) * dir;
    });
  }, [localSearch, scope, sortDirection, sortField, usersInMonth]);

  const selectedUser = useMemo(() => {
    if (browsingRoot) return null;
    if (selectedUserId) {
      const found = visibleUsers.find(u => u.id === selectedUserId);
      if (found) return found;
    }
    return visibleUsers[0] || null;
  }, [browsingRoot, selectedUserId, visibleUsers]);

  const activeBucket = months.find(m => m.monthKey === activeMonthKey) || null;

  const handleSortClick = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' || field === 'role' ? 'asc' : 'desc');
    }
  };

  const renderUserIcon = (user: UserSession, className = 'w-4 h-4 shrink-0') => {
    if (user.role === 'bureaucrat') {
      return (
        <ShieldCheck
          className={`${className} text-purple-600 dark:text-purple-400`}
        />
      );
    }
    if (user.role === 'sysop') {
      return (
        <Shield className={`${className} text-blue-600 dark:text-blue-400`} />
      );
    }
    if (user.role === 'bot') {
      return <Bot className={`${className} text-amber-600 dark:text-amber-400`} />;
    }
    if (user.role === 'moderator') {
      return (
        <Users className={`${className} text-emerald-600 dark:text-emerald-400`} />
      );
    }
    return <User className={`${className} text-indigo-600 dark:text-indigo-400`} />;
  };

  const accentBg = isBureaucrats ? 'bg-purple-600 text-white' : 'bg-indigo-600 text-white';
  const accentText = isBureaucrats
    ? 'text-purple-100'
    : 'text-indigo-100';
  const accentIcon = isBureaucrats
    ? 'text-purple-600 dark:text-purple-400'
    : 'text-indigo-600 dark:text-indigo-400';
  const selectedRowBg = isBureaucrats
    ? 'bg-purple-50/80 dark:bg-purple-950/40'
    : 'bg-indigo-50/80 dark:bg-indigo-950/40';
  const selectedCardBorder = isBureaucrats
    ? 'border-purple-400 bg-purple-50/70 dark:bg-purple-950/40 dark:border-purple-700'
    : 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40 dark:border-indigo-700';

  return (
    <section
      data-testid={`${testIdPrefix}-file-explorer`}
      aria-label={`Navegador de arquivos OS de ${scopeLabel} por mês`}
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

        {/* Clickable Breadcrumbs */}
        <nav
          aria-label={`Caminho no navegador de ${scopeLabel}`}
          className="flex-1 min-w-[200px] px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded flex items-center gap-1 overflow-x-auto text-xs"
        >
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap shrink-0">
            <HardDrive className="w-3.5 h-3.5" />
            <span>Meu Sistema (/)</span>
          </span>
          {breadcrumbs.map(crumb => {
            const isScopeRoot = crumb.path === rootFolderPath;
            const isCurrent = crumb.path === currentFolderPath;
            return (
              <React.Fragment key={crumb.path}>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {isScopeRoot ? (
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

        {/* Search inside active month */}
        <div className="relative min-w-[175px] sm:w-52">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={e => setLocalSearch(e.target.value)}
            placeholder="Filtrar neste mês..."
            aria-label={`Filtrar ${scopeLabel} do mês exibido`}
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-slate-400 dark:focus:border-slate-500"
          />
          {localSearch && (
            <button
              type="button"
              onClick={() => setLocalSearch('')}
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
      <div className="grid grid-cols-1 lg:grid-cols-[245px_minmax(0,1fr)_280px] min-h-[340px]">
        {/* Left Tree Sidebar: Monthly Folders */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1 overflow-y-auto max-h-[420px]">
          <div className="px-2 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1">
            <span>Pastas por Mês</span>
            <span className="font-mono tabular-nums text-[10px]">
              {months.length}
            </span>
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
            <span className="truncate flex-1">{scopeLabel}</span>
            <span className="text-[10px] font-mono tabular-nums opacity-75 shrink-0">
              {totalUsersCount}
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
                    data-testid={`${testIdPrefix}-month-folder-${bucket.monthKey}`}
                    onClick={() => {
                      setBrowsingRoot(false);
                      onSelectMonth(bucket.monthKey);
                    }}
                    className={`w-full px-2 py-1.5 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isSelected
                        ? `${accentBg} font-semibold`
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <Calendar
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? accentText : accentIcon
                      }`}
                    />
                    <span className="truncate flex-1">{bucket.label}</span>
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        isSelected ? accentText : 'text-slate-400'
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

        {/* Center Pane */}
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
                      ? selectedCardBorder
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Folder className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {bucket.label}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                      {bucket.items.length} conta(s) · {bucket.totalEdits.toLocaleString('pt-BR')} edições
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : visibleUsers.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Users className="w-8 h-8 text-slate-300 dark:text-slate-600" />
              <div className="font-medium text-slate-700 dark:text-slate-300">
                Nenhum registro encontrado em {formatMonthLabelPtBr(activeMonthKey)}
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
                        onClick={() => handleSortClick('name')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Usuário / Arquivo{' '}
                        {sortField === 'name'
                          ? sortDirection === 'asc'
                            ? '↑'
                            : '↓'
                          : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 hidden sm:table-cell">
                      <button
                        type="button"
                        onClick={() => handleSortClick('role')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Papel / Tipo{' '}
                        {sortField === 'role'
                          ? sortDirection === 'asc'
                            ? '↑'
                            : '↓'
                          : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right hidden md:table-cell">
                      <button
                        type="button"
                        onClick={() => handleSortClick('karma')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Karma{' '}
                        {sortField === 'karma'
                          ? sortDirection === 'asc'
                            ? '↑'
                            : '↓'
                          : ''}
                      </button>
                    </th>
                    <th className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSortClick('edits')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        Edições{' '}
                        {sortField === 'edits'
                          ? sortDirection === 'asc'
                            ? '↑'
                            : '↓'
                          : ''}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {visibleUsers.map(user => {
                    const cls = classifyUserDocument(user, scope);
                    const isSelected = selectedUser?.id === user.id;

                    return (
                      <tr
                        key={user.id}
                        onClick={() => setSelectedUserId(user.id)}
                        onDoubleClick={() => onOpenUserPage?.(user)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? selectedRowBg
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {renderUserIcon(user)}
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {user.username}
                                {user.userTag ? (
                                  <span className="ml-1 font-mono text-[11px] font-normal text-slate-400">
                                    {user.userTag}
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {cls.fileName}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300 hidden sm:table-cell whitespace-nowrap">
                          {cls.classification}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 hidden md:table-cell">
                          {(user.karma ?? 10).toLocaleString('pt-BR')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {(user.editCount || 0).toLocaleString('pt-BR')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 overflow-y-auto max-h-[420px]">
              {visibleUsers.map(user => {
                const cls = classifyUserDocument(user, scope);
                const isSelected = selectedUser?.id === user.id;
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => setSelectedUserId(user.id)}
                    onDoubleClick={() => onOpenUserPage?.(user)}
                    className={`p-3 rounded-lg border text-center flex flex-col items-center gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? selectedCardBorder
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {renderUserIcon(user, 'w-7 h-7')}
                    <div className="w-full min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {user.username}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {cls.roleLabel} · {(user.editCount || 0).toLocaleString('pt-BR')} ed.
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
          {browsingRoot && activeBucket ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <FolderOpen className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {scopeLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Particionado por mês (AAAA-MM)
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Os registros são organizados em pastas mensais. Apenas um mês é exibido por vez para manter a página leve.
              </p>
              <dl className="divide-y divide-slate-200/80 dark:divide-slate-800 text-[11px] border-t border-b border-slate-200/80 dark:border-slate-800">
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">
                    Meses disponíveis
                  </dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {months.length}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Mês ativo</dt>
                  <dd className="text-slate-800 dark:text-slate-200">
                    {activeBucket.label}
                  </dd>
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
          ) : selectedUser ? (
            <div className="space-y-3.5">
              <div className="flex items-start gap-2.5">
                {renderUserIcon(selectedUser, 'w-5 h-5 shrink-0 mt-0.5')}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                    {selectedUser.username}
                    {selectedUser.userTag ? (
                      <span className="ml-1 font-mono text-xs font-normal text-slate-400">
                        {selectedUser.userTag}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {classifyUserDocument(selectedUser, scope).classification}
                  </div>
                </div>
              </div>

              {selectedUser.bio && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                  {selectedUser.bio}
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
                  <dd className="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[165px]">
                    {classifyUserDocument(selectedUser, scope).extension}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Edições</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {(selectedUser.editCount || 0).toLocaleString('pt-BR')}
                  </dd>
                </div>
                <div className="py-1.5 flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Karma</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {(selectedUser.karma ?? 10).toLocaleString('pt-BR')}
                  </dd>
                </div>
              </dl>

              <div className="space-y-1.5">
                {onOpenUserPage && (
                  <button
                    type="button"
                    onClick={() => onOpenUserPage(selectedUser)}
                    className="w-full py-2 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Página Pessoal</span>
                  </button>
                )}
                {(onOpenUserContributions ||
                  (onStartChatWithUser && currentUserId !== selectedUser.id)) && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {onOpenUserContributions && (
                      <button
                        type="button"
                        onClick={() => onOpenUserContributions(selectedUser)}
                        className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        <span>Contribuições</span>
                      </button>
                    )}
                    {onStartChatWithUser && currentUserId !== selectedUser.id && (
                      <button
                        type="button"
                        onClick={() => onStartChatWithUser(selectedUser)}
                        className="py-1.5 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>Chat</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Selecione uma pasta mensal ou uma conta para ver suas propriedades e ações rápidas.
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
            Exibição limitada ao mês selecionado para evitar sobrecarga da página.
          </div>
        </aside>
      </div>

      {/* Quiet Status Bar */}
      <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          Mês ativo: {formatMonthLabelPtBr(activeMonthKey)} · {visibleUsers.length}{' '}
          conta(s)
          {hiddenUsersCount > 0 ? ` · ${hiddenUsersCount} em outros meses` : ''}
        </div>
        <div>/{currentFolderPath}</div>
      </div>
    </section>
  );
};

export default UsersFileExplorer;

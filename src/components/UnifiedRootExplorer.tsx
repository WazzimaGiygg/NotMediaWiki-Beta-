import React, { useEffect, useState } from 'react';
import { HardDrive, ArrowLeft } from 'lucide-react';
import type { Article, UserSession } from '../types';
import type { UserPageTab } from './UserPageView';
import { AdminConsoleFileExplorer } from './admin/AdminConsoleFileExplorer';
import { api } from '../api';
import { auth, fetchUsersFromFirestore, hasBureaucratPrivileges } from '../firebase';
import type { UnifiedRootNavId } from '../services/unifiedRootExplorerCatalog';

export interface UnifiedRootExplorerProps {
  currentUser: UserSession | null;
  onNavigateView: (viewId: UnifiedRootNavId) => void;
  onOpenAdminTab: (tabId: string) => void;
  onOpenUserPageTab: (tab: UserPageTab) => void;
  onOpenSpecialPage: (pageId: string) => void;
  onOpenRecentChanges: () => void;
  onOpenUserDirectory: () => void;
  onOpenRecentArticles: () => void;
  onOpenBureaucratsDirectory: () => void;
  onBackToHome: () => void;
}

export const UnifiedRootExplorer: React.FC<UnifiedRootExplorerProps> = ({
  currentUser,
  onNavigateView,
  onOpenAdminTab,
  onOpenUserPageTab,
  onOpenSpecialPage,
  onOpenRecentChanges,
  onOpenUserDirectory,
  onOpenRecentArticles,
  onOpenBureaucratsDirectory,
  onBackToHome,
}) => {
  const [allArticles, setAllArticles] = useState<Article[]>([]);
  const [allUsers, setAllUsers] = useState<UserSession[]>([]);

  const isAdminOrBureaucrat = hasBureaucratPrivileges(
    currentUser,
    auth.currentUser?.email
  );

  useEffect(() => {
    api.getArticles().then(setAllArticles).catch(() => {});
    fetchUsersFromFirestore()
      .then(list => setAllUsers(list || []))
      .catch(() => {});
  }, []);

  return (
    <div
      data-testid="unified-root-explorer-page"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Meu Sistema (/) · Navegador Unificado
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 tracking-tight">
            <HardDrive className="w-5 h-5 text-slate-600 dark:text-slate-300 shrink-0" />
            <span>Navegador Unificado de Arquivos</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            O diretório raiz (/) reúne os atalhos diretos para todas as páginas da navegação junto à pasta sistema com administração, usuários, artigos, mudanças recentes, extensões e banco de dados.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToHome}
          className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Voltar ao Início</span>
        </button>
      </div>

      <AdminConsoleFileExplorer
        activeTab=""
        onSelectTab={tabId => onOpenAdminTab(tabId)}
        tabEnabledMap={{}}
        canImportArticles={isAdminOrBureaucrat}
        onOpenUserPageTab={onOpenUserPageTab}
        onOpenSpecialPage={onOpenSpecialPage}
        onOpenRecentChanges={onOpenRecentChanges}
        onOpenUserDirectory={onOpenUserDirectory}
        onOpenRecentArticles={onOpenRecentArticles}
        onOpenBureaucratsDirectory={onOpenBureaucratsDirectory}
        onOpenNavView={onNavigateView}
        initialFolderPath=""
        articles={allArticles}
        users={allUsers}
      />
    </div>
  );
};

export default UnifiedRootExplorer;

import React, { useState, useEffect } from 'react';
import {
  Server,
  Cloud,
  Clock,
  Radio,
  Layers,
  Terminal,
  Shield,
  Activity,
  Cpu,
  Database,
  ArrowRight,
  Sparkles,
  Users,
  ScrollText,
  Puzzle,
  Globe,
  Scale,
  Fingerprint,
  Unlock,
  Trash2,
  Siren,
  ShieldAlert,
  HeartHandshake,
  Award,
  Bot,
  Megaphone,
  Blocks,
  ShieldBan,
  Upload,
  FolderOpen,
  LayoutList,
} from 'lucide-react';
import { HistoryDiff } from './HistoryDiff';
import { MeshTopology } from './MeshTopology';
import { FirebaseSync } from './FirebaseSync';
import { EventStreamViewer } from './EventStreamViewer';
import { MigrationExplorer } from './MigrationExplorer';
import { ApiWorkbench } from './ApiWorkbench';
import { UserManagement } from './UserManagement';
import { SystemLogs } from './SystemLogs';
import { ExtensionsManager } from './ExtensionsManager';
import { AllowedDomainsManager } from './AllowedDomainsManager';
import { ArbitrationCouncil } from './admin/ArbitrationCouncil';
import { CheckUserVerification } from './admin/CheckUserVerification';
import { UnblockEvaluation } from './admin/UnblockEvaluation';
import { AdminLgpdDashboard } from './admin/AdminLgpdDashboard';
import { EmergencyContact } from './admin/EmergencyContact';
import { LgpdMarcoCivilRules } from './admin/LgpdMarcoCivilRules';
import { VpnAdminChecker } from './admin/VpnAdminChecker';
import { BlpEthicsCouncil } from './admin/BlpEthicsCouncil';
import { ChecklistGamificationAdmin } from './admin/ChecklistGamificationAdmin';
import { BotAgentManager } from './admin/BotAgentManager';
import { BotManagementView } from './admin/BotManagementView';
import { SiteNoticesManager } from './SiteNoticesManager';
import { DevAdminTemplatesManager } from './DevAdminTemplatesManager';
import { AntiSpamDashboard } from './admin/AntiSpamDashboard';
import { RegulatoryDecisionNotice } from './admin/RegulatoryDecisionNotice';
import { AdminConsoleFileExplorer } from './admin/AdminConsoleFileExplorer';
import { WikiArticleImporter } from './WikiArticleImporter';
import { UserSession, Article, WikiExtension } from '../types';
import type { UserPageTab } from './UserPageView';
import { api } from '../api';
import { isFeatureExtensionEnabled } from '../extensions';
import { useExtensions } from '../context/ExtensionsContext';
import { auth, fetchUsersFromFirestore, hasBureaucratPrivileges } from '../firebase';
import type { UnifiedRootNavId } from '../services/unifiedRootExplorerCatalog';

interface DevAdminDashboardProps {
  activeArticleSlug: string;
  currentUser: UserSession | null;
  onUserChanged?: (user: UserSession) => void;
  onNavigateArticle: (slug: string) => void;
  onOpenDiff?: (slug: string, revId?: string, oldRevId?: string) => void;
  onOpenImportPage?: () => void;
  onOpenUserPageTab?: (tab: UserPageTab) => void;
  onOpenSpecialPage?: (pageId: string) => void;
  onOpenRecentChanges?: () => void;
  onOpenUserDirectory?: () => void;
  onOpenRecentArticles?: () => void;
  onOpenBureaucratsDirectory?: () => void;
  onOpenNavView?: (viewId: UnifiedRootNavId) => void;
  onBackToReader: () => void;
  initialTab?: string;
}

export const DevAdminDashboard: React.FC<DevAdminDashboardProps> = ({
  activeArticleSlug,
  currentUser,
  onUserChanged,
  onNavigateArticle,
  onOpenDiff,
  onOpenImportPage,
  onOpenUserPageTab,
  onOpenSpecialPage,
  onOpenRecentChanges,
  onOpenUserDirectory,
  onOpenRecentArticles,
  onOpenBureaucratsDirectory,
  onOpenNavView,
  onBackToReader,
  initialTab = 'users',
}) => {
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [selectedArticleSlug, setSelectedArticleSlug] = useState<string>(activeArticleSlug);
  const [allArticles, setAllArticles] = useState<Article[]>([]);
  const [allUsers, setAllUsers] = useState<UserSession[]>([]);
  const [extensions, setExtensions] = useState<WikiExtension[]>(() => {
    try {
      const saved = localStorage.getItem('notmediawiki_extensions');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  useEffect(() => {
    setSelectedArticleSlug(activeArticleSlug);
  }, [activeArticleSlug]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    api.getArticles().then(setAllArticles).catch(console.error);
    fetchUsersFromFirestore().then(list => setAllUsers(list || [])).catch(() => {});
    api.getExtensions().then(exts => {
      if (exts && exts.length > 0) setExtensions(exts);
    }).catch(console.warn);

    const unsub = api.subscribeExtensions(exts => {
      if (exts && exts.length > 0) setExtensions(exts);
    });
    return () => unsub();
  }, []);

  const [categoryFilter, setCategoryFilter] = useState<'todos' | 'governanca' | 'sistema'>('todos');
  const [displayMode, setDisplayMode] = useState<'explorer' | 'tabs'>(() => {
    try {
      const saved = localStorage.getItem('notmediawiki_admin_display_mode');
      if (saved === 'tabs' || saved === 'explorer') return saved;
    } catch {}
    return 'explorer';
  });

  const handleChangeDisplayMode = (mode: 'explorer' | 'tabs') => {
    setDisplayMode(mode);
    try {
      localStorage.setItem('notmediawiki_admin_display_mode', mode);
    } catch {}
  };

  const { extensions: contextExtensions, isExtensionEnabled } = useExtensions();
  const effectiveExtensions = contextExtensions && contextExtensions.length > 0 ? contextExtensions : extensions;

  // Verificar se cada recurso está habilitado via extensão em tempo real
  const isLogsEnabled = isFeatureExtensionEnabled('logs', effectiveExtensions);
  const isMeshEnabled = isFeatureExtensionEnabled('mesh', effectiveExtensions);
  const isEventsEnabled = isFeatureExtensionEnabled('events', effectiveExtensions);
  const isMigrationEnabled = isFeatureExtensionEnabled('migration', effectiveExtensions);
  const isWorkbenchEnabled = isFeatureExtensionEnabled('workbench', effectiveExtensions);
  const isBotsEnabled = isFeatureExtensionEnabled('bots', effectiveExtensions);
  const isChecklistEnabled = isExtensionEnabled ? isExtensionEnabled('DailyChecklist', true) : isFeatureExtensionEnabled('checklist', effectiveExtensions);
  const isGovernanceEnabled = isExtensionEnabled ? isExtensionEnabled('GovernanceAndCompliance', true) : true;
  const isHistoryEnabled = isExtensionEnabled ? isExtensionEnabled('DiffLedger', true) : true;
  const isSpamBlacklistEnabled = isExtensionEnabled ? isExtensionEnabled('SpamBlacklist', true) : true;
  const canImportArticles = hasBureaucratPrivileges(currentUser, auth.currentUser?.email);

  const adminTabs = [
    // Governança, Jurídico & Compliance (Solicitados pelo usuário)
    { id: 'arbitration', label: 'Conselho de Arbitragem', icon: Scale, badge: isGovernanceEnabled ? 'ArbCom' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    { id: 'checkuser', label: 'Verificação de Contas (Fantoches)', icon: Fingerprint, badge: isGovernanceEnabled ? 'CheckUser' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    { id: 'unblock', label: 'Avaliação de Desbloqueio', icon: Unlock, badge: isGovernanceEnabled ? 'Revisão' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    { id: 'data_removal', label: 'Pedido de Remoção de Dados', icon: Trash2, badge: isGovernanceEnabled ? 'Oversight' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    { id: 'emergency', label: 'Contato de Emergência', icon: Siren, badge: isGovernanceEnabled ? '24/7 SOS' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    { id: 'lgpd_rules', label: 'Regras LGPD e Marco Civil', icon: Shield, badge: isGovernanceEnabled ? 'Legislação BR' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    { id: 'blp_ethics', label: 'Conselho de Ética (Pessoas Vivas)', icon: HeartHandshake, badge: isGovernanceEnabled ? 'WP:BLP' : 'Desativado', category: 'governanca', enabled: isGovernanceEnabled },
    // Moderação & Administração
    ...(canImportArticles
      ? [{ id: 'import_articles', label: 'Importar Artigos', icon: Upload, badge: 'Sem Wikipédia', category: 'governanca', enabled: true }]
      : []),
    { id: 'site_notice', label: 'Avisos Globais (SiteNotice)', icon: Megaphone, badge: 'SiteNotice', category: 'governanca', enabled: true },
    { id: 'templates', label: 'Gerenciar Templates', icon: Blocks, badge: 'Firebase NS10', category: 'governanca', enabled: true },
    { id: 'users', label: 'Gerenciamento de Usuários', icon: Users, badge: 'Moderação', category: 'governanca', enabled: true },
    { id: 'antispam', label: 'Proteção Anti-Spam', icon: ShieldBan, badge: isSpamBlacklistEnabled ? 'SpamGuard' : 'Desativado', category: 'governanca', enabled: true },
    { id: 'domains', label: 'Domínios Permitidos', icon: Globe, badge: 'Burocrata', category: 'governanca', enabled: true },
    // Sistema, Extensões & Infraestrutura
    { id: 'bots', label: 'Agente de Bots (4.1.1.8T.1)', icon: Bot, badge: isBotsEnabled ? '4.1.1.8T' : 'Desativado', category: 'sistema', enabled: isBotsEnabled },
    { id: 'daily_checklist', label: 'Checklist Diário & Pontos', icon: Award, badge: isChecklistEnabled ? '3.05.8.b' : 'Desativado', category: 'sistema', enabled: isChecklistEnabled },
    { id: 'vpn_checker', label: 'Verificador de VPN e Redes', icon: ShieldAlert, badge: isGovernanceEnabled ? 'Anti-Proxy' : 'Desativado', category: 'sistema', enabled: isGovernanceEnabled },
    { id: 'extensions', label: 'Extensões do Sistema', icon: Puzzle, badge: 'Special:Version', category: 'sistema', enabled: true },
    { id: 'firebase', label: 'Firebase Cloud', icon: Cloud, badge: 'Firestore', category: 'sistema', enabled: true },
    { id: 'history', label: 'Histórico & Diffs', icon: Clock, badge: isHistoryEnabled ? 'Ledger' : 'Desativado', category: 'sistema', enabled: isHistoryEnabled },
    { id: 'logs', label: 'Logs de Microsserviços', icon: ScrollText, badge: isLogsEnabled ? 'Realtime' : 'Desativado', category: 'sistema', enabled: isLogsEnabled },
    { id: 'mesh', label: 'Service Mesh & Telemetria', icon: Server, badge: isMeshEnabled ? 'Cluster' : 'Desativado', category: 'sistema', enabled: isMeshEnabled },
    { id: 'events', label: 'EventStreams', icon: Radio, badge: isEventsEnabled ? 'SSE / Kafka' : 'Desativado', category: 'sistema', enabled: isEventsEnabled },
    { id: 'migration', label: 'PHP Migration', icon: Layers, badge: isMigrationEnabled ? 'Rosetta' : 'Desativado', category: 'sistema', enabled: isMigrationEnabled },
    { id: 'workbench', label: 'API Workbench', icon: Terminal, badge: isWorkbenchEnabled ? 'REST' : 'Desativado', category: 'sistema', enabled: isWorkbenchEnabled },
  ];

  const visibleTabs = adminTabs.filter(tab => {
    if (categoryFilter === 'governanca') return tab.category === 'governanca';
    if (categoryFilter === 'sistema') return tab.category === 'sistema';
    return true;
  });

  const tabEnabledMap = adminTabs.reduce<Record<string, boolean>>((acc, tab) => {
    acc[tab.id] = tab.enabled;
    return acc;
  }, {});

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Banner: Central Desenvolvedor e Administrador */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              Painel do Desenvolvedor e Administrador
            </h1>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-sans mt-1">
              Console unificado de governança jurídica, conformidade LGPD, Marco Civil da Internet e Normas Europeias da Informação (RGPD/DSA/NIS2), controle de malha, auditoria e moderação avançada.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
              role="group"
              aria-label="Modo de exibição da administração"
            >
              <button
                type="button"
                data-testid="admin-mode-explorer-btn"
                onClick={() => handleChangeDisplayMode('explorer')}
                className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  displayMode === 'explorer'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Navegador de Arquivos (OS)</span>
              </button>
              <button
                type="button"
                data-testid="admin-mode-tabs-btn"
                onClick={() => handleChangeDisplayMode('tabs')}
                className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  displayMode === 'tabs'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>Abas Clássicas</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToReader}
              className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Voltar ao Leitor de Artigos
            </button>
          </div>
        </div>

        {displayMode === 'tabs' ? (
          <>
            {/* Quick Category Filter Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">Áreas:</span>
              {[
                { id: 'todos', label: `Todas as Seções (${adminTabs.length})` },
                { id: 'governanca', label: `Governança, Jurídico & LGPD (${adminTabs.filter(t => t.category === 'governanca').length})` },
                { id: 'sistema', label: `Sistema & Infraestrutura (${adminTabs.filter(t => t.category === 'sistema').length})` },
              ].map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id as any)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    categoryFilter === cat.id
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Sub-Navigation Tabs (Segmented Controls) */}
            <div className="overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1.5 bg-slate-100/80 dark:bg-slate-800/70 p-1.5 rounded-md w-max min-w-full sm:min-w-0">
                {visibleTabs.map(tab => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                      <span>{tab.label}</span>
                      <span className="text-[10px] font-mono text-slate-400 font-normal hidden lg:inline">
                        · {tab.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <AdminConsoleFileExplorer
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            tabEnabledMap={tabEnabledMap}
            canImportArticles={canImportArticles}
            onOpenUserPageTab={onOpenUserPageTab}
            onOpenSpecialPage={onOpenSpecialPage}
            onOpenRecentChanges={onOpenRecentChanges}
            onOpenUserDirectory={onOpenUserDirectory}
            onOpenRecentArticles={onOpenRecentArticles}
            onOpenBureaucratsDirectory={onOpenBureaucratsDirectory}
            onOpenNavView={onOpenNavView}
            articles={allArticles}
            users={allUsers}
          />
        )}
      </div>

      <RegulatoryDecisionNotice context="general" variant="banner" compact />

      {/* Tab Specific Content */}
      <div className="bg-slate-50/30 rounded-lg">
        {activeTab === 'arbitration' && (
          isGovernanceEnabled ? (
            <ArbitrationCouncil currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Conselho de Arbitragem"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'checkuser' && (
          isGovernanceEnabled ? (
            <CheckUserVerification currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Verificação de Contas (CheckUser)"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'unblock' && (
          isGovernanceEnabled ? (
            <UnblockEvaluation currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Avaliação de Desbloqueio"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'data_removal' && (
          isGovernanceEnabled ? (
            <AdminLgpdDashboard
              currentUser={currentUser}
              onNavigateArticle={onNavigateArticle}
            />
          ) : (
            <DisabledFeatureNotice
              title="Pedido de Remoção de Dados"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'emergency' && (
          isGovernanceEnabled ? (
            <EmergencyContact currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Contato de Emergência"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'lgpd_rules' && (
          isGovernanceEnabled ? (
            <LgpdMarcoCivilRules currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Regras LGPD e Marco Civil"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'blp_ethics' && (
          isGovernanceEnabled ? (
            <BlpEthicsCouncil
              currentUser={currentUser}
              onNavigateArticle={onNavigateArticle}
            />
          ) : (
            <DisabledFeatureNotice
              title="Conselho de Ética (WP:BLP)"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'import_articles' && (
          <div className="space-y-4">
            {canImportArticles && (
              <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    Página Dedicada de Importação (#/importar)
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    Acesse a página completa para importar artigos da internet sem Wikipédia, converter configurações ou enviar dumps XML.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenImportPage) {
                      onOpenImportPage();
                    } else {
                      window.location.hash = '#/importar';
                    }
                  }}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Abrir Página de Importação</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <WikiArticleImporter
              currentUser={currentUser}
              onNavigateArticle={onNavigateArticle}
            />
          </div>
        )}

        {activeTab === 'site_notice' && (
          <SiteNoticesManager currentUser={currentUser} />
        )}

        {activeTab === 'templates' && (
          <DevAdminTemplatesManager
            currentUser={currentUser}
            onNavigateArticle={onNavigateArticle}
          />
        )}

        {activeTab === 'users' && (
          <UserManagement
            currentUser={currentUser}
            onUserChanged={onUserChanged}
          />
        )}

        {activeTab === 'antispam' && (
          <AntiSpamDashboard currentUser={currentUser} />
        )}

        {activeTab === 'domains' && (
          <AllowedDomainsManager currentUser={currentUser} />
        )}

        {activeTab === 'vpn_checker' && (
          isGovernanceEnabled ? (
            <VpnAdminChecker currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Verificador de VPN e Redes"
              extensionName="GovernanceAndCompliance"
              file="src/extensions/wikiFeatureExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'daily_checklist' && (
          isChecklistEnabled ? (
            <ChecklistGamificationAdmin currentUser={currentUser} />
          ) : (
            <DisabledFeatureNotice
              title="Checklist Diário & Pontos"
              extensionName="DailyChecklist"
              file="src/extensions/dailyChecklistExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'extensions' && (
          <ExtensionsManager currentUser={currentUser} />
        )}

        {activeTab === 'logs' && (
          isLogsEnabled ? (
            <SystemLogs />
          ) : (
            <DisabledFeatureNotice
              title="Logs de Microsserviços"
              extensionName="MicroserviceLogs"
              file="src/extensions/systemLogsExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'mesh' && (
          isMeshEnabled ? (
            <MeshTopology />
          ) : (
            <DisabledFeatureNotice
              title="Service Mesh & Telemetria"
              extensionName="ServiceMeshTelemetry"
              file="src/extensions/serviceMeshExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'firebase' && (
          <FirebaseSync
            currentUser={currentUser}
            onNavigateArticle={onNavigateArticle}
          />
        )}

        {activeTab === 'history' && (
          isHistoryEnabled ? (
            <div className="space-y-4">
              {/* Quick Article Picker for History */}
              <div className="bg-white p-3.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-800">Artigo em Análise no Histórico:</span>
                  <select
                    value={selectedArticleSlug}
                    onChange={e => setSelectedArticleSlug(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded px-3 py-1.5 font-medium text-slate-800 outline-none cursor-pointer focus:ring-1 focus:ring-blue-500"
                  >
                    {allArticles.map(a => (
                      <option key={a.slug} value={a.slug}>
                        {a.title} ({a.slug})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Quick Article Pill Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400 text-[11px] font-mono mr-1">Atalhos:</span>
                  {allArticles.slice(0, 5).map(a => (
                    <button
                      key={a.slug}
                      onClick={() => setSelectedArticleSlug(a.slug)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        selectedArticleSlug === a.slug
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {a.title}
                    </button>
                  ))}
                </div>
              </div>

              <HistoryDiff
                slug={selectedArticleSlug}
                currentUser={currentUser}
                onNavigate={onNavigateArticle}
                onBackToReader={onBackToReader}
              />
            </div>
          ) : (
            <DisabledFeatureNotice
              title="Histórico & Diffs"
              extensionName="DiffLedger"
              file="src/data/defaultExtensions.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'events' && (
          isEventsEnabled ? (
            <EventStreamViewer onNavigateArticle={onNavigateArticle} onOpenDiff={onOpenDiff} />
          ) : (
            <DisabledFeatureNotice
              title="EventStreams"
              extensionName="EventStreams"
              file="src/extensions/eventStreamsExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'migration' && (
          isMigrationEnabled ? (
            <MigrationExplorer />
          ) : (
            <DisabledFeatureNotice
              title="PHP Migration"
              extensionName="PhpMigrationRosetta"
              file="src/extensions/phpMigrationExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'bots' && (
          isBotsEnabled ? (
            <BotManagementView
              currentUser={currentUser}
              onNavigateArticle={onNavigateArticle}
            />
          ) : (
            <DisabledFeatureNotice
              title="Agente de Bots"
              extensionName="BotManager"
              file="src/extensions/bots/BotManagerExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}

        {activeTab === 'workbench' && (
          isWorkbenchEnabled ? (
            <ApiWorkbench />
          ) : (
            <DisabledFeatureNotice
              title="API Workbench"
              extensionName="ApiWorkbench"
              file="src/extensions/apiWorkbenchExtension.ts"
              onManageExtensions={() => setActiveTab('extensions')}
            />
          )
        )}
      </div>
    </div>
  );
};

interface DisabledFeatureNoticeProps {
  title: string;
  extensionName: string;
  file: string;
  onManageExtensions: () => void;
}

const DisabledFeatureNotice: React.FC<DisabledFeatureNoticeProps> = ({
  title,
  extensionName,
  file,
  onManageExtensions,
}) => {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-8 text-center max-w-xl mx-auto shadow-2xs space-y-4 my-6">
      <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
        <Puzzle className="w-6 h-6" />
      </div>
      <div>
        <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
          Recurso Desabilitado • {title}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
          O módulo <strong className="text-slate-700 dark:text-slate-300 font-mono">{extensionName}</strong> está desativado. O parâmetro de controle de habilitação/desabilitação fica dentro do próprio arquivo da extensão em <code className="text-purple-600 dark:text-purple-400 font-mono bg-purple-50 dark:bg-purple-950 px-1.5 py-0.5 rounded">{file}</code> (sendo <code className="text-amber-700 dark:text-amber-400 font-bold">false</code> ou <code className="text-emerald-700 dark:text-emerald-400 font-bold">true</code>).
        </p>
      </div>
      <div className="pt-2 flex items-center justify-center gap-2">
        <button
          onClick={onManageExtensions}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
        >
          <Puzzle className="w-3.5 h-3.5" />
          <span>Gerenciar em Extensões do Sistema</span>
        </button>
      </div>
    </div>
  );
};

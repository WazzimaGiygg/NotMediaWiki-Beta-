import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Folder,
  FolderOpen,
  Globe,
  HardDrive,
  LayoutGrid,
  List as ListIcon,
  Package,
  Play,
  RefreshCw,
  Search,
  Terminal,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import {
  Article,
  BotAgentConfig,
  BotAgentId,
  BotScanResult,
  WikiExtension,
} from '../../types';
import { UnifiedRootNavButton } from '../UnifiedRootNavPopover';
import {
  classifyBotVerifierAsExecutableApp,
  classifyExtensionAsEditableAppFile,
  ExplorerSortDirection,
  ExplorerSortField,
  exportTextFileDownload,
  formatExplorerBytes,
  formatExplorerTimestamp,
  normalizeExplorerPath,
  SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
  SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
  SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
  SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
} from '../../services/firestoreExplorerService';
import { DEFAULT_EXTENSIONS } from '../../data/defaultExtensions';

interface BotVerifiersFileExplorerProps {
  configs: BotAgentConfig[];
  articles: Article[];
  extensions?: WikiExtension[];
  onToggleBot: (botId: BotAgentId, currentStatus: boolean) => Promise<void> | void;
  onChangeBotMode?: (
    botId: BotAgentId,
    mode: 'automatic' | 'manual' | 'dry_run'
  ) => Promise<void> | void;
  onExecuteBotVerifier: (
    botId: BotAgentId,
    scope: 'recent' | 'all'
  ) => Promise<BotScanResult[]>;
  onRefresh: () => void;
  onNavigateArticle?: (slug: string) => void;
}

type ViewMode = 'details' | 'grid';

interface VirtualSystemNode {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  kind: 'folder' | 'file';
  classification:
    | 'Pasta'
    | 'Aplicativo executável'
    | 'Arquivo de aplicação editável';
  mimeType:
    | 'inode/directory'
    | 'application/x-wiki-bot-executable+json'
    | 'application/x-wiki-extension+json';
  sizeBytes: number;
  updatedAt: string;
  description: string;
  botConfig?: BotAgentConfig;
  extension?: WikiExtension;
}

function utf8Size(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export const BotVerifiersFileExplorer: React.FC<BotVerifiersFileExplorerProps> = ({
  configs,
  articles,
  extensions = DEFAULT_EXTENSIONS,
  onToggleBot,
  onChangeBotMode,
  onExecuteBotVerifier,
  onRefresh,
  onNavigateArticle,
}) => {
  // Inicia diretamente em sistema > Verificadores de Bots
  const [currentPath, setCurrentPath] = useState<string>(SYSTEM_BOT_VERIFIERS_FOLDER_PATH);
  const [historyStack, setHistoryStack] = useState<string[]>([SYSTEM_BOT_VERIFIERS_FOLDER_PATH]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortDirection, setSortDirection] = useState<ExplorerSortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [editingPathBar, setEditingPathBar] = useState<boolean>(false);
  const [pathBarDraft, setPathBarDraft] = useState<string>('/sistema/Verificadores de Bots');
  const [sidebarSystemExpanded, setSidebarSystemExpanded] = useState<boolean>(true);
  const [sidebarExtParentExpanded, setSidebarExtParentExpanded] = useState<boolean>(true);

  const [runningScope, setRunningScope] = useState<'recent' | 'all' | null>(null);
  const [lastExecution, setLastExecution] = useState<{
    botId: BotAgentId;
    botName: string;
    scope: 'recent' | 'all';
    results: BotScanResult[];
    ranAt: string;
  } | null>(null);
  const [executionError, setExecutionError] = useState<string | null>(null);

  const formatDisplayPath = (normalized: string): string => {
    if (!normalized) return '/';
    if (normalized === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) return '/sistema/Verificadores de Bots';
    if (normalized === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) return '/sistema/extensões';
    if (normalized === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
      return '/sistema/extensões/Pasta das extensões';
    }
    return `/${normalized}`;
  };

  const navigateToFolder = (rawTargetPath: string, options?: { pushHistory?: boolean }) => {
    const normalized = normalizeExplorerPath(rawTargetPath);
    const pushHistory = options?.pushHistory !== false;

    setCurrentPath(normalized);
    setPathBarDraft(formatDisplayPath(normalized));
    setEditingPathBar(false);
    setSelectedPath(null);
    setExecutionError(null);

    if (pushHistory) {
      setHistoryStack(prev => {
        const sliced = prev.slice(0, historyIndex + 1);
        if (sliced[sliced.length - 1] === normalized) return sliced;
        const next = [...sliced, normalized];
        setHistoryIndex(next.length - 1);
        return next;
      });
    }
  };

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < historyStack.length - 1;
  const canGoUp = currentPath.length > 0;

  const handleGoBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    navigateToFolder(historyStack[nextIdx], { pushHistory: false });
  };

  const handleGoForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    navigateToFolder(historyStack[nextIdx], { pushHistory: false });
  };

  const handleGoUp = () => {
    if (!canGoUp) return;
    const segments = currentPath.split('/').filter(Boolean);
    segments.pop();
    navigateToFolder(segments.join('/'));
  };

  const botExecutableNodes = useMemo<VirtualSystemNode[]>(() => {
    return configs.map(bot => {
      const jsonText = JSON.stringify(bot, null, 2);
      const classInfo = classifyBotVerifierAsExecutableApp(bot.name);
      return {
        id: bot.id,
        name: `${bot.name}.bot.exe`,
        path: `${SYSTEM_BOT_VERIFIERS_FOLDER_PATH}/${bot.id}`,
        parentPath: SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
        kind: 'file',
        classification: classInfo.classification,
        mimeType: classInfo.mimeType,
        sizeBytes: utf8Size(jsonText),
        updatedAt: bot.stats?.lastRunAt || '',
        description: bot.description || bot.namePt,
        botConfig: bot,
      };
    });
  }, [configs]);

  const extensionFileNodes = useMemo<VirtualSystemNode[]>(() => {
    return extensions.map(ext => {
      const jsonText = JSON.stringify(ext, null, 2);
      const classInfo = classifyExtensionAsEditableAppFile(ext.name);
      return {
        id: ext.id,
        name: `${ext.name}.ext.json`,
        path: `${SYSTEM_EXTENSIONS_INNER_FOLDER_PATH}/${ext.id}`,
        parentPath: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
        kind: 'file',
        classification: classInfo.classification,
        mimeType: classInfo.mimeType,
        sizeBytes: utf8Size(jsonText),
        updatedAt: ext.lastUpdated || '',
        description: ext.description || ext.namePt || ext.name,
        extension: ext,
      };
    });
  }, [extensions]);

  const currentDirectoryNodes = useMemo<VirtualSystemNode[]>(() => {
    const normalized = normalizeExplorerPath(currentPath);

    if (!normalized) {
      return [
        {
          id: 'sistema',
          name: 'sistema',
          path: SYSTEM_ROOT_FOLDER_PATH,
          parentPath: '',
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Pasta principal do sistema contendo extensões e verificadores de bots.',
        },
      ];
    }

    if (normalized === SYSTEM_ROOT_FOLDER_PATH) {
      return [
        {
          id: 'verificadores_bots',
          name: 'Verificadores de Bots',
          path: SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
          parentPath: SYSTEM_ROOT_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: `Contém ${botExecutableNodes.length} verificadores classificados como Aplicativo executável.`,
        },
        {
          id: 'verificador_vpn_proxies_telematica',
          name: 'Verificador de VPN, Proxies e Auditoria Telemática',
          path: SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
          parentPath: SYSTEM_ROOT_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Verificadores de VPN, Proxies e Auditoria Telemática classificados como Aplicativo executável (.vpn.exe).',
        },
        {
          id: 'extensoes',
          name: 'extensões',
          path: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
          parentPath: SYSTEM_ROOT_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Pasta de extensões dentro da pasta principal sistema.',
        },
      ];
    }

    if (normalized === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) {
      return [
        {
          id: 'pasta_das_extensoes',
          name: 'Pasta das extensões',
          path: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
          parentPath: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: `Pasta das extensões com ${extensionFileNodes.length} arquivos de aplicações editáveis.`,
        },
      ];
    }

    if (normalized === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
      return extensionFileNodes;
    }

    if (normalized === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) {
      return botExecutableNodes;
    }

    return [];
  }, [currentPath, botExecutableNodes, extensionFileNodes]);

  const filteredAndSortedNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = currentDirectoryNodes.filter(node => {
      if (!q) return true;
      return (
        node.name.toLowerCase().includes(q) ||
        node.classification.toLowerCase().includes(q) ||
        node.description.toLowerCase().includes(q) ||
        (node.botConfig?.namePt && node.botConfig.namePt.toLowerCase().includes(q)) ||
        (node.botConfig?.code && node.botConfig.code.toLowerCase().includes(q))
      );
    });

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      switch (sortField) {
        case 'classification': {
          const cmp = a.classification.localeCompare(b.classification, 'pt-BR');
          return cmp !== 0 ? cmp * dir : a.name.localeCompare(b.name, 'pt-BR') * dir;
        }
        case 'size': {
          const diff = a.sizeBytes - b.sizeBytes;
          return diff !== 0 ? diff * dir : a.name.localeCompare(b.name, 'pt-BR') * dir;
        }
        case 'updatedAt': {
          const cmp = (a.updatedAt || '').localeCompare(b.updatedAt || '');
          return cmp !== 0 ? cmp * dir : a.name.localeCompare(b.name, 'pt-BR') * dir;
        }
        case 'name':
        default:
          return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }) * dir;
      }
    });
  }, [currentDirectoryNodes, searchQuery, sortField, sortDirection]);

  const selectedNode = useMemo(() => {
    if (!selectedPath) return null;
    return currentDirectoryNodes.find(n => n.path === selectedPath) || null;
  }, [currentDirectoryNodes, selectedPath]);

  const breadcrumbSegments = useMemo(() => {
    const parts = normalizeExplorerPath(currentPath).split('/').filter(Boolean);
    return parts.map((part, idx) => {
      const segPath = parts.slice(0, idx + 1).join('/');
      const label =
        segPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
          ? 'extensões'
          : segPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
          ? 'Pasta das extensões'
          : segPath === SYSTEM_BOT_VERIFIERS_FOLDER_PATH
          ? 'Verificadores de Bots'
          : part;
      return { label, path: segPath };
    });
  }, [currentPath]);

  const handleSortHeaderClick = (field: ExplorerSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const triggerBotExecution = async (bot: BotAgentConfig, scope: 'recent' | 'all') => {
    setRunningScope(scope);
    setExecutionError(null);
    try {
      const results = await onExecuteBotVerifier(bot.id, scope);
      setLastExecution({
        botId: bot.id,
        botName: bot.name,
        scope,
        results,
        ranAt: new Date().toISOString(),
      });
    } catch (err: any) {
      setExecutionError(err?.message || 'Erro ao executar o verificador de bot.');
    } finally {
      setRunningScope(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'Backspace' && canGoUp) {
      e.preventDefault();
      handleGoUp();
    } else if (e.key === 'Enter' && selectedNode) {
      e.preventDefault();
      if (selectedNode.kind === 'folder') {
        navigateToFolder(selectedNode.path);
      } else if (selectedNode.botConfig) {
        triggerBotExecution(selectedNode.botConfig, 'recent');
      }
    }
  };

  const folderCount = filteredAndSortedNodes.filter(n => n.kind === 'folder').length;
  const execCount = filteredAndSortedNodes.filter(n => n.kind === 'file').length;

  return (
    <section
      data-testid="bot-verifiers-file-explorer"
      onKeyDown={handleKeyDown}
      tabIndex={0}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs outline-none"
    >
      {/* OS Window Titlebar */}
      <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Terminal className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Navegador de Arquivos do Sistema · Verificadores de Bots
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              Verificadores = Aplicativo executável (.bot.exe) · Extensões = sistema / extensões / Pasta das extensões
            </p>
          </div>
        </div>

        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
          Acervo indexado: {articles.length} artigo(s)
        </div>
      </div>

      {/* OS Navigation Toolbar */}
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleGoBack}
            disabled={!canGoBack}
            title="Voltar"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoForward}
            disabled={!canGoForward}
            title="Avançar"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoUp}
            disabled={!canGoUp}
            title="Subir nível (Backspace)"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRefresh}
            title="Atualizar lista de executáveis"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Breadcrumb / Editable Path Bar */}
        <div className="flex-1 min-w-[220px] flex items-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1 text-xs">
          {editingPathBar ? (
            <form
              className="flex items-center w-full gap-1.5"
              onSubmit={e => {
                e.preventDefault();
                navigateToFolder(pathBarDraft);
              }}
            >
              <input
                type="text"
                value={pathBarDraft}
                onChange={e => setPathBarDraft(e.target.value)}
                autoFocus
                className="w-full font-mono text-xs bg-transparent text-slate-900 dark:text-slate-100 outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 bg-emerald-700 text-white rounded text-[11px] font-medium cursor-pointer shrink-0"
              >
                Ir
              </button>
              <button
                type="button"
                onClick={() => setEditingPathBar(false)}
                className="p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between w-full gap-2 min-w-0">
              <div
                data-testid="bots-explorer-breadcrumb"
                className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-mono"
              >
                <UnifiedRootNavButton
                  onSelectLocalRoot={() => navigateToFolder('')}
                  localRootLabel="Raiz dos Verificadores"
                  className={`px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    currentPath === ''
                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                />
                {breadcrumbSegments.map(seg => (
                  <React.Fragment key={seg.path}>
                    <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                    <button
                      type="button"
                      onClick={() => navigateToFolder(seg.path)}
                      className={`px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                        seg.path === currentPath
                          ? 'font-semibold text-slate-900 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {seg.label}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setPathBarDraft(formatDisplayPath(currentPath));
                  setEditingPathBar(true);
                }}
                className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                Caminho
              </button>
            </div>
          )}
        </div>

        {/* Search input */}
        <div className="relative w-full sm:w-52">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar executáveis..."
            className="w-full pl-8 pr-7 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 outline-none focus:border-emerald-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* View switcher */}
        <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded overflow-hidden bg-white dark:bg-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('details')}
            className={`px-2 py-1 text-xs flex items-center gap-1 cursor-pointer ${
              viewMode === 'details'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <ListIcon className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Lista</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`px-2 py-1 text-xs flex items-center gap-1 cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Ícones</span>
          </button>
        </div>
      </div>

      {/* 3-Pane Explorer Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[520px]">
        {/* LEFT PANE: Collapsible OS Directory Tree */}
        <aside
          aria-label="Árvore de diretórios do sistema"
          className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1"
        >
          <button
            type="button"
            onClick={() => navigateToFolder('')}
            className={`w-full px-2 py-1.5 rounded text-left text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
              currentPath === ''
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate flex-1">Meu Sistema (/)</span>
          </button>

          {/* sistema */}
          <div className="pl-2 space-y-0.5">
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setSidebarSystemExpanded(p => !p)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Expandir sistema"
              >
                {sidebarSystemExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_ROOT_FOLDER_PATH)}
                className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer ${
                  currentPath === SYSTEM_ROOT_FOLDER_PATH
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                {currentPath.startsWith(SYSTEM_ROOT_FOLDER_PATH) ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span className="font-mono truncate">sistema</span>
              </button>
            </div>

            {sidebarSystemExpanded && (
              <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2.5">
                {/* Verificadores de Bots */}
                <button
                  type="button"
                  onClick={() => navigateToFolder(SYSTEM_BOT_VERIFIERS_FOLDER_PATH)}
                  className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer ${
                    currentPath === SYSTEM_BOT_VERIFIERS_FOLDER_PATH
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate flex-1">Verificadores de Bots</span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {configs.length}
                  </span>
                </button>

                {/* extensões -> Pasta das extensões */}
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => setSidebarExtParentExpanded(p => !p)}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Expandir extensões"
                  >
                    {sidebarExtParentExpanded ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH)}
                    className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer ${
                      currentPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-mono truncate">extensões</span>
                  </button>
                </div>

                {sidebarExtParentExpanded && (
                  <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2.5">
                    <button
                      type="button"
                      onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_INNER_FOLDER_PATH)}
                      className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-1.5 cursor-pointer ${
                        currentPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate flex-1">Pasta das extensões</span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        {extensionFileNodes.length}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANE: Executable & Folder Listing */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-w-0">
          {filteredAndSortedNodes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <Terminal className="w-7 h-7 text-slate-300 dark:text-slate-600" />
              <div>Nenhum aplicativo ou pasta corresponde ao filtro neste diretório.</div>
            </div>
          ) : viewMode === 'details' ? (
            <div className="flex-1 overflow-auto max-h-[560px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 z-10">
                  <tr>
                    <th className="py-2 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('name')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer flex items-center gap-1"
                      >
                        <span>Nome</span>
                        {sortField === 'name' && (
                          <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </button>
                    </th>
                    <th className="py-2 px-2.5 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('classification')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer flex items-center gap-1"
                      >
                        <span>Classificação</span>
                        {sortField === 'classification' && (
                          <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </button>
                    </th>
                    <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('size')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer ml-auto flex items-center gap-1"
                      >
                        <span>Tamanho</span>
                        {sortField === 'size' && (
                          <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredAndSortedNodes.map(node => {
                    const isSelected = selectedPath === node.path;
                    const isFolder = node.kind === 'folder';
                    const isBotExec = node.classification === 'Aplicativo executável';
                    const isRecentAndAll = node.botConfig?.id === 'recent_and_all_bot';

                    return (
                      <tr
                        key={node.path}
                        data-testid={`bot-explorer-row-${node.id}`}
                        onClick={() => setSelectedPath(node.path)}
                        onDoubleClick={() => {
                          if (isFolder) {
                            navigateToFolder(node.path);
                          } else if (node.botConfig) {
                            triggerBotExecution(node.botConfig, 'recent');
                          }
                        }}
                        className={`cursor-pointer transition-colors select-none ${
                          isSelected
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/40 text-slate-900 dark:text-slate-100'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <td className="py-2 px-3 min-w-0 max-w-[230px]">
                          <div className="flex items-center gap-2 min-w-0">
                            {isFolder ? (
                              <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                            ) : isBotExec ? (
                              <Terminal className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-mono font-medium truncate">{node.name}</div>
                              {node.botConfig && (
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                                  {node.botConfig.code} · {isRecentAndAll ? 'Recentes e Todos' : node.botConfig.enabled ? 'Ativo' : 'Desativado'}
                                </div>
                              )}
                            </div>
                            {isFolder && (
                              <button
                                type="button"
                                onClick={ev => {
                                  ev.stopPropagation();
                                  navigateToFolder(node.path);
                                }}
                                className="ml-auto text-[10px] text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                              >
                                Abrir
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {node.classification}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {isFolder ? 'Pasta' : formatExplorerBytes(node.sizeBytes)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 overflow-y-auto max-h-[560px] content-start">
              {filteredAndSortedNodes.map(node => {
                const isSelected = selectedPath === node.path;
                const isFolder = node.kind === 'folder';
                const isBotExec = node.classification === 'Aplicativo executável';

                return (
                  <div
                    key={node.path}
                    data-testid={`bot-explorer-grid-${node.id}`}
                    onClick={() => setSelectedPath(node.path)}
                    onDoubleClick={() => {
                      if (isFolder) {
                        navigateToFolder(node.path);
                      } else if (node.botConfig) {
                        triggerBotExecution(node.botConfig, 'recent');
                      }
                    }}
                    className={`p-3 rounded border text-center cursor-pointer transition-colors select-none flex flex-col items-center gap-1.5 ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-600'
                        : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {isFolder ? (
                      <Folder className="w-8 h-8 text-amber-500" />
                    ) : isBotExec ? (
                      <Terminal className="w-8 h-8 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Package className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                    )}
                    <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate w-full">
                      {node.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {node.classification}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANE: Executable Inspector & Execution Console */}
        <div
          data-testid="bots-explorer-inspector"
          className="lg:col-span-4 bg-slate-50/40 dark:bg-slate-950/40 p-4 flex flex-col gap-3 min-w-0"
        >
          {selectedNode?.kind === 'file' && selectedNode.botConfig ? (
            <div className="flex-1 flex flex-col gap-3 min-w-0">
              <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Terminal className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <h3 className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 truncate">
                        {selectedNode.name}
                      </h3>
                      <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                        Classificação: {selectedNode.classification}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleBot(selectedNode.botConfig!.id, selectedNode.botConfig!.enabled)}
                    className="text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 text-slate-700 dark:text-slate-200"
                  >
                    {selectedNode.botConfig.enabled ? (
                      <>
                        <ToggleRight className="w-4 h-4 text-emerald-600" />
                        <span>Ativo</span>
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="w-4 h-4 text-slate-400" />
                        <span>Desativado</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                  {selectedNode.description}
                </p>

                <div className="grid grid-cols-3 gap-2 pt-2 text-[11px]">
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Execuções</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                      {selectedNode.botConfig.stats.totalRuns}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Ações</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                      {selectedNode.botConfig.stats.actionsTaken}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Alertas</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                      {selectedNode.botConfig.stats.flagsRaised}
                    </div>
                  </div>
                </div>

                {onChangeBotMode && (
                  <div className="pt-2 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">Modo de execução:</span>
                    <select
                      value={selectedNode.botConfig.mode}
                      onChange={e =>
                        onChangeBotMode(
                          selectedNode.botConfig!.id,
                          e.target.value as 'automatic' | 'manual' | 'dry_run'
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 font-mono text-[11px]"
                    >
                      <option value="automatic">Automático</option>
                      <option value="manual">Manual</option>
                      <option value="dry_run">Simulação (Dry-Run)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Executable Launch Actions: Recentes vs Todos */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Executar Aplicativo Verificador
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid={`exec-bot-recent-${selectedNode.botConfig.id}`}
                    disabled={runningScope !== null}
                    onClick={() => triggerBotExecution(selectedNode.botConfig!, 'recent')}
                    className="px-3 py-2 rounded bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {runningScope === 'recent' ? 'Verificando...' : 'Verificar Recentes'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid={`exec-bot-all-${selectedNode.botConfig.id}`}
                    disabled={runningScope !== null}
                    onClick={() => triggerBotExecution(selectedNode.botConfig!, 'all')}
                    className="px-3 py-2 rounded bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-50 text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>
                      {runningScope === 'all' ? 'Verificando...' : 'Verificar Todos'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    exportTextFileDownload(
                      selectedNode.name,
                      JSON.stringify(selectedNode.botConfig, null, 2)
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar Manifesto ({selectedNode.name})</span>
                </button>
              </div>

              {executionError && (
                <div className="p-2.5 rounded border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
                  {executionError}
                </div>
              )}

              {lastExecution && lastExecution.botId === selectedNode.botConfig.id && (
                <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-2 max-h-[220px] overflow-y-auto">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Escopo: {lastExecution.scope === 'recent' ? 'Recentes' : 'Todos os Artigos'}
                    </span>
                    <span className="font-mono tabular-nums text-[10px] text-slate-400">
                      {lastExecution.results.length} ocorrência(s)
                    </span>
                  </div>
                  {lastExecution.results.length === 0 ? (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Nenhuma irregularidade detectada nesta execução.
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {lastExecution.results.slice(0, 8).map(item => (
                        <li
                          key={item.id}
                          className="p-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-[11px]"
                        >
                          <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between gap-2">
                            <span className="truncate">{item.articleTitle}</span>
                            {onNavigateArticle && (
                              <button
                                type="button"
                                onClick={() => onNavigateArticle(item.articleSlug)}
                                className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-0.5 shrink-0 cursor-pointer"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Abrir</span>
                              </button>
                            )}
                          </div>
                          <div className="text-slate-500 dark:text-slate-400 truncate">
                            {item.title}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ) : selectedNode?.kind === 'file' && selectedNode.extension ? (
            <div className="flex-1 flex flex-col gap-3 min-w-0">
              <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 truncate">
                      {selectedNode.name}
                    </h3>
                    <div className="text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                      Classificação: {selectedNode.classification}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                  {selectedNode.description}
                </p>
              </div>
              <pre className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] overflow-auto max-h-[280px] text-slate-800 dark:text-slate-200">
                {JSON.stringify(selectedNode.extension, null, 2)}
              </pre>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <FolderOpen className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {selectedNode?.name ||
                        (currentPath === SYSTEM_BOT_VERIFIERS_FOLDER_PATH
                          ? 'Verificadores de Bots'
                          : currentPath || 'Meu Sistema (Diretório Raiz)')}
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Classificação: Pasta do Sistema
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {selectedNode?.description ||
                    'Selecione qualquer verificador de bot (.bot.exe) classificado como Aplicativo executável para verificar artigos recentes ou todos os artigos da Wiki.'}
                </p>

                {/* Ação rápida para o bot unificado Recentes & Todos */}
                {configs.find(c => c.id === 'recent_and_all_bot') && (
                  <div className="p-3 rounded border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 space-y-2">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Play className="w-3.5 h-3.5 text-emerald-600" />
                      <span>RecentAndAllVerifierBot.bot.exe</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Executa verificação completa nos artigos recentes postados ou em todos os artigos cadastrados.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={runningScope !== null}
                        onClick={() => {
                          const target = configs.find(c => c.id === 'recent_and_all_bot')!;
                          setSelectedPath(`${SYSTEM_BOT_VERIFIERS_FOLDER_PATH}/${target.id}`);
                          triggerBotExecution(target, 'recent');
                        }}
                        className="px-2.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Verificar Recentes
                      </button>
                      <button
                        type="button"
                        disabled={runningScope !== null}
                        onClick={() => {
                          const target = configs.find(c => c.id === 'recent_and_all_bot')!;
                          setSelectedPath(`${SYSTEM_BOT_VERIFIERS_FOLDER_PATH}/${target.id}`);
                          triggerBotExecution(target, 'all');
                        }}
                        className="px-2.5 py-1.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Verificar Todos
                      </button>
                    </div>
                  </div>
                )}

                {selectedNode?.kind === 'folder' && (
                  <button
                    type="button"
                    onClick={() => navigateToFolder(selectedNode.path)}
                    className="w-full py-2 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Abrir {selectedNode.name}</span>
                  </button>
                )}
              </div>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Classificação do Sistema de Arquivos
                </div>
                <div>• Verificadores de Bots → <span className="font-mono text-emerald-700 dark:text-emerald-300">Aplicativo executável (.bot.exe)</span></div>
                <div>• Extensões (sistema/extensões/Pasta das extensões) → <span className="font-mono text-indigo-700 dark:text-indigo-300">Arquivo de aplicação editável</span></div>
                <div>• Diretórios → <span className="font-mono text-slate-800 dark:text-slate-200">Pasta</span></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Status Bar */}
      <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {folderCount} pasta(s) · {execCount} item(ns)
          {selectedNode ? ` · Selecionado: ${selectedNode.name} (${selectedNode.classification})` : ''}
        </div>
        <div>
          {lastExecution
            ? `Última execução: ${lastExecution.botName} (${lastExecution.scope === 'recent' ? 'Recentes' : 'Todos'}) às ${formatExplorerTimestamp(lastExecution.ranAt)}`
            : 'Duplo clique em um verificador para executar nos artigos recentes'}
        </div>
      </div>
    </section>
  );
};

export default BotVerifiersFileExplorer;

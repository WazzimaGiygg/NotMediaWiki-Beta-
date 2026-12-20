import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Folder,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  List as ListIcon,
  Lock,
  Package,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { WikiExtension } from '../../types';
import { UnifiedRootNavButton } from '../UnifiedRootNavPopover';
import {
  classifyExtensionAsEditableAppFile,
  ExplorerSortDirection,
  ExplorerSortField,
  exportTextFileDownload,
  formatExplorerBytes,
  formatExplorerTimestamp,
  normalizeExplorerPath,
  parseAndValidateJsonObjectText,
  SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
  SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
} from '../../services/firestoreExplorerService';
import { DEFAULT_EXTENSIONS } from '../../data/defaultExtensions';

interface ExtensionsFileExplorerProps {
  extensions: WikiExtension[];
  canManageExtensions: boolean;
  onToggleExtension: (id: string) => void;
  onOpenEditModal: (ext: WikiExtension) => void;
  onOpenConfigModal: (ext: WikiExtension) => void;
  onOpenTestModal: (ext: WikiExtension) => void;
  onOpenAddModal: () => void;
  onDeleteCustomExtension: (ext: WikiExtension) => void;
  onSaveExtensionJson: (updated: WikiExtension) => Promise<void>;
  onRefreshFromCloud: () => void;
}

type ViewMode = 'details' | 'grid';

interface VirtualExtensionNode {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  kind: 'folder' | 'file';
  classification: 'Pasta' | 'Arquivo de aplicação editável';
  mimeType: 'inode/directory' | 'application/x-wiki-extension+json';
  sizeBytes: number;
  updatedAt: string;
  description: string;
  extension?: WikiExtension;
}

function utf8Size(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export const ExtensionsFileExplorer: React.FC<ExtensionsFileExplorerProps> = ({
  extensions,
  canManageExtensions,
  onToggleExtension,
  onOpenEditModal,
  onOpenConfigModal,
  onOpenTestModal,
  onOpenAddModal,
  onDeleteCustomExtension,
  onSaveExtensionJson,
  onRefreshFromCloud,
}) => {
  // Inicia diretamente dentro da hierarquia solicitada: sistema > extensões > Pasta das extensões
  const [currentPath, setCurrentPath] = useState<string>(SYSTEM_EXTENSIONS_INNER_FOLDER_PATH);
  const [historyStack, setHistoryStack] = useState<string[]>([SYSTEM_EXTENSIONS_INNER_FOLDER_PATH]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortDirection, setSortDirection] = useState<ExplorerSortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [editingPathBar, setEditingPathBar] = useState<boolean>(false);
  const [pathBarDraft, setPathBarDraft] = useState<string>('/sistema/extensões/Pasta das extensões');
  const [sidebarSystemExpanded, setSidebarSystemExpanded] = useState<boolean>(true);
  const [sidebarExtParentExpanded, setSidebarExtParentExpanded] = useState<boolean>(true);

  const [editorText, setEditorText] = useState<string>('');
  const [editorDirty, setEditorDirty] = useState<boolean>(false);
  const [savingJson, setSavingJson] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [copiedPath, setCopiedPath] = useState<boolean>(false);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);

  const navigateToFolder = (rawTargetPath: string, options?: { pushHistory?: boolean }) => {
    const normalized = normalizeExplorerPath(rawTargetPath);
    const pushHistory = options?.pushHistory !== false;

    setCurrentPath(normalized);
    setPathBarDraft(
      normalized === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
        ? '/sistema/extensões/Pasta das extensões'
        : normalized === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
        ? '/sistema/extensões'
        : normalized
        ? `/${normalized}`
        : '/'
    );
    setEditingPathBar(false);
    setSelectedPath(null);
    setConfirmDeleteId(null);
    setStatusMessage(null);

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

  const extensionFileNodes = useMemo<VirtualExtensionNode[]>(() => {
    return extensions.map(ext => {
      const jsonText = JSON.stringify(ext, null, 2);
      const classificationInfo = classifyExtensionAsEditableAppFile(ext.name);
      return {
        id: ext.id,
        name: `${ext.name}.ext.json`,
        path: `${SYSTEM_EXTENSIONS_INNER_FOLDER_PATH}/${ext.id}`,
        parentPath: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
        kind: 'file',
        classification: classificationInfo.classification,
        mimeType: classificationInfo.mimeType,
        sizeBytes: utf8Size(jsonText),
        updatedAt: ext.lastUpdated || '',
        description: ext.description || ext.namePt || ext.name,
        extension: ext,
      };
    });
  }, [extensions]);

  const currentDirectoryNodes = useMemo<VirtualExtensionNode[]>(() => {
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
          description: 'Pasta principal do sistema contendo a pasta de extensões.',
        },
      ];
    }

    if (normalized === SYSTEM_ROOT_FOLDER_PATH) {
      return [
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

    return [];
  }, [currentPath, extensionFileNodes]);

  const filteredAndSortedNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = currentDirectoryNodes.filter(node => {
      if (node.kind === 'file' && categoryFilter !== 'all') {
        if (node.extension?.category !== categoryFilter) return false;
      }
      if (!q) return true;
      return (
        node.name.toLowerCase().includes(q) ||
        (node.extension?.namePt && node.extension.namePt.toLowerCase().includes(q)) ||
        node.classification.toLowerCase().includes(q) ||
        node.description.toLowerCase().includes(q)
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
  }, [currentDirectoryNodes, searchQuery, categoryFilter, sortField, sortDirection]);

  const selectedNode = useMemo(() => {
    if (!selectedPath) return null;
    return currentDirectoryNodes.find(n => n.path === selectedPath) || null;
  }, [currentDirectoryNodes, selectedPath]);

  useEffect(() => {
    if (selectedNode?.kind === 'file' && selectedNode.extension) {
      setEditorText(JSON.stringify(selectedNode.extension, null, 2));
      setEditorDirty(false);
      setStatusMessage(null);
      setConfirmDeleteId(null);
    } else {
      setEditorText('');
      setEditorDirty(false);
    }
  }, [selectedNode]);

  const breadcrumbSegments = useMemo(() => {
    const parts = normalizeExplorerPath(currentPath).split('/').filter(Boolean);
    return parts.map((part, idx) => {
      const segPath = parts.slice(0, idx + 1).join('/');
      const label =
        segPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
          ? 'extensões'
          : segPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
          ? 'Pasta das extensões'
          : part;
      return { label, path: segPath };
    });
  }, [currentPath]);

  const editorValidation = useMemo(() => {
    if (!selectedNode || selectedNode.kind !== 'file') return null;
    return parseAndValidateJsonObjectText(editorText);
  }, [editorText, selectedNode]);

  const handleSortHeaderClick = (field: ExplorerSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleFormatJson = () => {
    const check = parseAndValidateJsonObjectText(editorText);
    if (!check.valid || !check.data) {
      setStatusMessage({
        type: 'error',
        text: check.error || 'JSON inválido para formatação.',
      });
      return;
    }
    setEditorText(JSON.stringify(check.data, null, 2));
    setEditorDirty(true);
    setStatusMessage(null);
  };

  const handleSaveEditableApplication = async () => {
    if (!selectedNode?.extension || !canManageExtensions) return;
    const check = parseAndValidateJsonObjectText(editorText);
    if (!check.valid || !check.data) {
      setStatusMessage({
        type: 'error',
        text: check.error || 'JSON inválido.',
      });
      return;
    }

    const updatedPayload: WikiExtension = {
      ...selectedNode.extension,
      ...(check.data as Partial<WikiExtension>),
      id: selectedNode.extension.id,
      lastUpdated: new Date().toISOString().split('T')[0],
    };

    setSavingJson(true);
    setStatusMessage(null);
    try {
      await onSaveExtensionJson(updatedPayload);
      setEditorDirty(false);
      setStatusMessage({
        type: 'success',
        text: `Aplicação editável "${updatedPayload.name}" salva com sucesso no Firebase.`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Erro ao salvar extensão.',
      });
    } finally {
      setSavingJson(false);
    }
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(currentPath ? `/${currentPath}` : '/');
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(editorText);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Ignore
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
      } else if (selectedNode.extension && canManageExtensions) {
        onOpenEditModal(selectedNode.extension);
      }
    }
  };

  const folderCount = filteredAndSortedNodes.filter(n => n.kind === 'folder').length;
  const appFileCount = filteredAndSortedNodes.filter(n => n.kind === 'file').length;

  return (
    <section
      data-testid="extensions-file-explorer"
      onKeyDown={handleKeyDown}
      tabIndex={0}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs outline-none"
    >
      {/* OS Window Titlebar */}
      <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Navegador de Arquivos do Sistema · Extensões
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              Hierarquia: sistema / extensões / Pasta das extensões · Tipo: Arquivo de aplicação editável
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManageExtensions && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Aplicação</span>
            </button>
          )}
        </div>
      </div>

      {/* OS Navigation & Address Toolbar */}
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleGoBack}
            disabled={!canGoBack}
            aria-label="Voltar pasta"
            title="Voltar"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoForward}
            disabled={!canGoForward}
            aria-label="Avançar pasta"
            title="Avançar"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoUp}
            disabled={!canGoUp}
            aria-label="Subir um nível"
            title="Subir um nível (Backspace)"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRefreshFromCloud}
            aria-label="Atualizar diretório"
            title="Recarregar do Firebase"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* OS Address / Breadcrumb Bar */}
        <div className="flex-1 min-w-[230px] flex items-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded px-2.5 py-1 text-xs">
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
                aria-label="Caminho no sistema"
                value={pathBarDraft}
                onChange={e => setPathBarDraft(e.target.value)}
                autoFocus
                className="w-full font-mono text-xs bg-transparent text-slate-900 dark:text-slate-100 outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 bg-blue-600 text-white rounded text-[11px] font-medium cursor-pointer shrink-0"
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
                data-testid="extensions-explorer-breadcrumb"
                className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-mono"
              >
                <UnifiedRootNavButton
                  onSelectLocalRoot={() => navigateToFolder('')}
                  localRootLabel="Raiz das Extensões"
                  className={`px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    currentPath === ''
                      ? 'font-semibold text-blue-700 dark:text-blue-400'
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

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingPathBar(true)}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Caminho
                </button>
                <button
                  type="button"
                  onClick={handleCopyPath}
                  title="Copiar caminho"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {copiedPath ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Filter & Search */}
        {currentPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH && (
          <select
            aria-label="Filtrar categoria de extensão"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="px-2 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 outline-none"
          >
            <option value="all">Todas Categorias</option>
            <option value="parser">Parser & AST</option>
            <option value="ui">Interface & UI</option>
            <option value="search">Busca & Taxonomia</option>
            <option value="security">Segurança & RBAC</option>
            <option value="infra">Infraestrutura</option>
            <option value="media">Mídia & Exportação</option>
            <option value="engagement">Engajamento</option>
          </select>
        )}

        <div className="relative w-full sm:w-52">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar aplicações ou pastas..."
            aria-label="Filtrar extensões no explorador"
            className="w-full pl-8 pr-6 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 outline-none focus:border-blue-600"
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

        {/* View Toggle */}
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
            <span>Lista</span>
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
            <span>Ícones</span>
          </button>
        </div>
      </div>

      {/* 3-Pane OS File Browser Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[520px]">
        {/* Left Directory Tree Sidebar */}
        <aside
          aria-label="Árvore de diretórios do sistema"
          className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1.5"
        >
          <button
            type="button"
            onClick={() => navigateToFolder('')}
            className={`w-full px-2 py-1.5 rounded text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
              currentPath === ''
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span>Meu Sistema (/)</span>
          </button>

          {/* sistema (Pasta principal) */}
          <div className="pl-2 space-y-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSidebarSystemExpanded(prev => !prev)}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Expandir pasta sistema"
              >
                {sidebarSystemExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_ROOT_FOLDER_PATH)}
                className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer ${
                  currentPath === SYSTEM_ROOT_FOLDER_PATH
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 font-medium'
                }`}
              >
                {currentPath.startsWith(SYSTEM_ROOT_FOLDER_PATH) ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span className="font-mono">sistema</span>
              </button>
            </div>

            {sidebarSystemExpanded && (
              <div className="pl-4 border-l border-slate-200 dark:border-slate-800 ml-2 space-y-1">
                {/* extensões (Pasta de extensões dentro de sistema) */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSidebarExtParentExpanded(prev => !prev)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Expandir pasta extensões"
                  >
                    {sidebarExtParentExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH)}
                    className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer ${
                      currentPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {currentPath.startsWith(SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) ? (
                      <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <span className="font-mono">extensões</span>
                  </button>
                </div>

                {sidebarExtParentExpanded && (
                  <div className="pl-5 border-l border-slate-200 dark:border-slate-800 ml-2 space-y-0.5">
                    {/* Pasta das extensões (dentro da pasta de extensões) */}
                    <button
                      type="button"
                      onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_INNER_FOLDER_PATH)}
                      className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer ${
                        currentPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate flex-1">Pasta das extensões</span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        {extensions.length}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Center Directory Viewport */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-w-0 bg-white dark:bg-slate-900">
          {filteredAndSortedNodes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <FolderOpen className="w-9 h-9 text-slate-300 dark:text-slate-600" />
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Nenhuma aplicação ou pasta encontrada
              </div>
            </div>
          ) : viewMode === 'details' ? (
            <div className="flex-1 overflow-x-auto overflow-y-auto max-h-[580px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 px-3 font-semibold">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('name')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer flex items-center gap-1"
                      >
                        <span>Nome</span>
                        {sortField === 'name' && <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>}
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
                        {sortField === 'size' && <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredAndSortedNodes.map(node => {
                    const isSelected = selectedPath === node.path;
                    const isFolder = node.kind === 'folder';

                    return (
                      <tr
                        key={node.path}
                        data-testid={`ext-explorer-row-${node.id}`}
                        onClick={() => setSelectedPath(node.path)}
                        onDoubleClick={() => {
                          if (isFolder) {
                            navigateToFolder(node.path);
                          } else if (node.extension && canManageExtensions) {
                            onOpenEditModal(node.extension);
                          }
                        }}
                        className={`cursor-pointer transition-colors select-none ${
                          isSelected
                            ? 'bg-indigo-50/90 dark:bg-indigo-950/50 text-slate-900 dark:text-slate-100'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <td className="py-2 px-3 min-w-0 max-w-[230px]">
                          <div className="flex items-center gap-2 min-w-0">
                            {isFolder ? (
                              <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                            ) : (
                              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                            <span className="font-mono font-medium truncate">
                              {node.name}
                            </span>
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
                        <td className="py-2 px-2.5 whitespace-nowrap text-[11px] text-slate-600 dark:text-slate-300">
                          {node.classification}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {isFolder ? 'Diretório' : formatExplorerBytes(node.sizeBytes)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 overflow-y-auto max-h-[580px] content-start">
              {filteredAndSortedNodes.map(node => {
                const isSelected = selectedPath === node.path;
                const isFolder = node.kind === 'folder';

                return (
                  <div
                    key={node.path}
                    data-testid={`ext-explorer-grid-${node.id}`}
                    onClick={() => setSelectedPath(node.path)}
                    onDoubleClick={() => {
                      if (isFolder) {
                        navigateToFolder(node.path);
                      } else if (node.extension && canManageExtensions) {
                        onOpenEditModal(node.extension);
                      }
                    }}
                    className={`p-3 rounded border text-center cursor-pointer transition-colors select-none flex flex-col items-center gap-1.5 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-600'
                        : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {isFolder ? (
                      <Folder className="w-8 h-8 text-amber-500" />
                    ) : (
                      <Package className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                    )}
                    <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate w-full">
                      {node.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {isFolder
                        ? node.classification
                        : `${node.classification} · ${formatExplorerBytes(node.sizeBytes)}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Pane: Editable Application Inspector */}
        <div
          data-testid="extensions-explorer-inspector"
          className="lg:col-span-4 bg-slate-50/40 dark:bg-slate-950/40 p-4 flex flex-col gap-3 min-w-0"
        >
          {statusMessage && (
            <div
              className={`p-2.5 rounded border text-xs flex items-start gap-2 ${
                statusMessage.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {selectedNode?.kind === 'file' && selectedNode.extension ? (
            <div className="flex-1 flex flex-col gap-3 min-w-0">
              <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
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
                  <button
                    type="button"
                    onClick={() => onToggleExtension(selectedNode.extension!.id)}
                    disabled={!canManageExtensions}
                    className="text-xs flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                    title={selectedNode.extension.enabled ? 'Desativar aplicação' : 'Ativar aplicação'}
                  >
                    {selectedNode.extension.enabled ? (
                      <>
                        <ToggleRight className="w-5 h-5 text-emerald-600" />
                        <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                          Ativa
                        </span>
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="w-5 h-5 text-slate-400" />
                        <span className="text-[11px] font-medium text-slate-500">
                          Inativa
                        </span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 text-[11px]">
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Versão</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {selectedNode.extension.version}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Tamanho</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                      {formatExplorerBytes(selectedNode.sizeBytes)}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Atualizado</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {formatExplorerTimestamp(selectedNode.updatedAt)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Application Actions */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onOpenEditModal(selectedNode.extension!)}
                  disabled={!canManageExtensions}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/50 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Editar Metadados</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenConfigModal(selectedNode.extension!)}
                  disabled={!canManageExtensions}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Settings className="w-3 h-3" />
                  <span>Parâmetros ({selectedNode.extension.config?.length || 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTestModal(selectedNode.extension!)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 flex items-center gap-1 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                  <span>Testar</span>
                </button>
              </div>

              {/* Inline JSON Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleFormatJson}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Formatar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedJson ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedJson ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => exportTextFileDownload(selectedNode.name, editorText)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Baixar .ext.json</span>
                </button>
              </div>

              {/* Editable Application Source Editor */}
              <textarea
                data-testid="extensions-explorer-editor"
                value={editorText}
                readOnly={!canManageExtensions}
                onChange={e => {
                  setEditorText(e.target.value);
                  setEditorDirty(true);
                }}
                spellCheck={false}
                className="flex-1 min-h-[220px] w-full p-2.5 font-mono text-[11px] leading-relaxed bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-600 resize-y"
              />

              {editorValidation && !editorValidation.valid && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 font-mono">
                  {editorValidation.error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  {!DEFAULT_EXTENSIONS.some(d => d.id === selectedNode.extension!.id) &&
                    canManageExtensions && (
                      confirmDeleteId === selectedNode.extension.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCustomExtension(selectedNode.extension!);
                              setSelectedPath(null);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-slate-500 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(selectedNode.extension!.id)}
                          className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Excluir</span>
                        </button>
                      )
                    )}
                </div>

                {canManageExtensions ? (
                  <button
                    type="button"
                    onClick={handleSaveEditableApplication}
                    disabled={
                      savingJson ||
                      !editorDirty ||
                      Boolean(editorValidation && !editorValidation.valid)
                    }
                    className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingJson ? 'Salvando...' : 'Salvar Aplicação'}</span>
                  </button>
                ) : (
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Somente Burocrata edita</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                  <FolderOpen className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {selectedNode?.name ||
                        (currentPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
                          ? 'Pasta das extensões'
                          : currentPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
                          ? 'extensões'
                          : currentPath || 'Meu Sistema (/)')}
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Classificação: Pasta do Sistema
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {selectedNode?.description ||
                    'Navegue pela estrutura sistema > extensões > Pasta das extensões. Cada extensão é classificada como Arquivo de aplicação editável, permitindo inspeção, configuração e salvamento direto no Firebase.'}
                </p>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Pastas visíveis</div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {folderCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Aplicações editáveis</div>
                    <div className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300">
                      {appFileCount}
                    </div>
                  </div>
                </div>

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
                  Estrutura de Diretórios
                </div>
                <div>• Pasta Principal → <span className="font-mono text-slate-800 dark:text-slate-200">sistema</span></div>
                <div>• Pasta de Extensões → <span className="font-mono text-slate-800 dark:text-slate-200">sistema/extensões</span></div>
                <div>• Pasta das Extensões → <span className="font-mono text-slate-800 dark:text-slate-200">sistema/extensões/Pasta das extensões</span></div>
                <div>• Extensões → <span className="font-mono text-indigo-700 dark:text-indigo-300">Arquivo de aplicação editável</span></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Status Bar */}
      <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {folderCount} pasta(s) · {appFileCount} arquivo(s) de aplicação editável
          {selectedNode ? ` · Selecionado: ${selectedNode.name} (${selectedNode.classification})` : ''}
        </div>
        <div>/sistema/extensões/Pasta das extensões</div>
      </div>
    </section>
  );
};

export default ExtensionsFileExplorer;

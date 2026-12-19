import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  ExternalLink,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List as ListIcon,
  Lock,
  Package,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { UserSession } from '../../types';
import { auth, FIRESTORE_DATABASE_ID, hasBureaucratPrivileges, loginWithGoogle } from '../../firebase';
import {
  CATEGORY_GROUP_LABELS,
  classifyJsonAsTextFile,
  deleteTextFileDocumentFromFirestore,
  ExplorerCategoryGroup,
  ExplorerEntry,
  ExplorerSortDirection,
  ExplorerSortField,
  exportTextFileDownload,
  formatExplorerBytes,
  formatExplorerTimestamp,
  getCollectionPolicy,
  getRootCollectionFolders,
  isCollectionFolderPath,
  listFirestoreDirectory,
  normalizeDocumentId,
  normalizeExplorerPath,
  parseAndValidateJsonObjectText,
  parseStructuredFirestoreError,
  saveTextFileDocumentToFirestore,
  sortExplorerEntries,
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

interface FirebaseFileExplorerProps {
  currentUser: UserSession | null;
  onNavigateArticle?: (slug: string) => void;
  onDatabaseMutated?: () => void;
}

type ViewMode = 'details' | 'grid';

const CATEGORY_ORDER: ExplorerCategoryGroup[] = [
  'nucleo',
  'usuarios',
  'governanca',
  'sistema',
];

export const FirebaseFileExplorer: React.FC<FirebaseFileExplorerProps> = ({
  currentUser,
  onNavigateArticle,
  onDatabaseMutated,
}) => {
  const [currentPath, setCurrentPath] = useState<string>('');
  const [historyStack, setHistoryStack] = useState<string[]>(['']);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [entries, setEntries] = useState<ExplorerEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [limitCount, setLimitCount] = useState<number>(100);
  const [customFolders, setCustomFolders] = useState<string[]>([]);

  const [selectedEntryPath, setSelectedEntryPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortDirection, setSortDirection] = useState<ExplorerSortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sidebar tree state
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    nucleo: true,
    usuarios: true,
    governanca: false,
    sistema: false,
  });
  const [cachedSubFoldersByDoc, setCachedSubFoldersByDoc] = useState<
    Record<string, { docId: string; subcollections: string[] }[]>
  >({});

  // Address bar jump & New Folder state
  const [editingPathBar, setEditingPathBar] = useState<boolean>(false);
  const [pathBarDraft, setPathBarDraft] = useState<string>('/');
  const [showNewFolderForm, setShowNewFolderForm] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');

  // Right-pane Text File Editor / Creation state
  const [isCreatingNewFile, setIsCreatingNewFile] = useState<boolean>(false);
  const [newFileIdInput, setNewFileIdInput] = useState<string>('');
  const [editorText, setEditorText] = useState<string>('');
  const [editorDirty, setEditorDirty] = useState<boolean>(false);
  const [savingFile, setSavingFile] = useState<boolean>(false);
  const [deletingFile, setDeletingFile] = useState<boolean>(false);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState<boolean>(false);
  const [copiedText, setCopiedText] = useState<boolean>(false);

  const canManageDatabase =
    hasBureaucratPrivileges(currentUser, auth.currentUser?.email) ||
    currentUser?.role === 'sysop' ||
    currentUser?.role === 'bureaucrat';

  const latestLoadTokenRef = useRef<number>(0);

  const loadDirectory = useCallback(
    async (targetPath: string, customList?: string[], customLimit?: number) => {
      const normalized = normalizeExplorerPath(targetPath);
      const token = ++latestLoadTokenRef.current;
      setLoading(true);
      setLoadError(null);

      try {
        const result = await listFirestoreDirectory(normalized, {
          limitCount: customLimit ?? limitCount,
          customFolders: customList ?? customFolders,
        });

        if (token !== latestLoadTokenRef.current) return;
        setEntries(result);

        // Cache docs that expose subcollections for the left OS folder tree
        if (normalized && !normalized.includes('/')) {
          const docsWithSubs = result
            .filter(item => item.kind === 'file' && item.subcollections && item.subcollections.length > 0)
            .map(item => ({
              docId: item.id,
              subcollections: item.subcollections || [],
            }));
          if (docsWithSubs.length > 0) {
            setCachedSubFoldersByDoc(prev => ({
              ...prev,
              [normalized]: docsWithSubs,
            }));
          }
        }
      } catch (err) {
        if (token !== latestLoadTokenRef.current) return;
        setEntries([]);
        setLoadError(parseStructuredFirestoreError(err));
      } finally {
        if (token === latestLoadTokenRef.current) {
          setLoading(false);
        }
      }
    },
    [customFolders, limitCount]
  );

  useEffect(() => {
    loadDirectory(currentPath);
  }, [currentPath, loadDirectory]);

  const navigateToFolder = useCallback(
    (rawTargetPath: string, options?: { pushHistory?: boolean }) => {
      const normalized = normalizeExplorerPath(rawTargetPath);
      const pushHistory = options?.pushHistory !== false;

      setCurrentPath(normalized);
      setPathBarDraft(normalized ? `/${normalized}` : '/');
      setEditingPathBar(false);
      setSelectedEntryPath(null);
      setIsCreatingNewFile(false);
      setConfirmDeletePath(null);
      setActionError(null);
      setActionSuccess(null);

      if (pushHistory) {
        setHistoryStack(prev => {
          const sliced = prev.slice(0, historyIndex + 1);
          if (sliced[sliced.length - 1] === normalized) return sliced;
          const next = [...sliced, normalized];
          setHistoryIndex(next.length - 1);
          return next;
        });
      }
    },
    [historyIndex]
  );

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

  const allRootFolders = useMemo(
    () => getRootCollectionFolders(customFolders),
    [customFolders]
  );

  const filteredAndSortedEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? entries.filter(
          e =>
            e.name.toLowerCase().includes(q) ||
            e.id.toLowerCase().includes(q) ||
            e.classification.toLowerCase().includes(q) ||
            (e.description && e.description.toLowerCase().includes(q))
        )
      : entries;

    return sortExplorerEntries(filtered, sortField, sortDirection);
  }, [entries, searchQuery, sortField, sortDirection]);

  const selectedEntry = useMemo(
    () => entries.find(e => e.path === selectedEntryPath) || null,
    [entries, selectedEntryPath]
  );

  // Sync editor when user selects a different file
  useEffect(() => {
    if (isCreatingNewFile) return;
    if (selectedEntry && selectedEntry.kind === 'file') {
      setEditorText(selectedEntry.textContent || '{}');
      setEditorDirty(false);
      setConfirmDeletePath(null);
      setActionError(null);
    } else if (!selectedEntry) {
      setEditorText('');
      setEditorDirty(false);
    }
  }, [selectedEntry, isCreatingNewFile]);

  const folderCount = useMemo(
    () => filteredAndSortedEntries.filter(e => e.kind === 'folder').length,
    [filteredAndSortedEntries]
  );
  const fileCount = useMemo(
    () => filteredAndSortedEntries.filter(e => e.kind === 'file').length,
    [filteredAndSortedEntries]
  );

  const breadcrumbSegments = useMemo(() => {
    const parts = normalizeExplorerPath(currentPath).split('/').filter(Boolean);
    return parts.map((segment, idx) => {
      const segPath = parts.slice(0, idx + 1).join('/');
      let displayLabel = segment;
      if (segPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) {
        displayLabel = 'extensões';
      } else if (segPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
        displayLabel = 'Pasta das extensões';
      } else if (segPath === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) {
        displayLabel = 'Verificadores de Bots';
      } else if (segPath === SYSTEM_VPN_TELEMETRY_FOLDER_PATH) {
        displayLabel = 'Verificador de VPN, Proxies e Auditoria Telemática';
      } else if (segPath === SYSTEM_ADMIN_FOLDER_PATH) {
        displayLabel = 'administração';
      } else if (segPath === SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH) {
        displayLabel = 'Conselho de Arbitragem (ArbCom)';
      } else if (segPath === SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH) {
        displayLabel = 'Gestão de Verificação de Contas & Correlação Automática';
      } else if (segPath === SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH) {
        displayLabel = 'Avaliação de Desbloqueio (Revisão de Sanções)';
      } else if (segPath === SYSTEM_ADMIN_LGPD_FOLDER_PATH) {
        displayLabel = 'Central de Solicitações de Exclusão (LGPD / Oversight)';
      } else if (segPath === SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH) {
        displayLabel = 'Contato de Emergência & Plantão 24/7';
      }
      return {
        label: displayLabel,
        path: segPath,
      };
    });
  }, [currentPath]);

  const currentFolderPolicy = useMemo(
    () => (currentPath ? getCollectionPolicy(currentPath) : null),
    [currentPath]
  );

  const editorValidation = useMemo(() => {
    if (!isCreatingNewFile && selectedEntry?.kind !== 'file') return null;
    return parseAndValidateJsonObjectText(editorText);
  }, [editorText, isCreatingNewFile, selectedEntry]);

  const handleSortHeaderClick = (field: ExplorerSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleCreateCustomFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeExplorerPath(newFolderName);
    if (!cleaned) return;
    if (!customFolders.includes(cleaned)) {
      setCustomFolders(prev => [...prev, cleaned]);
    }
    setNewFolderName('');
    setShowNewFolderForm(false);
    navigateToFolder(cleaned);
  };

  const handleStartNewTextFile = () => {
    if (!currentPath || !isCollectionFolderPath(currentPath)) {
      setActionError('Abra uma pasta de coleção antes de criar um novo arquivo texto (.json).');
      return;
    }
    setIsCreatingNewFile(true);
    setSelectedEntryPath(null);
    setNewFileIdInput('');
    setEditorText(
      JSON.stringify(
        {
          id: 'novo_registro',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      )
    );
    setEditorDirty(true);
    setActionError(null);
    setActionSuccess(null);
  };

  const handleFormatEditorJson = () => {
    const check = parseAndValidateJsonObjectText(editorText);
    if (!check.valid || !check.data) {
      setActionError(check.error || 'JSON inválido para formatação.');
      return;
    }
    setEditorText(JSON.stringify(check.data, null, 2));
    setEditorDirty(true);
    setActionError(null);
  };

  const handleSaveTextFile = async () => {
    const targetFolder = isCreatingNewFile
      ? currentPath
      : selectedEntry?.parentPath || currentPath;
    const targetDocId = isCreatingNewFile
      ? normalizeDocumentId(newFileIdInput)
      : selectedEntry?.id || '';

    if (!targetDocId) {
      setActionError('Informe um nome válido para o arquivo texto (ex.: config_custom.json).');
      return;
    }

    setSavingFile(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const savedEntry = await saveTextFileDocumentToFirestore(
        targetFolder,
        targetDocId,
        editorText,
        { isNew: isCreatingNewFile }
      );
      setIsCreatingNewFile(false);
      setEditorDirty(false);
      setActionSuccess(
        `Arquivo texto "${savedEntry.name}" salvo com sucesso em /${targetFolder}.`
      );
      await loadDirectory(currentPath);
      setSelectedEntryPath(savedEntry.path);
      onDatabaseMutated?.();
    } catch (err) {
      setActionError(parseStructuredFirestoreError(err));
    } finally {
      setSavingFile(false);
    }
  };

  const handleDeleteTextFile = async (entry: ExplorerEntry) => {
    setDeletingFile(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      await deleteTextFileDocumentFromFirestore(entry.path);
      setConfirmDeletePath(null);
      setSelectedEntryPath(null);
      setActionSuccess(`Arquivo texto "${entry.name}" removido de /${entry.parentPath}.`);
      await loadDirectory(currentPath);
      onDatabaseMutated?.();
    } catch (err) {
      setActionError(parseStructuredFirestoreError(err));
    } finally {
      setDeletingFile(false);
    }
  };

  const handleCopyPath = async () => {
    try {
      await navigator.clipboard.writeText(currentPath ? `/${currentPath}` : '/');
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyTextContent = async () => {
    try {
      await navigator.clipboard.writeText(editorText);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleEntryClick = (entry: ExplorerEntry) => {
    setIsCreatingNewFile(false);
    setSelectedEntryPath(entry.path);
    setConfirmDeletePath(null);
    setActionError(null);
  };

  const handleEntryDoubleClick = (entry: ExplorerEntry) => {
    if (entry.kind === 'folder') {
      navigateToFolder(entry.path);
    } else {
      handleEntryClick(entry);
    }
  };

  const handleExplorerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select') return;

    if (e.key === 'Backspace' && canGoUp) {
      e.preventDefault();
      handleGoUp();
    } else if (e.key === 'Enter' && selectedEntry?.kind === 'folder') {
      e.preventDefault();
      navigateToFolder(selectedEntry.path);
    }
  };

  const selectedFileClassification = useMemo(
    () =>
      selectedEntry?.kind === 'file'
        ? classifyJsonAsTextFile(selectedEntry.mimeType || selectedEntry.name)
        : classifyJsonAsTextFile('.json'),
    [selectedEntry]
  );

  return (
    <section
      data-testid="firebase-file-explorer"
      onKeyDown={handleExplorerKeyDown}
      tabIndex={0}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs outline-none"
    >
      {/* OS Window Titlebar */}
      <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Navegador de Arquivos do Banco de Dados Firebase
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              Pastas = Coleções · JSON = Arquivo texto · Extensões = Arquivo de aplicação editável · Bots / VPN & Telemetria = Aplicativo executável ({FIRESTORE_DATABASE_ID})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 whitespace-nowrap">
            <span>Limite/pasta:</span>
            <select
              aria-label="Limite de documentos por pasta"
              value={limitCount}
              onChange={e => setLimitCount(Number(e.target.value))}
              className="px-2 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-700 dark:text-slate-200 outline-none"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </label>

          {!auth.currentUser && (
            <button
              type="button"
              onClick={() => loginWithGoogle().catch(() => {})}
              className="px-2.5 py-1 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Entrar com Google
            </button>
          )}
        </div>
      </div>

      {/* OS Navigation & Action Toolbar */}
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        {/* Back / Forward / Up / Refresh */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleGoBack}
            disabled={!canGoBack}
            title="Voltar"
            aria-label="Voltar pasta"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoForward}
            disabled={!canGoForward}
            title="Avançar"
            aria-label="Avançar pasta"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoUp}
            disabled={!canGoUp}
            title="Um nível acima (Backspace)"
            aria-label="Subir um nível"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => loadDirectory(currentPath)}
            disabled={loading}
            title="Atualizar diretório"
            aria-label="Atualizar diretório"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Interactive OS Breadcrumb / Path Address Bar */}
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
                aria-label="Digitar caminho da coleção ou subpasta"
                value={pathBarDraft}
                onChange={e => setPathBarDraft(e.target.value)}
                placeholder="/articles ou /pages/id/versions"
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
                data-testid="explorer-breadcrumb"
                className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-mono"
              >
                <button
                  type="button"
                  onClick={() => navigateToFolder('')}
                  className={`px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1 ${
                    currentPath === ''
                      ? 'font-semibold text-blue-700 dark:text-blue-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <HardDrive className="w-3 h-3" />
                  <span>Firebase Cloud (/)</span>
                </button>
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
                  onClick={() => {
                    setPathBarDraft(currentPath ? `/${currentPath}` : '/');
                    setEditingPathBar(true);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Editar caminho manualmente"
                >
                  Caminho
                </button>
                <button
                  type="button"
                  onClick={handleCopyPath}
                  title="Copiar caminho atual"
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

        {/* Search input inside current folder */}
        <div className="relative w-full sm:w-56">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={
              currentPath
                ? 'Filtrar arquivos texto...'
                : 'Filtrar pastas (coleções)...'
            }
            aria-label="Filtrar pastas e arquivos"
            className="w-full pl-8 pr-7 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 outline-none focus:border-blue-600"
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

        {/* View Mode Switcher & Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded overflow-hidden bg-white dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('details')}
              title="Visualização em Detalhes (Lista)"
              aria-label="Modo Lista"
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
              title="Visualização em Ícones (Grade)"
              aria-label="Modo Ícones"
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

          <button
            type="button"
            onClick={() => setShowNewFolderForm(prev => !prev)}
            className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">Abrir Pasta</span>
          </button>

          {currentPath && isCollectionFolderPath(currentPath) && canManageDatabase && (
            <button
              type="button"
              data-testid="explorer-new-text-file-btn"
              onClick={handleStartNewTextFile}
              disabled={currentFolderPolicy ? !currentFolderPolicy.writable : false}
              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Novo Arquivo Texto</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Open/Pin Custom Collection Folder Bar */}
      {showNewFolderForm && (
        <form
          onSubmit={handleCreateCustomFolder}
          className="px-4 py-2.5 bg-amber-50/60 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center gap-2 text-xs"
        >
          <FolderPlus className="w-4 h-4 text-amber-600 shrink-0" />
          <span className="font-medium text-slate-700 dark:text-slate-200">
            Caminho da Pasta (Coleção ou Subcoleção Firestore):
          </span>
          <input
            type="text"
            value={newFolderName}
            onChange={e => setNewFolderName(e.target.value)}
            placeholder="Ex.: pages/pagina_inicial/versions ou custom_collection"
            className="flex-1 min-w-[220px] px-2.5 py-1 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-amber-600"
          />
          <button
            type="submit"
            className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-medium cursor-pointer"
          >
            Abrir Pasta
          </button>
          <button
            type="button"
            onClick={() => setShowNewFolderForm(false)}
            className="px-2 py-1 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            Cancelar
          </button>
        </form>
      )}

      {/* Main 3-Pane OS Explorer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* LEFT PANE: OS Directory Tree Sidebar */}
        <aside
          aria-label="Árvore de pastas do Firestore"
          className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 overflow-y-auto max-h-[600px] space-y-2"
        >
          <button
            type="button"
            onClick={() => navigateToFolder('')}
            className={`w-full px-2 py-1.5 rounded text-left text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
              currentPath === ''
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate flex-1">Todas as Pastas (Raiz /)</span>
            <span className="text-[10px] font-mono tabular-nums text-slate-400">
              {allRootFolders.length + 1}
            </span>
          </button>

          {/* Hierarquia Principal OS: sistema -> extensões -> Pasta das extensões */}
          <div className="space-y-0.5 border-b border-slate-200/80 dark:border-slate-800 pb-2">
            <button
              type="button"
              onClick={() => navigateToFolder(SYSTEM_ROOT_FOLDER_PATH)}
              className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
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
              <span className="font-mono truncate flex-1">sistema</span>
              <span className="text-[10px] text-slate-400">Principal</span>
            </button>

            <div className="pl-3 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH)}
                className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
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
                <span className="font-mono truncate flex-1">extensões</span>
              </button>

              <div className="pl-3 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
                <button
                  type="button"
                  onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_INNER_FOLDER_PATH)}
                  className={`w-full px-2 py-1 rounded text-left text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                    currentPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                  <span className="truncate flex-1">Pasta das extensões</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_BOT_VERIFIERS_FOLDER_PATH)}
                className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  currentPath === SYSTEM_BOT_VERIFIERS_FOLDER_PATH
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="font-mono truncate flex-1">Verificadores de Bots</span>
              </button>

              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_VPN_TELEMETRY_FOLDER_PATH)}
                className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  currentPath === SYSTEM_VPN_TELEMETRY_FOLDER_PATH ||
                  currentPath.startsWith(`${SYSTEM_VPN_TELEMETRY_FOLDER_PATH}/`)
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="font-mono truncate flex-1">Verificador de VPN, Proxies e Auditoria Telemática</span>
              </button>

              <button
                type="button"
                onClick={() => navigateToFolder(SYSTEM_ADMIN_FOLDER_PATH)}
                className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  currentPath === SYSTEM_ADMIN_FOLDER_PATH
                    ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                {currentPath.startsWith(SYSTEM_ADMIN_FOLDER_PATH) ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span className="font-mono truncate flex-1">administração</span>
              </button>

              <div className="pl-3 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3.5">
                {[
                  { path: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH, label: 'Conselho de Arbitragem (ArbCom)' },
                  { path: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH, label: 'Verificação de Contas & Correlação' },
                  { path: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH, label: 'Avaliação de Desbloqueio' },
                  { path: SYSTEM_ADMIN_LGPD_FOLDER_PATH, label: 'Exclusão (LGPD / Oversight)' },
                  { path: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH, label: 'Contato de Emergência 24/7' },
                ].map(sub => (
                  <button
                    key={sub.path}
                    type="button"
                    onClick={() => navigateToFolder(sub.path)}
                    className={`w-full px-2 py-1 rounded text-left text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                      currentPath === sub.path || currentPath.startsWith(`${sub.path}/`)
                        ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="truncate flex-1">{sub.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {CATEGORY_ORDER.map(cat => {
            const foldersInCat = allRootFolders.filter(f => f.category === cat);
            const isExpanded = expandedGroups[cat] ?? true;

            return (
              <div key={cat} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGroups(prev => ({ ...prev, [cat]: !isExpanded }))
                  }
                  className="w-full px-1.5 py-1 text-left text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 shrink-0" />
                  )}
                  <span className="truncate">{CATEGORY_GROUP_LABELS[cat]}</span>
                </button>

                {isExpanded && (
                  <div className="space-y-0.5 pl-2">
                    {foldersInCat.map(folder => {
                      const isActive =
                        currentPath === folder.path ||
                        currentPath.startsWith(`${folder.path}/`);
                      const docSubFolders = cachedSubFoldersByDoc[folder.path] || [];

                      return (
                        <div key={folder.path}>
                          <button
                            type="button"
                            onClick={() => navigateToFolder(folder.path)}
                            className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            {isActive ? (
                              <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            ) : (
                              <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                            <span className="font-mono truncate flex-1">{folder.name}</span>
                            {folder.policy.restrictedList && (
                              <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                            )}
                          </button>

                          {isActive && docSubFolders.length > 0 && (
                            <div className="pl-4 mt-0.5 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
                              {docSubFolders.slice(0, 10).map(docItem =>
                                docItem.subcollections.map(subName => {
                                  const subPath = `${folder.path}/${docItem.docId}/${subName}`;
                                  const subActive = currentPath === subPath;
                                  return (
                                    <button
                                      key={subPath}
                                      type="button"
                                      onClick={() => navigateToFolder(subPath)}
                                      className={`w-full px-2 py-0.5 rounded text-left text-[11px] font-mono flex items-center gap-1.5 cursor-pointer ${
                                        subActive
                                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                                      }`}
                                      title={`Subpasta /${subPath}`}
                                    >
                                      <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                                      <span className="truncate">
                                        {docItem.docId}/{subName}
                                      </span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </aside>

        {/* CENTER PANE: OS Folder Contents (Pasta / Arquivo texto) */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-w-0 bg-white dark:bg-slate-900">
          {loadError && (
            <div className="m-3 p-3 rounded border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="font-semibold">Erro ao listar pasta /{currentPath}</div>
                <div className="break-words opacity-90">{loadError}</div>
              </div>
            </div>
          )}

          {loading ? (
            <div className="p-4 space-y-2.5 flex-1">
              {[0, 1, 2, 3, 4, 5].map(idx => (
                <div
                  key={idx}
                  className="h-9 rounded bg-slate-100 dark:bg-slate-800/70 animate-pulse"
                />
              ))}
            </div>
          ) : filteredAndSortedEntries.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <FolderOpen className="w-9 h-9 text-slate-300 dark:text-slate-600" />
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Pasta vazia ou sem resultados
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs">
                {currentPath === 'user_totp_secrets'
                  ? 'Por segurança das regras do Firestore, a pasta /user_totp_secrets bloqueia listagem global e exibe apenas o arquivo texto do seu próprio UID autenticado.'
                  : searchQuery
                  ? `Nenhum item corresponde ao filtro "${searchQuery}".`
                  : 'Nenhum documento encontrado nesta pasta do Firestore.'}
              </p>
            </div>
          ) : viewMode === 'details' ? (
            <div className="flex-1 overflow-x-auto overflow-y-auto max-h-[600px]">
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
                        <span>Tipo</span>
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
                    <th className="py-2 px-3 font-semibold text-right whitespace-nowrap hidden sm:table-cell">
                      <button
                        type="button"
                        onClick={() => handleSortHeaderClick('updatedAt')}
                        className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer ml-auto flex items-center gap-1"
                      >
                        <span>Modificado</span>
                        {sortField === 'updatedAt' && (
                          <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>
                        )}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredAndSortedEntries.map(entry => {
                    const isSelected = selectedEntryPath === entry.path;
                    const isFolder = entry.kind === 'folder';
                    const isEditableApp = entry.classification === 'Arquivo de aplicação editável';
                    const isBotExec = entry.classification === 'Aplicativo executável';

                    return (
                      <tr
                        key={entry.path}
                        data-testid={`explorer-row-${entry.id}`}
                        onClick={() => handleEntryClick(entry)}
                        onDoubleClick={() => handleEntryDoubleClick(entry)}
                        className={`cursor-pointer transition-colors select-none ${
                          isSelected
                            ? 'bg-blue-50/90 dark:bg-blue-950/50 text-slate-900 dark:text-slate-100'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <td className="py-2 px-3 min-w-0 max-w-[230px]">
                          <div className="flex items-center gap-2 min-w-0">
                            {isFolder ? (
                              <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                            ) : isBotExec ? (
                              <Terminal className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            ) : isEditableApp ? (
                              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            ) : (
                              <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                            <span className="font-mono font-medium truncate">
                              {entry.name}
                            </span>
                            {isFolder && (
                              <button
                                type="button"
                                onClick={ev => {
                                  ev.stopPropagation();
                                  navigateToFolder(entry.path);
                                }}
                                title="Abrir pasta"
                                className="ml-auto text-[10px] text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                              >
                                Abrir
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap font-sans text-[11px] text-slate-600 dark:text-slate-300">
                          {entry.classification}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {isFolder
                            ? entry.subcollections?.length
                              ? `${entry.subcollections.length} subpasta(s)`
                              : 'Coleção'
                            : formatExplorerBytes(entry.sizeBytes)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {isFolder
                            ? '—'
                            : formatExplorerTimestamp(entry.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 overflow-y-auto max-h-[600px] content-start">
              {filteredAndSortedEntries.map(entry => {
                const isSelected = selectedEntryPath === entry.path;
                const isFolder = entry.kind === 'folder';
                const isEditableApp = entry.classification === 'Arquivo de aplicação editável';
                const isBotExec = entry.classification === 'Aplicativo executável';

                return (
                  <div
                    key={entry.path}
                    data-testid={`explorer-grid-${entry.id}`}
                    onClick={() => handleEntryClick(entry)}
                    onDoubleClick={() => handleEntryDoubleClick(entry)}
                    className={`p-3 rounded border text-center cursor-pointer transition-colors select-none flex flex-col items-center gap-1.5 ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-600'
                        : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {isFolder ? (
                      <Folder className="w-8 h-8 text-amber-500" />
                    ) : isBotExec ? (
                      <Terminal className="w-8 h-8 text-emerald-700 dark:text-emerald-400" />
                    ) : isEditableApp ? (
                      <Package className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <FileText className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
                    )}
                    <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate w-full">
                      {entry.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {isFolder
                        ? entry.classification
                        : `${entry.classification} · ${formatExplorerBytes(entry.sizeBytes)}`}
                    </div>
                    {isFolder && (
                      <button
                        type="button"
                        onClick={ev => {
                          ev.stopPropagation();
                          navigateToFolder(entry.path);
                        }}
                        className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Abrir pasta
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT PANE: OS Inspector & Text File Editor */}
        <div
          data-testid="explorer-inspector-pane"
          className="lg:col-span-4 bg-slate-50/40 dark:bg-slate-950/40 p-4 flex flex-col gap-3 min-w-0"
        >
          {actionSuccess && (
            <div className="p-2.5 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{actionSuccess}</span>
            </div>
          )}

          {actionError && (
            <div className="p-2.5 rounded border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span className="break-words">{actionError}</span>
            </div>
          )}

          {isCreatingNewFile ? (
            <div className="flex-1 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Novo Arquivo Texto (JSON)
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Pasta: /{currentPath} · Tipo: Arquivo texto (text/plain)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreatingNewFile(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Nome do arquivo (ID do documento)
                </label>
                <input
                  type="text"
                  data-testid="new-text-file-id-input"
                  value={newFileIdInput}
                  onChange={e => setNewFileIdInput(e.target.value)}
                  placeholder="exemplo_registro.json"
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  Conteúdo Texto (JSON)
                </span>
                <button
                  type="button"
                  onClick={handleFormatEditorJson}
                  className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Formatar</span>
                </button>
              </div>

              <textarea
                value={editorText}
                onChange={e => {
                  setEditorText(e.target.value);
                  setEditorDirty(true);
                }}
                spellCheck={false}
                className="flex-1 min-h-[260px] w-full p-2.5 font-mono text-[11px] leading-relaxed bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600 resize-y"
              />

              {editorValidation && !editorValidation.valid && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 font-mono">
                  {editorValidation.error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingNewFile(false)}
                  className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveTextFile}
                  disabled={savingFile || Boolean(editorValidation && !editorValidation.valid)}
                  className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingFile ? 'Gravando...' : 'Criar Arquivo Texto'}</span>
                </button>
              </div>
            </div>
          ) : selectedEntry?.kind === 'file' ? (
            <div className="flex-1 flex flex-col gap-3 min-w-0">
              {/* Text File Header */}
              <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <h3 className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 truncate">
                        {selectedEntry.name}
                      </h3>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        Classificação: {selectedFileClassification.classification} ({selectedFileClassification.mimeType})
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 text-[11px]">
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Tamanho</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                      {formatExplorerBytes(selectedEntry.sizeBytes)}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Campos</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                      {selectedEntry.fieldCount}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Política</div>
                    <div className="font-sans font-semibold text-slate-800 dark:text-slate-100 truncate" title={selectedEntry.policy.policyLabel}>
                      {selectedEntry.policy.updateAllowed ? 'Editável' : 'Imutável'}
                    </div>
                  </div>
                </div>

                {/* Subcollection quick folder links when inspecting pages/articles/direct_chats docs */}
                {selectedEntry.subcollections && selectedEntry.subcollections.length > 0 && (
                  <div className="pt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Subpastas:
                    </span>
                    {selectedEntry.subcollections.map(subName => (
                      <button
                        key={subName}
                        type="button"
                        onClick={() => navigateToFolder(`${selectedEntry.path}/${subName}`)}
                        className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-mono text-amber-700 dark:text-amber-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Folder className="w-3 h-3 text-amber-500" />
                        <span>/{subName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Editor Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleFormatEditorJson}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Formatar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyTextContent}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedText ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedText ? 'Copiado' : 'Copiar Texto'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => exportTextFileDownload(selectedEntry.name, editorText)}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                    title="Baixar como arquivo texto (.json)"
                  >
                    <Download className="w-3 h-3" />
                    <span>.json</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportTextFileDownload(`${selectedEntry.id}.txt`, editorText)
                    }
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                    title="Baixar como arquivo texto (.txt)"
                  >
                    <Download className="w-3 h-3" />
                    <span>.txt</span>
                  </button>
                  {onNavigateArticle &&
                    (selectedEntry.parentPath === 'articles' ||
                      selectedEntry.parentPath === 'pages') && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateArticle(
                            String(selectedEntry.rawData?.slug || selectedEntry.id)
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Ver</span>
                      </button>
                    )}
                </div>
              </div>

              {/* Plain-Text JSON Viewer / Editor */}
              <textarea
                data-testid="explorer-text-editor"
                value={editorText}
                readOnly={!selectedEntry.policy.updateAllowed || !canManageDatabase}
                onChange={e => {
                  setEditorText(e.target.value);
                  setEditorDirty(true);
                }}
                spellCheck={false}
                className="flex-1 min-h-[260px] w-full p-2.5 font-mono text-[11px] leading-relaxed bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 outline-none focus:border-blue-600 resize-y"
              />

              {editorValidation && !editorValidation.valid && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 font-mono">
                  {editorValidation.error}
                </div>
              )}

              {/* Footer Save & Delete Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  {selectedEntry.policy.deletable && canManageDatabase && (
                    confirmDeletePath === selectedEntry.path ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteTextFile(selectedEntry)}
                          disabled={deletingFile}
                          className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {deletingFile ? 'Excluindo...' : 'Confirmar Exclusão'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePath(null)}
                          className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePath(selectedEntry.path)}
                        className="px-2.5 py-1 rounded border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Excluir</span>
                      </button>
                    )
                  )}
                </div>

                {selectedEntry.policy.updateAllowed && canManageDatabase ? (
                  <button
                    type="button"
                    data-testid="explorer-save-text-file-btn"
                    onClick={handleSaveTextFile}
                    disabled={
                      savingFile ||
                      !editorDirty ||
                      Boolean(editorValidation && !editorValidation.valid)
                    }
                    className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingFile ? 'Salvando...' : 'Salvar Alterações'}</span>
                  </button>
                ) : (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>{selectedEntry.policy.policyLabel}</span>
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
                      {selectedEntry?.name ||
                        (currentPath ? currentPath : 'Firebase Cloud (Diretório Raiz)')}
                    </h3>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Classificação: Pasta (Coleção Firestore)
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {selectedEntry?.description ||
                    (currentPath
                      ? `Pasta /${currentPath} aberta. Selecione qualquer documento listado para visualizá-lo e editá-lo como Arquivo texto (.json).`
                      : 'Diretório raiz do Cloud Firestore. Todas as coleções estão organizadas como Pastas; dê um duplo clique em qualquer pasta para explorar os arquivos texto JSON armazenados.')}
                </p>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Pastas visíveis</div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {folderCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-400 text-[10px]">Arquivos texto (.json)</div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                      {fileCount}
                    </div>
                  </div>
                </div>

                {selectedEntry?.kind === 'folder' && (
                  <button
                    type="button"
                    onClick={() => navigateToFolder(selectedEntry.path)}
                    className="w-full py-2 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Abrir Pasta /{selectedEntry.name}</span>
                  </button>
                )}
              </div>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-700 dark:text-slate-200">
                  Classificação Padrão do Explorador
                </div>
                <div>• Coleções & Subcoleções → <span className="font-mono text-slate-800 dark:text-slate-200">Pasta</span></div>
                <div>• Documentos JSON Gerais → <span className="font-mono text-slate-800 dark:text-slate-200">Arquivo texto (text/plain)</span></div>
                <div>• Extensões (sistema/extensões/Pasta das extensões) → <span className="font-mono text-indigo-700 dark:text-indigo-300">Arquivo de aplicação editável</span></div>
                <div>• Verificadores de Bots (sistema/verificadores_bots) → <span className="font-mono text-emerald-700 dark:text-emerald-300">Aplicativo executável</span></div>
                <div>• Verificador de VPN, Proxies e Telemetria (sistema/verificador_vpn_proxies_telematica) → <span className="font-mono text-indigo-700 dark:text-indigo-300">Aplicativo executável</span></div>
                <div>• Pedidos Administrativos (sistema/administração/*) → <span className="font-mono text-purple-700 dark:text-purple-300">Pedido em documento (adaptado por domínio)</span></div>
                <div>• Normas, Moderação, Operação & Infraestrutura → <span className="font-mono text-blue-700 dark:text-blue-300">Categorias e arquivos de configuração (Admin OS)</span></div>
                <div>• Página do Usuário (sistema/administração/pagina_do_usuario) → <span className="font-mono text-sky-700 dark:text-sky-300">7 abas classificadas (OS Explorer)</span></div>
                <div>• Páginas Especiais &amp; Mudanças Recentes (sistema/administração/*) → <span className="font-mono text-emerald-700 dark:text-emerald-300">Classificadas com limite mensal</span></div>
                <div>• Artigos (sistema/administração/artigos) → <span className="font-mono text-emerald-700 dark:text-emerald-300">Pastas mensais (AAAA-MM)</span></div>
                <div>• Todos os Usuários, Artigos Recentes &amp; Burocratas (sistema/administração/*) → <span className="font-mono text-purple-700 dark:text-purple-300">Pastas mensais (AAAA-MM)</span></div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* OS Explorer Status Bar */}
      <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {folderCount} pasta(s) · {fileCount} arquivo(s) texto
          {selectedEntry ? ` · Selecionado: ${selectedEntry.name} (${selectedEntry.classification})` : ''}
        </div>
        <div>
          {currentFolderPolicy
            ? `Política: ${currentFolderPolicy.policyLabel}`
            : 'Raiz do Cloud Firestore'}
        </div>
      </div>
    </section>
  );
};

export default FirebaseFileExplorer;

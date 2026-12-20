import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  List as ListIcon,
  Package,
  RefreshCw,
  Save,
  Search,
  Terminal,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AccountVerificationRecord,
  ArbitrationCase,
  CheckUserInvestigation,
  DataRemovalRequest,
  EmergencyContactReport,
  LinkedAccountEvaluation,
  UnblockRequest,
  UserSession,
} from '../../types';
import { UnifiedRootNavButton } from '../UnifiedRootNavPopover';
import {
  AdminRequestDocumentClassification,
  classifyAdminRequestAsDocumentFile,
  deleteTextFileDocumentFromFirestore,
  ExplorerEntry,
  ExplorerSortDirection,
  ExplorerSortField,
  exportTextFileDownload,
  formatExplorerBytes,
  formatExplorerTimestamp,
  listFirestoreDirectory,
  normalizeExplorerPath,
  parseAndValidateJsonObjectText,
  parseStructuredFirestoreError,
  saveTextFileDocumentToFirestore,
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
import { DEFAULT_EXTENSIONS } from '../../data/defaultExtensions';
import { BOT_TREE_CONFIGS } from '../../services/BotService';

export type AdminRequestExplorerModule =
  | 'arbitration'
  | 'checkuser'
  | 'unblock'
  | 'lgpd'
  | 'emergency';

export interface AdminRequestsFileExplorerProps {
  initialModule: AdminRequestExplorerModule;
  arbitrationCases?: ArbitrationCase[];
  checkUserInvestigations?: CheckUserInvestigation[];
  accountVerifications?: AccountVerificationRecord[];
  linkedEvaluations?: LinkedAccountEvaluation[];
  unblockRequests?: UnblockRequest[];
  lgpdRequests?: DataRemovalRequest[];
  emergencyReports?: EmergencyContactReport[];
  currentUser?: UserSession | null;
  onSaveDocumentJson?: (
    collectionId: string,
    docId: string,
    data: Record<string, unknown>
  ) => Promise<void>;
  onDeleteDocument?: (collectionId: string, docId: string) => Promise<void>;
  onRefresh?: () => void;
}

type ViewMode = 'details' | 'grid';

interface VirtualAdminNode {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  collectionId?: string;
  moduleKey?: AdminRequestExplorerModule;
  kind: 'folder' | 'file';
  classification:
    | 'Pasta'
    | 'Arquivo de aplicação editável'
    | 'Aplicativo executável'
    | 'Arquivo texto'
    | AdminRequestDocumentClassification;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
  description: string;
  rawData?: Record<string, unknown>;
}

const MODULE_FOLDER_MAP: Record<AdminRequestExplorerModule, string> = {
  arbitration: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
  checkuser: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
  unblock: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
  lgpd: SYSTEM_ADMIN_LGPD_FOLDER_PATH,
  emergency: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
};

const FOLDER_COLLECTION_MAP: Record<string, string> = {
  [SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH]: 'arbitration_cases',
  [SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH]: 'checkuser_investigations',
  [`${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/account_verifications`]: 'account_verifications',
  [`${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/linked_account_evaluations`]:
    'linked_account_evaluations',
  [SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH]: 'unblock_requests',
  [SYSTEM_ADMIN_LGPD_FOLDER_PATH]: 'data_removals',
  [SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH]: 'emergency_reports',
};

function utf8Size(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

function getAdaptedSummaryFields(
  moduleKey: AdminRequestExplorerModule | undefined,
  data: Record<string, unknown> | undefined
): { label: string; value: string }[] {
  if (!data) return [];
  if (moduleKey === 'arbitration') {
    const parties = Array.isArray(data.parties) ? data.parties.join(', ') : '—';
    const votes = Array.isArray(data.votes) ? `${data.votes.length} voto(s)` : '0 votos';
    return [
      { label: 'Nº do Caso Arbitral', value: String(data.caseNumber || data.id || '—') },
      { label: 'Título / Litígio', value: String(data.title || '—') },
      { label: 'Partes Envolvidas', value: parties },
      { label: 'Aberto por', value: String(data.openedBy || '—') },
      { label: 'Status / Deliberação', value: `${String(data.status || '—')} · ${votes}` },
    ];
  }
  if (moduleKey === 'checkuser') {
    const suspects = Array.isArray(data.suspectedAccounts)
      ? data.suspectedAccounts.join(', ')
      : '';
    return [
      {
        label: 'Código / Conta Investigada',
        value: String(data.caseCode || data.primaryUser || data.username || data.id || '—'),
      },
      {
        label: 'Conta Principal / Vínculos',
        value: suspects
          ? `${String(data.primaryUser || '—')} -> ${suspects}`
          : String(data.primaryUser || data.userId || data.pairKey || '—'),
      },
      {
        label: 'Confiabilidade / Score',
        value:
          data.confidenceScore !== undefined
            ? `${data.confidenceScore}%`
            : data.riskScore !== undefined
            ? `${data.riskScore}%`
            : '—',
      },
      {
        label: 'Faixa IP / Rede',
        value: String(data.ipRange || data.verificationStatus || 'Sigilo CheckUser'),
      },
      { label: 'Solicitante / Status', value: `${String(data.requestedBy || data.verifiedBy || 'CheckUser')} · ${String(data.status || data.disposition || 'sob_analise')}` },
    ];
  }
  if (moduleKey === 'unblock') {
    return [
      { label: 'Usuário Bloqueado', value: String(data.username || '—') },
      { label: 'Aplicado por / Duração', value: `${String(data.blockedBy || '—')} · ${String(data.blockDuration || '—')}` },
      { label: 'Motivo do Bloqueio', value: String(data.blockReason || '—') },
      { label: 'Status da Apelação', value: String(data.status || 'pendente') },
    ];
  }
  if (moduleKey === 'lgpd') {
    return [
      { label: 'Protocolo LGPD', value: String(data.protocolNumber || data.id || '—') },
      { label: 'Titular / Solicitante', value: String(data.requesterNameOrAlias || '—') },
      { label: 'Fundamento Legal', value: String(data.legalBasis || 'LGPD_Art18') },
      { label: 'Artigo Alvo', value: String(data.targetSlug || '—') },
      { label: 'Status / Supressão', value: String(data.status || 'pendente') },
    ];
  }
  if (moduleKey === 'emergency') {
    return [
      { label: 'Protocolo SOS 24/7', value: String(data.protocol || data.id || '—') },
      { label: 'Categoria / Urgência', value: `${String(data.category || '—')} · ${String(data.urgency || 'critica_imediata')}` },
      { label: 'Canal de Plantão', value: String(data.contactChannel || 'Plantão 24/7') },
      { label: 'Operador / Status', value: `${String(data.reportedBy || '—')} · ${String(data.status || '—')}` },
    ];
  }
  return [];
}

export const AdminRequestsFileExplorer: React.FC<AdminRequestsFileExplorerProps> = ({
  initialModule,
  arbitrationCases,
  checkUserInvestigations,
  accountVerifications,
  linkedEvaluations,
  unblockRequests,
  lgpdRequests,
  emergencyReports,
  currentUser,
  onSaveDocumentJson,
  onDeleteDocument,
  onRefresh,
}) => {
  const initialFolder = MODULE_FOLDER_MAP[initialModule] || SYSTEM_ADMIN_FOLDER_PATH;

  const [currentPath, setCurrentPath] = useState<string>(initialFolder);
  const [historyStack, setHistoryStack] = useState<string[]>([initialFolder]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortDirection, setSortDirection] = useState<ExplorerSortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [editingPathBar, setEditingPathBar] = useState<boolean>(false);
  const [pathBarDraft, setPathBarDraft] = useState<string>('');
  const [sidebarSystemExpanded, setSidebarSystemExpanded] = useState<boolean>(true);
  const [sidebarAdminExpanded, setSidebarAdminExpanded] = useState<boolean>(true);
  const [sidebarExtExpanded, setSidebarExtExpanded] = useState<boolean>(false);

  const [remoteEntriesByPath, setRemoteEntriesByPath] = useState<Record<string, ExplorerEntry[]>>({});
  const [loadingRemote, setLoadingRemote] = useState<boolean>(false);

  const [editorText, setEditorText] = useState<string>('');
  const [editorDirty, setEditorDirty] = useState<boolean>(false);
  const [savingDoc, setSavingDoc] = useState<boolean>(false);
  const [deletingDoc, setDeletingDoc] = useState<boolean>(false);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState<boolean>(false);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);

  const formatDisplayPath = (normalized: string): string => {
    if (!normalized) return '/';
    if (normalized === SYSTEM_ROOT_FOLDER_PATH) return '/sistema';
    if (normalized === SYSTEM_ADMIN_FOLDER_PATH) return '/sistema/administração';
    if (normalized === SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH) {
      return '/sistema/administração/Conselho de Arbitragem (ArbCom)';
    }
    if (normalized === SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH) {
      return '/sistema/administração/Gestão de Verificação de Contas & Correlação Automática';
    }
    if (normalized === `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/account_verifications`) {
      return '/sistema/administração/Gestão de Verificação de Contas & Correlação Automática/Verificações de Contas';
    }
    if (normalized === `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/linked_account_evaluations`) {
      return '/sistema/administração/Gestão de Verificação de Contas & Correlação Automática/Avaliações de Vínculos';
    }
    if (normalized === SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH) {
      return '/sistema/administração/Avaliação de Desbloqueio (Revisão de Sanções)';
    }
    if (normalized === SYSTEM_ADMIN_LGPD_FOLDER_PATH) {
      return '/sistema/administração/Central de Solicitações de Exclusão (LGPD / Oversight)';
    }
    if (normalized === SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH) {
      return '/sistema/administração/Contato de Emergência & Plantão 24/7';
    }
    if (normalized === SYSTEM_VPN_TELEMETRY_FOLDER_PATH) {
      return '/sistema/Verificador de VPN, Proxies e Auditoria Telemática';
    }
    if (normalized === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) return '/sistema/Verificadores de Bots';
    if (normalized === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) return '/sistema/extensões';
    if (normalized === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
      return '/sistema/extensões/Pasta das extensões';
    }
    return `/${normalized}`;
  };

  useEffect(() => {
    setPathBarDraft(formatDisplayPath(currentPath));
  }, [currentPath]);

  const loadRemoteFolderIfNeeded = useCallback(async (targetPath: string, force = false) => {
    const physicalCollection = FOLDER_COLLECTION_MAP[targetPath];
    if (!physicalCollection) return;
    if (!force && remoteEntriesByPath[targetPath]) return;

    setLoadingRemote(true);
    try {
      const loaded = await listFirestoreDirectory(targetPath, { limitCount: 100 });
      setRemoteEntriesByPath(prev => ({ ...prev, [targetPath]: loaded }));
    } catch {
      // Silencioso em SSR/offline quando prop local já estiver disponível
    } finally {
      setLoadingRemote(false);
    }
  }, [remoteEntriesByPath]);

  const navigateToFolder = (rawTargetPath: string, options?: { pushHistory?: boolean }) => {
    const normalized = normalizeExplorerPath(rawTargetPath);
    const pushHistory = options?.pushHistory !== false;

    setCurrentPath(normalized);
    setPathBarDraft(formatDisplayPath(normalized));
    setEditingPathBar(false);
    setSelectedPath(null);
    setConfirmDeletePath(null);
    setActionError(null);
    setActionSuccess(null);

    if (FOLDER_COLLECTION_MAP[normalized]) {
      loadRemoteFolderIfNeeded(normalized, false);
    }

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

  const mapDocsToNodes = useCallback(
    (
      folderPath: string,
      collectionId: string,
      moduleKey: AdminRequestExplorerModule,
      docs: Record<string, unknown>[],
      getDocId: (d: Record<string, unknown>, idx: number) => string,
      getDocDesc: (d: Record<string, unknown>) => string,
      getDocDate: (d: Record<string, unknown>) => string
    ): VirtualAdminNode[] => {
      const classInfo = classifyAdminRequestAsDocumentFile(collectionId);
      return docs.map((raw, idx) => {
        const id = getDocId(raw, idx);
        const text = JSON.stringify(raw, null, 2);
        return {
          id,
          name: `${id}${classInfo.displayExtension}`,
          path: `${folderPath}/${id}`,
          parentPath: folderPath,
          collectionId,
          moduleKey,
          kind: 'file',
          classification: classInfo.classification,
          mimeType: classInfo.mimeType,
          sizeBytes: utf8Size(text),
          updatedAt: getDocDate(raw),
          description: getDocDesc(raw),
          rawData: raw,
        };
      });
    },
    []
  );

  const remoteFallbackNodes = useCallback(
    (folderPath: string, moduleKey: AdminRequestExplorerModule): VirtualAdminNode[] => {
      const remote = remoteEntriesByPath[folderPath] || [];
      return remote
        .filter(e => e.kind === 'file')
        .map(e => ({
          id: e.id,
          name: e.name,
          path: e.path,
          parentPath: folderPath,
          collectionId: FOLDER_COLLECTION_MAP[folderPath],
          moduleKey,
          kind: 'file',
          classification: e.classification as AdminRequestDocumentClassification,
          mimeType: e.mimeType,
          sizeBytes: e.sizeBytes,
          updatedAt: e.updatedAt,
          description: e.description || e.name,
          rawData: e.rawData,
        }));
    },
    [remoteEntriesByPath]
  );

  const arbitrationNodes = useMemo(() => {
    if (arbitrationCases !== undefined) {
      return mapDocsToNodes(
        SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
        'arbitration_cases',
        'arbitration',
        arbitrationCases as unknown as Record<string, unknown>[],
        d => String(d.id || d.caseNumber || 'arb-doc'),
        d => `${String(d.caseNumber || '')} · ${String(d.title || 'Requerimento Arbitral')} (${String(d.status || '')})`,
        d => String(d.closedAt || d.createdAt || '')
      );
    }
    return remoteFallbackNodes(SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH, 'arbitration');
  }, [arbitrationCases, mapDocsToNodes, remoteFallbackNodes]);

  const checkUserNodes = useMemo(() => {
    if (checkUserInvestigations !== undefined) {
      return mapDocsToNodes(
        SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
        'checkuser_investigations',
        'checkuser',
        checkUserInvestigations as unknown as Record<string, unknown>[],
        d => String(d.id || d.caseCode || 'cu-doc'),
        d => `${String(d.caseCode || '')} · ${String(d.primaryUser || 'Investigação CheckUser')} (${String(d.confidenceScore ?? 0)}%)`,
        d => String(d.updatedAt || d.createdAt || '')
      );
    }
    return remoteFallbackNodes(SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH, 'checkuser');
  }, [checkUserInvestigations, mapDocsToNodes, remoteFallbackNodes]);

  const checkUserVerificationNodes = useMemo(() => {
    const folder = `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/account_verifications`;
    if (accountVerifications !== undefined) {
      return mapDocsToNodes(
        folder,
        'account_verifications',
        'checkuser',
        accountVerifications as unknown as Record<string, unknown>[],
        d => String(d.userId || d.id || 'ver-doc'),
        d => `${String(d.username || d.userId || '')} · ${String(d.verificationStatus || 'nao_verificada')}`,
        d => String(d.updatedAt || d.verifiedAt || '')
      );
    }
    return remoteFallbackNodes(folder, 'checkuser');
  }, [accountVerifications, mapDocsToNodes, remoteFallbackNodes]);

  const checkUserEvaluationNodes = useMemo(() => {
    const folder = `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/linked_account_evaluations`;
    if (linkedEvaluations !== undefined) {
      return mapDocsToNodes(
        folder,
        'linked_account_evaluations',
        'checkuser',
        linkedEvaluations as unknown as Record<string, unknown>[],
        d => String(d.pairKey || d.id || 'eval-doc'),
        d => `${String(d.pairKey || '')} · ${String(d.disposition || 'sob_analise')}`,
        d => String(d.evaluatedAt || '')
      );
    }
    return remoteFallbackNodes(folder, 'checkuser');
  }, [linkedEvaluations, mapDocsToNodes, remoteFallbackNodes]);

  const unblockNodes = useMemo(() => {
    if (unblockRequests !== undefined) {
      return mapDocsToNodes(
        SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
        'unblock_requests',
        'unblock',
        unblockRequests as unknown as Record<string, unknown>[],
        d => String(d.id || 'unb-doc'),
        d => `${String(d.username || '')} · ${String(d.blockDuration || '')} (${String(d.status || 'pendente')})`,
        d => String(d.resolvedAt || d.createdAt || '')
      );
    }
    return remoteFallbackNodes(SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH, 'unblock');
  }, [unblockRequests, mapDocsToNodes, remoteFallbackNodes]);

  const lgpdNodes = useMemo(() => {
    if (lgpdRequests !== undefined) {
      return mapDocsToNodes(
        SYSTEM_ADMIN_LGPD_FOLDER_PATH,
        'data_removals',
        'lgpd',
        lgpdRequests as unknown as Record<string, unknown>[],
        d => String(d.id || d.protocolNumber || 'lgpd-doc'),
        d => `${String(d.protocolNumber || '')} · ${String(d.legalBasis || '')} (${String(d.status || 'pendente')})`,
        d => String(d.processedAt || d.createdAt || '')
      );
    }
    return remoteFallbackNodes(SYSTEM_ADMIN_LGPD_FOLDER_PATH, 'lgpd');
  }, [lgpdRequests, mapDocsToNodes, remoteFallbackNodes]);

  const emergencyNodes = useMemo(() => {
    if (emergencyReports !== undefined) {
      return mapDocsToNodes(
        SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
        'emergency_reports',
        'emergency',
        emergencyReports as unknown as Record<string, unknown>[],
        d => String(d.id || d.protocol || 'emg-doc'),
        d => `${String(d.protocol || '')} · ${String(d.title || 'Chamado SOS')} (${String(d.status || '')})`,
        d => String(d.createdAt || '')
      );
    }
    return remoteFallbackNodes(SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH, 'emergency');
  }, [emergencyReports, mapDocsToNodes, remoteFallbackNodes]);

  const currentDirectoryNodes = useMemo<VirtualAdminNode[]>(() => {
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
          description:
            'Pasta principal do sistema contendo administração (pedidos), extensões, verificadores de bots e Verificador de VPN.',
        },
      ];
    }

    if (normalized === SYSTEM_ROOT_FOLDER_PATH) {
      return [
        {
          id: 'administracao',
          name: 'administração',
          path: SYSTEM_ADMIN_FOLDER_PATH,
          parentPath: SYSTEM_ROOT_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description:
            'Pasta de administração com as 5 pastas de pedidos em documentos (ArbCom, CheckUser, Desbloqueio, LGPD / Oversight, Emergência 24/7).',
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
          description: 'Verificadores de bots classificados como Aplicativo executável (.bot.exe).',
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
          description: 'Verificadores telemáticos classificados como Aplicativo executável (.vpn.exe).',
        },
      ];
    }

    if (normalized === SYSTEM_ADMIN_FOLDER_PATH) {
      return [
        {
          id: 'conselho_de_arbitragem',
          name: 'Conselho de Arbitragem (ArbCom)',
          path: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
          parentPath: SYSTEM_ADMIN_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Pedidos arbitrais classificados como Pedido em documento (Arbitragem).',
        },
        {
          id: 'verificacao_de_contas',
          name: 'Gestão de Verificação de Contas & Correlação Automática',
          path: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
          parentPath: SYSTEM_ADMIN_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Pedidos CheckUser classificados como Pedido em documento (CheckUser / Verificação).',
        },
        {
          id: 'avaliacao_de_desbloqueio',
          name: 'Avaliação de Desbloqueio (Revisão de Sanções)',
          path: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
          parentPath: SYSTEM_ADMIN_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Pedidos de desbloqueio classificados como Pedido em documento (Desbloqueio).',
        },
        {
          id: 'solicitacoes_exclusao_lgpd',
          name: 'Central de Solicitações de Exclusão (LGPD / Oversight)',
          path: SYSTEM_ADMIN_LGPD_FOLDER_PATH,
          parentPath: SYSTEM_ADMIN_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Pedidos LGPD/Oversight classificados como Pedido em documento (Exclusão LGPD / Oversight).',
        },
        {
          id: 'contato_emergencia_24h',
          name: 'Contato de Emergência & Plantão 24/7',
          path: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
          parentPath: SYSTEM_ADMIN_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Chamados SOS 24/7 classificados como Pedido em documento (Emergência 24/7).',
        },
      ];
    }

    if (normalized === SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH) return arbitrationNodes;

    if (normalized === SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH) {
      return [
        {
          id: 'account_verifications',
          name: 'Verificações de Contas',
          path: `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/account_verifications`,
          parentPath: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Registros individuais de verificação (account_verifications).',
        },
        {
          id: 'linked_account_evaluations',
          name: 'Avaliações de Vínculos',
          path: `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/linked_account_evaluations`,
          parentPath: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: '',
          description: 'Correlações automáticas entre pares de contas (linked_account_evaluations).',
        },
        ...checkUserNodes,
      ];
    }

    if (normalized === `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/account_verifications`) {
      return checkUserVerificationNodes;
    }

    if (normalized === `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/linked_account_evaluations`) {
      return checkUserEvaluationNodes;
    }

    if (normalized === SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH) return unblockNodes;
    if (normalized === SYSTEM_ADMIN_LGPD_FOLDER_PATH) return lgpdNodes;
    if (normalized === SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH) return emergencyNodes;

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
          description: 'Pasta das extensões classificada como Arquivos de aplicações editáveis.',
        },
      ];
    }

    if (normalized === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
      return DEFAULT_EXTENSIONS.map(ext => {
        const text = JSON.stringify(ext, null, 2);
        return {
          id: ext.id,
          name: `${ext.name}.ext.json`,
          path: `${SYSTEM_EXTENSIONS_INNER_FOLDER_PATH}/${ext.id}`,
          parentPath: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
          collectionId: 'extensions',
          kind: 'file',
          classification: 'Arquivo de aplicação editável',
          mimeType: 'application/x-wiki-extension+json',
          sizeBytes: utf8Size(text),
          updatedAt: ext.lastUpdated || '',
          description: ext.description || ext.name,
          rawData: ext as unknown as Record<string, unknown>,
        };
      });
    }

    if (normalized === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) {
      return BOT_TREE_CONFIGS.map(bot => {
        const text = JSON.stringify(bot, null, 2);
        return {
          id: bot.id,
          name: `${bot.name}.bot.exe`,
          path: `${SYSTEM_BOT_VERIFIERS_FOLDER_PATH}/${bot.id}`,
          parentPath: SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
          collectionId: 'bot_agents_config',
          kind: 'file',
          classification: 'Aplicativo executável',
          mimeType: 'application/x-wiki-bot-executable+json',
          sizeBytes: utf8Size(text),
          updatedAt: bot.stats?.lastRunAt || '',
          description: bot.description || bot.namePt,
          rawData: bot as unknown as Record<string, unknown>,
        };
      });
    }

    return [];
  }, [
    currentPath,
    arbitrationNodes,
    checkUserNodes,
    checkUserVerificationNodes,
    checkUserEvaluationNodes,
    unblockNodes,
    lgpdNodes,
    emergencyNodes,
  ]);

  const filteredAndSortedNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = currentDirectoryNodes.filter(node => {
      if (!q) return true;
      return (
        node.name.toLowerCase().includes(q) ||
        node.classification.toLowerCase().includes(q) ||
        node.description.toLowerCase().includes(q)
      );
    });

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      if (sortField === 'name') return a.name.localeCompare(b.name, 'pt-BR') * dir;
      if (sortField === 'classification') {
        return a.classification.localeCompare(b.classification, 'pt-BR') * dir;
      }
      if (sortField === 'size') return (a.sizeBytes - b.sizeBytes) * dir;
      return a.updatedAt.localeCompare(b.updatedAt) * dir;
    });
  }, [currentDirectoryNodes, searchQuery, sortField, sortDirection]);

  const selectedNode = useMemo(
    () =>
      filteredAndSortedNodes.find(n => n.path === selectedPath) ||
      currentDirectoryNodes.find(n => n.path === selectedPath) ||
      null,
    [filteredAndSortedNodes, currentDirectoryNodes, selectedPath]
  );

  useEffect(() => {
    if (selectedNode?.kind === 'file' && selectedNode.rawData) {
      setEditorText(JSON.stringify(selectedNode.rawData, null, 2));
      setEditorDirty(false);
      setActionError(null);
      setActionSuccess(null);
      setConfirmDeletePath(null);
    }
  }, [selectedNode]);

  const breadcrumbSegments = useMemo(() => {
    const parts = normalizeExplorerPath(currentPath).split('/').filter(Boolean);
    return parts.map((segment, idx) => {
      const segPath = parts.slice(0, idx + 1).join('/');
      let label = segment;
      if (segPath === SYSTEM_ROOT_FOLDER_PATH) label = 'sistema';
      else if (segPath === SYSTEM_ADMIN_FOLDER_PATH) label = 'administração';
      else if (segPath === SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH) {
        label = 'Conselho de Arbitragem (ArbCom)';
      } else if (segPath === SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH) {
        label = 'Gestão de Verificação de Contas & Correlação Automática';
      } else if (segPath === `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/account_verifications`) {
        label = 'Verificações de Contas';
      } else if (segPath === `${SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH}/linked_account_evaluations`) {
        label = 'Avaliações de Vínculos';
      } else if (segPath === SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH) {
        label = 'Avaliação de Desbloqueio (Revisão de Sanções)';
      } else if (segPath === SYSTEM_ADMIN_LGPD_FOLDER_PATH) {
        label = 'Central de Solicitações de Exclusão (LGPD / Oversight)';
      } else if (segPath === SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH) {
        label = 'Contato de Emergência & Plantão 24/7';
      } else if (segPath === SYSTEM_VPN_TELEMETRY_FOLDER_PATH) {
        label = 'Verificador de VPN, Proxies e Auditoria Telemática';
      } else if (segPath === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) {
        label = 'Verificadores de Bots';
      } else if (segPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) {
        label = 'extensões';
      } else if (segPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
        label = 'Pasta das extensões';
      }
      return { label, path: segPath };
    });
  }, [currentPath]);

  const editorValidation = useMemo(() => {
    if (selectedNode?.kind !== 'file') return null;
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

  const handleFormatEditor = () => {
    const check = parseAndValidateJsonObjectText(editorText);
    if (!check.valid || !check.data) {
      setActionError(check.error || 'JSON inválido para formatação.');
      return;
    }
    setEditorText(JSON.stringify(check.data, null, 2));
    setActionError(null);
  };

  const handleSaveSelectedDocument = async () => {
    if (!selectedNode || selectedNode.kind !== 'file' || !selectedNode.collectionId) return;
    const validation = parseAndValidateJsonObjectText(editorText);
    if (!validation.valid || !validation.data) {
      setActionError(validation.error || 'Conteúdo inválido.');
      return;
    }

    setSavingDoc(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      const enrichedPayload: Record<string, unknown> = {
        ...validation.data,
        updatedAt: new Date().toISOString(),
        lastEditedBy: currentUser?.username || 'Administrador',
      };

      if (onSaveDocumentJson) {
        await onSaveDocumentJson(selectedNode.collectionId, selectedNode.id, enrichedPayload);
      } else {
        await saveTextFileDocumentToFirestore(
          selectedNode.collectionId,
          selectedNode.id,
          JSON.stringify(enrichedPayload, null, 2)
        );
      }

      setEditorText(JSON.stringify(enrichedPayload, null, 2));
      setEditorDirty(false);
      setActionSuccess(
        `Pedido "${selectedNode.name}" salvo com sucesso em /${selectedNode.collectionId}.`
      );
      await loadRemoteFolderIfNeeded(selectedNode.parentPath, true);
      onRefresh?.();
    } catch (err) {
      setActionError(parseStructuredFirestoreError(err));
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteSelectedDocument = async (node: VirtualAdminNode) => {
    if (!node.collectionId) return;
    setDeletingDoc(true);
    setActionError(null);
    setActionSuccess(null);

    try {
      if (onDeleteDocument) {
        await onDeleteDocument(node.collectionId, node.id);
      } else {
        await deleteTextFileDocumentFromFirestore(`${node.collectionId}/${node.id}`);
      }
      setConfirmDeletePath(null);
      setSelectedPath(null);
      setActionSuccess(`Documento "${node.name}" excluído do Cloud Firestore.`);
      await loadRemoteFolderIfNeeded(node.parentPath, true);
      onRefresh?.();
    } catch (err) {
      setActionError(parseStructuredFirestoreError(err));
    } finally {
      setDeletingDoc(false);
    }
  };

  const folderCount = filteredAndSortedNodes.filter(n => n.kind === 'folder').length;
  const fileCount = filteredAndSortedNodes.filter(n => n.kind === 'file').length;
  const adaptedSummaryFields = useMemo(
    () =>
      selectedNode?.kind === 'file'
        ? getAdaptedSummaryFields(
            selectedNode.moduleKey,
            editorValidation?.data || selectedNode.rawData
          )
        : [],
    [selectedNode, editorValidation]
  );

  return (
    <section
      data-testid="admin-requests-file-explorer"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs"
    >
      {/* OS Window Titlebar */}
      <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Navegador de Arquivos — sistema / administração (Pedidos em Documentos)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              Pedidos adaptados por módulo (.arb.doc.json · .cu.doc.json · .unb.doc.json · .lgpd.doc.json · .sos.doc.json) = Pedido em documento
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigateToFolder(SYSTEM_ADMIN_FOLDER_PATH)}
            className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ver 5 Pastas de Administração
          </button>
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
            title="Um nível acima"
            aria-label="Subir um nível"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onRefresh?.();
              loadRemoteFolderIfNeeded(currentPath, true);
            }}
            disabled={loadingRemote}
            title="Atualizar diretório"
            aria-label="Atualizar diretório"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRemote ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Interactive OS Address Bar & Breadcrumbs */}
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
                aria-label="Digitar caminho da pasta de pedidos"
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
                data-testid="admin-explorer-breadcrumb"
                className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-mono"
              >
                <UnifiedRootNavButton
                  onSelectLocalRoot={() => navigateToFolder('')}
                  localRootLabel="Raiz dos Pedidos"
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
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(formatDisplayPath(currentPath));
                      setCopiedPath(true);
                      setTimeout(() => setCopiedPath(false), 1800);
                    } catch {
                      // Ignore
                    }
                  }}
                  title="Copiar caminho"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {copiedPath ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                </button>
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
            placeholder="Filtrar pedidos ou pastas..."
            className="w-full pl-8 pr-7 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500"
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
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* LEFT PANE: Collapsible OS Directory Tree */}
        <aside
          aria-label="Árvore de diretórios do sistema e administração"
          className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1"
        >
          <button
            type="button"
            onClick={() => navigateToFolder('')}
            className={`w-full px-2 py-1.5 rounded text-left text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
              currentPath === ''
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Meu Sistema (/)</span>
          </button>

          <div className="pl-2 space-y-0.5">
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
                className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                  currentPath === SYSTEM_ROOT_FOLDER_PATH
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                {sidebarSystemExpanded ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                )}
                <span className="font-mono truncate">sistema</span>
              </button>
            </div>

            {sidebarSystemExpanded && (
              <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2.5">
                {/* Pasta de administração */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSidebarAdminExpanded(prev => !prev)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Expandir pasta administração"
                  >
                    {sidebarAdminExpanded ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToFolder(SYSTEM_ADMIN_FOLDER_PATH)}
                    className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                      currentPath === SYSTEM_ADMIN_FOLDER_PATH
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-mono truncate">administração</span>
                  </button>
                </div>

                {sidebarAdminExpanded && (
                  <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2">
                    {[
                      {
                        path: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
                        label: 'Conselho de Arbitragem (ArbCom)',
                        count: arbitrationNodes.length,
                      },
                      {
                        path: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
                        label: 'Gestão de Verificação de Contas & Correlação Automática',
                        count: checkUserNodes.length,
                      },
                      {
                        path: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
                        label: 'Avaliação de Desbloqueio (Revisão de Sanções)',
                        count: unblockNodes.length,
                      },
                      {
                        path: SYSTEM_ADMIN_LGPD_FOLDER_PATH,
                        label: 'Central de Solicitações de Exclusão (LGPD / Oversight)',
                        count: lgpdNodes.length,
                      },
                      {
                        path: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
                        label: 'Contato de Emergência & Plantão 24/7',
                        count: emergencyNodes.length,
                      },
                    ].map(item => (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => navigateToFolder(item.path)}
                        className={`w-full px-2 py-1 rounded text-left text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                          currentPath === item.path || currentPath.startsWith(`${item.path}/`)
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate flex-1">{item.label}</span>
                        <span className="font-mono tabular-nums text-[10px] text-slate-400">
                          {item.count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Outras pastas de sistema */}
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

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSidebarExtExpanded(prev => !prev)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Expandir extensões"
                  >
                    {sidebarExtExpanded ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH)}
                    className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                      currentPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-mono truncate">extensões</span>
                  </button>
                </div>

                {sidebarExtExpanded && (
                  <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2">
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
                )}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANE: OS File List / Icon Grid */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-w-0">
          {filteredAndSortedNodes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
              <FolderOpen className="w-8 h-8 text-slate-300 dark:text-slate-700" />
              <div>Nenhum pedido em documento encontrado nesta pasta.</div>
            </div>
          ) : viewMode === 'details' ? (
            <div className="flex-1 overflow-auto max-h-[580px]">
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
                  {filteredAndSortedNodes.map(node => {
                    const isSelected = selectedPath === node.path;
                    const isFolder = node.kind === 'folder';
                    const isRequestDoc = node.classification.startsWith('Pedido em documento');
                    const isBotExec = node.classification === 'Aplicativo executável';

                    return (
                      <tr
                        key={node.path}
                        data-testid={`admin-explorer-row-${node.id}`}
                        onClick={() => setSelectedPath(node.path)}
                        onDoubleClick={() => {
                          if (isFolder) navigateToFolder(node.path);
                          else setSelectedPath(node.path);
                        }}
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
                            ) : isRequestDoc ? (
                              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            ) : isBotExec ? (
                              <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            )}
                            <span className="font-mono font-medium truncate">{node.name}</span>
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
                        <td className="py-2 px-3 whitespace-nowrap text-right font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {isFolder ? '—' : formatExplorerTimestamp(node.updatedAt)}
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
                    onClick={() => setSelectedPath(node.path)}
                    onDoubleClick={() => {
                      if (isFolder) navigateToFolder(node.path);
                    }}
                    className={`p-3 rounded border text-center cursor-pointer transition-colors select-none flex flex-col items-center gap-1.5 ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-600'
                        : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {isFolder ? (
                      <Folder className="w-8 h-8 text-amber-500" />
                    ) : (
                      <FileText className="w-8 h-8 text-blue-600 dark:text-blue-400" />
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

        {/* RIGHT PANE: Adapted Request Document Inspector & Editor */}
        <div
          data-testid="admin-explorer-inspector-pane"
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
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}

          {selectedNode?.kind === 'file' ? (
            <div className="space-y-3 flex-1 flex flex-col min-w-0">
              <div className="flex items-start gap-2.5">
                <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                    {selectedNode.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {selectedNode.classification} · {selectedNode.mimeType} ·{' '}
                    {formatExplorerBytes(selectedNode.sizeBytes)}
                  </div>
                </div>
              </div>

              {adaptedSummaryFields.length > 0 && (
                <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    Metadados Adaptados do Pedido
                  </div>
                  {adaptedSummaryFields.map(item => (
                    <div key={item.label} className="flex justify-between gap-2">
                      <span className="text-slate-400 shrink-0">{item.label}:</span>
                      <span className="font-mono text-slate-700 dark:text-slate-200 truncate text-right">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Editor toolbar */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleFormatEditor}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Formatar</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(editorText);
                      setCopiedJson(true);
                      setTimeout(() => setCopiedJson(false), 1800);
                    } catch {
                      // Ignore
                    }
                  }}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  {copiedJson ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>Copiar</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportTextFileDownload(selectedNode.name, editorText)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Baixar</span>
                </button>
              </div>

              {/* Editable Document Text */}
              <div className="flex-1 flex flex-col gap-1.5 min-h-[210px]">
                <label className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Documento do Pedido ({selectedNode.classification})
                </label>
                <textarea
                  value={editorText}
                  onChange={e => {
                    setEditorText(e.target.value);
                    setEditorDirty(true);
                  }}
                  spellCheck={false}
                  rows={11}
                  className="w-full flex-1 font-mono text-[11px] leading-relaxed p-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 resize-y"
                />
                {editorValidation && !editorValidation.valid && (
                  <div className="text-[11px] text-rose-600 dark:text-rose-400">
                    {editorValidation.error}
                  </div>
                )}
              </div>

              {selectedNode.collectionId && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {confirmDeletePath === selectedNode.path ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingDoc}
                        onClick={() => handleDeleteSelectedDocument(selectedNode)}
                        className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                      >
                        {deletingDoc ? 'Excluindo...' : 'Confirmar Exclusão'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePath(null)}
                        className="px-2 py-1.5 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePath(selectedNode.path)}
                      className="px-2.5 py-1.5 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={savingDoc || !editorDirty || !editorValidation?.valid}
                    onClick={handleSaveSelectedDocument}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingDoc ? 'Salvando...' : 'Salvar Pedido'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <FolderOpen className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100">
                    {formatDisplayPath(currentPath)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Diretório · {folderCount} pasta(s), {fileCount} arquivo(s)
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Cada fluxo administrativo possui sua própria pasta dentro de{' '}
                <span className="font-mono">/sistema/administração</span>, com arquivos classificados como{' '}
                <strong>Pedido em documento</strong> adaptados ao domínio de cada módulo.
              </p>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Pastas em /sistema/administração
                </div>
                <div>• Conselho de Arbitragem (ArbCom) → Pedido em documento (Arbitragem)</div>
                <div>• Verificação de Contas & Correlação → Pedido em documento (CheckUser / Verificação)</div>
                <div>• Avaliação de Desbloqueio → Pedido em documento (Desbloqueio)</div>
                <div>• Solicitações de Exclusão (LGPD / Oversight) → Pedido em documento (Exclusão LGPD / Oversight)</div>
                <div>• Contato de Emergência & Plantão 24/7 → Pedido em documento (Emergência 24/7)</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* OS Explorer Status Bar */}
      <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {folderCount} pasta(s) · {fileCount} documento(s)
          {selectedNode ? ` · Selecionado: ${selectedNode.name} (${selectedNode.classification})` : ''}
        </div>
        <div>
          sistema / administração · Pedidos em documentos adaptados
        </div>
      </div>
    </section>
  );
};

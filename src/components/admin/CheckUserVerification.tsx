import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShieldAlert,
  Search,
  AlertTriangle,
  Lock,
  CheckCircle2,
  Plus,
  Network,
  Cpu,
  Fingerprint,
  Ban,
  Cloud,
  RefreshCw,
  Trash2,
  GitBranch,
  UserCheck,
  Edit3,
  Radar,
  Shield,
  X,
  ArrowLeftRight,
  Clock,
  Download,
  Copy,
  FileText,
  History,
  ShieldBan,
  PauseCircle,
  PlayCircle,
  FolderOpen,
} from 'lucide-react';
import {
  AccountTelemetrySnapshot,
  AccountTrustLevel,
  AccountVerificationRecord,
  AccountVerificationStatus,
  CheckUserAuditAction,
  CheckUserAuditLog,
  CheckUserInvestigation,
  CheckUserRangeBlock,
  CheckUserRangeBlockScope,
  CheckUserRangeBlockType,
  FalsePositiveRiskLevel,
  LinkedAccountCluster,
  LinkedAccountEvaluation,
  LinkedAccountPairStatus,
  PrecisionConfidenceLevel,
  TwoAccountComparisonResult,
  UserSession,
} from '../../types';
import {
  fetchCheckUserInvestigationsFromFirestore,
  saveCheckUserInvestigationToFirestore,
  deleteCheckUserInvestigationFromFirestore,
  subscribeToCheckUserInvestigationsFromFirestore,
  fetchUsersFromFirestore,
  fetchAccountTelemetriesFromFirestore,
  fetchAccountVerificationsFromFirestore,
  saveAccountVerificationToFirestore,
  subscribeToAccountVerificationsFromFirestore,
  fetchLinkedAccountEvaluationsFromFirestore,
  saveLinkedAccountEvaluationToFirestore,
  subscribeToLinkedAccountEvaluationsFromFirestore,
  fetchVpnDetectionsFromFirestore,
  fetchRecentEventsAndRevisionsFromFirestore,
  fetchSpamIncidentsFromFirestore,
  fetchRecentArticleVotesFromFirestore,
  fetchCheckUserRangeBlocksFromFirestore,
  saveCheckUserRangeBlockToFirestore,
  subscribeToCheckUserRangeBlocksFromFirestore,
  deleteCheckUserRangeBlockFromFirestore,
  recordCheckUserAuditLogToFirestore,
  fetchCheckUserAuditLogsFromFirestore,
  subscribeToCheckUserAuditLogsFromFirestore,
  writeSystemLog,
} from '../../firebase';
import { api } from '../../api';
import {
  buildAnonymizedCheckUserDossierMarkdown,
  buildLinkedAccountClusters,
  compareTwoAccountsDetailed,
  evaluateAllAccountLinks,
  evaluateAccountLinksForTarget,
  findMatchingRangeBlocks,
  isRangeBlockActive,
  TargetAccountQueryReport,
} from '../../utils/accountLinkEvaluator';
import { RegulatoryDecisionNotice } from './RegulatoryDecisionNotice';
import { AdminRequestsFileExplorer } from './AdminRequestsFileExplorer';

interface CheckUserProps {
  currentUser: UserSession | null;
}

type CheckUserTab =
  | 'avaliacao_automatica'
  | 'comparador'
  | 'gestao_verificacoes'
  | 'faixas_ip'
  | 'investigacoes'
  | 'ferramenta_consulta'
  | 'auditoria_logs'
  | 'explorer';

const DEFAULT_INVESTIGATIONS: CheckUserInvestigation[] = [
  {
    id: 'cu-1',
    caseCode: 'CU-2026-08',
    primaryUser: 'VandalMaster_99',
    suspectedAccounts: ['EditorFantoche1', 'AnonimoFake_SP', 'TestBotClone', 'WikiClone2026'],
    status: 'confirmado',
    ipRange: '189.34.120.0/24 (ASN 28573 - Claro Brasil)',
    userAgentMatch: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/129.0.0.0 Safari/537.36 (100% ID Match)',
    confidenceScore: 98,
    findings:
      'As quatro contas operaram a partir do mesmo bloco de IPv4 e User-Agent em um intervalo de menos de 10 minutos, realizando reversões coordenadas e vandalismo em série na página inicial.',
    requestedBy: 'ModeradorGeral',
    auditedBy: 'Burocrata_Wazzima',
    sanctionsApplied: ['Bloqueio permanente em cascata', 'Proteção de range IP contra criação de contas'],
    createdAt: '2026-10-10T11:45:00Z',
    updatedAt: '2026-10-10T14:20:00Z',
  },
  {
    id: 'cu-2',
    caseCode: 'CU-2026-09',
    primaryUser: 'TechEditorBR',
    suspectedAccounts: ['DevReviewer_X', 'CodeAnalyst_2'],
    status: 'sob_analise',
    ipRange: '177.18.90.0/22 (ASN 18881 - Vivo Telecom)',
    userAgentMatch: 'Firefox/131.0 on Linux x86_64 (Parcialmente coincidente)',
    confidenceScore: 65,
    findings:
      'Contas editam os mesmos tópicos de programação e microsserviços. Há coincidência de provedor de internet, porém horários de edição divergem significativamente. Em análise aprofundada de sessão.',
    requestedBy: 'Sysop_Renato',
    sanctionsApplied: [],
    createdAt: '2026-10-11T16:00:00Z',
    updatedAt: '2026-10-11T19:30:00Z',
  },
  {
    id: 'cu-3',
    caseCode: 'CU-2026-07',
    primaryUser: 'EscritorCuritiba',
    suspectedAccounts: ['HistoriadorPR'],
    status: 'inconclusivo',
    ipRange: '201.24.110.0/24 (ASN 26599)',
    userAgentMatch: 'Safari iOS 18 (Discrepante)',
    confidenceScore: 22,
    findings:
      'Apenas coincidência de geolocalização no mesmo estado. Nenhuma sobreposição de rede móvel ou comportamento abusivo detectado. Suspeita infundada.',
    requestedBy: 'EditorComunitario',
    auditedBy: 'Burocrata_Wazzima',
    sanctionsApplied: ['Caso arquivado sem sanções'],
    createdAt: '2026-10-06T08:10:00Z',
    updatedAt: '2026-10-07T10:00:00Z',
  },
];

const VERIFICATION_STATUS_META: Record<
  AccountVerificationStatus,
  { label: string; badgeClass: string }
> = {
  nao_verificada: {
    label: 'Não Verificada',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  em_analise: {
    label: 'Em Análise',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  verificada_legitima: {
    label: 'Verificada Legítima',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  conta_alternativa_declarada: {
    label: 'Alt Declarada',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  suspeita_vinculo: {
    label: 'Suspeita de Vínculo',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  fantoche_confirmado: {
    label: 'Fantoche Confirmado',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  bloqueada_evasao: {
    label: 'Evasão de Bloqueio',
    badgeClass: 'bg-red-100 text-red-900 border-red-300',
  },
};

const PAIR_STATUS_META: Record<
  LinkedAccountPairStatus,
  { label: string; badgeClass: string }
> = {
  pendente: {
    label: 'Pendente',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  confirmado_vinculo: {
    label: 'Vínculo Confirmado',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  conta_alternativa_legitima: {
    label: 'Alt Legítima',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  descartado_falso_positivo: {
    label: 'Falso Positivo',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  sancionado: {
    label: 'Sancionado',
    badgeClass: 'bg-red-100 text-red-900 border-red-300',
  },
};

const TRUST_LEVEL_META: Record<AccountTrustLevel, { label: string; badgeClass: string }> = {
  alto: { label: 'Alto', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  medio: { label: 'Médio', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  baixo: { label: 'Baixo', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  restrito: { label: 'Restrito', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' },
};

const SEVERITY_BADGE_MAP: Record<'critico' | 'alto' | 'medio' | 'baixo', string> = {
  critico: 'bg-rose-600 text-white',
  alto: 'bg-orange-500 text-white',
  medio: 'bg-amber-100 text-amber-900 border border-amber-300',
  baixo: 'bg-slate-100 text-slate-700 border border-slate-200',
};

const PRECISION_LEVEL_META: Record<
  PrecisionConfidenceLevel,
  { label: string; badgeClass: string }
> = {
  muito_alta: {
    label: 'Precisão Muito Alta',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  alta: {
    label: 'Alta Precisão',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  media: {
    label: 'Precisão Média',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  baixa: {
    label: 'Precisão Baixa',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

const FP_RISK_META: Record<FalsePositiveRiskLevel, { label: string; badgeClass: string }> = {
  baixo: {
    label: 'Risco FP: Baixo',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  moderado: {
    label: 'Risco FP: Moderado',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  elevado: {
    label: 'Risco FP: Elevado',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

const RANGE_SCOPE_LABELS: Record<CheckUserRangeBlockScope, string> = {
  account_creation: 'Criação de Contas',
  editing: 'Edições e Revisões',
  full_access: 'Acesso Total (Leitura/Escrita)',
};

const AUDIT_ACTION_LABELS: Record<CheckUserAuditAction, string> = {
  target_query: 'Consulta Telemática',
  auto_link_scan: 'Varredura Automática',
  pair_disposition: 'Decisão de Vínculo',
  verification_update: 'Edição de Verificação',
  range_block_create: 'Bloqueio CIDR/ASN',
  range_block_toggle: 'Alteração de Faixa',
  account_compare: 'Comparação 2x',
  dossier_export: 'Exportação de Dossiê',
  case_action: 'Caso Formal',
};

export const CheckUserVerification: React.FC<CheckUserProps> = ({ currentUser }) => {
  const [activeTab, setActiveTab] = useState<CheckUserTab>('avaliacao_automatica');

  // Shared Firestore state
  const [users, setUsers] = useState<UserSession[]>([]);
  const [telemetries, setTelemetries] = useState<AccountTelemetrySnapshot[]>([]);
  const [verifications, setVerifications] = useState<AccountVerificationRecord[]>([]);
  const [evaluations, setEvaluations] = useState<LinkedAccountEvaluation[]>([]);
  const [investigations, setInvestigations] = useState<CheckUserInvestigation[]>([]);
  const [rangeBlocks, setRangeBlocks] = useState<CheckUserRangeBlock[]>([]);
  const [auditLogs, setAuditLogs] = useState<CheckUserAuditLog[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Feedback banner (no window.alert)
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Auto-evaluation controls
  const [minPairScore, setMinPairScore] = useState<number>(25);
  const [temporalWindowMinutes, setTemporalWindowMinutes] = useState<number>(45);
  const [includeDeclaredAlts, setIncludeDeclaredAlts] = useState<boolean>(true);
  const [enableIdfAttenuation, setEnableIdfAttenuation] = useState<boolean>(true);
  const [enableExculpatorySignals, setEnableExculpatorySignals] = useState<boolean>(true);
  const [isRunningAutoScan, setIsRunningAutoScan] = useState(false);
  const [lastScanAt, setLastScanAt] = useState<string | null>(null);
  const [pairFilter, setPairFilter] = useState<string>('active');
  const [precisionFilter, setPrecisionFilter] = useState<'all' | 'high_precision' | 'low_fp_risk'>('all');
  const [pairSearch, setPairSearch] = useState('');
  const [busyPairId, setBusyPairId] = useState<string | null>(null);

  // Comparator 2x & Timeline state
  const [compareAccountA, setCompareAccountA] = useState<string>('');
  const [compareAccountB, setCompareAccountB] = useState<string>('');
  const [comparisonResult, setComparisonResult] = useState<TwoAccountComparisonResult | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  // Verification management tab state
  const [verifSearch, setVerifSearch] = useState('');
  const [verifStatusFilter, setVerifStatusFilter] = useState<string>('all');
  const [editingVerification, setEditingVerification] = useState<{
    userId: string;
    username: string;
    verificationStatus: AccountVerificationStatus;
    trustLevel: AccountTrustLevel;
    declaredPrimaryAccount: string;
    notes: string;
    autoRiskScore: number;
    precisionConfidence?: PrecisionConfidenceLevel;
    linkedAccountIds: string[];
    linkedUsernames: string[];
    evidenceSummary: string;
    autoEvaluatedAt: string;
  } | null>(null);
  const [isSavingVerification, setIsSavingVerification] = useState(false);
  const [verifComplianceAck, setVerifComplianceAck] = useState(false);

  // CIDR / ASN range blocks state
  const [newBlockPattern, setNewBlockPattern] = useState('');
  const [newBlockType, setNewBlockType] = useState<CheckUserRangeBlockType>('cidr');
  const [newBlockScope, setNewBlockScope] = useState<CheckUserRangeBlockScope>('editing');
  const [newBlockDurationHours, setNewBlockDurationHours] = useState<string>('168'); // 7 days
  const [newBlockReason, setNewBlockReason] = useState('');
  const [newBlockCaseCode, setNewBlockCaseCode] = useState('');
  const [isSavingBlock, setIsSavingBlock] = useState(false);
  const [rangeBlockComplianceAck, setRangeBlockComplianceAck] = useState(false);
  const [cidrTestInput, setCidrTestInput] = useState('');
  const [cidrTestResult, setCidrTestResult] = useState<{
    checked: string;
    matches: CheckUserRangeBlock[];
  } | null>(null);

  // Investigations tab state
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [newPrimaryUser, setNewPrimaryUser] = useState('');
  const [newSuspects, setNewSuspects] = useState('');
  const [newIpRange, setNewIpRange] = useState('');
  const [newFindings, setNewFindings] = useState('');

  // Query tool state
  const [queryTarget, setQueryTarget] = useState('');
  const [queryJustification, setQueryJustification] = useState(
    'Investigação preventiva de contas múltiplas (sockpuppets)'
  );
  const [queryReport, setQueryReport] = useState<TargetAccountQueryReport | null>(null);
  const [isQuerying, setIsQuerying] = useState(false);

  // Audit Log filter state
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');

  const showBanner = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      setStatusBanner({ type, message });
    },
    []
  );

  const logCheckUserAction = useCallback(
    async (
      action: CheckUserAuditAction,
      target: string,
      justification: string,
      resultSummary: string
    ) => {
      const saved = await recordCheckUserAuditLogToFirestore({
        action,
        actor: currentUser,
        target,
        justification,
        resultSummary,
      });
      if (saved) {
        setAuditLogs(prev => [saved, ...prev.filter(l => l.id !== saved.id)].slice(0, 150));
      }
      api
        .createServerCheckUserAuditLog({
          action,
          target,
          justification,
          resultSummary,
        })
        .catch(() => {});
    },
    [currentUser]
  );

  // Initial load & real-time subscriptions
  useEffect(() => {
    let isMounted = true;
    setIsLoadingData(true);

    Promise.all([
      fetchUsersFromFirestore().catch(() => []),
      fetchAccountTelemetriesFromFirestore().catch(() => []),
      fetchAccountVerificationsFromFirestore().catch(() => []),
      fetchLinkedAccountEvaluationsFromFirestore().catch(() => []),
      fetchCheckUserInvestigationsFromFirestore().catch(() => []),
      fetchCheckUserRangeBlocksFromFirestore().catch(() => []),
      fetchCheckUserAuditLogsFromFirestore(150).catch(() => []),
    ])
      .then(
        ([
          cloudUsers,
          cloudTelemetries,
          cloudVerifications,
          cloudEvaluations,
          cloudCases,
          cloudRangeBlocks,
          cloudAuditLogs,
        ]) => {
          if (!isMounted) return;
          setUsers(cloudUsers || []);
          setTelemetries(cloudTelemetries || []);
          setVerifications(cloudVerifications || []);
          setEvaluations(cloudEvaluations || []);
          setInvestigations(cloudCases || []);
          setRangeBlocks(cloudRangeBlocks || []);
          setAuditLogs(cloudAuditLogs || []);
          if ((cloudEvaluations || []).length > 0) {
            setLastScanAt(cloudEvaluations[0].evaluatedAt);
          }
          if ((cloudUsers || []).length >= 2) {
            setCompareAccountA(prev => prev || cloudUsers[0].id);
            setCompareAccountB(prev => prev || cloudUsers[1].id);
          }
          setIsLoadingData(false);
        }
      )
      .catch(err => {
        console.warn('CheckUser initial sync notice:', err);
        if (isMounted) setIsLoadingData(false);
      });

    const unsubCases = subscribeToCheckUserInvestigationsFromFirestore(updated => {
      if (isMounted) setInvestigations(updated || []);
    });
    const unsubVerifs = subscribeToAccountVerificationsFromFirestore(updated => {
      if (isMounted) setVerifications(updated || []);
    });
    const unsubEvals = subscribeToLinkedAccountEvaluationsFromFirestore(updated => {
      if (isMounted) setEvaluations(updated || []);
    });
    const unsubBlocks = subscribeToCheckUserRangeBlocksFromFirestore(updated => {
      if (isMounted) setRangeBlocks(updated || []);
    });
    const unsubLogs = subscribeToCheckUserAuditLogsFromFirestore(updated => {
      if (isMounted) setAuditLogs(updated || []);
    });

    return () => {
      isMounted = false;
      unsubCases();
      unsubVerifs();
      unsubEvals();
      unsubBlocks();
      unsubLogs();
    };
  }, []);

  // Helper to download or copy anonymized dossier
  const handleDownloadDossier = useCallback(
    async (
      title: string,
      opts: {
        comparison?: TwoAccountComparisonResult | null;
        investigation?: CheckUserInvestigation | null;
        clusters?: LinkedAccountCluster[];
        copyOnly?: boolean;
      }
    ) => {
      const md = buildAnonymizedCheckUserDossierMarkdown({
        title,
        generatedBy: currentUser?.username || 'Auditor CheckUser',
        comparison: opts.comparison,
        investigation: opts.investigation,
        clusters: opts.clusters,
      });

      if (opts.copyOnly) {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard) {
            await navigator.clipboard.writeText(md);
            showBanner('success', `Dossiê anonimizado "${title}" copiado para a área de transferência.`);
          } else {
            showBanner('info', 'Área de transferência indisponível neste ambiente.');
          }
        } catch {
          showBanner('error', 'Não foi possível copiar o dossiê para a área de transferência.');
        }
      } else {
        try {
          const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `checkuser-dossie-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showBanner('success', `Dossiê anonimizado "${title}" exportado em Markdown.`);
        } catch {
          showBanner('error', 'Não foi possível gerar o arquivo de exportação.');
        }
      }

      logCheckUserAction(
        'dossier_export',
        title,
        'Exportação de dossiê técnico anonimizado',
        opts.copyOnly ? 'Cópia para área de transferência' : 'Download de relatório Markdown'
      ).catch(() => {});
    },
    [currentUser?.username, logCheckUserAction, showBanner]
  );

  // Execute Side-by-Side Comparison
  const runSideBySideComparison = useCallback(
    async (idA: string, idB: string) => {
      if (!idA || !idB || idA === idB) {
        showBanner('error', 'Selecione duas contas distintas para executar a comparação lado-a-lado.');
        return;
      }
      setIsComparing(true);
      try {
        const [
          cloudUsers,
          cloudTelemetry,
          vpnLogs,
          recentEvents,
          spamIncidents,
          articleVotes,
          cloudVerifs,
        ] = await Promise.all([
          fetchUsersFromFirestore().catch(() => users),
          fetchAccountTelemetriesFromFirestore().catch(() => telemetries),
          fetchVpnDetectionsFromFirestore().catch(() => []),
          fetchRecentEventsAndRevisionsFromFirestore(200).catch(() => []),
          fetchSpamIncidentsFromFirestore(120).catch(() => []),
          fetchRecentArticleVotesFromFirestore(250).catch(() => []),
          fetchAccountVerificationsFromFirestore().catch(() => verifications),
        ]);

        const effectiveUsers = cloudUsers.length > 0 ? cloudUsers : users;
        const res = compareTwoAccountsDetailed(idA, idB, {
          users: effectiveUsers,
          telemetry: cloudTelemetry,
          vpnDetections: vpnLogs,
          events: recentEvents,
          spamIncidents,
          votes: articleVotes,
          existingVerifications: cloudVerifs,
          config: {
            temporalWindowMinutes,
            enableIdfAttenuation,
            enableExculpatorySignals,
          },
        });

        if (!res) {
          showBanner('error', 'Não foi possível localizar ambas as contas para comparação.');
          return;
        }

        setComparisonResult(res);
        logCheckUserAction(
          'account_compare',
          `${res.accountA.username} ↔ ${res.accountB.username}`,
          'Comparativo técnico lado-a-lado e linha do tempo CheckUser',
          `Score ${res.pairEvaluation?.score ?? 0}% • Precisão ${res.precisionBreakdown?.precisionLevel || 'media'} • ${res.sharedArticles.length} artigo(s) em comum • ${res.coordinatedBurstCount} rajada(s).`
        ).catch(() => {});
      } catch (err: any) {
        showBanner('error', `Falha ao comparar contas: ${err?.message || 'erro inesperado'}`);
      } finally {
        setIsComparing(false);
      }
    },
    [
      enableExculpatorySignals,
      enableIdfAttenuation,
      logCheckUserAction,
      showBanner,
      telemetries,
      temporalWindowMinutes,
      users,
      verifications,
    ]
  );

  // Pre-fill target query if opened from UserManagement row action
  const executeTargetQuery = useCallback(
    async (target: string, justificationOverride?: string) => {
      const clean = target.trim();
      if (!clean) return;
      const reasonText =
        (justificationOverride || queryJustification).trim() ||
        'Consulta telemática CheckUser de rotina';
      setIsQuerying(true);
      try {
        const [
          cloudUsers,
          cloudTelemetry,
          vpnLogs,
          recentEvents,
          spamIncidents,
          articleVotes,
          cloudVerifs,
        ] = await Promise.all([
          fetchUsersFromFirestore().catch(() => users),
          fetchAccountTelemetriesFromFirestore().catch(() => telemetries),
          fetchVpnDetectionsFromFirestore().catch(() => []),
          fetchRecentEventsAndRevisionsFromFirestore(150).catch(() => []),
          fetchSpamIncidentsFromFirestore(100).catch(() => []),
          fetchRecentArticleVotesFromFirestore(200).catch(() => []),
          fetchAccountVerificationsFromFirestore().catch(() => verifications),
        ]);

        const effectiveUsers = cloudUsers.length > 0 ? cloudUsers : users;
        setUsers(effectiveUsers);
        setTelemetries(cloudTelemetry);

        const report = evaluateAccountLinksForTarget(clean, {
          users: effectiveUsers,
          telemetry: cloudTelemetry,
          vpnDetections: vpnLogs,
          events: recentEvents,
          spamIncidents,
          votes: articleVotes,
          existingVerifications: cloudVerifs,
          config: {
            temporalWindowMinutes,
            enableIdfAttenuation,
            enableExculpatorySignals,
          },
        });
        setQueryReport(report);

        const summaryText = `${report.relatedAccounts.length} vínculo(s) encontrado(s) (pico ${report.heuristicConfidence}%)`;
        logCheckUserAction('target_query', clean, reasonText, summaryText).catch(() => {});

        writeSystemLog({
          level: 'WARN',
          service: 'CheckUser',
          message: `Consulta telemática CheckUser executada para "${clean}" (${summaryText}, auditada por ${currentUser?.username || 'Burocrata'})`,
          details: {
            target: clean,
            matchedUserId: report.matchedUser?.id || null,
            relatedCount: report.relatedAccounts.length,
            topConfidence: report.heuristicConfidence,
            justification: reasonText,
          },
        }).catch(() => {});
      } catch (err: any) {
        showBanner('error', `Erro na consulta telemática: ${err?.message || 'falha inesperada'}`);
      } finally {
        setIsQuerying(false);
      }
    },
    [
      currentUser?.username,
      enableExculpatorySignals,
      enableIdfAttenuation,
      logCheckUserAction,
      queryJustification,
      showBanner,
      telemetries,
      temporalWindowMinutes,
      users,
      verifications,
    ]
  );

  useEffect(() => {
    try {
      const pendingTarget = localStorage.getItem('checkuser_focus_target');
      if (pendingTarget && users.length > 0) {
        localStorage.removeItem('checkuser_focus_target');
        setQueryTarget(pendingTarget);
        setActiveTab('ferramenta_consulta');
        executeTargetQuery(pendingTarget);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, [users.length, executeTargetQuery]);

  // Derived maps & clusters
  const usersById = useMemo(() => {
    const map = new Map<string, UserSession>();
    users.forEach(u => map.set(u.id, u));
    return map;
  }, [users]);

  const verificationsByUserId = useMemo(() => {
    const map = new Map<string, AccountVerificationRecord>();
    verifications.forEach(v => map.set(v.userId, v));
    return map;
  }, [verifications]);

  const clusters: LinkedAccountCluster[] = useMemo(() => {
    return buildLinkedAccountClusters(evaluations, usersById, Math.max(35, minPairScore));
  }, [evaluations, usersById, minPairScore]);

  const activeRangeBlocksCount = useMemo(
    () => rangeBlocks.filter(b => isRangeBlockActive(b)).length,
    [rangeBlocks]
  );

  const autoStats = useMemo(() => {
    const suspiciousPairs = evaluations.filter(
      p => p.status !== 'descartado_falso_positivo' && p.status !== 'conta_alternativa_legitima'
    );
    const highPrecisionPairs = suspiciousPairs.filter(
      p => p.precisionLevel === 'muito_alta' || p.precisionLevel === 'alta'
    );
    const banEvasions = suspiciousPairs.filter(p => p.hasBanEvasion);
    const verifiedLegit = verifications.filter(
      v => v.verificationStatus === 'verificada_legitima'
    );
    const confirmedSockpuppets = verifications.filter(
      v =>
        v.verificationStatus === 'fantoche_confirmado' ||
        v.verificationStatus === 'bloqueada_evasao'
    );
    return {
      suspiciousPairsCount: suspiciousPairs.length,
      highPrecisionCount: highPrecisionPairs.length,
      banEvasionCount: banEvasions.length,
      clustersCount: clusters.length,
      verifiedCount: verifiedLegit.length,
      confirmedSockpuppetsCount: confirmedSockpuppets.length,
    };
  }, [evaluations, clusters.length, verifications]);

  // Automatic link evaluation sweep
  const handleRunAutoEvaluation = async () => {
    setIsRunningAutoScan(true);
    try {
      const [
        cloudUsers,
        cloudTelemetry,
        vpnLogs,
        recentEvents,
        spamIncidents,
        articleVotes,
        cloudVerifs,
        cloudEvals,
      ] = await Promise.all([
        fetchUsersFromFirestore().catch(() => users),
        fetchAccountTelemetriesFromFirestore().catch(() => telemetries),
        fetchVpnDetectionsFromFirestore().catch(() => []),
        fetchRecentEventsAndRevisionsFromFirestore(200).catch(() => []),
        fetchSpamIncidentsFromFirestore(120).catch(() => []),
        fetchRecentArticleVotesFromFirestore(250).catch(() => []),
        fetchAccountVerificationsFromFirestore().catch(() => verifications),
        fetchLinkedAccountEvaluationsFromFirestore().catch(() => evaluations),
      ]);

      const report = evaluateAllAccountLinks({
        users: cloudUsers,
        telemetry: cloudTelemetry,
        vpnDetections: vpnLogs,
        events: recentEvents,
        spamIncidents,
        votes: articleVotes,
        existingVerifications: cloudVerifs,
        existingEvaluations: cloudEvals,
        config: {
          minPairScore,
          clusterThreshold: Math.max(35, minPairScore),
          temporalWindowMinutes,
          includeDeclaredAlts,
          enableIdfAttenuation,
          enableExculpatorySignals,
        },
      });

      api
        .evaluateServerLinkedAccounts({
          minPairScore,
          clusterThreshold: Math.max(35, minPairScore),
          temporalWindowMinutes,
          includeDeclaredAlts,
          enableIdfAttenuation,
          enableExculpatorySignals,
          users: cloudUsers,
          telemetry: cloudTelemetry,
        })
        .catch(() => {});

      for (const pair of report.pairs.slice(0, 60)) {
        await saveLinkedAccountEvaluationToFirestore(pair).catch(() => {});
      }
      for (const proposal of report.verificationProposals) {
        const prev = cloudVerifs.find(v => v.userId === proposal.userId);
        const shouldPersist =
          !prev ||
          prev.autoRiskScore !== proposal.autoRiskScore ||
          prev.verificationStatus !== proposal.verificationStatus ||
          prev.linkedAccountIds.length !== proposal.linkedAccountIds.length;
        if (shouldPersist) {
          await saveAccountVerificationToFirestore(proposal).catch(() => {});
        }
      }

      setUsers(cloudUsers);
      setTelemetries(cloudTelemetry);
      setEvaluations(report.pairs);
      setVerifications(report.verificationProposals);
      setLastScanAt(report.evaluatedAt);

      logCheckUserAction(
        'auto_link_scan',
        `${report.totalAccountsAnalyzed} contas`,
        `Varredura automática (score >= ${minPairScore}%, janela ${temporalWindowMinutes}m)`,
        `${report.pairs.length} par(es) correlacionado(s), ${report.clusters.length} cluster(s), ${report.stats.banEvasionAlertsCount} alerta(s) de evasão.`
      ).catch(() => {});

      await writeSystemLog({
        level: report.stats.banEvasionAlertsCount > 0 ? 'WARN' : 'INFO',
        service: 'CheckUserAutoEvaluator',
        message: `Varredura automática CheckUser concluída por ${currentUser?.username || 'Auditor'}: ${report.totalAccountsAnalyzed} contas, ${report.pairs.length} pares correlacionados, ${report.clusters.length} cluster(s).`,
        details: report.stats,
      }).catch(() => {});

      showBanner(
        report.stats.banEvasionAlertsCount > 0 ? 'info' : 'success',
        `Varredura concluída: ${report.totalAccountsAnalyzed} contas analisadas, ${report.pairs.length} par(es) ligado(s) e ${report.clusters.length} cluster(s) detectado(s).`
      );
    } catch (err: any) {
      showBanner('error', `Falha na varredura automática: ${err?.message || 'erro desconhecido'}`);
    } finally {
      setIsRunningAutoScan(false);
    }
  };

  // Pair disposition actions
  const handleUpdatePairDisposition = async (
    pair: LinkedAccountEvaluation,
    newStatus: LinkedAccountPairStatus,
    options?: { openCase?: boolean; banSuspect?: boolean }
  ) => {
    setBusyPairId(pair.id);
    const nowIso = new Date().toISOString();
    const reviewer = currentUser?.username || 'Burocrata CheckUser';
    const reviewerUid = currentUser?.id;

    try {
      let createdCaseId = pair.investigationId;

      if (options?.openCase && !createdCaseId) {
        const userA = usersById.get(pair.accountAId);
        const userB = usersById.get(pair.accountBId);
        const primary =
          (userA?.editCount || 0) >= (userB?.editCount || 0) ? pair.accountAName : pair.accountBName;
        const secondary = primary === pair.accountAName ? pair.accountBName : pair.accountAName;
        const telA = telemetries.find(t => t.userId === pair.accountAId);
        const telB = telemetries.find(t => t.userId === pair.accountBId);

        const newCase: CheckUserInvestigation = {
          id: `cu-auto-${Date.now()}`,
          caseCode: `CU-${new Date().getFullYear()}-${(investigations.length + 11)
            .toString()
            .padStart(2, '0')}`,
          primaryUser: primary,
          suspectedAccounts: [secondary],
          status: newStatus === 'sancionado' ? 'confirmado' : 'sob_analise',
          ipRange: telA?.subnetPrefix || telB?.subnetPrefix || 'Correlação multi-sinal',
          userAgentMatch: telA?.userAgentFamily || telB?.userAgentFamily || 'Avaliação automática',
          confidenceScore: pair.score,
          findings: `${pair.summary} Sinais detectados: ${pair.signalSummaries.join('; ')}.`,
          requestedBy: reviewer,
          auditedBy: reviewer,
          sanctionsApplied: options?.banSuspect
            ? [`Bloqueio preventivo da conta ${secondary} por ligação (${pair.score}%)`]
            : [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await saveCheckUserInvestigationToFirestore(newCase);
        createdCaseId = newCase.id;
        setInvestigations(prev => [newCase, ...prev.filter(i => i.id !== newCase.id)]);
      }

      if (options?.banSuspect) {
        const userA = usersById.get(pair.accountAId);
        const userB = usersById.get(pair.accountBId);
        const suspectUser =
          userA?.isBanned && !userB?.isBanned
            ? userB
            : userB?.isBanned && !userA?.isBanned
            ? userA
            : (userA?.editCount || 0) <= (userB?.editCount || 0)
            ? userA
            : userB;

        if (suspectUser && suspectUser.id !== currentUser?.id) {
          const reason = pair.hasBanEvasion
            ? `Evasão de bloqueio detectada automaticamente (vínculo ${pair.score}%)`
            : `Uso abusivo de múltiplas contas / fantoche confirmado (${pair.score}%)`;
          await api.banUser(suspectUser.id, reason).catch(() => {});
          setUsers(prev =>
            prev.map(u => (u.id === suspectUser.id ? { ...u, isBanned: true, banReason: reason } : u))
          );

          const prevVerif = verificationsByUserId.get(suspectUser.id);
          const updatedSuspectVerif: AccountVerificationRecord = {
            id: suspectUser.id,
            userId: suspectUser.id,
            username: suspectUser.username,
            verificationStatus: pair.hasBanEvasion ? 'bloqueada_evasao' : 'fantoche_confirmado',
            trustLevel: 'restrito',
            autoRiskScore: Math.max(pair.score, prevVerif?.autoRiskScore || 0),
            linkedAccountIds: prevVerif?.linkedAccountIds || [
              suspectUser.id === pair.accountAId ? pair.accountBId : pair.accountAId,
            ],
            linkedUsernames: prevVerif?.linkedUsernames || [
              suspectUser.id === pair.accountAId ? pair.accountBName : pair.accountAName,
            ],
            evidenceSummary: reason,
            autoEvaluatedAt: prevVerif?.autoEvaluatedAt || nowIso,
            reviewedBy: reviewer,
            reviewedByUid: reviewerUid,
            reviewedAt: nowIso,
            updatedAt: nowIso,
          };
          await saveAccountVerificationToFirestore(updatedSuspectVerif);
        }
      } else if (newStatus === 'conta_alternativa_legitima') {
        const userA = usersById.get(pair.accountAId);
        const userB = usersById.get(pair.accountBId);
        const primary =
          (userA?.editCount || 0) >= (userB?.editCount || 0) ? pair.accountAName : pair.accountBName;
        const altId = primary === pair.accountAName ? pair.accountBId : pair.accountAId;
        const altName = primary === pair.accountAName ? pair.accountBName : pair.accountAName;
        const prevVerif = verificationsByUserId.get(altId);
        await saveAccountVerificationToFirestore({
          id: altId,
          userId: altId,
          username: altName,
          verificationStatus: 'conta_alternativa_declarada',
          trustLevel: 'alto',
          autoRiskScore: prevVerif?.autoRiskScore || pair.score,
          linkedAccountIds: prevVerif?.linkedAccountIds || [
            altId === pair.accountAId ? pair.accountBId : pair.accountAId,
          ],
          linkedUsernames: prevVerif?.linkedUsernames || [primary],
          declaredPrimaryAccount: primary,
          evidenceSummary: `Conta alternativa autorizada vinculada a ${primary}.`,
          autoEvaluatedAt: prevVerif?.autoEvaluatedAt || nowIso,
          reviewedBy: reviewer,
          reviewedByUid: reviewerUid,
          reviewedAt: nowIso,
          updatedAt: nowIso,
        });
      } else if (newStatus === 'confirmado_vinculo') {
        for (const uid of [pair.accountAId, pair.accountBId]) {
          const prevVerif = verificationsByUserId.get(uid);
          const uname = uid === pair.accountAId ? pair.accountAName : pair.accountBName;
          await saveAccountVerificationToFirestore({
            id: uid,
            userId: uid,
            username: uname,
            verificationStatus: pair.hasBanEvasion ? 'bloqueada_evasao' : 'suspeita_vinculo',
            trustLevel: pair.hasBanEvasion ? 'restrito' : 'baixo',
            autoRiskScore: Math.max(pair.score, prevVerif?.autoRiskScore || 0),
            linkedAccountIds: prevVerif?.linkedAccountIds || [
              uid === pair.accountAId ? pair.accountBId : pair.accountAId,
            ],
            linkedUsernames: prevVerif?.linkedUsernames || [
              uid === pair.accountAId ? pair.accountBName : pair.accountAName,
            ],
            evidenceSummary: pair.summary,
            autoEvaluatedAt: prevVerif?.autoEvaluatedAt || nowIso,
            reviewedBy: reviewer,
            reviewedByUid: reviewerUid,
            reviewedAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }

      const updatedPair: LinkedAccountEvaluation = {
        ...pair,
        status: newStatus,
        reviewedBy: reviewer,
        reviewedByUid: reviewerUid,
        reviewedAt: nowIso,
        ...(createdCaseId ? { investigationId: createdCaseId } : {}),
      };

      await saveLinkedAccountEvaluationToFirestore(updatedPair);
      api
        .updateServerLinkedPairStatus(pair.id, {
          status: newStatus,
          investigationId: createdCaseId,
        })
        .catch(() => {});

      logCheckUserAction(
        'pair_disposition',
        `${pair.accountAName} ↔ ${pair.accountBName}`,
        `Disposição manual de par avaliado (${pair.score}%)`,
        `Status definido para ${PAIR_STATUS_META[newStatus].label}${options?.banSuspect ? ' + conta bloqueada' : ''}.`
      ).catch(() => {});

      setEvaluations(prev => prev.map(p => (p.id === pair.id ? updatedPair : p)));
      showBanner(
        'success',
        `Disposição do par ${pair.accountAName} ↔ ${pair.accountBName} atualizada para "${PAIR_STATUS_META[newStatus].label}".`
      );
    } catch (err: any) {
      showBanner('error', `Erro ao atualizar vínculo: ${err?.message || 'tente novamente'}`);
    } finally {
      setBusyPairId(null);
    }
  };

  // Create formal investigation from a whole cluster
  const handleCreateCaseFromCluster = async (cluster: LinkedAccountCluster) => {
    const nowIso = new Date().toISOString();
    const reviewer = currentUser?.username || 'Burocrata CheckUser';
    const suspects = cluster.memberUsernames.filter(name => name !== cluster.hubUsername);

    const newCase: CheckUserInvestigation = {
      id: `cu-cluster-${Date.now()}`,
      caseCode: `CU-${new Date().getFullYear()}-${(investigations.length + 12)
        .toString()
        .padStart(2, '0')}`,
      primaryUser: cluster.hubUsername,
      suspectedAccounts: suspects,
      status: cluster.hasBannedMember ? 'confirmado' : 'sob_analise',
      ipRange: `Cluster ${cluster.clusterId} (${cluster.signalCategories.join(', ')})`,
      userAgentMatch: 'Correlação em grafo multi-sinal',
      confidenceScore: cluster.maxScore,
      findings: `${cluster.summary} Contas interligadas em ${cluster.pairCount} par(es) avaliado(s).`,
      requestedBy: reviewer,
      auditedBy: cluster.hasBannedMember ? reviewer : undefined,
      sanctionsApplied: cluster.hasBannedMember
        ? ['Alerta automático de evasão de bloqueio no cluster']
        : [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      await saveCheckUserInvestigationToFirestore(newCase);
      setInvestigations(prev => [newCase, ...prev.filter(c => c.id !== newCase.id)]);
      setActiveTab('investigacoes');
      logCheckUserAction(
        'case_action',
        newCase.caseCode,
        `Autuação automática a partir de cluster (${cluster.memberUsernames.length} contas)`,
        `Caso formal criado para núcleo ${cluster.hubUsername}.`
      ).catch(() => {});
      showBanner(
        'success',
        `Caso formal ${newCase.caseCode} aberto para o cluster de ${cluster.hubUsername} (${suspects.length} conta(s) satélite(s)).`
      );
    } catch (err: any) {
      showBanner('error', `Erro ao autuar cluster: ${err?.message || 'falha no Firestore'}`);
    }
  };

  // Range block handlers
  const handleCreateRangeBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPattern = newBlockPattern.trim();
    if (!cleanPattern || !newBlockReason.trim()) return;

    setIsSavingBlock(true);
    const now = new Date();
    const nowIso = now.toISOString();
    const hours = Number(newBlockDurationHours);
    const expiresAt =
      Number.isFinite(hours) && hours > 0
        ? new Date(now.getTime() + hours * 3600_000).toISOString()
        : undefined;

    const normalizedPattern =
      newBlockType === 'asn'
        ? cleanPattern.toUpperCase().startsWith('AS')
          ? cleanPattern.toUpperCase()
          : `AS${cleanPattern.toUpperCase()}`
        : cleanPattern;

    const block: CheckUserRangeBlock = {
      id: `rb-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
      pattern: normalizedPattern,
      blockType: newBlockType,
      scope: newBlockScope,
      reason: newBlockReason.trim(),
      active: true,
      hitCount: 0,
      relatedCaseCode: newBlockCaseCode.trim() || undefined,
      createdBy: currentUser?.username || 'CheckUser',
      createdByUid: currentUser?.id || 'system',
      createdAt: nowIso,
      expiresAt,
      updatedAt: nowIso,
    };

    try {
      const saved = await saveCheckUserRangeBlockToFirestore(block);
      api
        .createServerCheckUserRangeBlock({
          pattern: normalizedPattern,
          blockType: newBlockType,
          scope: newBlockScope,
          reason: newBlockReason.trim(),
          relatedCaseCode: newBlockCaseCode.trim() || undefined,
          expiresInHours: Number.isFinite(hours) && hours > 0 ? hours : undefined,
        })
        .catch(() => {});

      logCheckUserAction(
        'range_block_create',
        normalizedPattern,
        newBlockReason.trim(),
        `Bloqueio ${newBlockType.toUpperCase()} (${RANGE_SCOPE_LABELS[newBlockScope]}) ativado.`
      ).catch(() => {});

      setRangeBlocks(prev => [saved, ...prev.filter(b => b.id !== saved.id)]);
      setNewBlockPattern('');
      setNewBlockReason('');
      setNewBlockCaseCode('');
      setRangeBlockComplianceAck(false);
      showBanner('success', `Bloqueio de faixa "${normalizedPattern}" criado e sincronizado.`);
    } catch (err: any) {
      showBanner('error', `Falha ao salvar bloqueio de faixa: ${err?.message || 'erro desconhecido'}`);
    } finally {
      setIsSavingBlock(false);
    }
  };

  const handleToggleRangeBlock = async (block: CheckUserRangeBlock) => {
    const nextActive = !block.active;
    const updated: CheckUserRangeBlock = {
      ...block,
      active: nextActive,
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveCheckUserRangeBlockToFirestore(updated);
      api.toggleServerCheckUserRangeBlock(block.id, nextActive).catch(() => {});
      logCheckUserAction(
        'range_block_toggle',
        block.pattern,
        nextActive ? 'Reativação de regra de faixa' : 'Pausa de regra de faixa',
        `Status alterado para ${nextActive ? 'Ativo' : 'Pausado'}.`
      ).catch(() => {});
      setRangeBlocks(prev => prev.map(b => (b.id === block.id ? updated : b)));
      showBanner(
        'info',
        `Bloqueio "${block.pattern}" agora está ${nextActive ? 'ATIVO' : 'PAUSADO'}.`
      );
    } catch (err: any) {
      showBanner('error', `Falha ao alterar estado da faixa: ${err?.message || 'erro no Firestore'}`);
    }
  };

  const handleDeleteRangeBlock = async (block: CheckUserRangeBlock) => {
    try {
      await deleteCheckUserRangeBlockFromFirestore(block.id);
      api.deleteServerCheckUserRangeBlock(block.id).catch(() => {});
      setRangeBlocks(prev => prev.filter(b => b.id !== block.id));
      showBanner('success', `Regra "${block.pattern}" removida.`);
    } catch (err: any) {
      showBanner('error', `Erro ao remover regra de faixa: ${err?.message || 'permissão insuficiente'}`);
    }
  };

  const handleRunCidrSimulator = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cidrTestInput.trim();
    if (!clean) return;
    const isAsn = /^as\d+$/i.test(clean) || /^\d{3,10}$/.test(clean);
    const matches = findMatchingRangeBlocks(
      isAsn ? { asn: clean } : { ipOrSubnet: clean },
      rangeBlocks
    );
    setCidrTestResult({ checked: clean, matches });
  };

  // Verification modal save
  const handleSaveEditedVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVerification) return;
    setIsSavingVerification(true);
    const nowIso = new Date().toISOString();
    const reviewer = currentUser?.username || 'Burocrata CheckUser';

    const record: AccountVerificationRecord = {
      id: editingVerification.userId,
      userId: editingVerification.userId,
      username: editingVerification.username,
      verificationStatus: editingVerification.verificationStatus,
      trustLevel: editingVerification.trustLevel,
      autoRiskScore: editingVerification.autoRiskScore,
      linkedAccountIds: editingVerification.linkedAccountIds,
      linkedUsernames: editingVerification.linkedUsernames,
      declaredPrimaryAccount: editingVerification.declaredPrimaryAccount.trim() || undefined,
      evidenceSummary: editingVerification.evidenceSummary,
      autoEvaluatedAt: editingVerification.autoEvaluatedAt || nowIso,
      reviewedBy: reviewer,
      reviewedByUid: currentUser?.id,
      reviewedAt: nowIso,
      notes: editingVerification.notes.trim() || undefined,
      updatedAt: nowIso,
    };

    try {
      await saveAccountVerificationToFirestore(record);
      api
        .updateServerAccountVerification(record.userId, {
          username: record.username,
          verificationStatus: record.verificationStatus,
          trustLevel: record.trustLevel,
          declaredPrimaryAccount: record.declaredPrimaryAccount,
          notes: record.notes,
        })
        .catch(() => {});

      logCheckUserAction(
        'verification_update',
        record.username,
        record.notes || 'Revisão manual de status de verificação',
        `Status: ${VERIFICATION_STATUS_META[record.verificationStatus].label} • Confiança: ${record.trustLevel}.`
      ).catch(() => {});

      setVerifications(prev => {
        const filteredList = prev.filter(v => v.userId !== record.userId);
        return [record, ...filteredList];
      });
      setEditingVerification(null);
      setVerifComplianceAck(false);
      showBanner(
        'success',
        `Status de verificação de "${record.username}" salvo como "${VERIFICATION_STATUS_META[record.verificationStatus].label}".`
      );
    } catch (err: any) {
      showBanner('error', `Erro ao salvar verificação: ${err?.message || 'falha no Firestore'}`);
    } finally {
      setIsSavingVerification(false);
    }
  };

  // Formal investigations actions
  const handleSeedToFirestore = async () => {
    setIsSeeding(true);
    try {
      for (const item of DEFAULT_INVESTIGATIONS) {
        await saveCheckUserInvestigationToFirestore(item);
      }
      const fresh = await fetchCheckUserInvestigationsFromFirestore();
      setInvestigations(fresh || []);
      showBanner('success', 'Casos modelo CheckUser sincronizados no Cloud Firestore.');
    } catch (e: any) {
      showBanner('error', `Falha ao gravar casos modelo: ${e?.message || 'erro desconhecido'}`);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleDeleteInvestigation = async (id: string) => {
    try {
      await deleteCheckUserInvestigationFromFirestore(id);
      setInvestigations(prev => prev.filter(i => i.id !== id));
      setConfirmDeleteId(null);
      showBanner('success', 'Investigação removida do Firestore.');
    } catch (e: any) {
      showBanner('error', `Erro ao remover investigação: ${e?.message || 'erro desconhecido'}`);
    }
  };

  const handleCreateInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrimaryUser.trim()) return;

    const newCase: CheckUserInvestigation = {
      id: `cu-${Date.now()}`,
      caseCode: `CU-${new Date().getFullYear()}-${(investigations.length + 10)
        .toString()
        .padStart(2, '0')}`,
      primaryUser: newPrimaryUser.trim(),
      suspectedAccounts: newSuspects
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      status: 'sob_analise',
      ipRange: newIpRange.trim() || 'Sub-rede em apuração telemática',
      userAgentMatch: 'Em cruzamento automatizado de logs',
      confidenceScore: 75,
      findings:
        newFindings.trim() || 'Investigação aberta por suspeita de contas múltiplas abusivas.',
      requestedBy: currentUser?.username || 'CheckUser Oficial',
      sanctionsApplied: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      await saveCheckUserInvestigationToFirestore(newCase);
      setInvestigations(prev => [newCase, ...prev.filter(c => c.id !== newCase.id)]);
      setIsModalOpen(false);
      setNewPrimaryUser('');
      setNewSuspects('');
      setNewIpRange('');
      setNewFindings('');
      logCheckUserAction(
        'case_action',
        newCase.caseCode,
        'Abertura manual de investigação CheckUser',
        `Conta principal: ${newCase.primaryUser}`
      ).catch(() => {});
      showBanner('success', `Investigação ${newCase.caseCode} autuada com sucesso.`);
    } catch (err: any) {
      showBanner('error', `Falha ao abrir investigação: ${err?.message || 'erro no Firestore'}`);
    }
  };

  const handleUpdateInvestigationStatus = async (
    item: CheckUserInvestigation,
    nextStatus: CheckUserInvestigation['status']
  ) => {
    const updated: CheckUserInvestigation = {
      ...item,
      status: nextStatus,
      auditedBy: currentUser?.username || item.auditedBy || 'Burocrata CheckUser',
      updatedAt: new Date().toISOString(),
    };
    try {
      await saveCheckUserInvestigationToFirestore(updated);
      setInvestigations(prev => prev.map(c => (c.id === item.id ? updated : c)));
      logCheckUserAction(
        'case_action',
        item.caseCode,
        'Atualização de parecer em caso CheckUser',
        `Status alterado para ${nextStatus.replace('_', ' ')}.`
      ).catch(() => {});
      showBanner('success', `Caso ${item.caseCode} atualizado para "${nextStatus.replace('_', ' ')}".`);
    } catch (err: any) {
      showBanner('error', `Erro ao atualizar status do caso: ${err?.message || 'tente novamente'}`);
    }
  };

  const handleApplySanction = async (caseId: string, sanction: string) => {
    const target = investigations.find(c => c.id === caseId);
    if (!target) return;

    const updatedCase: CheckUserInvestigation = {
      ...target,
      status: 'confirmado',
      sanctionsApplied: [...target.sanctionsApplied, sanction],
      auditedBy: currentUser?.username || 'Burocrata NotMediaWiki',
      updatedAt: new Date().toISOString(),
    };

    await saveCheckUserInvestigationToFirestore(updatedCase);
    setInvestigations(prev => prev.map(c => (c.id === caseId ? updatedCase : c)));
    logCheckUserAction(
      'case_action',
      target.caseCode,
      'Homologação de sanção CheckUser',
      sanction
    ).catch(() => {});
    showBanner('success', `Sanção registrada no caso ${target.caseCode}.`);
  };

  const handleRunQuerySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeTargetQuery(queryTarget, queryJustification);
  };

  const handleBanFromQueryTool = async (userId: string, username: string, score: number) => {
    if (userId === currentUser?.id) {
      showBanner('error', 'Você não pode bloquear sua própria conta ativa.');
      return;
    }
    const reason = `Bloqueio preventivo CheckUser por vínculo multi-conta (${score}% de correlação)`;
    try {
      await api.banUser(userId, reason).catch(() => {});
      setUsers(prev =>
        prev.map(u => (u.id === userId ? { ...u, isBanned: true, banReason: reason } : u))
      );
      const nowIso = new Date().toISOString();
      const prevVerif = verificationsByUserId.get(userId);
      await saveAccountVerificationToFirestore({
        id: userId,
        userId,
        username,
        verificationStatus: 'fantoche_confirmado',
        trustLevel: 'restrito',
        autoRiskScore: Math.max(score, prevVerif?.autoRiskScore || 0),
        linkedAccountIds: prevVerif?.linkedAccountIds || [],
        linkedUsernames: prevVerif?.linkedUsernames || [],
        evidenceSummary: reason,
        autoEvaluatedAt: prevVerif?.autoEvaluatedAt || nowIso,
        reviewedBy: currentUser?.username || 'CheckUser',
        reviewedByUid: currentUser?.id,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      }).catch(() => {});
      logCheckUserAction(
        'verification_update',
        username,
        reason,
        'Conta bloqueada diretamente pela ferramenta de cruzamento.'
      ).catch(() => {});
      showBanner('success', `Conta "${username}" bloqueada e marcada como fantoche confirmado.`);
      if (queryReport) {
        setQueryReport({
          ...queryReport,
          relatedAccounts: queryReport.relatedAccounts.map(acc =>
            acc.userId === userId ? { ...acc, isBanned: true } : acc
          ),
        });
      }
    } catch (err: any) {
      showBanner('error', `Falha ao bloquear conta: ${err?.message || 'erro desconhecido'}`);
    }
  };

  const handlePreFillRangeBlock = (
    pattern: string,
    blockType: CheckUserRangeBlockType,
    reasonHint: string
  ) => {
    setNewBlockPattern(pattern);
    setNewBlockType(blockType);
    setNewBlockReason(reasonHint);
    setActiveTab('faixas_ip');
  };

  // Filtered views
  const filteredPairs = useMemo(() => {
    return evaluations.filter(pair => {
      if (pairFilter === 'active') {
        if (
          pair.status === 'descartado_falso_positivo' ||
          pair.status === 'conta_alternativa_legitima'
        ) {
          return false;
        }
      } else if (pairFilter === 'ban_evasion') {
        if (!pair.hasBanEvasion || pair.status === 'descartado_falso_positivo') return false;
      } else if (pairFilter !== 'all' && pair.status !== pairFilter) {
        return false;
      }

      if (precisionFilter === 'high_precision') {
        if (pair.precisionLevel !== 'muito_alta' && pair.precisionLevel !== 'alta') return false;
      } else if (precisionFilter === 'low_fp_risk') {
        if (pair.falsePositiveRisk !== 'baixo') return false;
      }

      if (pairSearch.trim()) {
        const q = pairSearch.trim().toLowerCase();
        const hitName =
          pair.accountAName.toLowerCase().includes(q) ||
          pair.accountBName.toLowerCase().includes(q) ||
          pair.summary.toLowerCase().includes(q);
        if (!hitName) return false;
      }
      return true;
    });
  }, [evaluations, pairFilter, precisionFilter, pairSearch]);

  const verificationRows = useMemo(() => {
    const rows = users.map(u => {
      const rec = verificationsByUserId.get(u.id);
      const effectiveStatus: AccountVerificationStatus =
        rec?.verificationStatus ||
        (u.role === 'bureaucrat' || u.role === 'sysop' ? 'verificada_legitima' : 'nao_verificada');
      const effectiveTrust: AccountTrustLevel =
        rec?.trustLevel ||
        (u.isBanned ? 'restrito' : effectiveStatus === 'verificada_legitima' ? 'alto' : 'medio');
      return {
        user: u,
        record: rec,
        verificationStatus: effectiveStatus,
        trustLevel: effectiveTrust,
        autoRiskScore: rec?.autoRiskScore || 0,
        linkedAccountIds: rec?.linkedAccountIds || [],
        linkedUsernames: rec?.linkedUsernames || [],
        declaredPrimaryAccount: rec?.declaredPrimaryAccount || '',
        evidenceSummary:
          rec?.evidenceSummary || 'Aguardando avaliação automática ou revisão manual.',
        autoEvaluatedAt: rec?.autoEvaluatedAt || '',
        reviewedBy: rec?.reviewedBy || '',
        notes: rec?.notes || '',
      };
    });

    return rows
      .filter(row => {
        if (verifStatusFilter !== 'all' && row.verificationStatus !== verifStatusFilter) {
          return false;
        }
        if (verifSearch.trim()) {
          const q = verifSearch.trim().toLowerCase();
          const match =
            row.user.username.toLowerCase().includes(q) ||
            row.linkedUsernames.some(n => n.toLowerCase().includes(q)) ||
            row.declaredPrimaryAccount.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => b.autoRiskScore - a.autoRiskScore);
  }, [users, verificationsByUserId, verifStatusFilter, verifSearch]);

  const filteredInvestigations = investigations.filter(
    i =>
      i.caseCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      i.primaryUser.toLowerCase().includes(searchTerm.toLowerCase()) ||
      i.suspectedAccounts.some(s => s.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter(entry => {
      if (auditActionFilter !== 'all' && entry.action !== auditActionFilter) return false;
      if (auditSearch.trim()) {
        const q = auditSearch.trim().toLowerCase();
        const hit =
          entry.actorName.toLowerCase().includes(q) ||
          entry.target.toLowerCase().includes(q) ||
          entry.justification.toLowerCase().includes(q) ||
          entry.resultSummary.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [auditLogs, auditActionFilter, auditSearch]);

  const queryMatchedBlocks = useMemo(() => {
    if (!queryReport) return [];
    return findMatchingRangeBlocks(
      {
        ipOrSubnet: queryReport.telemetry?.subnetPrefix || queryReport.targetQuery,
        asn: queryReport.telemetry?.asn || queryReport.targetQuery,
      },
      rangeBlocks
    );
  }, [queryReport, rangeBlocks]);

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2.5 bg-indigo-50 rounded-lg border border-indigo-200 text-indigo-700 shrink-0">
              <Fingerprint className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight flex flex-wrap items-center gap-2">
                <span>Gestão de Verificação de Contas & Correlação Automática</span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono font-medium">
                  Special:CheckUser
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Motor multi-sinal de contas ligadas, comparador lado-a-lado, bloqueios de faixa CIDR/ASN e trilha de auditoria confidencial.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-emerald-600" />
              <span>Cloud Firestore</span>
            </span>

            <button
              type="button"
              onClick={handleRunAutoEvaluation}
              disabled={isRunningAutoScan}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50"
            >
              <Radar className={`w-4 h-4 ${isRunningAutoScan ? 'animate-spin' : ''}`} />
              <span>{isRunningAutoScan ? 'Avaliando Contas...' : 'Executar Varredura Automática'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Investigação</span>
            </button>
          </div>
        </div>

        {/* Security and Privacy Notice */}
        <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold text-slate-800">
              Uso Restrito e Sigilo Legal (Marco Civil da Internet & LGPD)
            </div>
            <div className="text-[11px] leading-relaxed text-slate-600">
              Todas as consultas, comparações e bloqueios de faixa ficam registrados no <strong>Log CheckUser</strong> imutável. Endereços IP são convertidos em hashes e sub-redes mascaradas (/24).
            </div>
          </div>
        </div>

        {/* Sub tabs */}
        <div className="flex flex-wrap items-center gap-1.5 mt-4 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveTab('avaliacao_automatica')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'avaliacao_automatica'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Radar className="w-3.5 h-3.5" />
            <span>Avaliação Automática de Vínculos ({autoStats.suspiciousPairsCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('comparador')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'comparador'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Comparador 2x & Timeline</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('gestao_verificacoes')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'gestao_verificacoes'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Gestão de Verificações ({users.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('faixas_ip')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'faixas_ip'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <ShieldBan className="w-3.5 h-3.5" />
            <span>Bloqueios CIDR/ASN ({activeRangeBlocksCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('investigacoes')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'investigacoes'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Casos Formais ({investigations.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ferramenta_consulta')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'ferramenta_consulta'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Cruzamento de IPs & Dispositivos</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('auditoria_logs')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'auditoria_logs'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Log CheckUser ({auditLogs.length})</span>
          </button>

          <button
            type="button"
            data-testid="checkuser-os-explorer-tab"
            onClick={() => setActiveTab('explorer')}
            className={`px-2.5 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 ${
              activeTab === 'explorer'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Navegador de Arquivos (OS)</span>
          </button>
        </div>
        <div className="mt-2 text-[11px] font-mono text-slate-500">
          Diretório no sistema: sistema/administração/verificacao_de_contas · Pedido em documento (CheckUser / Verificação) (.cu.doc.json)
        </div>
      </div>

      <RegulatoryDecisionNotice context="checkuser" variant="banner" compact />

      {/* Inline Feedback Banner */}
      {statusBanner && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusBanner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{statusBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: AUTOMATIC LINK EVALUATION */}
      {activeTab === 'avaliacao_automatica' && (
        <div className="space-y-5">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] text-slate-500 font-medium">Pares Suspeitos Ativos</div>
              <div className="text-2xl font-bold font-mono text-indigo-700 mt-1">
                {autoStats.suspiciousPairsCount}
                <span className="text-xs font-normal text-emerald-700 ml-1.5">
                  ({autoStats.highPrecisionCount} alta precisão)
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {lastScanAt
                  ? `Última varredura: ${new Date(lastScanAt).toLocaleString('pt-BR')}`
                  : 'Execute uma varredura para atualizar'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] text-slate-500 font-medium">Alertas de Evasão de Bloqueio</div>
              <div className="text-2xl font-bold font-mono text-rose-700 mt-1">
                {autoStats.banEvasionCount}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Ligações entre contas ativas e banidas
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] text-slate-500 font-medium">Clusters de Contas Ligadas</div>
              <div className="text-2xl font-bold font-mono text-amber-700 mt-1">
                {autoStats.clustersCount}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Redes com 2 ou mais contas conectadas
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] text-slate-500 font-medium">Contas Verificadas / Fantoches</div>
              <div className="text-2xl font-bold font-mono text-emerald-700 mt-1">
                {autoStats.verifiedCount}{' '}
                <span className="text-sm text-rose-600 font-normal">
                  / {autoStats.confirmedSockpuppetsCount}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Legítimas confirmadas / sancionadas
              </div>
            </div>
          </div>

          {/* Evaluation Parameters Bar */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col gap-3 text-xs">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <span>Score mínimo:</span>
                  <select
                    value={minPairScore}
                    onChange={e => setMinPairScore(Number(e.target.value))}
                    className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                  >
                    <option value={25}>25% (Sensível)</option>
                    <option value={40}>40% (Balanceado)</option>
                    <option value={60}>60% (Moderado)</option>
                    <option value={75}>75% (Estrito)</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-700 font-medium">
                  <span>Janela temporal:</span>
                  <select
                    value={temporalWindowMinutes}
                    onChange={e => setTemporalWindowMinutes(Number(e.target.value))}
                    className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                  >
                    <option value={15}>15 min</option>
                    <option value={45}>45 min</option>
                    <option value={120}>120 min</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDeclaredAlts}
                    onChange={e => setIncludeDeclaredAlts(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Incluir alts declaradas</span>
                </label>

                <label
                  className="flex items-center gap-1.5 text-slate-700 cursor-pointer"
                  title="Reduz o peso de IPs/sub-redes/ASNs lotados (CG-NAT e Wi-Fi compartilhado)"
                >
                  <input
                    type="checkbox"
                    checked={enableIdfAttenuation}
                    onChange={e => setEnableIdfAttenuation(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Atenuação CG-NAT (IDF)</span>
                </label>

                <label
                  className="flex items-center gap-1.5 text-slate-700 cursor-pointer"
                  title="Aplica penalidades negativas quando há hardware divergente ou operadores simultâneos distintos"
                >
                  <input
                    type="checkbox"
                    checked={enableExculpatorySignals}
                    onChange={e => setEnableExculpatorySignals(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Sinais Exculpatórios</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={pairSearch}
                  onChange={e => setPairSearch(e.target.value)}
                  placeholder="Filtrar por usuário..."
                  className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded text-xs w-40 outline-none focus:border-indigo-500"
                />
                <select
                  value={precisionFilter}
                  onChange={e => setPrecisionFilter(e.target.value as any)}
                  className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                >
                  <option value="all">Precisão: Todas</option>
                  <option value="high_precision">Alta / Muito Alta Precisão</option>
                  <option value="low_fp_risk">Apenas Risco FP Baixo</option>
                </select>
                <select
                  value={pairFilter}
                  onChange={e => setPairFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs"
                >
                  <option value="active">Pares Ativos / Pendentes</option>
                  <option value="ban_evasion">Apenas Evasão de Bloqueio</option>
                  <option value="confirmado_vinculo">Vínculos Confirmados</option>
                  <option value="conta_alternativa_legitima">Alts Legítimas</option>
                  <option value="descartado_falso_positivo">Falsos Positivos</option>
                  <option value="all">Todos ({evaluations.length})</option>
                </select>
              </div>
            </div>
          </div>

          {/* Clusters Section */}
          {clusters.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-indigo-600" />
                  <span>Clusters de Contas Ligadas ({clusters.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadDossier('clusters-detectados', { clusters })
                  }
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Exportar Dossiê dos Clusters</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {clusters.map(cluster => (
                  <div
                    key={cluster.clusterId}
                    className={`p-3.5 rounded-lg border space-y-2.5 text-xs ${
                      cluster.hasBannedMember
                        ? 'bg-rose-50/50 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${SEVERITY_BADGE_MAP[cluster.severity]}`}>
                          {cluster.severity} ({cluster.maxScore}%)
                        </span>
                        <span className="font-bold text-slate-900">
                          Núcleo: {cluster.hubUsername}
                        </span>
                      </div>
                      {cluster.hasBannedMember && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-900 border border-red-300 text-[10px] font-bold">
                          Contém Conta Banida
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-600">{cluster.summary}</p>

                    <div className="flex flex-wrap gap-1.5">
                      {cluster.memberUsernames.map((uname, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-800"
                        >
                          {uname}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                      <div className="flex flex-wrap gap-1">
                        {cluster.signalCategories.map(cat => (
                          <span
                            key={cat}
                            className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-medium"
                          >
                            {cat}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCreateCaseFromCluster(cluster)}
                        className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-semibold cursor-pointer"
                      >
                        Autuar Cluster
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Suspicious Pairs Section */}
          <RegulatoryDecisionNotice context="checkuser" variant="pre_decision" />
          <div className="space-y-3">
            {isLoadingData ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                Carregando avaliações e telemetria do Firestore...
              </div>
            ) : filteredPairs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500 space-y-3">
                <Network className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="font-semibold text-slate-700 text-sm">
                  Nenhum vínculo suspeito corresponde aos filtros atuais.
                </div>
                <p className="max-w-lg mx-auto text-slate-500">
                  Clique em <strong>Executar Varredura Automática</strong> para cruzar sessões de rede (/24 e WebRTC), assinaturas de navegador, edições simultâneas, padrões de e-mail e incidentes anti-spam entre todas as contas registradas.
                </p>
              </div>
            ) : (
              filteredPairs.map(pair => {
                const pairMeta = PAIR_STATUS_META[pair.status];
                const isBusy = busyPairId === pair.id;
                const precMeta = pair.precisionLevel
                  ? PRECISION_LEVEL_META[pair.precisionLevel]
                  : null;
                const fpMeta = pair.falsePositiveRisk
                  ? FP_RISK_META[pair.falsePositiveRisk]
                  : null;
                const needsSanctionCaution =
                  pair.falsePositiveRisk === 'elevado' || pair.precisionLevel === 'baixa';

                return (
                  <div
                    key={pair.id}
                    className={`bg-white border rounded-lg p-4 shadow-2xs space-y-3 text-xs ${
                      pair.hasBanEvasion ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${SEVERITY_BADGE_MAP[pair.severity]}`}>
                          {pair.score}% • {pair.severity}
                        </span>
                        <span className="font-bold text-slate-900 text-sm">
                          {pair.accountAName} <span className="text-indigo-500">↔</span> {pair.accountBName}
                        </span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${pairMeta.badgeClass}`}>
                          {pairMeta.label}
                        </span>
                        {precMeta && (
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${precMeta.badgeClass}`}>
                            {precMeta.label}
                          </span>
                        )}
                        {fpMeta && (
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-medium ${fpMeta.badgeClass}`}>
                            {fpMeta.label}
                          </span>
                        )}
                        {typeof pair.stylometrySimilarity === 'number' && pair.stylometrySimilarity >= 40 && (
                          <span className="px-2 py-0.5 rounded bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-semibold">
                            Estilometria {pair.stylometrySimilarity}%
                          </span>
                        )}
                        {pair.hasBanEvasion && (
                          <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Evasão de Bloqueio
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCompareAccountA(pair.accountAId);
                            setCompareAccountB(pair.accountBId);
                            setActiveTab('comparador');
                            runSideBySideComparison(pair.accountAId, pair.accountBId);
                          }}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          <span>Comparar 2x</span>
                        </button>
                        <span className="text-[11px] font-mono text-slate-500">
                          {new Date(pair.evaluatedAt).toLocaleString('pt-BR')}
                        </span>
                      </div>
                    </div>

                    <p className="text-slate-700 leading-relaxed">{pair.summary}</p>
                    {pair.precisionSummary && (
                      <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200/80">
                        <strong>Diagnóstico de Precisão:</strong> {pair.precisionSummary}
                      </div>
                    )}

                    {/* Weighted signals + CG-NAT & Exculpatory chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {pair.signalSummaries.map((sigText, idx) => (
                        <span
                          key={`pos-${idx}`}
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                            sigText.includes('CG-NAT')
                              ? 'bg-amber-50 border-amber-200 text-amber-900'
                              : 'bg-slate-100 border-slate-200 text-slate-800'
                          }`}
                        >
                          {sigText}
                        </span>
                      ))}
                      {(pair.exculpatorySummaries || []).map((exText, idx) => (
                        <span
                          key={`ex-${idx}`}
                          className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-semibold"
                        >
                          Exculpatório: {exText}
                        </span>
                      ))}
                    </div>

                    {needsSanctionCaution && (
                      <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Salvaguarda Anti-Falso-Positivo:</strong> Este par possui risco elevado de falso positivo ou sinais contraditórios (ex.: rede CG-NAT compartilhada ou hardware distinto). Compare no <strong>Comparador 2x</strong> antes de aplicar bloqueio definitivo.
                        </span>
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="text-[11px] text-slate-500">
                        Vetores ({pair.distinctCategoriesCount ?? pair.signalCategories.length}):{' '}
                        <strong>{pair.signalCategories.join(', ')}</strong>
                        {pair.reviewedBy && ` • Revisado por ${pair.reviewedBy}`}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdatePairDisposition(pair, 'confirmado_vinculo', {
                              openCase: true,
                            })
                          }
                          className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          Confirmar Vínculo & Abrir Caso
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdatePairDisposition(pair, 'conta_alternativa_legitima')
                          }
                          className="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          Alt Legítima
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdatePairDisposition(pair, 'descartado_falso_positivo')
                          }
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          Falso Positivo
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdatePairDisposition(pair, 'sancionado', {
                              openCase: true,
                              banSuspect: true,
                            })
                          }
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          Bloquear Conta Suspeita
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TWO-ACCOUNT COMPARATOR & TIMELINE */}
      {activeTab === 'comparador' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <ArrowLeftRight className="w-4 h-4 text-indigo-600" />
                  <span>Comparador Lado-a-Lado & Linha do Tempo Intercalada</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Compare duas contas diretamente para inspecionar sobreposição de rede, horários de atividade (24h) e edições intercaladas ("ping-pong").
                </p>
              </div>
              {comparisonResult && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadDossier(
                        `${comparisonResult.accountA.username}-vs-${comparisonResult.accountB.username}`,
                        { comparison: comparisonResult, copyOnly: true }
                      )
                    }
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar Dossiê</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadDossier(
                        `${comparisonResult.accountA.username}-vs-${comparisonResult.accountB.username}`,
                        { comparison: comparisonResult }
                      )
                    }
                    className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar .MD</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Conta A</label>
                <select
                  value={compareAccountA}
                  onChange={e => setCompareAccountA(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                >
                  <option value="">Selecione a Conta A...</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.username} ({u.role}{u.isBanned ? ' • BANIDO' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Conta B</label>
                <select
                  value={compareAccountB}
                  onChange={e => setCompareAccountB(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                >
                  <option value="">Selecione a Conta B...</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>
                      {u.username} ({u.role}{u.isBanned ? ' • BANIDO' : ''})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <button
                  type="button"
                  disabled={isComparing || !compareAccountA || !compareAccountB}
                  onClick={() => runSideBySideComparison(compareAccountA, compareAccountB)}
                  className="w-full px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isComparing ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Comparando...</span>
                    </>
                  ) : (
                    <>
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Comparar Contas & Timeline</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {comparisonResult && (
            <div className="space-y-4">
              {/* Summary & Signals */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-xs ${
                        SEVERITY_BADGE_MAP[comparisonResult.pairEvaluation?.severity || 'baixo']
                      }`}
                    >
                      Correlação: {comparisonResult.pairEvaluation?.score ?? 0}%
                    </span>
                    <span className="font-bold text-slate-900 text-sm">
                      {comparisonResult.accountA.username} ↔ {comparisonResult.accountB.username}
                    </span>
                    {comparisonResult.pairEvaluation?.hasBanEvasion && (
                      <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                        Evasão de Bloqueio
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {comparisonResult.sharedArticles.length} artigo(s) em comum •{' '}
                    <strong>{comparisonResult.coordinatedBurstCount}</strong> rajada(s) em &lt;{' '}
                    {temporalWindowMinutes} min
                  </div>
                </div>

                {comparisonResult.pairEvaluation?.signalSummaries?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {comparisonResult.pairEvaluation.signalSummaries.map((sig, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-medium"
                      >
                        {sig}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-500">
                    Nenhum sinal relevante de ligação encontrado entre estas duas contas.
                  </p>
                )}

                {comparisonResult.precisionBreakdown && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Shield className="w-4 h-4 text-indigo-600" />
                        <span>Auditor de Precisão & Entropia</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                            PRECISION_LEVEL_META[comparisonResult.precisionBreakdown.precisionLevel]
                              .badgeClass
                          }`}
                        >
                          {PRECISION_LEVEL_META[comparisonResult.precisionBreakdown.precisionLevel].label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                            FP_RISK_META[comparisonResult.precisionBreakdown.falsePositiveRisk]
                              .badgeClass
                          }`}
                        >
                          {FP_RISK_META[comparisonResult.precisionBreakdown.falsePositiveRisk].label}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <div className="text-slate-500">Vetores Convergentes</div>
                        <div className="font-bold font-mono text-slate-900 mt-0.5">
                          {comparisonResult.precisionBreakdown.distinctCategoriesCount} categoria(s)
                        </div>
                      </div>
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <div className="text-slate-500">Estilometria</div>
                        <div className="font-bold font-mono text-violet-700 mt-0.5">
                          {comparisonResult.precisionBreakdown.stylometrySimilarity}%
                        </div>
                      </div>
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <div className="text-slate-500">Edições Simult. Disjuntas</div>
                        <div className="font-bold font-mono text-sky-700 mt-0.5">
                          {comparisonResult.precisionBreakdown.concurrentDisjointEdits}
                        </div>
                      </div>
                      <div className="bg-white p-2 rounded border border-slate-200">
                        <div className="text-slate-500">Atenuações CG-NAT</div>
                        <div className="font-bold font-mono text-amber-700 mt-0.5">
                          {comparisonResult.precisionBreakdown.idfAttenuatedFactors.length}
                        </div>
                      </div>
                    </div>

                    {comparisonResult.precisionBreakdown.idfAttenuatedFactors.length > 0 && (
                      <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded">
                        <strong>Fatores CG-NAT atenuados:</strong>{' '}
                        {comparisonResult.precisionBreakdown.idfAttenuatedFactors.join(' • ')}
                      </div>
                    )}

                    {comparisonResult.precisionBreakdown.exculpatoryFactors.length > 0 && (
                      <div className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 px-2.5 py-1.5 rounded">
                        <strong>Fatores Exculpatórios:</strong>{' '}
                        {comparisonResult.precisionBreakdown.exculpatoryFactors.join(' • ')}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-700">
                      <strong>Parecer Técnico:</strong> {comparisonResult.precisionBreakdown.recommendation}
                    </div>
                  </div>
                )}

                {comparisonResult.sharedArticles.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="font-semibold text-slate-700">Artigos em comum:</span>
                    {comparisonResult.sharedArticles.slice(0, 10).map(slug => (
                      <span
                        key={slug}
                        className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[11px] text-slate-800"
                      >
                        {slug}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Side-by-Side Technical Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {[
                  {
                    side: 'Conta A',
                    user: comparisonResult.accountA,
                    tel: comparisonResult.telemetryA,
                    ver: comparisonResult.verificationA,
                    accent: 'border-indigo-200 bg-indigo-50/30',
                  },
                  {
                    side: 'Conta B',
                    user: comparisonResult.accountB,
                    tel: comparisonResult.telemetryB,
                    ver: comparisonResult.verificationB,
                    accent: 'border-emerald-200 bg-emerald-50/30',
                  },
                ].map(item => (
                  <div
                    key={item.side}
                    className={`bg-white border rounded-lg p-4 space-y-2 ${item.accent}`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-500">
                          {item.side}
                        </span>
                        <div className="font-bold text-slate-900 text-sm">
                          {item.user.username}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                          {item.user.role}
                        </span>
                        {item.user.isBanned && (
                          <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                            BANIDA
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-slate-500">Edições:</span>{' '}
                        <strong className="font-mono">{item.user.editCount || 0}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Status CheckUser:</span>{' '}
                        <strong>
                          {item.ver
                            ? VERIFICATION_STATUS_META[item.ver.verificationStatus].label
                            : 'Não verificada'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Sub-rede (/24):</span>{' '}
                        <strong className="font-mono">{item.tel?.subnetPrefix || 'N/D'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">ASN:</span>{' '}
                        <strong className="font-mono">{item.tel?.asn || 'N/D'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Navegador/SO:</span>{' '}
                        <strong>{item.tel?.userAgentFamily || 'N/D'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Fuso / Tela:</span>{' '}
                        <strong>
                          {item.tel?.browserTimezone || 'N/D'}
                          {item.tel?.screenProfile ? ` • ${item.tel.screenProfile}` : ''}
                        </strong>
                      </div>
                      <div className="col-span-2 truncate">
                        <span className="text-slate-500">Hash Dispositivo:</span>{' '}
                        <code className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                          {item.tel?.deviceSignatureHash || 'N/D'}
                        </code>
                      </div>
                      <div className="col-span-2 truncate">
                        <span className="text-slate-500">Vetores Canvas / WebGL:</span>{' '}
                        <code className="font-mono text-[10px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                          {item.tel?.canvasSignatureHash || 'N/D'} / {item.tel?.webglSignatureHash || 'N/D'}
                        </code>
                      </div>
                      {item.tel?.subnetHistory && item.tel.subnetHistory.length > 1 && (
                        <div className="col-span-2 truncate">
                          <span className="text-slate-500">
                            Histórico de Redes ({item.tel.subnetHistory.length}):
                          </span>{' '}
                          <span className="font-mono text-[10px] text-slate-700">
                            {item.tel.subnetHistory.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* 24h Activity Overlay Heatmap */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-indigo-600" />
                    <span>Sobreposição de Horários Ativos (24h UTC)</span>
                  </h4>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500 inline-block" />
                      {comparisonResult.accountA.username}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                      {comparisonResult.accountB.username}
                    </span>
                  </div>
                </div>

                {(() => {
                  const maxVal = Math.max(
                    1,
                    ...comparisonResult.hourBucketsA,
                    ...comparisonResult.hourBucketsB
                  );
                  return (
                    <div className="grid grid-cols-12 sm:grid-cols-24 gap-1 items-end h-20 pt-2">
                      {comparisonResult.hourBucketsA.map((valA, hr) => {
                        const valB = comparisonResult.hourBucketsB[hr] || 0;
                        const hA = Math.round((valA / maxVal) * 100);
                        const hB = Math.round((valB / maxVal) * 100);
                        return (
                          <div
                            key={hr}
                            className="flex flex-col items-center gap-0.5 h-full justify-end"
                            title={`${hr.toString().padStart(2, '0')}h UTC — A: ${valA}, B: ${valB}`}
                          >
                            <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                              <div
                                className="w-1.5 bg-indigo-500 rounded-t-xs transition-all"
                                style={{ height: `${Math.max(valA > 0 ? 14 : 4, hA)}%` }}
                              />
                              <div
                                className="w-1.5 bg-emerald-500 rounded-t-xs transition-all"
                                style={{ height: `${Math.max(valB > 0 ? 14 : 4, hB)}%` }}
                              />
                            </div>
                            <span className="text-[9px] font-mono text-slate-400">
                              {hr.toString().padStart(2, '0')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Interleaved Chronological Timeline */}
              <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
                <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>Linha do Tempo Cronológica Unificada ({comparisonResult.timeline.length} evento(s))</span>
                </h4>

                {comparisonResult.timeline.length === 0 ? (
                  <div className="text-slate-500 py-4 text-center">
                    Nenhuma atividade recente encontrada para estas duas contas.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                    {comparisonResult.timeline.map(ev => (
                      <div
                        key={ev.id}
                        className={`p-2.5 rounded border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          ev.isCoordinatedBurst
                            ? 'bg-amber-50/70 border-amber-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-start sm:items-center gap-2 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                              ev.side === 'A'
                                ? 'bg-indigo-600 text-white'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {ev.side}: {ev.accountName}
                          </span>
                          <span className="font-semibold text-slate-900">{ev.title}</span>
                          {ev.isCoordinatedBurst && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                              Rajada Coordenada
                            </span>
                          )}
                          <span className="text-[11px] text-slate-600">{ev.detail}</span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          {new Date(ev.timestamp).toLocaleString('pt-BR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ACCOUNT VERIFICATION MANAGEMENT */}
      {activeTab === 'gestao_verificacoes' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-xs">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={verifSearch}
                onChange={e => setVerifSearch(e.target.value)}
                placeholder="Buscar usuário ou conta vinculada..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={verifStatusFilter}
                onChange={e => setVerifStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="all">Todos os Status ({users.length})</option>
                {Object.entries(VERIFICATION_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-3 px-4">Conta</th>
                    <th className="py-3 px-4">Status de Verificação</th>
                    <th className="py-3 px-4">Confiança & Risco Auto</th>
                    <th className="py-3 px-4">Contas Ligadas / Evidência</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {verificationRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400">
                        Nenhuma conta encontrada para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    verificationRows.map(row => {
                      const statusMeta = VERIFICATION_STATUS_META[row.verificationStatus];
                      const trustMeta = TRUST_LEVEL_META[row.trustLevel];
                      return (
                        <tr key={row.user.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{row.user.username}</span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {row.user.role}
                              </span>
                              {row.user.isBanned && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                                  Banido
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {row.user.editCount || 0} edições
                              {row.declaredPrimaryAccount
                                ? ` • Alt de: ${row.declaredPrimaryAccount}`
                                : ''}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            {row.reviewedBy && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                Auditado por {row.reviewedBy}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${trustMeta.badgeClass}`}
                              >
                                {trustMeta.label}
                              </span>
                              <span className="font-mono font-bold text-slate-800">
                                {row.autoRiskScore}%
                              </span>
                              {row.record?.precisionConfidence && (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-medium ${
                                    PRECISION_LEVEL_META[row.record.precisionConfidence].badgeClass
                                  }`}
                                >
                                  {PRECISION_LEVEL_META[row.record.precisionConfidence].label}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 max-w-sm">
                            {row.linkedUsernames.length > 0 && (
                              <div className="flex flex-wrap gap-1 mb-1">
                                {row.linkedUsernames.slice(0, 4).map((lname, idx) => (
                                  <span
                                    key={idx}
                                    className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-mono text-[10px]"
                                  >
                                    {lname}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-600 line-clamp-2">
                              {row.evidenceSummary}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setVerifComplianceAck(false);
                                  setEditingVerification({
                                    userId: row.user.id,
                                    username: row.user.username,
                                    verificationStatus: row.verificationStatus,
                                    trustLevel: row.trustLevel,
                                    declaredPrimaryAccount: row.declaredPrimaryAccount,
                                    notes: row.notes,
                                    autoRiskScore: row.autoRiskScore,
                                    precisionConfidence: row.record?.precisionConfidence,
                                    linkedAccountIds: row.linkedAccountIds,
                                    linkedUsernames: row.linkedUsernames,
                                    evidenceSummary: row.evidenceSummary,
                                    autoEvaluatedAt: row.autoEvaluatedAt,
                                  });
                                }}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Editar Verificação</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setQueryTarget(row.user.username);
                                  setActiveTab('ferramenta_consulta');
                                  executeTargetQuery(row.user.username);
                                }}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <Search className="w-3 h-3" />
                                <span>Cruzar Logs</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CIDR & ASN RANGE BLOCKS */}
      {activeTab === 'faixas_ip' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Create Range Block Form */}
            <form
              onSubmit={handleCreateRangeBlock}
              className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3 text-xs"
            >
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <ShieldBan className="w-4 h-4 text-rose-600" />
                <span>Novo Bloqueio de Faixa IP (CIDR) ou Provedor (ASN)</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tipo</label>
                  <select
                    value={newBlockType}
                    onChange={e => setNewBlockType(e.target.value as CheckUserRangeBlockType)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                  >
                    <option value="cidr">Sub-rede CIDR (IPv4/IPv6)</option>
                    <option value="asn">Provedor ASN (ex: AS28573)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {newBlockType === 'cidr' ? 'Bloco CIDR' : 'Número ASN'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={newBlockType === 'cidr' ? '189.34.120.0/24' : 'AS28573'}
                    value={newBlockPattern}
                    onChange={e => setNewBlockPattern(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded font-mono outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Escopo da Restrição</label>
                  <select
                    value={newBlockScope}
                    onChange={e => setNewBlockScope(e.target.value as CheckUserRangeBlockScope)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                  >
                    <option value="account_creation">Bloqueio de Novas Contas</option>
                    <option value="editing">Bloqueio de Edições</option>
                    <option value="full_access">Bloqueio Total (Escrita/Acesso)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Duração</label>
                  <select
                    value={newBlockDurationHours}
                    onChange={e => setNewBlockDurationHours(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                  >
                    <option value="24">24 horas</option>
                    <option value="168">7 dias</option>
                    <option value="720">30 dias</option>
                    <option value="0">Permanente (até revogação)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Caso CheckUser Vinculado (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: CU-2026-08"
                    value={newBlockCaseCode}
                    onChange={e => setNewBlockCaseCode(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Justificativa Técnica e Administrativa
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Range utilizado em onda de fantoches e evasão de bloqueio..."
                  value={newBlockReason}
                  onChange={e => setNewBlockReason(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none focus:border-indigo-500"
                />
              </div>

              <RegulatoryDecisionNotice
                context="checkuser"
                variant="pre_decision"
                requireAcknowledgment
                acknowledged={rangeBlockComplianceAck}
                onAcknowledgedChange={setRangeBlockComplianceAck}
              />

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={isSavingBlock || !rangeBlockComplianceAck}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingBlock ? 'Ativando Bloqueio...' : 'Ativar Bloqueio de Faixa'}
                </button>
              </div>
            </form>

            {/* CIDR / ASN Match Simulator */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3 text-xs">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Network className="w-4 h-4 text-indigo-600" />
                <span>Simulador de Correspondência CIDR</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Teste se um endereço IP, sub-rede `/24` ou ASN é interceptado pelas regras ativas antes de aplicar sanções.
              </p>

              <form onSubmit={handleRunCidrSimulator} className="space-y-2">
                <input
                  type="text"
                  required
                  placeholder="Ex: 189.34.120.45 ou AS28573"
                  value={cidrTestInput}
                  onChange={e => setCidrTestInput(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded font-mono outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="w-full px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold cursor-pointer"
                >
                  Verificar Alvo nas Regras Ativas
                </button>
              </form>

              {cidrTestResult && (
                <div
                  className={`p-3 rounded border text-[11px] ${
                    cidrTestResult.matches.length > 0
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  {cidrTestResult.matches.length > 0 ? (
                    <div className="space-y-1">
                      <div className="font-bold">
                        Bloqueado por {cidrTestResult.matches.length} regra(s):
                      </div>
                      {cidrTestResult.matches.map(m => (
                        <div key={m.id} className="font-mono">
                          • {m.pattern} ({RANGE_SCOPE_LABELS[m.scope]})
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div>
                      Nenhuma regra ativa bloqueia <strong>{cidrTestResult.checked}</strong>.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Range Blocks List */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-800">
                Regras de Bloqueio de Faixa / ASN ({rangeBlocks.length})
              </span>
              <span className="text-slate-500">
                {activeRangeBlocksCount} ativa(s)
              </span>
            </div>

            {rangeBlocks.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhum bloqueio de faixa CIDR ou ASN cadastrado no momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {rangeBlocks.map(block => {
                  const activeNow = isRangeBlockActive(block);
                  return (
                    <div
                      key={block.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 text-sm">
                            {block.pattern}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-mono uppercase">
                            {block.blockType}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                            {RANGE_SCOPE_LABELS[block.scope]}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              activeNow
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {activeNow ? 'Ativo' : 'Pausado / Expirado'}
                          </span>
                          {block.relatedCaseCode && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono text-[10px]">
                              {block.relatedCaseCode}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600">{block.reason}</div>
                        <div className="text-[11px] text-slate-400">
                          Por {block.createdBy} em {new Date(block.createdAt).toLocaleString('pt-BR')}
                          {block.expiresAt
                            ? ` • Expira em ${new Date(block.expiresAt).toLocaleString('pt-BR')}`
                            : ' • Permanente'}
                          {` • ${block.hitCount} interceptação(ões)`}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRangeBlock(block)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          {block.active ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>Pausar</span>
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5" />
                              <span>Reativar</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRangeBlock(block)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Excluir regra de faixa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: FORMAL INVESTIGATIONS */}
      {activeTab === 'investigacoes' && (
        <div className="space-y-4">
          <div className="bg-white p-3 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-700">
              Investigações Formais de Fantoches ({filteredInvestigations.length})
            </div>
            <input
              type="text"
              placeholder="Filtrar casos ou contas..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="px-3 py-1 bg-slate-50 border border-slate-300 rounded text-xs w-full sm:w-64 focus:ring-1 focus:ring-indigo-500 outline-none"
            />
          </div>

          {filteredInvestigations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-slate-500 text-xs space-y-3">
              <Fingerprint className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="font-semibold text-slate-700 text-sm">
                Nenhuma investigação de contas cadastrada no Firebase Firestore.
              </div>
              <p className="text-slate-500 max-w-md mx-auto">
                Todas as informações telemáticas e de correlação de fantoches são sincronizadas diretamente com o Cloud Firestore.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSeedToFirestore}
                  disabled={isSeeding}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-medium text-xs flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>{isSeeding ? 'Gravando no Firestore...' : 'Cadastrar Casos Modelo no Firebase'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Abrir Investigação Manualmente</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInvestigations.map(item => (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-3 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded font-mono font-bold bg-indigo-50 text-indigo-700 text-xs">
                        {item.caseCode}
                      </span>
                      <span className="font-bold text-slate-900 text-sm">
                        Conta Principal: <span className="text-indigo-600">{item.primaryUser}</span>
                      </span>
                      <select
                        value={item.status}
                        onChange={e =>
                          handleUpdateInvestigationStatus(
                            item,
                            e.target.value as CheckUserInvestigation['status']
                          )
                        }
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase border cursor-pointer ${
                          item.status === 'confirmado'
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : item.status === 'sob_analise'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        <option value="sob_analise">sob análise</option>
                        <option value="confirmado">confirmado</option>
                        <option value="inconclusivo">inconclusivo</option>
                        <option value="arquivado">arquivado</option>
                      </select>
                    </div>

                    <div className="flex items-center gap-2 text-slate-500 font-mono text-[11px]">
                      <span>
                        Confiança: <strong>{item.confidenceScore}%</strong>
                      </span>
                      <span>•</span>
                      <span>{new Date(item.createdAt).toLocaleDateString('pt-BR')}</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadDossier(item.caseCode, { investigation: item })
                        }
                        className="p-1 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
                        title="Exportar dossiê anonimizado (.md)"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1 ml-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteInvestigation(item.id)}
                            className="px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-sans font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[10px] font-sans cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors ml-1 cursor-pointer"
                          title="Excluir do Firestore"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="font-semibold text-slate-700">
                      Contas Satélites / Fantoches Suspeitos:{' '}
                    </span>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {item.suspectedAccounts.map((s, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[11px]"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded border border-slate-200 text-[11px]">
                    <div>
                      <strong className="text-slate-700">Bloco / ASN:</strong> {item.ipRange}
                    </div>
                    <div>
                      <strong className="text-slate-700">User-Agent:</strong> {item.userAgentMatch}
                    </div>
                  </div>

                  <p className="text-slate-600 leading-relaxed bg-white p-2.5 rounded border border-slate-100">
                    {item.findings}
                  </p>

                  {item.sanctionsApplied.length > 0 && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-rose-900">
                      <div className="font-bold flex items-center gap-1.5 mb-1">
                        <Ban className="w-3.5 h-3.5 text-rose-600" />
                        <span>Sanções Aplicadas pelo CheckUser:</span>
                      </div>
                      <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                        {item.sanctionsApplied.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <RegulatoryDecisionNotice context="checkuser" variant="pre_decision" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] text-slate-500">
                        Requisitado por: <strong>{item.requestedBy}</strong>
                        {item.auditedBy && ` • Homologado por: ${item.auditedBy}`}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleApplySanction(
                              item.id,
                              `Bloqueio simultâneo das contas ${item.suspectedAccounts.join(', ')} e proteção contra novas criações`
                            )
                          }
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-medium cursor-pointer"
                        >
                          Bloquear em Cascata
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplySanction(
                              item.id,
                              'Inclusão de marcação {{Sockpuppet confirmed}} na página de usuário'
                            )
                          }
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-medium cursor-pointer"
                        >
                          Marcar como Fantoche Confirmado
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: TARGETED TELEMETRY & LOG CROSSING TOOL */}
      {activeTab === 'ferramenta_consulta' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-4">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Search className="w-4 h-4 text-indigo-600" />
            <span>Consulta Telemática Real de Usuário, Sub-rede ou ASN</span>
          </h3>
          <p className="text-xs text-slate-500">
            Digite o nome de uma conta ou prefixo de sub-rede (/24) / ASN e registre a justificativa da consulta no Log CheckUser.
          </p>

          <form onSubmit={handleRunQuerySubmit} className="space-y-3 max-w-2xl text-xs">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                required
                placeholder="Ex: NomeDoUsuario ou 189.34.120.0/24 ou AS28573"
                value={queryTarget}
                onChange={e => setQueryTarget(e.target.value)}
                className="flex-1 p-2 bg-slate-50 border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none"
              />
              <button
                type="submit"
                disabled={isQuerying}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {isQuerying ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Cruzando Logs...</span>
                  </>
                ) : (
                  <span>Executar CheckUser</span>
                )}
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Justificativa Legal / Editorial da Consulta (Registrada em Special:CheckUserLog)
              </label>
              <input
                type="text"
                required
                value={queryJustification}
                onChange={e => setQueryJustification(e.target.value)}
                className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none focus:border-indigo-500"
              />
            </div>
          </form>

          {queryReport && (
            <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <div className="font-bold text-slate-900 text-sm">
                    Resultado da Verificação:{' '}
                    <span className="font-mono text-indigo-700">
                      {queryReport.matchedUser?.username || queryReport.targetQuery}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{queryReport.summary}</div>
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {new Date(queryReport.queriedAt).toLocaleString('pt-BR')}
                </div>
              </div>

              {queryMatchedBlocks.length > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded text-rose-900 text-[11px]">
                  <strong>Faixa já sob bloqueio ativo:</strong>{' '}
                  {queryMatchedBlocks.map(b => `${b.pattern} (${RANGE_SCOPE_LABELS[b.scope]})`).join(', ')}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-white p-3 rounded border border-slate-200 space-y-1.5">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">
                    Sub-rede Mascarada & Rede
                  </span>
                  <div className="font-mono font-semibold text-slate-800">
                    {queryReport.telemetry
                      ? `${queryReport.telemetry.subnetPrefix} (${queryReport.telemetry.ipHash || 'sem hash IP'})`
                      : 'Sem telemetria de rede gravada para esta conta'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {queryReport.telemetry
                      ? `${queryReport.telemetry.asn}${queryReport.telemetry.city ? ` • ${queryReport.telemetry.city}` : ''} (${queryReport.telemetry.browserTimezone || 'UTC'})`
                      : 'Aguardando próxima sessão autenticada'}
                  </div>
                  {queryReport.telemetry?.subnetPrefix &&
                    queryReport.telemetry.subnetPrefix !== 'desconhecido' && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            handlePreFillRangeBlock(
                              queryReport.telemetry!.subnetPrefix,
                              'cidr',
                              `Bloqueio preventivo da sub-rede associada a ${queryReport.matchedUser?.username || queryReport.targetQuery}`
                            )
                          }
                          className="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[10px] font-medium cursor-pointer"
                        >
                          Bloquear Sub-rede
                        </button>
                        {queryReport.telemetry?.asn && (
                          <button
                            type="button"
                            onClick={() =>
                              handlePreFillRangeBlock(
                                queryReport.telemetry!.asn,
                                'asn',
                                `Bloqueio preventivo do provedor ASN associado a ${queryReport.matchedUser?.username || queryReport.targetQuery}`
                              )
                            }
                            className="px-2 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded text-[10px] font-medium cursor-pointer"
                          >
                            Bloquear ASN
                          </button>
                        )}
                      </div>
                    )}
                </div>

                <div className="bg-white p-3 rounded border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">
                    <Cpu className="w-3 h-3" />
                    <span>Assinatura de Dispositivo & Status</span>
                  </span>
                  <div className="font-mono text-[11px] text-slate-700 truncate mt-1">
                    {queryReport.telemetry
                      ? `${queryReport.telemetry.userAgentFamily} • ${queryReport.telemetry.screenProfile} (${queryReport.telemetry.deviceSignatureHash})`
                      : 'Perfil de dispositivo não registrado'}
                  </div>
                  <div className="text-[11px] text-indigo-700 font-medium mt-0.5">
                    {queryReport.verification
                      ? `Verificação: ${VERIFICATION_STATUS_META[queryReport.verification.verificationStatus].label}`
                      : queryReport.matchedUser
                      ? `Papel: ${queryReport.matchedUser.role}${queryReport.matchedUser.isBanned ? ' (BANIDO)' : ''}`
                      : 'Consulta por faixa de rede / ASN'}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                  <Fingerprint className="w-3.5 h-3.5 text-indigo-600" />
                  <span>
                    Contas Correlacionadas ({queryReport.relatedAccounts.length} encontrada(s) • Pico{' '}
                    {queryReport.heuristicConfidence}%)
                  </span>
                </h4>

                {queryReport.relatedAccounts.length === 0 ? (
                  <div className="bg-white p-3 rounded border border-slate-200 text-slate-500">
                    Nenhuma outra conta registrada atingiu o limiar mínimo de correlação com este alvo.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {queryReport.relatedAccounts.map(acc => (
                      <div
                        key={acc.userId}
                        className="bg-white p-3 rounded border border-slate-200 space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">{acc.username}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                              {acc.role}
                            </span>
                            {acc.isBanned && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                                Banida
                              </span>
                            )}
                            {acc.hasBanEvasion && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-600 text-white font-bold">
                                Evasão de Bloqueio
                              </span>
                            )}
                            {acc.precisionLevel && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${
                                  PRECISION_LEVEL_META[acc.precisionLevel].badgeClass
                                }`}
                              >
                                {PRECISION_LEVEL_META[acc.precisionLevel].label}
                              </span>
                            )}
                            {acc.falsePositiveRisk && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${
                                  FP_RISK_META[acc.falsePositiveRisk].badgeClass
                                }`}
                              >
                                {FP_RISK_META[acc.falsePositiveRisk].label}
                              </span>
                            )}
                            <span className="text-[11px] text-slate-500">({acc.status})</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-indigo-700">{acc.score}%</span>
                            {queryReport.matchedUser && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCompareAccountA(queryReport.matchedUser!.id);
                                  setCompareAccountB(acc.userId);
                                  setActiveTab('comparador');
                                  runSideBySideComparison(queryReport.matchedUser!.id, acc.userId);
                                }}
                                className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-medium cursor-pointer"
                              >
                                Comparar 2x
                              </button>
                            )}
                            {!acc.isBanned && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleBanFromQueryTool(acc.userId, acc.username, acc.score)
                                }
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded text-[11px] font-medium cursor-pointer"
                              >
                                Bloquear Conta
                              </button>
                            )}
                          </div>
                        </div>

                        {acc.signals.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {acc.signals.map((sig, sIdx) => (
                              <span
                                key={sIdx}
                                title={sig.attenuationNote || sig.detail}
                                className={`px-2 py-0.5 rounded border text-[10px] ${
                                  sig.weight < 0
                                    ? 'bg-sky-50 border-sky-200 text-sky-900 font-medium'
                                    : sig.polarity === 'atenuado'
                                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                                    : 'bg-slate-50 border-slate-200 text-slate-700'
                                }`}
                              >
                                {sig.label} ({sig.weight >= 0 ? `+${sig.weight}` : sig.weight})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <RegulatoryDecisionNotice context="checkuser" variant="pre_decision" />

              <div className="text-[11px] text-slate-500 italic border-t border-slate-200 pt-2">
                Consulta telemática protegida nos termos do Art. 10 e 15 da Lei nº 12.965/2014 (Marco Civil da Internet), da LGPD (Lei nº 13.709/2018) e das Normas Europeias da Informação (RGPD Art. 22 / DSA Art. 17). Apenas prefixos mascarados e assinaturas hash são exibidos.
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 7: IMMUTABLE CHECKUSER AUDIT LOG (Special:CheckUserLog) */}
      {activeTab === 'auditoria_logs' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-xs">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={auditSearch}
                onChange={e => setAuditSearch(e.target.value)}
                placeholder="Filtrar auditor, alvo ou justificativa..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={auditActionFilter}
              onChange={e => setAuditActionFilter(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">Todas as Ações ({auditLogs.length})</option>
              {Object.entries(AUDIT_ACTION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                <span>Trilha de Auditoria CheckUser (Special:CheckUserLog)</span>
              </span>
              <span className="text-[11px] text-slate-500">
                Registros imutáveis (somente leitura após gravação)
              </span>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhuma consulta ou ação CheckUser registrada ainda para os filtros atuais.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {filteredAuditLogs.map(entry => (
                  <div
                    key={entry.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                          {AUDIT_ACTION_LABELS[entry.action]}
                        </span>
                        <span className="font-bold text-slate-900">{entry.actorName}</span>
                        <span className="text-[10px] font-mono text-slate-500">
                          ({entry.actorRole})
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="font-mono font-semibold text-slate-800">{entry.target}</span>
                      </div>
                      <div className="text-[11px] text-slate-700">
                        <strong>Justificativa:</strong> {entry.justification}
                      </div>
                      {entry.resultSummary && (
                        <div className="text-[11px] text-slate-500">{entry.resultSummary}</div>
                      )}
                    </div>

                    <div className="text-[10px] font-mono text-slate-500 shrink-0">
                      {new Date(entry.createdAt).toLocaleString('pt-BR')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 8: Navegador de Arquivos (OS) */}
      {activeTab === 'explorer' && (
        <AdminRequestsFileExplorer
          initialModule="checkuser"
          checkUserInvestigations={investigations}
          accountVerifications={verifications}
          linkedEvaluations={evaluations}
          currentUser={currentUser}
          onDeleteDocument={async (collectionId, docId) => {
            if (collectionId === 'checkuser_investigations') {
              await deleteCheckUserInvestigationFromFirestore(docId);
              setInvestigations(prev => prev.filter(item => item.id !== docId));
            }
          }}
          onRefresh={() => {
            Promise.all([
              fetchCheckUserInvestigationsFromFirestore().catch(() => []),
              fetchAccountVerificationsFromFirestore().catch(() => []),
              fetchLinkedAccountEvaluationsFromFirestore().catch(() => []),
            ]).then(([cases, verifs, evals]) => {
              setInvestigations(cases || []);
              setVerifications(verifs || []);
              setEvaluations(evals || []);
            });
          }}
        />
      )}

      {/* Modal: Edit Account Verification */}
      {editingVerification && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Shield className="w-4 h-4 text-indigo-600" />
                <span>Editar Verificação: {editingVerification.username}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingVerification(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedVerification} className="space-y-3 text-xs">
              {editingVerification.precisionConfidence === 'baixa' && (
                <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Precisão Estatística Baixa:</strong> Os indícios automáticos desta conta podem sofrer efeito de sub-rede coletiva (CG-NAT) ou sinais contraditórios. Confirme via <strong>Comparador 2x</strong> antes de marcar como fantoche.
                  </span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Status de Verificação
                  </label>
                  <select
                    value={editingVerification.verificationStatus}
                    onChange={e =>
                      setEditingVerification({
                        ...editingVerification,
                        verificationStatus: e.target.value as AccountVerificationStatus,
                      })
                    }
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                  >
                    {Object.entries(VERIFICATION_STATUS_META).map(([val, meta]) => (
                      <option key={val} value={val}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nível de Confiança
                  </label>
                  <select
                    value={editingVerification.trustLevel}
                    onChange={e =>
                      setEditingVerification({
                        ...editingVerification,
                        trustLevel: e.target.value as AccountTrustLevel,
                      })
                    }
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none"
                  >
                    {Object.entries(TRUST_LEVEL_META).map(([val, meta]) => (
                      <option key={val} value={val}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Conta Principal Declarada (se conta alternativa legítima)
                </label>
                <input
                  type="text"
                  placeholder="Ex: UsuarioPrincipal"
                  value={editingVerification.declaredPrimaryAccount}
                  onChange={e =>
                    setEditingVerification({
                      ...editingVerification,
                      declaredPrimaryAccount: e.target.value,
                    })
                  }
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Notas de Auditoria CheckUser
                </label>
                <textarea
                  rows={3}
                  placeholder="Justificativa técnica ou decisão da moderação..."
                  value={editingVerification.notes}
                  onChange={e =>
                    setEditingVerification({
                      ...editingVerification,
                      notes: e.target.value,
                    })
                  }
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded outline-none focus:border-indigo-500"
                />
              </div>

              <RegulatoryDecisionNotice
                context="checkuser"
                variant="pre_decision"
                requireAcknowledgment
                acknowledged={verifComplianceAck}
                onAcknowledgedChange={setVerifComplianceAck}
              />

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingVerification(null)}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingVerification || !verifComplianceAck}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingVerification ? 'Salvando...' : 'Salvar Verificação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nova Investigação */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-indigo-600" />
                <span>Instaurar Nova Verificação de Contas (CheckUser)</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateInvestigation} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Conta Principal Suspeita
                </label>
                <input
                  type="text"
                  required
                  placeholder="Nome do usuário principal..."
                  value={newPrimaryUser}
                  onChange={e => setNewPrimaryUser(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Contas Satélites / Fantoches Suspeitos (separados por vírgula)
                </label>
                <input
                  type="text"
                  placeholder="Fantoche1, Fantoche2, CloneBot..."
                  value={newSuspects}
                  onChange={e => setNewSuspects(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sub-rede IP / Provedor ou Suspeita Técnica (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ex: Bloco residencial / Provedor X"
                  value={newIpRange}
                  onChange={e => setNewIpRange(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Evidências de Vandalismo Coordenado ou Manipulação
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Detalhe onde as contas atuaram conjuntamente (ex: votações, reversões em guerra de edições, criação em lote)..."
                  value={newFindings}
                  onChange={e => setNewFindings(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded focus:ring-1 focus:ring-indigo-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold cursor-pointer shadow-xs"
                >
                  Autuar Investigação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

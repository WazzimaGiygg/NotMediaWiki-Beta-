import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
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
  ShieldAlert,
  Terminal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { UserSession, VpnDetectionLog, WikiExtension } from '../../types';
import { UnifiedRootNavButton } from '../UnifiedRootNavPopover';
import {
  classifyBotVerifierAsExecutableApp,
  classifyExtensionAsEditableAppFile,
  classifyVpnTelemetryVerifierAsExecutableApp,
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
import { BOT_TREE_CONFIGS } from '../../services/BotService';
import { getGeoIpBlockerConfig } from '../../extensions/geoIpBlockerExtension';

export type VpnVerifierExecutableId =
  | 'recent_and_all_network_bot'
  | 'vpn_connection_guard'
  | 'proxy_detector_guard'
  | 'telematic_audit_engine';

export interface VpnVerifierExecutableDefinition {
  id: VpnVerifierExecutableId;
  name: string;
  fileName: string;
  namePt: string;
  version: string;
  verificationScope: 'recent_and_all';
  recentHours: number;
  executableClassification: 'Aplicativo executável';
  description: string;
  capabilities: string[];
}

export const VPN_TELEMETRY_EXECUTABLES: VpnVerifierExecutableDefinition[] = [
  {
    id: 'recent_and_all_network_bot',
    name: 'RecentAndAllNetworkBot',
    fileName: 'RecentAndAllNetworkBot.vpn.exe',
    namePt: 'Bot Verificador de Recentes e Todos (VPN, Proxies & Telemetria)',
    version: '4.1.0',
    verificationScope: 'recent_and_all',
    recentHours: 24,
    executableClassification: 'Aplicativo executável',
    description:
      'Bot unificado de auditoria de rede que verifica conexões recentes (últimas 24h) ou todo o histórico armazenado em busca de VPNs, proxies abertos, Tor, datacenters e divergências telemáticas.',
    capabilities: [
      'Varredura de registros recentes (24h) e histórico completo',
      'Correlação de túneis VPN, Datacenter ASN e WebRTC ICE',
      'Verificação cruzada de fuso horário e regras GeoIP',
    ],
  },
  {
    id: 'vpn_connection_guard',
    name: 'VpnConnectionGuard',
    fileName: 'VpnConnectionGuard.vpn.exe',
    namePt: 'Verificador de Túneis VPN & WebRTC ICE',
    version: '3.6.2',
    verificationScope: 'recent_and_all',
    recentHours: 24,
    executableClassification: 'Aplicativo executável',
    description:
      'Inspeciona assinaturas de VPN comercial, ASNs de datacenter e candidatos de rede privada expostos por WebRTC ICE em logs recentes ou completos.',
    capabilities: [
      'Detecção de provedores VPN e ASNs comerciais',
      'Análise de candidatos ICE / túneis virtuais (10.x / 172.x)',
    ],
  },
  {
    id: 'proxy_detector_guard',
    name: 'ProxyDetectorGuard',
    fileName: 'ProxyDetectorGuard.vpn.exe',
    namePt: 'Detector de Proxies Abertos & Nós Tor',
    version: '3.4.0',
    verificationScope: 'recent_and_all',
    recentHours: 24,
    executableClassification: 'Aplicativo executável',
    description:
      'Identifica proxies HTTP/SOCKS anônimos, nós de saída da rede Tor e discrepâncias entre o fuso horário do navegador e do IP remoto.',
    capabilities: [
      'Detecção de proxies anônimos e nós de saída Tor',
      'Auditoria de divergência de fuso horário (Browser TZ vs IP TZ)',
    ],
  },
  {
    id: 'telematic_audit_engine',
    name: 'TelematicAuditEngine',
    fileName: 'TelematicAuditEngine.vpn.exe',
    namePt: 'Motor de Auditoria Telemática & Política GeoIP',
    version: '2.9.5',
    verificationScope: 'recent_and_all',
    recentHours: 24,
    executableClassification: 'Aplicativo executável',
    description:
      'Consolida escore heurístico de risco, provedor/ASN e aplicação da política ativa de bloqueio geográfico GeoIP sobre registros recentes ou todos.',
    capabilities: [
      'Cálculo consolidado de Score Heurístico de Risco',
      'Validação de cidades e faixas CIDR da extensão GeoIP Blocker',
    ],
  },
];

export interface VpnExecutableFinding {
  log: VpnDetectionLog;
  matchedReasons: string[];
  severity: 'critico' | 'alerta' | 'limpo';
}

export function evaluateVpnExecutableScope(
  executableId: VpnVerifierExecutableId,
  detections: VpnDetectionLog[],
  scope: 'recent' | 'all',
  geoBlockedCities: string[],
  recentHours = 24
): {
  inspectedCount: number;
  flaggedCount: number;
  findings: VpnExecutableFinding[];
} {
  const cutoffMs = Date.now() - recentHours * 3600 * 1000;
  const targetLogs =
    scope === 'recent'
      ? detections.filter(log => {
          const ts = Date.parse(log.detectedAt || '');
          return Number.isNaN(ts) || ts >= cutoffMs;
        })
      : detections;

  const lowerBlockedCities = geoBlockedCities.map(c => c.trim().toLowerCase()).filter(Boolean);
  const findings: VpnExecutableFinding[] = [];

  for (const log of targetLogs) {
    const matchedReasons: string[] = [];

    if (executableId === 'recent_and_all_network_bot') {
      if (log.isVpn) matchedReasons.push('Conexão VPN detectada');
      if (log.isProxy) matchedReasons.push('Proxy aberto detectado');
      if (log.isTor) matchedReasons.push('Nó de saída Tor identificado');
      if (log.isDatacenter) matchedReasons.push('ASN de datacenter comercial');
      if (log.timezoneMismatch) matchedReasons.push('Divergência de fuso horário');
      if (log.status === 'bloqueado') matchedReasons.push('Status bloqueado');
      if (log.riskScore >= 40) matchedReasons.push(`Risco elevado (${log.riskScore}%)`);
    } else if (executableId === 'vpn_connection_guard') {
      if (log.isVpn) matchedReasons.push('Assinatura de túnel VPN');
      if (log.isDatacenter) matchedReasons.push('Infraestrutura de hosting/datacenter');
      if (log.webrtcLeakIp) matchedReasons.push(`Candidato WebRTC ICE: ${log.webrtcLeakIp}`);
    } else if (executableId === 'proxy_detector_guard') {
      if (log.isProxy) matchedReasons.push('Tráfego via servidor proxy');
      if (log.isTor) matchedReasons.push('Circuito de anonimato Tor');
      if (log.timezoneMismatch) {
        matchedReasons.push(
          `TZ divergente (${log.browserTimezone || '?'} ≠ ${log.ipTimezone || '?'})`
        );
      }
    } else if (executableId === 'telematic_audit_engine') {
      if (log.riskScore >= 35 || log.status !== 'permitido') {
        matchedReasons.push(`Auditoria telemática: ${log.status.toUpperCase()} (${log.riskScore}%)`);
      }
      if (log.city && lowerBlockedCities.includes(log.city.trim().toLowerCase())) {
        matchedReasons.push(`Cidade sob restrição GeoIP: ${log.city}`);
      }
    }

    if (matchedReasons.length > 0) {
      findings.push({
        log,
        matchedReasons,
        severity:
          log.status === 'bloqueado' || log.riskScore >= 70
            ? 'critico'
            : 'alerta',
      });
    }
  }

  return {
    inspectedCount: targetLogs.length,
    flaggedCount: findings.length,
    findings,
  };
}

interface VpnTelemetryFileExplorerProps {
  detections: VpnDetectionLog[];
  extensions?: WikiExtension[];
  currentUser?: UserSession | null;
  onRunLiveVpnAudit: () => Promise<VpnDetectionLog>;
  onInspectDetection?: (log: VpnDetectionLog) => void;
  onDeleteDetection?: (id: string) => Promise<void> | void;
  onRefresh: () => void;
}

type ViewMode = 'details' | 'grid';

const VPN_LOGS_SUBFOLDER_PATH = `${SYSTEM_VPN_TELEMETRY_FOLDER_PATH}/registros`;

interface VirtualVpnSystemNode {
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
    | 'application/x-wiki-vpn-executable+json'
    | 'application/x-wiki-bot-executable+json'
    | 'application/x-wiki-extension+json';
  sizeBytes: number;
  updatedAt: string;
  description: string;
  vpnExecutable?: VpnVerifierExecutableDefinition;
  detectionLog?: VpnDetectionLog;
  extension?: WikiExtension;
}

function utf8Size(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export const VpnTelemetryFileExplorer: React.FC<VpnTelemetryFileExplorerProps> = ({
  detections,
  extensions = DEFAULT_EXTENSIONS,
  currentUser,
  onRunLiveVpnAudit,
  onInspectDetection,
  onDeleteDetection,
  onRefresh,
}) => {
  // Inicia diretamente dentro da pasta sistema > Verificador de VPN, Proxies e Auditoria Telemática
  const [currentPath, setCurrentPath] = useState<string>(SYSTEM_VPN_TELEMETRY_FOLDER_PATH);
  const [historyStack, setHistoryStack] = useState<string[]>([SYSTEM_VPN_TELEMETRY_FOLDER_PATH]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortDirection, setSortDirection] = useState<ExplorerSortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [editingPathBar, setEditingPathBar] = useState<boolean>(false);
  const [pathBarDraft, setPathBarDraft] = useState<string>(
    '/sistema/Verificador de VPN, Proxies e Auditoria Telemática'
  );
  const [sidebarSystemExpanded, setSidebarSystemExpanded] = useState<boolean>(true);
  const [sidebarVpnExpanded, setSidebarVpnExpanded] = useState<boolean>(true);
  const [sidebarExtParentExpanded, setSidebarExtParentExpanded] = useState<boolean>(true);

  const [runningAction, setRunningAction] = useState<'recent' | 'all' | 'live' | null>(null);
  const [lastExecution, setLastExecution] = useState<{
    executableId: VpnVerifierExecutableId;
    executableName: string;
    scope: 'recent' | 'all';
    inspectedCount: number;
    flaggedCount: number;
    findings: VpnExecutableFinding[];
    ranAt: string;
  } | null>(null);
  const [executionNotice, setExecutionNotice] = useState<string | null>(null);
  const [executionError, setExecutionError] = useState<string | null>(null);

  const activeGeoPolicy = useMemo(() => getGeoIpBlockerConfig(extensions), [extensions]);

  const formatDisplayPath = (normalized: string): string => {
    if (!normalized) return '/';
    if (normalized === SYSTEM_VPN_TELEMETRY_FOLDER_PATH) {
      return '/sistema/Verificador de VPN, Proxies e Auditoria Telemática';
    }
    if (normalized === VPN_LOGS_SUBFOLDER_PATH) {
      return '/sistema/Verificador de VPN, Proxies e Auditoria Telemática/Registros Telemáticos';
    }
    if (normalized === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) {
      return '/sistema/Verificadores de Bots';
    }
    if (normalized === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) {
      return '/sistema/extensões';
    }
    if (normalized === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH) {
      return '/sistema/extensões/Pasta das extensões';
    }
    return `/${normalized}`;
  };

  const normalizeLocalVpnPath = (raw: string): string => {
    const trimmed = String(raw || '').trim();
    const folded = trimmed
      .toLowerCase()
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '');
    if (
      folded === 'sistema/verificador de vpn, proxies e auditoria telemática/registros telemáticos' ||
      folded === 'sistema/verificador de vpn, proxies e auditoria telematica/registros telematicos' ||
      folded === `${SYSTEM_VPN_TELEMETRY_FOLDER_PATH}/registros`
    ) {
      return VPN_LOGS_SUBFOLDER_PATH;
    }
    return normalizeExplorerPath(trimmed);
  };

  const navigateToFolder = (rawTargetPath: string, options?: { pushHistory?: boolean }) => {
    const normalized = normalizeLocalVpnPath(rawTargetPath);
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

  const vpnExecutableNodes = useMemo<VirtualVpnSystemNode[]>(() => {
    const latestDetectionDate = detections[0]?.detectedAt || '';
    return VPN_TELEMETRY_EXECUTABLES.map(exec => {
      const jsonText = JSON.stringify(exec, null, 2);
      const classInfo = classifyVpnTelemetryVerifierAsExecutableApp(exec.name);
      return {
        id: exec.id,
        name: exec.fileName,
        path: `${SYSTEM_VPN_TELEMETRY_FOLDER_PATH}/${exec.id}`,
        parentPath: SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
        kind: 'file',
        classification: classInfo.classification,
        mimeType: classInfo.mimeType,
        sizeBytes: utf8Size(jsonText),
        updatedAt: latestDetectionDate,
        description: exec.description,
        vpnExecutable: exec,
      };
    });
  }, [detections]);

  const detectionLogFileNodes = useMemo<VirtualVpnSystemNode[]>(() => {
    return detections.map(log => {
      const jsonText = JSON.stringify(log, null, 2);
      const classInfo = classifyVpnTelemetryVerifierAsExecutableApp(log.id);
      return {
        id: log.id,
        name: `${log.id}.vpn.exe`,
        path: `${VPN_LOGS_SUBFOLDER_PATH}/${log.id}`,
        parentPath: VPN_LOGS_SUBFOLDER_PATH,
        kind: 'file',
        classification: classInfo.classification,
        mimeType: classInfo.mimeType,
        sizeBytes: utf8Size(jsonText),
        updatedAt: log.detectedAt || '',
        description: `${log.ip} · ${log.username || 'Anônimo'} · Risco ${log.riskScore}% (${log.status.toUpperCase()})`,
        detectionLog: log,
      };
    });
  }, [detections]);

  const botExecutableNodes = useMemo<VirtualVpnSystemNode[]>(() => {
    return BOT_TREE_CONFIGS.map(bot => {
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
      };
    });
  }, []);

  const extensionFileNodes = useMemo<VirtualVpnSystemNode[]>(() => {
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

  const currentDirectoryNodes = useMemo<VirtualVpnSystemNode[]>(() => {
    const normalized = normalizeLocalVpnPath(currentPath);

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
            'Pasta principal do sistema contendo Verificador de VPN, Proxies e Auditoria Telemática, Verificadores de Bots e extensões.',
        },
      ];
    }

    if (normalized === SYSTEM_ROOT_FOLDER_PATH) {
      return [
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
          description: `Contém ${vpnExecutableNodes.length} executáveis de rede (.vpn.exe) e ${detectionLogFileNodes.length} registro(s) telemático(s).`,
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
          description: `Contém ${botExecutableNodes.length} bots verificadores classificados como Aplicativo executável.`,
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

    if (normalized === SYSTEM_VPN_TELEMETRY_FOLDER_PATH) {
      return [
        {
          id: 'registros',
          name: 'Registros Telemáticos',
          path: VPN_LOGS_SUBFOLDER_PATH,
          parentPath: SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
          kind: 'folder',
          classification: 'Pasta',
          mimeType: 'inode/directory',
          sizeBytes: 0,
          updatedAt: detections[0]?.detectedAt || '',
          description: `Pasta com ${detectionLogFileNodes.length} auditoria(s) persistida(s) em vpn_detections (.vpn.exe).`,
        },
        ...vpnExecutableNodes,
      ];
    }

    if (normalized === VPN_LOGS_SUBFOLDER_PATH) {
      return detectionLogFileNodes;
    }

    if (normalized === SYSTEM_BOT_VERIFIERS_FOLDER_PATH) {
      return botExecutableNodes;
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
  }, [
    currentPath,
    vpnExecutableNodes,
    detectionLogFileNodes,
    botExecutableNodes,
    extensionFileNodes,
    detections,
  ]);

  const filteredAndSortedNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = currentDirectoryNodes.filter(node => {
      if (!q) return true;
      return (
        node.name.toLowerCase().includes(q) ||
        node.classification.toLowerCase().includes(q) ||
        node.description.toLowerCase().includes(q) ||
        (node.vpnExecutable?.namePt && node.vpnExecutable.namePt.toLowerCase().includes(q)) ||
        (node.detectionLog?.ip && node.detectionLog.ip.toLowerCase().includes(q))
      );
    });

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (a.kind !== b.kind) {
        return a.kind === 'folder' ? -1 : 1;
      }
      if (sortField === 'name') {
        return a.name.localeCompare(b.name, 'pt-BR') * dir;
      }
      if (sortField === 'classification') {
        return a.classification.localeCompare(b.classification, 'pt-BR') * dir;
      }
      if (sortField === 'size') {
        return (a.sizeBytes - b.sizeBytes) * dir;
      }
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

  const breadcrumbSegments = useMemo(() => {
    const parts = normalizeLocalVpnPath(currentPath).split('/').filter(Boolean);
    return parts.map((segment, idx) => {
      const segPath = parts.slice(0, idx + 1).join('/');
      let label = segment;
      if (segPath === SYSTEM_ROOT_FOLDER_PATH) label = 'sistema';
      else if (segPath === SYSTEM_VPN_TELEMETRY_FOLDER_PATH) {
        label = 'Verificador de VPN, Proxies e Auditoria Telemática';
      } else if (segPath === VPN_LOGS_SUBFOLDER_PATH) {
        label = 'Registros Telemáticos';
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

  const handleSortHeaderClick = (field: ExplorerSortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleRunExecutable = (
    exec: VpnVerifierExecutableDefinition,
    scope: 'recent' | 'all'
  ) => {
    setRunningAction(scope);
    setExecutionError(null);
    setExecutionNotice(null);

    try {
      const evaluation = evaluateVpnExecutableScope(
        exec.id,
        detections,
        scope,
        activeGeoPolicy.blockedCities,
        exec.recentHours
      );

      setLastExecution({
        executableId: exec.id,
        executableName: exec.fileName,
        scope,
        inspectedCount: evaluation.inspectedCount,
        flaggedCount: evaluation.flaggedCount,
        findings: evaluation.findings,
        ranAt: new Date().toISOString(),
      });
      setExecutionNotice(
        `${exec.fileName} (${scope === 'recent' ? 'Recentes ≤ 24h' : 'Todos os registros'}) inspecionou ${evaluation.inspectedCount} conexão(ões) e sinalizou ${evaluation.flaggedCount} ocorrência(s).`
      );
    } catch (err: unknown) {
      setExecutionError(
        err instanceof Error ? err.message : 'Falha ao executar aplicativo verificador.'
      );
    } finally {
      setRunningAction(null);
    }
  };

  const handleRunLiveAuditFromExplorer = async () => {
    setRunningAction('live');
    setExecutionError(null);
    setExecutionNotice(null);
    try {
      const result = await onRunLiveVpnAudit();
      setExecutionNotice(
        `Auditoria ao vivo executada para ${currentUser?.username || 'Sessão atual'}: IP ${result.ip} · Risco ${result.riskScore}% (${result.status.toUpperCase()}).`
      );
      onInspectDetection?.(result);
    } catch (err: unknown) {
      setExecutionError(
        err instanceof Error ? err.message : 'Falha ao auditar conexão atual.'
      );
    } finally {
      setRunningAction(null);
    }
  };

  const folderCount = filteredAndSortedNodes.filter(n => n.kind === 'folder').length;
  const fileCount = filteredAndSortedNodes.filter(n => n.kind === 'file').length;
  const unifiedBot =
    VPN_TELEMETRY_EXECUTABLES.find(e => e.id === 'recent_and_all_network_bot') ||
    VPN_TELEMETRY_EXECUTABLES[0];

  return (
    <section
      data-testid="vpn-telemetry-file-explorer"
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs"
    >
      {/* OS Window Titlebar */}
      <div className="px-4 py-2.5 bg-slate-100/90 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldAlert className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Navegador de Arquivos — sistema / Verificador de VPN, Proxies e Auditoria Telemática
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              Verificadores & Registros (.vpn.exe) = Aplicativo executável · Bot Recentes e Todos ativo · Pasta das extensões = Arquivo de aplicação editável
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => handleRunExecutable(unifiedBot, 'recent')}
            disabled={runningAction !== null}
            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Verificar Recentes (Bot)</span>
          </button>
          <button
            type="button"
            onClick={() => handleRunExecutable(unifiedBot, 'all')}
            disabled={runningAction !== null}
            className="px-2.5 py-1 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Verificar Todos (Bot)</span>
          </button>
          <button
            type="button"
            onClick={handleRunLiveAuditFromExplorer}
            disabled={runningAction !== null}
            className="px-2.5 py-1 border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Wifi className="w-3.5 h-3.5" />
            <span>Auditar Conexão Atual</span>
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
            onClick={onRefresh}
            title="Atualizar diretório"
            aria-label="Atualizar diretório"
            className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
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
                aria-label="Digitar caminho do diretório do sistema"
                value={pathBarDraft}
                onChange={e => setPathBarDraft(e.target.value)}
                autoFocus
                className="w-full font-mono text-xs bg-transparent text-slate-900 dark:text-slate-100 outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 bg-indigo-600 text-white rounded text-[11px] font-medium cursor-pointer shrink-0"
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
                data-testid="vpn-explorer-breadcrumb"
                className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs font-mono"
              >
                <UnifiedRootNavButton
                  onSelectLocalRoot={() => navigateToFolder('')}
                  localRootLabel="Raiz de VPN & Telemetria"
                  className={`px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                    currentPath === ''
                      ? 'font-semibold text-indigo-700 dark:text-indigo-400'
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
            className="w-full pl-8 pr-7 py-1 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 outline-none focus:border-indigo-600"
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
                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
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
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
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
                {/* Verificador de VPN, Proxies e Auditoria Telemática */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSidebarVpnExpanded(prev => !prev)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Expandir Verificador de VPN e Telemetria"
                  >
                    {sidebarVpnExpanded ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToFolder(SYSTEM_VPN_TELEMETRY_FOLDER_PATH)}
                    className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                      currentPath === SYSTEM_VPN_TELEMETRY_FOLDER_PATH
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-mono truncate flex-1">
                      Verificador de VPN, Proxies e Auditoria Telemática
                    </span>
                  </button>
                </div>

                {sidebarVpnExpanded && (
                  <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2">
                    <button
                      type="button"
                      onClick={() => navigateToFolder(VPN_LOGS_SUBFOLDER_PATH)}
                      className={`w-full px-2 py-1 rounded text-left text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                        currentPath === VPN_LOGS_SUBFOLDER_PATH
                          ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                      <span className="truncate flex-1">Registros Telemáticos</span>
                      <span className="font-mono tabular-nums text-[10px] text-slate-400">
                        {detectionLogFileNodes.length}
                      </span>
                    </button>
                  </div>
                )}

                {/* Verificadores de Bots */}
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
                  <span className="font-mono tabular-nums text-[10px] text-slate-400">
                    {botExecutableNodes.length}
                  </span>
                </button>

                {/* extensões -> Pasta das extensões */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSidebarExtParentExpanded(prev => !prev)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Expandir pasta extensões"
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
                    className={`flex-1 px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                      currentPath === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-mono truncate">extensões</span>
                  </button>
                </div>

                {sidebarExtParentExpanded && (
                  <div className="pl-4 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-2">
                    <button
                      type="button"
                      onClick={() => navigateToFolder(SYSTEM_EXTENSIONS_INNER_FOLDER_PATH)}
                      className={`w-full px-2 py-1 rounded text-left text-xs flex items-center gap-2 cursor-pointer transition-colors ${
                        currentPath === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate flex-1">Pasta das extensões</span>
                      <span className="font-mono tabular-nums text-[10px] text-slate-400">
                        {extensionFileNodes.length}
                      </span>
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
              <div>Nenhum item corresponde ao filtro neste diretório.</div>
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
                    const isExec = node.classification === 'Aplicativo executável';

                    return (
                      <tr
                        key={node.path}
                        data-testid={`vpn-explorer-row-${node.id}`}
                        onClick={() => setSelectedPath(node.path)}
                        onDoubleClick={() => {
                          if (isFolder) {
                            navigateToFolder(node.path);
                          } else {
                            setSelectedPath(node.path);
                            if (node.detectionLog) {
                              onInspectDetection?.(node.detectionLog);
                            }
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
                            ) : isExec ? (
                              <Terminal className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            ) : (
                              <Package className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            )}
                            <span className="font-mono font-medium truncate">{node.name}</span>
                            {isFolder && (
                              <button
                                type="button"
                                onClick={ev => {
                                  ev.stopPropagation();
                                  navigateToFolder(node.path);
                                }}
                                className="ml-auto text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer"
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
                const isExec = node.classification === 'Aplicativo executável';

                return (
                  <div
                    key={node.path}
                    onClick={() => setSelectedPath(node.path)}
                    onDoubleClick={() => {
                      if (isFolder) navigateToFolder(node.path);
                      else if (node.detectionLog) onInspectDetection?.(node.detectionLog);
                    }}
                    className={`p-3 rounded border text-center cursor-pointer transition-colors select-none flex flex-col items-center gap-1.5 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 dark:border-indigo-600'
                        : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {isFolder ? (
                      <Folder className="w-8 h-8 text-amber-500" />
                    ) : isExec ? (
                      <Terminal className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <Package className="w-8 h-8 text-blue-600 dark:text-blue-400" />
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

        {/* RIGHT PANE: Executable Inspector & Recent / All Execution Runner */}
        <div
          data-testid="vpn-explorer-inspector-pane"
          className="lg:col-span-4 bg-slate-50/40 dark:bg-slate-950/40 p-4 flex flex-col gap-3 min-w-0"
        >
          {executionNotice && (
            <div className="p-2.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-xs text-indigo-800 dark:text-indigo-200 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>{executionNotice}</span>
            </div>
          )}

          {executionError && (
            <div className="p-2.5 rounded border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
              {executionError}
            </div>
          )}

          {selectedNode?.vpnExecutable ? (
            <div className="space-y-3 flex-1 flex flex-col">
              <div className="flex items-start gap-2.5">
                <Terminal className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                    {selectedNode.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {selectedNode.classification} · {selectedNode.mimeType} · v
                    {selectedNode.vpnExecutable.version}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedNode.description}
              </p>

              <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Módulos embarcados
                </div>
                {selectedNode.vpnExecutable.capabilities.map(cap => (
                  <div key={cap} className="font-mono text-[10px]">
                    • {cap}
                  </div>
                ))}
              </div>

              {/* Execution buttons: Recent and All */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid={`exec-vpn-recent-${selectedNode.id}`}
                  disabled={runningAction !== null}
                  onClick={() => handleRunExecutable(selectedNode.vpnExecutable!, 'recent')}
                  className="px-2.5 py-2 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Verificar Recentes</span>
                </button>
                <button
                  type="button"
                  data-testid={`exec-vpn-all-${selectedNode.id}`}
                  disabled={runningAction !== null}
                  onClick={() => handleRunExecutable(selectedNode.vpnExecutable!, 'all')}
                  className="px-2.5 py-2 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Verificar Todos</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  exportTextFileDownload(
                    selectedNode.name,
                    JSON.stringify(selectedNode.vpnExecutable, null, 2)
                  )
                }
                className="w-full py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar Manifesto Executável (.vpn.exe)</span>
              </button>
            </div>
          ) : selectedNode?.detectionLog ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                <Terminal className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                    {selectedNode.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {selectedNode.classification} · {selectedNode.mimeType}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">IP Auditado:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {selectedNode.detectionLog.ip}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Usuário:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selectedNode.detectionLog.username || 'Não autenticado'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Score de Risco:</span>
                  <span className="font-mono tabular-nums font-bold">
                    {selectedNode.detectionLog.riskScore}% ({selectedNode.detectionLog.status.toUpperCase()})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">ASN / ISP:</span>
                  <span className="font-mono truncate max-w-[170px]">
                    {selectedNode.detectionLog.asn || selectedNode.detectionLog.isp || '—'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {onInspectDetection && (
                  <button
                    type="button"
                    onClick={() => onInspectDetection(selectedNode.detectionLog!)}
                    className="flex-1 px-2.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Dossiê Completo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    exportTextFileDownload(
                      selectedNode.name,
                      JSON.stringify(selectedNode.detectionLog, null, 2)
                    )
                  }
                  className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar</span>
                </button>
                {onDeleteDetection && (
                  <button
                    type="button"
                    onClick={() => onDeleteDetection(selectedNode.detectionLog!.id)}
                    className="px-2.5 py-1.5 rounded border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                )}
              </div>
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
                    Diretório do sistema · {folderCount} pasta(s), {fileCount} arquivo(s)
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Selecione um arquivo <strong>.vpn.exe</strong> para executá-lo sobre conexões{' '}
                <strong>recentes</strong> ou <strong>todas</strong> as conexões auditadas, ou navegue pela árvore{' '}
                <span className="font-mono">sistema</span> à esquerda.
              </p>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Classificação no Sistema
                </div>
                <div>• /sistema/Verificador de VPN, Proxies e Auditoria Telemática → Aplicativo executável (.vpn.exe)</div>
                <div>• /sistema/Verificadores de Bots → Aplicativo executável (.bot.exe)</div>
                <div>• /sistema/extensões/Pasta das extensões → Arquivo de aplicação editável (.ext.json)</div>
              </div>
            </div>
          )}

          {/* Last Executable Run Report */}
          {lastExecution && (
            <div
              data-testid="vpn-explorer-last-run"
              className="mt-auto pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  Execução: {lastExecution.executableName} (
                  {lastExecution.scope === 'recent' ? 'Recentes ≤ 24h' : 'Todos'})
                </span>
                <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-semibold shrink-0">
                  {lastExecution.flaggedCount}/{lastExecution.inspectedCount} sinalizado(s)
                </span>
              </div>

              {lastExecution.findings.length === 0 ? (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Nenhuma anomalia encontrada neste escopo.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {lastExecution.findings.slice(0, 8).map(item => (
                    <div
                      key={item.log.id}
                      className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {item.log.ip} · {item.log.username || 'Anônimo'}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                          <span className="truncate">{item.matchedReasons.join(' · ')}</span>
                        </div>
                      </div>
                      {onInspectDetection && (
                        <button
                          type="button"
                          onClick={() => onInspectDetection(item.log)}
                          className="text-indigo-600 dark:text-indigo-400 hover:underline shrink-0 cursor-pointer flex items-center gap-1 font-medium"
                        >
                          <span>Dossiê</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* OS Explorer Status Bar */}
      <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
        <div>
          {folderCount} pasta(s) · {fileCount} arquivo(s)
          {selectedNode ? ` · Selecionado: ${selectedNode.name} (${selectedNode.classification})` : ''}
        </div>
        <div>
          {detections.length} auditoria(s) sincronizada(s) · Bot Recentes e Todos pronto
        </div>
      </div>
    </section>
  );
};

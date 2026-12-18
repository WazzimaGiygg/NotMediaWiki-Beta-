import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

export type ExplorerNodeKind = 'folder' | 'file';
export type AdminRequestDocumentClassification =
  | 'Pedido em documento'
  | 'Pedido em documento (Arbitragem)'
  | 'Pedido em documento (CheckUser / Verificação)'
  | 'Pedido em documento (Desbloqueio)'
  | 'Pedido em documento (Exclusão LGPD / Oversight)'
  | 'Pedido em documento (Emergência 24/7)';

export type ExplorerClassification =
  | 'Pasta'
  | 'Arquivo texto'
  | 'Arquivo de aplicação editável'
  | 'Aplicativo executável'
  | AdminRequestDocumentClassification;

export type AdminRequestMimeType =
  | 'application/x-wiki-request+json'
  | 'application/x-wiki-request-arbitration+json'
  | 'application/x-wiki-request-checkuser+json'
  | 'application/x-wiki-request-unblock+json'
  | 'application/x-wiki-request-lgpd+json'
  | 'application/x-wiki-request-emergency+json';

export type AdminRequestFileExtension =
  | '.doc.json'
  | '.arb.doc.json'
  | '.cu.doc.json'
  | '.unb.doc.json'
  | '.lgpd.doc.json'
  | '.sos.doc.json';

export type ExplorerCategoryGroup =
  | 'nucleo'
  | 'usuarios'
  | 'governanca'
  | 'sistema';

export interface CollectionAccessPolicy {
  writable: boolean;
  updateAllowed: boolean;
  deletable: boolean;
  appendOnly?: boolean;
  restrictedList?: boolean;
  policyLabel: string;
}

export interface ExplorerCollectionDefinition {
  id: string;
  name: string;
  path: string;
  description: string;
  category: ExplorerCategoryGroup;
  subcollections?: string[];
  policy: CollectionAccessPolicy;
}

export interface ExplorerEntry {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  kind: ExplorerNodeKind;
  classification: ExplorerClassification;
  mimeType:
    | 'inode/directory'
    | 'text/plain'
    | 'application/x-wiki-extension+json'
    | 'application/x-wiki-bot-executable+json'
    | 'application/x-wiki-vpn-executable+json'
    | AdminRequestMimeType;
  extension:
    | ''
    | '.json'
    | '.ext.json'
    | '.bot.exe'
    | '.vpn.exe'
    | AdminRequestFileExtension;
  category?: ExplorerCategoryGroup;
  description?: string;
  sizeBytes: number;
  fieldCount: number;
  updatedAt: string;
  rawData?: Record<string, unknown>;
  textContent?: string;
  subcollections?: string[];
  policy: CollectionAccessPolicy;
  isVirtualFolderForSubcollections?: boolean;
  physicalCollectionPath?: string;
}

export type ExplorerSortField = 'name' | 'classification' | 'size' | 'updatedAt';
export type ExplorerSortDirection = 'asc' | 'desc';

export interface JsonFileClassificationResult {
  classification:
    | 'Arquivo texto'
    | 'Arquivo de aplicação editável'
    | 'Aplicativo executável'
    | AdminRequestDocumentClassification;
  mimeType:
    | 'text/plain'
    | 'application/x-wiki-extension+json'
    | 'application/x-wiki-bot-executable+json'
    | 'application/x-wiki-vpn-executable+json'
    | AdminRequestMimeType;
  isJsonTextFile: boolean;
  isEditableApplicationFile?: boolean;
  isExecutableApplication?: boolean;
  isAdminRequestDocument?: boolean;
  displayExtension: string;
}

const DEFAULT_MUTABLE_POLICY: CollectionAccessPolicy = {
  writable: true,
  updateAllowed: true,
  deletable: true,
  policyLabel: 'Leitura e Escrita (Admin)',
};

const APPEND_ONLY_IMMUTABLE_POLICY: CollectionAccessPolicy = {
  writable: true,
  updateAllowed: false,
  deletable: false,
  appendOnly: true,
  policyLabel: 'Somente Adição (Imutável)',
};

const APPEND_ONLY_ADMIN_DELETE_POLICY: CollectionAccessPolicy = {
  writable: true,
  updateAllowed: false,
  deletable: true,
  appendOnly: true,
  policyLabel: 'Sem Edição · Exclusão Admin',
};

const RESTRICTED_TOTP_POLICY: CollectionAccessPolicy = {
  writable: false,
  updateAllowed: false,
  deletable: true,
  restrictedList: true,
  policyLabel: 'Cofre Restrito (Apenas Titular)',
};

export const CATEGORY_GROUP_LABELS: Record<ExplorerCategoryGroup, string> = {
  nucleo: 'Núcleo & Enciclopédia',
  usuarios: 'Usuários & Social',
  governanca: 'Governança, Jurídico & LGPD',
  sistema: 'Sistema, Bots & Auditoria',
};

/**
 * Catálogo completo das coleções Firestore mapeadas em firestore.rules e firebase-blueprint.json.
 * Cada coleção é classificada como Pasta e cada documento JSON interno como Arquivo texto.
 */
export const FIRESTORE_COLLECTION_FOLDERS: ExplorerCollectionDefinition[] = [
  // Núcleo & Enciclopédia
  {
    id: 'articles',
    name: 'articles',
    path: 'articles',
    description: 'Artigos principais da enciclopédia sincronizados no Cloud Firestore.',
    category: 'nucleo',
    subcollections: ['revisions', 'versions'],
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'pages',
    name: 'pages',
    path: 'pages',
    description: 'Páginas wiki com histórico imutável na subpasta /versions.',
    category: 'nucleo',
    subcollections: ['versions'],
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'revisions',
    name: 'revisions',
    path: 'revisions',
    description: 'Livro-razão imutável de revisões com hash SHA-256 e sumário.',
    category: 'nucleo',
    policy: APPEND_ONLY_IMMUTABLE_POLICY,
  },
  {
    id: 'versions',
    name: 'versions',
    path: 'versions',
    description: 'Registros raiz imutáveis de versões de páginas.',
    category: 'nucleo',
    policy: APPEND_ONLY_IMMUTABLE_POLICY,
  },
  {
    id: 'article_drafts',
    name: 'article_drafts',
    path: 'article_drafts',
    description: 'Rascunhos automáticos e edições em andamento no WikiEditor.',
    category: 'nucleo',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'article_votes',
    name: 'article_votes',
    path: 'article_votes',
    description: 'Votos úteis/não úteis por artigo e editor.',
    category: 'nucleo',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'article_ratings',
    name: 'article_ratings',
    path: 'article_ratings',
    description: 'Avaliações de qualidade e comentários em artigos.',
    category: 'nucleo',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'uploaded_files',
    name: 'uploaded_files',
    path: 'uploaded_files',
    description: 'Metadados de arquivos enviados pela extensão FileUpload (5.0.0.XL.1).',
    category: 'nucleo',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'wiki_metadata',
    name: 'wiki_metadata',
    path: 'wiki_metadata',
    description: 'Metadados globais, estatísticas gerais e configurações do Wiki.',
    category: 'nucleo',
    policy: DEFAULT_MUTABLE_POLICY,
  },

  // Usuários & Social
  {
    id: 'users',
    name: 'users',
    path: 'users',
    description: 'Perfis de usuários, papéis (editor, sysop, bureaucrat) e status 2FA.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'user_pages',
    name: 'user_pages',
    path: 'user_pages',
    description: 'Páginas pessoais de usuário, userboxes e páginas de discussão.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'userpage',
    name: 'userpage',
    path: 'userpage',
    description: 'Registros de perfil legado associados às permissões administrativas.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'bannedusers',
    name: 'bannedusers',
    path: 'bannedusers',
    description: 'Contas suspensas ou banidas da plataforma.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'direct_chats',
    name: 'direct_chats',
    path: 'direct_chats',
    description: 'Salas de mensagens diretas entre editores (subpasta /messages).',
    category: 'usuarios',
    subcollections: ['messages'],
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'watchlist_subscriptions',
    name: 'watchlist_subscriptions',
    path: 'watchlist_subscriptions',
    description: 'Inscrições de páginas vigiadas pelos editores.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'article_notifications',
    name: 'article_notifications',
    path: 'article_notifications',
    description: 'Notificações de alterações em artigos monitorados.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'fcm_tokens',
    name: 'fcm_tokens',
    path: 'fcm_tokens',
    description: 'Tokens Firebase Cloud Messaging para alertas push.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'user_daily_checklists',
    name: 'user_daily_checklists',
    path: 'user_daily_checklists',
    description: 'Checklists diários de atividades e metas dos editores.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'user_monthly_points',
    name: 'user_monthly_points',
    path: 'user_monthly_points',
    description: 'Pontuação mensal de gamificação e ranking comunitário.',
    category: 'usuarios',
    policy: DEFAULT_MUTABLE_POLICY,
  },

  // Governança, Jurídico & LGPD
  {
    id: 'arbitration_cases',
    name: 'arbitration_cases',
    path: 'arbitration_cases',
    description: 'Processos formais do Conselho de Arbitragem (ArbCom).',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'checkuser_investigations',
    name: 'checkuser_investigations',
    path: 'checkuser_investigations',
    description: 'Investigações CheckUser contra múltiplas contas (fantoches).',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'account_telemetry',
    name: 'account_telemetry',
    path: 'account_telemetry',
    description: 'Sinais técnicos e telemetria de segurança para auditoria CheckUser.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'account_verifications',
    name: 'account_verifications',
    path: 'account_verifications',
    description: 'Classificações e veredictos de verificação de contas.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'linked_account_evaluations',
    name: 'linked_account_evaluations',
    path: 'linked_account_evaluations',
    description: 'Avaliações de correlação entre contas suspeitas.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'checkuser_range_blocks',
    name: 'checkuser_range_blocks',
    path: 'checkuser_range_blocks',
    description: 'Bloqueios por faixa CIDR ou ASN.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'checkuser_audit_logs',
    name: 'checkuser_audit_logs',
    path: 'checkuser_audit_logs',
    description: 'Trilha de auditoria das consultas realizadas pelo CheckUser.',
    category: 'governanca',
    policy: APPEND_ONLY_ADMIN_DELETE_POLICY,
  },
  {
    id: 'unblock_requests',
    name: 'unblock_requests',
    path: 'unblock_requests',
    description: 'Pedidos de revisão e apelo de desbloqueio.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'data_removals',
    name: 'data_removals',
    path: 'data_removals',
    description: 'Solicitações de eliminação de dados pessoais (LGPD Art. 18).',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'emergency_reports',
    name: 'emergency_reports',
    path: 'emergency_reports',
    description: 'Relatos prioritários do canal de emergência SOS 24/7.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'compliance_records',
    name: 'compliance_records',
    path: 'compliance_records',
    description: 'Registros de conformidade jurídica LGPD, Marco Civil e RGPD/DSA.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'blp_ethics_cases',
    name: 'blp_ethics_cases',
    path: 'blp_ethics_cases',
    description: 'Deliberações do Conselho de Ética para biografias de pessoas vivas.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'allowed_domains',
    name: 'allowed_domains',
    path: 'allowed_domains',
    description: 'Lista de domínios autorizados para autenticação e referências.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'site_notices',
    name: 'site_notices',
    path: 'site_notices',
    description: 'Banners e avisos globais exibidos no topo da enciclopédia.',
    category: 'governanca',
    policy: DEFAULT_MUTABLE_POLICY,
  },

  // Sistema, Bots & Auditoria
  {
    id: 'extensions',
    name: 'extensions',
    path: 'extensions',
    description: 'Extensões ativas e parâmetros do ecossistema MediaWiki/Node.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'wiki_extensions',
    name: 'wiki_extensions',
    path: 'wiki_extensions',
    description: 'Configurações auxiliares de extensões da Wiki.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'wiki_extension_registry',
    name: 'wiki_extension_registry',
    path: 'wiki_extension_registry',
    description: 'Registro oficial de manifestos extension.json.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'wiki_extension_logs',
    name: 'wiki_extension_logs',
    path: 'wiki_extension_logs',
    description: 'Logs de execução e carregamento das extensões.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'bot_agents_config',
    name: 'bot_agents_config',
    path: 'bot_agents_config',
    description: 'Configuração de agentes autônomos e rotinas de manutenção.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'bot_users',
    name: 'bot_users',
    path: 'bot_users',
    description: 'Contas de serviço e robôs registrados no sistema.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'bot_activity_logs',
    name: 'bot_activity_logs',
    path: 'bot_activity_logs',
    description: 'Histórico de execuções e patrulhas automatizadas dos bots.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'user_abuse_audits',
    name: 'user_abuse_audits',
    path: 'user_abuse_audits',
    description: 'Registros automáticos do filtro de abusos.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'vpn_detections',
    name: 'vpn_detections',
    path: 'vpn_detections',
    description: 'Verificador de VPN, Proxies e Auditoria Telemática (Aplicativo executável).',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'account_telemetry',
    name: 'account_telemetry',
    path: 'account_telemetry',
    description: 'Telemetria de contas associada à Auditoria Telemática e CheckUser (Aplicativo executável).',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'spam_incidents',
    name: 'spam_incidents',
    path: 'spam_incidents',
    description: 'Ocorrências interceptadas pelo filtro Anti-Spam.',
    category: 'sistema',
    policy: APPEND_ONLY_ADMIN_DELETE_POLICY,
  },
  {
    id: 'wiki_events',
    name: 'wiki_events',
    path: 'wiki_events',
    description: 'Fluxo histórico EventStreams persistido em nuvem.',
    category: 'sistema',
    policy: APPEND_ONLY_IMMUTABLE_POLICY,
  },
  {
    id: 'system_logs',
    name: 'system_logs',
    path: 'system_logs',
    description: 'Logs operacionais dos microsserviços e APIs.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'system_telemetry',
    name: 'system_telemetry',
    path: 'system_telemetry',
    description: 'Métricas de infraestrutura e saúde do banco.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'audit_logs',
    name: 'audit_logs',
    path: 'audit_logs',
    description: 'Trilha imutável de auditoria administrativa.',
    category: 'sistema',
    policy: APPEND_ONLY_IMMUTABLE_POLICY,
  },
  {
    id: 'sync_status',
    name: 'sync_status',
    path: 'sync_status',
    description: 'Estado da última sincronização entre Wiki e Cloud Firestore.',
    category: 'sistema',
    policy: DEFAULT_MUTABLE_POLICY,
  },
  {
    id: 'user_totp_secrets',
    name: 'user_totp_secrets',
    path: 'user_totp_secrets',
    description: 'Segredos 2FA do Google Authenticator (listagem bloqueada por segurança; leitura restrita ao próprio UID).',
    category: 'sistema',
    policy: RESTRICTED_TOTP_POLICY,
  },
];

export const SYSTEM_ROOT_FOLDER_PATH = 'sistema';
export const SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH = 'sistema/extensoes';
export const SYSTEM_EXTENSIONS_INNER_FOLDER_PATH = 'sistema/extensoes/pasta_das_extensoes';
export const SYSTEM_BOT_VERIFIERS_FOLDER_PATH = 'sistema/verificadores_bots';
export const SYSTEM_VPN_TELEMETRY_FOLDER_PATH = 'sistema/verificador_vpn_proxies_telematica';

export const SYSTEM_ADMIN_FOLDER_PATH = 'sistema/administracao';
export const SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH =
  'sistema/administracao/conselho_de_arbitragem';
export const SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH =
  'sistema/administracao/verificacao_de_contas';
export const SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH =
  'sistema/administracao/avaliacao_de_desbloqueio';
export const SYSTEM_ADMIN_LGPD_FOLDER_PATH =
  'sistema/administracao/solicitacoes_exclusao_lgpd';
export const SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH =
  'sistema/administracao/contato_emergencia_24h';

const VIRTUAL_EXTENSION_FOLDER_MAP: Record<string, string> = {
  'sistema/extensoes/pasta_das_extensoes': 'extensions',
  'sistema/extensoes/extensions': 'extensions',
  'sistema/extensoes/wiki_extensions': 'wiki_extensions',
  'sistema/extensoes/wiki_extension_registry': 'wiki_extension_registry',
  'sistema/extensoes/wiki_extension_logs': 'wiki_extension_logs',
  'sistema/verificadores_bots': 'bot_agents_config',
  'sistema/verificadores_bots/bot_users': 'bot_users',
  'sistema/verificador_vpn_proxies_telematica': 'vpn_detections',
  'sistema/verificador_vpn_proxies_telematica/account_telemetry': 'account_telemetry',
  'sistema/verificador_vpn_proxies_telematica/system_telemetry': 'system_telemetry',
  'sistema/administracao/conselho_de_arbitragem': 'arbitration_cases',
  'sistema/administracao/verificacao_de_contas': 'checkuser_investigations',
  'sistema/administracao/verificacao_de_contas/account_verifications': 'account_verifications',
  'sistema/administracao/verificacao_de_contas/linked_account_evaluations':
    'linked_account_evaluations',
  'sistema/administracao/avaliacao_de_desbloqueio': 'unblock_requests',
  'sistema/administracao/solicitacoes_exclusao_lgpd': 'data_removals',
  'sistema/administracao/contato_emergencia_24h': 'emergency_reports',
};

const EDITABLE_EXTENSION_COLLECTION_IDS = new Set([
  'extensions',
  'wiki_extensions',
  'wiki_extension_registry',
]);

const BOT_EXECUTABLE_COLLECTION_IDS = new Set([
  'bot_agents_config',
  'bot_users',
]);

const VPN_TELEMETRY_EXECUTABLE_COLLECTION_IDS = new Set([
  'vpn_detections',
  'account_telemetry',
  'system_telemetry',
]);

const ADMIN_REQUEST_COLLECTION_IDS = new Set([
  'arbitration_cases',
  'checkuser_investigations',
  'account_verifications',
  'linked_account_evaluations',
  'unblock_requests',
  'data_removals',
  'emergency_reports',
]);

/**
 * Normaliza aliases com acento (ex.: "sistema/extensões/pasta das extensões" e "sistema/administração/...") para o caminho canônico do explorador.
 */
export function normalizeExplorerPath(rawPath: string): string {
  const cleaned = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');

  if (!cleaned) return '';

  const lowerSegments = cleaned.split('/').map(seg => {
    const fold = seg
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (fold === 'sistema') return 'sistema';
    if (fold === 'extensoes' || fold === 'pasta de extensoes') return 'extensoes';
    if (fold === 'pasta das extensoes' || fold === 'pasta_das_extensoes') {
      return 'pasta_das_extensoes';
    }
    if (
      fold === 'verificadores de bots' ||
      fold === 'verificadores_bots' ||
      fold === 'bots_executaveis'
    ) {
      return 'verificadores_bots';
    }
    if (
      fold === 'verificador de vpn, proxies e auditoria telematica' ||
      fold === 'verificador de vpn proxies e auditoria telematica' ||
      fold === 'verificador de vpn' ||
      fold === 'verificador_vpn_proxies_telematica' ||
      fold === 'vpn_proxies_telematica' ||
      fold === 'auditoria telematica'
    ) {
      return 'verificador_vpn_proxies_telematica';
    }
    if (
      fold === 'administracao' ||
      fold === 'pasta de administracao' ||
      fold === 'admin'
    ) {
      return 'administracao';
    }
    if (
      fold === 'conselho de arbitragem (arbcom)' ||
      fold === 'conselho de arbitragem' ||
      fold === 'conselho_de_arbitragem' ||
      fold === 'arbcom'
    ) {
      return 'conselho_de_arbitragem';
    }
    if (
      fold === 'gestao de verificacao de contas & correlacao automatica' ||
      fold === 'verificacao de contas' ||
      fold === 'verificacao_de_contas' ||
      fold === 'checkuser'
    ) {
      return 'verificacao_de_contas';
    }
    if (
      fold === 'avaliacao de desbloqueio (revisao de sancoes)' ||
      fold === 'avaliacao de desbloqueio' ||
      fold === 'avaliacao_de_desbloqueio' ||
      fold === 'revisao de sancoes'
    ) {
      return 'avaliacao_de_desbloqueio';
    }
    if (
      fold === 'central de solicitacoes de exclusao (lgpd / oversight)' ||
      fold === 'solicitacoes de exclusao (lgpd / oversight)' ||
      fold === 'solicitacoes_exclusao_lgpd' ||
      fold === 'lgpd / oversight' ||
      fold === 'oversight'
    ) {
      return 'solicitacoes_exclusao_lgpd';
    }
    if (
      fold === 'contato de emergencia & plantao 24/7' ||
      fold === 'contato de emergencia & plantao 24 7' ||
      fold === 'contato de emergencia' ||
      fold === 'contato_emergencia_24h' ||
      fold === 'plantao 24/7'
    ) {
      return 'contato_emergencia_24h';
    }
    return seg;
  });

  if (lowerSegments.length >= 2 && lowerSegments[0] === 'sistema' && lowerSegments[1] === 'extensoes') {
    if (lowerSegments.length >= 3 && lowerSegments[2] === 'extensoes') {
      lowerSegments[2] = 'pasta_das_extensoes';
    }
  }

  return lowerSegments.join('/');
}

/**
 * Resolve caminhos virtuais da hierarquia OS (`sistema > extensões > Pasta das extensões` e `sistema > Verificadores de Bots`) para a coleção física no Firestore.
 */
export function resolvePhysicalFirestorePath(rawPath: string): string {
  const normalized = normalizeExplorerPath(rawPath);
  if (!normalized) return '';
  if (VIRTUAL_EXTENSION_FOLDER_MAP[normalized]) {
    return VIRTUAL_EXTENSION_FOLDER_MAP[normalized];
  }
  const sortedPrefixes = Object.entries(VIRTUAL_EXTENSION_FOLDER_MAP).sort(
    (a, b) => b[0].length - a[0].length
  );
  for (const [virtualPrefix, physicalCollection] of sortedPrefixes) {
    if (normalized.startsWith(`${virtualPrefix}/`)) {
      return `${physicalCollection}/${normalized.slice(virtualPrefix.length + 1)}`;
    }
  }
  return normalized;
}

export function isEditableExtensionPath(rawPath: string): boolean {
  const physical = resolvePhysicalFirestorePath(rawPath);
  const firstSegment = physical.split('/')[0] || '';
  return EDITABLE_EXTENSION_COLLECTION_IDS.has(firstSegment);
}

export function isBotExecutablePath(rawPath: string): boolean {
  const physical = resolvePhysicalFirestorePath(rawPath);
  const firstSegment = physical.split('/')[0] || '';
  return BOT_EXECUTABLE_COLLECTION_IDS.has(firstSegment);
}

export function isVpnTelemetryExecutablePath(rawPath: string): boolean {
  const physical = resolvePhysicalFirestorePath(rawPath);
  const firstSegment = physical.split('/')[0] || '';
  return VPN_TELEMETRY_EXECUTABLE_COLLECTION_IDS.has(firstSegment);
}

export function isAdminRequestDocumentPath(rawPath: string): boolean {
  const physical = resolvePhysicalFirestorePath(rawPath);
  const firstSegment = physical.split('/')[0] || '';
  return ADMIN_REQUEST_COLLECTION_IDS.has(firstSegment);
}

/**
 * Classifica explicitamente qualquer arquivo de extensão como "Arquivo de aplicação editável".
 */
export function classifyExtensionAsEditableAppFile(nameOrCollection?: string): {
  classification: 'Arquivo de aplicação editável';
  mimeType: 'application/x-wiki-extension+json';
  isEditableApplicationFile: true;
  displayExtension: '.ext.json';
} {
  return {
    classification: 'Arquivo de aplicação editável',
    mimeType: 'application/x-wiki-extension+json',
    isEditableApplicationFile: true,
    displayExtension: '.ext.json',
  };
}

/**
 * Classifica explicitamente todos os verificadores de bots como "Aplicativo executável".
 */
export function classifyBotVerifierAsExecutableApp(nameOrId?: string): {
  classification: 'Aplicativo executável';
  mimeType: 'application/x-wiki-bot-executable+json';
  isExecutableApplication: true;
  displayExtension: '.bot.exe';
} {
  return {
    classification: 'Aplicativo executável',
    mimeType: 'application/x-wiki-bot-executable+json',
    isExecutableApplication: true,
    displayExtension: '.bot.exe',
  };
}

/**
 * Classifica explicitamente o Verificador de VPN, Proxies e Auditoria Telemática como "Aplicativo executável".
 */
export function classifyVpnTelemetryVerifierAsExecutableApp(nameOrId?: string): {
  classification: 'Aplicativo executável';
  mimeType: 'application/x-wiki-vpn-executable+json';
  isExecutableApplication: true;
  displayExtension: '.vpn.exe';
} {
  return {
    classification: 'Aplicativo executável',
    mimeType: 'application/x-wiki-vpn-executable+json',
    isExecutableApplication: true,
    displayExtension: '.vpn.exe',
  };
}

/**
 * Classifica os 5 fluxos de pedidos da pasta sistema > administração como "Pedido em documento" adaptado a cada módulo.
 */
export function classifyAdminRequestAsDocumentFile(collectionOrNameOrMime?: string): {
  classification: AdminRequestDocumentClassification;
  mimeType: AdminRequestMimeType;
  isAdminRequestDocument: true;
  displayExtension: AdminRequestFileExtension;
} {
  const token = String(collectionOrNameOrMime || '')
    .trim()
    .toLowerCase();

  if (
    token === 'arbitration_cases' ||
    token.includes('arbitration') ||
    token.includes('arbcom') ||
    token.includes('conselho_de_arbitragem') ||
    token.endsWith('.arb.doc.json')
  ) {
    return {
      classification: 'Pedido em documento (Arbitragem)',
      mimeType: 'application/x-wiki-request-arbitration+json',
      isAdminRequestDocument: true,
      displayExtension: '.arb.doc.json',
    };
  }

  if (
    token === 'checkuser_investigations' ||
    token === 'account_verifications' ||
    token === 'linked_account_evaluations' ||
    token.includes('checkuser') ||
    token.includes('verificacao_de_contas') ||
    token.endsWith('.cu.doc.json')
  ) {
    return {
      classification: 'Pedido em documento (CheckUser / Verificação)',
      mimeType: 'application/x-wiki-request-checkuser+json',
      isAdminRequestDocument: true,
      displayExtension: '.cu.doc.json',
    };
  }

  if (
    token === 'unblock_requests' ||
    token.includes('unblock') ||
    token.includes('desbloqueio') ||
    token.endsWith('.unb.doc.json')
  ) {
    return {
      classification: 'Pedido em documento (Desbloqueio)',
      mimeType: 'application/x-wiki-request-unblock+json',
      isAdminRequestDocument: true,
      displayExtension: '.unb.doc.json',
    };
  }

  if (
    token === 'data_removals' ||
    token.includes('lgpd') ||
    token.includes('oversight') ||
    token.includes('exclusao') ||
    token.endsWith('.lgpd.doc.json')
  ) {
    return {
      classification: 'Pedido em documento (Exclusão LGPD / Oversight)',
      mimeType: 'application/x-wiki-request-lgpd+json',
      isAdminRequestDocument: true,
      displayExtension: '.lgpd.doc.json',
    };
  }

  if (
    token === 'emergency_reports' ||
    token.includes('emergency') ||
    token.includes('emergencia') ||
    token.includes('sos') ||
    token.endsWith('.sos.doc.json')
  ) {
    return {
      classification: 'Pedido em documento (Emergência 24/7)',
      mimeType: 'application/x-wiki-request-emergency+json',
      isAdminRequestDocument: true,
      displayExtension: '.sos.doc.json',
    };
  }

  return {
    classification: 'Pedido em documento',
    mimeType: 'application/x-wiki-request+json',
    isAdminRequestDocument: true,
    displayExtension: '.doc.json',
  };
}

/**
 * Classifica qualquer arquivo JSON (.json / application/json) como "Arquivo texto",
 * extensões (.ext.json) como "Arquivo de aplicação editável", bots/VPN/Telemetria como "Aplicativo executável",
 * e documentos de pedidos administrativos como "Pedido em documento (...)".
 */
export function classifyJsonAsTextFile(nameOrMime?: string): JsonFileClassificationResult {
  const normalized = String(nameOrMime || '').trim().toLowerCase();
  if (
    normalized.endsWith('.vpn.exe') ||
    normalized.endsWith('.telematica.exe') ||
    normalized.includes('x-wiki-vpn-executable')
  ) {
    return {
      classification: 'Aplicativo executável',
      mimeType: 'application/x-wiki-vpn-executable+json',
      isJsonTextFile: true,
      isEditableApplicationFile: false,
      isExecutableApplication: true,
      displayExtension: '.vpn.exe',
    };
  }

  if (
    normalized.endsWith('.bot.exe') ||
    normalized.endsWith('.exe.json') ||
    normalized.includes('x-wiki-bot-executable') ||
    normalized.includes('x-wiki-executable')
  ) {
    return {
      classification: 'Aplicativo executável',
      mimeType: 'application/x-wiki-bot-executable+json',
      isJsonTextFile: true,
      isEditableApplicationFile: false,
      isExecutableApplication: true,
      displayExtension: '.bot.exe',
    };
  }

  if (
    normalized.endsWith('.arb.doc.json') ||
    normalized.endsWith('.cu.doc.json') ||
    normalized.endsWith('.unb.doc.json') ||
    normalized.endsWith('.lgpd.doc.json') ||
    normalized.endsWith('.sos.doc.json') ||
    normalized.endsWith('.doc.json') ||
    normalized.endsWith('.pedido.json') ||
    normalized.includes('x-wiki-request')
  ) {
    const reqInfo = classifyAdminRequestAsDocumentFile(normalized);
    return {
      classification: reqInfo.classification,
      mimeType: reqInfo.mimeType,
      isJsonTextFile: true,
      isEditableApplicationFile: true,
      isExecutableApplication: false,
      isAdminRequestDocument: true,
      displayExtension: reqInfo.displayExtension,
    };
  }

  if (
    normalized.endsWith('.ext.json') ||
    normalized.includes('x-wiki-extension')
  ) {
    return {
      classification: 'Arquivo de aplicação editável',
      mimeType: 'application/x-wiki-extension+json',
      isJsonTextFile: true,
      isEditableApplicationFile: true,
      isExecutableApplication: false,
      displayExtension: '.ext.json',
    };
  }

  const isJson =
    normalized.endsWith('.json') ||
    normalized === 'json' ||
    normalized.includes('application/json') ||
    normalized.includes('+json');

  return {
    classification: 'Arquivo texto',
    mimeType: 'text/plain',
    isJsonTextFile: isJson,
    isEditableApplicationFile: false,
    isExecutableApplication: false,
    displayExtension: isJson ? '.json' : normalized.endsWith('.txt') ? '.txt' : '',
  };
}

/**
 * Classifica rótulo de exibição para arquivos (pedidos -> Pedido em documento; bots e VPN/Proxies/Telemetria -> Aplicativo executável; extensões -> Arquivo de aplicação editável; JSON -> Arquivo texto).
 */
export function getReadableFileClassification(fileName?: string, mimeType?: string): string {
  const lowerName = String(fileName || '').toLowerCase();
  const lowerMime = String(mimeType || '').toLowerCase();

  if (
    lowerName.endsWith('.bot.exe') ||
    lowerName.endsWith('.vpn.exe') ||
    lowerName.endsWith('.telematica.exe') ||
    lowerName.endsWith('.exe.json') ||
    lowerMime.includes('x-wiki-bot-executable') ||
    lowerMime.includes('x-wiki-vpn-executable') ||
    lowerMime.includes('x-wiki-executable')
  ) {
    return 'Aplicativo executável';
  }
  if (
    lowerName.endsWith('.arb.doc.json') ||
    lowerName.endsWith('.cu.doc.json') ||
    lowerName.endsWith('.unb.doc.json') ||
    lowerName.endsWith('.lgpd.doc.json') ||
    lowerName.endsWith('.sos.doc.json') ||
    lowerName.endsWith('.doc.json') ||
    lowerName.endsWith('.pedido.json') ||
    lowerMime.includes('x-wiki-request')
  ) {
    return classifyAdminRequestAsDocumentFile(lowerMime || lowerName).classification;
  }
  if (lowerName.endsWith('.ext.json') || lowerMime.includes('x-wiki-extension')) {
    return 'Arquivo de aplicação editável';
  }
  if (
    lowerName.endsWith('.json') ||
    lowerMime.includes('json') ||
    lowerName.endsWith('.txt') ||
    lowerMime.startsWith('text/')
  ) {
    return 'Arquivo texto';
  }
  if (lowerMime.startsWith('image/')) return 'Imagem';
  if (lowerMime.includes('pdf')) return 'Documento PDF';
  if (lowerMime.startsWith('audio/')) return 'Áudio';
  if (lowerMime.startsWith('video/')) return 'Vídeo';
  return 'Arquivo';
}

export function normalizeDocumentId(rawInput: string): string {
  return String(rawInput || '')
    .trim()
    .replace(
      /\.(arb\.doc\.json|cu\.doc\.json|unb\.doc\.json|lgpd\.doc\.json|sos\.doc\.json|doc\.json|pedido\.json|vpn\.exe|bot\.exe|telematica\.exe|exe\.json|ext\.json|app\.json|json|txt)$/i,
      ''
    )
    .replace(/[\/\\]/g, '_')
    .trim();
}

export function formatExplorerBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatExplorerTimestamp(isoOrRaw?: string): string {
  if (!isoOrRaw) return '—';
  const parsed = Date.parse(isoOrRaw);
  if (Number.isNaN(parsed)) return isoOrRaw;
  return new Date(parsed).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function serializeFirestoreValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'object') {
    const maybeTimestamp = value as { toDate?: () => Date; seconds?: number; nanoseconds?: number };
    if (typeof maybeTimestamp.toDate === 'function') {
      try {
        return maybeTimestamp.toDate().toISOString();
      } catch {
        return String(value);
      }
    }
    if (Array.isArray(value)) {
      return value.map(item => serializeFirestoreValue(item));
    }
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      result[key] = serializeFirestoreValue(val);
    }
    return result;
  }
  return value;
}

function extractUpdatedTimestamp(data: Record<string, unknown>): string {
  const candidates = [
    data.updatedAt,
    data.lastUpdated,
    data.lastSyncedAt,
    data.lastSeenAt,
    data.evaluatedAt,
    data.timestamp,
    data.createdAt,
    data.lastVerifiedAt,
    data.enrolledAt,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
    if (candidate && typeof candidate === 'object' && typeof (candidate as any).toDate === 'function') {
      try {
        return (candidate as any).toDate().toISOString();
      } catch {
        // ignore
      }
    }
  }
  return '';
}

function computeUtf8Bytes(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

export function getCollectionPolicy(folderPath: string): CollectionAccessPolicy {
  const physical = resolvePhysicalFirestorePath(folderPath);
  const segments = physical.split('/').filter(Boolean);
  const rootName = segments[0] || '';
  const subName = segments.length >= 3 ? segments[segments.length - 1] : '';

  if (subName === 'versions' || subName === 'revisions') {
    return APPEND_ONLY_IMMUTABLE_POLICY;
  }

  const known = FIRESTORE_COLLECTION_FOLDERS.find(c => c.id === rootName);
  if (known) {
    return known.policy;
  }

  return DEFAULT_MUTABLE_POLICY;
}

export function getSystemHierarchyFolders(): {
  systemRoot: ExplorerEntry;
  adminFolder: ExplorerEntry;
  adminSubfolders: ExplorerEntry[];
  extensionsParent: ExplorerEntry;
  extensionsInner: ExplorerEntry;
  botVerifiersFolder: ExplorerEntry;
  vpnTelemetryFolder: ExplorerEntry;
  extensionSubfolders: ExplorerEntry[];
} {
  const systemRoot: ExplorerEntry = {
    id: SYSTEM_ROOT_FOLDER_PATH,
    name: 'sistema',
    path: SYSTEM_ROOT_FOLDER_PATH,
    parentPath: '',
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: 'sistema',
    description:
      'Pasta principal do sistema contendo administração (pedidos), extensões, verificadores de bots e Verificador de VPN, Proxies e Auditoria Telemática.',
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    subcollections: [
      'administracao',
      'extensoes',
      'verificadores_bots',
      'verificador_vpn_proxies_telematica',
    ],
    policy: DEFAULT_MUTABLE_POLICY,
  };

  const adminFolder: ExplorerEntry = {
    id: 'administracao',
    name: 'administração',
    path: SYSTEM_ADMIN_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: 'governanca',
    description:
      'Pasta de administração dentro de sistema. Contém as pastas individuais dos 5 fluxos de pedidos em documentos.',
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    subcollections: [
      'conselho_de_arbitragem',
      'verificacao_de_contas',
      'avaliacao_de_desbloqueio',
      'solicitacoes_exclusao_lgpd',
      'contato_emergencia_24h',
    ],
    policy: DEFAULT_MUTABLE_POLICY,
  };

  const adminSubfolders: ExplorerEntry[] = [
    {
      id: 'conselho_de_arbitragem',
      name: 'Conselho de Arbitragem (ArbCom)',
      path: SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
      parentPath: SYSTEM_ADMIN_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'governanca',
      description:
        'Requerimentos e acórdãos arbitrais classificados como Pedido em documento (Arbitragem) (.arb.doc.json / arbitration_cases).',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'arbitration_cases',
    },
    {
      id: 'verificacao_de_contas',
      name: 'Gestão de Verificação de Contas & Correlação Automática',
      path: SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
      parentPath: SYSTEM_ADMIN_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'governanca',
      description:
        'Investigações CheckUser e verificações de vínculo classificadas como Pedido em documento (CheckUser / Verificação) (.cu.doc.json / checkuser_investigations).',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'checkuser_investigations',
    },
    {
      id: 'avaliacao_de_desbloqueio',
      name: 'Avaliação de Desbloqueio (Revisão de Sanções)',
      path: SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
      parentPath: SYSTEM_ADMIN_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'governanca',
      description:
        'Apelações de revisão de sanções classificadas como Pedido em documento (Desbloqueio) (.unb.doc.json / unblock_requests).',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'unblock_requests',
    },
    {
      id: 'solicitacoes_exclusao_lgpd',
      name: 'Central de Solicitações de Exclusão (LGPD / Oversight)',
      path: SYSTEM_ADMIN_LGPD_FOLDER_PATH,
      parentPath: SYSTEM_ADMIN_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'governanca',
      description:
        'Solicitações Art. 18 LGPD e Marco Civil classificadas como Pedido em documento (Exclusão LGPD / Oversight) (.lgpd.doc.json / data_removals).',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'data_removals',
    },
    {
      id: 'contato_emergencia_24h',
      name: 'Contato de Emergência & Plantão 24/7',
      path: SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
      parentPath: SYSTEM_ADMIN_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'governanca',
      description:
        'Chamados críticos SOS classificados como Pedido em documento (Emergência 24/7) (.sos.doc.json / emergency_reports).',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'emergency_reports',
    },
  ];

  const extensionsParent: ExplorerEntry = {
    id: 'extensoes',
    name: 'extensões',
    path: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: 'sistema',
    description: 'Pasta de extensões dentro de sistema. Abriga a pasta das extensões e módulos editáveis.',
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    subcollections: ['pasta_das_extensoes'],
    policy: DEFAULT_MUTABLE_POLICY,
  };

  const extensionsInner: ExplorerEntry = {
    id: 'pasta_das_extensoes',
    name: 'Pasta das extensões',
    path: SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
    parentPath: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: 'sistema',
    description: 'Pasta das extensões: todas as extensões da Wiki classificadas como arquivos de aplicações editáveis (/extensions).',
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    policy: DEFAULT_MUTABLE_POLICY,
    physicalCollectionPath: 'extensions',
  };

  const botVerifiersFolder: ExplorerEntry = {
    id: 'verificadores_bots',
    name: 'Verificadores de Bots',
    path: SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: 'sistema',
    description: 'Verificadores de bots classificados como Aplicativos executáveis (.bot.exe), incluindo o verificador de recentes e todos (/bot_agents_config).',
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    policy: DEFAULT_MUTABLE_POLICY,
    physicalCollectionPath: 'bot_agents_config',
  };

  const vpnTelemetryFolder: ExplorerEntry = {
    id: 'verificador_vpn_proxies_telematica',
    name: 'Verificador de VPN, Proxies e Auditoria Telemática',
    path: SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
    parentPath: SYSTEM_ROOT_FOLDER_PATH,
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: 'sistema',
    description:
      'Verificador de VPN, Proxies e Auditoria Telemática classificado como Aplicativo executável (.vpn.exe), com auditoria de recentes e todos (/vpn_detections).',
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    policy: DEFAULT_MUTABLE_POLICY,
    physicalCollectionPath: 'vpn_detections',
  };

  const extensionSubfolders: ExplorerEntry[] = [
    extensionsInner,
    {
      id: 'wiki_extensions',
      name: 'wiki_extensions',
      path: 'sistema/extensoes/wiki_extensions',
      parentPath: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'sistema',
      description: 'Extensões complementares classificadas como arquivos de aplicações editáveis.',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'wiki_extensions',
    },
    {
      id: 'wiki_extension_registry',
      name: 'wiki_extension_registry',
      path: 'sistema/extensoes/wiki_extension_registry',
      parentPath: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'sistema',
      description: 'Manifestos oficiais de extensões (arquivos de aplicações editáveis).',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'wiki_extension_registry',
    },
    {
      id: 'wiki_extension_logs',
      name: 'wiki_extension_logs',
      path: 'sistema/extensoes/wiki_extension_logs',
      parentPath: SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'sistema',
      description: 'Logs operacionais de execução das extensões.',
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: DEFAULT_MUTABLE_POLICY,
      physicalCollectionPath: 'wiki_extension_logs',
    },
  ];

  return {
    systemRoot,
    adminFolder,
    adminSubfolders,
    extensionsParent,
    extensionsInner,
    botVerifiersFolder,
    vpnTelemetryFolder,
    extensionSubfolders,
  };
}

export function getRootCollectionFolders(
  customFolderPaths: string[] = []
): ExplorerEntry[] {
  const baseFolders: ExplorerEntry[] = FIRESTORE_COLLECTION_FOLDERS.map(def => ({
    id: def.id,
    name: def.name,
    path: def.path,
    parentPath: '',
    kind: 'folder',
    classification: 'Pasta',
    mimeType: 'inode/directory',
    extension: '',
    category: def.category,
    description: def.description,
    sizeBytes: 0,
    fieldCount: 0,
    updatedAt: '',
    subcollections: def.subcollections,
    policy: def.policy,
  }));

  const existingIds = new Set(baseFolders.map(f => f.path));
  for (const customRaw of customFolderPaths) {
    const clean = normalizeExplorerPath(customRaw);
    if (!clean || existingIds.has(clean)) continue;
    existingIds.add(clean);
    baseFolders.push({
      id: clean,
      name: clean,
      path: clean,
      parentPath: '',
      kind: 'folder',
      classification: 'Pasta',
      mimeType: 'inode/directory',
      extension: '',
      category: 'sistema',
      description: `Pasta personalizada do Firestore (/${clean}).`,
      sizeBytes: 0,
      fieldCount: 0,
      updatedAt: '',
      policy: getCollectionPolicy(clean),
    });
  }

  return baseFolders;
}

export function buildDocumentTextFileEntry(
  folderPath: string,
  docId: string,
  rawData: Record<string, unknown>
): ExplorerEntry {
  const normalizedFolder = normalizeExplorerPath(folderPath);
  const physicalFolder = resolvePhysicalFirestorePath(normalizedFolder);
  const serialized = serializeFirestoreValue(rawData) as Record<string, unknown>;
  const textContent = JSON.stringify(serialized, null, 2);
  const sizeBytes = computeUtf8Bytes(textContent);
  const updatedAt = extractUpdatedTimestamp(serialized);
  const rootName = physicalFolder.split('/')[0] || '';
  const rootDef = FIRESTORE_COLLECTION_FOLDERS.find(c => c.id === rootName);
  const hasDocSubcollections =
    physicalFolder.split('/').length === 1 && Boolean(rootDef?.subcollections?.length);

  const isEditableApp = isEditableExtensionPath(normalizedFolder);
  const isBotExecutable = !isEditableApp && isBotExecutablePath(normalizedFolder);
  const isVpnExecutable =
    !isEditableApp && !isBotExecutable && isVpnTelemetryExecutablePath(normalizedFolder);
  const isAdminRequest =
    !isEditableApp &&
    !isBotExecutable &&
    !isVpnExecutable &&
    isAdminRequestDocumentPath(normalizedFolder);
  const isExecutableApp = isBotExecutable || isVpnExecutable;
  const adminRequestInfo = isAdminRequest
    ? classifyAdminRequestAsDocumentFile(rootName)
    : null;

  return {
    id: docId,
    name: isBotExecutable
      ? `${docId}.bot.exe`
      : isVpnExecutable
      ? `${docId}.vpn.exe`
      : adminRequestInfo
      ? `${docId}${adminRequestInfo.displayExtension}`
      : isEditableApp
      ? `${docId}.ext.json`
      : `${docId}.json`,
    path: normalizedFolder ? `${normalizedFolder}/${docId}` : docId,
    parentPath: normalizedFolder,
    kind: 'file',
    classification: isExecutableApp
      ? 'Aplicativo executável'
      : adminRequestInfo
      ? adminRequestInfo.classification
      : isEditableApp
      ? 'Arquivo de aplicação editável'
      : 'Arquivo texto',
    mimeType: isBotExecutable
      ? 'application/x-wiki-bot-executable+json'
      : isVpnExecutable
      ? 'application/x-wiki-vpn-executable+json'
      : adminRequestInfo
      ? adminRequestInfo.mimeType
      : isEditableApp
      ? 'application/x-wiki-extension+json'
      : 'text/plain',
    extension: isBotExecutable
      ? '.bot.exe'
      : isVpnExecutable
      ? '.vpn.exe'
      : adminRequestInfo
      ? adminRequestInfo.displayExtension
      : isEditableApp
      ? '.ext.json'
      : '.json',
    sizeBytes,
    fieldCount: Object.keys(serialized || {}).length,
    updatedAt,
    rawData: serialized,
    textContent,
    subcollections: hasDocSubcollections ? rootDef?.subcollections : undefined,
    policy: getCollectionPolicy(normalizedFolder),
    physicalCollectionPath: physicalFolder,
  };
}

export function isCollectionFolderPath(folderPath: string): boolean {
  const physical = resolvePhysicalFirestorePath(folderPath);
  if (
    !physical ||
    physical === SYSTEM_ROOT_FOLDER_PATH ||
    physical === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH ||
    physical === SYSTEM_ADMIN_FOLDER_PATH
  ) {
    return false;
  }
  const segments = physical.split('/').filter(Boolean);
  return segments.length % 2 === 1;
}

export function isDocumentSubfolderPath(folderPath: string): boolean {
  const physical = resolvePhysicalFirestorePath(folderPath);
  const segments = physical.split('/').filter(Boolean);
  return segments.length >= 2 && segments.length % 2 === 0;
}

export function parseStructuredFirestoreError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Erro desconhecido no Firestore.');
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // Plain message
  }
  return raw;
}

/**
 * Lista pastas ou arquivos (.json como Arquivo texto; extensões como Arquivo de aplicação editável; verificadores de bots/VPN como Aplicativo executável; pedidos administrativos como Pedido em documento adaptado).
 */
export async function listFirestoreDirectory(
  folderPath: string,
  options: { limitCount?: number; customFolders?: string[] } = {}
): Promise<ExplorerEntry[]> {
  const normalized = normalizeExplorerPath(folderPath);
  const limitCount = Math.max(1, Math.min(250, options.limitCount ?? 100));
  const hierarchy = getSystemHierarchyFolders();

  // Raiz (/): inclui a pasta principal "sistema" seguida das coleções root
  if (!normalized) {
    return [hierarchy.systemRoot, ...getRootCollectionFolders(options.customFolders)];
  }

  // Pasta principal "sistema": contém "administração", "extensões", "Verificadores de Bots", "Verificador de VPN, Proxies e Auditoria Telemática" + coleções do sistema
  if (normalized === SYSTEM_ROOT_FOLDER_PATH) {
    const systemCollections = getRootCollectionFolders(options.customFolders).filter(
      f =>
        f.category === 'sistema' &&
        !EDITABLE_EXTENSION_COLLECTION_IDS.has(f.id) &&
        f.id !== 'wiki_extension_logs'
    );
    return [
      hierarchy.adminFolder,
      hierarchy.extensionsParent,
      hierarchy.botVerifiersFolder,
      hierarchy.vpnTelemetryFolder,
      ...systemCollections,
    ];
  }

  // Pasta de administração ("sistema/administracao"): contém as pastas dos 5 tipos de pedidos
  if (normalized === SYSTEM_ADMIN_FOLDER_PATH) {
    return hierarchy.adminSubfolders;
  }

  // Pasta de extensões ("sistema/extensoes"): contém "Pasta das extensões" e pastas relacionadas
  if (normalized === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH) {
    return hierarchy.extensionSubfolders;
  }

  const physicalPath = resolvePhysicalFirestorePath(normalized);
  const segments = physicalPath.split('/').filter(Boolean);

  // Documento intermediário tratado como pasta para acessar suas subcoleções (ex.: articles/{slug})
  if (segments.length % 2 === 0) {
    const rootDef = FIRESTORE_COLLECTION_FOLDERS.find(c => c.id === segments[0]);
    const subcollections = rootDef?.subcollections || ['versions'];
    const entries: ExplorerEntry[] = [];

    try {
      const docRef = doc(db, segments[0], ...segments.slice(1));
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const parentCollection = normalized.split('/').slice(0, -1).join('/');
        entries.push(
          buildDocumentTextFileEntry(
            parentCollection,
            snap.id,
            snap.data() as Record<string, unknown>
          )
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, physicalPath);
    }

    for (const sub of subcollections) {
      const subPath = `${normalized}/${sub}`;
      entries.push({
        id: sub,
        name: sub,
        path: subPath,
        parentPath: normalized,
        kind: 'folder',
        classification: 'Pasta',
        mimeType: 'inode/directory',
        extension: '',
        description: `Subpasta (subcoleção) /${subPath}`,
        sizeBytes: 0,
        fieldCount: 0,
        updatedAt: '',
        policy: getCollectionPolicy(subPath),
        isVirtualFolderForSubcollections: true,
      });
    }

    return entries;
  }

  // Caso especial: /user_totp_secrets tem allow list: if false nas firestore.rules.
  // Para evitar PERMISSION_DENIED desnecessário, consultamos apenas o documento do próprio usuário autenticado.
  if (segments.length === 1 && segments[0] === 'user_totp_secrets') {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      return [];
    }
    try {
      const ownSnap = await getDoc(doc(db, 'user_totp_secrets', currentUid));
      if (!ownSnap.exists()) return [];
      return [
        buildDocumentTextFileEntry(
          normalized,
          ownSnap.id,
          ownSnap.data() as Record<string, unknown>
        ),
      ];
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `${physicalPath}/${currentUid}`);
    }
  }

  // Coleção ou subcoleção (1, 3, 5... segmentos)
  try {
    const colRef = collection(db, segments[0], ...segments.slice(1));
    const q = query(colRef, limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs.map(docSnap =>
      buildDocumentTextFileEntry(
        normalized,
        docSnap.id,
        docSnap.data() as Record<string, unknown>
      )
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, physicalPath);
  }
}

export function parseAndValidateJsonObjectText(rawText: string): {
  valid: boolean;
  data?: Record<string, unknown>;
  error?: string;
} {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'O conteúdo do arquivo está vazio. Informe um objeto JSON válido.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      valid: false,
      error:
        err instanceof Error
          ? `Erro de sintaxe JSON: ${err.message}`
          : 'Erro de sintaxe JSON no arquivo.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      error: 'Um documento do Firestore deve ser um objeto JSON raiz (ex.: { "chave": "valor" }).',
    };
  }

  const byteSize = computeUtf8Bytes(trimmed);
  if (byteSize > 950_000) {
    return {
      valid: false,
      error: 'O arquivo excede o limite de segurança do documento Firestore (~950 KB).',
    };
  }

  return {
    valid: true,
    data: parsed as Record<string, unknown>,
  };
}

export async function saveTextFileDocumentToFirestore(
  folderPath: string,
  docIdInput: string,
  rawJsonText: string,
  options: { isNew?: boolean } = {}
): Promise<ExplorerEntry> {
  const normalizedFolder = normalizeExplorerPath(folderPath);
  const physicalFolder = resolvePhysicalFirestorePath(normalizedFolder);
  const cleanId = normalizeDocumentId(docIdInput);
  if (!physicalFolder || !isCollectionFolderPath(normalizedFolder)) {
    throw new Error('Selecione uma pasta de coleção válida antes de salvar o arquivo.');
  }
  if (!cleanId) {
    throw new Error('Informe um identificador válido para o arquivo.');
  }

  const policy = getCollectionPolicy(normalizedFolder);
  if (!options.isNew && !policy.updateAllowed) {
    throw new Error(
      `A pasta /${normalizedFolder} possui política "${policy.policyLabel}" e não permite alterar documentos existentes.`
    );
  }
  if (options.isNew && !policy.writable) {
    throw new Error(
      `A pasta /${normalizedFolder} possui política "${policy.policyLabel}" e bloqueia gravação direta pelo navegador.`
    );
  }

  const validation = parseAndValidateJsonObjectText(rawJsonText);
  if (!validation.valid || !validation.data) {
    throw new Error(validation.error || 'Conteúdo JSON inválido.');
  }

  const physicalDocPath = `${physicalFolder}/${cleanId}`;
  const segments = physicalDocPath.split('/').filter(Boolean);
  const docRef = doc(db, segments[0], ...segments.slice(1));

  try {
    await setDoc(docRef, validation.data);
  } catch (err) {
    handleFirestoreError(
      err,
      options.isNew ? OperationType.CREATE : OperationType.UPDATE,
      physicalDocPath
    );
  }

  return buildDocumentTextFileEntry(normalizedFolder, cleanId, validation.data);
}

export async function deleteTextFileDocumentFromFirestore(
  docPath: string
): Promise<void> {
  const physicalDocPath = resolvePhysicalFirestorePath(docPath);
  const segments = physicalDocPath.split('/').filter(Boolean);
  if (segments.length < 2 || segments.length % 2 !== 0) {
    throw new Error('Caminho de arquivo inválido para exclusão.');
  }

  const folderPath = segments.slice(0, -1).join('/');
  const policy = getCollectionPolicy(folderPath);
  if (!policy.deletable) {
    throw new Error(
      `A pasta /${folderPath} é imutável (${policy.policyLabel}) e bloqueia exclusão de documentos.`
    );
  }

  try {
    const docRef = doc(db, segments[0], ...segments.slice(1));
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, physicalDocPath);
  }
}

export function sortExplorerEntries(
  entries: ExplorerEntry[],
  sortField: ExplorerSortField,
  sortDirection: ExplorerSortDirection
): ExplorerEntry[] {
  const dir = sortDirection === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    // Como em sistemas operacionais (Windows Explorer / Finder), Pastas vêm antes de Arquivos
    if (a.kind !== b.kind) {
      return a.kind === 'folder' ? -1 : 1;
    }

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
}

export function exportTextFileDownload(fileName: string, content: string): void {
  const safeName = fileName.trim() || 'documento.json';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

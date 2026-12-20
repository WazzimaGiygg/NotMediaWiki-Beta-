import type { DataRemovalRequest, UserSession } from '../types';

export const PRIVACY_POLICY_VERSION = '2026.1';
export const COOKIE_POLICY_VERSION = '2026.1';
export const PRIVACY_CONSENT_STORAGE_KEY = 'notmediawiki_privacy_consent_v1';
export const OPEN_PRIVACY_PREFERENCES_EVENT = 'notmediawiki:open-privacy-preferences';
export const PRIVACY_CONSENT_CHANGED_EVENT = 'notmediawiki:privacy-consent-changed';
export const DPO_EMAIL = 'pedrohenriquecardonaperes@gmail.com';
export const CONTROLLER_NAME = 'Projetos WazzimaGiygg (wazzimagiygg.com)';

export type ConsentJurisdiction = 'BR_LGPD' | 'EU_RGPD' | 'GLOBAL';
export type ConsentDecisionSource = 'banner' | 'privacy_center' | 'api';

export type ConsentCategory =
  | 'necessary'
  | 'preferences'
  | 'analytics'
  | 'securityTelemetry';

export interface PrivacyConsentState {
  policyVersion: string;
  cookieVersion: string;
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  securityTelemetry: boolean;
  jurisdiction: ConsentJurisdiction;
  source: ConsentDecisionSource;
  decidedAt: string;
  updatedAt: string;
}

export interface PrivacyConsentRecord extends PrivacyConsentState {
  userId: string;
}

export type DsaNoticeCategory =
  | 'dados_pessoais'
  | 'conteudo_intimo_art21'
  | 'direitos_autorais'
  | 'difamacao_blp'
  | 'conteudo_ilicito_dsa'
  | 'discurso_odio'
  | 'outro';

export type DsaLegalFramework =
  | 'LGPD'
  | 'MARCO_CIVIL'
  | 'DSA_UE'
  | 'RGPD_UE'
  | 'MISTO';

export type DsaNoticeStatus =
  | 'recebido'
  | 'em_analise'
  | 'acao_tomada'
  | 'rejeitado';

export interface DsaNoticeRecord {
  id: string;
  protocolNumber: string;
  reporterUid: string;
  reporterName: string;
  reporterEmail?: string;
  category: DsaNoticeCategory;
  legalFramework: DsaLegalFramework;
  targetUrlOrSlug: string;
  description: string;
  goodFaithConfirmed: true;
  status: DsaNoticeStatus;
  statementOfReasons?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StorageInventoryItem {
  key: string;
  category: ConsentCategory;
  purpose: string;
  retention: string;
  legalBasis: string;
}

export interface LegalBasisRow {
  purpose: string;
  dataProcessed: string;
  lgpdBasis: string;
  gdprBasis: string;
  retention: string;
}

export const STORAGE_INVENTORY: StorageInventoryItem[] = [
  {
    key: 'Firebase Auth / Sessão TOTP (2FA)',
    category: 'necessary',
    purpose: 'Autenticação segura da conta e verificação obrigatória em duas etapas.',
    retention: 'Durante a sessão ativa ou até revogação.',
    legalBasis: 'Execução de contrato (Art. 7º, V LGPD; Art. 6º, 1, b RGPD).',
  },
  {
    key: 'notmediawiki_privacy_consent_v1',
    category: 'necessary',
    purpose: 'Registra suas escolhas de privacidade e consentimento de cookies.',
    retention: '12 meses (ou até alteração manual).',
    legalBasis: 'Obrigação legal e prestação de contas (Art. 7º, II LGPD; Art. 6º, 1, c RGPD).',
  },
  {
    key: 'notmediawiki_theme / data-device-mode',
    category: 'preferences',
    purpose: 'Memoriza tema claro/escuro e modo de exibição (móvel, computador ou TV).',
    retention: 'Até exclusão pelo usuário ou limpeza do navegador.',
    legalBasis: 'Consentimento (Art. 7º, I LGPD; Diretiva ePrivacy Art. 5º(3)).',
  },
  {
    key: 'Rascunhos locais de edição (article_drafts)',
    category: 'preferences',
    purpose: 'Evita perda acidental de texto enquanto você edita artigos.',
    retention: 'Até publicação ou descarte do rascunho.',
    legalBasis: 'Consentimento / execução de funcionalidade solicitada.',
  },
  {
    key: 'Métricas agregadas de leitura',
    category: 'analytics',
    purpose: 'Estatísticas anônimas de desempenho e artigos mais lidos (desativado por padrão).',
    retention: '90 dias em formato agregado e anonimizado.',
    legalBasis: 'Consentimento prévio e explícito (opt-in — Art. 7º, I LGPD; RGPD Art. 6º, 1, a).',
  },
  {
    key: 'Hashes de segurança e integridade',
    category: 'securityTelemetry',
    purpose: 'Prevenção proporcional a spam, abuso automatizado e guarda legal de logs por 6 meses.',
    retention: '180 dias sob sigilo (Art. 15 Marco Civil da Internet).',
    legalBasis: 'Obrigação legal / segurança (Art. 7º, II LGPD; Art. 15 MCI; Diretiva NIS2).',
  },
];

export const LEGAL_BASES_MATRIX: LegalBasisRow[] = [
  {
    purpose: 'Criação de conta, edição colaborativa e histórico público (CC BY-SA 4.0)',
    dataProcessed: 'Nome de usuário, identificador da conta, revisões publicadas e e-mail (sigiloso).',
    lgpdBasis: 'Execução de contrato / procedimentos preliminares (Art. 7º, V LGPD).',
    gdprBasis: 'Execução de contrato e interesse legítimo editorial (Art. 6º, 1, b e f RGPD).',
    retention: 'Enquanto a conta existir; revisões históricas anonimizáveis mediante pedido válido.',
  },
  {
    purpose: 'Guarda obrigatória de registros de conexão e acesso a aplicações',
    dataProcessed: 'Data, hora, identificação de sessão/hash e evento de acesso sob sigilo.',
    lgpdBasis: 'Cumprimento de obrigação legal ou regulatória (Art. 7º, II LGPD).',
    gdprBasis: 'Obrigação legal aplicável ao controlador (Art. 6º, 1, c RGPD).',
    retention: '6 meses (180 dias) — eliminação após o prazo (Art. 15 Marco Civil).',
  },
  {
    purpose: 'Prevenção a fraude, spam e integridade cibernética (CheckUser/Anti-Spam)',
    dataProcessed: 'Hashes criptográficos de rede/dispositivo com revisão humana obrigatória.',
    lgpdBasis: 'Legítimo interesse e proteção do crédito/segurança (Art. 7º, IX e Art. 20 LGPD).',
    gdprBasis: 'Interesse legítimo com salvaguardas (Art. 6º, 1, f e Art. 22 RGPD; NIS2).',
    retention: 'Até 180 dias em cofre administrativo restrito.',
  },
  {
    purpose: 'Preferências visuais e estatísticas opcionais',
    dataProcessed: 'Tema, layout de tela e métricas agregadas sem rastreamento entre sites.',
    lgpdBasis: 'Consentimento livre, informado e inequívoco (Art. 7º, I LGPD).',
    gdprBasis: 'Consentimento explícito (opt-in — Art. 6º, 1, a RGPD e Diretiva ePrivacy).',
    retention: 'Até revogação pelo titular (a qualquer momento com 1 clique).',
  },
  {
    purpose: 'Atendimento de direitos, denúncias DSA e ordens judiciais',
    dataProcessed: 'Protocolo, descrição da solicitação, fundamento legal e decisão motivada.',
    lgpdBasis: 'Exercício regular de direitos e obrigação legal (Art. 7º, II e VI LGPD).',
    gdprBasis: 'Obrigação legal (DSA Arts. 16–20; RGPD Arts. 12–22).',
    retention: 'Até 5 anos para comprovação de conformidade (ANPD / autoridades UE).',
  },
];

export const DSA_CATEGORY_LABELS: Record<DsaNoticeCategory, string> = {
  dados_pessoais: 'Exposição de dados pessoais / doxxing (LGPD / RGPD)',
  conteudo_intimo_art21: 'Conteúdo íntimo sem consentimento (Art. 21 Marco Civil)',
  direitos_autorais: 'Violação de direitos autorais / licença CC BY-SA',
  difamacao_blp: 'Difamação, calúnia ou violação biográfica (WP:BLP)',
  conteudo_ilicito_dsa: 'Conteúdo ilícito / risco grave (DSA Art. 16)',
  discurso_odio: 'Discurso de ódio, ameaça ou incitação à violência',
  outro: 'Outro fundamento legal',
};

export const CONSENT_CATEGORY_META: Array<{
  id: ConsentCategory;
  title: string;
  description: string;
  required: boolean;
  lawRef: string;
}> = [
  {
    id: 'necessary',
    title: 'Estritamente necessários',
    description:
      'Garantem autenticação segura (Google Auth / 2FA), integridade da navegação, proteção contra abuso básico e gravação desta escolha de privacidade.',
    required: true,
    lawRef: 'ePrivacy Art. 5º(3) · Art. 7º, II e V LGPD',
  },
  {
    id: 'preferences',
    title: 'Preferências e experiência',
    description:
      'Memorizam tema claro/escuro, modo de exibição (móvel, computador, TV) e rascunhos locais durante a edição de artigos.',
    required: false,
    lawRef: 'Consentimento · Art. 7º, I LGPD · RGPD Art. 6º(1)(a)',
  },
  {
    id: 'analytics',
    title: 'Estatísticas agregadas (desativado por padrão)',
    description:
      'Permitem métricas anônimas e sem identificação pessoal sobre desempenho e leitura. Nenhum dado é compartilhado com redes de anúncios.',
    required: false,
    lawRef: 'Opt-in explícito · ePrivacy · RGPD Art. 6º(1)(a)',
  },
  {
    id: 'securityTelemetry',
    title: 'Telemetria adicional de segurança',
    description:
      'Auxilia na detecção opcional de bots e ataques automatizados usando hashes não reversíveis. A guarda legal mínima (Art. 15 MCI) permanece isolada e obrigatória.',
    required: false,
    lawRef: 'Diretiva NIS2 · Art. 15 Marco Civil · Art. 46 LGPD',
  },
];

export function createDefaultConsentState(
  source: ConsentDecisionSource = 'banner',
  jurisdiction: ConsentJurisdiction = 'GLOBAL'
): PrivacyConsentState {
  const now = new Date().toISOString();
  return {
    policyVersion: PRIVACY_POLICY_VERSION,
    cookieVersion: COOKIE_POLICY_VERSION,
    necessary: true,
    preferences: false,
    analytics: false,
    securityTelemetry: false,
    jurisdiction,
    source,
    decidedAt: now,
    updatedAt: now,
  };
}

export function buildRejectNonEssentialConsent(
  source: ConsentDecisionSource = 'banner',
  jurisdiction: ConsentJurisdiction = 'GLOBAL'
): PrivacyConsentState {
  const now = new Date().toISOString();
  return {
    policyVersion: PRIVACY_POLICY_VERSION,
    cookieVersion: COOKIE_POLICY_VERSION,
    necessary: true,
    preferences: false,
    analytics: false,
    securityTelemetry: false,
    jurisdiction,
    source,
    decidedAt: now,
    updatedAt: now,
  };
}

export function buildAcceptAllConsent(
  source: ConsentDecisionSource = 'banner',
  jurisdiction: ConsentJurisdiction = 'GLOBAL'
): PrivacyConsentState {
  const now = new Date().toISOString();
  return {
    policyVersion: PRIVACY_POLICY_VERSION,
    cookieVersion: COOKIE_POLICY_VERSION,
    necessary: true,
    preferences: true,
    analytics: true,
    securityTelemetry: true,
    jurisdiction,
    source,
    decidedAt: now,
    updatedAt: now,
  };
}

export function detectVisitorJurisdiction(): ConsentJurisdiction {
  if (typeof Intl === 'undefined') return 'GLOBAL';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.startsWith('America/Sao_Paulo') || tz.startsWith('America/Fortaleza') || tz.startsWith('America/Recife') || tz.startsWith('America/Manaus') || tz.startsWith('America/Belem') || tz.startsWith('America/Cuiaba') || tz.startsWith('America/Bahia') || tz.startsWith('America/Porto_Velho') || tz.startsWith('America/Rio_Branco')) {
      return 'BR_LGPD';
    }
    if (tz.startsWith('Europe/')) {
      return 'EU_RGPD';
    }
  } catch {
    // Ignore Intl errors in restricted environments
  }
  return 'GLOBAL';
}

export function loadStoredConsent(): PrivacyConsentState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PRIVACY_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PrivacyConsentState>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.cookieVersion !== COOKIE_POLICY_VERSION) return null;
    if (typeof parsed.decidedAt !== 'string') return null;

    return {
      policyVersion: typeof parsed.policyVersion === 'string' ? parsed.policyVersion : PRIVACY_POLICY_VERSION,
      cookieVersion: COOKIE_POLICY_VERSION,
      necessary: true,
      preferences: Boolean(parsed.preferences),
      analytics: Boolean(parsed.analytics),
      securityTelemetry: Boolean(parsed.securityTelemetry),
      jurisdiction:
        parsed.jurisdiction === 'BR_LGPD' || parsed.jurisdiction === 'EU_RGPD'
          ? parsed.jurisdiction
          : 'GLOBAL',
      source:
        parsed.source === 'privacy_center' || parsed.source === 'api'
          ? parsed.source
          : 'banner',
      decidedAt: parsed.decidedAt,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : parsed.decidedAt,
    };
  } catch {
    return null;
  }
}

export function saveStoredConsent(consent: PrivacyConsentState): PrivacyConsentState {
  const normalized: PrivacyConsentState = {
    policyVersion: PRIVACY_POLICY_VERSION,
    cookieVersion: COOKIE_POLICY_VERSION,
    necessary: true,
    preferences: Boolean(consent.preferences),
    analytics: Boolean(consent.analytics),
    securityTelemetry: Boolean(consent.securityTelemetry),
    jurisdiction: consent.jurisdiction || 'GLOBAL',
    source: consent.source || 'banner',
    decidedAt: consent.decidedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(PRIVACY_CONSENT_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(
        new CustomEvent(PRIVACY_CONSENT_CHANGED_EVENT, { detail: normalized })
      );
    } catch {
      // Storage unavailable / quota exceeded
    }
  }
  return normalized;
}

export function clearStoredConsent(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(PRIVACY_CONSENT_STORAGE_KEY);
      window.dispatchEvent(
        new CustomEvent(PRIVACY_CONSENT_CHANGED_EVENT, { detail: null })
      );
    } catch {
      // Ignore storage errors
    }
  }
}

export function hasConsentCategory(category: ConsentCategory): boolean {
  if (category === 'necessary') return true;
  const current = loadStoredConsent();
  if (!current) return false;
  return Boolean(current[category]);
}

export function openPrivacyPreferencesDialog(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_PRIVACY_PREFERENCES_EVENT));
  }
}

export function generateProtocolCode(prefix: 'LGPD' | 'DSA' | 'MCI'): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${year}-${suffix}`;
}

export interface DataPortabilityBundle {
  schemaVersion: string;
  exportedAt: string;
  legalBasis: string;
  controller: string;
  dpoContact: string;
  userProfile: {
    id: string;
    username: string;
    userTag?: string;
    email?: string;
    role: string;
    editCount: number;
    karma?: number;
    syncedToCloudAt?: string;
    lastLoginAt?: string;
  } | null;
  privacyConsent: PrivacyConsentState | null;
  privacyRequests: Array<{
    protocolNumber: string;
    legalBasis: string;
    targetSlug: string;
    status: string;
    createdAt: string;
  }>;
  note: string;
}

export function buildDataPortabilityBundle(params: {
  user: UserSession | null;
  consent: PrivacyConsentState | null;
  requests?: DataRemovalRequest[];
}): DataPortabilityBundle {
  const { user, consent, requests = [] } = params;
  const userId = user?.id || '';
  const userRequests = userId
    ? requests.filter(
        r =>
          (r.requesterEmail && user?.email && r.requesterEmail.toLowerCase() === user.email.toLowerCase()) ||
          r.requesterNameOrAlias === user?.username
      )
    : [];

  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    legalBasis: 'LGPD Art. 18, V (Portabilidade) · RGPD/GDPR Art. 20 (Right to Data Portability)',
    controller: CONTROLLER_NAME,
    dpoContact: DPO_EMAIL,
    userProfile: user
      ? {
          id: user.id,
          username: user.username,
          userTag: user.userTag,
          email: user.email,
          role: user.role,
          editCount: user.editCount,
          karma: user.karma,
          syncedToCloudAt: user.syncedToCloudAt,
          lastLoginAt: user.lastLoginAt,
        }
      : null,
    privacyConsent: consent,
    privacyRequests: userRequests.map(r => ({
      protocolNumber: r.protocolNumber,
      legalBasis: r.legalBasis,
      targetSlug: r.targetSlug,
      status: r.status,
      createdAt: r.createdAt,
    })),
    note:
      'Este arquivo contém os dados estruturados acessíveis localmente e na sessão atual. Para cópia integral de logs sigilosos (Art. 15 Marco Civil) ou revisões históricas, envie um pedido formal ao Encarregado (DPO) ou pela aba Seus Direitos.',
  };
}

export function downloadJsonFile(fileName: string, payload: unknown): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

import {
  analyzeSpamContent,
  AntiSpamPolicy,
  DEFAULT_ALLOWLISTED_DOMAINS,
  DEFAULT_ANTI_SPAM_POLICY,
  normalizeDomainToken,
  resolveThresholdForSensitivity,
  SlidingWindowAntiSpamTracker,
  SpamAnalysisInput,
  SpamAnalysisResult,
  SpamCheckContext,
  SpamSensitivity,
} from '../utils/antiSpamEngine';
import { getCachedAllowedDomains } from '../utils/urlHelper';
import { WikiExtension } from '../types';

export const ANTI_SPAM_STORAGE_KEY = 'notmediawiki_antispam_policy';

export interface SpamIncidentRecord {
  id: string;
  context: SpamCheckContext;
  code: string;
  score: number;
  threshold: number;
  reason: string;
  matchedDomains: string[];
  matchedKeywords: string[];
  externalLinkCount: number;
  actorId: string;
  actorName: string;
  targetSlug?: string;
  excerpt: string;
  createdAt: string;
}

function parseCsvList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map(v => String(v || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[\n,;]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Resolves runtime AntiSpamPolicy from the `ext-spamblacklist` extension parameters
 * (plus allowlisted domains cached from Firestore `allowed_domains`).
 */
export function getAntiSpamPolicyFromExtensions(extensions?: WikiExtension[]): AntiSpamPolicy {
  let source = extensions;
  if ((!source || source.length === 0) && typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem('notmediawiki_extensions');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) source = parsed;
      }
    } catch {
      // Ignore storage error
    }
  }

  const spamExt = source?.find(
    e => e.id === 'ext-spamblacklist' || e.name.toLowerCase() === 'spamblacklist'
  );

  function getParam<T>(key: string, fallback: T): T {
    const param = spamExt?.config?.find(c => c.key === key);
    return param && param.value !== undefined && param.value !== null ? (param.value as T) : fallback;
  }

  function getNum(key: string, min: number, fallback: number): number {
    const raw = Number(getParam<number>(key, fallback));
    return Number.isFinite(raw) ? Math.max(min, Math.floor(raw)) : fallback;
  }

  const sensitivityRaw = String(getParam<string>('$wgSpamSensitivity', 'balanced')).toLowerCase();
  const sensitivity: SpamSensitivity =
    sensitivityRaw === 'permissive' || sensitivityRaw === 'strict' || sensitivityRaw === 'balanced'
      ? sensitivityRaw
      : 'balanced';

  const explicitThreshold = getNum('$wgSpamScoreThreshold', 0, 0);
  const scoreThreshold = resolveThresholdForSensitivity(
    sensitivity,
    explicitThreshold > 0 ? explicitThreshold : undefined
  );

  const allowlisted = new Set<string>(DEFAULT_ALLOWLISTED_DOMAINS.map(normalizeDomainToken));
  try {
    for (const d of getCachedAllowedDomains()) {
      const norm = normalizeDomainToken(d);
      if (norm) allowlisted.add(norm);
    }
  } catch {
    // Ignore on SSR/Node
  }

  return {
    enabled: spamExt ? Boolean(spamExt.enabled) : true,
    sensitivity,
    scoreThreshold,
    maxExternalLinksArticle: getNum('$wgSpamMaxExternalLinksArticle', 1, 12),
    maxExternalLinksChatOrTalk: getNum('$wgSpamMaxExternalLinksChat', 0, 2),
    cooldownSecondsArticle: getNum('$wgSpamCooldownSeconds', 0, 8),
    cooldownSecondsChat: getNum('$wgSpamChatCooldownSeconds', 0, 2),
    cooldownSecondsTalk: getNum('$wgSpamTalkCooldownSeconds', 0, 8),
    maxActionsPerMinute: getNum('$wgSpamRateLimitPerMinute', 1, 12),
    maxChatMessagesPerMinute: getNum('$wgSpamChatRateLimitPerMinute', 1, 20),
    duplicateWindowSeconds: getNum('$wgSpamDuplicateWindowSeconds', 0, 90),
    blockUrlShorteners: Boolean(getParam<boolean>('$wgSpamBlockShorteners', true)),
    blockRepetitiveFlood: Boolean(getParam<boolean>('$wgSpamBlockRepetitiveFlood', true)),
    blockSpamKeywords: Boolean(getParam<boolean>('$wgSpamBlockSpamKeywords', true)),
    exemptAdmins: Boolean(getParam<boolean>('$wgSpamExemptAdmins', true)),
    customBlockedDomains: parseCsvList(getParam<string | string[]>('$wgSpamBlockedDomains', '')),
    customBlockedKeywords: parseCsvList(getParam<string | string[]>('$wgSpamBlockedKeywords', '')),
    allowlistedDomains: Array.from(allowlisted),
  };
}

export const clientAntiSpamTracker = new SlidingWindowAntiSpamTracker();

export function evaluateClientSpam(
  input: SpamAnalysisInput,
  extensions?: WikiExtension[]
): SpamAnalysisResult {
  const policy = getAntiSpamPolicyFromExtensions(extensions);
  return analyzeSpamContent(input, policy, clientAntiSpamTracker);
}

export function recordClientSpamSuccess(
  actorKey: string,
  context: SpamCheckContext,
  content: string,
  nowMs?: number
): void {
  clientAntiSpamTracker.recordSubmission(actorKey, context, content, nowMs);
}

export function resetClientAntiSpamTrackerForTests(actorKey?: string): void {
  clientAntiSpamTracker.reset(actorKey);
}

export function buildSpamBlacklistConfigParams(
  policy: Partial<AntiSpamPolicy>,
  preserveStrictRedirect = true
) {
  const merged = { ...DEFAULT_ANTI_SPAM_POLICY, ...policy };
  return [
    {
      key: '$wgSpamStrictDomainEnforcement',
      type: 'boolean' as const,
      value: preserveStrictRedirect,
      defaultValue: true,
      description: 'Encapsula todos os links externos com https://wazzimagiygg.com/rv/?uid=.',
    },
    {
      key: '$wgSpamSensitivity',
      type: 'string' as const,
      value: merged.sensitivity,
      defaultValue: 'balanced',
      description: 'Nível de sensibilidade anti-spam: permissive, balanced ou strict.',
    },
    {
      key: '$wgSpamScoreThreshold',
      type: 'number' as const,
      value: merged.scoreThreshold,
      defaultValue: 60,
      description: 'Pontuação mínima de risco (20–150) para bloquear conteúdo automaticamente.',
    },
    {
      key: '$wgSpamBlockShorteners',
      type: 'boolean' as const,
      value: merged.blockUrlShorteners,
      defaultValue: true,
      description: 'Bloqueia encurtadores de URL (bit.ly, tinyurl.com, t.co, is.gd, rb.gy, etc.).',
    },
    {
      key: '$wgSpamBlockRepetitiveFlood',
      type: 'boolean' as const,
      value: merged.blockRepetitiveFlood,
      defaultValue: true,
      description: 'Bloqueia floods de caracteres, linhas duplicadas, spam repetitivo e excesso de símbolos.',
    },
    {
      key: '$wgSpamBlockSpamKeywords',
      type: 'boolean' as const,
      value: merged.blockSpamKeywords,
      defaultValue: true,
      description: 'Bloqueia frases típicas de golpes cripto, cassinos ilegais, phishing e spam SEO.',
    },
    {
      key: '$wgSpamMaxExternalLinksArticle',
      type: 'number' as const,
      value: merged.maxExternalLinksArticle,
      defaultValue: 12,
      description: 'Limite máximo de links externos não permitidos em artigos e páginas.',
    },
    {
      key: '$wgSpamMaxExternalLinksChat',
      type: 'number' as const,
      value: merged.maxExternalLinksChatOrTalk,
      defaultValue: 2,
      description: 'Limite máximo de links externos em mensagens de chat, discussão e avaliações.',
    },
    {
      key: '$wgSpamCooldownSeconds',
      type: 'number' as const,
      value: merged.cooldownSecondsArticle,
      defaultValue: 8,
      description: 'Intervalo mínimo (segundos) entre salvamentos consecutivos de artigos.',
    },
    {
      key: '$wgSpamChatCooldownSeconds',
      type: 'number' as const,
      value: merged.cooldownSecondsChat,
      defaultValue: 2,
      description: 'Intervalo mínimo (segundos) entre mensagens consecutivas no chat comunitário.',
    },
    {
      key: '$wgSpamTalkCooldownSeconds',
      type: 'number' as const,
      value: merged.cooldownSecondsTalk,
      defaultValue: 8,
      description: 'Intervalo mínimo (segundos) entre postagens em páginas de discussão ou recursos.',
    },
    {
      key: '$wgSpamRateLimitPerMinute',
      type: 'number' as const,
      value: merged.maxActionsPerMinute,
      defaultValue: 12,
      description: 'Limite máximo de criações/edições de conteúdo por minuto por usuário.',
    },
    {
      key: '$wgSpamChatRateLimitPerMinute',
      type: 'number' as const,
      value: merged.maxChatMessagesPerMinute,
      defaultValue: 20,
      description: 'Limite máximo de mensagens no chat por minuto por usuário.',
    },
    {
      key: '$wgSpamDuplicateWindowSeconds',
      type: 'number' as const,
      value: merged.duplicateWindowSeconds,
      defaultValue: 90,
      description: 'Janela em segundos que bloqueia o reenvio idêntico de texto (anti-duplicação).',
    },
    {
      key: '$wgSpamExemptAdmins',
      type: 'boolean' as const,
      value: merged.exemptAdmins,
      defaultValue: true,
      description: 'Isenta burocratas e administradores de limites de frequência e pontuação moderada.',
    },
    {
      key: '$wgSpamBlockedDomains',
      type: 'string' as const,
      value: Array.isArray(merged.customBlockedDomains)
        ? merged.customBlockedDomains.join(', ')
        : '',
      defaultValue: '',
      description: 'Lista separada por vírgula de domínios adicionais bloqueados na wiki.',
    },
    {
      key: '$wgSpamBlockedKeywords',
      type: 'string' as const,
      value: Array.isArray(merged.customBlockedKeywords)
        ? merged.customBlockedKeywords.join(', ')
        : '',
      defaultValue: '',
      description: 'Lista separada por vírgula de termos ou expressões bloqueadas pelo anti-spam.',
    },
  ];
}

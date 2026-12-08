import { Request } from 'express';
import rateLimit from 'express-rate-limit';
import {
  analyzeSpamContent,
  AntiSpamPolicy,
  DEFAULT_ANTI_SPAM_POLICY,
  normalizeDomainToken,
  resolveThresholdForSensitivity,
  SlidingWindowAntiSpamTracker,
  SpamAnalysisResult,
  SpamCheckContext,
} from '../../src/utils/antiSpamEngine.js';

export interface BlockedSpamAttemptLog {
  timestamp: string;
  context: SpamCheckContext;
  code: string;
  score: number;
  actor: string;
  targetSlug?: string;
  matchedDomains: string[];
  matchedKeywords: string[];
  reason: string;
}

let currentPolicy: AntiSpamPolicy = {
  ...DEFAULT_ANTI_SPAM_POLICY,
  customBlockedDomains: [],
  customBlockedKeywords: [],
  allowlistedDomains: [...DEFAULT_ANTI_SPAM_POLICY.allowlistedDomains],
};

const serverTracker = new SlidingWindowAntiSpamTracker();
let totalBlockedAttempts = 0;
const recentBlockedAttempts: BlockedSpamAttemptLog[] = [];
const MAX_RECENT_ATTEMPTS = 100;

export function getAntiSpamPolicy(): AntiSpamPolicy {
  return {
    ...currentPolicy,
    customBlockedDomains: [...currentPolicy.customBlockedDomains],
    customBlockedKeywords: [...currentPolicy.customBlockedKeywords],
    allowlistedDomains: [...currentPolicy.allowlistedDomains],
  };
}

export function updateAntiSpamPolicy(patch: Partial<AntiSpamPolicy>): AntiSpamPolicy {
  const nextSensitivity =
    patch.sensitivity === 'permissive' ||
    patch.sensitivity === 'balanced' ||
    patch.sensitivity === 'strict'
      ? patch.sensitivity
      : currentPolicy.sensitivity;

  const nextThreshold =
    typeof patch.scoreThreshold === 'number'
      ? resolveThresholdForSensitivity(nextSensitivity, patch.scoreThreshold)
      : patch.sensitivity
        ? resolveThresholdForSensitivity(nextSensitivity)
        : currentPolicy.scoreThreshold;

  currentPolicy = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : currentPolicy.enabled,
    sensitivity: nextSensitivity,
    scoreThreshold: nextThreshold,
    maxExternalLinksArticle:
      typeof patch.maxExternalLinksArticle === 'number'
        ? Math.max(1, Math.min(200, Math.floor(patch.maxExternalLinksArticle)))
        : currentPolicy.maxExternalLinksArticle,
    maxExternalLinksChatOrTalk:
      typeof patch.maxExternalLinksChatOrTalk === 'number'
        ? Math.max(0, Math.min(50, Math.floor(patch.maxExternalLinksChatOrTalk)))
        : currentPolicy.maxExternalLinksChatOrTalk,
    cooldownSecondsArticle:
      typeof patch.cooldownSecondsArticle === 'number'
        ? Math.max(0, Math.min(300, Math.floor(patch.cooldownSecondsArticle)))
        : currentPolicy.cooldownSecondsArticle,
    cooldownSecondsChat:
      typeof patch.cooldownSecondsChat === 'number'
        ? Math.max(0, Math.min(120, Math.floor(patch.cooldownSecondsChat)))
        : currentPolicy.cooldownSecondsChat,
    cooldownSecondsTalk:
      typeof patch.cooldownSecondsTalk === 'number'
        ? Math.max(0, Math.min(300, Math.floor(patch.cooldownSecondsTalk)))
        : currentPolicy.cooldownSecondsTalk,
    maxActionsPerMinute:
      typeof patch.maxActionsPerMinute === 'number'
        ? Math.max(1, Math.min(200, Math.floor(patch.maxActionsPerMinute)))
        : currentPolicy.maxActionsPerMinute,
    maxChatMessagesPerMinute:
      typeof patch.maxChatMessagesPerMinute === 'number'
        ? Math.max(1, Math.min(200, Math.floor(patch.maxChatMessagesPerMinute)))
        : currentPolicy.maxChatMessagesPerMinute,
    duplicateWindowSeconds:
      typeof patch.duplicateWindowSeconds === 'number'
        ? Math.max(0, Math.min(3600, Math.floor(patch.duplicateWindowSeconds)))
        : currentPolicy.duplicateWindowSeconds,
    blockUrlShorteners:
      typeof patch.blockUrlShorteners === 'boolean'
        ? patch.blockUrlShorteners
        : currentPolicy.blockUrlShorteners,
    blockRepetitiveFlood:
      typeof patch.blockRepetitiveFlood === 'boolean'
        ? patch.blockRepetitiveFlood
        : currentPolicy.blockRepetitiveFlood,
    blockSpamKeywords:
      typeof patch.blockSpamKeywords === 'boolean'
        ? patch.blockSpamKeywords
        : currentPolicy.blockSpamKeywords,
    exemptAdmins:
      typeof patch.exemptAdmins === 'boolean'
        ? patch.exemptAdmins
        : currentPolicy.exemptAdmins,
    customBlockedDomains: Array.isArray(patch.customBlockedDomains)
      ? Array.from(
          new Set(patch.customBlockedDomains.map(normalizeDomainToken).filter(Boolean))
        ).slice(0, 200)
      : [...currentPolicy.customBlockedDomains],
    customBlockedKeywords: Array.isArray(patch.customBlockedKeywords)
      ? Array.from(
          new Set(
            patch.customBlockedKeywords.map(k => String(k || '').trim().toLowerCase()).filter(Boolean)
          )
        ).slice(0, 200)
      : [...currentPolicy.customBlockedKeywords],
    allowlistedDomains: Array.isArray(patch.allowlistedDomains)
      ? Array.from(
          new Set(patch.allowlistedDomains.map(normalizeDomainToken).filter(Boolean))
        ).slice(0, 200)
      : [...currentPolicy.allowlistedDomains],
  };

  return getAntiSpamPolicy();
}

export function getAntiSpamStatus(includeLogs: boolean) {
  return {
    extensionId: 'ext-spamblacklist',
    enabled: currentPolicy.enabled,
    sensitivity: currentPolicy.sensitivity,
    scoreThreshold: currentPolicy.scoreThreshold,
    cooldownSecondsArticle: currentPolicy.cooldownSecondsArticle,
    cooldownSecondsChat: currentPolicy.cooldownSecondsChat,
    cooldownSecondsTalk: currentPolicy.cooldownSecondsTalk,
    totalBlockedAttempts,
    ...(includeLogs
      ? {
          policy: getAntiSpamPolicy(),
          recentBlockedAttempts: [...recentBlockedAttempts],
        }
      : {}),
  };
}

export function evaluateServerSpam(params: {
  content: string;
  title?: string;
  comment?: string;
  context: SpamCheckContext;
  actorKey: string;
  userRole?: string;
  honeypotValue?: string;
  targetSlug?: string;
  forceCheck?: boolean;
  recordOnAllow?: boolean;
}): SpamAnalysisResult {
  const result = analyzeSpamContent(
    {
      content: params.content,
      title: params.title,
      comment: params.comment,
      context: params.context,
      actorKey: params.actorKey,
      userRole: params.userRole,
      honeypotValue: params.honeypotValue,
      forceCheck: params.forceCheck,
    },
    currentPolicy,
    params.forceCheck ? undefined : serverTracker
  );

  if (result.blocked && !params.forceCheck) {
    totalBlockedAttempts += 1;
    recentBlockedAttempts.unshift({
      timestamp: new Date().toISOString(),
      context: params.context,
      code: result.code,
      score: result.score,
      actor: params.actorKey,
      targetSlug: params.targetSlug,
      matchedDomains: [...result.matchedDomains],
      matchedKeywords: [...result.matchedKeywords],
      reason: result.reason,
    });
    if (recentBlockedAttempts.length > MAX_RECENT_ATTEMPTS) {
      recentBlockedAttempts.pop();
    }
  } else if (result.allowed && params.recordOnAllow && !params.forceCheck) {
    serverTracker.recordSubmission(params.actorKey, params.context, params.content);
  }

  return result;
}

export function resolveRequestActorKey(req: Request): string {
  if (req.user?.id) return `user:${req.user.id}`;
  return `ip:${req.ip || 'unknown'}`;
}

/**
 * Dedicated express-rate-limit guard for write-mutating API routes.
 */
export const writeMutationLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Muitas operações de escrita enviadas em curto período. Aguarde alguns minutos.',
    code: 'WRITE_RATE_LIMIT_EXCEEDED',
    extension: 'ext-spamblacklist',
  },
  validate: false,
});

export function resetAntiSpamPolicyForTests(): void {
  currentPolicy = {
    ...DEFAULT_ANTI_SPAM_POLICY,
    customBlockedDomains: [],
    customBlockedKeywords: [],
    allowlistedDomains: [...DEFAULT_ANTI_SPAM_POLICY.allowlistedDomains],
  };
  serverTracker.reset();
  totalBlockedAttempts = 0;
  recentBlockedAttempts.length = 0;
}

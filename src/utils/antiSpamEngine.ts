/**
 * Isomorphic Multi-Layer Anti-Spam Protection Engine (NotMediaWiki / WazzimaGiygg)
 * Shared by React UI components, MediaWiki HookRunner, and Express API Gateway.
 */

export type SpamSensitivity = 'permissive' | 'balanced' | 'strict';

export type SpamCheckContext =
  | 'article_edit'
  | 'article_create'
  | 'chat_message'
  | 'talk_post'
  | 'article_rating'
  | 'unblock_appeal'
  | 'user_page_edit';

export type SpamRateBucket = 'article' | 'chat' | 'talk';

export type SpamSignalCode =
  | 'HONEYPOT_TRIGGERED'
  | 'XSS_INJECTION'
  | 'BLACKLISTED_DOMAIN'
  | 'URL_SHORTENER'
  | 'SPAM_KEYWORD'
  | 'EXTERNAL_LINK_FLOOD'
  | 'HIGH_LINK_DENSITY'
  | 'CHAR_REPETITION_FLOOD'
  | 'WORD_REPETITION_FLOOD'
  | 'LINE_DUPLICATION_FLOOD'
  | 'EXCESSIVE_CAPS'
  | 'SYMBOL_NOISE'
  | 'RATE_LIMIT_COOLDOWN'
  | 'RATE_LIMIT_BURST'
  | 'DUPLICATE_SUBMISSION';

export interface SpamSignal {
  code: SpamSignalCode;
  weight: number;
  label: string;
  detail?: string;
}

export interface AntiSpamPolicy {
  enabled: boolean;
  sensitivity: SpamSensitivity;
  scoreThreshold: number;
  maxExternalLinksArticle: number;
  maxExternalLinksChatOrTalk: number;
  cooldownSecondsArticle: number;
  cooldownSecondsChat: number;
  cooldownSecondsTalk: number;
  maxActionsPerMinute: number;
  maxChatMessagesPerMinute: number;
  duplicateWindowSeconds: number;
  blockUrlShorteners: boolean;
  blockRepetitiveFlood: boolean;
  blockSpamKeywords: boolean;
  exemptAdmins: boolean;
  customBlockedDomains: string[];
  customBlockedKeywords: string[];
  allowlistedDomains: string[];
}

export interface SpamAnalysisInput {
  content: string;
  title?: string;
  comment?: string;
  context: SpamCheckContext;
  actorKey?: string;
  userRole?: string;
  honeypotValue?: string;
  bypassAdmins?: boolean;
  forceCheck?: boolean;
  nowMs?: number;
}

export interface SpamAnalysisResult {
  allowed: boolean;
  blocked: boolean;
  score: number;
  threshold: number;
  code: 'OK' | SpamSignalCode | 'SPAM_CONTENT_BLOCKED';
  reason: string;
  retryAfterSeconds?: number;
  signals: SpamSignal[];
  matchedDomains: string[];
  matchedKeywords: string[];
  externalLinkCount: number;
}

export const DEFAULT_ALLOWLISTED_DOMAINS: string[] = [
  'wazzimagiygg.com',
  'core.wazzimagiygg.com',
  'support.wazzimagiygg.com',
  'wikipedia.org',
  'pt.wikipedia.org',
  'en.wikipedia.org',
  'mediawiki.org',
  'wikimedia.org',
  'github.com',
  'w3.org',
  'creativecommons.org',
];

export const BUILTIN_MALICIOUS_DOMAINS: string[] = [
  'spam-phishing',
  'free-crypto-giveaway',
  'phishing-test-domain.tk',
  'trojan-download.exe',
  'grabify.link',
  'iplogger.org',
  'iplogger.com',
  '2no.co',
  'yip.su',
  'blasze.com',
  'casino-bonus-free.xyz',
  'crypto-airdrop-claim.top',
  'verify-wallet-airdrop.xyz',
  'win-free-robux.click',
];

export const BUILTIN_URL_SHORTENERS: string[] = [
  'bit.ly',
  'tinyurl.com',
  'goo.gl',
  't.co',
  'is.gd',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
  'ow.ly',
  'tiny.cc',
  'adf.ly',
  'sh.st',
  'mcaf.ee',
  'v.gd',
  'rebrand.ly',
  'clck.ru',
];

export const BUILTIN_SPAM_KEYWORDS: string[] = [
  'free crypto giveaway',
  'airdrop claim',
  'double your bitcoin',
  'double your btc',
  'connect your wallet now',
  'seed phrase',
  'ganhe bitcoin grátis',
  'cripto grátis',
  'online casino bonus',
  'cassino online',
  'jogo do tigrinho',
  'fortune tiger link',
  'aposta garantida',
  'free spins no deposit',
  'buy backlinks',
  'cheap seo service',
  'buy viagra',
  'cheap cialis',
  'compre sem receita',
  'trabalhe de casa e ganhe',
  'renda extra garantida',
  'dinheiro fácil e rápido',
  'clique no link da bio',
  'chame no whatsapp agora',
  'onlyfans leak',
];

export const DEFAULT_ANTI_SPAM_POLICY: AntiSpamPolicy = {
  enabled: true,
  sensitivity: 'balanced',
  scoreThreshold: 60,
  maxExternalLinksArticle: 12,
  maxExternalLinksChatOrTalk: 2,
  cooldownSecondsArticle: 8,
  cooldownSecondsChat: 2,
  cooldownSecondsTalk: 8,
  maxActionsPerMinute: 12,
  maxChatMessagesPerMinute: 20,
  duplicateWindowSeconds: 90,
  blockUrlShorteners: true,
  blockRepetitiveFlood: true,
  blockSpamKeywords: true,
  exemptAdmins: true,
  customBlockedDomains: [],
  customBlockedKeywords: [],
  allowlistedDomains: [...DEFAULT_ALLOWLISTED_DOMAINS],
};

export function resolveThresholdForSensitivity(
  sensitivity: SpamSensitivity,
  explicitThreshold?: number
): number {
  if (typeof explicitThreshold === 'number' && Number.isFinite(explicitThreshold)) {
    return Math.min(150, Math.max(20, Math.round(explicitThreshold)));
  }
  switch (sensitivity) {
    case 'permissive':
      return 85;
    case 'strict':
      return 40;
    case 'balanced':
    default:
      return 60;
  }
}

export function normalizeDomainToken(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/^\/\//, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .split(':')[0]
    .replace(/[.,;:!?)\]}'"]+$/g, '');
  return cleaned;
}

export function isAllowlistedDomain(domain: string, allowlist: string[]): boolean {
  const normalized = normalizeDomainToken(domain);
  if (!normalized) return false;
  return allowlist.some(allowed => {
    const cleanAllowed = normalizeDomainToken(allowed);
    if (!cleanAllowed) return false;
    return normalized === cleanAllowed || normalized.endsWith(`.${cleanAllowed}`);
  });
}

export function extractExternalDomains(text: string): string[] {
  if (!text) return [];
  const domains: string[] = [];
  const urlPattern =
    /(?:https?:\/\/|\/\/)([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(?::\d+)?(?:\/[^\s\]<>"')]*)?|\b((?:bit\.ly|tinyurl\.com|goo\.gl|t\.co|is\.gd|rb\.gy|cutt\.ly|shorturl\.at|ow\.ly|tiny\.cc|adf\.ly|sh\.st|grabify\.link|iplogger\.org)\/[^\s\]<>"')]*)/gi;

  let match: RegExpExecArray | null;
  while ((match = urlPattern.exec(text)) !== null) {
    const rawHost = match[1] || match[2] || '';
    const domain = normalizeDomainToken(rawHost);
    if (domain) {
      domains.push(domain);
    }
  }
  return domains;
}

export function normalizeSpamFingerprint(content: string): string {
  const normalized = String(content || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!normalized) return '';
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${(hash >>> 0).toString(36)}:${normalized.length}`;
}

export function mapContextToBucket(context: SpamCheckContext): SpamRateBucket {
  if (context === 'chat_message') return 'chat';
  if (context === 'talk_post' || context === 'article_rating' || context === 'unblock_appeal') {
    return 'talk';
  }
  return 'article';
}

interface ActorRateRecord {
  timestamps: number[];
  recentFingerprints: Array<{ hash: string; timestamp: number }>;
}

/**
 * Sliding-window rate-limiter and duplicate-submission tracker.
 */
export class SlidingWindowAntiSpamTracker {
  private records = new Map<string, ActorRateRecord>();

  private getKey(actorKey: string, bucket: SpamRateBucket): string {
    return `${bucket}:${(actorKey || 'anon').toLowerCase().trim() || 'anon'}`;
  }

  public evaluateRateAndDuplicates(
    actorKey: string,
    context: SpamCheckContext,
    content: string,
    policy: AntiSpamPolicy,
    nowMs = Date.now()
  ): SpamAnalysisResult | null {
    const bucket = mapContextToBucket(context);
    const key = this.getKey(actorKey, bucket);
    const rec = this.records.get(key);
    if (!rec) return null;

    const cutoffMinute = nowMs - 60_000;
    const recentMinute = rec.timestamps.filter(ts => ts >= cutoffMinute);
    rec.timestamps = recentMinute;

    const dupCutoff = nowMs - policy.duplicateWindowSeconds * 1000;
    rec.recentFingerprints = rec.recentFingerprints.filter(fp => fp.timestamp >= dupCutoff);

    // 1. Cooldown check
    const cooldownSec =
      bucket === 'chat'
        ? policy.cooldownSecondsChat
        : bucket === 'talk'
          ? policy.cooldownSecondsTalk
          : policy.cooldownSecondsArticle;

    if (cooldownSec > 0 && recentMinute.length > 0) {
      const lastTs = recentMinute[recentMinute.length - 1];
      const elapsedSec = (nowMs - lastTs) / 1000;
      if (elapsedSec < cooldownSec) {
        const remaining = Math.max(1, Math.ceil(cooldownSec - elapsedSec));
        return {
          allowed: false,
          blocked: true,
          score: 100,
          threshold: policy.scoreThreshold,
          code: 'RATE_LIMIT_COOLDOWN',
          reason: `Proteção Anti-Spam: aguarde ${remaining}s antes de enviar outra ${
            bucket === 'chat' ? 'mensagem' : bucket === 'talk' ? 'postagem' : 'edição'
          }.`,
          retryAfterSeconds: remaining,
          signals: [
            {
              code: 'RATE_LIMIT_COOLDOWN',
              weight: 100,
              label: 'Intervalo mínimo (cooldown) entre envios',
              detail: `Restam ${remaining}s`,
            },
          ],
          matchedDomains: [],
          matchedKeywords: [],
          externalLinkCount: 0,
        };
      }
    }

    // 2. Burst rate-limit per minute
    const limitPerMin =
      bucket === 'chat' ? policy.maxChatMessagesPerMinute : policy.maxActionsPerMinute;
    if (limitPerMin > 0 && recentMinute.length >= limitPerMin) {
      const oldestTs = recentMinute[0];
      const retryAfter = Math.max(1, Math.ceil((oldestTs + 60_000 - nowMs) / 1000));
      return {
        allowed: false,
        blocked: true,
        score: 100,
        threshold: policy.scoreThreshold,
        code: 'RATE_LIMIT_BURST',
        reason: `Limite de frequência atingido (${limitPerMin} ações/min). Aguarde ${retryAfter}s para tentar novamente.`,
        retryAfterSeconds: retryAfter,
        signals: [
          {
            code: 'RATE_LIMIT_BURST',
            weight: 100,
            label: 'Excesso de envios em 1 minuto',
            detail: `${recentMinute.length}/${limitPerMin} na janela`,
          },
        ],
        matchedDomains: [],
        matchedKeywords: [],
        externalLinkCount: 0,
      };
    }

    // 3. Duplicate content within window (requires non-trivial length >= 8 chars)
    const trimmedLen = String(content || '').trim().length;
    if (policy.duplicateWindowSeconds > 0 && trimmedLen >= 8) {
      const fp = normalizeSpamFingerprint(content);
      const dupMatch = rec.recentFingerprints.find(item => item.hash === fp);
      if (dupMatch) {
        const remaining = Math.max(
          1,
          Math.ceil((dupMatch.timestamp + policy.duplicateWindowSeconds * 1000 - nowMs) / 1000)
        );
        return {
          allowed: false,
          blocked: true,
          score: 90,
          threshold: policy.scoreThreshold,
          code: 'DUPLICATE_SUBMISSION',
          reason: `Envio duplicado bloqueado pelo Anti-Spam. Evite repetir exatamente o mesmo conteúdo (${remaining}s).`,
          retryAfterSeconds: remaining,
          signals: [
            {
              code: 'DUPLICATE_SUBMISSION',
              weight: 90,
              label: 'Conteúdo idêntico enviado recentemente',
            },
          ],
          matchedDomains: [],
          matchedKeywords: [],
          externalLinkCount: 0,
        };
      }
    }

    return null;
  }

  public recordSubmission(
    actorKey: string,
    context: SpamCheckContext,
    content: string,
    nowMs = Date.now()
  ): void {
    const bucket = mapContextToBucket(context);
    const key = this.getKey(actorKey, bucket);
    const rec = this.records.get(key) || { timestamps: [], recentFingerprints: [] };
    rec.timestamps.push(nowMs);
    if (rec.timestamps.length > 60) {
      rec.timestamps = rec.timestamps.slice(-60);
    }
    const fp = normalizeSpamFingerprint(content);
    if (fp && String(content || '').trim().length >= 8) {
      rec.recentFingerprints.push({ hash: fp, timestamp: nowMs });
      if (rec.recentFingerprints.length > 25) {
        rec.recentFingerprints = rec.recentFingerprints.slice(-25);
      }
    }
    this.records.set(key, rec);
  }

  public reset(actorKey?: string): void {
    if (!actorKey) {
      this.records.clear();
      return;
    }
    const suffix = `:${actorKey.toLowerCase().trim()}`;
    for (const k of this.records.keys()) {
      if (k.endsWith(suffix)) {
        this.records.delete(k);
      }
    }
  }
}

export function analyzeSpamContent(
  input: SpamAnalysisInput,
  policy: AntiSpamPolicy = DEFAULT_ANTI_SPAM_POLICY,
  tracker?: SlidingWindowAntiSpamTracker
): SpamAnalysisResult {
  const threshold = resolveThresholdForSensitivity(policy.sensitivity, policy.scoreThreshold);
  const fullText = [input.title || '', input.content || '', input.comment || '']
    .filter(Boolean)
    .join('\n');
  const combinedBody = `${input.title ? `${input.title}\n` : ''}${input.content || ''}`;
  const isAdminActor =
    !input.forceCheck &&
    Boolean(
      (input.bypassAdmins ?? policy.exemptAdmins) &&
        input.userRole &&
        ['bureaucrat', 'sysop'].includes(input.userRole.toLowerCase())
    );

  const signals: SpamSignal[] = [];
  const matchedDomains: string[] = [];
  const matchedKeywords: string[] = [];

  // 0. Honeypot decoy field (blocks regardless of enabled/admin unless disabled completely)
  if (typeof input.honeypotValue === 'string' && input.honeypotValue.trim().length > 0) {
    signals.push({
      code: 'HONEYPOT_TRIGGERED',
      weight: 100,
      label: 'Campo oculto anti-bot (honeypot) preenchido automaticamente',
    });
    return {
      allowed: false,
      blocked: true,
      score: 100,
      threshold,
      code: 'HONEYPOT_TRIGGERED',
      reason: 'Bloqueado pela proteção anti-spam: comportamento automatizado de formulário detectado.',
      signals,
      matchedDomains: [],
      matchedKeywords: [],
      externalLinkCount: 0,
    };
  }

  // Always disallow active XSS patterns in content
  if (/<script\b|javascript:/i.test(combinedBody)) {
    signals.push({
      code: 'XSS_INJECTION',
      weight: 100,
      label: 'Padrão de script malicioso ou URI javascript: detectado',
    });
    return {
      allowed: false,
      blocked: true,
      score: 100,
      threshold,
      code: 'XSS_INJECTION',
      reason: 'Bloqueado pelo filtro de segurança: código de script não permitido no conteúdo.',
      signals,
      matchedDomains: [],
      matchedKeywords: [],
      externalLinkCount: 0,
    };
  }

  if (!policy.enabled && !input.forceCheck) {
    return {
      allowed: true,
      blocked: false,
      score: 0,
      threshold,
      code: 'OK',
      reason: 'Proteção anti-spam desativada pela configuração.',
      signals: [],
      matchedDomains: [],
      matchedKeywords: [],
      externalLinkCount: 0,
    };
  }

  // 1. Rate limiting & duplicate guard (skip for admins when exemptAdmins is active)
  if (tracker && input.actorKey && !isAdminActor) {
    const rateResult = tracker.evaluateRateAndDuplicates(
      input.actorKey,
      input.context,
      input.content || '',
      policy,
      input.nowMs
    );
    if (rateResult) {
      return rateResult;
    }
  }

  const normalizedLower = fullText.toLowerCase();
  const extractedDomains = extractExternalDomains(fullText);
  const nonAllowlistedDomains = extractedDomains.filter(
    d => !isAllowlistedDomain(d, policy.allowlistedDomains || DEFAULT_ALLOWLISTED_DOMAINS)
  );

  // 2. Blacklisted & custom blocked domains + URL shorteners
  const blockedDomainsPool = [
    ...BUILTIN_MALICIOUS_DOMAINS,
    ...(policy.customBlockedDomains || []).map(normalizeDomainToken).filter(Boolean),
  ];

  for (const dom of extractedDomains) {
    const isBlacklisted = blockedDomainsPool.some(
      bad => dom === bad || dom.endsWith(`.${bad}`) || normalizedLower.includes(bad)
    );
    if (isBlacklisted && !matchedDomains.includes(dom)) {
      matchedDomains.push(dom);
      signals.push({
        code: 'BLACKLISTED_DOMAIN',
        weight: 90,
        label: `Domínio na lista negra detectado (${dom})`,
        detail: dom,
      });
    } else if (
      policy.blockUrlShorteners &&
      BUILTIN_URL_SHORTENERS.some(shortener => dom === shortener || dom.endsWith(`.${shortener}`)) &&
      !matchedDomains.includes(dom)
    ) {
      matchedDomains.push(dom);
      signals.push({
        code: 'URL_SHORTENER',
        weight: 80,
        label: `Encurtador de URL não permitido (${dom})`,
        detail: dom,
      });
    }
  }

  // Check substring matches for malicious domain tokens without protocol
  for (const bad of blockedDomainsPool) {
    if (bad && normalizedLower.includes(bad) && !matchedDomains.includes(bad)) {
      matchedDomains.push(bad);
      signals.push({
        code: 'BLACKLISTED_DOMAIN',
        weight: 90,
        label: `Referência a domínio bloqueado (${bad})`,
        detail: bad,
      });
    }
  }

  // 3. Spam & scam keywords
  if (policy.blockSpamKeywords) {
    const keywordsPool = [
      ...BUILTIN_SPAM_KEYWORDS,
      ...(policy.customBlockedKeywords || []).map(k => k.trim().toLowerCase()).filter(Boolean),
    ];
    for (const kw of keywordsPool) {
      if (kw && normalizedLower.includes(kw) && !matchedKeywords.includes(kw)) {
        matchedKeywords.push(kw);
      }
    }
    if (matchedKeywords.length > 0) {
      const kwWeight = matchedKeywords.length >= 2 ? 85 : 60;
      signals.push({
        code: 'SPAM_KEYWORD',
        weight: kwWeight,
        label: `Termo típico de spam/golpe detectado (${matchedKeywords.slice(0, 3).join(', ')})`,
        detail: matchedKeywords.join(', '),
      });
    }
  }

  // 4. External link flood & density
  const isShortSurface =
    input.context === 'chat_message' ||
    input.context === 'talk_post' ||
    input.context === 'article_rating' ||
    input.context === 'unblock_appeal';

  const maxLinks = isShortSurface
    ? policy.maxExternalLinksChatOrTalk
    : policy.maxExternalLinksArticle;

  if (!isAdminActor && nonAllowlistedDomains.length > maxLinks) {
    signals.push({
      code: 'EXTERNAL_LINK_FLOOD',
      weight: 70,
      label: `Excesso de links externos (${nonAllowlistedDomains.length} links; limite ${maxLinks})`,
      detail: `${nonAllowlistedDomains.length}/${maxLinks}`,
    });
  } else if (!isAdminActor && !isShortSurface && nonAllowlistedDomains.length >= 3) {
    const textWithoutUrls = (input.content || '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\[\[.*?\]\]/g, '')
      .trim();
    if (textWithoutUrls.length < 90) {
      signals.push({
        code: 'HIGH_LINK_DENSITY',
        weight: 65,
        label: 'Proporção suspeita de links externos para pouco texto editorial',
        detail: `${nonAllowlistedDomains.length} links em ${textWithoutUrls.length} caracteres`,
      });
    }
  }

  // 5. Structural repetition & flood heuristics
  if (policy.blockRepetitiveFlood && !isAdminActor) {
    const trimmedContent = (input.content || '').trim();

    // 5a. Long repeated character sequences (e.g. aaaaaaaaaaaaaa, !!!!!!!!!!!!!!)
    if (/(.)\1{13,}/u.test(trimmedContent)) {
      signals.push({
        code: 'CHAR_REPETITION_FLOOD',
        weight: 60,
        label: 'Repetição excessiva de caracteres consecutivos (flood)',
      });
    }

    // 5b. Repeated word spam (same token repeated >= 8 times consecutively or dominating short text)
    const words = trimmedContent
      .toLowerCase()
      .split(/\s+/)
      .filter(w => w.length >= 3);

    if (words.length >= 8) {
      let maxConsecutive = 1;
      let currConsecutive = 1;
      const counts = new Map<string, number>();
      counts.set(words[0], 1);
      for (let i = 1; i < words.length; i += 1) {
        counts.set(words[i], (counts.get(words[i]) || 0) + 1);
        if (words[i] === words[i - 1]) {
          currConsecutive += 1;
          if (currConsecutive > maxConsecutive) maxConsecutive = currConsecutive;
        } else {
          currConsecutive = 1;
        }
      }
      const maxFreq = Math.max(...counts.values());
      if (maxConsecutive >= 7 || (words.length >= 12 && maxFreq / words.length >= 0.72)) {
        signals.push({
          code: 'WORD_REPETITION_FLOOD',
          weight: 65,
          label: 'Repetição abusiva de palavras idênticas (flood textual)',
        });
      }
    }

    // 5c. Identical line duplication flood
    const lines = trimmedContent
      .split(/\r?\n/)
      .map(l => l.trim().toLowerCase())
      .filter(l => l.length >= 10);
    if (lines.length >= 5) {
      const lineCounts = new Map<string, number>();
      for (const line of lines) {
        lineCounts.set(line, (lineCounts.get(line) || 0) + 1);
      }
      const maxLineRepeat = Math.max(...lineCounts.values());
      if (maxLineRepeat >= 5) {
        signals.push({
          code: 'LINE_DUPLICATION_FLOOD',
          weight: 65,
          label: `Mesma linha repetida ${maxLineRepeat} vezes no texto`,
        });
      }
    }

    // 5d. Excessive ALL-CAPS shouting in chat/talk/appeals
    if (isShortSurface && trimmedContent.length >= 25) {
      const letters = trimmedContent.match(/[a-zA-ZÀ-ÿ]/g) || [];
      const upperLetters = trimmedContent.match(/[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/g) || [];
      if (letters.length >= 25 && upperLetters.length / letters.length >= 0.9) {
        signals.push({
          code: 'EXCESSIVE_CAPS',
          weight: 35,
          label: 'Uso excessivo de letras maiúsculas',
        });
      }
    }

    // 5e. Symbol bursts (e.g. $$$!!!@@@###***)
    if (/[!@#$%^&*+=?~]{12,}/.test(trimmedContent)) {
      signals.push({
        code: 'SYMBOL_NOISE',
        weight: 40,
        label: 'Sequência excessiva de símbolos especiais',
      });
    }
  }

  // Sum unique signal weights (capped at 100+ for scoring, though weight sum indicates confidence)
  const rawScore = signals.reduce((sum, s) => sum + s.weight, 0);
  const score = isAdminActor ? 0 : rawScore;
  const blocked = !isAdminActor && score >= threshold;

  const primarySignal = signals.slice().sort((a, b) => b.weight - a.weight)[0];
  let code: SpamAnalysisResult['code'] = 'OK';
  let reason = 'Conteúdo aprovado pela proteção anti-spam.';

  if (blocked && primarySignal) {
    code = primarySignal.code;
    if (primarySignal.code === 'BLACKLISTED_DOMAIN' || primarySignal.code === 'URL_SHORTENER') {
      reason = `Bloqueado pelo Anti-Spam (SpamBlacklist): ${primarySignal.label}.`;
    } else if (primarySignal.code === 'EXTERNAL_LINK_FLOOD' || primarySignal.code === 'HIGH_LINK_DENSITY') {
      reason = `Bloqueado pelo Anti-Spam: ${primarySignal.label}. Remova links externos excessivos antes de enviar.`;
    } else if (primarySignal.code === 'SPAM_KEYWORD') {
      reason = `Bloqueado pelo Anti-Spam: ${primarySignal.label}.`;
    } else {
      reason = `Bloqueado pelo Anti-Spam: ${primarySignal.label}.`;
    }
  }

  return {
    allowed: !blocked,
    blocked,
    score,
    threshold,
    code,
    reason,
    signals,
    matchedDomains,
    matchedKeywords,
    externalLinkCount: nonAllowlistedDomains.length,
  };
}

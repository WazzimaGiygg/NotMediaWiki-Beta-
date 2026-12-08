import type {
  AccountLinkSignal,
  AccountLinkSignalCategory,
  AccountTelemetrySnapshot,
  AccountTimelineEntry,
  AccountTrustLevel,
  AccountVerificationRecord,
  AccountVerificationStatus,
  ArticleVote,
  CheckUserInvestigation,
  CheckUserRangeBlock,
  FalsePositiveRiskLevel,
  LinkedAccountCluster,
  LinkedAccountEvaluation,
  LinkedAccountPairStatus,
  PrecisionConfidenceLevel,
  Revision,
  TwoAccountComparisonResult,
  UserSession,
  VpnDetectionLog,
  WikiEvent,
} from '../types.js';

export interface AccountLinkEvaluationInput {
  users: UserSession[];
  telemetry?: AccountTelemetrySnapshot[];
  vpnDetections?: VpnDetectionLog[];
  events?: WikiEvent[];
  revisions?: Revision[];
  spamIncidents?: Array<{
    actorId: string;
    actorName: string;
    matchedDomains?: string[];
    matchedKeywords?: string[];
    code?: string;
    targetSlug?: string;
    createdAt?: string;
  }>;
  votes?: ArticleVote[];
  existingVerifications?: AccountVerificationRecord[];
  existingEvaluations?: LinkedAccountEvaluation[];
  config?: {
    minPairScore?: number;
    clusterThreshold?: number;
    temporalWindowMinutes?: number;
    includeDeclaredAlts?: boolean;
    enableIdfAttenuation?: boolean;
    enableExculpatorySignals?: boolean;
    nowIso?: string;
  };
}

export interface AccountLinkEvaluationReport {
  evaluatedAt: string;
  totalAccountsAnalyzed: number;
  pairs: LinkedAccountEvaluation[];
  clusters: LinkedAccountCluster[];
  verificationProposals: AccountVerificationRecord[];
  stats: {
    suspiciousPairsCount: number;
    criticalPairsCount: number;
    highPrecisionPairsCount: number;
    clustersCount: number;
    banEvasionAlertsCount: number;
    verifiedLegitCount: number;
    confirmedSockpuppetsCount: number;
  };
}

export interface TargetAccountQueryReport {
  targetQuery: string;
  matchedUser?: UserSession;
  telemetry?: AccountTelemetrySnapshot;
  verification?: AccountVerificationRecord;
  relatedAccounts: Array<{
    userId: string;
    username: string;
    role: string;
    isBanned: boolean;
    score: number;
    severity: 'critico' | 'alto' | 'medio' | 'baixo';
    precisionLevel?: PrecisionConfidenceLevel;
    falsePositiveRisk?: FalsePositiveRiskLevel;
    status: string;
    hasBanEvasion: boolean;
    signals: AccountLinkSignal[];
  }>;
  heuristicConfidence: number;
  summary: string;
  queriedAt: string;
}

/**
 * Deterministic 64-bit FNV-1a dual hash for synchronous non-PII telemetry comparison.
 */
export function hashTelemetryToken(raw: string): string {
  const input = String(raw || '').trim().toLowerCase();
  if (!input) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `t_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function extractSubnetPrefix(ip: string): string {
  const clean = String(ip || '').trim();
  if (!clean) return 'desconhecido';
  const ipv4 = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (ipv4) {
    return `${ipv4[1]}.${ipv4[2]}.${ipv4[3]}.0/24`;
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return 'subrede-mascarada';
}

export function extractUserAgentFamily(ua: string): string {
  const raw = String(ua || '').trim();
  if (!raw) return 'Desconhecido';
  let browser = 'Outro';
  if (/Edg\//i.test(raw)) browser = 'Edge';
  else if (/OPR\//i.test(raw) || /Opera/i.test(raw)) browser = 'Opera';
  else if (/Chrome\//i.test(raw)) browser = 'Chrome';
  else if (/Firefox\//i.test(raw)) browser = 'Firefox';
  else if (/Safari\//i.test(raw)) browser = 'Safari';

  let os = 'OS';
  if (/Windows NT/i.test(raw)) os = 'Windows';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(raw)) os = 'iOS';
  else if (/Mac OS X/i.test(raw)) os = 'macOS';
  else if (/Linux/i.test(raw)) os = 'Linux';

  return `${browser}/${os}`;
}

export function buildPairDocumentId(userIdA: string, userIdB: string): string {
  const sorted = [String(userIdA || '').trim(), String(userIdB || '').trim()].sort();
  const sanitize = (s: string) => s.replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 120);
  return `link_${sanitize(sorted[0])}__${sanitize(sorted[1])}`.slice(0, 270);
}

function normalizeTextToken(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function stripIdentitySuffixes(username: string): string {
  return normalizeTextToken(username)
    .replace(/#\d+$/, '')
    .replace(/[_\-.](alt|clone|bot|test|teste|fake|backup|sec|sock|br|sp|rj|2|3|99)$/i, '')
    .replace(/\d+$/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function levenshteinSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  if (Math.max(m, n) === 0) return 1;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  const dist = dp[n];
  return 1 - dist / Math.max(m, n);
}

function canonicalizeEmailLocalPart(email?: string): { localRaw: string; canonical: string; domain: string } | null {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0) return null;
  const localRaw = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (!domain) return null;
  // Strip +subaddressing and Gmail dots
  let base = localRaw.split('+')[0];
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    base = base.replace(/\./g, '');
  }
  const canonical = base.replace(/\d+$/, '');
  return { localRaw, canonical, domain };
}

interface UserBehaviorProfile {
  articleTimestamps: Map<string, number[]>;
  articleSlugs: Set<string>;
  normalizedComments: Set<string>;
  wordBigrams: Set<string>;
  actionTimeline: Array<{ ms: number; slug: string }>;
  hourBuckets: number[];
  spamSignatures: Set<string>;
  upvotedAuthors: Set<string>;
  downvotedTargets: Set<string>;
}

interface TelemetryPopulationStats {
  totalAccounts: number;
  ipHashCounts: Map<string, number>;
  subnetCounts: Map<string, number>;
  asnCounts: Map<string, number>;
  deviceCounts: Map<string, number>;
}

function createEmptyBehaviorProfile(): UserBehaviorProfile {
  return {
    articleTimestamps: new Map(),
    articleSlugs: new Set(),
    normalizedComments: new Set(),
    wordBigrams: new Set(),
    actionTimeline: [],
    hourBuckets: new Array(24).fill(0),
    spamSignatures: new Set(),
    upvotedAuthors: new Set(),
    downvotedTargets: new Set(),
  };
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function resolveSeverity(score: number): 'critico' | 'alto' | 'medio' | 'baixo' {
  if (score >= 80) return 'critico';
  if (score >= 60) return 'alto';
  if (score >= 35) return 'medio';
  return 'baixo';
}

function isUsableTelemetryValue(val?: string): boolean {
  const clean = String(val || '').trim().toLowerCase();
  if (!clean) return false;
  return ![
    'desconhecido',
    'unknown',
    'subrede-mascarada',
    'as-client-isp',
    'utc',
    '127.0.0.1',
  ].includes(clean);
}

function buildMergedTelemetryMap(
  users: UserSession[],
  telemetry: AccountTelemetrySnapshot[],
  vpnDetections: VpnDetectionLog[]
): Map<string, AccountTelemetrySnapshot> {
  const byUser = new Map<string, AccountTelemetrySnapshot>();

  for (const snap of telemetry) {
    if (!snap?.userId) continue;
    const prev = byUser.get(snap.userId);
    if (!prev || new Date(snap.lastSeenAt).getTime() >= new Date(prev.lastSeenAt).getTime()) {
      byUser.set(snap.userId, snap);
    }
  }

  // Merge VPN detections per userId or matched username if no fresher telemetry exists
  const usersByName = new Map<string, UserSession>();
  for (const u of users) {
    usersByName.set(normalizeTextToken(u.username), u);
  }

  for (const log of vpnDetections) {
    const matchedUid =
      log.userId ||
      (log.username ? usersByName.get(normalizeTextToken(log.username))?.id : undefined);
    if (!matchedUid) continue;
    const existing = byUser.get(matchedUid);
    const logTime = new Date(log.detectedAt || 0).getTime();
    const existingTime = existing ? new Date(existing.lastSeenAt || 0).getTime() : 0;

    const ipHash = log.ip && log.ip !== '127.0.0.1' ? hashTelemetryToken(`ip:${log.ip}`) : '';
    const subnetPrefix = log.ip && log.ip !== '127.0.0.1' ? extractSubnetPrefix(log.ip) : 'desconhecido';
    const webrtcHash = log.webrtcLeakIp ? hashTelemetryToken(`webrtc:${log.webrtcLeakIp}`) : undefined;

    if (!existing || logTime >= existingTime) {
      byUser.set(matchedUid, {
        id: matchedUid,
        userId: matchedUid,
        username: log.username || existing?.username || matchedUid,
        ipHash: ipHash || existing?.ipHash || '',
        subnetPrefix: subnetPrefix !== 'desconhecido' ? subnetPrefix : existing?.subnetPrefix || 'desconhecido',
        asn: log.asn || existing?.asn || 'AS-CLIENT-ISP',
        isp: log.isp || existing?.isp || '',
        city: log.city || existing?.city || '',
        countryCode: log.countryCode || existing?.countryCode || '',
        browserTimezone: log.browserTimezone || existing?.browserTimezone || '',
        userAgentFamily: existing?.userAgentFamily || 'Desconhecido',
        screenProfile: existing?.screenProfile || '',
        language: existing?.language || '',
        deviceSignatureHash: existing?.deviceSignatureHash || '',
        webrtcHash: webrtcHash || existing?.webrtcHash,
        timezoneMismatch: log.timezoneMismatch ?? existing?.timezoneMismatch,
        isVpn: log.isVpn ?? existing?.isVpn,
        lastSeenAt: log.detectedAt || existing?.lastSeenAt || new Date().toISOString(),
      });
    } else if (existing && !existing.ipHash && ipHash) {
      byUser.set(matchedUid, {
        ...existing,
        ipHash,
        subnetPrefix: subnetPrefix !== 'desconhecido' ? subnetPrefix : existing.subnetPrefix,
        asn: log.asn || existing.asn,
        webrtcHash: existing.webrtcHash || webrtcHash,
        isVpn: existing.isVpn ?? log.isVpn,
      });
    }
  }

  return byUser;
}

function buildBehaviorProfiles(
  users: UserSession[],
  events: WikiEvent[],
  revisions: Revision[],
  spamIncidents: NonNullable<AccountLinkEvaluationInput['spamIncidents']>,
  votes: ArticleVote[]
): Map<string, UserBehaviorProfile> {
  const profiles = new Map<string, UserBehaviorProfile>();
  const nameToId = new Map<string, string>();

  for (const u of users) {
    profiles.set(u.id, createEmptyBehaviorProfile());
    nameToId.set(normalizeTextToken(u.username), u.id);
    if (u.userTag) {
      nameToId.set(normalizeTextToken(`${u.username}${u.userTag}`), u.id);
    }
  }

  const resolveUid = (idCandidate?: string, nameCandidate?: string): string | undefined => {
    if (idCandidate && profiles.has(idCandidate)) return idCandidate;
    if (nameCandidate) {
      const clean = normalizeTextToken(nameCandidate);
      if (nameToId.has(clean)) return nameToId.get(clean);
      const withoutTag = clean.replace(/#\d+$/, '');
      if (nameToId.has(withoutTag)) return nameToId.get(withoutTag);
    }
    return undefined;
  };

  const addEditSignal = (uid: string, slug: string, tsIso: string, comment?: string) => {
    const prof = profiles.get(uid);
    if (!prof || !slug) return;
    const normSlug = slug.trim().toLowerCase();
    prof.articleSlugs.add(normSlug);
    const ms = new Date(tsIso).getTime();
    if (Number.isFinite(ms)) {
      const arr = prof.articleTimestamps.get(normSlug) || [];
      arr.push(ms);
      prof.articleTimestamps.set(normSlug, arr);
      prof.actionTimeline.push({ ms, slug: normSlug });
      const hour = new Date(ms).getUTCHours();
      if (hour >= 0 && hour < 24) prof.hourBuckets[hour] += 1;
    }
    const cleanComment = normalizeTextToken(comment || '');
    if (
      cleanComment.length >= 12 &&
      !['edicao via api gateway', 'edicao', 'atualizacao', 'criacao'].includes(cleanComment)
    ) {
      prof.normalizedComments.add(cleanComment.slice(0, 120));
      const tokens = cleanComment
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter(t => t.length >= 3);
      for (let idx = 0; idx < tokens.length - 1; idx++) {
        prof.wordBigrams.add(`${tokens[idx]}_${tokens[idx + 1]}`);
      }
    }
  };

  for (const rev of revisions) {
    const uid = resolveUid(rev.author?.id, rev.author?.name || rev.author?.username);
    if (uid) addEditSignal(uid, rev.articleSlug, rev.timestamp, rev.comment);
  }

  for (const evt of events) {
    const uid = resolveUid(undefined, evt.user_text);
    if (uid) addEditSignal(uid, evt.page_title, evt.rev_timestamp, evt.comment);
  }

  for (const inc of spamIncidents) {
    const uid = resolveUid(inc.actorId, inc.actorName);
    if (!uid) continue;
    const prof = profiles.get(uid);
    if (!prof) continue;
    for (const d of inc.matchedDomains || []) {
      prof.spamSignatures.add(`dom:${normalizeTextToken(d)}`);
    }
    for (const k of inc.matchedKeywords || []) {
      prof.spamSignatures.add(`kw:${normalizeTextToken(k)}`);
    }
    if (inc.targetSlug) {
      prof.spamSignatures.add(`slug:${normalizeTextToken(inc.targetSlug)}`);
    }
  }

  for (const v of votes) {
    const uid = resolveUid(v.userId, v.username);
    if (!uid) continue;
    const prof = profiles.get(uid);
    if (!prof) continue;
    if (v.vote === 'up' && v.authorUid && v.authorUid !== uid) {
      prof.upvotedAuthors.add(v.authorUid);
    } else if (v.vote === 'down' && v.articleSlug) {
      prof.downvotedTargets.add(normalizeTextToken(v.articleSlug));
    }
  }

  return profiles;
}

function buildTelemetryPopulationStats(
  telemetryMap: Map<string, AccountTelemetrySnapshot>
): TelemetryPopulationStats {
  const stats: TelemetryPopulationStats = {
    totalAccounts: telemetryMap.size,
    ipHashCounts: new Map(),
    subnetCounts: new Map(),
    asnCounts: new Map(),
    deviceCounts: new Map(),
  };

  for (const snap of telemetryMap.values()) {
    if (isUsableTelemetryValue(snap.ipHash)) {
      stats.ipHashCounts.set(snap.ipHash, (stats.ipHashCounts.get(snap.ipHash) || 0) + 1);
    }
    if (isUsableTelemetryValue(snap.subnetPrefix)) {
      stats.subnetCounts.set(snap.subnetPrefix, (stats.subnetCounts.get(snap.subnetPrefix) || 0) + 1);
    }
    if (isUsableTelemetryValue(snap.asn)) {
      stats.asnCounts.set(snap.asn, (stats.asnCounts.get(snap.asn) || 0) + 1);
    }
    if (isUsableTelemetryValue(snap.deviceSignatureHash)) {
      stats.deviceCounts.set(
        snap.deviceSignatureHash,
        (stats.deviceCounts.get(snap.deviceSignatureHash) || 0) + 1
      );
    }
  }
  return stats;
}

function countConcurrentDisjointEdits(
  behA: UserBehaviorProfile,
  behB: UserBehaviorProfile,
  concurrentWindowMs = 90_000
): number {
  if (behA.actionTimeline.length === 0 || behB.actionTimeline.length === 0) return 0;
  let hits = 0;
  const usedB = new Set<number>();
  for (const actA of behA.actionTimeline) {
    for (let j = 0; j < behB.actionTimeline.length; j++) {
      if (usedB.has(j)) continue;
      const actB = behB.actionTimeline[j];
      if (actA.slug !== actB.slug && Math.abs(actA.ms - actB.ms) <= concurrentWindowMs) {
        hits++;
        usedB.add(j);
        break;
      }
    }
  }
  return hits;
}

function computeStylometrySimilarity(behA: UserBehaviorProfile, behB: UserBehaviorProfile): number {
  if (behA.wordBigrams.size === 0 || behB.wordBigrams.size === 0) return 0;
  let shared = 0;
  for (const bg of behA.wordBigrams) {
    if (behB.wordBigrams.has(bg)) shared++;
  }
  if (shared < 2) return 0;
  const union = behA.wordBigrams.size + behB.wordBigrams.size - shared;
  return union > 0 ? Math.round((shared / union) * 100) : 0;
}

export interface PairEvaluationOptions {
  enableIdfAttenuation?: boolean;
  enableExculpatorySignals?: boolean;
  popStats?: TelemetryPopulationStats;
}

/**
 * Evaluates precision-weighted correlation signals between two specific wiki accounts.
 */
export function evaluateAccountPair(
  userA: UserSession,
  userB: UserSession,
  telemetryMap: Map<string, AccountTelemetrySnapshot>,
  behaviorMap: Map<string, UserBehaviorProfile>,
  temporalWindowMinutes: number,
  evaluatedAt: string,
  options?: PairEvaluationOptions
): LinkedAccountEvaluation | null {
  const [first, second] = userA.id <= userB.id ? [userA, userB] : [userB, userA];
  const telA = telemetryMap.get(first.id);
  const telB = telemetryMap.get(second.id);
  const behA = behaviorMap.get(first.id) || createEmptyBehaviorProfile();
  const behB = behaviorMap.get(second.id) || createEmptyBehaviorProfile();

  const useIdf = options?.enableIdfAttenuation !== false;
  const useExculpatory = options?.enableExculpatorySignals !== false;
  const pop = options?.popStats;

  const isCrowded = (count: number): boolean => {
    if (!useIdf || !pop || pop.totalAccounts < 6) return false;
    return count >= 5 || (count >= 4 && count / pop.totalAccounts >= 0.45);
  };

  const signals: AccountLinkSignal[] = [];
  const idfDilutedSignals: string[] = [];

  // 1. Network & Telemetry correlation
  let hasExactIpMatch = false;
  let hasSameHardwareOrDevice = false;
  let hasWeakNetworkOnlyMatch = false;

  if (telA && telB) {
    if (isUsableTelemetryValue(telA.ipHash) && telA.ipHash === telB.ipHash) {
      hasExactIpMatch = true;
      const ipFreq = pop?.ipHashCounts.get(telA.ipHash) || 0;
      const crowdedIp = isCrowded(ipFreq);
      const adjWeight = crowdedIp ? 24 : 42;
      if (crowdedIp) idfDilutedSignals.push(`IP compartilhado por ${ipFreq} contas`);
      signals.push({
        code: 'EXACT_IP_HASH',
        category: 'rede',
        label: 'Mesmo hash de IP público',
        weight: adjWeight,
        rawWeight: 42,
        polarity: crowdedIp ? 'atenuado' : 'corroborante',
        ...(crowdedIp ? { attenuationNote: `Atenuado por NAT coletivo (${ipFreq} contas)` } : {}),
        detail: `Ambas as sessões compartilharam o mesmo endereço IP mascarado (${telA.subnetPrefix}).`,
      });
    } else if (
      isUsableTelemetryValue(telA.subnetPrefix) &&
      telA.subnetPrefix === telB.subnetPrefix
    ) {
      hasWeakNetworkOnlyMatch = true;
      const subFreq = pop?.subnetCounts.get(telA.subnetPrefix) || 0;
      const crowdedSub = isCrowded(subFreq);
      const adjWeight = crowdedSub ? 11 : 24;
      if (crowdedSub) idfDilutedSignals.push(`Sub-rede ${telA.subnetPrefix} com ${subFreq} contas`);
      signals.push({
        code: 'SUBNET_24_MATCH',
        category: 'rede',
        label: 'Mesma sub-rede IP (/24)',
        weight: adjWeight,
        rawWeight: 24,
        polarity: crowdedSub ? 'atenuado' : 'corroborante',
        ...(crowdedSub ? { attenuationNote: `CG-NAT / Wi-Fi compartilhado (${subFreq} contas)` } : {}),
        detail: `Coincidência de bloco IP ${telA.subnetPrefix} (${telA.asn}).`,
      });
    } else if (telA.subnetHistory?.length && telB.subnetHistory?.length) {
      const sharedHistSubnet = telA.subnetHistory.find(
        s => isUsableTelemetryValue(s) && telB.subnetHistory!.includes(s)
      );
      if (sharedHistSubnet) {
        hasWeakNetworkOnlyMatch = true;
        signals.push({
          code: 'SUBNET_24_MATCH',
          category: 'rede',
          label: 'Sub-rede histórica coincidente (/24)',
          weight: 18,
          rawWeight: 18,
          polarity: 'corroborante',
          detail: `Sessões anteriores de ambas as contas passaram pelo bloco ${sharedHistSubnet}.`,
        });
      }
    }

    if (isUsableTelemetryValue(telA.webrtcHash) && telA.webrtcHash === telB.webrtcHash) {
      signals.push({
        code: 'WEBRTC_LEAK_MATCH',
        category: 'rede',
        label: 'Rota WebRTC idêntica',
        weight: 35,
        polarity: 'corroborante',
        detail: 'Candidatos ICE WebRTC produziram assinatura de rede coincidente.',
      });
    }

    if (
      isUsableTelemetryValue(telA.asn) &&
      telA.asn === telB.asn &&
      telA.browserTimezone &&
      telA.browserTimezone === telB.browserTimezone &&
      (!telA.city || !telB.city || normalizeTextToken(telA.city) === normalizeTextToken(telB.city))
    ) {
      hasWeakNetworkOnlyMatch = true;
      const asnFreq = pop?.asnCounts.get(telA.asn) || 0;
      const crowdedAsn = isCrowded(asnFreq);
      const adjWeight = crowdedAsn ? 7 : 15;
      if (crowdedAsn) idfDilutedSignals.push(`ASN ${telA.asn} comum (${asnFreq} contas)`);
      signals.push({
        code: 'ASN_GEO_TIMEZONE_MATCH',
        category: 'rede',
        label: 'Mesmo provedor (ASN), fuso e região',
        weight: adjWeight,
        rawWeight: 15,
        polarity: crowdedAsn ? 'atenuado' : 'corroborante',
        ...(crowdedAsn ? { attenuationNote: `Provedor massivo (${asnFreq} contas)` } : {}),
        detail: `${telA.asn}${telA.city ? ` • ${telA.city}` : ''} (${telA.browserTimezone}).`,
      });
    }

    if (
      telA.timezoneMismatch &&
      telB.timezoneMismatch &&
      telA.browserTimezone &&
      telA.browserTimezone === telB.browserTimezone
    ) {
      signals.push({
        code: 'TIMEZONE_LOCALE_MISMATCH',
        category: 'rede',
        label: 'Anomalia idêntica de fuso/localidade',
        weight: 12,
        polarity: 'corroborante',
        detail: `Ambas as contas apresentaram a mesma divergência de fuso (${telA.browserTimezone}).`,
      });
    }

    // 2. Device, Canvas, WebGL & Browser Hardware Vector correlation
    const canvasMatch = Boolean(
      isUsableTelemetryValue(telA.canvasSignatureHash) &&
        telA.canvasSignatureHash === telB.canvasSignatureHash
    );
    const webglMatch = Boolean(
      isUsableTelemetryValue(telA.webglSignatureHash) &&
        telA.webglSignatureHash === telB.webglSignatureHash
    );
    const hwProfileMatch = Boolean(
      isUsableTelemetryValue(telA.hardwareProfileHash) &&
        telA.hardwareProfileHash === telB.hardwareProfileHash
    );

    if (canvasMatch || webglMatch || hwProfileMatch) {
      hasSameHardwareOrDevice = true;
      const matchedVectors = [
        canvasMatch ? 'Canvas 2D' : null,
        webglMatch ? 'GPU/WebGL' : null,
        hwProfileMatch ? 'Hardware/CPU' : null,
      ].filter(Boolean);
      const hwWeight = matchedVectors.length >= 2 ? 36 : 26;
      signals.push({
        code: 'HARDWARE_RENDER_FINGERPRINT_MATCH',
        category: 'dispositivo',
        label: 'Vetor de renderização Canvas/WebGL idêntico',
        weight: hwWeight,
        polarity: 'corroborante',
        detail: `Coincidência de alta entropia em: ${matchedVectors.join(', ')}.`,
      });
    }

    if (
      isUsableTelemetryValue(telA.deviceSignatureHash) &&
      telA.deviceSignatureHash === telB.deviceSignatureHash
    ) {
      hasSameHardwareOrDevice = true;
      const devFreq = pop?.deviceCounts.get(telA.deviceSignatureHash) || 0;
      const crowdedDev = isCrowded(devFreq);
      const adjWeight = crowdedDev ? 18 : 32;
      if (crowdedDev) idfDilutedSignals.push(`Perfil de navegador padrão (${devFreq} contas)`);
      signals.push({
        code: 'DEVICE_SIGNATURE_MATCH',
        category: 'dispositivo',
        label: 'Assinatura de dispositivo coincidente',
        weight: adjWeight,
        rawWeight: 32,
        polarity: crowdedDev ? 'atenuado' : 'corroborante',
        ...(crowdedDev ? { attenuationNote: `Perfil comum no projeto (${devFreq} contas)` } : {}),
        detail: `Mesmo perfil técnico de navegador e tela (${telA.userAgentFamily} • ${telA.screenProfile || 'padrão'}).`,
      });
    } else if (telA.deviceHistory?.length && telB.deviceHistory?.length) {
      const sharedHistDev = telA.deviceHistory.find(
        d => isUsableTelemetryValue(d) && telB.deviceHistory!.includes(d)
      );
      if (sharedHistDev) {
        hasSameHardwareOrDevice = true;
        signals.push({
          code: 'DEVICE_SIGNATURE_MATCH',
          category: 'dispositivo',
          label: 'Dispositivo histórico compartilhado',
          weight: 24,
          polarity: 'corroborante',
          detail: 'Um dispositivo registrado em sessão anterior coincidiu entre ambas as contas.',
        });
      }
    } else if (
      isUsableTelemetryValue(telA.userAgentFamily) &&
      telA.userAgentFamily === telB.userAgentFamily &&
      telA.screenProfile &&
      telA.screenProfile === telB.screenProfile &&
      telA.language &&
      telA.language === telB.language
    ) {
      signals.push({
        code: 'BROWSER_PROFILE_MATCH',
        category: 'dispositivo',
        label: 'Ambiente e resolução idênticos',
        weight: 14,
        polarity: 'corroborante',
        detail: `${telA.userAgentFamily} • ${telA.screenProfile} (${telA.language}).`,
      });
    }
  }

  // 3. Editorial Behavior & Stylometry correlation
  const sharedSlugs: string[] = [];
  const burstSlugs: string[] = [];
  const windowMs = Math.max(5, temporalWindowMinutes) * 60_000;

  for (const slug of behA.articleSlugs) {
    if (!behB.articleSlugs.has(slug)) continue;
    sharedSlugs.push(slug);
    const timesA = behA.articleTimestamps.get(slug) || [];
    const timesB = behB.articleTimestamps.get(slug) || [];
    let hasCloseBurst = false;
    for (const ta of timesA) {
      for (const tb of timesB) {
        if (Math.abs(ta - tb) <= windowMs) {
          hasCloseBurst = true;
          break;
        }
      }
      if (hasCloseBurst) break;
    }
    if (hasCloseBurst) burstSlugs.push(slug);
  }

  if (burstSlugs.length > 0) {
    const burstWeight = burstSlugs.length >= 2 ? 32 : 22;
    signals.push({
      code: 'CO_EDIT_TEMPORAL_BURST',
      category: 'comportamento',
      label: `Edição coordenada em < ${temporalWindowMinutes} min`,
      weight: burstWeight,
      polarity: 'corroborante',
      detail: `Atuação próxima no(s) artigo(s): ${burstSlugs.slice(0, 3).join(', ')}.`,
    });
    if (burstSlugs.length >= 2) {
      signals.push({
        code: 'TAG_TEAM_REVERT_PATTERN',
        category: 'comportamento',
        label: 'Alternância coordenada multi-artigo (tag-team)',
        weight: 16,
        polarity: 'corroborante',
        detail: `Atuação em revezamento sincronizado em ${burstSlugs.length} páginas distintas.`,
      });
    }
  } else if (sharedSlugs.length >= 2) {
    signals.push({
      code: 'ARTICLE_OVERLAP',
      category: 'comportamento',
      label: 'Sobreposição de artigos editados',
      weight: 14,
      polarity: 'corroborante',
      detail: `${sharedSlugs.length} artigos editados em comum (${sharedSlugs.slice(0, 3).join(', ')}).`,
    });
  }

  const sharedComments: string[] = [];
  for (const c of behA.normalizedComments) {
    if (behB.normalizedComments.has(c)) sharedComments.push(c);
  }
  const stylometrySimilarity = computeStylometrySimilarity(behA, behB);

  if (sharedComments.length > 0) {
    signals.push({
      code: 'COMMENT_STYLE_MATCH',
      category: 'comportamento',
      label: 'Resumos de edição idênticos',
      weight: 12,
      polarity: 'corroborante',
      detail: `Sumário repetido: "${sharedComments[0].slice(0, 60)}".`,
    });
  } else if (stylometrySimilarity >= 50) {
    signals.push({
      code: 'STYLOMETRY_MATCH',
      category: 'comportamento',
      label: 'Estilometria lexical convergente',
      weight: 18,
      polarity: 'corroborante',
      detail: `Similaridade estilométrica de ${stylometrySimilarity}% nos padrões de escrita de sumários.`,
    });
  }

  const editsCountA = behA.hourBuckets.reduce((acc, v) => acc + v, 0);
  const editsCountB = behB.hourBuckets.reduce((acc, v) => acc + v, 0);
  if (editsCountA >= 3 && editsCountB >= 3) {
    const hrSim = cosineSimilarity(behA.hourBuckets, behB.hourBuckets);
    if (hrSim >= 0.85) {
      signals.push({
        code: 'ACTIVE_HOURS_SYNC',
        category: 'comportamento',
        label: 'Janela horária sincronizada',
        weight: 10,
        polarity: 'corroborante',
        detail: `Similaridade de ${Math.round(hrSim * 100)}% nos horários de atividade editorial.`,
      });
    }
  }

  // 4. Identity & Naming patterns
  const baseA = stripIdentitySuffixes(first.username);
  const baseB = stripIdentitySuffixes(second.username);
  if (baseA.length >= 4 && baseB.length >= 4) {
    const nameSim = levenshteinSimilarity(baseA, baseB);
    if (baseA === baseB || nameSim >= 0.78) {
      signals.push({
        code: 'USERNAME_SIMILARITY',
        category: 'identidade',
        label: 'Padrão lexical de nome semelhante',
        weight: baseA === baseB ? 24 : 18,
        polarity: 'corroborante',
        detail: `Radical de identificação próximo entre "${first.username}" e "${second.username}" (${Math.round(nameSim * 100)}%).`,
      });
    }
  }

  const emailA = canonicalizeEmailLocalPart(first.email);
  const emailB = canonicalizeEmailLocalPart(second.email);
  if (emailA && emailB) {
    const emailSim = levenshteinSimilarity(emailA.canonical, emailB.canonical);
    if (emailA.canonical && emailA.canonical === emailB.canonical) {
      signals.push({
        code: 'EMAIL_PATTERN_SIMILARITY',
        category: 'identidade',
        label: 'Radical de e-mail coincidente (alias/+tag)',
        weight: 36,
        polarity: 'corroborante',
        detail: `Mesmo identificador-base de e-mail detectado de forma anonimizada (${emailA.domain === emailB.domain ? emailA.domain : 'domínios distintos'}).`,
      });
    } else if (emailA.canonical.length >= 5 && emailB.canonical.length >= 5 && emailSim >= 0.8) {
      signals.push({
        code: 'EMAIL_PATTERN_SIMILARITY',
        category: 'identidade',
        label: 'Prefixo de e-mail muito próximo',
        weight: 22,
        polarity: 'corroborante',
        detail: `Similaridade estrutural de ${Math.round(emailSim * 100)}% no identificador de conta.`,
      });
    }
  }

  if (first.lastLoginAt && second.lastLoginAt) {
    const loginDiffMs = Math.abs(
      new Date(first.lastLoginAt).getTime() - new Date(second.lastLoginAt).getTime()
    );
    if (
      Number.isFinite(loginDiffMs) &&
      loginDiffMs <= 20 * 60_000 &&
      telA &&
      telB &&
      isUsableTelemetryValue(telA.asn) &&
      telA.asn === telB.asn
    ) {
      signals.push({
        code: 'RAPID_SIGNUP_PROXIMITY',
        category: 'identidade',
        label: 'Sessões sequenciais no mesmo provedor',
        weight: 12,
        polarity: 'corroborante',
        detail: `Autenticações com intervalo de ${Math.max(1, Math.round(loginDiffMs / 60_000))} min na rede ${telA.asn}.`,
      });
    }
  }

  // 5. Spam & Vote coordination
  const sharedSpamSigs: string[] = [];
  for (const sig of behA.spamSignatures) {
    if (behB.spamSignatures.has(sig)) sharedSpamSigs.push(sig);
  }
  if (sharedSpamSigs.length > 0) {
    signals.push({
      code: 'SPAM_INCIDENT_OVERLAP',
      category: 'sancoes',
      label: 'Assinatura de spam compartilhada',
      weight: 18,
      polarity: 'corroborante',
      detail: `Mesmo domínio/termo bloqueado pelo Anti-Spam (${sharedSpamSigs[0]}).`,
    });
  }

  const mutualUpvote =
    behA.upvotedAuthors.has(second.id) && behB.upvotedAuthors.has(first.id);
  let sharedDownvotes = 0;
  for (const t of behA.downvotedTargets) {
    if (behB.downvotedTargets.has(t)) sharedDownvotes++;
  }
  if (mutualUpvote || sharedDownvotes >= 2) {
    signals.push({
      code: 'VOTE_COORDINATION',
      category: 'sancoes',
      label: 'Coordenação de votos / karma',
      weight: 16,
      polarity: 'corroborante',
      detail: mutualUpvote
        ? 'Votação positiva mútua direta detectada entre as contas.'
        : `Votos negativos coordenados em ${sharedDownvotes} artigos.`,
    });
  }

  const positiveSignals = signals.filter(s => s.weight > 0);
  if (positiveSignals.length === 0) return null;

  // 6. Exculpatory (False-Positive Suppression) Signals
  const exculpatorySignals: AccountLinkSignal[] = [];
  const concurrentDisjointCount = countConcurrentDisjointEdits(behA, behB);

  if (useExculpatory) {
    // A. Hardware/OS divergence while sharing only subnet/ASN without exact IP hash match
    if (
      telA &&
      telB &&
      !hasExactIpMatch &&
      !hasSameHardwareOrDevice &&
      hasWeakNetworkOnlyMatch &&
      isUsableTelemetryValue(telA.userAgentFamily) &&
      isUsableTelemetryValue(telB.userAgentFamily) &&
      telA.userAgentFamily !== telB.userAgentFamily &&
      (!telA.canvasSignatureHash || !telB.canvasSignatureHash || telA.canvasSignatureHash !== telB.canvasSignatureHash)
    ) {
      exculpatorySignals.push({
        code: 'EXCULPATORY_HARDWARE_DIVERGENCE',
        category: 'dispositivo',
        label: 'Divergência de hardware e SO',
        weight: -12,
        polarity: 'exculpatorio',
        detail: `Sistemas distintos (${telA.userAgentFamily} vs ${telB.userAgentFamily}) apesar da mesma operadora/bloco.`,
      });
    }

    // B. Concurrent disjoint activity from different IPs & devices (2 simultaneous human operators)
    if (concurrentDisjointCount >= 2 && !hasExactIpMatch && !hasSameHardwareOrDevice) {
      exculpatorySignals.push({
        code: 'EXCULPATORY_CONCURRENT_OPERATORS',
        category: 'comportamento',
        label: 'Operadores simultâneos em páginas distintas',
        weight: -20,
        polarity: 'exculpatorio',
        detail: `${concurrentDisjointCount} edições simultâneas (<90s) em artigos diferentes a partir de dispositivos e IPs distintos.`,
      });
    }

    // C. Established high-tenure independent accounts with zero article/device overlap
    if (
      (first.editCount || 0) >= 80 &&
      (second.editCount || 0) >= 80 &&
      sharedSlugs.length === 0 &&
      !hasExactIpMatch &&
      !hasSameHardwareOrDevice
    ) {
      exculpatorySignals.push({
        code: 'EXCULPATORY_ESTABLISHED_TENURE',
        category: 'comportamento',
        label: 'Histórico consolidado independente',
        weight: -10,
        polarity: 'exculpatorio',
        detail: 'Ambas as contas possuem longo histórico editorial sem interseção temática ou de dispositivo.',
      });
    }
  }

  const positiveScore = positiveSignals.reduce((sum, s) => sum + s.weight, 0);
  const oneBannedOnly = Boolean(first.isBanned) !== Boolean(second.isBanned);
  let hasBanEvasion = false;
  if (oneBannedOnly && positiveScore >= 30 && exculpatorySignals.length === 0) {
    hasBanEvasion = true;
    const bannedName = first.isBanned ? first.username : second.username;
    signals.push({
      code: 'BAN_EVASION_LINK',
      category: 'sancoes',
      label: 'Suspeita de evasão de bloqueio',
      weight: 18,
      polarity: 'corroborante',
      detail: `Vínculo técnico/comportamental forte com a conta suspensa "${bannedName}".`,
    });
  }

  const allSignals = [...signals, ...exculpatorySignals];
  const rawNet = allSignals.reduce((sum, s) => sum + s.weight, 0);
  const finalScore = Math.max(0, Math.min(100, rawNet));

  const positiveCategories = Array.from(new Set(signals.map(s => s.category)));
  const distinctCategoriesCount = positiveCategories.length;
  const hasHighEntropyAnchor = signals.some(s =>
    [
      'EXACT_IP_HASH',
      'WEBRTC_LEAK_MATCH',
      'HARDWARE_RENDER_FINGERPRINT_MATCH',
      'EMAIL_PATTERN_SIMILARITY',
      'TAG_TEAM_REVERT_PATTERN',
    ].includes(s.code)
  );

  let precisionLevel: PrecisionConfidenceLevel = 'media';
  if (
    distinctCategoriesCount >= 3 &&
    hasHighEntropyAnchor &&
    exculpatorySignals.length === 0 &&
    finalScore >= 70
  ) {
    precisionLevel = 'muito_alta';
  } else if (
    distinctCategoriesCount >= 2 &&
    finalScore >= 55 &&
    exculpatorySignals.length === 0
  ) {
    precisionLevel = 'alta';
  } else if (
    distinctCategoriesCount <= 1 &&
    (exculpatorySignals.length > 0 || idfDilutedSignals.length > 0 || finalScore < 50)
  ) {
    precisionLevel = 'baixa';
  } else if (exculpatorySignals.length > 0) {
    precisionLevel = 'baixa';
  }

  let falsePositiveRisk: FalsePositiveRiskLevel = 'moderado';
  if (
    exculpatorySignals.length > 0 ||
    (distinctCategoriesCount === 1 && idfDilutedSignals.length > 0) ||
    (distinctCategoriesCount === 1 && finalScore < 55)
  ) {
    falsePositiveRisk = 'elevado';
  } else if (
    distinctCategoriesCount >= 2 &&
    exculpatorySignals.length === 0 &&
    idfDilutedSignals.length === 0
  ) {
    falsePositiveRisk = 'baixo';
  }

  const precisionSummary =
    precisionLevel === 'muito_alta'
      ? `Convergência forte em ${distinctCategoriesCount} vetores independentes com âncora de alta entropia.`
      : precisionLevel === 'alta'
      ? `Convergência multi-vetor (${distinctCategoriesCount} categorias) sem evidências contraditórias.`
      : exculpatorySignals.length > 0
      ? `Sinais contraditórios detectados (${exculpatorySignals.map(e => e.label).join('; ')}). Revisar manualmente.`
      : idfDilutedSignals.length > 0
      ? `Sub-rede/perfil frequente atenuado por CG-NAT; recomenda-se cruzamento comportamental antes de sancionar.`
      : `Evidência concentrada em ${distinctCategoriesCount} categoria(s); validar linha do tempo 2x.`;

  const summaries = signals
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 20)
    .map(s => `${s.label} (+${s.weight}${s.polarity === 'atenuado' ? ' CG-NAT' : ''})`);

  const exculpatorySummaries = exculpatorySignals.map(s => `${s.label} (${s.weight})`);

  const topReason = signals
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2)
    .map(s => s.label.toLowerCase())
    .join(' e ');

  return {
    id: buildPairDocumentId(first.id, second.id),
    accountAId: first.id,
    accountAName: first.username,
    accountBId: second.id,
    accountBName: second.username,
    score: finalScore,
    severity: resolveSeverity(finalScore),
    status: 'pendente',
    signalSummaries: summaries,
    signalCategories: positiveCategories,
    signals: allSignals,
    hasBanEvasion,
    precisionLevel,
    falsePositiveRisk,
    distinctCategoriesCount,
    ...(exculpatorySummaries.length > 0 ? { exculpatorySummaries } : {}),
    ...(idfDilutedSignals.length > 0 ? { idfDilutedSignals } : {}),
    precisionSummary,
    ...(stylometrySimilarity > 0 ? { stylometrySimilarity } : {}),
    summary: hasBanEvasion
      ? `Alerta crítico de evasão de bloqueio (${finalScore}%): ${topReason}.`
      : `Correlação automática de ${finalScore}% baseada em ${topReason}.`,
    evaluatedAt,
  };
}

/**
 * Discovers interconnected sockpuppet / linked-account clusters using BFS connected components.
 */
export function buildLinkedAccountClusters(
  pairs: LinkedAccountEvaluation[],
  usersById: Map<string, UserSession>,
  clusterThreshold = 40
): LinkedAccountCluster[] {
  const qualifying = pairs.filter(
    p => p.score >= clusterThreshold && p.status !== 'descartado_falso_positivo'
  );
  if (qualifying.length === 0) return [];

  const adj = new Map<string, LinkedAccountEvaluation[]>();
  for (const p of qualifying) {
    const listA = adj.get(p.accountAId) || [];
    listA.push(p);
    adj.set(p.accountAId, listA);

    const listB = adj.get(p.accountBId) || [];
    listB.push(p);
    adj.set(p.accountBId, listB);
  }

  const visited = new Set<string>();
  const clusters: LinkedAccountCluster[] = [];

  for (const startId of adj.keys()) {
    if (visited.has(startId)) continue;
    const queue = [startId];
    visited.add(startId);
    const memberIds: string[] = [];
    const clusterPairs = new Map<string, LinkedAccountEvaluation>();

    while (queue.length > 0) {
      const curr = queue.shift()!;
      memberIds.push(curr);
      const edges = adj.get(curr) || [];
      for (const edge of edges) {
        clusterPairs.set(edge.id, edge);
        const neighbor = edge.accountAId === curr ? edge.accountBId : edge.accountAId;
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    if (memberIds.length < 2) continue;

    const edgeList = Array.from(clusterPairs.values());
    const maxScore = Math.max(...edgeList.map(p => p.score));
    const avgScore = Math.round(edgeList.reduce((acc, p) => acc + p.score, 0) / edgeList.length);
    const hasBannedMember = memberIds.some(uid => Boolean(usersById.get(uid)?.isBanned));

    // Hub account = highest sum of incident edge weights (ties broken by editCount)
    let hubAccountId = memberIds[0];
    let bestHubRank = -1;
    for (const uid of memberIds) {
      const degreeWeight = (adj.get(uid) || []).reduce((acc, e) => acc + e.score, 0);
      const editBonus = Math.min(20, usersById.get(uid)?.editCount || 0);
      const rank = degreeWeight + editBonus;
      if (rank > bestHubRank) {
        bestHubRank = rank;
        hubAccountId = uid;
      }
    }

    const categories = Array.from(
      new Set(edgeList.flatMap(p => p.signalCategories))
    );

    const memberUsernames = memberIds.map(
      uid => usersById.get(uid)?.username || uid
    );
    const hubUsername = usersById.get(hubAccountId)?.username || hubAccountId;
    const sortedIds = [...memberIds].sort();

    clusters.push({
      clusterId: `cluster_${hashTelemetryToken(sortedIds.join('|')).slice(2, 12)}`,
      hubAccountId,
      hubUsername,
      memberIds: sortedIds,
      memberUsernames,
      maxScore,
      avgScore,
      severity: resolveSeverity(maxScore),
      hasBannedMember,
      signalCategories: categories,
      pairCount: edgeList.length,
      summary: hasBannedMember
        ? `Grupo de ${memberIds.length} contas ligadas (inclui conta banida) com força máxima de ${maxScore}%.`
        : `Grupo de ${memberIds.length} contas interconectadas por ${categories.join(', ')} (máx. ${maxScore}%).`,
    });
  }

  return clusters.sort((a, b) => {
    if (a.hasBannedMember !== b.hasBannedMember) return a.hasBannedMember ? -1 : 1;
    return b.maxScore - a.maxScore;
  });
}

/**
 * Derives per-user AccountVerificationRecord proposals combining manual dispositions and automatic risk scoring.
 */
export function deriveAccountVerificationProposals(
  users: UserSession[],
  pairs: LinkedAccountEvaluation[],
  existingVerifications: AccountVerificationRecord[],
  evaluatedAt: string
): AccountVerificationRecord[] {
  const existingMap = new Map<string, AccountVerificationRecord>();
  for (const v of existingVerifications) {
    existingMap.set(v.userId, v);
  }

  return users.map(user => {
    const prev = existingMap.get(user.id);
    const userPairs = pairs.filter(
      p =>
        (p.accountAId === user.id || p.accountBId === user.id) &&
        p.status !== 'descartado_falso_positivo'
    );

    const activeRiskPairs = userPairs.filter(p => p.status !== 'conta_alternativa_legitima');
    const maxScore = activeRiskPairs.length > 0 ? Math.max(...activeRiskPairs.map(p => p.score)) : 0;
    const hasBanEvasion = activeRiskPairs.some(p => p.hasBanEvasion);

    const linkedIds = Array.from(
      new Set(
        userPairs.map(p => (p.accountAId === user.id ? p.accountBId : p.accountAId))
      )
    ).slice(0, 25);

    const linkedNames = Array.from(
      new Set(
        userPairs.map(p => (p.accountAId === user.id ? p.accountBName : p.accountAName))
      )
    ).slice(0, 25);

    // Preserve explicit manual disposition unless upgraded by ban evasion
    let verificationStatus: AccountVerificationStatus = prev?.verificationStatus || 'nao_verificada';
    if (!prev?.reviewedBy || verificationStatus === 'nao_verificada' || verificationStatus === 'em_analise') {
      if (hasBanEvasion && !user.isBanned) {
        verificationStatus = 'bloqueada_evasao';
      } else if (maxScore >= 75) {
        verificationStatus = 'suspeita_vinculo';
      } else if (maxScore >= 40) {
        verificationStatus = 'em_analise';
      } else if (user.role === 'bureaucrat' || user.role === 'sysop') {
        verificationStatus = 'verificada_legitima';
      } else {
        verificationStatus = prev?.verificationStatus || 'nao_verificada';
      }
    }

    let trustLevel: AccountTrustLevel = 'medio';
    if (
      user.isBanned ||
      verificationStatus === 'fantoche_confirmado' ||
      verificationStatus === 'bloqueada_evasao'
    ) {
      trustLevel = 'restrito';
    } else if (verificationStatus === 'suspeita_vinculo' || maxScore >= 60) {
      trustLevel = 'baixo';
    } else if (
      verificationStatus === 'verificada_legitima' ||
      verificationStatus === 'conta_alternativa_declarada'
    ) {
      trustLevel = 'alto';
    }

    const evidenceSummary =
      activeRiskPairs.length > 0
        ? `${activeRiskPairs.length} vínculo(s) detectado(s) (máx. ${maxScore}%): ${activeRiskPairs[0].summary}`
        : userPairs.length > 0
        ? `Conta vinculada apenas a alternativa(s) declarada(s) (${linkedNames.join(', ')}).`
        : 'Nenhuma ligação suspeita detectada na última varredura automática.';

    const precisionRank: Record<PrecisionConfidenceLevel, number> = {
      muito_alta: 4,
      alta: 3,
      media: 2,
      baixa: 1,
    };
    let bestPrecision: PrecisionConfidenceLevel | undefined;
    for (const p of activeRiskPairs) {
      if (!p.precisionLevel) continue;
      if (!bestPrecision || precisionRank[p.precisionLevel] > precisionRank[bestPrecision]) {
        bestPrecision = p.precisionLevel;
      }
    }

    const record: AccountVerificationRecord = {
      id: user.id,
      userId: user.id,
      username: user.username,
      verificationStatus,
      trustLevel,
      autoRiskScore: maxScore,
      ...(bestPrecision ? { precisionConfidence: bestPrecision } : {}),
      linkedAccountIds: linkedIds,
      linkedUsernames: linkedNames,
      evidenceSummary: evidenceSummary.slice(0, 990),
      autoEvaluatedAt: evaluatedAt,
      updatedAt: evaluatedAt,
    };

    if (prev?.declaredPrimaryAccount) record.declaredPrimaryAccount = prev.declaredPrimaryAccount;
    if (prev?.reviewedBy) record.reviewedBy = prev.reviewedBy;
    if (prev?.reviewedByUid) record.reviewedByUid = prev.reviewedByUid;
    if (prev?.reviewedAt) record.reviewedAt = prev.reviewedAt;
    if (prev?.notes) record.notes = prev.notes;

    return record;
  });
}

/**
 * Runs a complete automatic multi-account link evaluation pass across all provided accounts.
 */
export function evaluateAllAccountLinks(
  input: AccountLinkEvaluationInput
): AccountLinkEvaluationReport {
  const nowIso = input.config?.nowIso || new Date().toISOString();
  const minPairScore = Math.max(15, Math.min(95, input.config?.minPairScore ?? 25));
  const clusterThreshold = Math.max(25, Math.min(95, input.config?.clusterThreshold ?? 40));
  const temporalWindowMinutes = Math.max(5, Math.min(720, input.config?.temporalWindowMinutes ?? 45));
  const includeDeclaredAlts = input.config?.includeDeclaredAlts ?? true;

  const users = (input.users || []).filter(u => u && u.id && u.username);
  const usersById = new Map<string, UserSession>(users.map(u => [u.id, u]));

  const telemetryMap = buildMergedTelemetryMap(
    users,
    input.telemetry || [],
    input.vpnDetections || []
  );

  const behaviorMap = buildBehaviorProfiles(
    users,
    input.events || [],
    input.revisions || [],
    input.spamIncidents || [],
    input.votes || []
  );

  const existingEvalMap = new Map<string, LinkedAccountEvaluation>();
  for (const ev of input.existingEvaluations || []) {
    existingEvalMap.set(ev.id, ev);
  }

  const verificationMap = new Map<string, AccountVerificationRecord>();
  for (const ver of input.existingVerifications || []) {
    verificationMap.set(ver.userId, ver);
  }

  const enableIdfAttenuation = input.config?.enableIdfAttenuation ?? true;
  const enableExculpatorySignals = input.config?.enableExculpatorySignals ?? true;
  const popStats = buildTelemetryPopulationStats(telemetryMap);

  const pairs: LinkedAccountEvaluation[] = [];

  for (let i = 0; i < users.length; i++) {
    for (let j = i + 1; j < users.length; j++) {
      const a = users[i];
      const b = users[j];
      const evaluated = evaluateAccountPair(
        a,
        b,
        telemetryMap,
        behaviorMap,
        temporalWindowMinutes,
        nowIso,
        { enableIdfAttenuation, enableExculpatorySignals, popStats }
      );
      if (!evaluated || evaluated.score < minPairScore) continue;

      const existing = existingEvalMap.get(evaluated.id);
      let status: LinkedAccountPairStatus = evaluated.status;

      // Preserve prior manual decision unless ban evasion newly occurred on a previously dismissed pair
      if (existing) {
        status =
          existing.status === 'descartado_falso_positivo' && evaluated.hasBanEvasion
            ? 'pendente'
            : existing.status;
      } else {
        const verA = verificationMap.get(a.id);
        const verB = verificationMap.get(b.id);
        const aDeclaresB =
          verA?.verificationStatus === 'conta_alternativa_declarada' &&
          normalizeTextToken(verA.declaredPrimaryAccount || '') === normalizeTextToken(b.username);
        const bDeclaresA =
          verB?.verificationStatus === 'conta_alternativa_declarada' &&
          normalizeTextToken(verB.declaredPrimaryAccount || '') === normalizeTextToken(a.username);
        if (aDeclaresB || bDeclaresA) {
          status = 'conta_alternativa_legitima';
        }
      }

      if (!includeDeclaredAlts && status === 'conta_alternativa_legitima') {
        continue;
      }

      const mergedPair: LinkedAccountEvaluation = {
        ...evaluated,
        status,
        ...(existing?.investigationId ? { investigationId: existing.investigationId } : {}),
        ...(existing?.reviewedBy ? { reviewedBy: existing.reviewedBy } : {}),
        ...(existing?.reviewedByUid ? { reviewedByUid: existing.reviewedByUid } : {}),
        ...(existing?.reviewedAt ? { reviewedAt: existing.reviewedAt } : {}),
        ...(existing?.notes ? { notes: existing.notes } : {}),
      };

      pairs.push(mergedPair);
    }
  }

  pairs.sort((a, b) => {
    if (a.hasBanEvasion !== b.hasBanEvasion) return a.hasBanEvasion ? -1 : 1;
    return b.score - a.score;
  });

  const clusters = buildLinkedAccountClusters(pairs, usersById, clusterThreshold);
  const verificationProposals = deriveAccountVerificationProposals(
    users,
    pairs,
    input.existingVerifications || [],
    nowIso
  );

  return {
    evaluatedAt: nowIso,
    totalAccountsAnalyzed: users.length,
    pairs,
    clusters,
    verificationProposals,
    stats: {
      suspiciousPairsCount: pairs.filter(
        p => p.status !== 'descartado_falso_positivo' && p.status !== 'conta_alternativa_legitima'
      ).length,
      criticalPairsCount: pairs.filter(
        p => p.score >= 80 && p.status !== 'descartado_falso_positivo'
      ).length,
      highPrecisionPairsCount: pairs.filter(
        p =>
          (p.precisionLevel === 'muito_alta' || p.precisionLevel === 'alta') &&
          p.status !== 'descartado_falso_positivo'
      ).length,
      clustersCount: clusters.length,
      banEvasionAlertsCount: pairs.filter(
        p => p.hasBanEvasion && p.status !== 'descartado_falso_positivo'
      ).length,
      verifiedLegitCount: verificationProposals.filter(
        v => v.verificationStatus === 'verificada_legitima'
      ).length,
      confirmedSockpuppetsCount: verificationProposals.filter(
        v =>
          v.verificationStatus === 'fantoche_confirmado' ||
          v.verificationStatus === 'bloqueada_evasao'
      ).length,
    },
  };
}

/**
 * Evaluates a single queried user or subnet against all registered accounts for the CheckUser Query Tool.
 */
export function evaluateAccountLinksForTarget(
  targetQuery: string,
  input: AccountLinkEvaluationInput
): TargetAccountQueryReport {
  const queriedAt = input.config?.nowIso || new Date().toISOString();
  const cleanQuery = String(targetQuery || '').trim();
  const normQuery = normalizeTextToken(cleanQuery);

  const users = (input.users || []).filter(u => u && u.id && u.username);
  const telemetryMap = buildMergedTelemetryMap(
    users,
    input.telemetry || [],
    input.vpnDetections || []
  );
  const behaviorMap = buildBehaviorProfiles(
    users,
    input.events || [],
    input.revisions || [],
    input.spamIncidents || [],
    input.votes || []
  );

  // Match target user by username, id, or subnet prefix
  let matchedUser = users.find(
    u =>
      normalizeTextToken(u.username) === normQuery ||
      u.id.toLowerCase() === cleanQuery.toLowerCase() ||
      normalizeTextToken(`${u.username}${u.userTag || ''}`) === normQuery
  );

  if (!matchedUser) {
    // Try partial username or subnet match
    matchedUser = users.find(u => {
      if (normalizeTextToken(u.username).includes(normQuery)) return true;
      const tel = telemetryMap.get(u.id);
      if (tel && (tel.subnetPrefix.toLowerCase().includes(normQuery) || tel.ipHash.toLowerCase() === normQuery)) {
        return true;
      }
      return false;
    });
  }

  if (!matchedUser) {
    // Check if query looks like an IP/subnet present in telemetry or VPN logs
    const subnetMatches = Array.from(telemetryMap.values()).filter(
      t =>
        t.subnetPrefix.toLowerCase().includes(normQuery) ||
        t.asn.toLowerCase().includes(normQuery)
    );
    return {
      targetQuery: cleanQuery,
      relatedAccounts: subnetMatches.map(t => {
        const u = users.find(item => item.id === t.userId);
        return {
          userId: t.userId,
          username: u?.username || t.username,
          role: u?.role || 'editor',
          isBanned: Boolean(u?.isBanned),
          score: 65,
          severity: 'alto',
          precisionLevel: 'media',
          falsePositiveRisk: 'moderado',
          status: `Correspondência direta na sub-rede/ASN (${t.subnetPrefix} • ${t.asn})`,
          hasBanEvasion: Boolean(u?.isBanned),
          signals: [
            {
              code: 'SUBNET_24_MATCH',
              category: 'rede',
              label: 'Correspondência de rede/ASN',
              weight: 65,
              detail: `${t.subnetPrefix} • ${t.asn}`,
            },
          ],
        };
      }),
      heuristicConfidence: subnetMatches.length > 0 ? 75 : 0,
      summary:
        subnetMatches.length > 0
          ? `${subnetMatches.length} conta(s) encontrada(s) operando na faixa ou ASN consultado.`
          : `Nenhuma conta registrada ou sessão compatível encontrada para "${cleanQuery}".`,
      queriedAt,
    };
  }

  const telemetry = telemetryMap.get(matchedUser.id);
  const verification = (input.existingVerifications || []).find(
    v => v.userId === matchedUser!.id
  );
  const temporalWindow = input.config?.temporalWindowMinutes ?? 45;
  const enableIdfAttenuation = input.config?.enableIdfAttenuation ?? true;
  const enableExculpatorySignals = input.config?.enableExculpatorySignals ?? true;
  const popStats = buildTelemetryPopulationStats(telemetryMap);

  const relatedAccounts: TargetAccountQueryReport['relatedAccounts'] = [];
  for (const other of users) {
    if (other.id === matchedUser.id) continue;
    const pair = evaluateAccountPair(
      matchedUser,
      other,
      telemetryMap,
      behaviorMap,
      temporalWindow,
      queriedAt,
      { enableIdfAttenuation, enableExculpatorySignals, popStats }
    );
    if (!pair || pair.score < 15) continue;

    relatedAccounts.push({
      userId: other.id,
      username: other.username,
      role: other.role,
      isBanned: Boolean(other.isBanned),
      score: pair.score,
      severity: pair.severity,
      precisionLevel: pair.precisionLevel,
      falsePositiveRisk: pair.falsePositiveRisk,
      status: pair.hasBanEvasion
        ? 'Possível evasão de bloqueio'
        : pair.signalSummaries[0] || 'Correlação detectada',
      hasBanEvasion: pair.hasBanEvasion,
      signals: pair.signals || [],
    });
  }

  relatedAccounts.sort((a, b) => b.score - a.score);
  const topScore = relatedAccounts.length > 0 ? relatedAccounts[0].score : 0;

  return {
    targetQuery: cleanQuery,
    matchedUser,
    telemetry,
    verification,
    relatedAccounts: relatedAccounts.slice(0, 10),
    heuristicConfidence: topScore,
    summary:
      relatedAccounts.length > 0
        ? `Foram encontradas ${relatedAccounts.length} conta(s) com indícios de ligação (maior índice: ${topScore}%).`
        : 'Nenhum indício técnico ou comportamental de ligação com outras contas foi detectado.',
    queriedAt,
  };
}

// =============================================================================
// CIDR / ASN RANGE BLOCK MATCHING
// =============================================================================

function parseIpv4Int(ip: string): number | null {
  const parts = String(ip || '').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!parts) return null;
  const nums = [Number(parts[1]), Number(parts[2]), Number(parts[3]), Number(parts[4])];
  if (nums.some(n => Number.isNaN(n) || n < 0 || n > 255)) return null;
  return (((nums[0] << 24) >>> 0) + ((nums[1] << 16) >>> 0) + ((nums[2] << 8) >>> 0) + (nums[3] >>> 0)) >>> 0;
}

function parseCidrV4(cidr: string): { network: number; mask: number; prefixLen: number } | null {
  const clean = String(cidr || '').trim();
  const slashIdx = clean.indexOf('/');
  const ipPart = slashIdx >= 0 ? clean.slice(0, slashIdx) : clean;
  const prefixLen = slashIdx >= 0 ? Number(clean.slice(slashIdx + 1)) : 32;
  if (!Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > 32) return null;
  const ipInt = parseIpv4Int(ipPart);
  if (ipInt === null) return null;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return { network: (ipInt & mask) >>> 0, mask, prefixLen };
}

export function isRangeBlockActive(block: CheckUserRangeBlock, nowMs = Date.now()): boolean {
  if (!block || !block.active) return false;
  if (block.expiresAt) {
    const exp = new Date(block.expiresAt).getTime();
    if (Number.isFinite(exp) && exp <= nowMs) return false;
  }
  return true;
}

export function matchesRangeBlock(
  candidate: { ipOrSubnet?: string; asn?: string },
  block: CheckUserRangeBlock,
  nowMs = Date.now()
): boolean {
  if (!isRangeBlockActive(block, nowMs)) return false;

  const patternClean = String(block.pattern || '').trim();
  if (!patternClean) return false;

  if (block.blockType === 'asn') {
    const normAsnCandidate = String(candidate.asn || '').trim().toUpperCase().replace(/^AS/, '');
    const normAsnBlock = patternClean.toUpperCase().replace(/^AS/, '');
    return Boolean(normAsnCandidate && normAsnBlock && normAsnCandidate === normAsnBlock);
  }

  // CIDR match
  const rawInput = String(candidate.ipOrSubnet || '').trim();
  if (!rawInput) return false;

  const blockParsed = parseCidrV4(patternClean);
  const candidateParsed = parseCidrV4(rawInput);

  if (blockParsed && candidateParsed) {
    if (candidateParsed.prefixLen < blockParsed.prefixLen) return false;
    return ((candidateParsed.network & blockParsed.mask) >>> 0) === blockParsed.network;
  }

  // IPv6 or masked prefix fallback comparison
  const normBlock = patternClean.toLowerCase().replace(/::\/\d+$/, '');
  const normCand = rawInput.toLowerCase();
  return normCand === patternClean.toLowerCase() || (normBlock.length >= 4 && normCand.startsWith(normBlock));
}

export function findMatchingRangeBlocks(
  candidate: { ipOrSubnet?: string; asn?: string },
  blocks: CheckUserRangeBlock[],
  nowMs = Date.now()
): CheckUserRangeBlock[] {
  return (blocks || []).filter(b => matchesRangeBlock(candidate, b, nowMs));
}

// =============================================================================
// SIDE-BY-SIDE TWO-ACCOUNT COMPARISON & INTERLEAVED TIMELINE
// =============================================================================

export function compareTwoAccountsDetailed(
  accountAId: string,
  accountBId: string,
  input: AccountLinkEvaluationInput
): TwoAccountComparisonResult | null {
  const users = (input.users || []).filter(u => u && u.id && u.username);
  const accountA = users.find(u => u.id === accountAId || normalizeTextToken(u.username) === normalizeTextToken(accountAId));
  const accountB = users.find(u => u.id === accountBId || normalizeTextToken(u.username) === normalizeTextToken(accountBId));
  if (!accountA || !accountB || accountA.id === accountB.id) return null;

  const nowIso = input.config?.nowIso || new Date().toISOString();
  const temporalWindowMinutes = Math.max(5, Math.min(720, input.config?.temporalWindowMinutes ?? 45));

  const telemetryMap = buildMergedTelemetryMap(
    users,
    input.telemetry || [],
    input.vpnDetections || []
  );
  const behaviorMap = buildBehaviorProfiles(
    users,
    input.events || [],
    input.revisions || [],
    input.spamIncidents || [],
    input.votes || []
  );

  const enableIdfAttenuation = input.config?.enableIdfAttenuation ?? true;
  const enableExculpatorySignals = input.config?.enableExculpatorySignals ?? true;
  const popStats = buildTelemetryPopulationStats(telemetryMap);

  const pairEvaluation = evaluateAccountPair(
    accountA,
    accountB,
    telemetryMap,
    behaviorMap,
    temporalWindowMinutes,
    nowIso,
    { enableIdfAttenuation, enableExculpatorySignals, popStats }
  );

  const behA = behaviorMap.get(accountA.id) || createEmptyBehaviorProfile();
  const behB = behaviorMap.get(accountB.id) || createEmptyBehaviorProfile();

  const sharedArticles = Array.from(behA.articleSlugs).filter(s => behB.articleSlugs.has(s));

  const matchesUser = (
    target: UserSession,
    candidateUid?: string,
    candidateName?: string
  ): boolean => {
    if (candidateUid && candidateUid === target.id) return true;
    if (candidateName) {
      const norm = normalizeTextToken(candidateName).replace(/#\d+$/, '');
      if (norm === normalizeTextToken(target.username)) return true;
    }
    return false;
  };

  const timeline: AccountTimelineEntry[] = [];
  const seenKeys = new Set<string>();

  for (const evt of input.events || []) {
    const isA = matchesUser(accountA, undefined, evt.user_text);
    const isB = matchesUser(accountB, undefined, evt.user_text);
    if (!isA && !isB) continue;
    const side: 'A' | 'B' = isA ? 'A' : 'B';
    const target = side === 'A' ? accountA : accountB;
    const dedup = `evt:${target.id}:${evt.rev_id || evt.id}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);
    timeline.push({
      id: dedup,
      timestamp: evt.rev_timestamp || evt.meta?.dt || nowIso,
      accountId: target.id,
      accountName: target.username,
      side,
      kind: evt.type === 'new' ? 'new_page' : 'edit',
      title: `${evt.type === 'new' ? 'Criou' : 'Editou'} ${evt.page_title}`,
      detail: evt.comment || 'Edição sem resumo',
      articleSlug: evt.page_title,
    });
  }

  for (const rev of input.revisions || []) {
    const isA = matchesUser(accountA, rev.author?.id, rev.author?.name || rev.author?.username);
    const isB = matchesUser(accountB, rev.author?.id, rev.author?.name || rev.author?.username);
    if (!isA && !isB) continue;
    const side: 'A' | 'B' = isA ? 'A' : 'B';
    const target = side === 'A' ? accountA : accountB;
    const dedup = `evt:${target.id}:${rev.id}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);
    timeline.push({
      id: `rev:${target.id}:${rev.id}`,
      timestamp: rev.timestamp,
      accountId: target.id,
      accountName: target.username,
      side,
      kind: 'edit',
      title: `Revisão em ${rev.articleSlug}`,
      detail: rev.comment || 'Edição via editor wiki',
      articleSlug: rev.articleSlug,
    });
  }

  for (const v of input.votes || []) {
    const isA = matchesUser(accountA, v.userId, v.username);
    const isB = matchesUser(accountB, v.userId, v.username);
    if (!isA && !isB) continue;
    const side: 'A' | 'B' = isA ? 'A' : 'B';
    const target = side === 'A' ? accountA : accountB;
    timeline.push({
      id: `vote:${v.id}`,
      timestamp: v.updatedAt || v.createdAt || nowIso,
      accountId: target.id,
      accountName: target.username,
      side,
      kind: 'vote',
      title: `Voto ${v.vote === 'up' ? 'positivo' : 'negativo'} em ${v.articleSlug}`,
      detail: v.authorName ? `Autor do artigo: ${v.authorName}` : 'Avaliação comunitária',
      articleSlug: v.articleSlug,
    });
  }

  for (const inc of input.spamIncidents || []) {
    const isA = matchesUser(accountA, inc.actorId, inc.actorName);
    const isB = matchesUser(accountB, inc.actorId, inc.actorName);
    if (!isA && !isB) continue;
    const side: 'A' | 'B' = isA ? 'A' : 'B';
    const target = side === 'A' ? accountA : accountB;
    timeline.push({
      id: `spam:${target.id}:${inc.createdAt || inc.code || Math.random().toString(36).slice(2)}`,
      timestamp: inc.createdAt || nowIso,
      accountId: target.id,
      accountName: target.username,
      side,
      kind: 'spam_incident',
      title: `Bloqueio Anti-Spam (${inc.code || 'SPAM'})`,
      detail: (inc.matchedDomains || []).join(', ') || inc.targetSlug || 'Conteúdo bloqueado',
      articleSlug: inc.targetSlug,
    });
  }

  for (const log of input.vpnDetections || []) {
    const isA = matchesUser(accountA, log.userId, log.username);
    const isB = matchesUser(accountB, log.userId, log.username);
    if (!isA && !isB) continue;
    const side: 'A' | 'B' = isA ? 'A' : 'B';
    const target = side === 'A' ? accountA : accountB;
    timeline.push({
      id: `vpn:${log.id}`,
      timestamp: log.detectedAt,
      accountId: target.id,
      accountName: target.username,
      side,
      kind: 'vpn_audit',
      title: log.isVpn ? 'Sessão via VPN/Proxy detectada' : 'Auditoria de rede registrada',
      detail: `${extractSubnetPrefix(log.ip)} • ${log.asn}${log.city ? ` • ${log.city}` : ''}`,
    });
  }

  // Sort chronologically descending
  timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Flag interleaved A <-> B events on same article within temporalWindowMinutes
  const windowMs = temporalWindowMinutes * 60_000;
  let coordinatedBurstCount = 0;
  for (let i = 0; i < timeline.length; i++) {
    const cur = timeline[i];
    if (!cur.articleSlug) continue;
    const curMs = new Date(cur.timestamp).getTime();
    const curSlug = cur.articleSlug.toLowerCase();
    for (let j = i + 1; j < timeline.length; j++) {
      const other = timeline[j];
      const diffMs = Math.abs(curMs - new Date(other.timestamp).getTime());
      if (diffMs > windowMs) break;
      if (other.side !== cur.side && other.articleSlug && other.articleSlug.toLowerCase() === curSlug) {
        if (!cur.isCoordinatedBurst) coordinatedBurstCount++;
        cur.isCoordinatedBurst = true;
        other.isCoordinatedBurst = true;
      }
    }
  }

  const verifA = (input.existingVerifications || []).find(v => v.userId === accountA.id);
  const verifB = (input.existingVerifications || []).find(v => v.userId === accountB.id);
  const stylometrySimilarity = computeStylometrySimilarity(behA, behB);
  const concurrentDisjointEdits = countConcurrentDisjointEdits(behA, behB);
  const precLevel: PrecisionConfidenceLevel = pairEvaluation?.precisionLevel || 'baixa';
  const fpRisk: FalsePositiveRiskLevel = pairEvaluation?.falsePositiveRisk || 'moderado';

  return {
    accountA,
    accountB,
    telemetryA: telemetryMap.get(accountA.id),
    telemetryB: telemetryMap.get(accountB.id),
    verificationA: verifA,
    verificationB: verifB,
    pairEvaluation,
    sharedArticles,
    hourBucketsA: behA.hourBuckets,
    hourBucketsB: behB.hourBuckets,
    timeline: timeline.slice(0, 80),
    coordinatedBurstCount,
    precisionBreakdown: {
      precisionLevel: precLevel,
      falsePositiveRisk: fpRisk,
      distinctCategoriesCount: pairEvaluation?.distinctCategoriesCount ?? 0,
      stylometrySimilarity,
      concurrentDisjointEdits,
      idfAttenuatedFactors: pairEvaluation?.idfDilutedSignals || [],
      exculpatoryFactors: pairEvaluation?.exculpatorySummaries || [],
      recommendation:
        pairEvaluation?.precisionSummary ||
        'Correlação insuficiente para concluir identidade única; mantenha observação passiva.',
    },
    comparedAt: nowIso,
  };
}

/**
 * Generates an anonymized, LGPD-compliant CheckUser dossier in Markdown format (no raw IPs or emails).
 */
export function buildAnonymizedCheckUserDossierMarkdown(params: {
  title: string;
  generatedBy: string;
  comparison?: TwoAccountComparisonResult | null;
  investigation?: CheckUserInvestigation | null;
  clusters?: LinkedAccountCluster[];
}): string {
  const lines: string[] = [];
  lines.push(`# Dossiê Confidencial CheckUser — ${params.title}`);
  lines.push('');
  lines.push(`- **Emitido em:** ${new Date().toISOString()}`);
  lines.push(`- **Auditor responsável:** ${params.generatedBy}`);
  lines.push('- **Conformidade:** Dados mascarados conforme Art. 10 e 15 da Lei nº 12.965/2014 (Marco Civil) e LGPD.');
  lines.push('');

  if (params.comparison) {
    const c = params.comparison;
    lines.push(`## Comparativo Lado-a-Lado: ${c.accountA.username} ↔ ${c.accountB.username}`);
    lines.push(`- **Índice de Correlação:** ${c.pairEvaluation?.score ?? 0}% (${c.pairEvaluation?.severity ?? 'baixo'})`);
    if (c.precisionBreakdown) {
      lines.push(
        `- **Precisão Estatística / Risco de Falso Positivo:** ${c.precisionBreakdown.precisionLevel} / risco ${c.precisionBreakdown.falsePositiveRisk} (${c.precisionBreakdown.distinctCategoriesCount} vetor(es))`
      );
      lines.push(`- **Similaridade Estilométrica:** ${c.precisionBreakdown.stylometrySimilarity}%`);
      if (c.precisionBreakdown.concurrentDisjointEdits > 0) {
        lines.push(
          `- **Operação Simultânea Disjunta (<90s):** ${c.precisionBreakdown.concurrentDisjointEdits} ocorrência(s)`
        );
      }
      if (c.precisionBreakdown.idfAttenuatedFactors.length > 0) {
        lines.push(
          `- **Atenuações CG-NAT (IDF):** ${c.precisionBreakdown.idfAttenuatedFactors.join('; ')}`
        );
      }
      if (c.precisionBreakdown.exculpatoryFactors.length > 0) {
        lines.push(
          `- **Sinais Exculpatórios:** ${c.precisionBreakdown.exculpatoryFactors.join('; ')}`
        );
      }
      lines.push(`- **Parecer de Precisão:** ${c.precisionBreakdown.recommendation}`);
    }
    lines.push(`- **Evasão de Bloqueio:** ${c.pairEvaluation?.hasBanEvasion ? 'SIM (Crítico)' : 'Não detectada'}`);
    lines.push(`- **Artigos em Comum:** ${c.sharedArticles.length > 0 ? c.sharedArticles.join(', ') : 'Nenhum'}`);
    lines.push(`- **Rajadas Coordenadas:** ${c.coordinatedBurstCount} ocorrência(s)`);
    lines.push(`- **Sub-rede Mascarada A:** ${c.telemetryA?.subnetPrefix || 'N/D'} (${c.telemetryA?.asn || 'N/D'})`);
    lines.push(`- **Sub-rede Mascarada B:** ${c.telemetryB?.subnetPrefix || 'N/D'} (${c.telemetryB?.asn || 'N/D'})`);
    if (c.pairEvaluation?.signalSummaries?.length) {
      lines.push('');
      lines.push('### Sinais Ponderados Detectados');
      for (const s of c.pairEvaluation.signalSummaries) {
        lines.push(`- ${s}`);
      }
    }
    lines.push('');
  }

  if (params.investigation) {
    const inv = params.investigation;
    lines.push(`## Caso Formal ${inv.caseCode}`);
    lines.push(`- **Conta Principal:** ${inv.primaryUser}`);
    lines.push(`- **Contas Satélites:** ${inv.suspectedAccounts.join(', ') || 'Nenhuma'}`);
    lines.push(`- **Status:** ${inv.status} (Confiança: ${inv.confidenceScore}%)`);
    lines.push(`- **Bloco / ASN Mascarado:** ${inv.ipRange}`);
    lines.push(`- **Conclusões:** ${inv.findings}`);
    if (inv.sanctionsApplied.length > 0) {
      lines.push(`- **Sanções:** ${inv.sanctionsApplied.join('; ')}`);
    }
    lines.push('');
  }

  if (params.clusters && params.clusters.length > 0) {
    lines.push('## Clusters Conectados');
    for (const cl of params.clusters) {
      lines.push(`- **Núcleo ${cl.hubUsername}** (${cl.maxScore}%): ${cl.memberUsernames.join(', ')}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}


import { Request } from 'express';
import { centralAuthService } from '../services/auth.js';
import { revisionService } from '../services/revisions.js';
import { eventStreamService } from '../services/events.js';
import type {
  AccountTelemetrySnapshot,
  AccountTrustLevel,
  AccountVerificationRecord,
  AccountVerificationStatus,
  CheckUserAuditAction,
  CheckUserAuditLog,
  CheckUserRangeBlock,
  CheckUserRangeBlockScope,
  CheckUserRangeBlockType,
  LinkedAccountEvaluation,
  LinkedAccountPairStatus,
  TwoAccountComparisonResult,
  UserSession,
} from '../../src/types.js';
import {
  AccountLinkEvaluationReport,
  compareTwoAccountsDetailed,
  evaluateAllAccountLinks,
  extractSubnetPrefix,
  extractUserAgentFamily,
  findMatchingRangeBlocks,
  hashTelemetryToken,
} from '../../src/utils/accountLinkEvaluator.js';

const telemetryStore = new Map<string, AccountTelemetrySnapshot>();
const verificationStore = new Map<string, AccountVerificationRecord>();
const evaluationStore = new Map<string, LinkedAccountEvaluation>();
const rangeBlockStore = new Map<string, CheckUserRangeBlock>();
const auditLogStore: CheckUserAuditLog[] = [];
let lastReport: AccountLinkEvaluationReport | null = null;

function extractClientIpFromRequest(req: Request): string {
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0 && typeof xff[0] === 'string' && xff[0].trim()) {
    return xff[0].split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

export function recordServerAccountTelemetry(
  req: Request,
  user: UserSession,
  clientSignals?: {
    browserTimezone?: string;
    screenProfile?: string;
    language?: string;
    asn?: string;
    city?: string;
    countryCode?: string;
    canvasSignatureHash?: string;
    webglSignatureHash?: string;
    hardwareProfileHash?: string;
    isVpn?: boolean;
  }
): AccountTelemetrySnapshot {
  const rawIp = extractClientIpFromRequest(req);
  const ipHash = hashTelemetryToken(`ip:${rawIp}`);
  const subnetPrefix = extractSubnetPrefix(rawIp);
  const rawUa = req.headers?.['user-agent'];
  const ua = Array.isArray(rawUa) ? String(rawUa[0] || 'Unknown/Browser') : String(rawUa || 'Unknown/Browser');
  const userAgentFamily = extractUserAgentFamily(ua);
  const tz = String(clientSignals?.browserTimezone || 'UTC').slice(0, 64);
  const screenProfile = String(clientSignals?.screenProfile || '1920x1080x24').slice(0, 64);
  const rawAcceptLang = req.headers?.['accept-language'];
  const fallbackLang = Array.isArray(rawAcceptLang) ? rawAcceptLang[0] : rawAcceptLang;
  const language = String(clientSignals?.language || fallbackLang || 'pt-BR')
    .split(',')[0]
    .trim()
    .slice(0, 32);
  const hardwareProfileHash = clientSignals?.hardwareProfileHash
    ? String(clientSignals.hardwareProfileHash).slice(0, 128)
    : undefined;
  const canvasSignatureHash = clientSignals?.canvasSignatureHash
    ? String(clientSignals.canvasSignatureHash).slice(0, 128)
    : undefined;
  const webglSignatureHash = clientSignals?.webglSignatureHash
    ? String(clientSignals.webglSignatureHash).slice(0, 128)
    : undefined;

  const deviceSignatureHash = hashTelemetryToken(
    `dev:${userAgentFamily}|${screenProfile}|${language}|${tz}|${hardwareProfileHash || ''}`
  );
  const prev = telemetryStore.get(user.id);
  const subnetHistory = Array.from(
    new Set([
      ...(subnetPrefix && subnetPrefix !== 'desconhecido' ? [subnetPrefix] : []),
      ...(prev?.subnetHistory || []),
      ...(prev?.subnetPrefix && prev.subnetPrefix !== 'desconhecido' ? [prev.subnetPrefix] : []),
    ])
  ).slice(0, 6);
  const deviceHistory = Array.from(
    new Set([
      deviceSignatureHash,
      ...(prev?.deviceHistory || []),
      ...(prev?.deviceSignatureHash ? [prev.deviceSignatureHash] : []),
    ])
  ).slice(0, 4);

  const snapshot: AccountTelemetrySnapshot = {
    id: user.id,
    userId: user.id,
    username: user.username,
    ipHash,
    subnetPrefix,
    asn: String(clientSignals?.asn || 'AS-CLIENT-ISP').slice(0, 128),
    isp: '',
    city: String(clientSignals?.city || '').slice(0, 128),
    countryCode: String(clientSignals?.countryCode || '').slice(0, 16),
    browserTimezone: tz,
    userAgentFamily,
    screenProfile,
    language,
    deviceSignatureHash,
    ...(canvasSignatureHash ? { canvasSignatureHash } : {}),
    ...(webglSignatureHash ? { webglSignatureHash } : {}),
    ...(hardwareProfileHash ? { hardwareProfileHash } : {}),
    ...(subnetHistory.length > 0 ? { subnetHistory } : {}),
    deviceHistory,
    isVpn: Boolean(clientSignals?.isVpn),
    lastSeenAt: new Date().toISOString(),
  };

  telemetryStore.set(user.id, snapshot);
  return snapshot;
}

export function runServerLinkedAccountEvaluation(options?: {
  users?: UserSession[];
  telemetry?: AccountTelemetrySnapshot[];
  minPairScore?: number;
  clusterThreshold?: number;
  temporalWindowMinutes?: number;
  includeDeclaredAlts?: boolean;
  enableIdfAttenuation?: boolean;
  enableExculpatorySignals?: boolean;
}): AccountLinkEvaluationReport {
  const usersMap = new Map<string, UserSession>();
  for (const u of centralAuthService.getUsers()) {
    usersMap.set(u.id, u);
  }
  for (const u of options?.users || []) {
    if (u?.id && u?.username) usersMap.set(u.id, u);
  }

  const mergedTelemetryMap = new Map<string, AccountTelemetrySnapshot>(telemetryStore);
  for (const snap of options?.telemetry || []) {
    if (snap?.userId) mergedTelemetryMap.set(snap.userId, snap);
  }

  // Collect revisions from revisionService across all known events/articles
  const recentEvents = eventStreamService.getHistory(200);
  const seenSlugs = new Set<string>(recentEvents.map(e => e.page_title).filter(Boolean));
  const revisions = [];
  for (const slug of seenSlugs) {
    revisions.push(...revisionService.getRevisionsForArticle(slug));
  }

  const report = evaluateAllAccountLinks({
    users: Array.from(usersMap.values()),
    telemetry: Array.from(mergedTelemetryMap.values()),
    events: recentEvents,
    revisions,
    existingVerifications: Array.from(verificationStore.values()),
    existingEvaluations: Array.from(evaluationStore.values()),
    config: {
      minPairScore: options?.minPairScore ?? 25,
      clusterThreshold: options?.clusterThreshold ?? 40,
      temporalWindowMinutes: options?.temporalWindowMinutes ?? 45,
      includeDeclaredAlts: options?.includeDeclaredAlts ?? true,
      enableIdfAttenuation: options?.enableIdfAttenuation ?? true,
      enableExculpatorySignals: options?.enableExculpatorySignals ?? true,
    },
  });

  for (const pair of report.pairs) {
    evaluationStore.set(pair.id, pair);
  }
  for (const ver of report.verificationProposals) {
    verificationStore.set(ver.userId, ver);
  }
  lastReport = report;
  return report;
}

export function getServerVerificationsSnapshot() {
  return {
    evaluatedAt: lastReport?.evaluatedAt || null,
    verifications: Array.from(verificationStore.values()),
    evaluations: Array.from(evaluationStore.values()).sort((a, b) => b.score - a.score),
    clusters: lastReport?.clusters || [],
    telemetryCount: telemetryStore.size,
  };
}

export function updateServerAccountVerification(
  userId: string,
  payload: {
    username?: string;
    verificationStatus: AccountVerificationStatus;
    trustLevel?: AccountTrustLevel;
    declaredPrimaryAccount?: string;
    notes?: string;
    reviewerName: string;
    reviewerUid: string;
  }
): AccountVerificationRecord {
  const existing = verificationStore.get(userId);
  const authUser = centralAuthService.getUser(userId);
  const nowIso = new Date().toISOString();

  const resolvedTrust: AccountTrustLevel =
    payload.trustLevel ||
    (payload.verificationStatus === 'verificada_legitima' ||
    payload.verificationStatus === 'conta_alternativa_declarada'
      ? 'alto'
      : payload.verificationStatus === 'fantoche_confirmado' ||
        payload.verificationStatus === 'bloqueada_evasao'
      ? 'restrito'
      : payload.verificationStatus === 'suspeita_vinculo'
      ? 'baixo'
      : 'medio');

  const updated: AccountVerificationRecord = {
    id: userId,
    userId,
    username: payload.username || existing?.username || authUser?.username || userId,
    verificationStatus: payload.verificationStatus,
    trustLevel: resolvedTrust,
    autoRiskScore: existing?.autoRiskScore ?? 0,
    linkedAccountIds: existing?.linkedAccountIds || [],
    linkedUsernames: existing?.linkedUsernames || [],
    evidenceSummary:
      existing?.evidenceSummary || 'Status de verificação atualizado manualmente pelo CheckUser.',
    autoEvaluatedAt: existing?.autoEvaluatedAt || nowIso,
    reviewedBy: payload.reviewerName,
    reviewedByUid: payload.reviewerUid,
    reviewedAt: nowIso,
    updatedAt: nowIso,
    ...(payload.declaredPrimaryAccount
      ? { declaredPrimaryAccount: payload.declaredPrimaryAccount }
      : {}),
    ...(payload.notes ? { notes: payload.notes } : {}),
  };

  verificationStore.set(userId, updated);
  return updated;
}

export function updateServerLinkedPairStatus(
  pairId: string,
  payload: {
    status: LinkedAccountPairStatus;
    notes?: string;
    investigationId?: string;
    reviewerName: string;
    reviewerUid: string;
  }
): LinkedAccountEvaluation | null {
  const existing = evaluationStore.get(pairId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const updated: LinkedAccountEvaluation = {
    ...existing,
    status: payload.status,
    reviewedBy: payload.reviewerName,
    reviewedByUid: payload.reviewerUid,
    reviewedAt: nowIso,
    ...(payload.notes ? { notes: payload.notes } : {}),
    ...(payload.investigationId ? { investigationId: payload.investigationId } : {}),
  };

  evaluationStore.set(pairId, updated);
  return updated;
}

export function listServerRangeBlocks(): CheckUserRangeBlock[] {
  return Array.from(rangeBlockStore.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function createServerRangeBlock(params: {
  pattern: string;
  blockType: CheckUserRangeBlockType;
  scope: CheckUserRangeBlockScope;
  reason: string;
  relatedCaseCode?: string;
  expiresInHours?: number;
  actor: Pick<UserSession, 'id' | 'username' | 'role'>;
}): CheckUserRangeBlock {
  const now = new Date();
  const nowIso = now.toISOString();
  const id = `rb-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const normalizedPattern =
    params.blockType === 'asn'
      ? params.pattern.trim().toUpperCase().startsWith('AS')
        ? params.pattern.trim().toUpperCase()
        : `AS${params.pattern.trim().toUpperCase()}`
      : params.pattern.trim();

  const expiresAt = params.expiresInHours
    ? new Date(now.getTime() + params.expiresInHours * 3600_000).toISOString()
    : undefined;

  const block: CheckUserRangeBlock = {
    id,
    pattern: normalizedPattern,
    blockType: params.blockType,
    scope: params.scope,
    reason: params.reason.trim(),
    active: true,
    hitCount: 0,
    ...(params.relatedCaseCode ? { relatedCaseCode: params.relatedCaseCode.trim() } : {}),
    createdBy: params.actor.username,
    createdByUid: params.actor.id,
    createdAt: nowIso,
    ...(expiresAt ? { expiresAt } : {}),
    updatedAt: nowIso,
  };

  rangeBlockStore.set(id, block);
  recordServerCheckUserAuditLog({
    action: 'range_block_create',
    actor: params.actor,
    target: normalizedPattern,
    justification: params.reason,
    resultSummary: `Bloqueio ${params.blockType.toUpperCase()} (${params.scope}) ativado.`,
  });

  return block;
}

export function toggleServerRangeBlock(
  blockId: string,
  active: boolean,
  actor: Pick<UserSession, 'id' | 'username' | 'role'>
): CheckUserRangeBlock | null {
  const existing = rangeBlockStore.get(blockId);
  if (!existing) return null;
  const updated: CheckUserRangeBlock = {
    ...existing,
    active,
    updatedAt: new Date().toISOString(),
  };
  rangeBlockStore.set(blockId, updated);
  recordServerCheckUserAuditLog({
    action: 'range_block_toggle',
    actor,
    target: existing.pattern,
    justification: active ? 'Reativação de bloqueio de faixa' : 'Suspensão de bloqueio de faixa',
    resultSummary: `Regra ${existing.pattern} definida como ${active ? 'ATIVA' : 'INATIVA'}.`,
  });
  return updated;
}

export function deleteServerRangeBlock(blockId: string): boolean {
  return rangeBlockStore.delete(blockId);
}

export function checkRequestAgainstRangeBlocks(
  req: Request,
  requiredScopes: CheckUserRangeBlockScope[]
): { blocked: boolean; block?: CheckUserRangeBlock } {
  if (rangeBlockStore.size === 0) return { blocked: false };
  const rawIp = extractClientIpFromRequest(req);
  const tel = req.user?.id ? telemetryStore.get(req.user.id) : undefined;
  const candidate = {
    ipOrSubnet: rawIp !== '127.0.0.1' ? rawIp : tel?.subnetPrefix,
    asn: tel?.asn,
  };

  const activeMatching = findMatchingRangeBlocks(
    candidate,
    Array.from(rangeBlockStore.values())
  ).filter(b => requiredScopes.includes(b.scope) || b.scope === 'full_access');

  if (activeMatching.length === 0) return { blocked: false };

  const matched = activeMatching[0];
  rangeBlockStore.set(matched.id, {
    ...matched,
    hitCount: matched.hitCount + 1,
    updatedAt: new Date().toISOString(),
  });
  return { blocked: true, block: matched };
}

export function recordServerCheckUserAuditLog(params: {
  action: CheckUserAuditAction;
  actor: Pick<UserSession, 'id' | 'username' | 'role'>;
  target: string;
  justification: string;
  resultSummary: string;
}): CheckUserAuditLog {
  const entry: CheckUserAuditLog = {
    id: `culog-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
    action: params.action,
    actorUid: params.actor.id,
    actorName: params.actor.username,
    actorRole: params.actor.role,
    target: params.target.trim().slice(0, 255),
    justification: params.justification.trim().slice(0, 500),
    resultSummary: params.resultSummary.trim().slice(0, 1000),
    createdAt: new Date().toISOString(),
  };
  auditLogStore.unshift(entry);
  if (auditLogStore.length > 300) {
    auditLogStore.length = 300;
  }
  return entry;
}

export function listServerCheckUserAuditLogs(limitCount = 100): CheckUserAuditLog[] {
  return auditLogStore.slice(0, Math.max(1, Math.min(250, limitCount)));
}

export function compareServerAccounts(params: {
  accountAId: string;
  accountBId: string;
  temporalWindowMinutes?: number;
  enableIdfAttenuation?: boolean;
  enableExculpatorySignals?: boolean;
  justification?: string;
  actor: Pick<UserSession, 'id' | 'username' | 'role'>;
}): TwoAccountComparisonResult | null {
  const recentEvents = eventStreamService.getHistory(200);
  const seenSlugs = new Set<string>(recentEvents.map(e => e.page_title).filter(Boolean));
  const revisions = [];
  for (const slug of seenSlugs) {
    revisions.push(...revisionService.getRevisionsForArticle(slug));
  }

  const comparison = compareTwoAccountsDetailed(params.accountAId, params.accountBId, {
    users: centralAuthService.getUsers(),
    telemetry: Array.from(telemetryStore.values()),
    events: recentEvents,
    revisions,
    existingVerifications: Array.from(verificationStore.values()),
    config: {
      temporalWindowMinutes: params.temporalWindowMinutes ?? 45,
      enableIdfAttenuation: params.enableIdfAttenuation ?? true,
      enableExculpatorySignals: params.enableExculpatorySignals ?? true,
    },
  });

  if (comparison) {
    recordServerCheckUserAuditLog({
      action: 'account_compare',
      actor: params.actor,
      target: `${comparison.accountA.username} ↔ ${comparison.accountB.username}`,
      justification: params.justification || 'Comparação lado-a-lado e linha do tempo CheckUser',
      resultSummary: `Score ${comparison.pairEvaluation?.score ?? 0}% • Precisão ${comparison.precisionBreakdown?.precisionLevel || 'baixa'} • ${comparison.sharedArticles.length} artigo(s) em comum.`,
    });
  }

  return comparison;
}

export function resetCheckUserServerStoreForTests(): void {
  telemetryStore.clear();
  verificationStore.clear();
  evaluationStore.clear();
  rangeBlockStore.clear();
  auditLogStore.length = 0;
  lastReport = null;
}

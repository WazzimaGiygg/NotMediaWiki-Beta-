import { Request, Response, NextFunction } from 'express';
import { contentService } from '../services/content.js';
import { eventStreamService } from '../services/events.js';
import { revisionService } from '../services/revisions.js';
import {
  DEFAULT_MEMORY_GUARD_MESSAGE,
  MemoryPressureLevel,
} from '../../src/extensions/memoryGuardExtension.js';

export interface ServerMemoryGuardPolicy {
  enabled: boolean;
  softThresholdPercent: number;
  criticalThresholdPercent: number;
  maxHtmlCacheEntries: number;
  maxEventHistory: number;
  maxRssMb: number;
  shedHeavyRequests: boolean;
  autoPurgeCooldownMs: number;
}

export interface MemoryUsageSnapshot {
  heapUsedMb: number;
  heapTotalMb: number;
  rssMb: number;
  externalMb: number;
  heapUsagePercent: number;
  rssUsagePercent: number;
  pressureLevel: MemoryPressureLevel;
}

export interface MemoryPurgeResult {
  mode: 'soft' | 'critical' | 'manual';
  timestamp: string;
  removedHtmlCacheEntries: number;
  removedEvents: number;
  removedRevisions: number;
  gcTriggered: boolean;
  before: MemoryUsageSnapshot;
  after: MemoryUsageSnapshot;
}

const DEFAULT_POLICY: ServerMemoryGuardPolicy = {
  enabled: true,
  softThresholdPercent: 75,
  criticalThresholdPercent: 90,
  maxHtmlCacheEntries: 80,
  maxEventHistory: 120,
  maxRssMb: 512,
  shedHeavyRequests: true,
  autoPurgeCooldownMs: 15_000,
};

let currentPolicy: ServerMemoryGuardPolicy = { ...DEFAULT_POLICY };
let lastAutoPurgeAt = 0;
let totalAutoPurges = 0;
let totalShedRequests = 0;
let lastPurgeResult: MemoryPurgeResult | null = null;

// Aplica limites iniciais aos caches em memória
contentService.setMaxHtmlCacheEntries(DEFAULT_POLICY.maxHtmlCacheEntries);
eventStreamService.setMaxHistory(DEFAULT_POLICY.maxEventHistory);

function bytesToMb(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export function evaluatePressureLevel(
  heapUsagePercent: number,
  rssUsagePercent: number,
  policy: ServerMemoryGuardPolicy = currentPolicy
): MemoryPressureLevel {
  const peak = Math.max(heapUsagePercent, rssUsagePercent);
  if (peak >= policy.criticalThresholdPercent) return 'critical';
  if (peak >= policy.softThresholdPercent) return 'elevated';
  return 'normal';
}

export function getMemorySnapshot(
  overrideUsage?: { heapUsed: number; heapTotal: number; rss: number; external?: number },
  policy: ServerMemoryGuardPolicy = currentPolicy
): MemoryUsageSnapshot {
  const usage = overrideUsage || process.memoryUsage();
  const heapTotal = Math.max(1, usage.heapTotal);
  const maxRssBytes = Math.max(128, policy.maxRssMb) * 1024 * 1024;
  const heapUsagePercent = Math.min(100, Math.round((usage.heapUsed / heapTotal) * 100));
  const rssUsagePercent = Math.min(100, Math.round((usage.rss / maxRssBytes) * 100));

  return {
    heapUsedMb: bytesToMb(usage.heapUsed),
    heapTotalMb: bytesToMb(usage.heapTotal),
    rssMb: bytesToMb(usage.rss),
    externalMb: bytesToMb(usage.external || 0),
    heapUsagePercent,
    rssUsagePercent,
    pressureLevel: evaluatePressureLevel(heapUsagePercent, rssUsagePercent, policy),
  };
}

export function getMemoryGuardPolicy(): ServerMemoryGuardPolicy {
  return { ...currentPolicy };
}

export function updateMemoryGuardPolicy(
  patch: Partial<ServerMemoryGuardPolicy>
): ServerMemoryGuardPolicy {
  const soft =
    typeof patch.softThresholdPercent === 'number' && Number.isFinite(patch.softThresholdPercent)
      ? Math.min(95, Math.max(40, Math.round(patch.softThresholdPercent)))
      : currentPolicy.softThresholdPercent;

  const rawCritical =
    typeof patch.criticalThresholdPercent === 'number' &&
    Number.isFinite(patch.criticalThresholdPercent)
      ? Math.min(98, Math.max(60, Math.round(patch.criticalThresholdPercent)))
      : currentPolicy.criticalThresholdPercent;

  const critical = Math.max(rawCritical, Math.min(98, soft + 5));

  const maxHtmlCacheEntries =
    typeof patch.maxHtmlCacheEntries === 'number' && Number.isFinite(patch.maxHtmlCacheEntries)
      ? Math.min(500, Math.max(10, Math.round(patch.maxHtmlCacheEntries)))
      : currentPolicy.maxHtmlCacheEntries;

  const maxEventHistory =
    typeof patch.maxEventHistory === 'number' && Number.isFinite(patch.maxEventHistory)
      ? Math.min(500, Math.max(20, Math.round(patch.maxEventHistory)))
      : currentPolicy.maxEventHistory;

  const maxRssMb =
    typeof patch.maxRssMb === 'number' && Number.isFinite(patch.maxRssMb)
      ? Math.min(4096, Math.max(128, Math.round(patch.maxRssMb)))
      : currentPolicy.maxRssMb;

  const autoPurgeCooldownMs =
    typeof patch.autoPurgeCooldownMs === 'number' && Number.isFinite(patch.autoPurgeCooldownMs)
      ? Math.min(120_000, Math.max(2_000, Math.round(patch.autoPurgeCooldownMs)))
      : currentPolicy.autoPurgeCooldownMs;

  currentPolicy = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : currentPolicy.enabled,
    softThresholdPercent: soft,
    criticalThresholdPercent: critical,
    maxHtmlCacheEntries,
    maxEventHistory,
    maxRssMb,
    shedHeavyRequests:
      typeof patch.shedHeavyRequests === 'boolean'
        ? patch.shedHeavyRequests
        : currentPolicy.shedHeavyRequests,
    autoPurgeCooldownMs,
  };

  contentService.setMaxHtmlCacheEntries(currentPolicy.maxHtmlCacheEntries);
  eventStreamService.setMaxHistory(currentPolicy.maxEventHistory);

  return getMemoryGuardPolicy();
}

export function executeMemoryGuardPurge(
  mode: 'soft' | 'critical' | 'manual' = 'manual'
): MemoryPurgeResult {
  const before = getMemorySnapshot();
  let removedHtmlCacheEntries = 0;
  let removedEvents = 0;
  let removedRevisions = 0;

  if (mode === 'critical') {
    removedHtmlCacheEntries = contentService.clearHtmlCache();
    removedEvents = eventStreamService.trimHistory(
      Math.max(20, Math.floor(currentPolicy.maxEventHistory * 0.25))
    );
    removedRevisions = revisionService.pruneOldRevisions(20);
  } else if (mode === 'manual') {
    removedHtmlCacheEntries = contentService.clearHtmlCache();
    removedEvents = eventStreamService.trimHistory(
      Math.max(20, Math.floor(currentPolicy.maxEventHistory * 0.5))
    );
    removedRevisions = revisionService.pruneOldRevisions(40);
  } else {
    removedHtmlCacheEntries = contentService.pruneHtmlCache(
      Math.max(10, Math.floor(currentPolicy.maxHtmlCacheEntries * 0.5))
    );
    removedEvents = eventStreamService.trimHistory(
      Math.max(20, Math.floor(currentPolicy.maxEventHistory * 0.75))
    );
  }

  let gcTriggered = false;
  const maybeGc = (globalThis as any).gc;
  if (typeof maybeGc === 'function') {
    try {
      maybeGc();
      gcTriggered = true;
    } catch {
      gcTriggered = false;
    }
  }

  const after = getMemorySnapshot();
  const result: MemoryPurgeResult = {
    mode,
    timestamp: new Date().toISOString(),
    removedHtmlCacheEntries,
    removedEvents,
    removedRevisions,
    gcTriggered,
    before,
    after,
  };

  lastPurgeResult = result;
  return result;
}

export function getMemoryGuardStatus(includeDetails: boolean = false) {
  const snapshot = getMemorySnapshot();
  const htmlCache = contentService.getHtmlCacheStats();
  const eventHistory = eventStreamService.getHistoryStats();

  return {
    extensionId: 'ext-memory-guard',
    enabled: currentPolicy.enabled,
    pressureLevel: snapshot.pressureLevel,
    totalAutoPurges,
    totalShedRequests,
    snapshot,
    ...(includeDetails
      ? {
          policy: getMemoryGuardPolicy(),
          caches: {
            htmlCache,
            eventHistory,
            storedRevisions: revisionService.getRevisionCount(),
          },
          lastPurgeResult,
        }
      : {}),
  };
}

export function resetMemoryGuardForTests(): void {
  currentPolicy = { ...DEFAULT_POLICY };
  lastAutoPurgeAt = 0;
  totalAutoPurges = 0;
  totalShedRequests = 0;
  lastPurgeResult = null;
  contentService.setMaxHtmlCacheEntries(DEFAULT_POLICY.maxHtmlCacheEntries);
  eventStreamService.setMaxHistory(DEFAULT_POLICY.maxEventHistory);
}

function isProtectedControlPath(rawPath: string): boolean {
  const path = (rawPath || '').toLowerCase();
  return (
    path === '/health' ||
    path === '/robots.txt' ||
    path.startsWith('/api/v1/security/memory-guard') ||
    path.startsWith('/api/v1/auth')
  );
}

function isHeavyOperationRequest(method: string, rawPath: string): boolean {
  if (method.toUpperCase() !== 'POST' && method.toUpperCase() !== 'PUT') return false;
  const path = (rawPath || '').toLowerCase();
  return (
    path.startsWith('/api/v1/import/') ||
    path.startsWith('/api/v1/parsoid/parse') ||
    path.startsWith('/api/v1/ai/') ||
    path.startsWith('/api/v1/content/articles') ||
    path === '/api.php'
  );
}

/**
 * Factory testável do middleware Express MemoryGuard.
 */
export function createMemoryGuardMiddleware(options?: {
  readMemoryUsage?: () => { heapUsed: number; heapTotal: number; rss: number; external?: number };
  now?: () => number;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!currentPolicy.enabled) {
      res.setHeader('X-Wiki-Memory-Guard', 'disabled');
      return next();
    }

    const reqPath = req.path || req.originalUrl || '';
    if (isProtectedControlPath(reqPath)) {
      return next();
    }

    const snapshot = getMemorySnapshot(options?.readMemoryUsage?.(), currentPolicy);
    res.setHeader('X-Wiki-Memory-Guard', snapshot.pressureLevel);

    const nowMs = options?.now ? options.now() : Date.now();
    const canAutoPurge = nowMs - lastAutoPurgeAt >= currentPolicy.autoPurgeCooldownMs;

    if (snapshot.pressureLevel === 'elevated' && canAutoPurge) {
      lastAutoPurgeAt = nowMs;
      totalAutoPurges++;
      executeMemoryGuardPurge('soft');
    } else if (snapshot.pressureLevel === 'critical') {
      if (canAutoPurge) {
        lastAutoPurgeAt = nowMs;
        totalAutoPurges++;
        executeMemoryGuardPurge('critical');
      }

      if (currentPolicy.shedHeavyRequests && isHeavyOperationRequest(req.method, reqPath)) {
        totalShedRequests++;
        res.setHeader('Retry-After', '15');
        return res.status(503).json({
          error: DEFAULT_MEMORY_GUARD_MESSAGE,
          code: 'MEMORY_GUARD_OVERLOAD_PROTECTION',
          pressureLevel: snapshot.pressureLevel,
          retryAfterSeconds: 15,
        });
      }
    }

    return next();
  };
}

export const memoryGuardMiddleware = createMemoryGuardMiddleware();

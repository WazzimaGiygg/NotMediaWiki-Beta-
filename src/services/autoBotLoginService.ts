import {
  Article,
  BotAgentId,
  BotScanCondition,
  BotScanResult,
  UserSession,
} from '../types';
import { api } from '../api';
import { hasBureaucratPrivileges } from '../firebase';
import { botAgentService } from './botAgentService';

const SESSION_STORAGE_PREFIX = 'notmediawiki_auto_login_bot_scan_v1_';

const inFlightUids = new Set<string>();
const completedUids = new Set<string>();

export interface AutoBotLoginRoutineResult {
  triggered: boolean;
  reason?:
    | 'not_privileged'
    | 'already_ran_for_session'
    | 'no_enabled_bots'
    | 'no_recent_articles'
    | 'error';
  scannedCount: number;
  issuesCount: number;
  topWarningsInsertedCount: number;
  scannedSlugs: string[];
  results: BotScanResult[];
}

export function isPrivilegedAdminOrBureaucrat(user?: UserSession | null): boolean {
  if (!user || user.isBanned) return false;
  const role = (user.role || '').toLowerCase();
  if (role === 'bureaucrat' || role === 'sysop') {
    return true;
  }
  return hasBureaucratPrivileges(user, user.email);
}

function getArticleRecencyMs(article: Article): number {
  const createdMs = article.createdAt ? new Date(article.createdAt).getTime() : 0;
  const updatedMs = article.updatedAt ? new Date(article.updatedAt).getTime() : 0;
  return Math.max(
    Number.isNaN(createdMs) ? 0 : createdMs,
    Number.isNaN(updatedMs) ? 0 : updatedMs
  );
}

/**
 * Seleciona e ordena os artigos mais recentes postados no namespace principal (0)
 * para execução automática da varredura de bots.
 */
export function selectRecentPostedArticlesForBotRoutine(
  articles: Article[],
  options: { recentHours?: number; limit?: number; nowMs?: number } = {}
): Article[] {
  const recentHours = options.recentHours ?? 72;
  const limit = Math.max(1, options.limit ?? 20);
  const nowMs = options.nowMs ?? Date.now();

  const mainNamespaceArticles = (articles || []).filter(
    a => (typeof a.namespace === 'number' ? a.namespace : 0) === 0
  );

  const sortedNewestFirst = [...mainNamespaceArticles].sort(
    (a, b) => getArticleRecencyMs(b) - getArticleRecencyMs(a)
  );

  if (sortedNewestFirst.length === 0) {
    return [];
  }

  const cutoffMs = nowMs - recentHours * 60 * 60 * 1000;
  const withinWindow = sortedNewestFirst.filter(a => getArticleRecencyMs(a) >= cutoffMs);

  if (withinWindow.length > 0) {
    return withinWindow.slice(0, limit);
  }

  // Fallback seguro caso os artigos mais recentes tenham sido postados antes da janela
  return sortedNewestFirst.slice(0, Math.min(limit, 10));
}

function hasSessionFlag(userId: string): boolean {
  if (completedUids.has(userId)) return true;
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    return Boolean(window.sessionStorage.getItem(`${SESSION_STORAGE_PREFIX}${userId}`));
  } catch {
    return false;
  }
}

function setSessionFlag(userId: string): void {
  completedUids.add(userId);
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(
      `${SESSION_STORAGE_PREFIX}${userId}`,
      new Date().toISOString()
    );
  } catch {
    // Ignore storage quota / disabled storage errors
  }
}

/**
 * Limpa a trava de sessão para permitir nova execução automática no próximo login.
 */
export function clearAutoBotLoginState(userId?: string): void {
  if (userId) {
    completedUids.delete(userId);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.removeItem(`${SESSION_STORAGE_PREFIX}${userId}`);
      } catch {
        // Ignore
      }
    }
    return;
  }

  completedUids.clear();
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(SESSION_STORAGE_PREFIX)) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        window.sessionStorage.removeItem(k);
      }
    } catch {
      // Ignore
    }
  }
}

export interface AutoBotLoginDeps {
  getBotConfigs?: () => Promise<Array<{ id: BotAgentId; enabled: boolean }>>;
  getArticles?: (namespace?: number) => Promise<Article[]>;
  runBotScan?: (articles: Article[], conditions?: BotScanCondition) => Promise<BotScanResult[]>;
  recordLog?: (log: {
    botId: BotAgentId;
    botName: string;
    action: string;
    severity: 'info' | 'warning' | 'critical';
    summary: string;
    metadata?: Record<string, any>;
  }) => Promise<any>;
}

/**
 * Executa automaticamente a rotina manual dos bots sobre os artigos recentes postados
 * sempre que um Administrador (sysop) ou Burocrata (bureaucrat) realiza login.
 */
export async function runAutoBotRoutineOnAdminLogin(
  user?: UserSession | null,
  options: {
    force?: boolean;
    recentHours?: number;
    limit?: number;
    nowMs?: number;
    deps?: AutoBotLoginDeps;
  } = {}
): Promise<AutoBotLoginRoutineResult> {
  if (!isPrivilegedAdminOrBureaucrat(user) || !user) {
    return {
      triggered: false,
      reason: 'not_privileged',
      scannedCount: 0,
      issuesCount: 0,
      topWarningsInsertedCount: 0,
      scannedSlugs: [],
      results: [],
    };
  }

  const userId = user.id;
  if (inFlightUids.has(userId) || (!options.force && hasSessionFlag(userId))) {
    return {
      triggered: false,
      reason: 'already_ran_for_session',
      scannedCount: 0,
      issuesCount: 0,
      topWarningsInsertedCount: 0,
      scannedSlugs: [],
      results: [],
    };
  }

  inFlightUids.add(userId);

  const getBotConfigs = options.deps?.getBotConfigs || (() => api.getBotConfigs());
  const getArticles = options.deps?.getArticles || ((ns?: number) => api.getArticles(ns));
  const runBotScan =
    options.deps?.runBotScan ||
    ((articles: Article[], conditions?: BotScanCondition) => api.runBotScan(articles, conditions));
  const recordLog =
    options.deps?.recordLog || (entry => botAgentService.recordActivityLog(entry));

  try {
    const configs = await getBotConfigs();
    const enabledBotIds = configs.filter(c => c.enabled).map(c => c.id);

    if (enabledBotIds.length === 0) {
      setSessionFlag(userId);
      return {
        triggered: false,
        reason: 'no_enabled_bots',
        scannedCount: 0,
        issuesCount: 0,
        topWarningsInsertedCount: 0,
        scannedSlugs: [],
        results: [],
      };
    }

    const allArticles = await getArticles(0);
    const recentTargets = selectRecentPostedArticlesForBotRoutine(allArticles, {
      recentHours: options.recentHours,
      limit: options.limit,
      nowMs: options.nowMs,
    });

    if (recentTargets.length === 0) {
      setSessionFlag(userId);
      return {
        triggered: true,
        reason: 'no_recent_articles',
        scannedCount: 0,
        issuesCount: 0,
        topWarningsInsertedCount: 0,
        scannedSlugs: [],
        results: [],
      };
    }

    const results = await runBotScan(recentTargets, {
      namespace: 0,
      selectedBots: enabledBotIds,
      limit: recentTargets.length,
      autoInsertTopWarnings: true,
    });

    const topWarningsInsertedCount = new Set(
      results.filter(r => r.warningInsertedAtTop).map(r => r.articleSlug)
    ).size;

    await recordLog({
      botId: 'quality_bot',
      botName: 'Rotina Automática de Login',
      action: 'AUTO_LOGIN_SCAN_COMPLETE',
      severity: results.some(r => r.severity === 'critical') ? 'warning' : 'info',
      summary: `Varredura automática no login de ${user.username} (${user.role}): ${recentTargets.length} artigo(s) recente(s) analisado(s), ${results.length} apontamento(s) e ${topWarningsInsertedCount} aviso(s) inserido(s).`,
      metadata: {
        triggeredByUid: user.id,
        triggeredByUsername: user.username,
        triggeredByRole: user.role,
        scannedSlugs: recentTargets.map(a => a.slug),
        enabledBotIds,
        issuesCount: results.length,
        topWarningsInsertedCount,
      },
    }).catch(() => {});

    setSessionFlag(userId);

    return {
      triggered: true,
      scannedCount: recentTargets.length,
      issuesCount: results.length,
      topWarningsInsertedCount,
      scannedSlugs: recentTargets.map(a => a.slug),
      results,
    };
  } catch (err) {
    console.warn('Notice: Automatic login bot scan encountered an error:', err);
    return {
      triggered: false,
      reason: 'error',
      scannedCount: 0,
      issuesCount: 0,
      topWarningsInsertedCount: 0,
      scannedSlugs: [],
      results: [],
    };
  } finally {
    inFlightUids.delete(userId);
  }
}

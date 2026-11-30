import { SiteNotice, SiteNoticeSeverity } from '../types';

export const DISMISSED_SITE_NOTICES_STORAGE_KEY = 'notmediawiki_dismissed_sitenotices';
export const SITE_NOTICES_UPDATED_EVENT = 'notmediawiki:site-notices-updated';

export type SiteNoticeScheduleState = 'active' | 'inactive' | 'scheduled' | 'expired';

export const SITE_NOTICE_SEVERITY_META: Record<
  SiteNoticeSeverity,
  {
    label: string;
    shortLabel: string;
  }
> = {
  info: { label: 'Informativo', shortLabel: 'Info' },
  warning: { label: 'Alerta Comunitário', shortLabel: 'Alerta' },
  critical: { label: 'Aviso Crítico / Manutenção', shortLabel: 'Crítico' },
  success: { label: 'Comunicado Positivo', shortLabel: 'Destaque' },
};

/**
 * Validates and sanitizes an optional SiteNotice link URL.
 * Allows only http://, https://, or internal wiki hash routes (#/...).
 * Rejects dangerous protocols such as javascript:, data:, vbscript:, etc.
 */
export function sanitizeSiteNoticeUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (/^#\/.+/.test(trimmed)) {
    return trimmed.slice(0, 500);
  }

  if (/^https?:\/\/\S+/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return trimmed.slice(0, 500);
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function isSiteNoticeInternalHashUrl(url?: string | null): boolean {
  return Boolean(url && /^#\/.+/.test(url.trim()));
}

export function getSiteNoticeScheduleState(
  notice: Pick<SiteNotice, 'enabled' | 'startsAt' | 'endsAt'>,
  now: Date = new Date()
): SiteNoticeScheduleState {
  if (!notice.enabled) return 'inactive';

  const nowMs = now.getTime();
  if (notice.startsAt) {
    const startMs = Date.parse(notice.startsAt);
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return 'scheduled';
    }
  }

  if (notice.endsAt) {
    const endMs = Date.parse(notice.endsAt);
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return 'expired';
    }
  }

  return 'active';
}

export function isSiteNoticeCurrentlyActive(
  notice: Pick<SiteNotice, 'enabled' | 'startsAt' | 'endsAt'>,
  now: Date = new Date()
): boolean {
  return getSiteNoticeScheduleState(notice, now) === 'active';
}

export function sortSiteNotices(notices: SiteNotice[]): SiteNotice[] {
  return [...notices].sort((a, b) => {
    const priorityDiff = (Number(b.priority) || 0) - (Number(a.priority) || 0);
    if (priorityDiff !== 0) return priorityDiff;
    const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0;
    const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0;
    return timeB - timeA;
  });
}

export function getSiteNoticeDismissKey(notice: Pick<SiteNotice, 'id' | 'updatedAt'>): string {
  return `${notice.id}::${notice.updatedAt || ''}`;
}

export function readDismissedSiteNoticeKeys(): string[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DISMISSED_SITE_NOTICES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export function addDismissedSiteNoticeKey(key: string): string[] {
  const existing = readDismissedSiteNoticeKeys();
  const next = existing.includes(key) ? existing : [...existing.slice(-49), key];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DISMISSED_SITE_NOTICES_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export function buildValidSiteNoticeId(rawId?: string): string {
  const candidate = (rawId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (candidate && candidate.length <= 128) return candidate;
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `notice_${stamp}_${rand}`;
}

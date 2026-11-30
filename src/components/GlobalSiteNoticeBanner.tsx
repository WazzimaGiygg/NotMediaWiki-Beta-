import React, { useEffect, useMemo, useState } from 'react';
import {
  Info,
  AlertTriangle,
  OctagonAlert,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  X,
} from 'lucide-react';
import { SiteNotice, SiteNoticeSeverity } from '../types';
import { api } from '../api';
import { wrapExternalUrl } from '../utils/urlHelper';
import {
  SITE_NOTICE_SEVERITY_META,
  SITE_NOTICES_UPDATED_EVENT,
  addDismissedSiteNoticeKey,
  getSiteNoticeDismissKey,
  isSiteNoticeCurrentlyActive,
  isSiteNoticeInternalHashUrl,
  readDismissedSiteNoticeKeys,
  sanitizeSiteNoticeUrl,
  sortSiteNotices,
} from '../utils/siteNotice';

interface GlobalSiteNoticeBannerProps {
  /** Optional list used for live admin preview mode without subscribing to Firestore */
  previewNotices?: SiteNotice[];
  /** Optional click callback for internal hash routes like #/wiki/Slug */
  onNavigateHash?: (hashUrl: string) => void;
}

const SEVERITY_STYLES: Record<
  SiteNoticeSeverity,
  {
    container: string;
    label: string;
    title: string;
    message: string;
    link: string;
    dismiss: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  info: {
    container:
      'bg-sky-50/90 dark:bg-sky-950/60 border-b border-sky-200 dark:border-sky-800/80 text-sky-950 dark:text-sky-100',
    label: 'text-sky-700 dark:text-sky-300',
    title: 'text-slate-900 dark:text-slate-50',
    message: 'text-slate-700 dark:text-slate-200',
    link: 'text-sky-700 hover:text-sky-900 dark:text-sky-300 dark:hover:text-sky-100',
    dismiss: 'text-sky-700 hover:bg-sky-100 dark:text-sky-300 dark:hover:bg-sky-900/70',
    Icon: Info,
  },
  warning: {
    container:
      'bg-amber-50/90 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/80 text-amber-950 dark:text-amber-100',
    label: 'text-amber-800 dark:text-amber-300',
    title: 'text-slate-900 dark:text-slate-50',
    message: 'text-slate-800 dark:text-slate-200',
    link: 'text-amber-800 hover:text-amber-950 dark:text-amber-300 dark:hover:text-amber-100',
    dismiss: 'text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/70',
    Icon: AlertTriangle,
  },
  critical: {
    container:
      'bg-rose-50/95 dark:bg-rose-950/70 border-b border-rose-200 dark:border-rose-800/80 text-rose-950 dark:text-rose-100',
    label: 'text-rose-700 dark:text-rose-300',
    title: 'text-slate-950 dark:text-white',
    message: 'text-slate-800 dark:text-rose-100',
    link: 'text-rose-700 hover:text-rose-950 dark:text-rose-300 dark:hover:text-white',
    dismiss: 'text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/70',
    Icon: OctagonAlert,
  },
  success: {
    container:
      'bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-800/80 text-emerald-950 dark:text-emerald-100',
    label: 'text-emerald-800 dark:text-emerald-300',
    title: 'text-slate-900 dark:text-slate-50',
    message: 'text-slate-700 dark:text-slate-200',
    link: 'text-emerald-800 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-emerald-100',
    dismiss: 'text-emerald-800 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/70',
    Icon: CheckCircle2,
  },
};

export const GlobalSiteNoticeBanner: React.FC<GlobalSiteNoticeBannerProps> = ({
  previewNotices,
  onNavigateHash,
}) => {
  const isPreviewMode = Array.isArray(previewNotices);
  const [notices, setNotices] = useState<SiteNotice[]>(() => previewNotices || []);
  const [dismissedKeys, setDismissedKeys] = useState<string[]>(() =>
    isPreviewMode ? [] : readDismissedSiteNoticeKeys()
  );

  useEffect(() => {
    if (isPreviewMode) {
      setNotices(previewNotices || []);
      return;
    }

    let mounted = true;

    const loadInitial = () => {
      api
        .getSiteNotices(false)
        .then(list => {
          if (mounted && Array.isArray(list)) {
            setNotices(sortSiteNotices(list));
          }
        })
        .catch(() => {});
    };

    loadInitial();

    let unsub: (() => void) | undefined;
    try {
      unsub = api.subscribeSiteNotices(
        cloudList => {
          if (mounted && Array.isArray(cloudList)) {
            setNotices(sortSiteNotices(cloudList));
          }
        },
        () => {}
      );
    } catch {
      // Non-fatal in offline/mocked environments
    }

    const handleLocalUpdate = () => {
      loadInitial();
    };
    window.addEventListener(SITE_NOTICES_UPDATED_EVENT, handleLocalUpdate);

    return () => {
      mounted = false;
      window.removeEventListener(SITE_NOTICES_UPDATED_EVENT, handleLocalUpdate);
      if (typeof unsub === 'function') {
        try {
          unsub();
        } catch {
          // Ignore unsubscribe errors
        }
      }
    };
  }, [isPreviewMode, previewNotices]);

  const activeNotices = useMemo(() => {
    const now = new Date();
    return sortSiteNotices(notices).filter(notice => {
      if (!isPreviewMode && !isSiteNoticeCurrentlyActive(notice, now)) {
        return false;
      }
      if (!isPreviewMode && notice.dismissible) {
        const key = getSiteNoticeDismissKey(notice);
        if (dismissedKeys.includes(key)) {
          return false;
        }
      }
      return true;
    });
  }, [notices, dismissedKeys, isPreviewMode]);

  if (activeNotices.length === 0) {
    return null;
  }

  const handleDismiss = (notice: SiteNotice) => {
    if (isPreviewMode) return;
    const key = getSiteNoticeDismissKey(notice);
    setDismissedKeys(addDismissedSiteNoticeKey(key));
  };

  return (
    <aside
      data-testid="global-sitenotice-region"
      role="region"
      aria-label="Avisos globais da enciclopédia"
      className="w-full no-print print:hidden"
    >
      {activeNotices.map(notice => {
        const style = SEVERITY_STYLES[notice.severity] || SEVERITY_STYLES.info;
        const Icon = style.Icon;
        const meta = SITE_NOTICE_SEVERITY_META[notice.severity] || SITE_NOTICE_SEVERITY_META.info;
        const safeUrl = sanitizeSiteNoticeUrl(notice.linkUrl);
        const isInternal = isSiteNoticeInternalHashUrl(safeUrl);

        return (
          <div
            key={notice.id}
            data-testid={`sitenotice-banner-${notice.id}`}
            role={notice.severity === 'critical' ? 'alert' : 'status'}
            className={`${style.container} transition-colors`}
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${style.label}`} aria-hidden="true" />
                <div className="min-w-0 flex-1 text-xs leading-relaxed">
                  <span className={`font-semibold uppercase tracking-wider text-[11px] mr-1.5 ${style.label}`}>
                    {meta.shortLabel}
                  </span>
                  <span aria-hidden="true" className="text-slate-400 dark:text-slate-500 mr-1.5">
                    ·
                  </span>
                  <strong className={`font-semibold mr-1.5 ${style.title}`}>
                    {notice.title}
                  </strong>
                  <span className={style.message}>{notice.message}</span>

                  {safeUrl && (
                    <span className="inline-flex items-center ml-2">
                      {isInternal ? (
                        <a
                          href={safeUrl}
                          onClick={e => {
                            if (onNavigateHash) {
                              e.preventDefault();
                              onNavigateHash(safeUrl);
                            }
                          }}
                          className={`inline-flex items-center gap-1 font-semibold underline underline-offset-2 ${style.link}`}
                        >
                          <span>{notice.linkLabel || 'Saiba mais'}</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <a
                          href={wrapExternalUrl(safeUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 font-semibold underline underline-offset-2 ${style.link}`}
                        >
                          <span>{notice.linkLabel || 'Acessar link'}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </span>
                  )}
                </div>
              </div>

              {notice.dismissible && !isPreviewMode && (
                <button
                  type="button"
                  onClick={() => handleDismiss(notice)}
                  aria-label={`Dispensar aviso global: ${notice.title}`}
                  title="Dispensar aviso"
                  className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${style.dismiss}`}
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </aside>
  );
};

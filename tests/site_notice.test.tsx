import fs from 'fs';
import path from 'path';
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SiteNotice, UserSession } from '../src/types';
import {
  getSiteNoticeDismissKey,
  getSiteNoticeScheduleState,
  isSiteNoticeCurrentlyActive,
  sanitizeSiteNoticeUrl,
  sortSiteNotices,
} from '../src/utils/siteNotice';
import { GlobalSiteNoticeBanner } from '../src/components/GlobalSiteNoticeBanner';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { ExtensionsProvider } from '../src/context/ExtensionsContext';

describe('Global SiteNotice (Avisos Globais) utilities, banner, and DevAdminDashboard section', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes URLs to allow only http(s) and internal wiki hash routes', () => {
    expect(sanitizeSiteNoticeUrl('https://wazzimagiygg.com/avisos')).toBe('https://wazzimagiygg.com/avisos');
    expect(sanitizeSiteNoticeUrl('http://localhost:3000/#/wiki/MediaWiki')).toBe('http://localhost:3000/#/wiki/MediaWiki');
    expect(sanitizeSiteNoticeUrl('#/wiki/MediaWiki')).toBe('#/wiki/MediaWiki');
    expect(sanitizeSiteNoticeUrl('#/mudancas-recentes')).toBe('#/mudancas-recentes');

    expect(sanitizeSiteNoticeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeSiteNoticeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeSiteNoticeUrl('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeSiteNoticeUrl('')).toBeNull();
    expect(sanitizeSiteNoticeUrl(undefined)).toBeNull();
  });

  it('computes schedule states (active, inactive, scheduled, expired) accurately', () => {
    const now = new Date('2026-11-30T12:00:00.000Z');

    expect(
      getSiteNoticeScheduleState(
        { enabled: false },
        now
      )
    ).toBe('inactive');

    expect(
      getSiteNoticeScheduleState(
        { enabled: true, startsAt: '2026-12-01T00:00:00.000Z' },
        now
      )
    ).toBe('scheduled');

    expect(
      getSiteNoticeScheduleState(
        { enabled: true, endsAt: '2026-11-29T23:59:59.000Z' },
        now
      )
    ).toBe('expired');

    expect(
      isSiteNoticeCurrentlyActive(
        {
          enabled: true,
          startsAt: '2026-11-30T08:00:00.000Z',
          endsAt: '2026-11-30T18:00:00.000Z',
        },
        now
      )
    ).toBe(true);
  });

  it('sorts notices by priority descending then updatedAt descending', () => {
    const list: SiteNotice[] = [
      {
        id: 'n1',
        title: 'Low',
        message: 'Low priority',
        severity: 'info',
        enabled: true,
        dismissible: true,
        priority: 50,
        updatedBy: 'Admin',
        updatedByUid: 'u1',
        createdAt: '2026-11-30T10:00:00.000Z',
        updatedAt: '2026-11-30T10:00:00.000Z',
      },
      {
        id: 'n2',
        title: 'High Older',
        message: 'High priority older',
        severity: 'warning',
        enabled: true,
        dismissible: true,
        priority: 200,
        updatedBy: 'Admin',
        updatedByUid: 'u1',
        createdAt: '2026-11-30T09:00:00.000Z',
        updatedAt: '2026-11-30T09:00:00.000Z',
      },
      {
        id: 'n3',
        title: 'High Newer',
        message: 'High priority newer',
        severity: 'critical',
        enabled: true,
        dismissible: false,
        priority: 200,
        updatedBy: 'Admin',
        updatedByUid: 'u1',
        createdAt: '2026-11-30T11:00:00.000Z',
        updatedAt: '2026-11-30T11:00:00.000Z',
      },
    ];

    const sorted = sortSiteNotices(list);
    expect(sorted.map(n => n.id)).toEqual(['n3', 'n2', 'n1']);
  });

  it('generates distinct dismiss keys when a notice is updated', () => {
    const k1 = getSiteNoticeDismissKey({ id: 'n1', updatedAt: '2026-11-30T10:00:00.000Z' });
    const k2 = getSiteNoticeDismissKey({ id: 'n1', updatedAt: '2026-11-30T11:00:00.000Z' });
    expect(k1).not.toBe(k2);
  });

  it('renders active SiteNotice banners in priority order with safe links and explicit labels', () => {
    const notices: SiteNotice[] = [
      {
        id: 'notice_info',
        title: 'Eleição de Burocratas',
        message: 'Votação aberta até sexta-feira.',
        severity: 'info',
        enabled: true,
        dismissible: true,
        linkLabel: 'Participar agora',
        linkUrl: '#/wiki/MediaWiki',
        priority: 100,
        updatedBy: 'Pedro',
        updatedByUid: 'uid1',
        createdAt: '2026-11-30T10:00:00.000Z',
        updatedAt: '2026-11-30T10:00:00.000Z',
      },
      {
        id: 'notice_crit',
        title: 'Manutenção Emergencial',
        message: 'Janela de banco de dados às 23h.',
        severity: 'critical',
        enabled: true,
        dismissible: false,
        linkLabel: 'Ignorar link perigoso',
        linkUrl: 'javascript:alert(1)',
        priority: 500,
        updatedBy: 'Pedro',
        updatedByUid: 'uid1',
        createdAt: '2026-11-30T10:00:00.000Z',
        updatedAt: '2026-11-30T10:00:00.000Z',
      },
    ];

    const html = renderToStaticMarkup(<GlobalSiteNoticeBanner previewNotices={notices} />);
    expect(html).toContain('data-testid="global-sitenotice-region"');
    expect(html).toContain('Manutenção Emergencial');
    expect(html).toContain('Eleição de Burocratas');
    expect(html).toContain('#/wiki/MediaWiki');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html.indexOf('Manutenção Emergencial')).toBeLessThan(html.indexOf('Eleição de Burocratas'));
  });

  it('renders the new Avisos Globais (SiteNotice) configuration section in DevAdminDashboard', () => {
    const bureaucratUser: UserSession = {
      id: 'uid-bureaucrat',
      username: 'PedroBurocrata',
      role: 'bureaucrat',
      editCount: 42,
      avatar: 'PB',
      email: 'pedrohenriquecardonaperes@gmail.com',
    };

    const html = renderToStaticMarkup(
      <ExtensionsProvider currentUser={bureaucratUser}>
        <DevAdminDashboard
          activeArticleSlug="MediaWiki"
          currentUser={bureaucratUser}
          onNavigateArticle={vi.fn()}
          onBackToReader={vi.fn()}
          initialTab="site_notice"
        />
      </ExtensionsProvider>
    );

    expect(html).toContain('Avisos Globais (SiteNotice)');
    expect(html).toContain('data-testid="sitenotices-manager"');
    expect(html).toContain('Novo Aviso Global');
    expect(html).toContain('/site_notices');
  });

  it('mounts GlobalSiteNoticeBanner at top-level App shell for all wiki pages and maps #/sitenotice route', () => {
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toContain("import { GlobalSiteNoticeBanner } from './components/GlobalSiteNoticeBanner'");
    expect(appSource).toContain('<GlobalSiteNoticeBanner');
    expect(appSource).toContain("hash === '#/sitenotice'");
    expect(appSource).toContain("setAdminSubTab('site_notice')");
  });
});

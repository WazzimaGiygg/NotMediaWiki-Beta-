import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  NMW_2026_12_31_SOURCE_PDF,
  WIKI_UPDATE_SOURCE_PDFS,
  getUpdatesByGroup,
  getWikiUpdateRecord,
  getWikiUpdateSourcePdf,
} from '../src/data/updateRegistry';
import { UpdatesReportModal } from '../src/components/UpdateIdBadge';
import { createExpressApp } from '../server/app';
import {
  SECURITY_HEADERS_PROFILE,
  isNoStoreSensitivePath,
} from '../server/middleware/securityHeaders';

describe('NMW Updates (relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf)', () => {
  it('registers all 4 NMW.1F.C.* IDs linked to the 31/12/2026 PDF and reference repositories', () => {
    const batch = getUpdatesByGroup('NMW').filter(u => u.sourcePdf === NMW_2026_12_31_SOURCE_PDF);
    expect(batch.map(u => u.id)).toEqual([
      'NMW.1F.C.1144.7EA',
      'NMW.1F.C.114357.7EA',
      'NMW.1F.C.1143.7EA',
      'NMW.1F.C.1142.7EA',
    ]);

    expect(NMW_2026_12_31_SOURCE_PDF).toBe(
      '/assets/aistudio/relatorio-updates-2026-12-31_notmediawiki_3b4d2f72.pdf'
    );
    expect(fs.existsSync(path.resolve(process.cwd(), `public${NMW_2026_12_31_SOURCE_PDF}`))).toBe(true);

    expect(getWikiUpdateSourcePdf('NMW.1F.C.1144.7EA')).toBe(NMW_2026_12_31_SOURCE_PDF);
    expect(getWikiUpdateRecord('NMW.1F.C.1144.7EA').referenceUrl).toBe(
      'https://github.com/helmetjs/helmet'
    );
    expect(getWikiUpdateRecord('NMW.1F.C.114357.7EA').referenceUrl).toBe(
      'https://github.com/GoogleChrome/lighthouse-ci/'
    );
    expect(getWikiUpdateRecord('NMW.1F.C.1143.7EA').referenceUrl).toBe(
      'https://github.com/vitest-dev/vitest'
    );
    expect(getWikiUpdateRecord('NMW.1F.C.1142.7EA').referenceUrl).toBe(
      'https://github.com/microsoft/playwright'
    );

    const uniquePdfIds = new Set(WIKI_UPDATE_SOURCE_PDFS.map(p => p.id));
    expect(uniquePdfIds.size).toBe(WIKI_UPDATE_SOURCE_PDFS.length);
  });

  it('NMW.1F.C.1144.7EA — applies hardened Helmet headers and no-store on sensitive API paths', async () => {
    expect(SECURITY_HEADERS_PROFILE.updateId).toBe('NMW.1F.C.1144.7EA');
    expect(isNoStoreSensitivePath('/api/v1/auth/me')).toBe(true);
    expect(isNoStoreSensitivePath('/api/v1/security/memory-guard')).toBe(true);
    expect(isNoStoreSensitivePath('/api/v1/content/articles')).toBe(false);

    const app = createExpressApp();
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    try {
      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      expect(healthRes.headers.get('x-frame-options')).toBeNull();
      expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(healthRes.headers.get('x-dns-prefetch-control')).toBe('off');
      expect(healthRes.headers.get('x-download-options')).toBe('noopen');
      expect(healthRes.headers.get('origin-agent-cluster')).toBe('?1');
      expect(healthRes.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(healthRes.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
      expect(healthRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(healthRes.headers.get('strict-transport-security')).toContain('max-age=31536000');
      expect(healthRes.headers.get('permissions-policy')).toBe(
        'camera=(self), microphone=(self), geolocation=(), payment=()'
      );
      expect(healthRes.headers.get('content-security-policy') || '').toContain(
        "frame-ancestors 'self'"
      );

      const authRes = await fetch(`http://127.0.0.1:${port}/api/v1/auth/me`);
      expect(authRes.headers.get('cache-control')).toContain('no-store');
      expect(authRes.headers.get('pragma')).toBe('no-cache');

      const securityRes = await fetch(`http://127.0.0.1:${port}/api/v1/security/memory-guard`);
      expect(securityRes.headers.get('cache-control')).toContain('no-store');
    } finally {
      server.close();
    }
  });

  it('NMW.1F.C.114357.7EA, NMW.1F.C.1143.7EA & NMW.1F.C.1142.7EA — ships valid Lighthouse CI, Vitest, and Playwright configs/scripts', () => {
    const lhciPath = path.resolve(process.cwd(), 'lighthouserc.json');
    expect(fs.existsSync(lhciPath)).toBe(true);
    const lhci = JSON.parse(fs.readFileSync(lhciPath, 'utf8'));
    expect(lhci.ci?.assert?.assertions).toBeDefined();

    for (const rel of [
      'scripts/lighthouse-budget-check.mjs',
      'vitest.config.ts',
      'playwright.config.mjs',
      'e2e/smoke.spec.mjs',
      'scripts/e2e-smoke-check.mjs',
    ]) {
      expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true);
    }

    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    expect(pkg.scripts['test:watch']).toBe('vitest');
    expect(pkg.scripts['test:e2e']).toBe('playwright test');
    expect(pkg.scripts['test:smoke']).toBe('node scripts/e2e-smoke-check.mjs');
    expect(pkg.scripts['audit:lighthouse']).toBe('node scripts/lighthouse-budget-check.mjs');
  });

  it('renders UpdatesReportModal with PDF NMW 31/12 button, inline viewer, and repository links', () => {
    const tableHtml = renderToStaticMarkup(<UpdatesReportModal isOpen onClose={() => {}} />);
    expect(tableHtml).toContain('PDF NMW 31/12');
    expect(tableHtml).toContain('PDF NMW 30/12');
    expect(tableHtml).toContain('PDF GEW 25/12');
    expect(tableHtml).toContain('NMW.1F.C.1144.7EA');
    expect(tableHtml).toContain('NMW.1F.C.114357.7EA');
    expect(tableHtml).toContain('NMW.1F.C.1143.7EA');
    expect(tableHtml).toContain('NMW.1F.C.1142.7EA');
    expect(tableHtml).toContain('https://github.com/helmetjs/helmet');
    expect(tableHtml).toContain('https://github.com/GoogleChrome/lighthouse-ci/');
    expect(tableHtml).toContain('https://github.com/vitest-dev/vitest');
    expect(tableHtml).toContain('https://github.com/microsoft/playwright');
    expect(tableHtml).toContain('Repositório de referência');

    const viewerHtml = renderToStaticMarkup(
      <UpdatesReportModal isOpen onClose={() => {}} initialPdfId="NMW-2026-12-31" />
    );
    expect(viewerHtml).toContain('updates-pdf-viewer');
    expect(viewerHtml).toContain(NMW_2026_12_31_SOURCE_PDF);
  });
});

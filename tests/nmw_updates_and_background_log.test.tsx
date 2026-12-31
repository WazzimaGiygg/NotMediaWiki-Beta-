import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  NMW_UPDATES_SOURCE_PDF,
  WIKI_UPDATES_REGISTRY,
  WIKI_UPDATES_SOURCE_PDF,
  getUpdatesByGroup,
  getWikiUpdateSourcePdf,
} from '../src/data/updateRegistry';
import {
  buildBackgroundLogFilename,
  clearBackgroundLogs,
  formatBackgroundLogsAsTxt,
  getBackgroundLogs,
  logBackgroundEvent,
  sanitizeLogUrl,
  sanitizeLogValue,
} from '../src/services/backgroundLogService';
import { UpdateIdBadge, UpdatesReportModal } from '../src/components/UpdateIdBadge';
import { BackgroundLogModal } from '../src/components/BackgroundLogModal';

describe('NMW Updates (relatorio-updates-2026-12-30notmediawiki_95382b84.pdf)', () => {
  beforeEach(() => {
    clearBackgroundLogs();
  });

  it('NMW.1E.C.134024.7EA — links every update to its exact origin PDF and renders embedded PDF viewer', () => {
    const nmwUpdates = getUpdatesByGroup('NMW').filter(u => u.sourcePdf === NMW_UPDATES_SOURCE_PDF);
    expect(nmwUpdates.map(u => u.id)).toEqual([
      'NMW.1E.C.134024.7EA',
      'NMW.1E.C.134014.7EA',
      'NMW.1E.C.1340.7EA',
      'NMW.1E.C.1339.7EA',
    ]);

    expect(NMW_UPDATES_SOURCE_PDF).toBe(
      '/assets/aistudio/relatorio-updates-2026-12-30notmediawiki_95382b84.pdf'
    );
    expect(fs.existsSync(path.resolve(process.cwd(), `public${NMW_UPDATES_SOURCE_PDF}`))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), `public${WIKI_UPDATES_SOURCE_PDF}`))).toBe(true);

    expect(getWikiUpdateSourcePdf('NMW.1E.C.134024.7EA')).toBe(NMW_UPDATES_SOURCE_PDF);
    expect(getWikiUpdateSourcePdf('NMW.1E.C.1339.7EA')).toBe(NMW_UPDATES_SOURCE_PDF);
    expect(getWikiUpdateSourcePdf('GEW.19.C.1324.7EA')).toBe(WIKI_UPDATES_SOURCE_PDF);

    const tableHtml = renderToStaticMarkup(
      <UpdatesReportModal isOpen onClose={() => {}} onOpenBackgroundLog={() => {}} />
    );
    expect(tableHtml).toContain('NMW.1E.C.134024.7EA');
    expect(tableHtml).toContain('NMW.1E.C.134014.7EA');
    expect(tableHtml).toContain('NMW.1E.C.1340.7EA');
    expect(tableHtml).toContain('NMW.1E.C.1339.7EA');
    expect(tableHtml).toContain('Ver PDF de origem');
    expect(tableHtml).toContain(NMW_UPDATES_SOURCE_PDF);
    expect(tableHtml).toContain(WIKI_UPDATES_SOURCE_PDF);
    expect(tableHtml).toContain('Log de Fundo');

    const viewerHtml = renderToStaticMarkup(
      <UpdatesReportModal isOpen onClose={() => {}} initialPdfId="NMW-2026-12-30" />
    );
    expect(viewerHtml).toContain('updates-pdf-viewer');
    expect(viewerHtml).toContain('<iframe');
    expect(viewerHtml).toContain(NMW_UPDATES_SOURCE_PDF);
    expect(viewerHtml).toContain('Voltar à tabela');
  });

  it('NMW.1E.C.134014.7EA — displays linked resources alongside their Update ID', () => {
    const badgeHtml = renderToStaticMarkup(
      <UpdateIdBadge updateId="NMW.1E.C.134014.7EA" compact resource="UpdateIdBadge" />
    );
    expect(badgeHtml).toContain('NMW.1E.C.134014.7EA');
    expect(badgeHtml).toContain('UpdateIdBadge');
    expect(badgeHtml).toContain('data-update-resource="UpdateIdBadge"');
    expect(badgeHtml).toContain(`data-source-pdf="${NMW_UPDATES_SOURCE_PDF}"`);

    const countBadgeHtml = renderToStaticMarkup(
      <UpdateIdBadge updateId="GEW.19.C.1324.7EA" showResources />
    );
    expect(countBadgeHtml).toContain('rec.');

    const modalHtml = renderToStaticMarkup(<UpdatesReportModal isOpen onClose={() => {}} />);
    expect(modalHtml).toContain('Recursos vinculados');
    expect(modalHtml).toContain('src/services/backgroundLogService.ts');
    expect(modalHtml).toContain('src/components/BackgroundLogModal.tsx');
    for (const rec of WIKI_UPDATES_REGISTRY) {
      expect(modalHtml).toContain(rec.id);
    }
  });

  it('NMW.1E.C.1339.7EA & NMW.1E.C.1340.7EA — records sanitized background logs, renders modal, and formats .txt export', () => {
    const sanitized = sanitizeLogValue({
      username: 'Alice',
      password: 'super-secret-password',
      apiKey: 'AIza123',
      nested: { token: 'bearer-xyz', ok: true },
    }) as Record<string, unknown>;

    expect(sanitized.username).toBe('Alice');
    expect(sanitized.password).toBe('[REDIGIDO]');
    expect(sanitized.apiKey).toBe('[REDIGIDO]');
    expect((sanitized.nested as Record<string, unknown>).token).toBe('[REDIGIDO]');
    expect((sanitized.nested as Record<string, unknown>).ok).toBe(true);
    expect(sanitizeLogUrl('/api/v1/test?token=secret123&page=1')).toContain('token=%5BREDIGIDO%5D');

    logBackgroundEvent({
      level: 'action',
      category: 'editor',
      action: 'salvar_rascunho',
      message: 'Rascunho salvo com sucesso no editor.',
      details: { slug: 'Brasil', length: 420, apiToken: 'must-redact' },
    });

    const entries = getBackgroundLogs();
    expect(entries.length).toBeGreaterThanOrEqual(2);
    const savedEntry = entries.find(e => e.action === 'salvar_rascunho');
    expect(savedEntry).toBeDefined();
    expect(savedEntry?.details?.slug).toBe('Brasil');
    expect(savedEntry?.details?.apiToken).toBe('[REDIGIDO]');

    const txt = formatBackgroundLogsAsTxt(entries);
    expect(txt).toContain('NOTMEDIAWIKI — LOG DE FUNDO DE ATIVIDADES E DIAGNÓSTICO');
    expect(txt).toContain('NMW.1E.C.1339.7EA');
    expect(txt).toContain('NMW.1E.C.1340.7EA');
    expect(txt).toContain('salvar_rascunho');
    expect(txt).toContain('Rascunho salvo com sucesso no editor.');
    expect(txt).toContain('[REDIGIDO]');
    expect(txt).not.toContain('must-redact');

    const filename = buildBackgroundLogFilename(new Date('2026-12-30T13:40:05.000Z'));
    expect(filename).toMatch(/^notmediawiki-log-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/);

    const modalHtml = renderToStaticMarkup(<BackgroundLogModal isOpen onClose={() => {}} />);
    expect(modalHtml).toContain('background-log-modal');
    expect(modalHtml).toContain('background-log-download-txt-btn');
    expect(modalHtml).toContain('Baixar TXT');
    expect(modalHtml).toContain('NMW.1E.C.1339.7EA');
    expect(modalHtml).toContain('NMW.1E.C.1340.7EA');
    expect(modalHtml).toContain('Rascunho salvo com sucesso no editor.');
  });
});

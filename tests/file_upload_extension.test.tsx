import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import {
  FILE_UPLOAD_EXTENSION_CODE,
  fileUploadExtension,
  getFileUploadConfig,
  isValidUploadFile,
  buildWikiMediaMarkup,
  translateFirebaseStorageBlazeError,
} from '../src/extensions/fileUploadExtension';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import { FileUploadPanel } from '../src/components/FileUploadPanel';

describe('FileUpload Extension (5.0.0.XL.1 · Firebase Blaze Plan)', () => {
  it('registers FileUpload 5.0.0.XL.1 in DEFAULT_EXTENSIONS with Blaze plan metadata', () => {
    const registered = DEFAULT_EXTENSIONS.find(ext => ext.name === 'FileUpload');
    expect(registered).toBeDefined();
    expect(registered?.version).toBe('5.0.0.XL.1');
    expect(registered?.category).toBe('media');
    expect(registered?.manifestJson?.requires_firebase_blaze_plan).toBe(true);

    const config = getFileUploadConfig(DEFAULT_EXTENSIONS);
    expect(config.enabled).toBe(true);
    expect(config.enableUploads).toBe(true);
    expect(config.blazePlanEnabled).toBe(false);
    expect(config.maxUploadSizeMB).toBe(10);
    expect(config.allowedExtensions).toContain('png');
    expect(config.allowedExtensions).toContain('pdf');
  });

  it('validates file extension, empty files, and max size limits', () => {
    const config = getFileUploadConfig([fileUploadExtension]);

    expect(
      isValidUploadFile({ name: 'diagrama.png', size: 1024 * 500, type: 'image/png' }, config).valid
    ).toBe(true);

    const invalidExt = isValidUploadFile({ name: 'script.exe', size: 2048 }, config);
    expect(invalidExt.valid).toBe(false);
    expect(invalidExt.reason).toContain('.exe');

    const emptyFile = isValidUploadFile({ name: 'vazio.png', size: 0 }, config);
    expect(emptyFile.valid).toBe(false);

    const tooLarge = isValidUploadFile(
      { name: 'video_gigante.mp4', size: 15 * 1024 * 1024 },
      config
    );
    expect(tooLarge.valid).toBe(false);
    expect(tooLarge.reason).toContain('10 MB');
  });

  it('builds MediaWiki file markup and translates Firebase Blaze billing errors clearly', () => {
    expect(
      buildWikiMediaMarkup('https://firebasestorage.googleapis.com/v0/b/wzzm-ce3fc/o/img.png', 'Arquitetura [Wiki]')
    ).toBe('[[Arquivo:https://firebasestorage.googleapis.com/v0/b/wzzm-ce3fc/o/img.png|thumb|Arquitetura Wiki]]');

    const blazeErr = translateFirebaseStorageBlazeError({
      code: 'storage/unauthorized',
      message: 'Firebase Storage billing/Blaze plan required',
    });
    expect(blazeErr.isBlazeOrBillingError).toBe(true);
    expect(blazeErr.message).toContain('Blaze');
  });

  it('renders FileUploadPanel displaying the 5.0.0.XL.1 badge and Blaze administrator requirement', () => {
    const html = renderToStaticMarkup(
      <FileUploadPanel
        mode="page"
        currentUser={{
          id: 'admin-1',
          username: 'Admin',
          role: 'bureaucrat',
          editCount: 10,
          avatar: 'AD',
        }}
        onClose={vi.fn()}
      />
    );

    expect(html).toContain('data-testid="file-upload-panel"');
    expect(html).toContain('5.0.0.XL.1');
    expect(html).toContain('data-testid="blaze-plan-requirement-banner"');
    expect(html).toContain('Plano Firebase Blaze');
  });

  it('renders SpecialPagesHub Special:Upload view cleanly when initialSpecialPage="Upload"', async () => {
    const { SpecialPagesHub } = await import('../src/components/SpecialPagesHub');
    const html = renderToStaticMarkup(
      <SpecialPagesHub
        initialSpecialPage="Upload"
        onNavigateArticle={vi.fn()}
        onOpenEdit={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );

    expect(html).toContain('data-testid="file-upload-panel"');
    expect(html).toContain('Especial:EnviarArquivo');
    expect(html).toContain('5.0.0.XL.1');
  });
});

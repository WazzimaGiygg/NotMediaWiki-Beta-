import fs from 'fs';
import path from 'path';
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Article, UserSession } from '../src/types';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { DevAdminTemplatesManager } from '../src/components/DevAdminTemplatesManager';
import { ExtensionsProvider } from '../src/context/ExtensionsContext';
import { clientParsoid } from '../src/services/parsoid';
import { templateService } from '../src/services/templateService';
import { api } from '../src/api';

describe('DevAdminDashboard — Módulo Gerenciar Templates (Firebase NS10 + Pré-visualização Wikitext)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the Gerenciar Templates tab and module inside DevAdminDashboard for bureaucrats', () => {
    const bureaucratUser: UserSession = {
      id: 'uid-burocrata',
      username: 'BurocrataPrincipal',
      role: 'bureaucrat',
      editCount: 150,
      avatar: 'BP',
      email: 'pedrohenriquecardonaperes@gmail.com',
    };

    const html = renderToStaticMarkup(
      <ExtensionsProvider currentUser={bureaucratUser}>
        <DevAdminDashboard
          activeArticleSlug="MediaWiki"
          currentUser={bureaucratUser}
          onNavigateArticle={vi.fn()}
          onBackToReader={vi.fn()}
          initialTab="templates"
        />
      </ExtensionsProvider>
    );

    expect(html).toContain('Gerenciar Templates');
    expect(html).toContain('Firebase NS10');
    expect(html).toContain('data-testid="devadmin-templates-manager"');
    expect(html).toContain('/articles (namespace == 10)');
    expect(html).toContain('data-testid="new-template-btn"');
    expect(html).toContain('Pré-visualização de Renderização no Wikitext');
    expect(html).toContain('BurocrataPrincipal');
    expect(html).toContain('(Burocrata / Admin)');
  });

  it('renders live default draft template preview inside DevAdminTemplatesManager without missing templates', () => {
    const bureaucratUser: UserSession = {
      id: 'uid-burocrata',
      username: 'BurocrataTester',
      role: 'bureaucrat',
      editCount: 55,
      avatar: 'BT',
    };

    const html = renderToStaticMarkup(
      <DevAdminTemplatesManager currentUser={bureaucratUser} onNavigateArticle={vi.fn()} />
    );

    expect(html).toContain('data-testid="devadmin-template-form"');
    expect(html).toContain('data-testid="devadmin-wikitext-preview-studio"');
    expect(html).toContain('data-testid="devadmin-tpl-live-preview"');
    expect(html).toContain('Comunicado Oficial');
    expect(html).toContain('Pré-visualização ao vivo do template renderizado em wikitexto.');
    expect(html).toContain('Expandidas: AvisoEditorial');
  });

  it('warns unprivileged visitors that Firebase persistence requires Bureaucrat/Admin role while keeping preview active', () => {
    const readerUser: UserSession = {
      id: 'uid-reader',
      username: 'LeitorComum',
      role: 'reader',
      editCount: 2,
      avatar: 'LC',
    };

    const html = renderToStaticMarkup(
      <DevAdminTemplatesManager currentUser={readerUser} />
    );

    expect(html).toContain('LeitorComum');
    expect(html).toContain('exigem autenticação com conta Google de Burocrata ou Administrador');
    expect(html).toContain('data-testid="devadmin-tpl-live-preview"');
  });

  it('maps #/gerenciar-templates, #/templates-admin, and #/admin/templates routes in App.tsx', () => {
    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSource).toContain('#/gerenciar-templates');
    expect(appSource).toContain('#/templates-admin');
    expect(appSource).toContain('#/admin/templates');
    expect(appSource).toContain("setAdminSubTab('templates')");
  });

  it('supports Firebase NS10 template validation, live Parsoid transclusion preview, editing, and deletion API delegation', async () => {
    const validationOk = templateService.validateTemplateDefinition({
      name: 'NotaBurocrata',
      wikitext: "<includeonly><div>'''{{{título|Aviso}}}''': {{{texto|Sem detalhes}}}</div></includeonly><noinclude>Doc</noinclude>",
    });
    expect(validationOk.valid).toBe(true);
    expect(validationOk.declaredParams).toEqual(['título', 'texto']);

    const validationBad = templateService.validateTemplateDefinition({
      name: 'Quebrada',
      wikitext: '<includeonly>{{{incompleta}}</includeonly>',
    });
    expect(validationBad.valid).toBe(false);
    expect(validationBad.errors.length).toBeGreaterThan(0);

    const customArticle: Article = {
      id: 'Predefinição:NotaBurocrata',
      slug: 'Predefinição:NotaBurocrata',
      title: 'Predefinição:NotaBurocrata',
      namespace: 10,
      wikitext:
        '<includeonly><div class="custom-burocrata-box"><strong>{{{título|Aviso}}}</strong>: {{{texto|Conteúdo padrão}}}</div></includeonly><noinclude>Documentação NS10</noinclude>',
      summary: 'Aviso oficial do Conselho de Burocratas',
      latestRevisionId: 'rev-101',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      categories: ['Predefinições'],
      views: 1,
      isProtected: false,
    };

    const previewParsed = clientParsoid.parse(
      '{{NotaBurocrata|título=Decisão Colegiada|texto=Regra homologada para todas as páginas.}}',
      'Pré-visualização',
      { customTemplates: [customArticle], isTemplatePage: false }
    );
    expect(previewParsed.missingTemplates).toEqual([]);
    expect(previewParsed.usedTemplates).toContain('NotaBurocrata');
    expect(previewParsed.html).toContain('Decisão Colegiada');
    expect(previewParsed.html).toContain('Regra homologada para todas as páginas.');

    const ns10PageParsed = clientParsoid.parse(customArticle.wikitext, customArticle.title, {
      customTemplates: [customArticle],
      isTemplatePage: true,
    });
    expect(ns10PageParsed.html).toContain('Documentação NS10');

    const saveSpy = vi.spyOn(templateService, 'saveTemplate').mockResolvedValue({
      article: customArticle,
      revision: {
        id: 'rev-101',
        articleSlug: customArticle.slug,
        parentRevisionId: null,
        wikitext: customArticle.wikitext,
        timestamp: customArticle.updatedAt,
        author: {
          id: 'uid-burocrata',
          name: 'BurocrataPrincipal',
          isBot: false,
          role: 'bureaucrat',
        },
        comment: 'Criada predefinição',
        sha256: 'abc123',
        byteSize: customArticle.wikitext.length,
        isMinor: false,
      },
      event: {
        id: 'evt-101',
        meta: {
          uri: '/wiki/Predefinição:NotaBurocrata',
          request_id: 'req-101',
          id: 'evt-101',
          dt: customArticle.updatedAt,
          domain: 'core.wazzimagiygg.com',
          stream: 'mediawiki.revision-create',
        },
        database: 'ptwiki',
        page_title: customArticle.title,
        page_namespace: 10,
        rev_id: 'rev-101',
        rev_timestamp: customArticle.updatedAt,
        rev_sha1: 'abc123',
        rev_minor_edit: false,
        rev_len: customArticle.wikitext.length,
        user_text: 'BurocrataPrincipal',
        comment: 'Criada predefinição',
        type: 'new',
      },
    });
    const deleteSpy = vi.spyOn(templateService, 'deleteTemplate').mockResolvedValue(undefined);

    const saved = await api.saveTemplate({
      name: 'NotaBurocrata',
      wikitext: customArticle.wikitext,
      summary: customArticle.summary,
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saved.article.slug).toBe('Predefinição:NotaBurocrata');

    await api.deleteTemplate(customArticle.slug);
    expect(deleteSpy).toHaveBeenCalledWith('Predefinição:NotaBurocrata');
  });
});

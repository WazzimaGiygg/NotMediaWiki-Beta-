import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: vi.fn(function () {
    return { setCustomParameters: vi.fn() };
  }),
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn(async () => undefined),
  deleteDoc: vi.fn(async () => undefined),
  getDocs: vi.fn(async () => ({ empty: true, forEach: () => {}, docs: [] })),
  getDoc: vi.fn(async () => ({ exists: () => false })),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import app from '../server/app';
import { contentService } from '../server/services/content';
import {
  buildBotIrregularityTemplate,
  prependWarningTemplatesToWikitext,
} from '../src/utils/botWarningTemplates';
import { clientParsoid } from '../src/services/parsoid';
import { botAgentService } from '../src/services/botAgentService';
import { BotExecutionService } from '../src/services/BotExecutionService';
import { Article } from '../src/types';
import { BotManagementView } from '../src/components/admin/BotManagementView';
import { BotAgentManager } from '../src/components/admin/BotAgentManager';

describe('Automatic Bot Top-of-Article Warning Templates', () => {
  afterEach(() => {
    botAgentService.setArticleSaver(null);
    vi.restoreAllMocks();
  });

  it('builds sanitized warning templates per bot irregularity and prepends them idempotently at the top of wikitext', () => {
    const lgpdTmpl = buildBotIrregularityTemplate(
      {
        id: 'lgpd_1',
        botId: 'lgpd_bot',
        botName: 'LgpdBot',
        severity: 'critical',
        title: 'CPF exposto',
        details: 'CPF 123.456.789-00 exposto no corpo.',
      },
      '2026-12'
    );
    expect(lgpdTmpl.templateMarkup).toContain('{{Aviso|tipo=erro|título=Alerta LGPD');
    expect(lgpdTmpl.templateMarkup).not.toContain('123.456.789-00');

    const citeNoneTmpl = buildBotIrregularityTemplate(
      {
        id: 'cite_none_art',
        botId: 'citation_bot',
        botName: 'CitationBot',
        severity: 'critical',
        title: 'Artigo completamente sem fontes bibliográficas',
        details: 'Nenhuma nota de rodapé <ref>.',
      },
      '2026-12'
    );
    expect(citeNoneTmpl.templateMarkup).toBe('{{Sem fontes|data=2026-12}}');

    const customTmpl = buildBotIrregularityTemplate(
      {
        id: 'custom_1',
        botId: 'user_audit_bot',
        botName: 'UserAuditBot',
        severity: 'warning',
        title: 'Teste {{inject}} | <script>',
        details: 'Detalhes com }} | <b>html</b>',
      },
      '2026-12'
    );
    expect(customTmpl.templateMarkup.startsWith('{{Aviso|tipo=aviso|')).toBe(true);
    expect(customTmpl.templateMarkup).not.toContain('<script>');
    expect(customTmpl.templateMarkup).not.toContain('{{inject}}');

    const originalWikitext =
      '== História ==\nEste artigo documenta fatos históricos sem fontes e com CPF 123.456.789-00.';
    const firstPass = prependWarningTemplatesToWikitext(
      originalWikitext,
      [
        {
          id: 'cite_none_art',
          botId: 'citation_bot',
          botName: 'CitationBot',
          severity: 'warning',
          title: 'Artigo completamente sem fontes bibliográficas',
          details: '0 referências.',
        },
        {
          id: 'lgpd_1',
          botId: 'lgpd_bot',
          botName: 'LgpdBot',
          severity: 'critical',
          title: 'Dados Pessoais Detectados (LGPD)',
          details: 'CPF detectado.',
        },
      ],
      '2026-12'
    );

    expect(firstPass.modified).toBe(true);
    expect(firstPass.insertedTemplates).toHaveLength(2);
    // Critical notice sits first at line 1, followed by warning notice, then original body
    expect(firstPass.updatedWikitext.startsWith('{{Aviso|tipo=erro|título=Alerta LGPD')).toBe(true);
    expect(firstPass.updatedWikitext).toContain('{{Sem fontes|data=2026-12}}\n\n== História ==');

    // Second pass must be idempotent (no duplicate banners)
    const secondPass = prependWarningTemplatesToWikitext(
      firstPass.updatedWikitext,
      [
        {
          id: 'cite_none_art',
          botId: 'citation_bot',
          botName: 'CitationBot',
          severity: 'warning',
          title: 'Artigo completamente sem fontes bibliográficas',
          details: '0 referências.',
        },
        {
          id: 'lgpd_1',
          botId: 'lgpd_bot',
          botName: 'LgpdBot',
          severity: 'critical',
          title: 'Dados Pessoais Detectados (LGPD)',
          details: 'CPF detectado.',
        },
      ],
      '2026-12'
    );

    expect(secondPass.modified).toBe(false);
    expect(secondPass.insertedTemplates).toEqual([]);
    expect(secondPass.updatedWikitext).toBe(firstPass.updatedWikitext);

    // Client Parsoid renders the prepended templates into visual ambox notices at top of article
    const parsed = clientParsoid.parse(firstPass.updatedWikitext, 'Artigo Teste');
    expect(parsed.html).toContain('wiki-template-ambox');
    expect(parsed.html).toContain('wiki-template-unreferenced');
    expect(parsed.html).toContain('Alerta LGPD');
  });

  it('botAgentService.runScan automatically prepends warning templates and saves updated articles when irregularities are found', async () => {
    const savedCalls: Array<{ slug: string; wikitext: string; comment: string; role?: string }> = [];
    botAgentService.setArticleSaver(async payload => {
      savedCalls.push({
        slug: payload.slug,
        wikitext: payload.wikitext,
        comment: payload.comment,
        role: payload.authorUser?.role,
      });
      return { ok: true };
    });

    const irregularArticle: Article = {
      id: 'art-irregular-1',
      slug: 'Artigo_Irregular_Bot_Test',
      title: 'Artigo Irregular Bot Test',
      namespace: 0,
      summary: 'Artigo de teste com irregularidade',
      latestRevisionId: 'rev-1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      categories: [],
      views: 1,
      wikitext:
        'Em 2024 pesquisas apontam que 88% dos sistemas falham sem auditoria técnica adequada e verificação independente. Contato pessoal CPF 123.456.789-00 e link inseguro http://192.168.1.50/painel com texto suficientemente longo para validar a detecção de ausência completa de referências bibliográficas e tags ref no corpo inteiro deste verbete enciclopédico de teste.',
    };

    const cleanArticle: Article = {
      id: 'art-clean-1',
      slug: 'Artigo_Integro_Bot_Test',
      title: 'Artigo Íntegro Bot Test',
      namespace: 0,
      summary: 'Artigo íntegro',
      latestRevisionId: 'rev-2',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      categories: ['Tecnologia'],
      views: 1,
      wikitext:
        'Este verbete possui introdução contextualizada e detalhada sobre engenharia de sistemas modernos.<ref>Manual Técnico, 2026</ref>\n\n== Arquitetura ==\nDetalhes estruturais verificados em documentação oficial HTTPS.<ref>https://docs.example.org/arch</ref>\n\n== Referências ==\n<references />\n\n[[Categoria:Tecnologia]]',
    };

    const results = await botAgentService.runScan([irregularArticle, cleanArticle], {
      selectedBots: ['citation_bot', 'lgpd_bot', 'category_bot', 'link_checker_bot'],
    });

    const irregularFindings = results.filter(r => r.articleSlug === irregularArticle.slug);
    const cleanFindings = results.filter(r => r.articleSlug === cleanArticle.slug);

    expect(irregularFindings.length).toBeGreaterThanOrEqual(3);
    expect(cleanFindings).toHaveLength(0);
    expect(savedCalls).toHaveLength(1);
    expect(savedCalls[0].slug).toBe(irregularArticle.slug);
    expect(savedCalls[0].role).toBe('bot');
    expect(savedCalls[0].wikitext.startsWith('{{Aviso|tipo=erro|título=Alerta LGPD')).toBe(true);
    expect(savedCalls[0].wikitext).toContain('{{Sem fontes|');
    expect(savedCalls[0].wikitext).toContain('{{Wikificação|');
    expect(irregularFindings.every(f => f.warningInsertedAtTop === true)).toBe(true);
    expect(irregularFindings.every(f => Boolean(f.appliedWarningTemplate))).toBe(true);

    // Re-running scan must not save duplicate notices
    const secondRun = await botAgentService.runScan([irregularArticle], {
      selectedBots: ['citation_bot', 'lgpd_bot', 'category_bot', 'link_checker_bot'],
    });
    expect(secondRun.length).toBeGreaterThanOrEqual(3);
    expect(savedCalls).toHaveLength(1);
  });

  it('BotExecutionService.executeScan inserts top warnings automatically and respects autoInsertTopWarnings=false opt-out', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline-test')));
    const execService = new BotExecutionService();
    const savedSlugs: string[] = [];
    execService.setArticleSaver(async payload => {
      savedSlugs.push(payload.slug);
      return { ok: true };
    });

    const articleA: Article = {
      id: 'art-exec-a',
      slug: 'Artigo_Exec_A',
      title: 'Artigo Exec A',
      namespace: 0,
      summary: 'Resumo',
      latestRevisionId: 'rev-a',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      categories: ['Geral'],
      views: 1,
      wikitext:
        'Texto longo sem nenhuma fonte bibliográfica mas com mais de trezentos caracteres para disparar o verificador de citações automaticamente durante a varredura local de contingência executada pelo serviço modular de bots no cliente web da enciclopédia.\n\n== Seção ==\nMais conteúdo factual sem referências.\n\n[[Categoria:Geral]]',
    };

    const optOutFindings = await execService.executeScan([articleA], {
      selectedBots: ['citation_bot'],
      autoInsertTopWarnings: false,
    });
    expect(optOutFindings.length).toBeGreaterThan(0);
    expect(savedSlugs).toHaveLength(0);
    expect(articleA.wikitext.startsWith('{{')).toBe(false);

    const autoFindings = await execService.executeScan([articleA], {
      selectedBots: ['citation_bot'],
    });
    expect(autoFindings.length).toBeGreaterThan(0);
    expect(savedSlugs).toEqual(['Artigo_Exec_A']);
    expect(articleA.wikitext.startsWith('{{Sem fontes|')).toBe(true);
    expect(autoFindings[0].warningInsertedAtTop).toBe(true);
    expect(autoFindings[0].appliedWarningTemplate).toContain('{{Sem fontes|');
  });

  it('POST /api/v1/bots/scan automatically prepends warning templates on irregular articles and persists for authenticated editors', async () => {
    const slug = `Artigo_Irregular_Server_${Date.now()}`;
    const editorUser = {
      id: `bot_scan_editor_${Date.now()}`,
      username: 'BotScanEditor',
      role: 'editor' as const,
      editCount: 1,
      avatar: 'BS',
    };
    const token = `test-token-${editorUser.id}:botscan@example.com`;

    contentService.saveArticle({
      slug,
      title: 'Artigo Irregular Server',
      wikitext:
        'Conteúdo com telefone privado (11) 99876-5432 e sem fontes confiáveis para acionar os bots de moderação e qualidade no servidor durante a varredura.',
      comment: 'Criação inicial para teste de varredura de bot',
      user: editorUser,
    });

    const res = await request(app)
      .post('/api/v1/bots/scan')
      .set('Authorization', `Bearer ${token}`)
      .send({
        selectedBots: ['lgpd_bot', 'citation_bot', 'category_bot'],
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const targetFindings = (res.body.findings || []).filter(
      (f: any) => f.articleSlug === slug
    );
    expect(targetFindings.length).toBeGreaterThan(0);
    expect(targetFindings.every((f: any) => f.warningInsertedAtTop === true)).toBe(true);
    expect(targetFindings.every((f: any) => Boolean(f.appliedWarningTemplate))).toBe(true);

    const updatedEntry = (res.body.updatedArticles || []).find(
      (u: any) => u.slug === slug
    );
    expect(updatedEntry).toBeDefined();
    expect(updatedEntry.wikitext.startsWith('{{Aviso|tipo=erro|título=Alerta LGPD')).toBe(true);

    const persisted = contentService.getArticle(slug);
    expect(persisted).toBeDefined();
    expect(persisted?.wikitext.startsWith('{{Aviso|tipo=erro|título=Alerta LGPD')).toBe(true);
  });

  it('renders BotManagementView and BotAgentManager cleanly', () => {
    const html1 = renderToStaticMarkup(<BotManagementView />);
    const html2 = renderToStaticMarkup(<BotAgentManager />);
    expect(html1).toContain('Central de Bots');
    expect(html2).toContain('Agente de BOTS');
  });
});

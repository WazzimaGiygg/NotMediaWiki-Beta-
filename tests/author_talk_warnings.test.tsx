import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  mockUserPages,
  mockArticles,
  mockUsers,
  mockRevisionsBySlug,
  setDocCalls,
  mockAuthState,
} = vi.hoisted(() => ({
  mockUserPages: new Map<string, any>(),
  mockArticles: new Map<string, any>(),
  mockUsers: new Map<string, any>(),
  mockRevisionsBySlug: new Map<string, any[]>(),
  setDocCalls: [] as Array<{ path: string; data: any; options?: any }>,
  mockAuthState: {
    currentUser: {
      uid: 'editor_bob',
      email: 'bob@notmediawiki.test',
      displayName: 'BobEditor',
    } as { uid: string; email?: string; displayName?: string } | null,
  },
}));

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => mockAuthState),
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
  collection: vi.fn((_db: any, colName: string) => ({ colName })),
  doc: vi.fn((_db: any, colName: string, docId: string) => ({ colName, docId })),
  getDoc: vi.fn(async (ref: { colName: string; docId: string }) => {
    if (ref.colName === 'user_pages') {
      const data = mockUserPages.get(ref.docId);
      return { exists: () => Boolean(data), data: () => data };
    }
    if (ref.colName === 'articles') {
      const data = mockArticles.get(ref.docId);
      return { exists: () => Boolean(data), data: () => data };
    }
    if (ref.colName === 'users') {
      const data = mockUsers.get(ref.docId);
      return { exists: () => Boolean(data), data: () => data };
    }
    return { exists: () => false, data: () => undefined };
  }),
  getDocs: vi.fn(async (q: any) => {
    const colName = q?.colName;
    if (colName === 'revisions' && q?.slugFilter) {
      const revs = mockRevisionsBySlug.get(q.slugFilter) || [];
      return {
        empty: revs.length === 0,
        docs: revs.map(r => ({ data: () => r })),
        forEach: (cb: (d: any) => void) => revs.forEach(r => cb({ data: () => r })),
      };
    }
    if (colName === 'user_pages' && q?.field && q?.value) {
      const matched = Array.from(mockUserPages.values()).filter(
        p => p[q.field] === q.value
      );
      return {
        empty: matched.length === 0,
        docs: matched.map(p => ({ data: () => p })),
        forEach: (cb: (d: any) => void) => matched.forEach(p => cb({ data: () => p })),
      };
    }
    return { empty: true, docs: [], forEach: () => {} };
  }),
  setDoc: vi.fn(async (ref: { colName: string; docId: string }, data: any, options?: any) => {
    setDocCalls.push({ path: `${ref.colName}/${ref.docId}`, data, options });
    if (ref.colName === 'user_pages') {
      const prev = mockUserPages.get(ref.docId) || {};
      mockUserPages.set(ref.docId, options?.merge ? { ...prev, ...data } : data);
    }
    if (ref.colName === 'articles') {
      mockArticles.set(ref.docId, data);
    }
  }),
  updateDoc: vi.fn(async () => undefined),
  deleteDoc: vi.fn(async () => undefined),
  getDocFromServer: vi.fn(async () => ({ exists: () => false })),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn((colRef: any, ...clauses: any[]) => {
    const out: any = { colName: colRef?.colName };
    for (const c of clauses) {
      if (c?.field === 'articleSlug') out.slugFilter = c.value;
      if (c?.field && c?.field !== 'articleSlug') {
        out.field = c.field;
        out.value = c.value;
      }
    }
    return out;
  }),
  where: vi.fn((field: string, _op: string, value: any) => ({ field, value })),
  limit: vi.fn((n: number) => ({ limit: n })),
  orderBy: vi.fn((field: string, dir?: string) => ({ orderBy: field, dir })),
}));

import {
  buildArticleChangeTalkWarning,
  buildBotFindingsTalkWarning,
} from '../src/utils/botWarningTemplates';
import {
  notifyArticleAuthorBotWarning,
  notifyArticleAuthorChangeWarning,
  shouldSkipDuplicateTalkPost,
} from '../src/services/authorTalkWarningService';
import { botAgentService } from '../src/services/botAgentService';
import { renderTalkPostToSafeHtml, hasTalkWikiMarkup } from '../src/utils/talkPostRenderer';
import { UserPageView } from '../src/components/UserPageView';
import * as firebaseMod from '../src/firebase';
import { Article, UserPage, UserPageTalkPost, UserSession } from '../src/types';

describe('Author Talk-Page Warning Notifications Using Predefined Templates', () => {
  beforeEach(() => {
    mockUserPages.clear();
    mockArticles.clear();
    mockUsers.clear();
    mockRevisionsBySlug.clear();
    setDocCalls.length = 0;
    mockAuthState.currentUser = {
      uid: 'editor_bob',
      email: 'bob@notmediawiki.test',
      displayName: 'BobEditor',
    };
  });

  afterEach(() => {
    botAgentService.setArticleSaver(null);
    vi.restoreAllMocks();
  });

  it('builds {{Aviso|...}} warning templates for article edits and rollbacks', () => {
    const editNotice = buildArticleChangeTalkWarning({
      articleSlug: 'Computacao_Quantica',
      articleTitle: 'Computação Quântica',
      editorName: 'BobEditor',
      changeSummary: 'Adicionada seção de algoritmos quânticos',
      revisionId: 'rev-1234',
      timestamp: '2026-12-09T12:00:00.000Z',
    });

    expect(editNotice.templateName).toBe('Aviso');
    expect(editNotice.templateMarkup).toContain('{{Aviso|tipo=info|título=Notificação de Alteração em Computação Quântica|texto=');
    expect(editNotice.templateMarkup).toContain('[[Computacao_Quantica|Computação Quântica]]');
    expect(editNotice.templateMarkup).toContain("'''BobEditor'''");
    expect(editNotice.templateMarkup).toContain('[[Especial:Diff/Computacao_Quantica/rev-1234|Ver diferenças (Diff)]]');

    const rollbackNotice = buildArticleChangeTalkWarning({
      articleSlug: 'Computacao_Quantica',
      articleTitle: 'Computação Quântica',
      editorName: 'ModeradorAna',
      changeSummary: 'Revertido para revisão estável',
      revisionId: 'rev-1235',
      isRollback: true,
      timestamp: '2026-12-09T12:05:00.000Z',
    });

    expect(rollbackNotice.templateMarkup).toContain('{{Aviso|tipo=aviso|título=Notificação de Reversão em Computação Quântica|texto=');
    expect(rollbackNotice.templateMarkup).toContain('revertido');
  });

  it('builds combined {{Aviso}} and bot irregularity templates for bot findings', () => {
    const built = buildBotFindingsTalkWarning({
      articleSlug: 'Historia_do_Brasil',
      articleTitle: 'História do Brasil',
      dateLabel: '2026-12',
      timestamp: '2026-12-09T12:10:00.000Z',
      findings: [
        {
          id: 'cite_none_Historia_do_Brasil',
          botId: 'citation_bot',
          botName: 'CitationBot (Gemini)',
          severity: 'critical',
          title: 'Artigo completamente sem fontes bibliográficas',
          details: 'Nenhuma tag <ref> encontrada.',
        },
        {
          id: 'cat_missing_Historia_do_Brasil',
          botId: 'category_bot',
          botName: 'CategoryBot',
          severity: 'info',
          title: 'Artigo sem nenhuma categoria atribuída',
          details: 'Faltam categorias.',
        },
      ],
    });

    expect(built.summaryTemplate).toContain('{{Aviso|tipo=erro|título=Notificação de Bot em História do Brasil|texto=');
    expect(built.text).toContain('{{Sem fontes|data=2026-12}}');
    expect(built.text).toContain('{{Wikificação|');
    expect(built.templateNames).toContain('Aviso');
    expect(built.templateNames).toContain('Sem fontes');
    expect(built.templateNames).toContain('Wikificação');
  });

  it('deduplicates repeat change or bot posts while permitting fresh bot alerts after article edits', () => {
    const existingChange: UserPageTalkPost = {
      id: 'talk-change-Artigo_X-rev1',
      authorId: 'editor_bob',
      authorUsername: 'Central de Notificações',
      text: '{{Aviso|tipo=info|título=Alteração|texto=Teste}}',
      timestamp: '2026-12-09T10:00:00.000Z',
      noticeType: 'article_change',
      articleSlug: 'Artigo_X',
      revisionId: 'rev1',
    };

    expect(
      shouldSkipDuplicateTalkPost([existingChange], {
        ...existingChange,
        id: 'talk-change-Artigo_X-rev1-dup',
      })
    ).toBe(true);

    const existingBot: UserPageTalkPost = {
      id: 'talk-bot-Artigo_X-abc',
      authorId: 'bot_citation_bot',
      authorUsername: 'CitationBot',
      text: '{{Aviso|...}}\n\n{{Sem fontes|data=2026-12}}',
      timestamp: '2026-12-09T10:00:00.000Z',
      noticeType: 'bot_alert',
      articleSlug: 'Artigo_X',
      templateName: 'Aviso, Sem fontes',
    };

    expect(
      shouldSkipDuplicateTalkPost(
        [existingBot],
        { ...existingBot, id: 'talk-bot-Artigo_X-abc' },
        { articleUpdatedAt: '2026-12-09T09:50:00.000Z' }
      )
    ).toBe(true);

    // Article was edited after previous bot warning -> allows new warning
    expect(
      shouldSkipDuplicateTalkPost(
        [existingBot],
        { ...existingBot, id: 'talk-bot-Artigo_X-def' },
        { articleUpdatedAt: '2026-12-09T11:00:00.000Z' }
      )
    ).toBe(false);
  });

  it('posts article change warning onto article author talk page using authorUid or earliest revision fallback without duplicating', async () => {
    const authorPage: UserPage = {
      id: 'userpage_author_alice',
      userId: 'author_alice',
      username: 'AliceAutora',
      userTag: '#1001',
      displayName: 'AliceAutora#1001',
      slug: 'Usuário:AliceAutora#1001',
      wikitext: 'Perfil da Alice',
      role: 'editor',
      avatar: 'AA',
      badges: [],
      userboxes: [],
      talkPosts: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    mockUserPages.set(authorPage.id, authorPage);

    // Article without authorUid on doc -> resolves via earliest revision!
    mockArticles.set('Arquitetura_Hexagonal', {
      id: 'art-hex',
      slug: 'Arquitetura_Hexagonal',
      title: 'Arquitetura Hexagonal',
      namespace: 0,
      wikitext: 'Texto atualizado',
      summary: 'Resumo',
      latestRevisionId: 'rev-2',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-09T12:00:00.000Z',
      categories: ['Engenharia'],
      views: 10,
      lastEditedBy: 'BobEditor',
      lastEditedByUid: 'editor_bob',
    });

    vi.spyOn(firebaseMod, 'fetchRevisionsFromFirestore').mockResolvedValue([
      {
        id: 'rev-2',
        articleSlug: 'Arquitetura_Hexagonal',
        parentRevisionId: 'rev-1',
        wikitext: 'Texto atualizado',
        comment: 'Expansão de seção',
        author: { id: 'editor_bob', name: 'BobEditor', isBot: false },
        timestamp: '2026-12-09T12:00:00.000Z',
        sha256: 'abc',
        byteSize: 40,
        isMinor: false,
      },
      {
        id: 'rev-1',
        articleSlug: 'Arquitetura_Hexagonal',
        parentRevisionId: null,
        wikitext: 'Versão inicial',
        comment: 'Criação',
        author: { id: 'author_alice', name: 'AliceAutora', isBot: false },
        timestamp: '2026-12-01T00:00:00.000Z',
        sha256: 'xyz',
        byteSize: 20,
        isMinor: false,
      },
    ]);

    const posted = await notifyArticleAuthorChangeWarning({
      articleSlug: 'Arquitetura_Hexagonal',
      articleTitle: 'Arquitetura Hexagonal',
      editorName: 'BobEditor',
      editorId: 'editor_bob',
      changeSummary: 'Expansão de seção',
      revisionId: 'rev-2',
    });

    expect(posted).toBe(true);
    const updatedAlicePage = mockUserPages.get('userpage_author_alice');
    expect(updatedAlicePage.talkPosts).toHaveLength(1);
    expect(updatedAlicePage.talkPosts[0].noticeType).toBe('article_change');
    expect(updatedAlicePage.talkPosts[0].text).toContain('{{Aviso|tipo=info|');
    expect(updatedAlicePage.talkPosts[0].text).toContain('[[Arquitetura_Hexagonal|Arquitetura Hexagonal]]');
    expect(updatedAlicePage.talkPosts[0].text).toContain("'''BobEditor'''");

    // Repeat call for same revision must be deduplicated
    const postedAgain = await notifyArticleAuthorChangeWarning({
      articleSlug: 'Arquitetura_Hexagonal',
      articleTitle: 'Arquitetura Hexagonal',
      editorName: 'BobEditor',
      editorId: 'editor_bob',
      changeSummary: 'Expansão de seção',
      revisionId: 'rev-2',
    });
    expect(postedAgain).toBe(false);
    expect(mockUserPages.get('userpage_author_alice').talkPosts).toHaveLength(1);
  });

  it('automatically posts predefined bot warning notices on the article author talk page during botAgentService.runScan', async () => {
    const authorPage: UserPage = {
      id: 'userpage_author_carla',
      userId: 'author_carla',
      username: 'CarlaAutora',
      userTag: '#2002',
      displayName: 'CarlaAutora#2002',
      slug: 'Usuário:CarlaAutora#2002',
      wikitext: 'Perfil da Carla',
      role: 'editor',
      avatar: 'CA',
      badges: [],
      userboxes: [],
      talkPosts: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    mockUserPages.set(authorPage.id, authorPage);

    const article: Article = {
      id: 'art-sem-fontes',
      slug: 'Protocolo_Experimental',
      title: 'Protocolo Experimental',
      namespace: 0,
      wikitext: 'Texto longo sem nenhuma referência bibliográfica. '.repeat(12),
      summary: 'Resumo',
      latestRevisionId: 'rev-1',
      createdAt: '2026-12-05T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
      categories: [],
      views: 5,
      authorUid: 'author_carla',
      createdBy: 'CarlaAutora',
    };

    const results = await botAgentService.runScan([article], {
      selectedBots: ['citation_bot', 'category_bot'],
      autoInsertTopWarnings: false,
    });

    expect(results.length).toBeGreaterThanOrEqual(2);
    const updatedCarlaPage = mockUserPages.get('userpage_author_carla');
    expect(updatedCarlaPage.talkPosts).toHaveLength(1);
    const botPost = updatedCarlaPage.talkPosts[0];
    expect(botPost.noticeType).toBe('bot_alert');
    expect(botPost.text).toContain('{{Aviso|');
    expect(botPost.text).toContain('[[Protocolo_Experimental|Protocolo Experimental]]');
    expect(botPost.text).toContain('{{Sem fontes|');
    expect(botPost.text).toContain('{{Wikificação|');

    // Also test direct bot alert API for LGPD
    const lgpdPosted = await notifyArticleAuthorBotWarning({
      article,
      articleSlug: article.slug,
      articleTitle: article.title,
      findings: [
        {
          id: 'lgpd_1',
          botId: 'lgpd_bot',
          botName: 'LgpdBot',
          severity: 'critical',
          title: 'Dados pessoais expostos',
          details: 'CPF detectado no artigo.',
        },
      ],
    });
    expect(lgpdPosted).toBe(true);
    expect(mockUserPages.get('userpage_author_carla').talkPosts).toHaveLength(2);
    expect(mockUserPages.get('userpage_author_carla').talkPosts[1].text).toContain('Alerta LGPD');
  });

  it('expands predefined warning templates inside UserPageView talk tab and sanitizes unsafe markup', () => {
    const sampleNotice = buildArticleChangeTalkWarning({
      articleSlug: 'Linux_Kernel',
      articleTitle: 'Linux Kernel',
      editorName: 'PedroAdmin',
      changeSummary: 'Atualização de drivers',
      revisionId: 'rev-77',
      timestamp: '2026-12-09T14:00:00.000Z',
    }).text;

    expect(hasTalkWikiMarkup(sampleNotice)).toBe(true);
    const safeHtml = renderTalkPostToSafeHtml(
      `${sampleNotice}\n<script>alert("xss")</script><img src="x" onerror="alert(1)">`,
      'Usuário:Alice#1001'
    );
    expect(safeHtml).toContain('wiki-template-ambox');
    expect(safeHtml).toContain('Notificação de Alteração em Linux Kernel');
    expect(safeHtml).not.toContain('<script');
    expect(safeHtml).not.toContain('onerror=');

    const targetUser: UserSession = {
      id: 'author_alice',
      username: 'AliceAutora',
      userTag: '#1001',
      role: 'editor',
      editCount: 5,
      avatar: 'AA',
    };

    const talkHtml = renderToStaticMarkup(
      <UserPageView
        targetUser={targetUser}
        currentUser={targetUser}
        initialTab="discussao"
        onBack={() => {}}
        onStartChat={() => {}}
      />
    );

    expect(talkHtml).toContain('Discussão de Usuário');
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const {
  mockUserPages,
  mockArticles,
  mockRevisionsBySlug,
  mockAuthState,
} = vi.hoisted(() => ({
  mockUserPages: new Map<string, any>(),
  mockArticles: new Map<string, any>(),
  mockRevisionsBySlug: new Map<string, any[]>(),
  mockAuthState: {
    currentUser: {
      uid: 'bureaucrat_pedro',
      email: 'pedrohenriquecardonaperes@gmail.com',
      displayName: 'PedroBurocrata',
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
    return { empty: true, docs: [], forEach: () => {} };
  }),
  setDoc: vi.fn(async (ref: { colName: string; docId: string }, data: any, options?: any) => {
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
    }
    return out;
  }),
  where: vi.fn((field: string, _op: string, value: any) => ({ field, value })),
  limit: vi.fn((n: number) => ({ limit: n })),
  orderBy: vi.fn((field: string, dir?: string) => ({ orderBy: field, dir })),
}));

import {
  clearAutoBotLoginState,
  isPrivilegedAdminOrBureaucrat,
  runAutoBotRoutineOnAdminLogin,
  selectRecentPostedArticlesForBotRoutine,
} from '../src/services/autoBotLoginService';
import { botAgentService } from '../src/services/botAgentService';
import { Article, BotScanCondition, UserPage, UserSession } from '../src/types';

const makeArticle = (overrides: Partial<Article>): Article => ({
  id: overrides.id || `art-${overrides.slug || 'default'}`,
  slug: overrides.slug || 'Artigo_Teste',
  title: overrides.title || 'Artigo Teste',
  namespace: overrides.namespace ?? 0,
  wikitext: overrides.wikitext || 'Conteúdo de exemplo',
  summary: overrides.summary || 'Resumo',
  latestRevisionId: overrides.latestRevisionId || 'rev-1',
  createdAt: overrides.createdAt || '2026-12-10T10:00:00.000Z',
  updatedAt: overrides.updatedAt || overrides.createdAt || '2026-12-10T10:00:00.000Z',
  categories: overrides.categories || [],
  views: overrides.views ?? 1,
  ...overrides,
});

describe('Automatic Bot Routine on Admin / Bureaucrat Login', () => {
  beforeEach(() => {
    clearAutoBotLoginState();
    mockUserPages.clear();
    mockArticles.clear();
    mockRevisionsBySlug.clear();
  });

  afterEach(() => {
    clearAutoBotLoginState();
    botAgentService.setArticleSaver(null);
    vi.restoreAllMocks();
  });

  it('recognizes only non-banned sysop and bureaucrat users as privileged', () => {
    expect(isPrivilegedAdminOrBureaucrat(null)).toBe(false);
    expect(
      isPrivilegedAdminOrBureaucrat({
        id: 'u-editor',
        username: 'EditorComum',
        role: 'editor',
        editCount: 5,
        avatar: 'EC',
      })
    ).toBe(false);
    expect(
      isPrivilegedAdminOrBureaucrat({
        id: 'u-mod',
        username: 'Moderador',
        role: 'moderator',
        editCount: 10,
        avatar: 'MO',
      })
    ).toBe(false);
    expect(
      isPrivilegedAdminOrBureaucrat({
        id: 'u-banned-admin',
        username: 'AdminBanido',
        role: 'sysop',
        isBanned: true,
        editCount: 10,
        avatar: 'AB',
      })
    ).toBe(false);
    expect(
      isPrivilegedAdminOrBureaucrat({
        id: 'u-sysop',
        username: 'SysopAdmin',
        role: 'sysop',
        editCount: 20,
        avatar: 'SA',
      })
    ).toBe(true);
    expect(
      isPrivilegedAdminOrBureaucrat({
        id: 'u-bureaucrat',
        username: 'BurocrataChefe',
        role: 'bureaucrat',
        editCount: 50,
        avatar: 'BC',
      })
    ).toBe(true);
  });

  it('selects and sorts recently posted namespace-0 articles newest-first with fallback', () => {
    const nowMs = new Date('2026-12-10T12:00:00.000Z').getTime();
    const articles: Article[] = [
      makeArticle({
        slug: 'Discussao_Ignorada',
        namespace: 1,
        createdAt: '2026-12-10T11:55:00.000Z',
      }),
      makeArticle({
        slug: 'Artigo_Antigo',
        namespace: 0,
        createdAt: '2026-11-01T10:00:00.000Z',
      }),
      makeArticle({
        slug: 'Artigo_Recente_Ontem',
        namespace: 0,
        createdAt: '2026-12-09T15:00:00.000Z',
      }),
      makeArticle({
        slug: 'Artigo_Recente_Agora',
        namespace: 0,
        createdAt: '2026-12-10T11:45:00.000Z',
      }),
    ];

    const selected = selectRecentPostedArticlesForBotRoutine(articles, {
      recentHours: 72,
      limit: 20,
      nowMs,
    });

    expect(selected.map(a => a.slug)).toEqual([
      'Artigo_Recente_Agora',
      'Artigo_Recente_Ontem',
    ]);

    // Fallback when no article falls within strict window
    const olderOnly = [
      makeArticle({ slug: 'Mais_Novo_Antigo', createdAt: '2026-11-20T10:00:00.000Z' }),
      makeArticle({ slug: 'Mais_Velho', createdAt: '2026-10-01T10:00:00.000Z' }),
    ];
    const fallbackSelected = selectRecentPostedArticlesForBotRoutine(olderOnly, {
      recentHours: 24,
      limit: 5,
      nowMs,
    });
    expect(fallbackSelected.map(a => a.slug)).toEqual(['Mais_Novo_Antigo', 'Mais_Velho']);
  });

  it('skips non-admin users and executes manual bot routine automatically on sysop/bureaucrat login with session deduplication', async () => {
    const editor: UserSession = {
      id: 'u-editor-1',
      username: 'AnaEditora',
      role: 'editor',
      editCount: 3,
      avatar: 'AE',
    };
    const admin: UserSession = {
      id: 'u-sysop-1',
      username: 'CarlosAdmin',
      role: 'sysop',
      editCount: 40,
      avatar: 'CA',
    };
    const bureaucrat: UserSession = {
      id: 'u-bureaucrat-1',
      username: 'PedroBurocrata',
      role: 'bureaucrat',
      editCount: 100,
      avatar: 'PB',
    };

    const runBotScanMock = vi.fn(
      async (targets: Article[], _conditions?: BotScanCondition) => [
        {
          id: 'res-1',
          articleSlug: targets[0].slug,
          articleTitle: targets[0].title,
          botId: 'citation_bot' as const,
          botName: 'CitationBot',
          severity: 'critical' as const,
          title: 'Sem fontes',
          details: 'Nenhuma referência',
          warningInsertedAtTop: true,
          detectedAt: '2026-12-10T12:00:00.000Z',
        },
      ]
    );
    const recordLogMock = vi.fn(async () => ({}));

    const deps = {
      getBotConfigs: async () => [
        { id: 'citation_bot' as const, enabled: true },
        { id: 'category_bot' as const, enabled: true },
        { id: 'quality_bot' as const, enabled: false },
      ],
      getArticles: async () => [
        makeArticle({
          slug: 'Post_Recente',
          title: 'Post Recente',
          createdAt: '2026-12-10T11:30:00.000Z',
        }),
      ],
      runBotScan: runBotScanMock,
      recordLog: recordLogMock,
    };

    const nowMs = new Date('2026-12-10T12:00:00.000Z').getTime();

    // Regular editor must NOT trigger
    const editorRes = await runAutoBotRoutineOnAdminLogin(editor, { nowMs, deps });
    expect(editorRes.triggered).toBe(false);
    expect(editorRes.reason).toBe('not_privileged');
    expect(runBotScanMock).not.toHaveBeenCalled();

    // Sysop login triggers automatic scan
    const sysopRes = await runAutoBotRoutineOnAdminLogin(admin, { nowMs, deps });
    expect(sysopRes.triggered).toBe(true);
    expect(sysopRes.scannedCount).toBe(1);
    expect(sysopRes.topWarningsInsertedCount).toBe(1);
    expect(runBotScanMock).toHaveBeenCalledTimes(1);
    expect(runBotScanMock).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ slug: 'Post_Recente' })]),
      expect.objectContaining({
        namespace: 0,
        selectedBots: ['citation_bot', 'category_bot'],
        autoInsertTopWarnings: true,
      })
    );
    expect(recordLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTO_LOGIN_SCAN_COMPLETE',
        metadata: expect.objectContaining({
          triggeredByUid: admin.id,
          triggeredByRole: 'sysop',
        }),
      })
    );

    // Repeat call during same session does not re-run
    const repeatRes = await runAutoBotRoutineOnAdminLogin(admin, { nowMs, deps });
    expect(repeatRes.triggered).toBe(false);
    expect(repeatRes.reason).toBe('already_ran_for_session');
    expect(runBotScanMock).toHaveBeenCalledTimes(1);

    // After logout (clear state) + bureaucrat login, runs again
    clearAutoBotLoginState();
    const bureaucratRes = await runAutoBotRoutineOnAdminLogin(bureaucrat, { nowMs, deps });
    expect(bureaucratRes.triggered).toBe(true);
    expect(runBotScanMock).toHaveBeenCalledTimes(2);
  });

  it('integrates with botAgentService.runScan to insert top warnings and author talk-page notices for recent articles on admin login', async () => {
    const authorPage: UserPage = {
      id: 'userpage_author_lucas',
      userId: 'author_lucas',
      username: 'LucasAutor',
      userTag: '#3030',
      displayName: 'LucasAutor#3030',
      slug: 'Usuário:LucasAutor#3030',
      wikitext: 'Perfil',
      role: 'editor',
      avatar: 'LA',
      badges: [],
      userboxes: [],
      talkPosts: [],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    mockUserPages.set(authorPage.id, authorPage);

    const recentArticle = makeArticle({
      slug: 'Novo_Artigo_Sem_Fontes',
      title: 'Novo Artigo Sem Fontes',
      namespace: 0,
      wikitext: 'Texto extenso publicado recentemente sem citações e sem categorias. '.repeat(12),
      createdAt: '2026-12-10T07:00:00.000Z',
      updatedAt: '2026-12-10T07:00:00.000Z',
      categories: [],
      authorUid: 'author_lucas',
      createdBy: 'LucasAutor',
    });

    const savedPayloads: any[] = [];
    botAgentService.setArticleSaver(async payload => {
      savedPayloads.push(payload);
      return { article: { ...recentArticle, wikitext: payload.wikitext } };
    });

    const bureaucrat: UserSession = {
      id: 'bureaucrat_pedro',
      username: 'PedroBurocrata',
      role: 'bureaucrat',
      email: 'pedrohenriquecardonaperes@gmail.com',
      editCount: 99,
      avatar: 'PB',
    };

    const outcome = await runAutoBotRoutineOnAdminLogin(bureaucrat, {
      nowMs: new Date('2026-12-10T08:00:00.000Z').getTime(),
      deps: {
        getBotConfigs: async () => [
          { id: 'citation_bot', enabled: true },
          { id: 'category_bot', enabled: true },
        ],
        getArticles: async () => [recentArticle],
        runBotScan: (arts, cond) => botAgentService.runScan(arts, cond),
      },
    });

    expect(outcome.triggered).toBe(true);
    expect(outcome.scannedSlugs).toEqual(['Novo_Artigo_Sem_Fontes']);
    expect(outcome.topWarningsInsertedCount).toBe(1);
    expect(savedPayloads.length).toBe(1);
    expect(savedPayloads[0].wikitext).toContain('{{Sem fontes|');
    expect(savedPayloads[0].wikitext).toContain('{{Wikificação|');

    const updatedTalkPage = mockUserPages.get('userpage_author_lucas');
    expect(updatedTalkPage.talkPosts).toHaveLength(1);
    expect(updatedTalkPage.talkPosts[0].noticeType).toBe('bot_alert');
    expect(updatedTalkPage.talkPosts[0].text).toContain('{{Aviso|');
    expect(updatedTalkPage.talkPosts[0].text).toContain('{{Sem fontes|');
  });
});

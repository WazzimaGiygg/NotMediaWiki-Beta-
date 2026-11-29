import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';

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
  setDoc: vi.fn(),
  deleteDoc: vi.fn(),
  getDocs: vi.fn(async () => ({ forEach: () => {} })),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import {
  buildArticleDiffHash,
  looksLikeDiffOrRevisionInput,
  parseArticleDiffHash,
  parseDiffLookupInput,
  parseSpecialDiffTarget,
} from '../src/utils/diffLinks';
import { clientParsoid } from '../src/services/parsoid';
import { api } from '../src/api';
import { DiffLookupInput } from '../src/components/DiffLookupInput';
import { SearchResults } from '../src/components/SearchResults';
import { Header } from '../src/components/Header';
import { RecentChangesPage } from '../src/components/RecentChangesPage';
import { EventStreamViewer } from '../src/components/EventStreamViewer';
import { ExtensionsProvider } from '../src/context/ExtensionsContext';
import { Revision, WikiEvent } from '../src/types';

describe('Article Edit Diff Links & Deep-Linking', () => {
  it('builds and parses diff hash URLs and Special:Diff wiki targets accurately', () => {
    const withOld = buildArticleDiffHash('História do Brasil', 'rev-42', 'rev-41');
    expect(withOld).toBe('#/history/Hist%C3%B3ria%20do%20Brasil?diff=rev-42&old=rev-41');
    expect(parseArticleDiffHash(withOld)).toEqual({
      slug: 'História do Brasil',
      diffRevId: 'rev-42',
      oldRevId: 'rev-41',
    });

    expect(parseArticleDiffHash('#/diff/MediaWiki/rev-10/rev-9')).toEqual({
      slug: 'MediaWiki',
      diffRevId: 'rev-10',
      oldRevId: 'rev-9',
    });

    expect(parseSpecialDiffTarget('Especial:Diff/MediaWiki/rev-8/rev-7')).toEqual({
      slug: 'MediaWiki',
      diffRevId: 'rev-8',
      oldRevId: 'rev-7',
    });

    expect(parseSpecialDiffTarget('Special:Diff/rev-5', 'Artigo_Atual')).toEqual({
      slug: 'Artigo_Atual',
      diffRevId: 'rev-5',
    });
  });

  it('parses full URLs, query prefixes, wiki-bracket diff links, and revision IDs safely', () => {
    expect(looksLikeDiffOrRevisionInput('rev-102')).toBe(true);
    expect(looksLikeDiffOrRevisionInput('https://core.wazzimagiygg.com/#/history/MediaWiki?diff=rev-102&old=rev-101')).toBe(true);
    expect(looksLikeDiffOrRevisionInput('Especial:Diff/MediaWiki/rev-8/rev-7')).toBe(true);
    expect(looksLikeDiffOrRevisionInput('MediaWiki')).toBe(false);
    expect(looksLikeDiffOrRevisionInput('<script>alert(1)</script>')).toBe(false);

    expect(
      parseDiffLookupInput('https://core.wazzimagiygg.com/#/history/MediaWiki?diff=rev-102&old=rev-101')
    ).toEqual({
      kind: 'diffLink',
      slug: 'MediaWiki',
      hasExplicitSlug: true,
      diffRevId: 'rev-102',
      oldRevId: 'rev-101',
    });

    expect(parseDiffLookupInput('[[Especial:Diff/MediaWiki/rev-3/rev-2|ver dif]]')).toEqual({
      kind: 'diffLink',
      slug: 'MediaWiki',
      hasExplicitSlug: true,
      diffRevId: 'rev-3',
      oldRevId: 'rev-2',
    });

    expect(parseDiffLookupInput('diff:rev-55')).toEqual({
      kind: 'revId',
      diffRevId: 'rev-55',
    });

    expect(parseDiffLookupInput('?diff=rev-88&old=rev-87')).toEqual({
      kind: 'revId',
      diffRevId: 'rev-88',
      oldRevId: 'rev-87',
    });

    expect(parseDiffLookupInput('rev-102')).toEqual({
      kind: 'revId',
      diffRevId: 'rev-102',
    });

    expect(parseDiffLookupInput('abc999', undefined, { allowBareToken: true })).toEqual({
      kind: 'revId',
      diffRevId: 'abc999',
    });

    expect(parseDiffLookupInput('MediaWiki')).toBeNull();
    expect(parseDiffLookupInput('<script>alert(1)</script>', undefined, { allowBareToken: true })).toBeNull();
  });

  it('validates revision IDs and diff links in api.resolveDiffLookup for valid and invalid targets', async () => {
    const rev102: Revision = {
      id: 'rev-102',
      articleSlug: 'MediaWiki',
      parentRevisionId: 'rev-101',
      wikitext: '== Nova seção ==',
      comment: 'Expansão do artigo',
      author: { id: 'u1', name: 'Burocrata', isBot: false },
      timestamp: '2026-11-29T10:00:00.000Z',
      sha256: 'sha102',
      byteSize: 120,
      isMinor: false,
    };

    const revSpy = vi.spyOn(api, 'getRevisionById').mockImplementation(async id => {
      if (id === 'rev-102') return rev102;
      if (id === 'rev-101') {
        return { ...rev102, id: 'rev-101', parentRevisionId: null };
      }
      return null;
    });
    const listSpy = vi.spyOn(api, 'getRevisions').mockImplementation(async slug => {
      if (slug === 'MediaWiki') return [rev102];
      return [];
    });

    try {
      const validById = await api.resolveDiffLookup('rev-102');
      expect(validById.valid).toBe(true);
      expect(validById.slug).toBe('MediaWiki');
      expect(validById.diffRevId).toBe('rev-102');
      expect(validById.oldRevId).toBe('rev-101');

      const validByLink = await api.resolveDiffLookup('#/diff/MediaWiki/rev-102/rev-101');
      expect(validByLink.valid).toBe(true);
      expect(validByLink.slug).toBe('MediaWiki');
      expect(validByLink.diffRevId).toBe('rev-102');
      expect(validByLink.oldRevId).toBe('rev-101');

      const invalidId = await api.resolveDiffLookup('rev-inexistente-999');
      expect(invalidId.valid).toBe(false);
      expect(invalidId.error).toContain('não encontrada');

      const mismatchSlug = await api.resolveDiffLookup('#/history/OutroArtigo?diff=rev-102');
      expect(mismatchSlug.valid).toBe(false);
      expect(mismatchSlug.error).toContain('não pertence');

      const invalidOld = await api.resolveDiffLookup('#/history/MediaWiki?diff=rev-102&old=rev-missing');
      expect(invalidOld.valid).toBe(false);
      expect(invalidOld.error).toContain('Revisão anterior');
    } finally {
      revSpy.mockRestore();
      listSpy.mockRestore();
    }
  });

  it('renders DiffLookupInput in SearchResults and Header without border-l-4 clutter', () => {
    const panelHtml = renderToStaticMarkup(
      <DiffLookupInput variant="panel" onOpenDiff={() => {}} />
    );
    expect(panelHtml).toContain('data-testid="search-diff-lookup-panel"');
    expect(panelHtml).toContain('data-testid="search-diff-lookup-input"');
    expect(panelHtml).toContain('data-testid="search-diff-lookup-submit"');
    expect(panelHtml).toContain('tabular-nums');
    expect(panelHtml).not.toContain('border-l-4');

    const searchHtml = renderToStaticMarkup(
      <SearchResults
        initialQuery="MediaWiki"
        onNavigateArticle={() => {}}
        onOpenDiff={() => {}}
      />
    );
    expect(searchHtml).toContain('data-testid="search-diff-lookup-input"');
    expect(searchHtml).toContain('Consulta Direta por ID de Revisão ou Link de Diff');

    const headerHtml = renderToStaticMarkup(
      <ExtensionsProvider currentUser={null}>
        <Header
          currentView="home"
          onSelectView={() => {}}
          currentUser={null}
          onUserChanged={() => {}}
          onNavigateArticle={() => {}}
          onOpenSearch={() => {}}
          onOpenNewArticle={() => {}}
          activeArticleSlug="MediaWiki"
          onOpenDiff={() => {}}
        />
      </ExtensionsProvider>
    );
    expect(headerHtml).toContain('data-testid="header-diff-toggle"');
    expect(headerHtml).toContain('Diff / Rev');
  });

  it('parses [[Especial:Diff/...]] wiki links and {{Diff|...}} templates into direct history diff links', () => {
    const wikitext = [
      'Consulte [[Especial:Diff/MediaWiki/rev-3/rev-2|última alteração]].',
      'Ou compare diretamente: [[Special:Diff/rev-9|esta revisão]].',
      'E pelo modelo: {{Diff|página=Enciclopédia|revisão=rev-12|anterior=rev-11|rótulo=ver dif}}.',
    ].join('\n');

    const res = clientParsoid.parse(wikitext, 'Artigo Base');
    expect(res.html).toContain('href="#/history/MediaWiki?diff=rev-3&amp;old=rev-2"');
    expect(res.html).toContain('última alteração');
    expect(res.html).toContain('href="#/history/Artigo_Base?diff=rev-9"');
    expect(res.html).toContain('href="#/history/Enciclop%C3%A9dia?diff=rev-12&amp;old=rev-11"');
    expect(res.html).toContain('ver dif');
  });

  it('renders clickable dif anchors for edits and muted dif labels for new pages in RecentChangesPage', () => {
    const events: WikiEvent[] = [
      {
        id: 'evt-edit-1',
        type: 'edit',
        database: 'ptnotmediawiki',
        page_title: 'MediaWiki',
        page_namespace: 0,
        user_text: 'EditorPrincipal',
        rev_id: 'rev-102',
        rev_timestamp: '2026-11-29T10:00:00.000Z',
        rev_len: 1240,
        rev_sha1: 'abc123',
        rev_minor_edit: false,
        comment: 'Adicionadas referências',
        meta: {
          uri: '',
          request_id: 'req-edit-1',
          dt: '2026-11-29T10:00:00.000Z',
          id: 'evt-edit-1',
          domain: 'pt.notmediawiki.org',
          stream: 'mediawiki.recentchange',
        },
      },
      {
        id: 'evt-new-1',
        type: 'new',
        database: 'ptnotmediawiki',
        page_title: 'Artigo Novo',
        page_namespace: 0,
        user_text: 'CriadoraWiki',
        rev_id: 'rev-201',
        rev_timestamp: '2026-11-29T09:00:00.000Z',
        rev_len: 850,
        rev_sha1: 'def456',
        rev_minor_edit: false,
        comment: 'Criação inicial',
        meta: {
          uri: '',
          request_id: 'req-new-1',
          dt: '2026-11-29T09:00:00.000Z',
          id: 'evt-new-1',
          domain: 'pt.notmediawiki.org',
          stream: 'mediawiki.recentchange',
        },
      },
    ];

    const html = renderToStaticMarkup(
      <RecentChangesPage
        embedded
        initialEvents={events}
        onNavigateArticle={() => {}}
        onOpenHistory={() => {}}
        onOpenDiff={() => {}}
      />
    );

    expect(html).toContain('href="#/history/MediaWiki?diff=rev-102"');
    expect(html).not.toContain('href="#/history/Artigo%20Novo?diff=rev-201"');
    expect(html).toContain('histórico');
  });

  it('renders EventStreamViewer component cleanly alongside diff utilities', () => {
    const html = renderToStaticMarkup(
      <EventStreamViewer onNavigateArticle={() => {}} onOpenDiff={() => {}} />
    );
    expect(html).toContain('Wikimedia EventStreams');
  });
});

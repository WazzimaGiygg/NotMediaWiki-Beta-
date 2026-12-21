import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import {
  MANAGED_FEATURE_EXTENSIONS,
  isFeatureExtensionEnabled,
} from '../src/extensions';
import {
  getMemoryGuardConfig,
  memoryGuardExtension,
  runClientMemoryGuardCleanup,
} from '../src/extensions/memoryGuardExtension';
import { contentService } from '../server/services/content';
import { eventStreamService } from '../server/services/events';
import { revisionService } from '../server/services/revisions';
import {
  createMemoryGuardMiddleware,
  executeMemoryGuardPurge,
  getMemoryGuardStatus,
  resetMemoryGuardForTests,
  updateMemoryGuardPolicy,
} from '../server/middleware/memoryGuard';
import { memoryGuardPolicySchema } from '../server/validation/schemas';

function createMemoryStorage(initial: Record<string, string>): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  const res = {
    setHeader: (name: string, val: string) => {
      headers[name] = String(val);
    },
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (payload: any) => {
      body = payload;
      return res;
    },
    getHeaders: () => headers,
    getStatus: () => statusCode,
    getBody: () => body,
  };
  return res;
}

describe('Extensão MemoryGuard (ext-memory-guard)', () => {
  beforeEach(() => {
    resetMemoryGuardForTests();
  });

  it('está registrada e habilitada por padrão em DEFAULT_EXTENSIONS e MANAGED_FEATURE_EXTENSIONS', () => {
    const ext = DEFAULT_EXTENSIONS.find(e => e.id === 'ext-memory-guard');
    expect(ext).toBeDefined();
    expect(ext?.enabled).toBe(true);
    expect(ext?.category).toBe('infra');
    expect(MANAGED_FEATURE_EXTENSIONS.some(e => e.id === 'ext-memory-guard')).toBe(true);
    expect(isFeatureExtensionEnabled('memoryGuard', DEFAULT_EXTENSIONS)).toBe(true);
    expect(isFeatureExtensionEnabled('memoryGuard', [{ id: 'ext-memory-guard', enabled: false }])).toBe(
      false
    );
  });

  it('valida limites seguros de configuração e garante critical >= soft + 5', () => {
    const defaults = getMemoryGuardConfig(DEFAULT_EXTENSIONS);
    expect(defaults.isActive).toBe(true);
    expect(defaults.softThresholdPercent).toBe(75);
    expect(defaults.criticalThresholdPercent).toBe(90);
    expect(defaults.maxHtmlCacheEntries).toBe(80);
    expect(defaults.maxEventHistory).toBe(120);

    const clamped = getMemoryGuardConfig([
      {
        ...memoryGuardExtension,
        config: memoryGuardExtension.config.map(param => {
          if (param.key === '$wgMemoryGuardSoftThresholdPercent') return { ...param, value: 88 };
          if (param.key === '$wgMemoryGuardCriticalThresholdPercent') return { ...param, value: 70 };
          if (param.key === '$wgMemoryGuardMaxHtmlCacheEntries') return { ...param, value: 2 };
          if (param.key === '$wgMemoryGuardMaxActiveEmbeds') return { ...param, value: 99 };
          return param;
        }),
      },
    ]);
    expect(clamped.softThresholdPercent).toBe(88);
    expect(clamped.criticalThresholdPercent).toBe(93);
    expect(clamped.maxHtmlCacheEntries).toBe(10);
    expect(clamped.maxActiveEmbeds).toBe(8);
  });

  it('aplica limite e purga LRU no cache HTML do ContentService', () => {
    contentService.clearHtmlCache();
    contentService.setMaxHtmlCacheEntries(10);
    const articles = contentService.getAllArticles();
    for (const art of articles) {
      contentService.getRenderedArticle(art.slug);
    }
    const before = contentService.getHtmlCacheStats();
    expect(before.maxEntries).toBe(10);
    expect(before.size).toBeLessThanOrEqual(10);

    const cleared = contentService.clearHtmlCache();
    expect(cleared).toBe(before.size);
    expect(contentService.getHtmlCacheStats().size).toBe(0);
  });

  it('aplica limite e corte de histórico no EventStreamService', () => {
    eventStreamService.setMaxHistory(25);
    for (let i = 0; i < 35; i++) {
      eventStreamService.publish({
        database: 'enwiki',
        page_title: `Pagina_${i}`,
        page_namespace: 0,
        rev_id: `rev-test-${i}`,
        rev_timestamp: new Date().toISOString(),
        rev_sha1: 'abcdef1234567890',
        rev_minor_edit: false,
        rev_len: 100,
        user_text: 'Tester',
        comment: 'Teste de memória',
        type: 'edit',
      });
    }
    const stats = eventStreamService.getHistoryStats();
    expect(stats.storedEvents).toBeLessThanOrEqual(25);

    const trimmed = eventStreamService.trimHistory(10);
    expect(trimmed).toBeGreaterThanOrEqual(0);
    expect(eventStreamService.getHistoryStats().storedEvents).toBeLessThanOrEqual(10);
  });

  it('preserva as revisões mais recentes ao executar pruneOldRevisions', () => {
    const slug = `teste-memoria-${Date.now()}`;
    const baseTime = Date.now() - 10_000;
    for (let i = 0; i < 12; i++) {
      const rev = revisionService.createRevision({
        articleSlug: slug,
        parentRevisionId: null,
        wikitext: `conteúdo ${i}`,
        comment: `rev ${i}`,
        author: { id: 'u1', name: 'Admin', isBot: false },
      });
      rev.timestamp = new Date(baseTime + i * 1000).toISOString();
    }
    const removed = revisionService.pruneOldRevisions(5);
    expect(removed).toBeGreaterThanOrEqual(7);
    const remaining = revisionService.getRevisionsForArticle(slug);
    expect(remaining.length).toBe(5);
    expect(remaining[0].comment).toBe('rev 11');
  });

  it('aciona purga preventiva em pressão elevada e contenção HTTP 503 em pressão crítica para rotas pesadas', () => {
    let fakeHeapRatio = 0.8; // elevado (80% >= 75%)
    const middleware = createMemoryGuardMiddleware({
      readMemoryUsage: () => ({
        heapUsed: Math.round(100 * 1024 * 1024 * fakeHeapRatio),
        heapTotal: 100 * 1024 * 1024,
        rss: 120 * 1024 * 1024,
      }),
      now: () => 1_000_000,
    });

    // Pressão elevada: adiciona header e permite seguir após purga automática
    let nextCalled = false;
    const resElevated = createMockRes();
    middleware(
      { method: 'GET', path: '/api/v1/content/articles' } as any,
      resElevated as any,
      () => {
        nextCalled = true;
      }
    );
    expect(nextCalled).toBe(true);
    expect(resElevated.getHeaders()['X-Wiki-Memory-Guard']).toBe('elevated');
    expect(getMemoryGuardStatus(true).totalAutoPurges).toBe(1);

    // Pressão crítica: rota pesada POST recebe 503 com Retry-After
    fakeHeapRatio = 0.95;
    nextCalled = false;
    const resHeavy = createMockRes();
    middleware(
      { method: 'POST', path: '/api/v1/import/batch' } as any,
      resHeavy as any,
      () => {
        nextCalled = true;
      }
    );
    expect(nextCalled).toBe(false);
    expect(resHeavy.getStatus()).toBe(503);
    expect(resHeavy.getHeaders()['Retry-After']).toBe('15');
    expect(resHeavy.getBody()?.code).toBe('MEMORY_GUARD_OVERLOAD_PROTECTION');

    // Pressão crítica: rota leve GET e /health continuam disponíveis
    const resRead = createMockRes();
    let readPassed = false;
    middleware(
      { method: 'GET', path: '/api/v1/content/articles' } as any,
      resRead as any,
      () => {
        readPassed = true;
      }
    );
    expect(readPassed).toBe(true);

    const resHealth = createMockRes();
    let healthPassed = false;
    middleware({ method: 'GET', path: '/health' } as any, resHealth as any, () => {
      healthPassed = true;
    });
    expect(healthPassed).toBe(true);
  });

  it('executa limpeza manual e valida schema Zod da política', () => {
    const parsedOk = memoryGuardPolicySchema.safeParse({
      enabled: true,
      softThresholdPercent: 70,
      criticalThresholdPercent: 88,
      maxHtmlCacheEntries: 60,
      maxEventHistory: 100,
      maxRssMb: 512,
      shedHeavyRequests: true,
    });
    expect(parsedOk.success).toBe(true);

    const parsedBad = memoryGuardPolicySchema.safeParse({
      softThresholdPercent: 10,
      maxHtmlCacheEntries: 9999,
    });
    expect(parsedBad.success).toBe(false);

    updateMemoryGuardPolicy({ maxHtmlCacheEntries: 40, maxEventHistory: 60 });
    const purge = executeMemoryGuardPurge('manual');
    expect(purge.mode).toBe('manual');
    expect(purge.after.heapTotalMb).toBeGreaterThan(0);
  });

  it('limpa apenas caches descartáveis no localStorage preservando chaves protegidas do usuário', () => {
    const storage = createMemoryStorage({
      notmediawiki_extensions: '[{"id":"ext-memory-guard"}]',
      notmediawiki_theme: 'dark',
      notmediawiki_privacy_consent_v1: '{"accepted":true}',
      notmediawiki_draft_artigo: 'rascunho importante',
      'firebase:authUser:demo': '{"uid":"123"}',
      notmediawiki_cache_old_article: 'x'.repeat(350_000),
      wiki_temp_preview_1: 'y'.repeat(250_000),
    });

    const cfg = getMemoryGuardConfig([
      {
        ...memoryGuardExtension,
        config: memoryGuardExtension.config.map(param =>
          param.key === '$wgMemoryGuardClientMaxStorageKb' ? { ...param, value: 512 } : param
        ),
      },
    ]);

    const result = runClientMemoryGuardCleanup(cfg, { storage, rootElement: null });
    expect(result.removedStorageKeys).toBeGreaterThanOrEqual(1);
    expect(storage.getItem('notmediawiki_extensions')).not.toBeNull();
    expect(storage.getItem('notmediawiki_theme')).not.toBeNull();
    expect(storage.getItem('notmediawiki_privacy_consent_v1')).not.toBeNull();
    expect(storage.getItem('notmediawiki_draft_artigo')).not.toBeNull();
    expect(storage.getItem('firebase:authUser:demo')).not.toBeNull();
    expect(storage.getItem('notmediawiki_cache_old_article')).toBeNull();
  });
});

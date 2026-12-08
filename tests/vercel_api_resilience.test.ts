import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import vercelHandler from '../api/index';
import { api } from '../src/api';
import { discoverTrendingInternetArticlesForWiki } from '../server/services/articleImporter';

const ADMIN_AUTH_HEADER = 'Bearer test-token-wazzima:pedrohenriquecardonaperes@gmail.com';

describe('Vercel serverless API entrypoint & log error resilience', () => {
  const originalFetch = globalThis.fetch;
  const originalVercelEnv = process.env.VERCEL;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalVercelEnv === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = originalVercelEnv;
    }
    vi.restoreAllMocks();
  });

  it('serves all previously failing /api/v1 endpoints cleanly via api/index handler', async () => {
    process.env.VERCEL = '1';

    const articlesRes = await request(vercelHandler as any).get('/api/v1/content/articles');
    expect(articlesRes.status).toBe(200);
    expect(Array.isArray(articlesRes.body?.articles)).toBe(true);

    const recentRevsRes = await request(vercelHandler as any).get('/api/v1/revisions/recent?limit=10');
    expect(recentRevsRes.status).toBe(200);
    expect(Array.isArray(recentRevsRes.body?.revisions)).toBe(true);

    const telemetryRes = await request(vercelHandler as any)
      .post('/api/v1/security/checkuser/telemetry')
      .set('Authorization', ADMIN_AUTH_HEADER)
      .send({ browserTimezone: 'America/Sao_Paulo', language: 'pt-BR' });
    expect(telemetryRes.status).toBe(200);
    expect(telemetryRes.body?.success).toBe(true);

    const pushRes = await request(vercelHandler as any)
      .post('/api/v1/notifications/push-article-edit')
      .set('Authorization', ADMIN_AUTH_HEADER)
      .send({
        articleSlug: 'MediaWiki',
        articleTitle: 'MediaWiki',
        changeSummary: 'Teste de regressão push',
      });
    expect(pushRes.status).toBe(200);
    expect(pushRes.body?.success).toBe(true);

    const saveRes = await request(vercelHandler as any)
      .post('/api/v1/content/articles')
      .set('Authorization', ADMIN_AUTH_HEADER)
      .send({
        slug: 'Artigo_Teste_Vercel_Resiliencia',
        title: 'Artigo Teste Vercel Resiliencia',
        wikitext: 'Conteúdo enciclopédico de teste para validação do gateway.',
        comment: 'Teste automatizado de gateway',
      });
    expect(saveRes.status).toBe(201);
    expect(saveRes.body?.article?.slug).toBe('Artigo_Teste_Vercel_Resiliencia');
  });

  it('normalizes rewritten ?path= query routes in Vercel api/index handler', async () => {
    const res = await request(vercelHandler as any).get('/api?path=v1/content/articles');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body?.articles)).toBe(true);
  });

  it('surfaces clean HTTP error message when API responds with plain-text 500 instead of JSON SyntaxError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response('A server error has occurred', {
        status: 500,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      })
    ) as any;

    await expect(
      api.importArticleFromExternalUrl({ url: 'https://example.com/artigo' })
    ).rejects.toThrow(/Status 500.*A server error has occurred/);

    await expect(
      api.importArticleFromExternalUrl({ url: 'https://example.com/artigo' })
    ).rejects.not.toThrow(/Unexpected token/i);
  });

  it('discovers non-Wikipedia trending articles via public feeds fallback when Gemini key is absent', async () => {
    globalThis.fetch = vi.fn().mockImplementation(async (input: any) => {
      const url = String(input);
      if (url.includes('hn.algolia.com')) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                title: 'Wikipedia Page Should Be Excluded',
                url: 'https://en.wikipedia.org/wiki/Artificial_intelligence',
                points: 500,
                num_comments: 90,
              },
              {
                title: 'Open Research on Distributed Systems',
                url: 'https://engineering.example.org/distributed-systems',
                points: 420,
                num_comments: 75,
                created_at: '2026-12-01T12:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as any;

    const result = await discoverTrendingInternetArticlesForWiki({
      topic: 'Tecnologia',
      language: 'pt',
      limit: 3,
      aiClient: null,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe('Open Research on Distributed Systems');
    expect(result.groundingSources.every(s => !s.url.includes('wikipedia.org'))).toBe(true);
  });
});

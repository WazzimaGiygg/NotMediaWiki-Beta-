import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';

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
  getDocs: vi.fn(async () => ({ forEach: () => {}, docs: [] })),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import app from '../server/app';
import { resetAntiSpamPolicyForTests } from '../server/middleware/antiSpam';
import {
  analyzeSpamContent,
  DEFAULT_ANTI_SPAM_POLICY,
  SlidingWindowAntiSpamTracker,
} from '../src/utils/antiSpamEngine';
import {
  buildSpamBlacklistConfigParams,
  getAntiSpamPolicyFromExtensions,
} from '../src/extensions/antiSpamExtension';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import { hookRunner } from '../src/services/HookRunner';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { AntiSpamDashboard } from '../src/components/admin/AntiSpamDashboard';
import { UserSession } from '../src/types';

describe('Multi-Layer Anti-Spam Protection System', () => {
  afterEach(() => {
    resetAntiSpamPolicyForTests();
  });

  it('allows legitimate encyclopedic articles and allowlisted reference domains', () => {
    const cleanWikitext = `
{{Infobox software
| name = NotMediaWiki
| website = https://core.wazzimagiygg.com
| repository = https://github.com/wazzimagiygg
}}

'''NotMediaWiki''' é uma enciclopédia colaborativa construída em TypeScript.
Consulte também [[MediaWiki]] e https://pt.wikipedia.org/wiki/MediaWiki.
`;

    const res = analyzeSpamContent(
      {
        content: cleanWikitext,
        title: 'NotMediaWiki',
        context: 'article_edit',
        actorKey: 'editor-clean-1',
        userRole: 'editor',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );

    expect(res.allowed).toBe(true);
    expect(res.blocked).toBe(false);
    expect(res.externalLinkCount).toBe(0);
    expect(res.score).toBe(0);
  });

  it('detects and blocks blacklisted domains, URL shorteners, and custom domains', () => {
    const shortenerRes = analyzeSpamContent(
      {
        content: 'Veja os detalhes completos em https://bit.ly/promocao-secreta agora mesmo.',
        context: 'chat_message',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(shortenerRes.blocked).toBe(true);
    expect(shortenerRes.code).toBe('URL_SHORTENER');
    expect(shortenerRes.matchedDomains).toContain('bit.ly');

    const phishingRes = analyzeSpamContent(
      {
        content: 'Resgate seu prêmio em https://grabify.link/xyz123',
        context: 'talk_post',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(phishingRes.blocked).toBe(true);
    expect(phishingRes.code).toBe('BLACKLISTED_DOMAIN');

    const customRes = analyzeSpamContent(
      {
        content: 'Visite https://golpe-custom.example/oferta para ganhar prêmios!',
        context: 'article_edit',
      },
      {
        ...DEFAULT_ANTI_SPAM_POLICY,
        customBlockedDomains: ['golpe-custom.example'],
      }
    );
    expect(customRes.blocked).toBe(true);
    expect(customRes.matchedDomains).toContain('golpe-custom.example');
  });

  it('blocks scam/SEO spam keywords, external link floods, and structural repetition floods', () => {
    const scamRes = analyzeSpamContent(
      {
        content: 'Participe do free crypto giveaway e double your bitcoin enviando para nossa carteira!',
        context: 'article_edit',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(scamRes.blocked).toBe(true);
    expect(scamRes.code).toBe('SPAM_KEYWORD');

    const chatLinkFlood = analyzeSpamContent(
      {
        content: 'Confira https://site-a.example https://site-b.example https://site-c.example',
        context: 'chat_message',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(chatLinkFlood.blocked).toBe(true);
    expect(chatLinkFlood.code).toBe('EXTERNAL_LINK_FLOOD');

    const charFlood = analyzeSpamContent(
      {
        content: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAA spam flood no artigo!',
        context: 'article_edit',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(charFlood.blocked).toBe(true);
    expect(charFlood.code).toBe('CHAR_REPETITION_FLOOD');

    const wordFlood = analyzeSpamContent(
      {
        content: 'compre compre compre compre compre compre compre compre compre agora',
        context: 'talk_post',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(wordFlood.blocked).toBe(true);
    expect(wordFlood.code).toBe('WORD_REPETITION_FLOOD');
  });

  it('blocks honeypot form bot submissions regardless of user role', () => {
    const hpRes = analyzeSpamContent(
      {
        content: 'Texto perfeitamente inocente.',
        context: 'article_create',
        userRole: 'bureaucrat',
        honeypotValue: 'http://spam-bot.example',
      },
      DEFAULT_ANTI_SPAM_POLICY
    );
    expect(hpRes.blocked).toBe(true);
    expect(hpRes.code).toBe('HONEYPOT_TRIGGERED');
  });

  it('enforces sliding-window cooldown, duplicate guard, and burst limits per actor', () => {
    const tracker = new SlidingWindowAntiSpamTracker();
    const policy = {
      ...DEFAULT_ANTI_SPAM_POLICY,
      cooldownSecondsChat: 3,
      maxChatMessagesPerMinute: 4,
      duplicateWindowSeconds: 60,
    };

    const t0 = 1_700_000_000_000;
    const first = analyzeSpamContent(
      { content: 'Olá comunidade, tudo bem?', context: 'chat_message', actorKey: 'u1', userRole: 'editor', nowMs: t0 },
      policy,
      tracker
    );
    expect(first.allowed).toBe(true);
    tracker.recordSubmission('u1', 'chat_message', 'Olá comunidade, tudo bem?', t0);

    // Within 3s cooldown
    const tooFast = analyzeSpamContent(
      { content: 'Segunda mensagem rápida', context: 'chat_message', actorKey: 'u1', userRole: 'editor', nowMs: t0 + 1000 },
      policy,
      tracker
    );
    expect(tooFast.blocked).toBe(true);
    expect(tooFast.code).toBe('RATE_LIMIT_COOLDOWN');
    expect(tooFast.retryAfterSeconds).toBe(2);

    // Exact duplicate after cooldown
    const dup = analyzeSpamContent(
      { content: 'Olá comunidade, tudo bem?', context: 'chat_message', actorKey: 'u1', userRole: 'editor', nowMs: t0 + 5000 },
      policy,
      tracker
    );
    expect(dup.blocked).toBe(true);
    expect(dup.code).toBe('DUPLICATE_SUBMISSION');

    // Burst limit after 4 messages within 1 minute
    for (let i = 1; i <= 3; i += 1) {
      tracker.recordSubmission('u1', 'chat_message', `Mensagem distinta número ${i} para burst`, t0 + i * 5000);
    }
    const burst = analyzeSpamContent(
      { content: 'Quinta mensagem no mesmo minuto', context: 'chat_message', actorKey: 'u1', userRole: 'editor', nowMs: t0 + 25000 },
      policy,
      tracker
    );
    expect(burst.blocked).toBe(true);
    expect(burst.code).toBe('RATE_LIMIT_BURST');
  });

  it('wires SpamBlacklist config parameters and MediaWiki HookRunner EditFilterMergedContent', async () => {
    const policy = getAntiSpamPolicyFromExtensions(DEFAULT_EXTENSIONS);
    expect(policy.enabled).toBe(true);
    expect(policy.scoreThreshold).toBe(60);
    expect(policy.blockUrlShorteners).toBe(true);

    const rebuilt = buildSpamBlacklistConfigParams({ sensitivity: 'strict', customBlockedDomains: ['bad.example'] });
    expect(rebuilt.find(p => p.key === '$wgSpamBlockedDomains')?.value).toBe('bad.example');

    const badCtx: Record<string, any> = {
      wikitext: 'Visite https://tinyurl.com/spam-link para ganhar cripto grátis!',
      title: 'Artigo Spam',
    };
    const passedBad = await hookRunner.run('EditFilterMergedContent', badCtx);
    expect(passedBad).toBe(false);
    expect(badCtx.error).toContain('SpamBlacklist');

    const goodCtx: Record<string, any> = {
      wikitext: '== Referências ==\nTexto enciclopédico válido sobre algoritmos.',
      title: 'Algoritmos',
    };
    const passedGood = await hookRunner.run('EditFilterMergedContent', goodCtx);
    expect(passedGood).toBe(true);
  });

  it('blocks spammy article writes, honeypot requests, and rapid floods on Express API Gateway with proper RBAC', async () => {
    // 1. Spam URL rejected with 403
    const spamArticleRes = await request(app)
      .post('/api/v1/content/articles')
      .set('Authorization', 'Bearer test-token-spammer-1:spammer@example.com')
      .send({
        slug: 'Spam_Test_Page',
        title: 'Spam Test Page',
        wikitext: 'Clique em https://bit.ly/spam-offer e participe do free crypto giveaway!',
      });
    expect(spamArticleRes.status).toBe(403);
    expect(spamArticleRes.body.extension).toBe('ext-spamblacklist');
    expect(spamArticleRes.body.code).toBe('URL_SHORTENER');

    // 2. Honeypot field rejected with 403
    const hpArticleRes = await request(app)
      .post('/api/v1/content/articles')
      .set('Authorization', 'Bearer test-token-spammer-2:bot@example.com')
      .send({
        slug: 'Bot_HP_Page',
        title: 'Bot HP Page',
        wikitext: 'Conteúdo aparentemente normal mas preenchido por bot.',
        website_hp: 'https://bot-auto-fill.example',
      });
    expect(hpArticleRes.status).toBe(403);
    expect(hpArticleRes.body.code).toBe('HONEYPOT_TRIGGERED');

    // 3. Rapid second edit by same non-admin editor hits 429 cooldown
    const firstValid = await request(app)
      .post('/api/v1/content/articles')
      .set('Authorization', 'Bearer test-token-rapid-editor:rapid@example.com')
      .send({
        slug: 'Legit_First_Save',
        title: 'Legit First Save',
        wikitext: '== Seção ==\nConteúdo legítimo inicial sem spam.',
      });
    expect(firstValid.status).toBe(201);

    const rapidSecond = await request(app)
      .post('/api/v1/content/articles')
      .set('Authorization', 'Bearer test-token-rapid-editor:rapid@example.com')
      .send({
        slug: 'Legit_Second_Save',
        title: 'Legit Second Save',
        wikitext: '== Seção ==\nOutra edição feita em menos de 1 segundo.',
      });
    expect(rapidSecond.status).toBe(429);
    expect(rapidSecond.body.code).toBe('RATE_LIMIT_COOLDOWN');
    expect(rapidSecond.headers['retry-after']).toBeDefined();

    // 4. Bureaucrat RBAC on /security/antispam routes
    const unauthPost = await request(app).post('/api/v1/security/antispam').send({ enabled: false });
    expect(unauthPost.status).toBe(401);

    const editorPost = await request(app)
      .post('/api/v1/security/antispam')
      .set('Authorization', 'Bearer test-token-editor:editor@example.com')
      .send({ enabled: false });
    expect(editorPost.status).toBe(403);

    const adminUpdate = await request(app)
      .post('/api/v1/security/antispam')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        sensitivity: 'strict',
        customBlockedDomains: ['dominio-banido-teste.xyz'],
      });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.policy.customBlockedDomains).toContain('dominio-banido-teste.xyz');

    const sandboxCheck = await request(app)
      .post('/api/v1/security/antispam/check')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        content: 'Visite https://dominio-banido-teste.xyz agora!',
        context: 'article_edit',
      });
    expect(sandboxCheck.status).toBe(200);
    expect(sandboxCheck.body.result.blocked).toBe(true);

    const publicStatus = await request(app).get('/api/v1/security/antispam/status');
    expect(publicStatus.status).toBe(200);
    expect(publicStatus.body.recentBlockedAttempts).toBeUndefined();

    const adminStatus = await request(app)
      .get('/api/v1/security/antispam/status')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com');
    expect(adminStatus.status).toBe(200);
    expect(Array.isArray(adminStatus.body.recentBlockedAttempts)).toBe(true);
    expect(adminStatus.body.recentBlockedAttempts.length).toBeGreaterThan(0);
  });

  it('renders AntiSpamDashboard inside DevAdminDashboard and enforces /spam_incidents schema in firestore.rules', () => {
    const bureaucratUser: UserSession = {
      id: 'uid_bureaucrat_antispam',
      username: 'PedroBurocrata',
      role: 'bureaucrat',
      editCount: 50,
      avatar: 'PB',
      email: 'pedrohenriquecardonaperes@gmail.com',
    };

    const html = renderToStaticMarkup(
      <DevAdminDashboard
        activeArticleSlug="MediaWiki"
        currentUser={bureaucratUser}
        onNavigateArticle={() => {}}
        onBackToReader={() => {}}
        initialTab="antispam"
      />
    );
    expect(html).toContain('Proteção Anti-Spam');
    expect(html).toContain('Central de Proteção Anti-Spam (SpamBlacklist v3)');
    expect(html).toContain('Simulador do Detector Anti-Spam');

    const directHtml = renderToStaticMarkup(<AntiSpamDashboard currentUser={bureaucratUser} />);
    expect(directHtml).toContain('data-testid="antispam-dashboard"');

    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
    );

    expect(rules).toContain('function isValidSpamIncident(data, incidentId)');
    expect(rules).toContain('match /spam_incidents/{incidentId}');
    expect(rules).toContain('allow update: if false;');
    expect(blueprint.entities.SpamIncident).toBeDefined();
    expect(blueprint.firestore['/spam_incidents/{incidentId}']).toBeDefined();
  });
});

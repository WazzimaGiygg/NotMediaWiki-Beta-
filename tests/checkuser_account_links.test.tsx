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
import { resetCheckUserServerStoreForTests } from '../server/middleware/checkUserEvaluator';
import {
  evaluateAllAccountLinks,
  evaluateAccountLinksForTarget,
  hashTelemetryToken,
  matchesRangeBlock,
  findMatchingRangeBlocks,
  compareTwoAccountsDetailed,
  buildAnonymizedCheckUserDossierMarkdown,
} from '../src/utils/accountLinkEvaluator';
import { CheckUserVerification } from '../src/components/admin/CheckUserVerification';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { UserManagement } from '../src/components/UserManagement';
import {
  AccountTelemetrySnapshot,
  AccountVerificationRecord,
  UserSession,
  WikiEvent,
} from '../src/types';

describe('CheckUser Account Verification & Automatic Linked-Account Evaluation', () => {
  afterEach(() => {
    resetCheckUserServerStoreForTests();
  });

  it('detects multi-signal linked accounts, ban evasion, and clusters automatically', () => {
    const baseTime = new Date('2026-10-12T15:00:00Z').getTime();

    const users: UserSession[] = [
      {
        id: 'u-banned-1',
        username: 'VandalMaster',
        role: 'editor',
        editCount: 40,
        avatar: 'VM',
        email: 'carlos.silva@gmail.com',
        isBanned: true,
        lastLoginAt: new Date(baseTime).toISOString(),
      },
      {
        id: 'u-sock-2',
        username: 'VandalMaster_alt',
        role: 'editor',
        editCount: 5,
        avatar: 'VA',
        email: 'carlossilva+wiki2@gmail.com',
        isBanned: false,
        lastLoginAt: new Date(baseTime + 4 * 60_000).toISOString(),
      },
      {
        id: 'u-sock-3',
        username: 'CloneEdits99',
        role: 'editor',
        editCount: 3,
        avatar: 'CE',
        email: 'outro.contato@example.org',
        isBanned: false,
        lastLoginAt: new Date(baseTime + 8 * 60_000).toISOString(),
      },
      {
        id: 'u-legit-4',
        username: 'HistoriadoraSul',
        role: 'editor',
        editCount: 120,
        avatar: 'HS',
        email: 'maria.hist@universidade.edu.br',
        isBanned: false,
      },
    ];

    const sharedIpHash = hashTelemetryToken('ip:189.34.120.45');
    const sharedDevHash = hashTelemetryToken('dev:Chrome/Windows|1920x1080x24|pt-BR|America/Sao_Paulo');
    const sharedWebrtcHash = hashTelemetryToken('webrtc:189.34.120.45');

    const telemetry: AccountTelemetrySnapshot[] = [
      {
        id: 'u-banned-1',
        userId: 'u-banned-1',
        username: 'VandalMaster',
        ipHash: sharedIpHash,
        subnetPrefix: '189.34.120.0/24',
        asn: 'AS28573',
        isp: 'Claro',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: sharedDevHash,
        webrtcHash: sharedWebrtcHash,
        lastSeenAt: new Date(baseTime).toISOString(),
      },
      {
        id: 'u-sock-2',
        userId: 'u-sock-2',
        username: 'VandalMaster_alt',
        ipHash: sharedIpHash,
        subnetPrefix: '189.34.120.0/24',
        asn: 'AS28573',
        isp: 'Claro',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: sharedDevHash,
        webrtcHash: sharedWebrtcHash,
        lastSeenAt: new Date(baseTime + 4 * 60_000).toISOString(),
      },
      {
        id: 'u-sock-3',
        userId: 'u-sock-3',
        username: 'CloneEdits99',
        ipHash: hashTelemetryToken('ip:189.34.120.88'),
        subnetPrefix: '189.34.120.0/24',
        asn: 'AS28573',
        isp: 'Claro',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: sharedDevHash,
        lastSeenAt: new Date(baseTime + 8 * 60_000).toISOString(),
      },
      {
        id: 'u-legit-4',
        userId: 'u-legit-4',
        username: 'HistoriadoraSul',
        ipHash: hashTelemetryToken('ip:200.19.44.12'),
        subnetPrefix: '200.19.44.0/24',
        asn: 'AS18881',
        isp: 'Vivo',
        city: 'Porto Alegre',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Firefox/Linux',
        screenProfile: '2560x1440x24',
        language: 'en-US',
        deviceSignatureHash: hashTelemetryToken('dev:Firefox/Linux|2560x1440x24|en-US'),
        lastSeenAt: new Date(baseTime - 3600_000).toISOString(),
      },
    ];

    const events: WikiEvent[] = [
      {
        id: 'evt-1',
        meta: {
          uri: '/wiki/Artigo_Disputado',
          request_id: 'r1',
          id: 'evt-1',
          dt: new Date(baseTime + 2 * 60_000).toISOString(),
          domain: 'notmediawiki',
          stream: 'recentchange',
        },
        database: 'ptwiki',
        page_title: 'Artigo_Disputado',
        page_namespace: 0,
        rev_id: 'rev-1',
        rev_timestamp: new Date(baseTime + 2 * 60_000).toISOString(),
        rev_sha1: 'abc',
        rev_minor_edit: false,
        rev_len: 1024,
        user_text: 'VandalMaster',
        comment: 'Reversao coordenada imediata',
        type: 'edit',
      },
      {
        id: 'evt-2',
        meta: {
          uri: '/wiki/Artigo_Disputado',
          request_id: 'r2',
          id: 'evt-2',
          dt: new Date(baseTime + 6 * 60_000).toISOString(),
          domain: 'notmediawiki',
          stream: 'recentchange',
        },
        database: 'ptwiki',
        page_title: 'Artigo_Disputado',
        page_namespace: 0,
        rev_id: 'rev-2',
        rev_timestamp: new Date(baseTime + 6 * 60_000).toISOString(),
        rev_sha1: 'def',
        rev_minor_edit: false,
        rev_len: 1090,
        user_text: 'VandalMaster_alt',
        comment: 'Reversao coordenada imediata',
        type: 'edit',
      },
      {
        id: 'evt-3',
        meta: {
          uri: '/wiki/Artigo_Disputado',
          request_id: 'r3',
          id: 'evt-3',
          dt: new Date(baseTime + 9 * 60_000).toISOString(),
          domain: 'notmediawiki',
          stream: 'recentchange',
        },
        database: 'ptwiki',
        page_title: 'Artigo_Disputado',
        page_namespace: 0,
        rev_id: 'rev-3',
        rev_timestamp: new Date(baseTime + 9 * 60_000).toISOString(),
        rev_sha1: 'ghi',
        rev_minor_edit: false,
        rev_len: 1120,
        user_text: 'CloneEdits99',
        comment: 'Reversao coordenada imediata',
        type: 'edit',
      },
    ];

    const report = evaluateAllAccountLinks({
      users,
      telemetry,
      events,
      spamIncidents: [
        { actorId: 'u-banned-1', actorName: 'VandalMaster', matchedDomains: ['bit.ly'] },
        { actorId: 'u-sock-3', actorName: 'CloneEdits99', matchedDomains: ['bit.ly'] },
      ],
      config: { minPairScore: 25, temporalWindowMinutes: 30 },
    });

    expect(report.totalAccountsAnalyzed).toBe(4);
    expect(report.stats.banEvasionAlertsCount).toBeGreaterThanOrEqual(2);
    expect(report.clusters.length).toBe(1);
    expect(report.clusters[0].memberIds).toContain('u-banned-1');
    expect(report.clusters[0].memberIds).toContain('u-sock-2');
    expect(report.clusters[0].memberIds).toContain('u-sock-3');
    expect(report.clusters[0].memberIds).not.toContain('u-legit-4');
    expect(report.clusters[0].hasBannedMember).toBe(true);

    const sockProposal = report.verificationProposals.find(v => v.userId === 'u-sock-2');
    expect(sockProposal?.verificationStatus).toBe('bloqueada_evasao');
    expect(sockProposal?.trustLevel).toBe('restrito');
    expect(sockProposal?.autoRiskScore).toBeGreaterThanOrEqual(80);

    const targetQuery = evaluateAccountLinksForTarget('VandalMaster_alt', {
      users,
      telemetry,
      events,
    });
    expect(targetQuery.matchedUser?.id).toBe('u-sock-2');
    expect(targetQuery.relatedAccounts.some(r => r.userId === 'u-banned-1')).toBe(true);
    expect(targetQuery.heuristicConfidence).toBeGreaterThanOrEqual(80);
  });

  it('respects declared legitimate alternate accounts and excludes false positives from risk alerts', () => {
    const users: UserSession[] = [
      { id: 'u-main', username: 'EditorPrincipal', role: 'editor', editCount: 90, avatar: 'EP' },
      { id: 'u-bot', username: 'EditorPrincipalBot', role: 'bot', editCount: 20, avatar: 'EB' },
    ];
    const tel: AccountTelemetrySnapshot[] = [
      {
        id: 'u-main',
        userId: 'u-main',
        username: 'EditorPrincipal',
        ipHash: hashTelemetryToken('ip:177.22.10.5'),
        subnetPrefix: '177.22.10.0/24',
        asn: 'AS1234',
        isp: 'ISP-Test',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Linux',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: 'dev_same_1',
        lastSeenAt: new Date().toISOString(),
      },
      {
        id: 'u-bot',
        userId: 'u-bot',
        username: 'EditorPrincipalBot',
        ipHash: hashTelemetryToken('ip:177.22.10.5'),
        subnetPrefix: '177.22.10.0/24',
        asn: 'AS1234',
        isp: 'ISP-Test',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Linux',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: 'dev_same_1',
        lastSeenAt: new Date().toISOString(),
      },
    ];
    const existingVerifs: AccountVerificationRecord[] = [
      {
        id: 'u-bot',
        userId: 'u-bot',
        username: 'EditorPrincipalBot',
        verificationStatus: 'conta_alternativa_declarada',
        trustLevel: 'alto',
        autoRiskScore: 0,
        linkedAccountIds: ['u-main'],
        linkedUsernames: ['EditorPrincipal'],
        declaredPrimaryAccount: 'EditorPrincipal',
        evidenceSummary: 'Bot declarado',
        autoEvaluatedAt: new Date().toISOString(),
        reviewedBy: 'Burocrata',
        updatedAt: new Date().toISOString(),
      },
    ];

    const report = evaluateAllAccountLinks({
      users,
      telemetry: tel,
      existingVerifications: existingVerifs,
    });
    expect(report.pairs.length).toBe(1);
    expect(report.pairs[0].status).toBe('conta_alternativa_legitima');
    expect(report.stats.suspiciousPairsCount).toBe(0);
  });

  it('enforces RBAC and persists evaluations & verification updates on CheckUser API routes', async () => {
    // 1. Unauthenticated blocked
    const unauth = await request(app).get('/api/v1/security/checkuser/verifications');
    expect(unauth.status).toBe(401);

    // 2. Editor can record own telemetry, but cannot run CheckUser evaluation or read list
    const telEditor = await request(app)
      .post('/api/v1/security/checkuser/telemetry')
      .set('Authorization', 'Bearer test-token-cu-editor:editor@example.com')
      .set('x-forwarded-for', '189.50.60.10')
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0')
      .send({
        browserTimezone: 'America/Sao_Paulo',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        asn: 'AS28573',
      });
    expect(telEditor.status).toBe(200);
    expect(telEditor.body.snapshot.subnetPrefix).toBe('189.50.60.0/24');

    const forbiddenEval = await request(app)
      .post('/api/v1/security/checkuser/evaluate-links')
      .set('Authorization', 'Bearer test-token-cu-editor:editor@example.com')
      .send({});
    expect(forbiddenEval.status).toBe(403);

    // 3. Bureaucrat evaluates synthetic + live accounts and updates pair & verification statuses
    const evalRes = await request(app)
      .post('/api/v1/security/checkuser/evaluate-links')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        minPairScore: 25,
        users: [
          { id: 'cu-a', username: 'AlphaOne', role: 'editor', editCount: 20, avatar: 'AO' },
          { id: 'cu-b', username: 'AlphaOne_clone', role: 'editor', editCount: 2, avatar: 'AC' },
        ],
        telemetry: [
          {
            id: 'cu-a',
            userId: 'cu-a',
            username: 'AlphaOne',
            ipHash: 'h_same',
            subnetPrefix: '191.10.20.0/24',
            asn: 'AS9999',
            browserTimezone: 'America/Sao_Paulo',
            userAgentFamily: 'Chrome/Windows',
            deviceSignatureHash: 'dev_same',
            lastSeenAt: new Date().toISOString(),
          },
          {
            id: 'cu-b',
            userId: 'cu-b',
            username: 'AlphaOne_clone',
            ipHash: 'h_same',
            subnetPrefix: '191.10.20.0/24',
            asn: 'AS9999',
            browserTimezone: 'America/Sao_Paulo',
            userAgentFamily: 'Chrome/Windows',
            deviceSignatureHash: 'dev_same',
            lastSeenAt: new Date().toISOString(),
          },
        ],
      });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.report.pairs.length).toBeGreaterThanOrEqual(1);
    const detectedPair = evalRes.body.report.pairs.find(
      (p: any) => p.accountAId === 'cu-a' && p.accountBId === 'cu-b'
    );
    expect(detectedPair).toBeDefined();
    expect(detectedPair.score).toBeGreaterThanOrEqual(70);

    const listRes = await request(app)
      .get('/api/v1/security/checkuser/verifications')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com');
    expect(listRes.status).toBe(200);
    expect(listRes.body.evaluations.length).toBeGreaterThanOrEqual(1);

    const updatePairRes = await request(app)
      .post(`/api/v1/security/checkuser/links/${encodeURIComponent(detectedPair.id)}/status`)
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({ status: 'confirmado_vinculo', notes: 'Confirmado via API test' });
    expect(updatePairRes.status).toBe(200);
    expect(updatePairRes.body.evaluation.status).toBe('confirmado_vinculo');

    const updateVerifRes = await request(app)
      .post('/api/v1/security/checkuser/verifications/cu-b')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        username: 'AlphaOne_clone',
        verificationStatus: 'fantoche_confirmado',
        trustLevel: 'restrito',
        notes: 'Fantoche confirmado em auditoria',
      });
    expect(updateVerifRes.status).toBe(200);
    expect(updateVerifRes.body.verification.verificationStatus).toBe('fantoche_confirmado');
  });

  it('renders upgraded CheckUserVerification console inside DevAdminDashboard and UserManagement without errors', () => {
    const bureaucratUser: UserSession = {
      id: 'uid_bureaucrat_cu',
      username: 'PedroBurocrata',
      role: 'bureaucrat',
      editCount: 50,
      avatar: 'PB',
      email: 'pedrohenriquecardonaperes@gmail.com',
    };

    const cuHtml = renderToStaticMarkup(<CheckUserVerification currentUser={bureaucratUser} />);
    expect(cuHtml).toContain('Gestão de Verificação de Contas');
    expect(cuHtml).toContain('Executar Varredura Automática');
    expect(cuHtml).toContain('Avaliação Automática de Vínculos');
    expect(cuHtml).toContain('Comparador 2x');
    expect(cuHtml).toContain('Gestão de Verificações');
    expect(cuHtml).toContain('Bloqueios CIDR/ASN');
    expect(cuHtml).toContain('Cruzamento de IPs');
    expect(cuHtml).toContain('Log CheckUser');

    const dashHtml = renderToStaticMarkup(
      <DevAdminDashboard
        activeArticleSlug="MediaWiki"
        currentUser={bureaucratUser}
        onNavigateArticle={() => {}}
        onBackToReader={() => {}}
        initialTab="checkuser"
      />
    );
    expect(dashHtml).toContain('Avaliação Automática de Vínculos');

    const umHtml = renderToStaticMarkup(<UserManagement currentUser={bureaucratUser} />);
    expect(umHtml).toContain('CheckUser (Fantoches)');

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
    );
    expect(blueprint.entities.AccountTelemetrySnapshot).toBeDefined();
    expect(blueprint.entities.AccountVerificationRecord).toBeDefined();
    expect(blueprint.entities.LinkedAccountEvaluation).toBeDefined();
    expect(blueprint.entities.CheckUserRangeBlock).toBeDefined();
    expect(blueprint.entities.CheckUserAuditLog).toBeDefined();
    expect(blueprint.firestore['/account_telemetry/{userId}']).toBeDefined();
    expect(blueprint.firestore['/account_verifications/{userId}']).toBeDefined();
    expect(blueprint.firestore['/linked_account_evaluations/{evalId}']).toBeDefined();
    expect(blueprint.firestore['/checkuser_range_blocks/{blockId}']).toBeDefined();
    expect(blueprint.firestore['/checkuser_audit_logs/{logId}']).toBeDefined();
  });

  it('matches IPv4 CIDR bitmasks and ASN range blocks while ignoring expired or inactive rules', () => {
    const now = Date.now();
    const cidr24Block = {
      id: 'rb-cidr-24',
      pattern: '198.51.100.0/24',
      blockType: 'cidr' as const,
      scope: 'editing' as const,
      reason: 'Abuso persistente de fantoches',
      active: true,
      hitCount: 0,
      createdBy: 'Admin',
      createdByUid: 'uid-admin',
      createdAt: new Date(now - 60_000).toISOString(),
      updatedAt: new Date(now - 60_000).toISOString(),
    };
    const cidr16Block = {
      ...cidr24Block,
      id: 'rb-cidr-16',
      pattern: '10.20.0.0/16',
    };
    const asnBlock = {
      ...cidr24Block,
      id: 'rb-asn',
      pattern: 'AS28573',
      blockType: 'asn' as const,
    };
    const expiredBlock = {
      ...cidr24Block,
      id: 'rb-expired',
      expiresAt: new Date(now - 1000).toISOString(),
    };
    const inactiveBlock = {
      ...cidr24Block,
      id: 'rb-inactive',
      active: false,
    };

    expect(matchesRangeBlock({ ipOrSubnet: '198.51.100.42' }, cidr24Block, now)).toBe(true);
    expect(matchesRangeBlock({ ipOrSubnet: '198.51.100.0/24' }, cidr24Block, now)).toBe(true);
    expect(matchesRangeBlock({ ipOrSubnet: '198.51.101.42' }, cidr24Block, now)).toBe(false);
    expect(matchesRangeBlock({ ipOrSubnet: '10.20.88.5' }, cidr16Block, now)).toBe(true);
    expect(matchesRangeBlock({ ipOrSubnet: '10.21.0.1' }, cidr16Block, now)).toBe(false);
    expect(matchesRangeBlock({ asn: '28573' }, asnBlock, now)).toBe(true);
    expect(matchesRangeBlock({ asn: 'AS99999' }, asnBlock, now)).toBe(false);
    expect(matchesRangeBlock({ ipOrSubnet: '198.51.100.42' }, expiredBlock, now)).toBe(false);
    expect(matchesRangeBlock({ ipOrSubnet: '198.51.100.42' }, inactiveBlock, now)).toBe(false);

    const hits = findMatchingRangeBlocks(
      { ipOrSubnet: '198.51.100.99', asn: 'AS28573' },
      [cidr24Block, cidr16Block, asnBlock, expiredBlock, inactiveBlock],
      now
    );
    expect(hits.map(h => h.id)).toEqual(['rb-cidr-24', 'rb-asn']);
  });

  it('builds side-by-side comparison, 24h buckets, coordinated ping-pong timeline, and anonymized dossier markdown', () => {
    const t0 = new Date('2026-10-15T14:00:00Z').getTime();
    const users: UserSession[] = [
      { id: 'cmp-a', username: 'ContaAlpha', role: 'editor', editCount: 15, avatar: 'CA' },
      { id: 'cmp-b', username: 'ContaAlpha_2', role: 'editor', editCount: 7, avatar: 'C2' },
    ];
    const events: WikiEvent[] = [
      {
        id: 'ce-1',
        meta: { uri: '/wiki/Pagina_X', request_id: '1', id: 'ce-1', dt: new Date(t0).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Pagina_X',
        page_namespace: 0,
        rev_id: 'r-1',
        rev_timestamp: new Date(t0).toISOString(),
        rev_sha1: 's1',
        rev_minor_edit: false,
        rev_len: 500,
        user_text: 'ContaAlpha',
        comment: 'Edicao 1',
        type: 'edit',
      },
      {
        id: 'ce-2',
        meta: { uri: '/wiki/Pagina_X', request_id: '2', id: 'ce-2', dt: new Date(t0 + 3 * 60_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Pagina_X',
        page_namespace: 0,
        rev_id: 'r-2',
        rev_timestamp: new Date(t0 + 3 * 60_000).toISOString(),
        rev_sha1: 's2',
        rev_minor_edit: false,
        rev_len: 540,
        user_text: 'ContaAlpha_2',
        comment: 'Edicao 2 imediata',
        type: 'edit',
      },
    ];
    const telemetry: AccountTelemetrySnapshot[] = [
      {
        id: 'cmp-a',
        userId: 'cmp-a',
        username: 'ContaAlpha',
        ipHash: 'h_shared_cmp',
        subnetPrefix: '177.80.12.0/24',
        asn: 'AS26599',
        isp: 'Vivo',
        city: 'Curitiba',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: 'dev_shared_cmp',
        lastSeenAt: new Date(t0).toISOString(),
      },
      {
        id: 'cmp-b',
        userId: 'cmp-b',
        username: 'ContaAlpha_2',
        ipHash: 'h_shared_cmp',
        subnetPrefix: '177.80.12.0/24',
        asn: 'AS26599',
        isp: 'Vivo',
        city: 'Curitiba',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: 'dev_shared_cmp',
        lastSeenAt: new Date(t0 + 3 * 60_000).toISOString(),
      },
    ];

    const comparison = compareTwoAccountsDetailed('cmp-a', 'cmp-b', {
      users,
      telemetry,
      events,
      config: { temporalWindowMinutes: 15 },
    });
    expect(comparison).not.toBeNull();
    expect(comparison!.sharedArticles).toContain('pagina_x');
    expect(comparison!.coordinatedBurstCount).toBeGreaterThanOrEqual(1);
    expect(comparison!.timeline.every(item => item.isCoordinatedBurst)).toBe(true);
    expect(comparison!.hourBucketsA[14]).toBe(1);
    expect(comparison!.hourBucketsB[14]).toBe(1);

    const md = buildAnonymizedCheckUserDossierMarkdown({
      title: 'Auditoria ContaAlpha',
      generatedBy: 'PedroBurocrata',
      comparison,
    });
    expect(md).toContain('# Dossiê Confidencial CheckUser');
    expect(md).toContain('ContaAlpha ↔ ContaAlpha_2');
    expect(md).toContain('177.80.12.0/24');
    expect(md).not.toContain('177.80.12.5');
  });

  it('enforces range blocks on editing routes, exposes comparison API, and records immutable CheckUser audit logs', async () => {
    // 1. Unauthenticated / non-admin RBAC guards
    const unauthBlocks = await request(app).get('/api/v1/security/checkuser/range-blocks');
    expect(unauthBlocks.status).toBe(401);

    const editorLogs = await request(app)
      .get('/api/v1/security/checkuser/audit-logs')
      .set('Authorization', 'Bearer test-token-cu-ed2:ed2@example.com');
    expect(editorLogs.status).toBe(403);

    // 2. Register telemetry for two test accounts
    await request(app)
      .post('/api/v1/security/checkuser/telemetry')
      .set('Authorization', 'Bearer test-token-cmp-1:cmp1@example.com')
      .set('x-forwarded-for', '198.51.100.42')
      .send({ asn: 'AS28573', browserTimezone: 'America/Sao_Paulo' });

    await request(app)
      .post('/api/v1/security/checkuser/telemetry')
      .set('Authorization', 'Bearer test-token-cmp-2:cmp2@example.com')
      .set('x-forwarded-for', '198.51.100.42')
      .send({ asn: 'AS28573', browserTimezone: 'America/Sao_Paulo' });

    // 3. Create active CIDR range block on editing as bureaucrat
    const createBlockRes = await request(app)
      .post('/api/v1/security/checkuser/range-blocks')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        pattern: '198.51.100.0/24',
        blockType: 'cidr',
        scope: 'editing',
        reason: 'Bloqueio preventivo de sub-rede abusiva',
        relatedCaseCode: 'CU-2026-99',
      });
    expect(createBlockRes.status).toBe(201);
    const createdBlockId = createBlockRes.body.block.id;

    // 4. Non-admin editor in blocked subnet receives 403 CHECKUSER_RANGE_BLOCKED when editing
    const blockedEditRes = await request(app)
      .post('/api/v1/content/articles')
      .set('Authorization', 'Bearer test-token-cmp-1:cmp1@example.com')
      .set('x-forwarded-for', '198.51.100.42')
      .send({
        slug: 'Teste_Bloqueio_CIDR',
        title: 'Teste Bloqueio CIDR',
        wikitext: 'Conteudo enciclopedico valido para teste de bloqueio por faixa.',
        comment: 'Tentativa na sub-rede bloqueada',
      });
    expect(blockedEditRes.status).toBe(403);
    expect(blockedEditRes.body.code).toBe('CHECKUSER_RANGE_BLOCKED');
    expect(blockedEditRes.body.pattern).toBe('198.51.100.0/24');

    // 5. Toggle range block off and confirm list reflects state
    const toggleRes = await request(app)
      .patch(`/api/v1/security/checkuser/range-blocks/${encodeURIComponent(createdBlockId)}`)
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({ active: false });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.block.active).toBe(false);

    // 6. Compare two accounts on server
    const compareRes = await request(app)
      .post('/api/v1/security/checkuser/compare')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        accountAId: 'cmp-1',
        accountBId: 'cmp-2',
        justification: 'Verificacao formal de correlacao em sub-rede compartilhada',
      });
    expect(compareRes.status).toBe(200);
    expect(compareRes.body.comparison.accountA.id).toBe('cmp-1');
    expect(compareRes.body.comparison.accountB.id).toBe('cmp-2');

    // 7. Create manual audit log and verify accountability ledger contains automatic + manual entries
    const manualAuditRes = await request(app)
      .post('/api/v1/security/checkuser/audit-logs')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        action: 'dossier_export',
        target: 'cmp-1 <-> cmp-2',
        justification: 'Arquivamento de dossie anonimizado no caso CU-2026-99',
        resultSummary: 'Exportacao concluida',
      });
    expect(manualAuditRes.status).toBe(201);

    const logsRes = await request(app)
      .get('/api/v1/security/checkuser/audit-logs')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com');
    expect(logsRes.status).toBe(200);
    const actions = logsRes.body.logs.map((l: any) => l.action);
    expect(actions).toContain('range_block_create');
    expect(actions).toContain('range_block_toggle');
    expect(actions).toContain('account_compare');
    expect(actions).toContain('dossier_export');
  });

  it('computes muito_alta precision with Canvas/WebGL hardware vectors, ring-buffer history, stylometry, tag-team bursts, and timezone mismatch', () => {
    const baseTime = new Date('2026-11-05T16:00:00Z').getTime();
    const users: UserSession[] = [
      {
        id: 'prec-a',
        username: 'ObservadorAlfa',
        role: 'editor',
        editCount: 25,
        avatar: 'OA',
        email: 'observador.alfa@gmail.com',
        isBanned: false,
      },
      {
        id: 'prec-b',
        username: 'CronistaBeta',
        role: 'editor',
        editCount: 12,
        avatar: 'CB',
        email: 'observadoralfa+alt@gmail.com',
        isBanned: false,
      },
    ];

    const telemetry: AccountTelemetrySnapshot[] = [
      {
        id: 'prec-a',
        userId: 'prec-a',
        username: 'ObservadorAlfa',
        ipHash: hashTelemetryToken('ip:187.45.20.11'),
        subnetPrefix: '187.45.20.0/24',
        asn: 'AS28573',
        isp: 'Claro',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: hashTelemetryToken('dev:prec-unique-1'),
        canvasSignatureHash: 'cvs_9f8e7d6c5b4a',
        webglSignatureHash: 'wgl_1a2b3c4d5e6f',
        hardwareProfileHash: 'hwp_8cpu_16gb',
        subnetHistory: ['179.10.20.0/24', '187.45.20.0/24'],
        deviceHistory: ['dev_old_hist_1'],
        timezoneMismatch: true,
        lastSeenAt: new Date(baseTime).toISOString(),
      },
      {
        id: 'prec-b',
        userId: 'prec-b',
        username: 'CronistaBeta',
        ipHash: hashTelemetryToken('ip:201.90.15.77'),
        subnetPrefix: '201.90.15.0/24',
        asn: 'AS28573',
        isp: 'Claro',
        city: 'São Paulo',
        countryCode: 'BR',
        browserTimezone: 'America/Sao_Paulo',
        userAgentFamily: 'Chrome/Windows',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        deviceSignatureHash: hashTelemetryToken('dev:prec-unique-2'),
        canvasSignatureHash: 'cvs_9f8e7d6c5b4a',
        webglSignatureHash: 'wgl_1a2b3c4d5e6f',
        hardwareProfileHash: 'hwp_8cpu_16gb',
        subnetHistory: ['179.10.20.0/24'],
        deviceHistory: ['dev_old_hist_1'],
        timezoneMismatch: true,
        lastSeenAt: new Date(baseTime + 2 * 60_000).toISOString(),
      },
    ];

    const events: WikiEvent[] = [
      {
        id: 'pe-1',
        meta: { uri: '/wiki/Historia_Geral', request_id: 'p1', id: 'pe-1', dt: new Date(baseTime).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Historia_Geral',
        page_namespace: 0,
        rev_id: 'pr-1',
        rev_timestamp: new Date(baseTime).toISOString(),
        rev_sha1: 'ps1',
        rev_minor_edit: false,
        rev_len: 800,
        user_text: 'ObservadorAlfa',
        comment: 'Removendo trecho parcial sem fontes fiaveis verificaveis no artigo',
        type: 'edit',
      },
      {
        id: 'pe-2',
        meta: { uri: '/wiki/Historia_Geral', request_id: 'p2', id: 'pe-2', dt: new Date(baseTime + 4 * 60_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Historia_Geral',
        page_namespace: 0,
        rev_id: 'pr-2',
        rev_timestamp: new Date(baseTime + 4 * 60_000).toISOString(),
        rev_sha1: 'ps2',
        rev_minor_edit: false,
        rev_len: 820,
        user_text: 'CronistaBeta',
        comment: 'Removendo trecho parcial sem fontes fiaveis verificaveis conforme politica',
        type: 'edit',
      },
      {
        id: 'pe-3',
        meta: { uri: '/wiki/Geografia_Politica', request_id: 'p3', id: 'pe-3', dt: new Date(baseTime + 8 * 60_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Geografia_Politica',
        page_namespace: 0,
        rev_id: 'pr-3',
        rev_timestamp: new Date(baseTime + 8 * 60_000).toISOString(),
        rev_sha1: 'ps3',
        rev_minor_edit: false,
        rev_len: 900,
        user_text: 'ObservadorAlfa',
        comment: 'Ajustando dados demograficos oficiais do censo nacional',
        type: 'edit',
      },
      {
        id: 'pe-4',
        meta: { uri: '/wiki/Geografia_Politica', request_id: 'p4', id: 'pe-4', dt: new Date(baseTime + 11 * 60_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Geografia_Politica',
        page_namespace: 0,
        rev_id: 'pr-4',
        rev_timestamp: new Date(baseTime + 11 * 60_000).toISOString(),
        rev_sha1: 'ps4',
        rev_minor_edit: false,
        rev_len: 950,
        user_text: 'CronistaBeta',
        comment: 'Ajustando dados demograficos oficiais conforme relatorio recente',
        type: 'edit',
      },
    ];

    const report = evaluateAllAccountLinks({ users, telemetry, events, config: { minPairScore: 25, temporalWindowMinutes: 30 } });
    expect(report.pairs.length).toBe(1);
    const pair = report.pairs[0];
    expect(pair.precisionLevel).toBe('muito_alta');
    expect(pair.falsePositiveRisk).toBe('baixo');
    expect(pair.distinctCategoriesCount).toBeGreaterThanOrEqual(3);
    expect(pair.stylometrySimilarity).toBeGreaterThanOrEqual(50);

    const codes = (pair.signals || []).map(s => s.code);
    expect(codes).toContain('HARDWARE_RENDER_FINGERPRINT_MATCH');
    expect(codes).toContain('TAG_TEAM_REVERT_PATTERN');
    expect(codes).toContain('STYLOMETRY_MATCH');
    expect(codes).toContain('TIMEZONE_LOCALE_MISMATCH');
    expect(codes).toContain('SUBNET_24_MATCH'); // Matched via historical ring-buffer subnetHistory
    expect(codes).toContain('DEVICE_SIGNATURE_MATCH'); // Matched via historical ring-buffer deviceHistory
    expect(report.stats.highPrecisionPairsCount).toBe(1);

    const propA = report.verificationProposals.find(v => v.userId === 'prec-a');
    expect(propA?.precisionConfidence).toBe('muito_alta');

    const cmp = compareTwoAccountsDetailed('prec-a', 'prec-b', { users, telemetry, events });
    expect(cmp?.precisionBreakdown?.precisionLevel).toBe('muito_alta');
    expect(cmp?.precisionBreakdown?.falsePositiveRisk).toBe('baixo');
    expect(cmp?.precisionBreakdown?.stylometrySimilarity).toBeGreaterThanOrEqual(50);

    const dossier = buildAnonymizedCheckUserDossierMarkdown({
      title: 'Auditoria Precisao Alta',
      generatedBy: 'PedroBurocrata',
      comparison: cmp,
    });
    expect(dossier).toContain('Precisão Estatística / Risco de Falso Positivo');
    expect(dossier).toContain('muito_alta / risco baixo');
  });

  it('attenuates crowded CG-NAT network weights via IDF and triggers exculpatory safeguards against false positives', () => {
    const t0 = new Date('2026-11-10T12:00:00Z').getTime();

    // Build 6 accounts sharing a crowded campus/CG-NAT subnet + ASN + device signature
    const cgnatUsers: UserSession[] = Array.from({ length: 6 }, (_, idx) => ({
      id: `nat-${idx}`,
      username: `EstudanteCampus_${idx}`,
      role: 'editor',
      editCount: idx < 2 ? 120 : 10,
      avatar: `E${idx}`,
      isBanned: idx === 0, // Even with 1 banned user, concurrent operators on nat-0 & nat-1 shouldn't flag evasion
    }));

    const cgnatTel: AccountTelemetrySnapshot[] = cgnatUsers.map((u, idx) => ({
      id: u.id,
      userId: u.id,
      username: u.username,
      ipHash: hashTelemetryToken(`ip:189.100.50.${10 + idx}`), // Different exact IPs inside same /24 CG-NAT
      subnetPrefix: '189.100.50.0/24',
      asn: 'AS28573',
      isp: 'Claro',
      city: 'São Paulo',
      countryCode: 'BR',
      browserTimezone: 'America/Sao_Paulo',
      userAgentFamily: idx === 1 ? 'Firefox/Linux' : 'Chrome/Windows',
      screenProfile: '1920x1080x24',
      language: 'pt-BR',
      deviceSignatureHash: idx === 1 ? 'dev_linux_distinct' : 'dev_campus_lab_pc',
      canvasSignatureHash: idx === 1 ? 'cvs_firefox_linux' : 'cvs_chrome_lab',
      lastSeenAt: new Date(t0 + idx * 1000).toISOString(),
    }));

    // Simultaneous disjoint page edits (<90s) between nat-0 and nat-1 (two distinct human operators)
    const concurrentEvents: WikiEvent[] = [
      {
        id: 'ce-nat-1',
        meta: { uri: '/wiki/Biologia_Celular', request_id: 'n1', id: 'ce-nat-1', dt: new Date(t0).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Biologia_Celular',
        page_namespace: 0,
        rev_id: 'nr-1',
        rev_timestamp: new Date(t0).toISOString(),
        rev_sha1: 'ns1',
        rev_minor_edit: false,
        rev_len: 400,
        user_text: 'EstudanteCampus_0',
        comment: 'Correcao ortografica',
        type: 'edit',
      },
      {
        id: 'ce-nat-2',
        meta: { uri: '/wiki/Fisica_Quantica', request_id: 'n2', id: 'ce-nat-2', dt: new Date(t0 + 25_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Fisica_Quantica',
        page_namespace: 0,
        rev_id: 'nr-2',
        rev_timestamp: new Date(t0 + 25_000).toISOString(),
        rev_sha1: 'ns2',
        rev_minor_edit: false,
        rev_len: 420,
        user_text: 'EstudanteCampus_1',
        comment: 'Adicao de formulas',
        type: 'edit',
      },
      {
        id: 'ce-nat-3',
        meta: { uri: '/wiki/Quimica_Organica', request_id: 'n3', id: 'ce-nat-3', dt: new Date(t0 + 180_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Quimica_Organica',
        page_namespace: 0,
        rev_id: 'nr-3',
        rev_timestamp: new Date(t0 + 180_000).toISOString(),
        rev_sha1: 'ns3',
        rev_minor_edit: false,
        rev_len: 500,
        user_text: 'EstudanteCampus_0',
        comment: 'Revisao geral',
        type: 'edit',
      },
      {
        id: 'ce-nat-4',
        meta: { uri: '/wiki/Astronomia_Moderna', request_id: 'n4', id: 'ce-nat-4', dt: new Date(t0 + 210_000).toISOString(), domain: 'notmediawiki', stream: 'rc' },
        database: 'ptwiki',
        page_title: 'Astronomia_Moderna',
        page_namespace: 0,
        rev_id: 'nr-4',
        rev_timestamp: new Date(t0 + 210_000).toISOString(),
        rev_sha1: 'ns4',
        rev_minor_edit: false,
        rev_len: 530,
        user_text: 'EstudanteCampus_1',
        comment: 'Atualizacao tabular',
        type: 'edit',
      },
    ];

    // Check IDF attenuation on crowded pairs (nat-2 <-> nat-3 share CG-NAT + ASN + standard lab PC)
    const idfEnabledReport = evaluateAllAccountLinks({
      users: cgnatUsers,
      telemetry: cgnatTel,
      events: concurrentEvents,
      config: { minPairScore: 15, enableIdfAttenuation: true, enableExculpatorySignals: true },
    });

    const idfDisabledReport = evaluateAllAccountLinks({
      users: cgnatUsers,
      telemetry: cgnatTel,
      events: concurrentEvents,
      config: { minPairScore: 15, enableIdfAttenuation: false, enableExculpatorySignals: true },
    });

    const crowdedPairAttenuated = idfEnabledReport.pairs.find(
      p =>
        (p.accountAId === 'nat-2' && p.accountBId === 'nat-3') ||
        (p.accountAId === 'nat-3' && p.accountBId === 'nat-2')
    );
    const crowdedPairRaw = idfDisabledReport.pairs.find(
      p =>
        (p.accountAId === 'nat-2' && p.accountBId === 'nat-3') ||
        (p.accountAId === 'nat-3' && p.accountBId === 'nat-2')
    );

    expect(crowdedPairAttenuated).toBeDefined();
    expect(crowdedPairRaw).toBeDefined();
    expect(crowdedPairAttenuated!.score).toBeLessThan(crowdedPairRaw!.score);
    expect(crowdedPairAttenuated!.idfDilutedSignals?.length).toBeGreaterThanOrEqual(2);
    expect(
      crowdedPairAttenuated!.signals?.some(s => s.code === 'SUBNET_24_MATCH' && s.polarity === 'atenuado')
    ).toBe(true);

    // Check exculpatory comparison between nat-0 (Chrome/Windows, banned) and nat-1 (Firefox/Linux, concurrent disjoint)
    const cmpExculpatory = compareTwoAccountsDetailed('nat-0', 'nat-1', {
      users: cgnatUsers,
      telemetry: cgnatTel,
      events: concurrentEvents,
      config: { enableIdfAttenuation: true, enableExculpatorySignals: true },
    });
    expect(cmpExculpatory).not.toBeNull();
    const exCodes = (cmpExculpatory!.pairEvaluation?.signals || []).map(s => s.code);
    expect(exCodes).toContain('EXCULPATORY_HARDWARE_DIVERGENCE');
    expect(exCodes).toContain('EXCULPATORY_CONCURRENT_OPERATORS');
    expect(exCodes).toContain('EXCULPATORY_ESTABLISHED_TENURE');
    expect(cmpExculpatory!.pairEvaluation?.hasBanEvasion).toBe(false);
    expect(cmpExculpatory!.precisionBreakdown?.falsePositiveRisk).toBe('elevado');
    expect(cmpExculpatory!.precisionBreakdown?.concurrentDisjointEdits).toBeGreaterThanOrEqual(2);
  });

  it('persists Canvas/WebGL hardware vectors and exposes precisionBreakdown on Express CheckUser endpoints', async () => {
    const telA = await request(app)
      .post('/api/v1/security/checkuser/telemetry')
      .set('Authorization', 'Bearer test-token-hw-a:hwa@example.com')
      .set('x-forwarded-for', '191.55.77.10')
      .send({
        browserTimezone: 'America/Sao_Paulo',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        asn: 'AS28573',
        canvasSignatureHash: 'cvs_api_vector_123',
        webglSignatureHash: 'wgl_api_vector_456',
        hardwareProfileHash: 'hwp_api_vector_789',
      });
    expect(telA.status).toBe(200);
    expect(telA.body.snapshot.hasCanvasVector).toBe(true);
    expect(telA.body.snapshot.hasWebglVector).toBe(true);

    const telB = await request(app)
      .post('/api/v1/security/checkuser/telemetry')
      .set('Authorization', 'Bearer test-token-hw-b:hwb@example.com')
      .set('x-forwarded-for', '191.55.77.10')
      .send({
        browserTimezone: 'America/Sao_Paulo',
        screenProfile: '1920x1080x24',
        language: 'pt-BR',
        asn: 'AS28573',
        canvasSignatureHash: 'cvs_api_vector_123',
        webglSignatureHash: 'wgl_api_vector_456',
        hardwareProfileHash: 'hwp_api_vector_789',
      });
    expect(telB.status).toBe(200);

    const evalRes = await request(app)
      .post('/api/v1/security/checkuser/evaluate-links')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        minPairScore: 25,
        enableIdfAttenuation: true,
        enableExculpatorySignals: true,
      });
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.report.stats.highPrecisionPairsCount).toBeGreaterThanOrEqual(1);

    const cmpRes = await request(app)
      .post('/api/v1/security/checkuser/compare')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        accountAId: 'hw-a',
        accountBId: 'hw-b',
        enableIdfAttenuation: true,
        enableExculpatorySignals: true,
        justification: 'Comparacao com auditoria de vetores Canvas/WebGL',
      });
    expect(cmpRes.status).toBe(200);
    expect(cmpRes.body.comparison.precisionBreakdown).toBeDefined();
    expect(cmpRes.body.comparison.precisionBreakdown.distinctCategoriesCount).toBeGreaterThanOrEqual(2);
    expect(['muito_alta', 'alta']).toContain(cmpRes.body.comparison.precisionBreakdown.precisionLevel);

    const uiHtml = renderToStaticMarkup(
      <CheckUserVerification
        currentUser={{
          id: 'uid_bureaucrat_cu',
          username: 'PedroBurocrata',
          role: 'bureaucrat',
          editCount: 50,
          avatar: 'PB',
          email: 'pedrohenriquecardonaperes@gmail.com',
        }}
      />
    );
    expect(uiHtml).toContain('Atenuação CG-NAT (IDF)');
    expect(uiHtml).toContain('Sinais Exculpatórios');
    expect(uiHtml).toContain('Alta / Muito Alta Precisão');
  });
});


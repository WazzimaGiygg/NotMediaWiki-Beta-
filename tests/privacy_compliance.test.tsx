import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]', options: {} })),
  getApp: vi.fn(() => ({ name: '[DEFAULT]', options: {} })),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: class MockGoogleAuthProvider {
    setCustomParameters = vi.fn();
  },
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(() => () => {}),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({ type: 'firestore' })),
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  query: vi.fn((target: unknown) => target),
  limit: vi.fn((n: number) => ({ limit: n })),
  where: vi.fn(() => ({})),
  orderBy: vi.fn(() => ({})),
  getDocs: vi.fn(async () => ({ docs: [] })),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
  getDocFromServer: vi.fn(async () => ({ exists: () => true, data: () => ({}) })),
  setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  onSnapshot: vi.fn(() => () => {}),
}));

import {
  COOKIE_POLICY_VERSION,
  DPO_EMAIL,
  PRIVACY_POLICY_VERSION,
  STORAGE_INVENTORY,
  buildAcceptAllConsent,
  buildDataPortabilityBundle,
  buildRejectNonEssentialConsent,
  createDefaultConsentState,
  generateProtocolCode,
} from '../src/services/privacyComplianceService';
import { PrivacyConsentBanner } from '../src/components/PrivacyConsentBanner';
import { PrivacyCenterPage } from '../src/components/PrivacyCenterPage';
import { WikiFooter } from '../src/components/WikiFooter';
import { LgpdRequestsProvider } from '../src/context/LgpdRequestsContext';
import { ExtensionsProvider } from '../src/context/ExtensionsContext';

describe('Conformidade LGPD, Marco Civil da Internet e Leis Europeias', () => {
  it('mantém opt-in por padrão (somente essenciais ativos sem consentimento explícito)', () => {
    const def = createDefaultConsentState('banner', 'BR_LGPD');
    expect(def.necessary).toBe(true);
    expect(def.preferences).toBe(false);
    expect(def.analytics).toBe(false);
    expect(def.securityTelemetry).toBe(false);
    expect(def.policyVersion).toBe(PRIVACY_POLICY_VERSION);
    expect(def.cookieVersion).toBe(COOKIE_POLICY_VERSION);

    const rejected = buildRejectNonEssentialConsent('banner', 'EU_RGPD');
    expect(rejected.necessary).toBe(true);
    expect(rejected.preferences).toBe(false);
    expect(rejected.analytics).toBe(false);
    expect(rejected.securityTelemetry).toBe(false);

    const accepted = buildAcceptAllConsent('privacy_center', 'EU_RGPD');
    expect(accepted.necessary).toBe(true);
    expect(accepted.preferences).toBe(true);
    expect(accepted.analytics).toBe(true);
    expect(accepted.securityTelemetry).toBe(true);
  });

  it('gera pacote de portabilidade de dados (LGPD Art. 18, V / RGPD Art. 20) e protocolos válidos', () => {
    const protocol = generateProtocolCode('DSA');
    expect(protocol).toMatch(/^DSA-\d{4}-\d{6}$/);

    const bundle = buildDataPortabilityBundle({
      user: {
        id: 'user-1',
        username: 'TitularTeste',
        userTag: '#1234',
        email: 'titular@example.com',
        role: 'editor',
        editCount: 12,
        avatar: 'https://example.com/avatar.png',
        karma: 40,
      },
      consent: buildRejectNonEssentialConsent('banner', 'BR_LGPD'),
      requests: [
        {
          id: 'req-1',
          protocolNumber: 'LGPD-2026-000001',
          requesterNameOrAlias: 'TitularTeste',
          requesterEmail: 'titular@example.com',
          legalBasis: 'LGPD_Art18',
          targetSlug: 'Artigo_Teste',
          description: 'Remoção de dado pessoal exposto sem base legal',
          status: 'pendente',
          createdAt: '2026-01-10T10:00:00.000Z',
        },
      ],
    });

    expect(bundle.legalBasis).toContain('LGPD');
    expect(bundle.legalBasis).toContain('RGPD');
    expect(bundle.dpoContact).toBe(DPO_EMAIL);
    expect(bundle.userProfile?.username).toBe('TitularTeste');
    expect(bundle.privacyConsent?.necessary).toBe(true);
    expect(bundle.privacyRequests).toHaveLength(1);
    expect(STORAGE_INVENTORY.length).toBeGreaterThanOrEqual(4);
  });

  it('renderiza o banner de consentimento com opções simétricas e sem padrões obscuros', () => {
    const html = renderToStaticMarkup(
      <PrivacyConsentBanner currentUser={null} defaultOpenForTest />
    );

    expect(html).toContain('data-testid="privacy-consent-banner"');
    expect(html).toContain('data-testid="consent-customize-btn"');
    expect(html).toContain('data-testid="consent-reject-btn"');
    expect(html).toContain('data-testid="consent-accept-btn"');
    expect(html).toContain('Personalizar');
    expect(html).toContain('Rejeitar não essenciais');
    expect(html).toContain('Aceitar todos');
    expect(html).toContain('LGPD');
    expect(html).toContain('Marco Civil');
    expect(html).toContain('RGPD');
    expect(html).toContain('ePrivacy');
  });

  it('renderiza todas as 5 abas da Central Pública de Privacidade & Leis', () => {
    const renderTab = (tab: 'politica' | 'direitos' | 'cookies' | 'leis' | 'denuncia') =>
      renderToStaticMarkup(
        <LgpdRequestsProvider currentUser={null}>
          <PrivacyCenterPage
            currentUser={null}
            initialTab={tab}
            onBackToHome={() => {}}
          />
        </LgpdRequestsProvider>
      );

    const politicaHtml = renderTab('politica');
    expect(politicaHtml).toContain('data-testid="privacy-center-page"');
    expect(politicaHtml).toContain(DPO_EMAIL);
    expect(politicaHtml).toContain('180 dias');

    const direitosHtml = renderTab('direitos');
    expect(direitosHtml).toContain('data-testid="export-portability-json-btn"');
    expect(direitosHtml).toContain('Art. 18');

    const cookiesHtml = renderTab('cookies');
    expect(cookiesHtml).toContain('ePrivacy');
    expect(cookiesHtml).toContain('notmediawiki_privacy_consent_v1');

    const leisHtml = renderTab('leis');
    expect(leisHtml).toContain('AI Act');
    expect(leisHtml).toContain('DSA');
    expect(leisHtml).toContain('NIS2');

    const denunciaHtml = renderTab('denuncia');
    expect(denunciaHtml).toContain('data-testid="submit-dsa-notice-btn"');
    expect(denunciaHtml).toContain('DSA');
  });

  it('exibe links legais, botão de cookies e conformidade BR/UE no rodapé global', () => {
    const html = renderToStaticMarkup(
      <ExtensionsProvider currentUser={null}>
        <WikiFooter onNavigateHome={() => {}} onNavigateLgpd={() => {}} />
      </ExtensionsProvider>
    );

    expect(html).toContain('Privacidade &amp; LGPD');
    expect(html).toContain('Preferências de Cookies');
    expect(html).toContain('Marco Civil &amp; Leis UE');
    expect(html).toContain('Denunciar Conteúdo');
    expect(html).toContain('RGPD');
    expect(html).toContain('DSA');
  });
});

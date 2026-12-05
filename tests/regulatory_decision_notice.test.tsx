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
  getDocs: vi.fn(async () => ({ forEach: () => {}, docs: [] })),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import {
  RegulatoryDecisionNotice,
  REGULATORY_PILLARS,
  BureaucratDecisionContext,
} from '../src/components/admin/RegulatoryDecisionNotice';
import { LgpdMarcoCivilRules } from '../src/components/admin/LgpdMarcoCivilRules';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { BureaucratPage } from '../src/components/BureaucratPage';
import { UserManagement } from '../src/components/UserManagement';
import { AllowedDomainsManager } from '../src/components/AllowedDomainsManager';
import { AntiSpamDashboard } from '../src/components/admin/AntiSpamDashboard';
import { CheckUserVerification } from '../src/components/admin/CheckUserVerification';
import { ArbitrationCouncil } from '../src/components/admin/ArbitrationCouncil';
import { UnblockEvaluation } from '../src/components/admin/UnblockEvaluation';
import { AdminLgpdDashboard } from '../src/components/admin/AdminLgpdDashboard';
import { BlpEthicsCouncil } from '../src/components/admin/BlpEthicsCouncil';
import {
  LgpdRequestsProvider,
  INITIAL_LGPD_SEED_REQUESTS,
} from '../src/context/LgpdRequestsContext';
import { UserSession } from '../src/types';

const mockBureaucrat: UserSession = {
  id: 'uid_bureaucrat_normas',
  username: 'PedroBurocrata',
  userTag: '#1100',
  role: 'bureaucrat',
  editCount: 120,
  avatar: 'PB',
  email: 'pedrohenriquecardonaperes@gmail.com',
};

describe('RegulatoryDecisionNotice & Normas (LGPD, Marco Civil e Normas Europeias)', () => {
  it('defines LGPD, Marco Civil da Internet and European Information Laws pillars', () => {
    const ids = REGULATORY_PILLARS.map(p => p.id);
    expect(ids).toEqual(['lgpd', 'marco_civil', 'eu_norms']);

    const euPillar = REGULATORY_PILLARS.find(p => p.id === 'eu_norms');
    expect(euPillar?.title).toContain('Normas Europeias da Informação');
    expect(euPillar?.summary).toContain('RGPD/GDPR');
    expect(euPillar?.summary).toContain('DSA');
    expect(euPillar?.summary).toContain('NIS2');
    expect(euPillar?.summary).toContain('ePrivacy');
  });

  it('renders expanded banner variant with all 3 legal frameworks by default when not compact', () => {
    const html = renderToStaticMarkup(
      <RegulatoryDecisionNotice context="checkuser" variant="banner" />
    );

    expect(html).toContain('data-testid="regulatory-banner-checkuser"');
    expect(html).toContain('LGPD (Lei nº 13.709/2018)');
    expect(html).toContain('Marco Civil da Internet (Lei nº 12.965/2014)');
    expect(html).toContain('Normas Europeias da Informação (UE)');
    expect(html).toContain('Art. 20 LGPD');
    expect(html).toContain('Art. 17 DSA');
  });

  it('renders pre_decision variant with contextual directive, quick cards, and optional acknowledgment checkbox', () => {
    const contexts: BureaucratDecisionContext[] = [
      'ban_moderation',
      'arbitration',
      'unblock',
      'data_removal',
      'blp_ethics',
      'bureaucrat_governance',
    ];

    for (const context of contexts) {
      const html = renderToStaticMarkup(
        <RegulatoryDecisionNotice
          context={context}
          variant="pre_decision"
          requireAcknowledgment
          acknowledged={false}
          onAcknowledgedChange={() => {}}
        />
      );

      expect(html).toContain(`data-testid="regulatory-pre-decision-${context}"`);
      expect(html).toContain('Aviso Regulatório Pré-Decisão');
      expect(html).toContain('LGPD (Lei 13.709/18)');
      expect(html).toContain('Marco Civil (Lei 12.965/14)');
      expect(html).toContain('Normas Europeias (UE)');
      expect(html).toContain('type="checkbox"');
      expect(html).toContain('Confirmo que avaliei esta medida à luz da');
    }
  });

  it('includes Normas Europeias (RGPD, DSA & NIS2) inside LgpdMarcoCivilRules compliance matrix', () => {
    const html = renderToStaticMarkup(<LgpdMarcoCivilRules currentUser={mockBureaucrat} />);

    expect(html).toContain('Normas da LGPD, Marco Civil da Internet e Normas Europeias da Informação');
    expect(html).toContain('Lei 12.965/14 • Lei 13.709/18 • RGPD / DSA / NIS2');
    expect(html).toContain('Normas Europeias (RGPD, DSA &amp; NIS2)');
  });

  it('embeds pre-decision regulatory banners across all bureaucrat administrative consoles', () => {
    const devHtml = renderToStaticMarkup(
      <DevAdminDashboard
        activeArticleSlug="MediaWiki"
        currentUser={mockBureaucrat}
        onNavigateArticle={() => {}}
        onBackToReader={() => {}}
      />
    );
    expect(devHtml).toContain('data-testid="regulatory-banner-general"');
    expect(devHtml).toContain(
      'conformidade LGPD, Marco Civil da Internet e Normas Europeias da Informação (RGPD/DSA/NIS2)'
    );

    const bureaucratHtml = renderToStaticMarkup(
      <BureaucratPage currentUser={mockBureaucrat} onBackToWiki={() => {}} />
    );
    expect(bureaucratHtml).toContain('data-testid="regulatory-banner-bureaucrat_governance"');

    const usersHtml = renderToStaticMarkup(
      <UserManagement currentUser={mockBureaucrat} />
    );
    expect(usersHtml).toContain('data-testid="regulatory-banner-ban_moderation"');

    const domainsHtml = renderToStaticMarkup(
      <AllowedDomainsManager currentUser={mockBureaucrat} />
    );
    expect(domainsHtml).toContain('data-testid="regulatory-banner-bureaucrat_governance"');

    const antiSpamHtml = renderToStaticMarkup(
      <AntiSpamDashboard currentUser={mockBureaucrat} />
    );
    expect(antiSpamHtml).toContain('data-testid="regulatory-banner-bureaucrat_governance"');
    expect(antiSpamHtml).toContain('data-testid="regulatory-pre-decision-bureaucrat_governance"');

    const checkUserHtml = renderToStaticMarkup(
      <CheckUserVerification currentUser={mockBureaucrat} />
    );
    expect(checkUserHtml).toContain('data-testid="regulatory-banner-checkuser"');
    expect(checkUserHtml).toContain('data-testid="regulatory-pre-decision-checkuser"');

    const arbitrationHtml = renderToStaticMarkup(
      <ArbitrationCouncil currentUser={mockBureaucrat} />
    );
    expect(arbitrationHtml).toContain('data-testid="regulatory-banner-arbitration"');

    const unblockHtml = renderToStaticMarkup(
      <UnblockEvaluation currentUser={mockBureaucrat} />
    );
    expect(unblockHtml).toContain('data-testid="regulatory-banner-unblock"');

    const lgpdDashboardHtml = renderToStaticMarkup(
      <LgpdRequestsProvider
        currentUser={mockBureaucrat}
        initialRequests={INITIAL_LGPD_SEED_REQUESTS}
        disableFirestoreSync
      >
        <AdminLgpdDashboard currentUser={mockBureaucrat} />
      </LgpdRequestsProvider>
    );
    expect(lgpdDashboardHtml).toContain('data-testid="regulatory-banner-data_removal"');
    expect(lgpdDashboardHtml).toContain('data-testid="regulatory-pre-decision-data_removal"');

    const blpHtml = renderToStaticMarkup(
      <BlpEthicsCouncil currentUser={mockBureaucrat} />
    );
    expect(blpHtml).toContain('data-testid="regulatory-banner-blp_ethics"');
  });
});

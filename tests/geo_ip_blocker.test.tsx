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
import {
  isPublicRoutableIp,
  resetGeoIpBlockerPolicyForTests,
} from '../server/middleware/geoIpBlocker';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import { MANAGED_FEATURE_EXTENSIONS } from '../src/extensions';
import {
  geoIpBlockerExtension,
  getGeoIpBlockerConfig,
} from '../src/extensions/geoIpBlockerExtension';
import {
  evaluateGeoConnection,
  matchesBlockedCityName,
  normalizeGeoCityName,
} from '../src/utils/geoIpBlocker';
import { evaluateClientGeoSnapshot } from '../src/utils/geoIpClient';
import { GeoBlockedScreen } from '../src/components/GeoBlockedScreen';
import { VpnAdminChecker } from '../src/components/admin/VpnAdminChecker';
import { UserSession } from '../src/types';

describe("GeoIpBlocker Extension (ext-geo-ip-blocker) — Santa Bárbara d'Oeste", () => {
  afterEach(() => {
    resetGeoIpBlockerPolicyForTests();
    vi.restoreAllMocks();
  });

  it("registers ext-geo-ip-blocker enabled by default refusing connections from Santa Bárbara d'Oeste", () => {
    const ext = DEFAULT_EXTENSIONS.find(e => e.id === 'ext-geo-ip-blocker');
    expect(ext).toBeDefined();
    expect(ext?.name).toBe('GeoIpBlocker');
    expect(ext?.enabled).toBe(true);
    expect(ext?.category).toBe('security');
    expect(MANAGED_FEATURE_EXTENSIONS.some(e => e.id === 'ext-geo-ip-blocker')).toBe(true);

    const config = getGeoIpBlockerConfig(DEFAULT_EXTENSIONS);
    expect(config.extensionEnabled).toBe(true);
    expect(config.isActive).toBe(true);
    expect(config.responseCode).toBe(403);
    expect(config.blockedCities).toContain("Santa Bárbara d'Oeste");
  });

  it("matches all spelling/accent variants of Santa Bárbara d'Oeste without false positives", () => {
    const target = "Santa Bárbara d'Oeste";
    const matchingVariants = [
      "Santa Bárbara d'Oeste",
      "Santa Barbara D'oeste",
      "Santa Barbara d'Oeste",
      'Santa Barbara d Oeste',
      'Santa Barbara do Oeste',
      'Santa Bárbara dOeste',
      "Santa Bárbara d'Oeste - SP",
      "Santa Barbara D'Oeste, SP, Brazil",
    ];

    for (const variant of matchingVariants) {
      expect(matchesBlockedCityName(variant, target)).toBe(true);
      const evalRes = evaluateGeoConnection({ ip: '177.22.10.5', city: variant });
      expect(evalRes.blocked).toBe(true);
      expect(evalRes.code).toBe('GEO_CITY_CONNECTION_REFUSED');
    }

    const nonMatchingCities = [
      'Santa Barbara',
      'São Paulo',
      'Campinas',
      'Americana',
      'Piracicaba',
      'Santa Bárbara do Pará',
      'Santa Bárbara de Goiás',
    ];

    for (const safeCity of nonMatchingCities) {
      expect(matchesBlockedCityName(safeCity, target)).toBe(false);
      expect(evaluateGeoConnection({ ip: '177.22.10.5', city: safeCity }).blocked).toBe(false);
    }

    expect(normalizeGeoCityName("Santa Bárbara d'Oeste")).toBe('santa barbara d oeste');
  });

  it("refuses HTTP HTML and API requests originating from Santa Bárbara d'Oeste with 403", async () => {
    const htmlRes = await request(app)
      .get('/')
      .set('User-Agent', 'Mozilla/5.0 Chrome/131.0.0.0')
      .set('X-AppEngine-City', "Santa Barbara D'oeste");
    expect(htmlRes.status).toBe(403);
    expect(htmlRes.headers['x-geo-block']).toBe('refused');
    expect(htmlRes.text).toContain('Conexão recusada');
    expect(htmlRes.text).toContain('ext-geo-ip-blocker');

    const encodedHeaderApiRes = await request(app)
      .get('/api/v1/content/articles')
      .set('User-Agent', 'Mozilla/5.0 Chrome/131.0.0.0')
      .set('X-Vercel-IP-City', "Santa%20B%C3%A1rbara%20d'Oeste");
    expect(encodedHeaderApiRes.status).toBe(403);
    expect(encodedHeaderApiRes.body.code).toBe('GEO_CITY_CONNECTION_REFUSED');
    expect(encodedHeaderApiRes.body.extension).toBe('ext-geo-ip-blocker');
    expect(encodedHeaderApiRes.body.matchedCity).toBe("Santa Bárbara d'Oeste");

    // Health probes remain exempt
    const healthRes = await request(app)
      .get('/health')
      .set('X-AppEngine-City', "Santa Bárbara d'Oeste");
    expect(healthRes.status).toBe(200);

    // Other cities remain allowed
    const allowedRes = await request(app)
      .get('/api/v1/content/articles')
      .set('User-Agent', 'Mozilla/5.0 Chrome/131.0.0.0')
      .set('X-AppEngine-City', 'Campinas');
    expect(allowedRes.status).toBe(200);
  });

  it('performs GeoIP lookup only on public routable IPs and refuses public IP resolved to Santa Bárbara d Oeste', async () => {
    expect(isPublicRoutableIp('127.0.0.1')).toBe(false);
    expect(isPublicRoutableIp('10.0.0.1')).toBe(false);
    expect(isPublicRoutableIp('192.168.1.50')).toBe(false);
    expect(isPublicRoutableIp('169.254.169.254')).toBe(false);
    expect(isPublicRoutableIp('200.148.10.20')).toBe(true);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ip: '200.148.10.20',
        city: "Santa Bárbara d'Oeste",
        country_code: 'BR',
      }),
    } as Response);

    const res = await request(app)
      .get('/api/v1/content/articles')
      .set('User-Agent', 'Mozilla/5.0 Chrome/131.0.0.0')
      .set('X-Forwarded-For', '200.148.10.20');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('GEO_CITY_CONNECTION_REFUSED');
  });

  it('enforces bureaucrat RBAC on /security/geo-block routes, CIDR rules, and attempt log visibility', async () => {
    const unauthPost = await request(app)
      .post('/api/v1/security/geo-block')
      .send({ enabled: false });
    expect(unauthPost.status).toBe(401);

    const editorPost = await request(app)
      .post('/api/v1/security/geo-block')
      .set('Authorization', 'Bearer test-token-editor:editor@example.com')
      .send({ enabled: false });
    expect(editorPost.status).toBe(403);

    const adminUpdate = await request(app)
      .post('/api/v1/security/geo-block')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({
        blockedCities: ["Santa Bárbara d'Oeste"],
        blockedCidrs: ['201.44.80.0/24'],
      });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.policy.blockedCidrs).toContain('201.44.80.0/24');

    const cidrBlocked = await request(app)
      .get('/api/v1/content/articles')
      .set('User-Agent', 'Mozilla/5.0 Chrome/131.0.0.0')
      .set('X-Forwarded-For', '201.44.80.125')
      .set('X-AppEngine-City', 'Campinas');
    expect(cidrBlocked.status).toBe(403);
    expect(cidrBlocked.body.code).toBe('GEO_CIDR_CONNECTION_REFUSED');

    const sandboxCheck = await request(app)
      .post('/api/v1/security/geo-block/check')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com')
      .send({ city: "Santa Barbara D'oeste", ip: '177.22.10.9' });
    expect(sandboxCheck.status).toBe(200);
    expect(sandboxCheck.body.result.blocked).toBe(true);

    const publicStatus = await request(app).get('/api/v1/security/geo-block/status');
    expect(publicStatus.status).toBe(200);
    expect(publicStatus.body.enabled).toBe(true);
    expect(publicStatus.body.recentRefusedAttempts).toBeUndefined();

    const adminStatus = await request(app)
      .get('/api/v1/security/geo-block/status')
      .set('Authorization', 'Bearer test-token-super-admin:pedrohenriquecardonaperes@gmail.com');
    expect(adminStatus.status).toBe(200);
    expect(Array.isArray(adminStatus.body.recentRefusedAttempts)).toBe(true);
    expect(adminStatus.body.recentRefusedAttempts.length).toBeGreaterThan(0);
  });

  it('evaluates client GeoIP snapshot and renders GeoBlockedScreen & VpnAdminChecker GeoIP summary', () => {
    const config = getGeoIpBlockerConfig([geoIpBlockerExtension]);
    const check = evaluateClientGeoSnapshot(
      { ip: '177.22.10.5', city: "Santa Barbara D'oeste", countryCode: 'BR' },
      config
    );
    expect(check.blocked).toBe(true);
    expect(check.matchedCity).toBe("Santa Bárbara d'Oeste");

    const screenHtml = renderToStaticMarkup(
      <GeoBlockedScreen
        siteTitle="NotMediaWiki"
        blockMessage={check.blockMessage}
        matchedCity={check.matchedCity}
        detectedCity={check.detectedCity}
        reason={check.reason}
      />
    );
    expect(screenHtml).toContain('data-testid="geo-blocked-screen"');
    expect(screenHtml).toContain('Conexão recusada');
    expect(screenHtml).toContain("Santa Bárbara d&#x27;Oeste");

    const bureaucrat: UserSession = {
      id: 'uid_bureaucrat_geo',
      username: 'PedroBurocrata',
      role: 'bureaucrat',
      editCount: 50,
      avatar: 'PB',
      email: 'pedrohenriquecardonaperes@gmail.com',
    };
    const vpnHtml = renderToStaticMarkup(<VpnAdminChecker currentUser={bureaucrat} />);
    expect(vpnHtml).toContain('data-testid="vpn-geo-policy-summary"');
    expect(vpnHtml).toContain('ext-geo-ip-blocker');
    expect(vpnHtml).toContain("Santa Bárbara d&#x27;Oeste");
  });
});

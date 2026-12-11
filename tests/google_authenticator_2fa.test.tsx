import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const signInWithPopupMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: {
      uid: 'google-user-2fa-1',
      email: 'editor.2fa@example.com',
      displayName: 'Editor 2FA',
      photoURL: null,
    },
  }))
);

const signInWithCredentialMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: {
      uid: 'google-user-2fa-cred',
      email: 'legacy.user@example.com',
      displayName: 'Legacy User',
      photoURL: null,
    },
  }))
);

const signOutMock = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({ currentUser: null })),
  GoogleAuthProvider: class {
    static credential = vi.fn((token: string) => ({ idToken: token }));
    setCustomParameters = vi.fn();
  },
  signInWithPopup: signInWithPopupMock,
  signInWithCredential: signInWithCredentialMock,
  signOut: signOutMock,
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn(() => ({})),
  doc: vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
  setDoc: vi.fn(async () => {}),
  deleteDoc: vi.fn(async () => {}),
  getDocs: vi.fn(async () => ({ forEach: () => {}, size: 0 })),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => ({}) })),
  getDocFromServer: vi.fn(async () => ({ exists: () => true })),
  onSnapshot: vi.fn(() => vi.fn()),
  query: vi.fn(() => ({})),
  limit: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  orderBy: vi.fn(() => ({})),
}));

import {
  base32Decode,
  base32Encode,
  buildGoogleAuthenticatorOtpAuthUri,
  formatTotpSecretForDisplay,
  generateBackupCodes,
  generateTotpCode,
  generateTotpSecretBase32,
  hashBackupCode,
  verifyTotpCode,
} from '../src/utils/totp';
import {
  GoogleAuthenticatorPersistenceAdapter,
  clearGoogleAuthenticatorSession,
  completeTotpEnrollment,
  ensureGoogleAuthenticatorVerified,
  getValidGoogleAuthenticatorSessionProof,
  hasValidGoogleAuthenticatorSession,
  inspectGoogleAuthenticatorStatus,
  isGoogleAuthenticatorSessionProofValid,
  issueGoogleAuthenticatorSessionProof,
  prepareTotpEnrollment,
  registerGoogleAuthenticatorGate,
  registerGoogleAuthenticatorPersistence,
  resetGoogleAuthenticatorForUser,
  verifyExistingGoogleAuthenticator,
} from '../src/services/googleAuthenticator';
import {
  clearMarioRecaptchaProof,
  issueMarioRecaptchaProof,
  registerMarioRecaptchaGate,
} from '../src/services/marioRecaptcha';
import { formatSeedCode } from '../src/game/marioRecaptchaLevels';
import {
  fetchUserTotpStateFromFirestore,
  loginWithGoogle,
  loginWithGoogleCredential,
  logoutGoogle,
  saveUserTotpEnrollmentToFirestore,
  updateUserTotpVerificationInFirestore,
  deleteUserTotpEnrollmentFromFirestore,
} from '../src/firebase';
import { GoogleAuthenticatorModal } from '../src/components/GoogleAuthenticatorModal';
import { UserTotpSecretRecord } from '../src/types';

function restoreDefaultFirebasePersistence(): void {
  registerGoogleAuthenticatorPersistence({
    loadTotpState: fetchUserTotpStateFromFirestore,
    saveTotpEnrollment: saveUserTotpEnrollmentToFirestore,
    updateTotpVerification: updateUserTotpVerificationInFirestore,
    deleteTotpEnrollment: deleteUserTotpEnrollmentFromFirestore,
  });
}

describe('Google Authenticator (TOTP 2FA) Mandatory Authentication', () => {
  beforeEach(() => {
    clearGoogleAuthenticatorSession();
    clearMarioRecaptchaProof();
    signInWithPopupMock.mockClear();
    signInWithCredentialMock.mockClear();
    signOutMock.mockClear();
    restoreDefaultFirebasePersistence();
  });

  it('matches RFC 6238 SHA-1 TOTP test vector and verifies within ±1 time-step skew', async () => {
    // RFC 6238 ASCII secret "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
    const rfcSecretAscii = new TextEncoder().encode('12345678901234567890');
    const rfcSecretBase32 = base32Encode(rfcSecretAscii);
    expect(rfcSecretBase32).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(Array.from(base32Decode(rfcSecretBase32))).toEqual(Array.from(rfcSecretAscii));

    // At t = 59s (59_000 ms), RFC 6238 6-digit SHA-1 expected TOTP = 287082
    const codeAt59s = await generateTotpCode(rfcSecretBase32, 59_000, 30, 6);
    expect(codeAt59s).toBe('287082');

    // Exact timestamp verification
    const exactCheck = await verifyTotpCode(rfcSecretBase32, '287082', {
      timestampMs: 59_000,
      window: 1,
    });
    expect(exactCheck.valid).toBe(true);

    // Adjacent 30s window skew tolerance (t = 65s is counter=2, code from counter=1 is still accepted)
    const skewCheck = await verifyTotpCode(rfcSecretBase32, '287082', {
      timestampMs: 65_000,
      window: 1,
    });
    expect(skewCheck.valid).toBe(true);

    // Outside ±1 window must fail
    const expiredCheck = await verifyTotpCode(rfcSecretBase32, '287082', {
      timestampMs: 120_000,
      window: 1,
    });
    expect(expiredCheck.valid).toBe(false);

    // Wrong code must fail
    const wrongCheck = await verifyTotpCode(rfcSecretBase32, '000000', {
      timestampMs: 59_000,
      window: 1,
    });
    expect(wrongCheck.valid).toBe(false);
  });

  it('builds valid otpauth:// URI, Base32 secret formatting, and SHA-256 backup code hashes', async () => {
    const secret = generateTotpSecretBase32(20);
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(formatTotpSecretForDisplay(secret)).toContain(' ');

    const uri = buildGoogleAuthenticatorOtpAuthUri({
      secretBase32: secret,
      accountName: 'usuario@example.com',
      issuer: 'NotMediaWiki',
    });
    expect(uri.startsWith('otpauth://totp/NotMediaWiki:usuario%40example.com?')).toBe(true);
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain('issuer=NotMediaWiki');
    expect(uri).toContain('algorithm=SHA1');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');

    const backupCodes = generateBackupCodes(6);
    expect(backupCodes).toHaveLength(6);
    expect(backupCodes.every(c => /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c))).toBe(true);
    const hashA = await hashBackupCode(backupCodes[0]);
    const hashB = await hashBackupCode(backupCodes[0].replace('-', '').toLowerCase());
    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);
  });

  it('enforces mandatory enrollment for both new users and existing/legacy users without 2FA, and verifies returning 2FA users', async () => {
    const secretStore = new Map<string, UserTotpSecretRecord>();
    const userDocs = new Map<string, { totpEnabled?: boolean }>([
      // Legacy user exists in /users without Google Authenticator configured
      ['legacy-uid', { totpEnabled: false }],
    ]);

    const mockAdapter: GoogleAuthenticatorPersistenceAdapter = {
      loadTotpState: async uid => {
        const userDoc = userDocs.get(uid);
        const secretRecord = secretStore.get(uid) || null;
        return {
          hasExistingUserDoc: Boolean(userDoc),
          totpEnabled: Boolean(secretRecord?.enabled && userDoc?.totpEnabled),
          secretRecord,
        };
      },
      saveTotpEnrollment: async (uid, record) => {
        secretStore.set(uid, record);
        userDocs.set(uid, { totpEnabled: true });
      },
      updateTotpVerification: async (uid, record) => {
        secretStore.set(uid, record);
      },
      deleteTotpEnrollment: async uid => {
        secretStore.delete(uid);
        if (userDocs.has(uid)) {
          userDocs.set(uid, { totpEnabled: false });
        }
      },
    };
    const unregisterMockPersistence = registerGoogleAuthenticatorPersistence(mockAdapter);

    // 1) New user -> must enroll Google Authenticator
    const newUserStatus = await inspectGoogleAuthenticatorStatus({
      uid: 'brand-new-uid',
      email: 'novo@example.com',
      displayName: 'Novo Usuario',
    });
    expect(newUserStatus.mode).toBe('new_user_enroll');

    const prepNew = prepareTotpEnrollment({
      uid: 'brand-new-uid',
      email: 'novo@example.com',
    });
    const invalidNewEnroll = await completeTotpEnrollment({
      user: { uid: 'brand-new-uid', email: 'novo@example.com' },
      secretBase32: prepNew.secretBase32,
      issuer: prepNew.issuer,
      accountLabel: prepNew.accountLabel,
      backupCodes: prepNew.backupCodes,
      codeInput: '111111',
    });
    expect(invalidNewEnroll.ok).toBe(false);

    const validNewCode = await generateTotpCode(prepNew.secretBase32);
    const validNewEnroll = await completeTotpEnrollment({
      user: { uid: 'brand-new-uid', email: 'novo@example.com' },
      secretBase32: prepNew.secretBase32,
      issuer: prepNew.issuer,
      accountLabel: prepNew.accountLabel,
      backupCodes: prepNew.backupCodes,
      codeInput: validNewCode,
    });
    expect(validNewEnroll.ok).toBe(true);
    expect(hasValidGoogleAuthenticatorSession('brand-new-uid')).toBe(true);
    clearGoogleAuthenticatorSession();

    // After enrolling, next login prompts for TOTP code ('verify_existing')
    const returningNewUserStatus = await inspectGoogleAuthenticatorStatus({
      uid: 'brand-new-uid',
      email: 'novo@example.com',
    });
    expect(returningNewUserStatus.mode).toBe('verify_existing');

    // 2) Legacy ("antigo") user without Google Authenticator -> must enroll
    const legacyStatus = await inspectGoogleAuthenticatorStatus({
      uid: 'legacy-uid',
      email: 'antigo@example.com',
      displayName: 'Usuario Antigo',
    });
    expect(legacyStatus.mode).toBe('legacy_user_enroll');

    const prepLegacy = prepareTotpEnrollment({
      uid: 'legacy-uid',
      email: 'antigo@example.com',
    });
    const validLegacyCode = await generateTotpCode(prepLegacy.secretBase32);
    const enrolledLegacy = await completeTotpEnrollment({
      user: { uid: 'legacy-uid', email: 'antigo@example.com' },
      secretBase32: prepLegacy.secretBase32,
      issuer: prepLegacy.issuer,
      accountLabel: prepLegacy.accountLabel,
      backupCodes: prepLegacy.backupCodes,
      codeInput: validLegacyCode,
    });
    expect(enrolledLegacy.ok).toBe(true);
    clearGoogleAuthenticatorSession();

    // 3) Returning user verifies with TOTP OR single-use backup code
    const afterLegacyStatus = await inspectGoogleAuthenticatorStatus({
      uid: 'legacy-uid',
      email: 'antigo@example.com',
    });
    expect(afterLegacyStatus.mode).toBe('verify_existing');
    expect(afterLegacyStatus.secretRecord).not.toBeNull();

    const backupVerify = await verifyExistingGoogleAuthenticator({
      user: { uid: 'legacy-uid', email: 'antigo@example.com' },
      secretRecord: afterLegacyStatus.secretRecord!,
      codeInput: prepLegacy.backupCodes[0],
      allowBackupCode: true,
    });
    expect(backupVerify.ok).toBe(true);
    expect(backupVerify.usedBackupCode).toBe(true);
    expect(backupVerify.remainingBackupCodesCount).toBe(5);
    clearGoogleAuthenticatorSession();

    // Reusing consumed backup code must fail
    const latestLegacyRecord = secretStore.get('legacy-uid')!;
    const reuseBackup = await verifyExistingGoogleAuthenticator({
      user: { uid: 'legacy-uid', email: 'antigo@example.com' },
      secretRecord: latestLegacyRecord,
      codeInput: prepLegacy.backupCodes[0],
      allowBackupCode: true,
    });
    expect(reuseBackup.ok).toBe(false);

    // Valid TOTP code succeeds
    const liveTotp = await generateTotpCode(latestLegacyRecord.secretBase32);
    const totpVerify = await verifyExistingGoogleAuthenticator({
      user: { uid: 'legacy-uid', email: 'antigo@example.com' },
      secretRecord: latestLegacyRecord,
      codeInput: liveTotp,
    });
    expect(totpVerify.ok).toBe(true);
    expect(totpVerify.usedBackupCode).toBe(false);
    expect(hasValidGoogleAuthenticatorSession('legacy-uid')).toBe(true);

    // Reset clears enrollment so user must re-enroll next time
    await resetGoogleAuthenticatorForUser('legacy-uid');
    expect(hasValidGoogleAuthenticatorSession('legacy-uid')).toBe(false);
    const resetStatus = await inspectGoogleAuthenticatorStatus({
      uid: 'legacy-uid',
      email: 'antigo@example.com',
    });
    expect(resetStatus.mode).toBe('legacy_user_enroll');

    unregisterMockPersistence();
  });

  it('rejects tampered or uid-mismatched 2FA session proofs and coalesces concurrent gate checks', async () => {
    const proof = issueGoogleAuthenticatorSessionProof({
      uid: 'uid-a',
      method: 'totp',
    });
    expect(isGoogleAuthenticatorSessionProofValid(proof, 'uid-a')).toBe(true);
    expect(isGoogleAuthenticatorSessionProofValid(proof, 'uid-b')).toBe(false);
    expect(isGoogleAuthenticatorSessionProofValid({ ...proof, uid: 'uid-b' }, 'uid-b')).toBe(
      false
    );
    expect(
      isGoogleAuthenticatorSessionProofValid(
        proof,
        'uid-a',
        Date.parse(proof.expiresAt) + 1000
      )
    ).toBe(false);

    clearGoogleAuthenticatorSession();

    // Fail-closed when no UI gate is mounted
    await expect(
      ensureGoogleAuthenticatorVerified({ uid: 'uid-no-gate', email: 'x@example.com' })
    ).resolves.toBe(false);

    // Deduplicate simultaneous gate invocations for same uid
    let gateCalls = 0;
    const unregister = registerGoogleAuthenticatorGate(async user => {
      gateCalls++;
      await new Promise(resolve => setTimeout(resolve, 10));
      issueGoogleAuthenticatorSessionProof({ uid: user.uid, method: 'totp' });
      return true;
    });

    const [res1, res2] = await Promise.all([
      ensureGoogleAuthenticatorVerified({ uid: 'uid-concurrent', email: 'c@example.com' }),
      ensureGoogleAuthenticatorVerified({ uid: 'uid-concurrent', email: 'c@example.com' }),
    ]);
    expect(res1).toBe(true);
    expect(res2).toBe(true);
    expect(gateCalls).toBe(1);
    expect(getValidGoogleAuthenticatorSessionProof('uid-concurrent')?.uid).toBe(
      'uid-concurrent'
    );

    unregister();
  });

  it('blocks loginWithGoogle and loginWithGoogleCredential if Google Authenticator is cancelled and signs out Firebase Auth', async () => {
    issueMarioRecaptchaProof({
      challengeId: 'chal-2fa-test',
      stageId: 'wiki-1-overworld',
      stageName: 'W-1 · Ilha WikiWorldWeb',
      seed: 104729,
      seedCode: formatSeedCode(104729),
      elapsedMs: 12000,
      score: 1800,
      coins: 3,
    });

    const unregisterReject = registerGoogleAuthenticatorGate(async () => false);
    await expect(loginWithGoogle()).rejects.toMatchObject({
      code: 'auth/totp-cancelled',
    });
    expect(signInWithPopupMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalled();
    unregisterReject();

    // Also test loginWithGoogleCredential fail-closed rejection
    signOutMock.mockClear();
    const unregisterRejectCred = registerGoogleAuthenticatorGate(async () => false);
    await expect(loginWithGoogleCredential('fake-google-id-token')).rejects.toMatchObject({
      code: 'auth/totp-cancelled',
    });
    expect(signInWithCredentialMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalled();
    unregisterRejectCred();

    // Re-issue Mario proof & approve Google Authenticator
    issueMarioRecaptchaProof({
      challengeId: 'chal-2fa-ok',
      stageId: 'wiki-1-overworld',
      stageName: 'W-1 · Ilha WikiWorldWeb',
      seed: 104729,
      seedCode: formatSeedCode(104729),
      elapsedMs: 12000,
      score: 1800,
      coins: 3,
    });
    const unregisterApprove = registerGoogleAuthenticatorGate(async user => {
      issueGoogleAuthenticatorSessionProof({ uid: user.uid, method: 'totp' });
      return true;
    });

    const session = await loginWithGoogle();
    expect(session.id).toBe('google-user-2fa-1');
    expect(hasValidGoogleAuthenticatorSession('google-user-2fa-1')).toBe(true);

    await logoutGoogle();
    expect(hasValidGoogleAuthenticatorSession('google-user-2fa-1')).toBe(false);
    unregisterApprove();
  });

  it('renders GoogleAuthenticatorModal cleanly for new user, legacy user, and existing 2FA verification modes and mounts in App.tsx', () => {
    const newUserHtml = renderToStaticMarkup(
      <GoogleAuthenticatorModal
        initialOpen
        initialUser={{ uid: 'u-new', email: 'novo@example.com' }}
        initialInspection={{
          mode: 'new_user_enroll',
          hasExistingUserDoc: false,
          totpEnabled: false,
          secretRecord: null,
        }}
        initialPreparedEnrollment={{
          secretBase32: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          issuer: 'NotMediaWiki',
          accountLabel: 'novo@example.com',
          otpauthUri: 'otpauth://totp/NotMediaWiki:novo%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          backupCodes: ['AAAA-1111', 'BBBB-2222'],
        }}
      />
    );
    expect(newUserHtml).toContain('Ativar Google Autenticador');
    expect(newUserHtml).toContain('Ativação obrigatória para novos usuários');
    expect(newUserHtml).toContain('AAAA-1111');
    expect(newUserHtml).toContain('Ativar e Entrar');
    expect(newUserHtml).not.toContain('border-l-4');
    expect(newUserHtml).not.toContain('animate-pulse');

    const legacyHtml = renderToStaticMarkup(
      <GoogleAuthenticatorModal
        initialOpen
        initialUser={{ uid: 'u-old', email: 'antigo@example.com' }}
        initialInspection={{
          mode: 'legacy_user_enroll',
          hasExistingUserDoc: true,
          totpEnabled: false,
          secretRecord: null,
        }}
        initialPreparedEnrollment={{
          secretBase32: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          issuer: 'NotMediaWiki',
          accountLabel: 'antigo@example.com',
          otpauthUri: 'otpauth://totp/NotMediaWiki:antigo%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
          backupCodes: ['CCCC-3333', 'DDDD-4444'],
        }}
      />
    );
    expect(legacyHtml).toContain('Google Autenticador Obrigatório');
    expect(legacyHtml).toContain('Conta antiga sem Google Autenticador configurado');

    const verifyHtml = renderToStaticMarkup(
      <GoogleAuthenticatorModal
        initialOpen
        initialUser={{ uid: 'u-ver', email: 'verificado@example.com' }}
        initialInspection={{
          mode: 'verify_existing',
          hasExistingUserDoc: true,
          totpEnabled: true,
          secretRecord: {
            userId: 'u-ver',
            enabled: true,
            secretBase32: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
            issuer: 'NotMediaWiki',
            accountLabel: 'verificado@example.com',
            backupCodeHashes: [],
            enrolledAt: '2026-01-01T00:00:00.000Z',
            lastVerifiedAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        }}
      />
    );
    expect(verifyHtml).toContain('Verificação Google Autenticador');
    expect(verifyHtml).toContain('Autenticação em duas etapas exigida');
    expect(verifyHtml).toContain('Usar código de recuperação');
    expect(verifyHtml).toContain('Verificar e Entrar');

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSource).toContain('<GoogleAuthenticatorModal');
    expect(appSource).toContain('ensureGoogleAuthenticatorVerified');

    const rulesSource = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    expect(rulesSource).toContain('match /user_totp_secrets/{userId}');
    expect(rulesSource).toContain('allow list: if false;');
  });
});

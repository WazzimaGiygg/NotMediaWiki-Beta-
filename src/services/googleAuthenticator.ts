import { UserTotpSecretRecord } from '../types';
import {
  buildGoogleAuthenticatorOtpAuthUri,
  generateBackupCodes,
  generateTotpSecretBase32,
  hashBackupCode,
  normalizeBackupCode,
  normalizeTotpSecret,
  verifyTotpCode,
} from '../utils/totp';

export type GoogleAuthenticatorMode =
  | 'new_user_enroll'
  | 'legacy_user_enroll'
  | 'verify_existing';

export interface GoogleAuthenticatorUserIdentity {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}

export interface GoogleAuthenticatorStateSnapshot {
  hasExistingUserDoc: boolean;
  totpEnabled: boolean;
  secretRecord: UserTotpSecretRecord | null;
}

export interface GoogleAuthenticatorPersistenceAdapter {
  loadTotpState: (uid: string) => Promise<GoogleAuthenticatorStateSnapshot>;
  saveTotpEnrollment: (uid: string, record: UserTotpSecretRecord) => Promise<void>;
  updateTotpVerification: (uid: string, record: UserTotpSecretRecord) => Promise<void>;
  deleteTotpEnrollment: (uid: string) => Promise<void>;
}

export interface GoogleAuthenticatorSessionProof {
  token: string;
  uid: string;
  method: 'totp' | 'backup_code' | 'enrollment';
  verifiedAt: string;
  expiresAt: string;
  nonce: string;
}

export interface PreparedTotpEnrollment {
  secretBase32: string;
  issuer: string;
  accountLabel: string;
  otpauthUri: string;
  backupCodes: string[];
}

export interface TotpInspectionResult {
  mode: GoogleAuthenticatorMode;
  hasExistingUserDoc: boolean;
  totpEnabled: boolean;
  secretRecord: UserTotpSecretRecord | null;
}

const SESSION_STORAGE_KEY = 'nmw_google_auth_2fa_session_v1';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours per authenticated browser session

let inMemoryProof: GoogleAuthenticatorSessionProof | null = null;
let registeredGateOpener:
  | ((user: GoogleAuthenticatorUserIdentity) => Promise<boolean>)
  | null = null;
let persistenceAdapter: GoogleAuthenticatorPersistenceAdapter | null = null;
const inFlightVerifications = new Map<string, Promise<boolean>>();

function computeSessionSignature(parts: {
  uid: string;
  method: string;
  verifiedAt: string;
  expiresAt: string;
  nonce: string;
}): string {
  const payload = [
    parts.uid,
    parts.method,
    parts.verifiedAt,
    parts.expiresAt,
    parts.nonce,
  ].join('|');

  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `ga2fa-v1-${hash.toString(16).padStart(8, '0')}`;
}

function readProofFromStorage(): GoogleAuthenticatorSessionProof | null {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return inMemoryProof;
  }
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return inMemoryProof;
    const parsed = JSON.parse(raw) as GoogleAuthenticatorSessionProof;
    if (parsed && parsed.token && parsed.uid) {
      inMemoryProof = parsed;
      return parsed;
    }
  } catch {
    // Ignore parse error
  }
  return inMemoryProof;
}

function writeProofToStorage(proof: GoogleAuthenticatorSessionProof | null): void {
  inMemoryProof = proof;
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (proof) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(proof));
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore quota failure
  }
}

export function isGoogleAuthenticatorSessionProofValid(
  proof: GoogleAuthenticatorSessionProof | null | undefined,
  expectedUid?: string,
  nowMs = Date.now()
): proof is GoogleAuthenticatorSessionProof {
  if (!proof || !proof.token || !proof.uid || !proof.expiresAt || !proof.verifiedAt) {
    return false;
  }
  if (expectedUid && proof.uid !== expectedUid) {
    return false;
  }
  const expiresMs = Date.parse(proof.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return false;
  }
  const expected = computeSessionSignature({
    uid: proof.uid,
    method: proof.method,
    verifiedAt: proof.verifiedAt,
    expiresAt: proof.expiresAt,
    nonce: proof.nonce,
  });
  return proof.token === expected;
}

export function issueGoogleAuthenticatorSessionProof(input: {
  uid: string;
  method: 'totp' | 'backup_code' | 'enrollment';
}): GoogleAuthenticatorSessionProof {
  const now = Date.now();
  const verifiedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  const nonce = Math.random().toString(36).slice(2, 12);

  const token = computeSessionSignature({
    uid: input.uid,
    method: input.method,
    verifiedAt,
    expiresAt,
    nonce,
  });

  const proof: GoogleAuthenticatorSessionProof = {
    token,
    uid: input.uid,
    method: input.method,
    verifiedAt,
    expiresAt,
    nonce,
  };
  writeProofToStorage(proof);
  return proof;
}

export function getValidGoogleAuthenticatorSessionProof(
  expectedUid?: string
): GoogleAuthenticatorSessionProof | null {
  const proof = readProofFromStorage();
  if (!proof) return null;
  const storedUid = proof.uid;
  if (!isGoogleAuthenticatorSessionProofValid(proof, expectedUid)) {
    if (!expectedUid || storedUid === expectedUid) {
      writeProofToStorage(null);
    }
    return null;
  }
  return proof;
}

export function hasValidGoogleAuthenticatorSession(uid: string): boolean {
  if (!uid) return false;
  return Boolean(getValidGoogleAuthenticatorSessionProof(uid));
}

export function clearGoogleAuthenticatorSession(): void {
  writeProofToStorage(null);
}

export function registerGoogleAuthenticatorPersistence(
  adapter: GoogleAuthenticatorPersistenceAdapter
): () => void {
  persistenceAdapter = adapter;
  return () => {
    if (persistenceAdapter === adapter) {
      persistenceAdapter = null;
    }
  };
}

export function registerGoogleAuthenticatorGate(
  opener: (user: GoogleAuthenticatorUserIdentity) => Promise<boolean>
): () => void {
  registeredGateOpener = opener;
  return () => {
    if (registeredGateOpener === opener) {
      registeredGateOpener = null;
    }
  };
}

export function hasRegisteredGoogleAuthenticatorGate(): boolean {
  return Boolean(registeredGateOpener);
}

/**
 * Ensures the authenticated Google user has passed Google Authenticator (TOTP 2FA)
 * in the current browser session. Deduplicates concurrent calls for the same uid.
 * Fails closed when no UI gate is mounted and no valid session proof exists.
 */
export async function ensureGoogleAuthenticatorVerified(
  user: GoogleAuthenticatorUserIdentity | null | undefined
): Promise<boolean> {
  if (!user || !user.uid) {
    return false;
  }

  if (getValidGoogleAuthenticatorSessionProof(user.uid)) {
    return true;
  }

  const existingPromise = inFlightVerifications.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  if (!registeredGateOpener) {
    return false;
  }

  const verificationPromise = (async () => {
    try {
      const ok = await registeredGateOpener!(user);
      return Boolean(ok) && hasValidGoogleAuthenticatorSession(user.uid);
    } catch {
      return false;
    } finally {
      inFlightVerifications.delete(user.uid);
    }
  })();

  inFlightVerifications.set(user.uid, verificationPromise);
  return verificationPromise;
}

export async function inspectGoogleAuthenticatorStatus(
  user: GoogleAuthenticatorUserIdentity
): Promise<TotpInspectionResult> {
  if (!persistenceAdapter) {
    throw new Error('Adaptador de persistência do Google Autenticador não inicializado.');
  }

  const state = await persistenceAdapter.loadTotpState(user.uid);
  const hasActiveSecret = Boolean(
    state.secretRecord &&
      state.secretRecord.enabled &&
      normalizeTotpSecret(state.secretRecord.secretBase32).length >= 16
  );

  if (hasActiveSecret) {
    return {
      mode: 'verify_existing',
      hasExistingUserDoc: state.hasExistingUserDoc,
      totpEnabled: true,
      secretRecord: state.secretRecord,
    };
  }

  return {
    mode: state.hasExistingUserDoc ? 'legacy_user_enroll' : 'new_user_enroll',
    hasExistingUserDoc: state.hasExistingUserDoc,
    totpEnabled: false,
    secretRecord: null,
  };
}

export function prepareTotpEnrollment(
  user: GoogleAuthenticatorUserIdentity
): PreparedTotpEnrollment {
  const secretBase32 = generateTotpSecretBase32(20);
  const issuer = 'NotMediaWiki';
  const accountLabel =
    (user.email || '').trim() ||
    (user.displayName || '').trim() ||
    user.uid;
  const otpauthUri = buildGoogleAuthenticatorOtpAuthUri({
    secretBase32,
    accountName: accountLabel,
    issuer,
  });
  const backupCodes = generateBackupCodes(6);

  return {
    secretBase32,
    issuer,
    accountLabel,
    otpauthUri,
    backupCodes,
  };
}

export async function completeTotpEnrollment(params: {
  user: GoogleAuthenticatorUserIdentity;
  secretBase32: string;
  issuer: string;
  accountLabel: string;
  backupCodes: string[];
  codeInput: string;
}): Promise<{ ok: boolean; error?: string; record?: UserTotpSecretRecord }> {
  if (!persistenceAdapter) {
    return {
      ok: false,
      error: 'Serviço de persistência 2FA indisponível no momento.',
    };
  }

  const check = await verifyTotpCode(params.secretBase32, params.codeInput, { window: 1 });
  if (!check.valid) {
    return {
      ok: false,
      error:
        'Código inválido. Confira os 6 dígitos exibidos no app Google Autenticador e tente novamente.',
    };
  }

  const nowIso = new Date().toISOString();
  const backupCodeHashes = await Promise.all(
    params.backupCodes.map(code => hashBackupCode(code))
  );

  const record: UserTotpSecretRecord = {
    userId: params.user.uid,
    enabled: true,
    secretBase32: normalizeTotpSecret(params.secretBase32),
    issuer: params.issuer || 'NotMediaWiki',
    accountLabel: params.accountLabel || params.user.email || params.user.uid,
    backupCodeHashes,
    enrolledAt: nowIso,
    lastVerifiedAt: nowIso,
    updatedAt: nowIso,
  };

  await persistenceAdapter.saveTotpEnrollment(params.user.uid, record);
  issueGoogleAuthenticatorSessionProof({
    uid: params.user.uid,
    method: 'enrollment',
  });

  return { ok: true, record };
}

export async function verifyExistingGoogleAuthenticator(params: {
  user: GoogleAuthenticatorUserIdentity;
  secretRecord: UserTotpSecretRecord;
  codeInput: string;
  allowBackupCode?: boolean;
}): Promise<{
  ok: boolean;
  usedBackupCode?: boolean;
  remainingBackupCodesCount?: number;
  error?: string;
}> {
  if (!persistenceAdapter) {
    return {
      ok: false,
      error: 'Serviço de persistência 2FA indisponível no momento.',
    };
  }

  const rawInput = String(params.codeInput || '').trim();
  if (!rawInput) {
    return {
      ok: false,
      error: 'Informe o código de 6 dígitos do Google Autenticador ou um código de recuperação.',
    };
  }

  const totpCheck = await verifyTotpCode(params.secretRecord.secretBase32, rawInput, {
    window: 1,
  });

  const nowIso = new Date().toISOString();

  if (totpCheck.valid) {
    const updatedRecord: UserTotpSecretRecord = {
      ...params.secretRecord,
      lastVerifiedAt: nowIso,
      updatedAt: nowIso,
    };
    await persistenceAdapter.updateTotpVerification(params.user.uid, updatedRecord);
    issueGoogleAuthenticatorSessionProof({
      uid: params.user.uid,
      method: 'totp',
    });
    return { ok: true, usedBackupCode: false };
  }

  if (params.allowBackupCode !== false) {
    const normalizedBackup = normalizeBackupCode(rawInput);
    if (normalizedBackup.length >= 6) {
      const inputHash = await hashBackupCode(normalizedBackup);
      const hashes = Array.isArray(params.secretRecord.backupCodeHashes)
        ? params.secretRecord.backupCodeHashes
        : [];
      const matchIndex = hashes.findIndex(h => h === inputHash);
      if (matchIndex !== -1) {
        const nextHashes = hashes.filter((_, idx) => idx !== matchIndex);
        const updatedRecord: UserTotpSecretRecord = {
          ...params.secretRecord,
          backupCodeHashes: nextHashes,
          lastVerifiedAt: nowIso,
          updatedAt: nowIso,
        };
        await persistenceAdapter.updateTotpVerification(params.user.uid, updatedRecord);
        issueGoogleAuthenticatorSessionProof({
          uid: params.user.uid,
          method: 'backup_code',
        });
        return {
          ok: true,
          usedBackupCode: true,
          remainingBackupCodesCount: nextHashes.length,
        };
      }
    }
  }

  return {
    ok: false,
    error:
      'Código incorreto ou expirado. Verifique o horário do dispositivo e tente o código atual do Google Autenticador.',
  };
}

export async function resetGoogleAuthenticatorForUser(uid: string): Promise<void> {
  if (!persistenceAdapter) {
    throw new Error('Adaptador de persistência do Google Autenticador não inicializado.');
  }
  await persistenceAdapter.deleteTotpEnrollment(uid);
  const currentProof = readProofFromStorage();
  if (currentProof && currentProof.uid === uid) {
    clearGoogleAuthenticatorSession();
  }
}

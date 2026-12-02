import { MarioRecaptchaStageId } from '../game/marioRecaptchaLevels';

export interface MarioRecaptchaProof {
  token: string;
  challengeId: string;
  stageId: MarioRecaptchaStageId;
  stageName: string;
  seed?: number;
  seedCode?: string;
  completedAt: string;
  elapsedMs: number;
  score: number;
  coins: number;
  expiresAt: string;
  nonce: string;
}

const STORAGE_KEY = 'nmw_mario_recaptcha_proof_v1';
const PROOF_TTL_MS = 10 * 60 * 1000; // 10 minutes

let inMemoryProof: MarioRecaptchaProof | null = null;
let registeredGateOpener: (() => Promise<boolean>) | null = null;

function computeSignature(parts: {
  challengeId: string;
  stageId: string;
  seedCode?: string;
  completedAt: string;
  elapsedMs: number;
  score: number;
  coins: number;
  nonce: string;
}): string {
  const payload = [
    parts.challengeId,
    parts.stageId,
    parts.seedCode || '',
    parts.completedAt,
    String(parts.elapsedMs),
    String(parts.score),
    String(parts.coins),
    parts.nonce,
  ].join('|');

  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `mario-ts-v1-${hash.toString(16).padStart(8, '0')}`;
}

function readProofFromStorage(): MarioRecaptchaProof | null {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return inMemoryProof;
  }
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return inMemoryProof;
    const parsed = JSON.parse(raw) as MarioRecaptchaProof;
    if (parsed && parsed.token) {
      inMemoryProof = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage parse failure
  }
  return inMemoryProof;
}

function writeProofToStorage(proof: MarioRecaptchaProof | null): void {
  inMemoryProof = proof;
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    if (proof) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(proof));
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota failure
  }
}

export function isMarioRecaptchaProofValid(
  proof: MarioRecaptchaProof | null | undefined,
  nowMs = Date.now()
): proof is MarioRecaptchaProof {
  if (!proof || !proof.token || !proof.stageId || !proof.expiresAt) return false;
  const expiresMs = Date.parse(proof.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) return false;

  const expected = computeSignature({
    challengeId: proof.challengeId,
    stageId: proof.stageId,
    seedCode: proof.seedCode,
    completedAt: proof.completedAt,
    elapsedMs: proof.elapsedMs,
    score: proof.score,
    coins: proof.coins,
    nonce: proof.nonce,
  });
  return proof.token === expected;
}

export function issueMarioRecaptchaProof(input: {
  challengeId: string;
  stageId: MarioRecaptchaStageId;
  stageName: string;
  seed?: number;
  seedCode?: string;
  elapsedMs: number;
  score: number;
  coins: number;
}): MarioRecaptchaProof {
  const now = Date.now();
  const completedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + PROOF_TTL_MS).toISOString();
  const nonce = Math.random().toString(36).slice(2, 10);
  const elapsedMs = Math.max(0, Math.round(input.elapsedMs));
  const score = Math.max(0, Math.round(input.score));
  const coins = Math.max(0, Math.round(input.coins));

  const token = computeSignature({
    challengeId: input.challengeId,
    stageId: input.stageId,
    seedCode: input.seedCode,
    completedAt,
    elapsedMs,
    score,
    coins,
    nonce,
  });

  const proof: MarioRecaptchaProof = {
    token,
    challengeId: input.challengeId,
    stageId: input.stageId,
    stageName: input.stageName,
    ...(input.seed !== undefined ? { seed: input.seed } : {}),
    ...(input.seedCode ? { seedCode: input.seedCode } : {}),
    completedAt,
    elapsedMs,
    score,
    coins,
    expiresAt,
    nonce,
  };
  writeProofToStorage(proof);
  return proof;
}

export function getValidMarioRecaptchaProof(): MarioRecaptchaProof | null {
  const proof = readProofFromStorage();
  if (!isMarioRecaptchaProofValid(proof)) {
    if (proof) writeProofToStorage(null);
    return null;
  }
  return proof;
}

export function consumeMarioRecaptchaProof(): MarioRecaptchaProof | null {
  const proof = getValidMarioRecaptchaProof();
  writeProofToStorage(null);
  return proof;
}

export function clearMarioRecaptchaProof(): void {
  writeProofToStorage(null);
}

export function registerMarioRecaptchaGate(opener: () => Promise<boolean>): () => void {
  registeredGateOpener = opener;
  return () => {
    if (registeredGateOpener === opener) {
      registeredGateOpener = null;
    }
  };
}

export function hasRegisteredMarioRecaptchaGate(): boolean {
  return Boolean(registeredGateOpener);
}

/**
 * Ensures the user has completed a Super Mario TypeScript Beta stage challenge
 * before executing Google login.
 * If no valid proof exists and the UI gate is mounted, opens the playable challenge modal.
 */
export async function ensureMarioRecaptchaVerified(): Promise<boolean> {
  if (getValidMarioRecaptchaProof()) {
    return true;
  }
  if (registeredGateOpener) {
    return await registeredGateOpener();
  }
  return false;
}

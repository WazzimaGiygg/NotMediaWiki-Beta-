/**
 * RFC 4648 Base32 & RFC 6238 / RFC 4226 TOTP (Google Authenticator compatible)
 * Uses Web Crypto API (browser & Node 20+ / Vitest compatible).
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function normalizeTotpSecret(secret: string): string {
  return secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(input: string): Uint8Array {
  const clean = normalizeTotpSecret(input);
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error(`Caractere Base32 inválido no segredo TOTP: ${clean[i]}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return new Uint8Array(output);
}

function getWebCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API indisponível neste ambiente.');
}

export function generateTotpSecretBase32(byteLength = 20): string {
  const cryptoApi = getWebCrypto();
  const bytes = new Uint8Array(byteLength);
  cryptoApi.getRandomValues(bytes);
  return base32Encode(bytes);
}

export function formatTotpSecretForDisplay(secretBase32: string): string {
  const clean = normalizeTotpSecret(secretBase32);
  return clean.match(/.{1,4}/g)?.join(' ') || clean;
}

export function buildGoogleAuthenticatorOtpAuthUri(params: {
  secretBase32: string;
  accountName: string;
  issuer?: string;
}): string {
  const issuer = (params.issuer || 'NotMediaWiki').trim() || 'NotMediaWiki';
  const account = (params.accountName || 'usuario').trim() || 'usuario';
  const secret = normalizeTotpSecret(params.secretBase32);
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const search = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${search.toString()}`;
}

export function getTotpRemainingSeconds(timestampMs = Date.now(), period = 30): number {
  const seconds = Math.floor(timestampMs / 1000);
  const mod = seconds % period;
  return period - mod;
}

async function generateHotpForCounter(
  secretBytes: Uint8Array,
  counter: number,
  digits = 6
): Promise<string> {
  const cryptoApi = getWebCrypto();
  const counterBuffer = new ArrayBuffer(8);
  const view = new DataView(counterBuffer);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const rawKeyBytes = new Uint8Array(secretBytes.length);
  rawKeyBytes.set(secretBytes);

  const key = await cryptoApi.subtle.importKey(
    'raw',
    rawKeyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const hmacBuffer = await cryptoApi.subtle.sign('HMAC', key, counterBuffer);
  const hmac = new Uint8Array(hmacBuffer);
  const offset = hmac[hmac.length - 1] & 0x0f;

  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const modulo = 10 ** digits;
  return String(binary % modulo).padStart(digits, '0');
}

export async function generateTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  period = 30,
  digits = 6
): Promise<string> {
  const secretBytes = base32Decode(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / period);
  return generateHotpForCounter(secretBytes, counter, digits);
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyTotpCode(
  secretBase32: string,
  codeInput: string,
  options?: {
    window?: number;
    timestampMs?: number;
    period?: number;
    digits?: number;
  }
): Promise<{ valid: boolean; matchedCounter?: number; remainingSeconds: number }> {
  const period = options?.period ?? 30;
  const digits = options?.digits ?? 6;
  const window = options?.window ?? 1;
  const timestampMs = options?.timestampMs ?? Date.now();
  const remainingSeconds = getTotpRemainingSeconds(timestampMs, period);

  const cleanedCode = String(codeInput || '').replace(/[\s\-_]+/g, '').trim();
  if (!/^\d+$/.test(cleanedCode) || cleanedCode.length !== digits) {
    return { valid: false, remainingSeconds };
  }

  const normalizedSecret = normalizeTotpSecret(secretBase32);
  if (normalizedSecret.length < 16) {
    return { valid: false, remainingSeconds };
  }

  const secretBytes = base32Decode(normalizedSecret);
  const baseCounter = Math.floor(timestampMs / 1000 / period);

  for (let delta = -window; delta <= window; delta++) {
    const candidateCounter = baseCounter + delta;
    if (candidateCounter < 0) continue;
    const expected = await generateHotpForCounter(secretBytes, candidateCounter, digits);
    if (timingSafeEqualStrings(cleanedCode, expected)) {
      return { valid: true, matchedCounter: candidateCounter, remainingSeconds };
    }
  }

  return { valid: false, remainingSeconds };
}

export function generateBackupCodes(count = 6): string[] {
  const cryptoApi = getWebCrypto();
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codes: string[] = [];
  const randomBytes = new Uint8Array(8);

  for (let i = 0; i < count; i++) {
    cryptoApi.getRandomValues(randomBytes);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[randomBytes[j] % alphabet.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function normalizeBackupCode(code: string): string {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function hashBackupCode(code: string): Promise<string> {
  const cryptoApi = getWebCrypto();
  const normalized = normalizeBackupCode(code);
  const encoded = new TextEncoder().encode(normalized);
  const digest = await cryptoApi.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

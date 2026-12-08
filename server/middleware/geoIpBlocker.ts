import { Request, Response, NextFunction } from 'express';
import net from 'net';
import {
  DEFAULT_GEO_BLOCKED_CITIES,
  DEFAULT_GEO_BLOCK_MESSAGE,
  evaluateGeoConnection,
  GeoBlockEvaluationResult,
} from '../../src/utils/geoIpBlocker.js';
import { hashTelemetryToken, extractSubnetPrefix } from '../../src/utils/accountLinkEvaluator.js';

export interface ServerGeoIpBlockerPolicy {
  enabled: boolean;
  blockedCities: string[];
  blockedCidrs: string[];
  statusCode: number;
  blockMessage: string;
  lookupRemoteIp: boolean;
}

export interface RefusedGeoAttemptLog {
  timestamp: string;
  source: 'header' | 'cidr' | 'geoip_lookup' | 'sandbox';
  detectedCity: string;
  matchedRule: string;
  subnetPrefix: string;
  ipHash: string;
  path: string;
}

interface GeoLookupCacheEntry {
  city: string;
  countryCode: string;
  expiresAt: number;
}

const DEFAULT_POLICY: ServerGeoIpBlockerPolicy = {
  enabled: true,
  blockedCities: [...DEFAULT_GEO_BLOCKED_CITIES],
  blockedCidrs: [],
  statusCode: 403,
  blockMessage: DEFAULT_GEO_BLOCK_MESSAGE,
  lookupRemoteIp: true,
};

let currentPolicy: ServerGeoIpBlockerPolicy = {
  ...DEFAULT_POLICY,
  blockedCities: [...DEFAULT_POLICY.blockedCities],
  blockedCidrs: [...DEFAULT_POLICY.blockedCidrs],
};
let totalRefusedConnections = 0;
const recentRefusedAttempts: RefusedGeoAttemptLog[] = [];
const MAX_RECENT_LOGS = 60;

const geoLookupCache = new Map<string, GeoLookupCacheEntry>();
const GEO_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_GEO_CACHE_SIZE = 2000;

export function getGeoIpBlockerPolicy(): ServerGeoIpBlockerPolicy {
  return {
    ...currentPolicy,
    blockedCities: [...currentPolicy.blockedCities],
    blockedCidrs: [...currentPolicy.blockedCidrs],
  };
}

export function updateGeoIpBlockerPolicy(
  patch: Partial<ServerGeoIpBlockerPolicy>
): ServerGeoIpBlockerPolicy {
  const nextStatus =
    typeof patch.statusCode === 'number' && patch.statusCode >= 400 && patch.statusCode <= 599
      ? Math.floor(patch.statusCode)
      : currentPolicy.statusCode;

  currentPolicy = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : currentPolicy.enabled,
    blockedCities: Array.isArray(patch.blockedCities)
      ? patch.blockedCities
          .map(s => String(s).trim())
          .filter(s => s.length >= 2)
          .slice(0, 100)
      : currentPolicy.blockedCities,
    blockedCidrs: Array.isArray(patch.blockedCidrs)
      ? patch.blockedCidrs
          .map(s => String(s).trim())
          .filter(s => s.length >= 3)
          .slice(0, 200)
      : currentPolicy.blockedCidrs,
    statusCode: nextStatus,
    blockMessage:
      typeof patch.blockMessage === 'string' && patch.blockMessage.trim().length > 0
        ? patch.blockMessage.trim().slice(0, 600)
        : currentPolicy.blockMessage,
    lookupRemoteIp:
      typeof patch.lookupRemoteIp === 'boolean'
        ? patch.lookupRemoteIp
        : currentPolicy.lookupRemoteIp,
  };

  return getGeoIpBlockerPolicy();
}

export function resetGeoIpBlockerPolicyForTests(): void {
  currentPolicy = {
    ...DEFAULT_POLICY,
    blockedCities: [...DEFAULT_POLICY.blockedCities],
    blockedCidrs: [...DEFAULT_POLICY.blockedCidrs],
  };
  totalRefusedConnections = 0;
  recentRefusedAttempts.length = 0;
  geoLookupCache.clear();
}

export function getGeoIpBlockerStatus(includeLogs: boolean = false) {
  return {
    extensionId: 'ext-geo-ip-blocker',
    enabled: currentPolicy.enabled,
    blockedCitiesCount: currentPolicy.blockedCities.length,
    blockedCidrsCount: currentPolicy.blockedCidrs.length,
    statusCode: currentPolicy.statusCode,
    lookupRemoteIp: currentPolicy.lookupRemoteIp,
    totalRefusedConnections,
    ...(includeLogs
      ? {
          blockedCities: [...currentPolicy.blockedCities],
          blockedCidrs: [...currentPolicy.blockedCidrs],
          recentRefusedAttempts: [...recentRefusedAttempts],
        }
      : {}),
  };
}

export function extractClientIpFromGeoRequest(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return cfIp.trim().replace(/^::ffff:/i, '');
  }
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().replace(/^::ffff:/i, '');
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().replace(/^::ffff:/i, '');
  }
  return String(req.ip || '127.0.0.1').trim().replace(/^::ffff:/i, '');
}

function decodeHeaderCity(rawValue: unknown): string {
  if (typeof rawValue !== 'string') return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

export function extractCityHeaderFromRequest(req: Request): string {
  const candidateHeaders = [
    'x-appengine-city',
    'cf-ipcity',
    'x-vercel-ip-city',
    'x-geo-city',
    'x-client-city',
    'x-forwarded-city',
  ];
  for (const h of candidateHeaders) {
    const val = decodeHeaderCity(req.headers[h]);
    if (val && val !== '?' && val.toLowerCase() !== 'unknown') {
      return val;
    }
  }
  return '';
}

export function isPublicRoutableIp(ip: string): boolean {
  const clean = String(ip || '').trim().replace(/^::ffff:/i, '');
  const version = net.isIP(clean);
  if (version === 0) return false;

  if (version === 4) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n))) return false;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a >= 224) return false;
    return true;
  }

  const lower = clean.toLowerCase();
  if (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return false;
  }
  return true;
}

async function resolvePublicIpCity(ip: string): Promise<{ city: string; countryCode: string } | null> {
  if (!isPublicRoutableIp(ip)) return null;

  const cached = geoLookupCache.get(ip);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return { city: cached.city, countryCode: cached.countryCode };
  }

  if (typeof fetch !== 'function') return null;

  const setCache = (city: string, countryCode: string) => {
    if (geoLookupCache.size >= MAX_GEO_CACHE_SIZE) {
      const oldestKey = geoLookupCache.keys().next().value;
      if (oldestKey) geoLookupCache.delete(oldestKey);
    }
    geoLookupCache.set(ip, {
      city,
      countryCode,
      expiresAt: now + GEO_CACHE_TTL_MS,
    });
  };

  try {
    const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const data = (await res.json()) as any;
      if (data && !data.error) {
        const city = String(data.city || '').trim();
        const countryCode = String(data.country_code || data.country || '').trim();
        setCache(city, countryCode);
        return { city, countryCode };
      }
    }
  } catch {
    // Fallback below
  }

  try {
    const fallbackRes = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(1500),
    });
    if (fallbackRes.ok) {
      const fb = (await fallbackRes.json()) as any;
      if (fb && fb.success !== false) {
        const city = String(fb.city || '').trim();
        const countryCode = String(fb.country_code || '').trim();
        setCache(city, countryCode);
        return { city, countryCode };
      }
    }
  } catch {
    // Ignore transient GeoIP provider outages
  }

  setCache('', '');
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildRefusedHtmlResponse(
  message: string,
  matchedRule: string,
  subnetPrefix: string
): string {
  const safeMessage = escapeHtml(message);
  const safeRule = escapeHtml(matchedRule);
  const safeSubnet = escapeHtml(subnetPrefix);

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>Conexão Recusada — Bloqueio Geográfico IP</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    main { max-width: 540px; width: 100%; background: #1e293b; border: 1px solid #9f1239; border-radius: 12px; padding: 26px; box-sizing: border-box; }
    h1 { font-size: 1.25rem; margin: 0 0 12px; color: #ffffff; }
    p { font-size: 0.94rem; line-height: 1.55; color: #cbd5e1; margin: 0 0 16px; }
    .meta { font-family: monospace; font-size: 0.8rem; color: #fda4af; background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 10px 12px; line-height: 1.6; }
  </style>
</head>
<body>
  <main>
    <h1>Conexão recusada por política de geolocalização IP</h1>
    <p>${safeMessage}</p>
    <div class="meta">
      <div>Extensão: ext-geo-ip-blocker (HTTP 403)</div>
      <div>Localidade / Regra bloqueada: ${safeRule}</div>
      <div>Sub-rede mascarada: ${safeSubnet}</div>
    </div>
  </main>
</body>
</html>`;
}

function recordRefusalLog(entry: RefusedGeoAttemptLog): void {
  totalRefusedConnections += 1;
  recentRefusedAttempts.unshift(entry);
  if (recentRefusedAttempts.length > MAX_RECENT_LOGS) {
    recentRefusedAttempts.pop();
  }
}

export function evaluateSandboxGeoCheck(input: {
  ip?: string;
  city?: string;
  countryCode?: string;
}): GeoBlockEvaluationResult {
  return evaluateGeoConnection(
    {
      ip: input.ip,
      city: input.city,
      countryCode: input.countryCode,
    },
    currentPolicy
  );
}

/**
 * Middleware Express que recusa conexões HTTP cuja origem IP corresponda a uma cidade
 * ou faixa bloqueada (por padrão: Santa Bárbara d'Oeste).
 */
export async function geoIpBlockerMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawPath = (req.path || '').toLowerCase();

    // Mantém /health acessível para probes de infraestrutura
    if (rawPath === '/health') {
      next();
      return;
    }

    if (!currentPolicy.enabled) {
      next();
      return;
    }

    const clientIp = extractClientIpFromGeoRequest(req);
    let headerCity = extractCityHeaderFromRequest(req);
    let source: RefusedGeoAttemptLog['source'] = headerCity ? 'header' : 'cidr';

    let evaluation = evaluateGeoConnection(
      {
        ip: clientIp,
        city: headerCity,
      },
      currentPolicy
    );

    // Se não veio cabeçalho de cidade pelo proxy reverso e temos IP público roteável, consulta GeoIP
    if (!evaluation.blocked && !headerCity && currentPolicy.lookupRemoteIp && isPublicRoutableIp(clientIp)) {
      const resolved = await resolvePublicIpCity(clientIp);
      if (resolved?.city) {
        headerCity = resolved.city;
        source = 'geoip_lookup';
        evaluation = evaluateGeoConnection(
          {
            ip: clientIp,
            city: resolved.city,
            countryCode: resolved.countryCode,
          },
          currentPolicy
        );
      }
    }

    if (evaluation.blocked) {
      const matchedRule = evaluation.matchedCity || evaluation.matchedCidr || "Santa Bárbara d'Oeste";
      const subnetPrefix = extractSubnetPrefix(clientIp);
      const ipHash = hashTelemetryToken(`geoip:${clientIp}`);

      recordRefusalLog({
        timestamp: new Date().toISOString(),
        source,
        detectedCity: headerCity || matchedRule,
        matchedRule,
        subnetPrefix,
        ipHash,
        path: (req.originalUrl || req.path || '/').slice(0, 200),
      });

      res.setHeader('X-Geo-Block', 'refused');
      res.setHeader('X-Geo-Matched-City', encodeURIComponent(matchedRule));
      res.setHeader('Cache-Control', 'no-store');

      const wantsJson =
        rawPath.startsWith('/api') ||
        rawPath.startsWith('/w/') ||
        (req.get('accept') || '').toLowerCase().includes('application/json');

      if (wantsJson) {
        res.status(currentPolicy.statusCode).json({
          error: currentPolicy.blockMessage,
          code: evaluation.code,
          extension: 'ext-geo-ip-blocker',
          matchedCity: evaluation.matchedCity,
          matchedCidr: evaluation.matchedCidr,
          subnetPrefix,
        });
        return;
      }

      res
        .status(currentPolicy.statusCode)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send(buildRefusedHtmlResponse(currentPolicy.blockMessage, matchedRule, subnetPrefix));
      return;
    }

    next();
  } catch (err) {
    console.warn('[GeoIpBlocker] Non-fatal middleware fallback:', err);
    if (!res.headersSent) {
      next();
    }
  }
}

import {
  DEFAULT_GEO_BLOCK_MESSAGE,
  evaluateGeoConnection,
  GeoBlockEvaluationResult,
} from './geoIpBlocker';
import { GeoIpBlockerConfig, getGeoIpBlockerConfig } from '../extensions/geoIpBlockerExtension';

export interface ClientGeoCheckResult extends GeoBlockEvaluationResult {
  detectedIp?: string;
  detectedCity?: string;
  countryCode?: string;
  blockMessage: string;
}

export function evaluateClientGeoSnapshot(
  snapshot: { ip?: string; city?: string; countryCode?: string },
  config: GeoIpBlockerConfig = getGeoIpBlockerConfig()
): ClientGeoCheckResult {
  if (!config.isActive) {
    return {
      blocked: false,
      code: 'ALLOWED',
      detectedIp: snapshot.ip,
      detectedCity: snapshot.city,
      countryCode: snapshot.countryCode,
      blockMessage: config.blockMessage || DEFAULT_GEO_BLOCK_MESSAGE,
    };
  }

  const evalResult = evaluateGeoConnection(
    {
      ip: snapshot.ip,
      city: snapshot.city,
      countryCode: snapshot.countryCode,
    },
    {
      enabled: config.isActive,
      blockedCities: config.blockedCities,
      blockedCidrs: config.blockedCidrs,
      statusCode: config.responseCode,
      blockMessage: config.blockMessage,
    }
  );

  return {
    ...evalResult,
    detectedIp: snapshot.ip,
    detectedCity: snapshot.city,
    countryCode: snapshot.countryCode,
    blockMessage: config.blockMessage || DEFAULT_GEO_BLOCK_MESSAGE,
  };
}

/**
 * Consulta a geolocalização do IP público do navegador e verifica se a cidade
 * de origem está na política de recusa de conexão (ex.: Santa Bárbara d'Oeste).
 */
export async function probeAndEvaluateClientGeoConnection(
  config: GeoIpBlockerConfig = getGeoIpBlockerConfig()
): Promise<ClientGeoCheckResult> {
  if (!config.isActive || !config.lookupRemoteIp || typeof fetch !== 'function') {
    return {
      blocked: false,
      code: 'ALLOWED',
      blockMessage: config.blockMessage || DEFAULT_GEO_BLOCK_MESSAGE,
    };
  }

  const parseAndEvaluate = (ip: string, city: string, countryCode: string): ClientGeoCheckResult =>
    evaluateClientGeoSnapshot({ ip, city, countryCode }, config);

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 1800) : null;
    const res = await fetch('https://ipapi.co/json/', {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (timer) clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (data && !data.error && (data.city || data.ip)) {
        return parseAndEvaluate(
          String(data.ip || ''),
          String(data.city || ''),
          String(data.country_code || data.country || '')
        );
      }
    }
  } catch {
    // Fallback below
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 1800) : null;
    const res = await fetch('https://ipwho.is/', {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (timer) clearTimeout(timer);

    if (res.ok) {
      const fb = await res.json();
      if (fb && fb.success !== false && (fb.city || fb.ip)) {
        return parseAndEvaluate(
          String(fb.ip || ''),
          String(fb.city || ''),
          String(fb.country_code || '')
        );
      }
    }
  } catch {
    // Ignore GeoIP network errors on browser startup
  }

  return {
    blocked: false,
    code: 'ALLOWED',
    blockMessage: config.blockMessage || DEFAULT_GEO_BLOCK_MESSAGE,
  };
}

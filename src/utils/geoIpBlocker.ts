/**
 * Utilitário compartilhado de normalização e avaliação de bloqueio geográfico por cidade e faixa IP.
 * Aplicado em dupla camada (servidor Express HTTP + cliente SPA / auditoria VPN).
 */

export const DEFAULT_GEO_BLOCKED_CITIES: string[] = ["Santa Bárbara d'Oeste"];

export const DEFAULT_GEO_BLOCK_MESSAGE =
  "Conexão recusada: acessos originados de endereços IP da cidade de Santa Bárbara d'Oeste não são permitidos nesta plataforma.";

export interface GeoBlockPolicyConfig {
  enabled: boolean;
  blockedCities: string[];
  blockedCidrs: string[];
  statusCode: number;
  blockMessage: string;
}

export interface GeoConnectionInput {
  ip?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  countryCode?: string | null;
}

export interface GeoBlockEvaluationResult {
  blocked: boolean;
  code: 'GEO_CITY_CONNECTION_REFUSED' | 'GEO_CIDR_CONNECTION_REFUSED' | 'ALLOWED';
  matchedCity?: string;
  matchedCidr?: string;
  normalizedDetectedCity?: string;
  reason?: string;
}

/**
 * Normaliza nomes de cidades removendo acentuação, apóstrofos, hífens e sufixos de UF/país comuns.
 */
export function normalizeGeoCityName(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Unifica apóstrofos, hífens e underscores em espaço
    .replace(/['’`´\-_/.,]+/g, ' ')
    // Remove sufixos encadeados de estado/país (ex: " - SP", ", SP, Brazil")
    .replace(/(?:\s+\b(?:sp|sao paulo|br|brasil|brazil)\b)+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
}

/**
 * Gera variantes canônicas equivalentes (ex.: "d oeste", "do oeste", "doeste")
 * garantindo correspondência entre grafias de diferentes provedores GeoIP.
 */
function buildCityCanonicalForms(rawCity: string): string[] {
  const base = normalizeGeoCityName(rawCity);
  if (!base) return [];

  const forms = new Set<string>([base]);
  const collapsed = base.replace(/\s+/g, '');
  forms.add(collapsed);

  // Variações comuns para preposições "d'Oeste" / "do Oeste" / "d Oeste" / "dOeste"
  if (/\bd oeste\b/.test(base)) {
    forms.add(base.replace(/\bd oeste\b/g, 'do oeste'));
    forms.add(base.replace(/\bd oeste\b/g, 'doeste'));
  }
  if (/\bdo oeste\b/.test(base)) {
    forms.add(base.replace(/\bdo oeste\b/g, 'd oeste'));
    forms.add(base.replace(/\bdo oeste\b/g, 'doeste'));
  }
  if (/\bdoeste\b/.test(base)) {
    forms.add(base.replace(/\bdoeste\b/g, 'd oeste'));
    forms.add(base.replace(/\bdoeste\b/g, 'do oeste'));
  }

  return Array.from(forms);
}

/**
 * Verifica se o nome de cidade detectado corresponde a uma entrada da lista de bloqueio,
 * sem gerar falsos positivos com homônimos parciais (como "Santa Barbara" na Califórnia).
 */
export function matchesBlockedCityName(detectedCity: string, blockedEntry: string): boolean {
  const detectedForms = buildCityCanonicalForms(detectedCity);
  const entryForms = buildCityCanonicalForms(blockedEntry);

  if (detectedForms.length === 0 || entryForms.length === 0) {
    return false;
  }

  const entrySet = new Set(entryForms);
  return detectedForms.some(form => entrySet.has(form));
}

function parseIpv4ToInt(ip: string): number | null {
  const clean = String(ip || '').trim().split('/')[0];
  const m = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (octets.some(o => o < 0 || o > 255)) return null;
  return (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
}

function parseIpv4Cidr(cidrOrIp: string): { network: number; mask: number; prefixLen: number } | null {
  const clean = String(cidrOrIp || '').trim();
  const [ipPart, prefixPart] = clean.split('/');
  const ipInt = parseIpv4ToInt(ipPart);
  if (ipInt === null) return null;
  const prefixLen = prefixPart !== undefined ? Number(prefixPart) : 32;
  if (!Number.isInteger(prefixLen) || prefixLen < 0 || prefixLen > 32) return null;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return {
    network: (ipInt & mask) >>> 0,
    mask,
    prefixLen,
  };
}

export function matchesGeoBlockedCidr(ip: string, cidrRule: string): boolean {
  const cleanIp = String(ip || '').trim().replace(/^::ffff:/i, '');
  const cleanRule = String(cidrRule || '').trim();
  if (!cleanIp || !cleanRule) return false;

  const ruleCidr = parseIpv4Cidr(cleanRule);
  const ipParsed = parseIpv4Cidr(cleanIp);
  if (ruleCidr && ipParsed) {
    if (ipParsed.prefixLen < ruleCidr.prefixLen) return false;
    return ((ipParsed.network & ruleCidr.mask) >>> 0) === ruleCidr.network;
  }

  return cleanIp.toLowerCase() === cleanRule.toLowerCase();
}

/**
 * Avalia se uma conexão deve ser recusada pela política de bloqueio geográfico por cidade/CIDR.
 */
export function evaluateGeoConnection(
  input: GeoConnectionInput,
  policy: Partial<GeoBlockPolicyConfig> = {}
): GeoBlockEvaluationResult {
  const enabled = policy.enabled ?? true;
  if (!enabled) {
    return { blocked: false, code: 'ALLOWED' };
  }

  const blockedCities =
    Array.isArray(policy.blockedCities) && policy.blockedCities.length > 0
      ? policy.blockedCities
      : DEFAULT_GEO_BLOCKED_CITIES;

  const blockedCidrs = Array.isArray(policy.blockedCidrs) ? policy.blockedCidrs : [];
  const rawCity = String(input.city || '').trim();
  const rawIp = String(input.ip || '').trim().replace(/^::ffff:/i, '');

  if (rawCity) {
    for (const cityRule of blockedCities) {
      if (matchesBlockedCityName(rawCity, cityRule)) {
        return {
          blocked: true,
          code: 'GEO_CITY_CONNECTION_REFUSED',
          matchedCity: cityRule,
          normalizedDetectedCity: normalizeGeoCityName(rawCity),
          reason: `Conexão recusada: origem IP identificada na cidade bloqueada (${cityRule}).`,
        };
      }
    }
  }

  if (rawIp && blockedCidrs.length > 0) {
    for (const cidr of blockedCidrs) {
      if (matchesGeoBlockedCidr(rawIp, cidr)) {
        return {
          blocked: true,
          code: 'GEO_CIDR_CONNECTION_REFUSED',
          matchedCidr: cidr,
          reason: `Conexão recusada: endereço IP (${rawIp}) pertence à faixa bloqueada (${cidr}).`,
        };
      }
    }
  }

  return {
    blocked: false,
    code: 'ALLOWED',
    ...(rawCity ? { normalizedDetectedCity: normalizeGeoCityName(rawCity) } : {}),
  };
}

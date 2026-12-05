import { WikiExtension } from '../types';
import {
  DEFAULT_GEO_BLOCKED_CITIES,
  DEFAULT_GEO_BLOCK_MESSAGE,
} from '../utils/geoIpBlocker';

export const EXTENSION_GEO_IP_BLOCKER_ENABLED = true;

/**
 * Extensão GeoIpBlocker (ext-geo-ip-blocker)
 * Recusa conexões originadas de cidades ou faixas de IP bloqueadas (por padrão, Santa Bárbara d'Oeste),
 * operando tanto no gateway Express HTTP quanto na verificação de conexão do cliente.
 */
export const geoIpBlockerExtension: WikiExtension = {
  id: 'ext-geo-ip-blocker',
  name: 'GeoIpBlocker',
  namePt: 'Bloqueio Geográfico por Cidade (GeoIP)',
  version: '1.0.0',
  category: 'security',
  author: 'NotMediaWiki Security Guild & WazzimaGiygg Network Defense',
  description:
    "Recusa conexões originadas de endereços IP localizados em cidades restritas — bloqueando por padrão a cidade de Santa Bárbara d'Oeste (SP) — com resposta HTTP 403 no servidor Express e barreira imediata na camada de rede do cliente.",
  enabled: true,
  type: 'extension',
  url: 'https://core.wazzimagiygg.com/#/burocratas',
  license: 'GPL-2.0-or-later',
  hooks: [
    {
      name: 'MediaWikiServices',
      handler: 'GeoIpBlockerHooks::onIncomingHttpConnection',
      description:
        'Inspeciona cabeçalhos de geolocalização e endereço IP público das requisições HTTP, recusando conexões da cidade bloqueada com HTTP 403.',
    },
    {
      name: 'BeforeInitialize',
      handler: 'GeoIpBlockerHooks::onClientGeoVerification',
      description:
        'Valida a cidade do endereço IP público na inicialização do navegador e na auditoria VPN antes de liberar navegação ou login.',
    },
  ],
  config: [
    {
      key: '$wgGeoIpBlockerActive',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Ativa ou pausa a recusa automática de conexões originadas de cidades bloqueadas.',
    },
    {
      key: '$wgGeoBlockedCities',
      type: 'string',
      value: DEFAULT_GEO_BLOCKED_CITIES.join(', '),
      defaultValue: DEFAULT_GEO_BLOCKED_CITIES.join(', '),
      description:
        "Lista separada por vírgulas de cidades cuja conexão por IP deve ser recusada (padrão: Santa Bárbara d'Oeste).",
    },
    {
      key: '$wgGeoBlockedCidrs',
      type: 'string',
      value: '',
      defaultValue: '',
      description:
        'Lista opcional (separada por vírgulas) de IPs ou sub-redes CIDR adicionais a recusar na mesma política.',
    },
    {
      key: '$wgGeoBlockResponseCode',
      type: 'number',
      value: 403,
      defaultValue: 403,
      description:
        'Código HTTP retornado ao recusar a conexão (padrão: 403 Forbidden).',
    },
    {
      key: '$wgGeoBlockMessage',
      type: 'string',
      value: DEFAULT_GEO_BLOCK_MESSAGE,
      defaultValue: DEFAULT_GEO_BLOCK_MESSAGE,
      description:
        'Mensagem exibida ao visitante cuja conexão foi recusada por restrição geográfica de IP.',
    },
    {
      key: '$wgGeoLookupRemoteIp',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Consulta geolocalização por IP público quando o proxy reverso não enviar cabeçalhos de cidade.',
    },
  ],
  manifestJson: {
    name: 'GeoIpBlocker',
    version: '1.0.0',
    type: 'security',
    license_name: 'GPL-2.0-or-later',
    default_blocked_cities: ["Santa Bárbara d'Oeste"],
  },
  lastUpdated: '2026-12-04',
};

export interface GeoIpBlockerConfig {
  extensionEnabled: boolean;
  isActive: boolean;
  blockedCities: string[];
  blockedCidrs: string[];
  responseCode: number;
  blockMessage: string;
  lookupRemoteIp: boolean;
}

export function getGeoIpBlockerConfig(extensions?: WikiExtension[]): GeoIpBlockerConfig {
  let ext: WikiExtension | undefined = geoIpBlockerExtension;

  if (extensions && extensions.length > 0) {
    const found = extensions.find(
      e => e.id === geoIpBlockerExtension.id || e.name.toLowerCase() === 'geoipblocker'
    );
    if (found) ext = found;
  } else if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem('notmediawiki_extensions');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const found = parsed.find(
            (e: any) =>
              e?.id === geoIpBlockerExtension.id ||
              String(e?.name || '').toLowerCase() === 'geoipblocker'
          );
          if (found) ext = found;
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  const extensionEnabled = Boolean(ext?.enabled ?? true);

  const findConfig = <T,>(key: string, fallback: T): T => {
    const param = ext?.config?.find(c => c.key === key);
    if (param && param.value !== undefined && param.value !== null) {
      return param.value as T;
    }
    return fallback;
  };

  const activeFlag = Boolean(findConfig<boolean>('$wgGeoIpBlockerActive', true));
  const rawCities = String(
    findConfig<string>('$wgGeoBlockedCities', DEFAULT_GEO_BLOCKED_CITIES.join(', '))
  );
  const blockedCities = rawCities
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length >= 2);

  const rawCidrs = String(findConfig<string>('$wgGeoBlockedCidrs', ''));
  const blockedCidrs = rawCidrs
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length >= 3);

  const rawCode = Number(findConfig<number>('$wgGeoBlockResponseCode', 403));
  const responseCode =
    Number.isFinite(rawCode) && rawCode >= 400 && rawCode <= 599 ? Math.floor(rawCode) : 403;

  const rawMessage = String(
    findConfig<string>('$wgGeoBlockMessage', DEFAULT_GEO_BLOCK_MESSAGE)
  ).trim();
  const blockMessage = rawMessage || DEFAULT_GEO_BLOCK_MESSAGE;

  const lookupRemoteIp = Boolean(findConfig<boolean>('$wgGeoLookupRemoteIp', true));

  return {
    extensionEnabled,
    isActive: extensionEnabled && activeFlag,
    blockedCities: blockedCities.length > 0 ? blockedCities : [...DEFAULT_GEO_BLOCKED_CITIES],
    blockedCidrs,
    responseCode,
    blockMessage,
    lookupRemoteIp,
  };
}

/**
 * Sincroniza a política do GeoIpBlocker configurada pelo burocrata com o servidor Express.
 */
export async function syncGeoIpBlockerPolicyToServer(
  config: GeoIpBlockerConfig,
  idToken?: string | null
): Promise<void> {
  if (typeof fetch !== 'function' || !idToken) return;
  try {
    await fetch('/api/v1/security/geo-block', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        enabled: config.isActive,
        blockedCities: config.blockedCities,
        blockedCidrs: config.blockedCidrs,
        statusCode: config.responseCode,
        blockMessage: config.blockMessage,
        lookupRemoteIp: config.lookupRemoteIp,
      }),
    });
  } catch {
    // Ignore when server route is unavailable in offline/static previews
  }
}

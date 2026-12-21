import type { WikiExtension } from '../types.js';

export const EXTENSION_MEMORY_GUARD_ENABLED = true;

export const DEFAULT_MEMORY_GUARD_MESSAGE =
  'Proteção de Memória ativa: o Wiki-site está temporariamente limitando operações pesadas para evitar sobrecarga de memória. Tente novamente em alguns segundos.';

export type MemoryPressureLevel = 'normal' | 'elevated' | 'critical';

/**
 * Chaves protegidas no localStorage que NUNCA são removidas pela limpeza automática do MemoryGuard.
 */
const PROTECTED_STORAGE_PREFIXES = [
  'notmediawiki_extensions',
  'notmediawiki_theme',
  'notmediawiki_user_theme',
  'notmediawiki_privacy_consent',
  'notmediawiki_cookie_consent',
  'notmediawiki_draft_',
  'wiki_draft_',
  'firebase:',
  'theme',
];

/**
 * Chaves de cache temporário/descartável elegíveis para limpeza automática sob pressão de memória.
 */
const PURGEABLE_CACHE_PREFIXES = [
  'notmediawiki_cache_',
  'notmediawiki_preview_',
  'notmediawiki_search_cache_',
  'notmediawiki_parsoid_cache_',
  'wiki_cache_',
  'wiki_temp_',
  'temp_preview_',
];

/**
 * Extensão MemoryGuard (ext-memory-guard)
 * Previne sobrecarga de memória no Wiki-site (servidor Node.js + navegador) usando:
 * - Limite LRU e purga automática de caches HTML/Parsoid e histórico de eventos no servidor;
 * - Descarte temporário (HTTP 503 com Retry-After) de requisições pesadas sob pressão crítica;
 * - Monitoramento e limpeza leve de caches descartáveis e players iframe ociosos no navegador.
 */
export const memoryGuardExtension: WikiExtension = {
  id: 'ext-memory-guard',
  name: 'MemoryGuard',
  namePt: 'Proteção contra Sobrecarga de Memória (MemoryGuard)',
  version: '1.0.0',
  category: 'infra',
  author: 'NotMediaWiki Core Reliability & Performance',
  description:
    'Previne travamentos e sobrecarga de memória (OOM) no Wiki-site com cache LRU limitado, purga automática de caches HTML e eventos no servidor, contenção temporária (HTTP 503) de operações pesadas em pressão crítica e limpeza segura de caches descartáveis e players ociosos no navegador.',
  enabled: EXTENSION_MEMORY_GUARD_ENABLED,
  type: 'extension',
  url: 'https://core.wazzimagiygg.com/#/burocratas',
  license: 'Apache-2.0',
  hooks: [
    {
      name: 'MediaWikiServices',
      handler: 'MemoryGuardHooks::onMonitorServerMemory',
      description:
        'Monitora heapUsed/RSS do servidor Express, executa purga automática dos caches LRU em pressão elevada e ativa load-shedding HTTP 503 em operações pesadas sob pressão crítica.',
    },
    {
      name: 'ParserAfterParse',
      handler: 'MemoryGuardHooks::onEnforceHtmlCacheLimit',
      description:
        'Garante que o cache de HTML compilado pelo Parsoid respeite o limite máximo configurado ($wgMemoryGuardMaxHtmlCacheEntries).',
    },
    {
      name: 'BeforeInitialize',
      handler: 'MemoryGuardHooks::onClientMemoryGuardTick',
      description:
        'Executa verificação leve de memória/localStorage no navegador e descarrega players embutidos excedentes para manter a navegação fluida.',
    },
  ],
  config: [
    {
      key: '$wgMemoryGuardActive',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description: 'Ativa ou pausa a proteção automática contra sobrecarga de memória.',
    },
    {
      key: '$wgMemoryGuardSoftThresholdPercent',
      type: 'number',
      value: 75,
      defaultValue: 75,
      description:
        'Percentual de uso de memória (heap ou RSS) que aciona limpeza preventiva automática dos caches (40% a 95%).',
    },
    {
      key: '$wgMemoryGuardCriticalThresholdPercent',
      type: 'number',
      value: 90,
      defaultValue: 90,
      description:
        'Percentual crítico de uso de memória que aciona purga agressiva e contenção temporária de rotas pesadas (60% a 98%).',
    },
    {
      key: '$wgMemoryGuardMaxHtmlCacheEntries',
      type: 'number',
      value: 80,
      defaultValue: 80,
      description:
        'Quantidade máxima de páginas renderizadas mantidas simultaneamente no cache LRU HTML do servidor (10 a 500).',
    },
    {
      key: '$wgMemoryGuardMaxEventHistory',
      type: 'number',
      value: 120,
      defaultValue: 120,
      description:
        'Limite máximo de eventos recentes retidos em memória no stream de mudanças recentes (20 a 500).',
    },
    {
      key: '$wgMemoryGuardMaxRssMb',
      type: 'number',
      value: 512,
      defaultValue: 512,
      description:
        'Teto de referência de memória RSS (em MB) do processo Node.js para cálculo de pressão (128 a 4096 MB).',
    },
    {
      key: '$wgMemoryGuardShedHeavyRequests',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Quando em pressão crítica, recusa temporariamente (HTTP 503 + Retry-After) operações pesadas de parse/importação/IA preservando leitura e saúde.',
    },
    {
      key: '$wgMemoryGuardClientAutoCleanup',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Ativa limpeza automática segura de caches temporários no navegador e descarregamento de players embutidos excedentes.',
    },
    {
      key: '$wgMemoryGuardClientMaxStorageKb',
      type: 'number',
      value: 3072,
      defaultValue: 3072,
      description:
        'Limite suave (em KB) para uso de localStorage antes de purgar caches temporários descartáveis (512 a 5120 KB).',
    },
    {
      key: '$wgMemoryGuardMaxActiveEmbeds',
      type: 'number',
      value: 2,
      defaultValue: 2,
      description:
        'Número máximo de players de vídeo embutidos ativos simultaneamente na mesma página antes de reverter os mais antigos para miniatura (1 a 8).',
    },
  ],
  manifestJson: {
    name: 'MemoryGuard',
    version: '1.0.0',
    type: 'infra',
    license_name: 'Apache-2.0',
    prevents_memory_overload: true,
  },
  lastUpdated: '2026-12-20',
};

export interface MemoryGuardConfig {
  extensionEnabled: boolean;
  isActive: boolean;
  softThresholdPercent: number;
  criticalThresholdPercent: number;
  maxHtmlCacheEntries: number;
  maxEventHistory: number;
  maxRssMb: number;
  shedHeavyRequests: boolean;
  clientAutoCleanup: boolean;
  clientMaxStorageKb: number;
  maxActiveEmbeds: number;
}

export interface ClientMemoryCleanupResult {
  level: MemoryPressureLevel;
  heapUsagePercent: number | null;
  storageUsedKb: number;
  removedStorageKeys: number;
  freedStorageBytes: number;
  unloadedEmbeds: number;
  timestamp: string;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function getMemoryGuardConfig(extensions?: WikiExtension[]): MemoryGuardConfig {
  let ext: WikiExtension | undefined = memoryGuardExtension;

  if (extensions && extensions.length > 0) {
    const found = extensions.find(
      e => e.id === memoryGuardExtension.id || e.name.toLowerCase() === 'memoryguard'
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
              e?.id === memoryGuardExtension.id ||
              String(e?.name || '').toLowerCase() === 'memoryguard'
          );
          if (found) ext = found;
        }
      }
    } catch {
      // Ignora erros de leitura do storage
    }
  }

  const extensionEnabled = Boolean(ext?.enabled ?? EXTENSION_MEMORY_GUARD_ENABLED);

  const findConfig = <T,>(key: string, fallback: T): T => {
    const param = ext?.config?.find(c => c.key === key);
    if (param && param.value !== undefined && param.value !== null) {
      return param.value as T;
    }
    return fallback;
  };

  const activeFlag = Boolean(findConfig<boolean>('$wgMemoryGuardActive', true));
  const softThresholdPercent = clampNumber(
    findConfig<number>('$wgMemoryGuardSoftThresholdPercent', 75),
    40,
    95,
    75
  );
  const rawCritical = clampNumber(
    findConfig<number>('$wgMemoryGuardCriticalThresholdPercent', 90),
    60,
    98,
    90
  );
  const criticalThresholdPercent = Math.max(rawCritical, Math.min(98, softThresholdPercent + 5));

  return {
    extensionEnabled,
    isActive: extensionEnabled && activeFlag,
    softThresholdPercent,
    criticalThresholdPercent,
    maxHtmlCacheEntries: clampNumber(
      findConfig<number>('$wgMemoryGuardMaxHtmlCacheEntries', 80),
      10,
      500,
      80
    ),
    maxEventHistory: clampNumber(
      findConfig<number>('$wgMemoryGuardMaxEventHistory', 120),
      20,
      500,
      120
    ),
    maxRssMb: clampNumber(findConfig<number>('$wgMemoryGuardMaxRssMb', 512), 128, 4096, 512),
    shedHeavyRequests: Boolean(findConfig<boolean>('$wgMemoryGuardShedHeavyRequests', true)),
    clientAutoCleanup: Boolean(findConfig<boolean>('$wgMemoryGuardClientAutoCleanup', true)),
    clientMaxStorageKb: clampNumber(
      findConfig<number>('$wgMemoryGuardClientMaxStorageKb', 3072),
      512,
      5120,
      3072
    ),
    maxActiveEmbeds: clampNumber(
      findConfig<number>('$wgMemoryGuardMaxActiveEmbeds', 2),
      1,
      8,
      2
    ),
  };
}

function isProtectedStorageKey(key: string): boolean {
  const lower = (key || '').toLowerCase();
  return PROTECTED_STORAGE_PREFIXES.some(prefix => lower.startsWith(prefix.toLowerCase()));
}

function isPurgeableCacheKey(key: string): boolean {
  const lower = (key || '').toLowerCase();
  if (isProtectedStorageKey(lower)) return false;
  return PURGEABLE_CACHE_PREFIXES.some(prefix => lower.startsWith(prefix.toLowerCase()));
}

/**
 * Lê o uso atual de heap JS no navegador (quando disponível via performance.memory).
 */
export function readBrowserHeapUsagePercent(): number | null {
  try {
    const perf = typeof performance !== 'undefined' ? (performance as any) : null;
    const mem = perf?.memory;
    if (
      mem &&
      typeof mem.usedJSHeapSize === 'number' &&
      typeof mem.jsHeapSizeLimit === 'number' &&
      mem.jsHeapSizeLimit > 0
    ) {
      return Math.min(100, Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100));
    }
  } catch {
    // Ignora navegadores sem performance.memory
  }
  return null;
}

/**
 * Estima o uso atual do localStorage em bytes e KB.
 */
export function measureLocalStorageUsage(storage?: Storage | null): {
  bytes: number;
  kb: number;
  purgeableKeys: Array<{ key: string; bytes: number }>;
} {
  if (!storage) return { bytes: 0, kb: 0, purgeableKeys: [] };
  let totalBytes = 0;
  const purgeableKeys: Array<{ key: string; bytes: number }> = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key) continue;
      const value = storage.getItem(key) || '';
      const entryBytes = (key.length + value.length) * 2;
      totalBytes += entryBytes;
      if (isPurgeableCacheKey(key)) {
        purgeableKeys.push({ key, bytes: entryBytes });
      }
    }
  } catch {
    // Ignora erros de acesso ao storage
  }
  return {
    bytes: totalBytes,
    kb: Math.round(totalBytes / 1024),
    purgeableKeys,
  };
}

/**
 * Restaura um player YouTube ativo (iframe) para o card leve de miniatura, liberando memória do DOM.
 */
function unloadYouTubeEmbedFigure(figure: HTMLElement): boolean {
  const stage = figure.querySelector('[data-youtube-stage="true"]') as HTMLElement | null;
  if (!stage) return false;
  const videoId = (figure.getAttribute('data-youtube-id') || '').trim();
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return false;

  const title = (figure.getAttribute('data-youtube-title') || 'Vídeo do YouTube').trim();
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const trigger = document.createElement('div');
  trigger.setAttribute('role', 'button');
  trigger.setAttribute('tabindex', '0');
  trigger.setAttribute('data-youtube-trigger', 'true');
  trigger.setAttribute('aria-label', `Reproduzir vídeo do YouTube: ${title}`);
  trigger.className =
    'group relative block w-full h-full cursor-pointer select-none overflow-hidden bg-slate-950 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-500';
  trigger.innerHTML = `<img src="https://i.ytimg.com/vi/${videoId}/hqdefault.jpg" alt="${safeTitle}" loading="lazy" class="w-full h-full object-cover opacity-90 transition-opacity duration-200 group-hover:opacity-100" /><div class="absolute inset-0 bg-slate-950/35 transition-colors duration-200 group-hover:bg-slate-950/20 flex flex-col items-center justify-center gap-2.5 p-4"><span aria-hidden="true" class="flex items-center justify-center w-16 h-12 rounded-xl bg-red-600 shadow-lg transition-transform duration-200 group-hover:scale-105 group-hover:bg-red-500"><span style="display:block;width:0;height:0;border-top:10px solid transparent;border-bottom:10px solid transparent;border-left:18px solid #ffffff;margin-left:4px;"></span></span><span class="px-3 py-1 rounded-md bg-slate-950/80 text-white text-xs font-medium text-center leading-snug max-w-xs">Clique para reproduzir</span></div>`;

  stage.textContent = '';
  stage.appendChild(trigger);
  stage.removeAttribute('data-youtube-active');
  figure.removeAttribute('data-youtube-playing');
  return true;
}

/**
 * Executa rotina segura de prevenção de sobrecarga de memória no navegador.
 * Nunca remove configurações, sessão/autenticação, consentimento LGPD ou rascunhos ativos.
 */
export function runClientMemoryGuardCleanup(
  config: MemoryGuardConfig,
  options?: {
    force?: boolean;
    hiddenTab?: boolean;
    storage?: Storage | null;
    rootElement?: Document | HTMLElement | null;
  }
): ClientMemoryCleanupResult {
  const timestamp = new Date().toISOString();
  const storage =
    options?.storage !== undefined
      ? options.storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  const root =
    options?.rootElement !== undefined
      ? options.rootElement
      : typeof document !== 'undefined'
        ? document
        : null;

  const heapUsagePercent = readBrowserHeapUsagePercent();
  const storageStats = measureLocalStorageUsage(storage);

  let level: MemoryPressureLevel = 'normal';
  if (
    (heapUsagePercent !== null && heapUsagePercent >= config.criticalThresholdPercent) ||
    storageStats.kb >= Math.round(config.clientMaxStorageKb * 1.15)
  ) {
    level = 'critical';
  } else if (
    (heapUsagePercent !== null && heapUsagePercent >= config.softThresholdPercent) ||
    storageStats.kb >= config.clientMaxStorageKb
  ) {
    level = 'elevated';
  }

  let removedStorageKeys = 0;
  let freedStorageBytes = 0;
  let unloadedEmbeds = 0;

  if (!config.isActive || !config.clientAutoCleanup) {
    return {
      level,
      heapUsagePercent,
      storageUsedKb: storageStats.kb,
      removedStorageKeys,
      freedStorageBytes,
      unloadedEmbeds,
      timestamp,
    };
  }

  const shouldPurgeStorage =
    Boolean(options?.force) || level === 'elevated' || level === 'critical';

  if (shouldPurgeStorage && storage && storageStats.purgeableKeys.length > 0) {
    // Remove caches maiores primeiro para liberar memória rapidamente
    const sorted = [...storageStats.purgeableKeys].sort((a, b) => b.bytes - a.bytes);
    const targetBytes = Math.round(config.clientMaxStorageKb * 0.75 * 1024);
    let currentBytes = storageStats.bytes;

    for (const item of sorted) {
      if (!options?.force && level !== 'critical' && currentBytes <= targetBytes) {
        break;
      }
      try {
        storage.removeItem(item.key);
        removedStorageKeys++;
        freedStorageBytes += item.bytes;
        currentBytes -= item.bytes;
      } catch {
        // Ignora falhas isoladas
      }
    }
  }

  if (root && typeof root.querySelectorAll === 'function') {
    const activeFigures = Array.from(
      root.querySelectorAll('.wiki-template-youtube[data-youtube-playing="true"]')
    ) as HTMLElement[];

    const maxAllowed =
      level === 'critical' || options?.hiddenTab ? 0 : Math.max(1, config.maxActiveEmbeds);

    if (activeFigures.length > maxAllowed) {
      const toUnload = activeFigures.slice(0, activeFigures.length - maxAllowed);
      for (const fig of toUnload) {
        if (unloadYouTubeEmbedFigure(fig)) {
          unloadedEmbeds++;
        }
      }
    }
  }

  return {
    level,
    heapUsagePercent,
    storageUsedKb: Math.max(0, Math.round((storageStats.bytes - freedStorageBytes) / 1024)),
    removedStorageKeys,
    freedStorageBytes,
    unloadedEmbeds,
    timestamp,
  };
}

/**
 * Sincroniza a política da extensão MemoryGuard com o servidor Express.
 */
export async function syncMemoryGuardPolicyToServer(
  config: MemoryGuardConfig,
  idToken?: string | null
): Promise<void> {
  if (typeof fetch !== 'function' || !idToken) return;
  try {
    await fetch('/api/v1/security/memory-guard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        enabled: config.isActive,
        softThresholdPercent: config.softThresholdPercent,
        criticalThresholdPercent: config.criticalThresholdPercent,
        maxHtmlCacheEntries: config.maxHtmlCacheEntries,
        maxEventHistory: config.maxEventHistory,
        maxRssMb: config.maxRssMb,
        shedHeavyRequests: config.shedHeavyRequests,
      }),
    });
  } catch {
    // Ignora falhas quando a rota de servidor não estiver disponível
  }
}

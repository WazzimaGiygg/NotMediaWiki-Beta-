import type React from 'react';

export const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
]);

const MAX_START_SECONDS = 86400; // 24h

export interface YouTubeVideoInfo {
  videoId: string;
  startSeconds: number;
  watchUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
}

/**
 * Converte marcadores de tempo do YouTube (ex.: "90", "90s", "1m30s", "1h2m3s", "01:30")
 * para segundos inteiros seguros.
 */
export function parseYouTubeTimestamp(raw?: string | number | null): number {
  if (raw === null || raw === undefined) return 0;
  const str = String(raw).trim().toLowerCase();
  if (!str) return 0;

  if (/^\d+$/.test(str)) {
    const n = parseInt(str, 10);
    return Number.isFinite(n) && n >= 0 ? Math.min(n, MAX_START_SECONDS) : 0;
  }

  // Formato HH:MM:SS ou MM:SS
  if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(str)) {
    const parts = str.split(':').map(p => parseInt(p, 10));
    let total = 0;
    if (parts.length === 2) {
      total = parts[0] * 60 + parts[1];
    } else if (parts.length === 3) {
      total = parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return Number.isFinite(total) && total >= 0 ? Math.min(total, MAX_START_SECONDS) : 0;
  }

  // Formato 1h2m3s / 2m15s / 45s
  const hmsMatch = str.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const hours = parseInt(hmsMatch[1] || '0', 10);
    const mins = parseInt(hmsMatch[2] || '0', 10);
    const secs = parseInt(hmsMatch[3] || '0', 10);
    const total = hours * 3600 + mins * 60 + secs;
    return Number.isFinite(total) && total >= 0 ? Math.min(total, MAX_START_SECONDS) : 0;
  }

  return 0;
}

/**
 * Formata segundos em mm:ss ou hh:mm:ss para exibição amigável.
 */
export function formatYouTubeTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (v: number) => String(v).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Normaliza largura CSS segura para o contêiner do player (padrão 100%).
 */
export function sanitizeYouTubeWidth(raw?: string | null): string {
  if (!raw) return '100%';
  const trimmed = String(raw).trim().toLowerCase();
  if (!trimmed) return '100%';

  if (/^\d{2,4}$/.test(trimmed)) {
    const px = Math.min(Math.max(parseInt(trimmed, 10), 200), 1280);
    return `${px}px`;
  }
  const pxMatch = trimmed.match(/^(\d{2,4})px$/);
  if (pxMatch) {
    const px = Math.min(Math.max(parseInt(pxMatch[1], 10), 200), 1280);
    return `${px}px`;
  }
  const pctMatch = trimmed.match(/^(\d{2,3})%$/);
  if (pctMatch) {
    const pct = Math.min(Math.max(parseInt(pctMatch[1], 10), 25), 100);
    return `${pct}%`;
  }
  const remMatch = trimmed.match(/^(\d{1,3}(?:\.\d+)?)rem$/);
  if (remMatch) {
    const rem = Math.min(Math.max(parseFloat(remMatch[1]), 12), 80);
    return `${rem}rem`;
  }
  return '100%';
}

/**
 * Constrói a URL segura de incorporação (youtube-nocookie.com) validando estritamente o ID de 11 caracteres.
 */
export function buildYouTubeEmbedUrl(
  videoId: string,
  startSeconds: number = 0,
  autoplay: boolean = true
): string | null {
  const cleanId = (videoId || '').trim();
  if (!YOUTUBE_ID_REGEX.test(cleanId)) return null;

  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
  });
  if (autoplay) {
    params.set('autoplay', '1');
  }
  const safeStart = parseYouTubeTimestamp(startSeconds);
  if (safeStart > 0) {
    params.set('start', String(safeStart));
  }
  return `https://www.youtube-nocookie.com/embed/${cleanId}?${params.toString()}`;
}

/**
 * Extrai e valida estritamente o ID de vídeo, tempo inicial e URLs seguras de uma entrada do YouTube.
 * Rejeita qualquer domínio externo ou esquema inseguro (ex.: javascript:, data:, vbscript:).
 */
export function extractYouTubeVideoInfo(
  rawInput?: string | null,
  explicitStart?: string | number | null
): YouTubeVideoInfo | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Bloqueio explícito de esquemas perigosos
  if (/^(?:javascript|vbscript|data|file|blob)\s*:/i.test(trimmed)) {
    return null;
  }

  let videoId = '';
  let urlStart = 0;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    videoId = trimmed;
  } else {
    let candidate = trimmed;
    if (candidate.startsWith('//')) {
      candidate = `https:${candidate}`;
    } else if (
      !/^https?:\/\//i.test(candidate) &&
      /^(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\//i.test(candidate)
    ) {
      candidate = `https://${candidate}`;
    }

    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return null;
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
      return null;
    }

    const pathSegments = parsed.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be') {
      videoId = pathSegments[0] || '';
    } else {
      const vParam = parsed.searchParams.get('v');
      if (vParam) {
        videoId = vParam;
      } else if (
        pathSegments.length >= 2 &&
        ['embed', 'shorts', 'live', 'v'].includes(pathSegments[0].toLowerCase())
      ) {
        videoId = pathSegments[1];
      }
    }

    const rawStartParam = parsed.searchParams.get('start') || parsed.searchParams.get('t');
    if (rawStartParam) {
      urlStart = parseYouTubeTimestamp(rawStartParam);
    }
  }

  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    return null;
  }

  const parsedExplicitStart = parseYouTubeTimestamp(explicitStart);
  const startSeconds = parsedExplicitStart > 0 ? parsedExplicitStart : urlStart;
  const embedUrl = buildYouTubeEmbedUrl(videoId, startSeconds, true);
  if (!embedUrl) return null;

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}${
    startSeconds > 0 ? `&t=${startSeconds}s` : ''
  }`;
  const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    videoId,
    startSeconds,
    watchUrl,
    embedUrl,
    thumbnailUrl,
  };
}

/**
 * Monta o iframe oficial youtube-nocookie.com dentro do contêiner [data-youtube-stage]
 * somente após interação explícita do usuário (compatível com LGPD/RGPD/ePrivacy).
 */
export function activateYouTubeEmbedFromElement(triggerOrFigure: HTMLElement): boolean {
  const figure = triggerOrFigure.closest<HTMLElement>('.wiki-template-youtube[data-youtube-id]');
  if (!figure) return false;

  const videoId = (figure.getAttribute('data-youtube-id') || '').trim();
  if (!YOUTUBE_ID_REGEX.test(videoId)) return false;

  const stage = figure.querySelector<HTMLElement>('[data-youtube-stage="true"]');
  if (!stage) return false;

  // Evita montar o iframe duas vezes
  if (stage.getAttribute('data-youtube-active') === 'true' && stage.querySelector('iframe')) {
    return true;
  }

  const rawStart = figure.getAttribute('data-youtube-start') || '0';
  const startSeconds = parseYouTubeTimestamp(rawStart);
  const embedUrl = buildYouTubeEmbedUrl(videoId, startSeconds, true);
  if (!embedUrl) return false;

  const title = (figure.getAttribute('data-youtube-title') || 'Player de vídeo do YouTube').trim();

  const iframe = document.createElement('iframe');
  iframe.src = embedUrl;
  iframe.title = title;
  iframe.allow =
    'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.loading = 'lazy';
  iframe.className = 'w-full h-full border-0';

  stage.textContent = '';
  stage.appendChild(iframe);
  stage.setAttribute('data-youtube-active', 'true');
  figure.setAttribute('data-youtube-playing', 'true');
  return true;
}

/**
 * Manipulador de clique para artigos e pré-visualizações com {{YouTube}}.
 * Retorna true se o evento acionou o player.
 */
export function handleYouTubeEmbedClick(e: React.MouseEvent<HTMLElement>): boolean {
  const target = e.target as HTMLElement | null;
  if (!target) return false;

  // Permite que o link externo "Abrir no YouTube" funcione normalmente
  if (target.closest('a[data-youtube-external-link], figcaption a')) {
    return false;
  }

  const trigger = target.closest<HTMLElement>('[data-youtube-trigger="true"]');
  if (!trigger) return false;

  e.preventDefault();
  e.stopPropagation();
  return activateYouTubeEmbedFromElement(trigger);
}

/**
 * Manipulador de teclado (Enter / Espaço) para acessibilidade do card {{YouTube}}.
 * Retorna true se o evento acionou o player.
 */
export function handleYouTubeEmbedKeyDown(e: React.KeyboardEvent<HTMLElement>): boolean {
  if (e.key !== 'Enter' && e.key !== ' ') return false;

  const target = e.target as HTMLElement | null;
  if (!target) return false;

  if (target.closest('a[data-youtube-external-link], figcaption a')) {
    return false;
  }

  const trigger = target.closest<HTMLElement>('[data-youtube-trigger="true"]');
  if (!trigger) return false;

  e.preventDefault();
  e.stopPropagation();
  return activateYouTubeEmbedFromElement(trigger);
}

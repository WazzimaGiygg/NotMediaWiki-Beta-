/**
 * Protocolo de pacotes JSON de quadros de vídeo e sinalização para chamadas
 * comunitárias intermediadas pelo Firebase Firestore.
 *
 * Mantém limites espelhados exatamente com `firebase-blueprint.json` e `firestore.rules`.
 */

import type { VideoFrameJsonPacketV1 } from '../types';

export const WAZZIMA_VIDEO_FRAME_JSON_SCHEMA = 'wazzima-video-frame-json/v1' as const;

export const VIDEO_FRAME_MIN_WIDTH = 64;
export const VIDEO_FRAME_MAX_WIDTH = 320;
export const VIDEO_FRAME_MIN_HEIGHT = 48;
export const VIDEO_FRAME_MAX_HEIGHT = 240;
export const VIDEO_FRAME_DEFAULT_WIDTH = 240;
export const VIDEO_FRAME_DEFAULT_HEIGHT = 180;
export const VIDEO_FRAME_MAX_DATA_CHARS = 28_000;
export const VIDEO_SDP_MAX_CHARS = 24_000;
export const VIDEO_CANDIDATE_MAX_CHARS = 2_048;
export const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_.:\-]+$/;
export const VIDEO_BASE64_PATTERN = /^[A-Za-z0-9+/=\s]*$/;

/** Intervalo seguro entre envios de pacotes JSON no Firestore (evita estourar cota). */
export const VIDEO_RELAY_FRAME_INTERVAL_MS = 850;

export function isValidVideoEntityId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 280 && VIDEO_ID_PATTERN.test(id);
}

export function clampFrameDimension(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function parseImageDataUrl(dataUrl: string): {
  mimeType: 'image/jpeg' | 'image/webp';
  data: string;
} | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mimeType = match[1] as 'image/jpeg' | 'image/webp';
  const data = match[2].replace(/\s+/g, '');
  return { mimeType, data };
}

export interface BuildVideoFramePacketInput {
  callId: string;
  chatId: string;
  senderId: string;
  seq: number;
  width: number;
  height: number;
  mimeType: 'image/jpeg' | 'image/webp';
  data: string;
  videoEnabled?: boolean;
  timestamp?: string;
}

export function buildVideoFrameJsonPacket(
  input: BuildVideoFramePacketInput
): VideoFrameJsonPacketV1 {
  const cleanData = input.videoEnabled === false ? '' : String(input.data || '').replace(/\s+/g, '');
  if (cleanData.length > VIDEO_FRAME_MAX_DATA_CHARS) {
    throw new Error(
      `Pacote JSON de vídeo excede o limite de ${VIDEO_FRAME_MAX_DATA_CHARS} caracteres.`
    );
  }
  const width = clampFrameDimension(input.width, VIDEO_FRAME_MIN_WIDTH, VIDEO_FRAME_MAX_WIDTH);
  const height = clampFrameDimension(input.height, VIDEO_FRAME_MIN_HEIGHT, VIDEO_FRAME_MAX_HEIGHT);
  const seq = Math.max(0, Math.min(10_000_000, Math.floor(input.seq)));
  const sizeBytes = cleanData.length;

  return {
    schema: WAZZIMA_VIDEO_FRAME_JSON_SCHEMA,
    callId: input.callId,
    chatId: input.chatId,
    senderId: input.senderId,
    seq,
    width,
    height,
    mimeType: input.mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg',
    encoding: 'base64',
    data: cleanData,
    sizeBytes,
    videoEnabled: input.videoEnabled !== false,
    timestamp: input.timestamp || new Date().toISOString(),
  };
}

export function validateVideoFrameJsonPacket(raw: unknown): raw is VideoFrameJsonPacketV1 {
  if (!raw || typeof raw !== 'object') return false;
  const p = raw as Partial<VideoFrameJsonPacketV1>;
  if (p.schema !== WAZZIMA_VIDEO_FRAME_JSON_SCHEMA) return false;
  if (!p.callId || !isValidVideoEntityId(p.callId)) return false;
  if (!p.chatId || !isValidVideoEntityId(p.chatId)) return false;
  if (!p.senderId || typeof p.senderId !== 'string' || p.senderId.length > 128) return false;
  if (typeof p.seq !== 'number' || !Number.isFinite(p.seq) || p.seq < 0 || p.seq > 10_000_000) return false;
  if (typeof p.width !== 'number' || p.width < VIDEO_FRAME_MIN_WIDTH || p.width > VIDEO_FRAME_MAX_WIDTH) return false;
  if (typeof p.height !== 'number' || p.height < VIDEO_FRAME_MIN_HEIGHT || p.height > VIDEO_FRAME_MAX_HEIGHT) return false;
  if (p.mimeType !== 'image/jpeg' && p.mimeType !== 'image/webp') return false;
  if (p.encoding !== 'base64') return false;
  if (typeof p.data !== 'string' || p.data.length > VIDEO_FRAME_MAX_DATA_CHARS) return false;
  if (p.data.length > 0 && !VIDEO_BASE64_PATTERN.test(p.data)) return false;
  if (typeof p.sizeBytes !== 'number' || p.sizeBytes < 0 || p.sizeBytes > VIDEO_FRAME_MAX_DATA_CHARS) return false;
  if (typeof p.videoEnabled !== 'boolean') return false;
  if (typeof p.timestamp !== 'string' || p.timestamp.length === 0 || p.timestamp.length > 64) return false;
  return true;
}

export function framePacketToDataUrl(packet: VideoFrameJsonPacketV1): string | null {
  if (!validateVideoFrameJsonPacket(packet)) return null;
  if (!packet.videoEnabled || !packet.data) return null;
  return `data:${packet.mimeType};base64,${packet.data}`;
}

export function captureVideoFrameAsJsonPacket(
  videoEl: HTMLVideoElement,
  canvasEl: HTMLCanvasElement,
  params: {
    callId: string;
    chatId: string;
    senderId: string;
    seq: number;
    targetWidth?: number;
    targetHeight?: number;
    videoEnabled?: boolean;
  }
): VideoFrameJsonPacketV1 | null {
  const width = clampFrameDimension(
    params.targetWidth ?? VIDEO_FRAME_DEFAULT_WIDTH,
    VIDEO_FRAME_MIN_WIDTH,
    VIDEO_FRAME_MAX_WIDTH
  );
  const height = clampFrameDimension(
    params.targetHeight ?? VIDEO_FRAME_DEFAULT_HEIGHT,
    VIDEO_FRAME_MIN_HEIGHT,
    VIDEO_FRAME_MAX_HEIGHT
  );

  if (params.videoEnabled === false) {
    return buildVideoFrameJsonPacket({
      callId: params.callId,
      chatId: params.chatId,
      senderId: params.senderId,
      seq: params.seq,
      width,
      height,
      mimeType: 'image/jpeg',
      data: '',
      videoEnabled: false,
    });
  }

  if (!videoEl.videoWidth || !videoEl.videoHeight) return null;

  const scale = Math.min(width / videoEl.videoWidth, height / videoEl.videoHeight);
  const drawW = clampFrameDimension(videoEl.videoWidth * scale, VIDEO_FRAME_MIN_WIDTH, VIDEO_FRAME_MAX_WIDTH);
  const drawH = clampFrameDimension(videoEl.videoHeight * scale, VIDEO_FRAME_MIN_HEIGHT, VIDEO_FRAME_MAX_HEIGHT);

  canvasEl.width = drawW;
  canvasEl.height = drawH;
  const ctx = canvasEl.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(videoEl, 0, 0, drawW, drawH);

  // Tenta WebP primeiro e depois JPEG, reduzindo a qualidade adaptativamente até caber no limite Firestore.
  const formats: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];
  const qualities = [0.62, 0.48, 0.36, 0.25, 0.16];

  for (const mimeType of formats) {
    for (const quality of qualities) {
      let dataUrl = '';
      try {
        dataUrl = canvasEl.toDataURL(mimeType, quality);
      } catch {
        continue;
      }
      const parsed = parseImageDataUrl(dataUrl);
      if (parsed && parsed.data.length > 0 && parsed.data.length <= VIDEO_FRAME_MAX_DATA_CHARS) {
        return buildVideoFrameJsonPacket({
          callId: params.callId,
          chatId: params.chatId,
          senderId: params.senderId,
          seq: params.seq,
          width: drawW,
          height: drawH,
          mimeType: parsed.mimeType,
          data: parsed.data,
          videoEnabled: true,
        });
      }
    }
  }

  // Fallback reduzindo a resolução caso a cena seja muito ruidosa.
  const smallW = VIDEO_FRAME_MIN_WIDTH * 2;
  const smallH = VIDEO_FRAME_MIN_HEIGHT * 2;
  canvasEl.width = smallW;
  canvasEl.height = smallH;
  ctx.drawImage(videoEl, 0, 0, smallW, smallH);
  const fallbackUrl = canvasEl.toDataURL('image/jpeg', 0.22);
  const parsed = parseImageDataUrl(fallbackUrl);
  if (!parsed || parsed.data.length > VIDEO_FRAME_MAX_DATA_CHARS) return null;

  return buildVideoFrameJsonPacket({
    callId: params.callId,
    chatId: params.chatId,
    senderId: params.senderId,
    seq: params.seq,
    width: smallW,
    height: smallH,
    mimeType: parsed.mimeType,
    data: parsed.data,
    videoEnabled: true,
  });
}

export function sanitizeSdpText(sdp: string | undefined | null): string | undefined {
  if (!sdp || typeof sdp !== 'string') return undefined;
  if (sdp.length > VIDEO_SDP_MAX_CHARS) {
    return sdp.slice(0, VIDEO_SDP_MAX_CHARS);
  }
  return sdp;
}

export function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DEFAULT_RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
};

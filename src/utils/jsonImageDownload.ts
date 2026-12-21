/**
 * Safe file download helpers ported from WazzimaGiygg/Gerenciador-do-Ecossistema-WazzimaGiygg.
 * Supports File System Access API (Save As) with graceful same-origin Blob anchor fallback.
 */

export type FileDownloadMethod = 'save-picker' | 'anchor-download';

export interface FileDownloadResult {
  status: 'saved' | 'downloaded' | 'cancelled';
  method: FileDownloadMethod;
  fileName: string;
  sizeBytes: number;
}

export interface SaveFileOptions {
  mimeType: string;
  description: string;
  extensions: string[];
  preferSaveDialog?: boolean;
}

interface SaveFilePickerHandle {
  name?: string;
  createWritable: () => Promise<{
    write: (data: Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface WindowWithSaveFilePicker extends Window {
  showSaveFilePicker?: (options: {
    suggestedName?: string;
    types?: Array<{
      description: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<SaveFilePickerHandle>;
}

const DEFAULT_REVOKE_DELAY_MS = 10_000;

export function sanitizeDownloadFileName(rawName: string, fallbackName = 'arquivo'): string {
  let noCtrl = '';
  const source = String(rawName || '');
  for (let i = 0; i < source.length; i += 1) {
    const code = source.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) continue;
    noCtrl += source[i];
  }
  const cleaned = noCtrl
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  return cleaned || fallbackName;
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([], { type: fallbackMime });
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64Data = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;,]+)/i);
  const mimeType = mimeMatch?.[1] || fallbackMime;
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function triggerAnchorBlobDownload(blob: Blob, rawFileName: string): string {
  const safeFileName = sanitizeDownloadFileName(rawFileName);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.setAttribute('data-wzm-download', '1');
  anchor.href = url;
  anchor.download = safeFileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } catch {
    anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  }
  window.setTimeout(() => anchor.remove(), 250);
  window.setTimeout(() => URL.revokeObjectURL(url), DEFAULT_REVOKE_DELAY_MS);
  return safeFileName;
}

export async function exportBlobWithSaveDialog(
  blobOrBuilder: Blob | (() => Blob | Promise<Blob>),
  rawFileName: string,
  options: SaveFileOptions
): Promise<FileDownloadResult> {
  const safeFileName = sanitizeDownloadFileName(rawFileName);
  const preferSaveDialog = options.preferSaveDialog !== false;
  const win = typeof window !== 'undefined' ? (window as WindowWithSaveFilePicker) : null;

  if (preferSaveDialog && win && typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: safeFileName,
        types: [
          {
            description: options.description,
            accept: {
              [options.mimeType]: options.extensions,
            },
          },
        ],
      });
      const blob = typeof blobOrBuilder === 'function' ? await blobOrBuilder() : blobOrBuilder;
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return {
        status: 'saved',
        method: 'save-picker',
        fileName: handle.name || safeFileName,
        sizeBytes: blob.size,
      };
    } catch (err) {
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name || '')
          : '';
      if (errName === 'AbortError') {
        return {
          status: 'cancelled',
          method: 'save-picker',
          fileName: safeFileName,
          sizeBytes: 0,
        };
      }
    }
  }

  const blob = typeof blobOrBuilder === 'function' ? await blobOrBuilder() : blobOrBuilder;
  const usedName = triggerAnchorBlobDownload(blob, safeFileName);
  return {
    status: 'downloaded',
    method: 'anchor-download',
    fileName: usedName,
    sizeBytes: blob.size,
  };
}

export function computeJsonBytes(value: unknown): number {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return new TextEncoder().encode(text).length;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

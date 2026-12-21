/**
 * Formato, validação e renderizador seguro de projetos JSON do Editor de Imagens (Paint)
 * portado de WazzimaGiygg/Gerenciador-do-Ecossistema-WazzimaGiygg.
 * Schema oficial: "wazzima-paint-json/v1".
 */

export const WAZZIMA_PAINT_JSON_SCHEMA = 'wazzima-paint-json/v1' as const;

/** Limite máximo de payload JSON salvo em documento Firestore (< 1 MiB). */
export const PAINT_JSON_FIRESTORE_MAX_BYTES = 850_000;
/** Limite máximo de arquivo JSON aceito na importação local (antes de otimizar). */
export const PAINT_JSON_IMPORT_MAX_BYTES = 5_400_000;

export type PaintToolId =
  | 'pencil'
  | 'brush'
  | 'eraser'
  | 'fill'
  | 'eyedropper'
  | 'text'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'select';

export type PaintShapeFillMode = 'outline' | 'filled' | 'both';

export type PaintOperation =
  | {
      kind: 'clear';
      color: string;
    }
  | {
      kind: 'stroke';
      tool: 'pencil' | 'brush' | 'eraser';
      color: string;
      size: number;
      points: Array<[number, number]>;
    }
  | {
      kind: 'line';
      color: string;
      size: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      kind: 'rect';
      color: string;
      fillColor?: string;
      size: number;
      fillMode: PaintShapeFillMode;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      kind: 'ellipse';
      color: string;
      fillColor?: string;
      size: number;
      fillMode: PaintShapeFillMode;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      kind: 'fill';
      color: string;
      x: number;
      y: number;
    }
  | {
      kind: 'text';
      color: string;
      fontFamily: string;
      fontSizePx: number;
      bold: boolean;
      text: string;
      x: number;
      y: number;
    }
  | {
      kind: 'clear-rect';
      color: string;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      kind: 'transform';
      action: 'rotate-cw' | 'flip-h' | 'flip-v';
    };

export interface WazzimaPaintProjectV1 {
  schema: typeof WAZZIMA_PAINT_JSON_SCHEMA;
  id: string;
  title: string;
  author: string;
  width: number;
  height: number;
  backgroundColor: string;
  createdAtIso: string;
  updatedAtIso: string;
  operations: PaintOperation[];
  rasterSnapshotDataUrl?: string;
}

export const MS_PAINT_PALETTE: string[] = [
  '#000000',
  '#7f7f7f',
  '#880015',
  '#ed1c24',
  '#ff7f27',
  '#fff200',
  '#22b14c',
  '#00a2e8',
  '#3f48cc',
  '#a349a4',
  '#1e293b',
  '#0f766e',
  '#b91c1c',
  '#1d4ed8',
  '#ffffff',
  '#c3c3c3',
  '#b97a57',
  '#ffaec9',
  '#ffc90e',
  '#efe4b0',
  '#b5e61d',
  '#99d9ea',
  '#7092be',
  '#c8bfe7',
  '#e2e8f0',
  '#99f6e4',
  '#fecaca',
  '#bfdbfe',
];

export const PAINT_BRUSH_SIZES = [1, 2, 4, 6, 10, 16, 24] as const;

export const PAINT_CANVAS_PRESETS: Array<{ label: string; width: number; height: number }> = [
  { label: '640 × 480 (Clássico)', width: 640, height: 480 },
  { label: '800 × 600 (Padrão)', width: 800, height: 600 },
  { label: '960 × 540 (Widescreen)', width: 960, height: 540 },
  { label: '1280 × 720 (HD)', width: 1280, height: 720 },
  { label: '512 × 512 (Ícone / Quadrado)', width: 512, height: 512 },
];

export function sanitizePaintHexColor(raw: unknown, fallback = '#000000'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function sanitizePaintDataUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (
    /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) &&
    trimmed.length <= 4_500_000
  ) {
    return trimmed;
  }
  return undefined;
}

export function sanitizeJsonImageId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeJsonImageWidth(raw: unknown): string {
  const value = String(raw || '100%').trim().toLowerCase();
  if (!value) return '100%';
  if (/^\d{1,4}px$/.test(value)) {
    const px = Math.min(1600, Math.max(120, Number.parseInt(value, 10)));
    return `${px}px`;
  }
  if (/^\d{1,4}$/.test(value)) {
    const px = Math.min(1600, Math.max(120, Number.parseInt(value, 10)));
    return `${px}px`;
  }
  if (/^\d{1,3}%$/.test(value)) {
    const pct = Math.min(100, Math.max(15, Number.parseInt(value, 10)));
    return `${pct}%`;
  }
  return '100%';
}

export function createEmptyPaintProject(
  author = 'Editor Wiki',
  width = 800,
  height = 540
): WazzimaPaintProjectV1 {
  const now = new Date().toISOString();
  return {
    schema: WAZZIMA_PAINT_JSON_SCHEMA,
    id: `paint_${Date.now().toString(36)}`,
    title: 'Desenho_sem_titulo',
    author: String(author || 'Editor Wiki').slice(0, 120),
    width: Math.min(2400, Math.max(64, Math.round(width))),
    height: Math.min(1800, Math.max(64, Math.round(height))),
    backgroundColor: '#ffffff',
    createdAtIso: now,
    updatedAtIso: now,
    operations: [],
  };
}

export function normalizePaintFileName(
  title: string,
  ext: 'json' | 'png' | 'jpg' | 'gif'
): string {
  const base = (title || 'desenho_paint')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.(json|png|jpg|jpeg|gif)$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 95);
  return `${base || 'desenho_paint'}.${ext}`;
}

export function buildJsonImageTemplateSnippet(options: {
  id: string;
  title?: string;
  caption?: string;
  width?: string;
  align?: 'centro' | 'esquerda' | 'direita';
}): string {
  const safeId = sanitizeJsonImageId(options.id) || options.id;
  const parts: string[] = [`id=${safeId}`];
  const cleanCaption = (options.caption || options.title || '').replace(/[|}]/g, ' ').trim();
  if (cleanCaption) {
    parts.push(`título=${cleanCaption}`);
  }
  if (options.width && options.width !== '100%') {
    parts.push(`largura=${sanitizeJsonImageWidth(options.width)}`);
  }
  if (options.align && options.align !== 'centro') {
    parts.push(`alinhamento=${options.align}`);
  }
  return `{{ImagemJSON|${parts.join('|')}}}`;
}

export function isWazzimaPaintPayload(obj: unknown): obj is WazzimaPaintProjectV1 {
  if (!obj || typeof obj !== 'object') return false;
  const rec = obj as Record<string, unknown>;
  return (
    rec.schema === WAZZIMA_PAINT_JSON_SCHEMA &&
    typeof rec.width === 'number' &&
    typeof rec.height === 'number'
  );
}

function hexToRgbaTuple(hex: string): [number, number, number, number] {
  const clean = sanitizePaintHexColor(hex, '#000000');
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
    255,
  ];
}

export function floodFillCanvasContext(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  tolerance = 22
): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const startOffset = (sy * width + sx) * 4;
  const tr = data[startOffset];
  const tg = data[startOffset + 1];
  const tb = data[startOffset + 2];
  const ta = data[startOffset + 3];
  const [fr, fg, fb, fa] = hexToRgbaTuple(fillHex);
  if (tr === fr && tg === fg && tb === fb && ta === fa) return;

  const visited = new Uint8Array(width * height);
  const matchesTarget = (pixelIndex: number): boolean => {
    const off = pixelIndex * 4;
    return (
      Math.abs(data[off] - tr) <= tolerance &&
      Math.abs(data[off + 1] - tg) <= tolerance &&
      Math.abs(data[off + 2] - tb) <= tolerance &&
      Math.abs(data[off + 3] - ta) <= tolerance
    );
  };

  const stack: number[] = [sy * width + sx];
  while (stack.length > 0) {
    const idx = stack.pop()!;
    if (visited[idx] || !matchesTarget(idx)) continue;
    const x = idx % width;
    const y = Math.floor(idx / width);
    let left = x;
    while (left > 0 && !visited[y * width + left - 1] && matchesTarget(y * width + left - 1)) {
      left -= 1;
    }
    let right = x;
    while (
      right < width - 1 &&
      !visited[y * width + right + 1] &&
      matchesTarget(y * width + right + 1)
    ) {
      right += 1;
    }
    for (let xi = left; xi <= right; xi += 1) {
      const p = y * width + xi;
      visited[p] = 1;
      const off = p * 4;
      data[off] = fr;
      data[off + 1] = fg;
      data[off + 2] = fb;
      data[off + 3] = fa;
      if (y > 0) {
        const up = (y - 1) * width + xi;
        if (!visited[up] && matchesTarget(up)) stack.push(up);
      }
      if (y < height - 1) {
        const down = (y + 1) * width + xi;
        if (!visited[down] && matchesTarget(down)) stack.push(down);
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

export function drawOperationOnContext(
  ctx: CanvasRenderingContext2D,
  op: PaintOperation
): void {
  if (op.kind === 'clear') {
    ctx.save();
    ctx.fillStyle = sanitizePaintHexColor(op.color, '#ffffff');
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    return;
  }

  if (op.kind === 'clear-rect') {
    ctx.save();
    ctx.fillStyle = sanitizePaintHexColor(op.color, '#ffffff');
    ctx.fillRect(op.x, op.y, op.w, op.h);
    ctx.restore();
    return;
  }

  if (op.kind === 'stroke') {
    if (!op.points || op.points.length === 0) return;
    ctx.save();
    const safeColor = sanitizePaintHexColor(op.color, op.tool === 'eraser' ? '#ffffff' : '#000000');
    ctx.strokeStyle = safeColor;
    ctx.fillStyle = safeColor;
    ctx.lineWidth = Math.max(1, Math.min(64, op.size));
    ctx.lineCap = op.tool === 'pencil' ? 'square' : 'round';
    ctx.lineJoin = op.tool === 'pencil' ? 'miter' : 'round';
    if (op.points.length === 1) {
      const [px, py] = op.points[0];
      ctx.beginPath();
      ctx.arc(px, py, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(op.points[0][0], op.points[0][1]);
    for (let i = 1; i < op.points.length; i += 1) {
      ctx.lineTo(op.points[i][0], op.points[i][1]);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (op.kind === 'line') {
    ctx.save();
    ctx.strokeStyle = sanitizePaintHexColor(op.color, '#000000');
    ctx.lineWidth = Math.max(1, Math.min(64, op.size));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(op.x1, op.y1);
    ctx.lineTo(op.x2, op.y2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (op.kind === 'rect') {
    ctx.save();
    const strokeCol = sanitizePaintHexColor(op.color, '#000000');
    const fillCol = sanitizePaintHexColor(op.fillColor, '#ffffff');
    ctx.lineWidth = Math.max(1, Math.min(64, op.size));
    if (op.fillMode === 'filled' || op.fillMode === 'both') {
      ctx.fillStyle = op.fillMode === 'filled' ? strokeCol : fillCol;
      ctx.fillRect(op.x, op.y, op.w, op.h);
    }
    if (op.fillMode === 'outline' || op.fillMode === 'both') {
      ctx.strokeStyle = strokeCol;
      ctx.strokeRect(op.x, op.y, op.w, op.h);
    }
    ctx.restore();
    return;
  }

  if (op.kind === 'ellipse') {
    ctx.save();
    const strokeCol = sanitizePaintHexColor(op.color, '#000000');
    const fillCol = sanitizePaintHexColor(op.fillColor, '#ffffff');
    const cx = op.x + op.w / 2;
    const cy = op.y + op.h / 2;
    const rx = Math.abs(op.w) / 2;
    const ry = Math.abs(op.h) / 2;
    ctx.lineWidth = Math.max(1, Math.min(64, op.size));
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    if (op.fillMode === 'filled' || op.fillMode === 'both') {
      ctx.fillStyle = op.fillMode === 'filled' ? strokeCol : fillCol;
      ctx.fill();
    }
    if (op.fillMode === 'outline' || op.fillMode === 'both') {
      ctx.strokeStyle = strokeCol;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (op.kind === 'fill') {
    floodFillCanvasContext(ctx, op.x, op.y, sanitizePaintHexColor(op.color, '#000000'));
    return;
  }

  if (op.kind === 'text') {
    ctx.save();
    ctx.fillStyle = sanitizePaintHexColor(op.color, '#000000');
    const safeSize = Math.min(120, Math.max(8, Math.round(op.fontSizePx || 20)));
    const safeFont = ['Arial', 'Georgia', 'Courier New', 'Verdana', 'Calibri'].includes(
      op.fontFamily
    )
      ? op.fontFamily
      : 'Arial';
    ctx.font = `${op.bold ? 'bold ' : ''}${safeSize}px "${safeFont}", sans-serif`;
    ctx.textBaseline = 'top';
    const lines = String(op.text || '').split(/\r?\n/);
    lines.forEach((line, idx) => {
      ctx.fillText(line, op.x, op.y + idx * safeSize * 1.25);
    });
    ctx.restore();
    return;
  }

  if (op.kind === 'transform') {
    const temp = document.createElement('canvas');
    temp.width = ctx.canvas.width;
    temp.height = ctx.canvas.height;
    const tctx = temp.getContext('2d');
    if (!tctx) return;
    tctx.drawImage(ctx.canvas, 0, 0);
    if (op.action === 'flip-h') {
      ctx.save();
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.translate(ctx.canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    } else if (op.action === 'flip-v') {
      ctx.save();
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.translate(0, ctx.canvas.height);
      ctx.scale(1, -1);
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    } else if (op.action === 'rotate-cw') {
      const nextW = temp.height;
      const nextH = temp.width;
      ctx.canvas.width = nextW;
      ctx.canvas.height = nextH;
      ctx.save();
      ctx.translate(nextW, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    }
  }
}

export async function renderPaintProjectToCanvas(
  canvas: HTMLCanvasElement,
  project: WazzimaPaintProjectV1
): Promise<void> {
  const safeW = Math.min(2400, Math.max(64, Math.round(project.width || 800)));
  const safeH = Math.min(1800, Math.max(64, Math.round(project.height || 540)));
  canvas.width = safeW;
  canvas.height = safeH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.fillStyle = sanitizePaintHexColor(project.backgroundColor, '#ffffff');
  ctx.fillRect(0, 0, safeW, safeH);
  const safeSnapshot = sanitizePaintDataUrl(project.rasterSnapshotDataUrl);
  if (safeSnapshot) {
    await new Promise<void>(resolve => {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, safeW, safeH);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = safeSnapshot;
    });
    return;
  }
  for (const op of project.operations || []) {
    drawOperationOnContext(ctx, op);
  }
}

export function sanitizePaintOperations(rawOps: unknown): PaintOperation[] {
  if (!Array.isArray(rawOps)) return [];
  const clean: PaintOperation[] = [];
  for (const item of rawOps.slice(0, 2500)) {
    if (!item || typeof item !== 'object') continue;
    const op = item as Record<string, unknown>;
    const kind = String(op.kind || '');
    if (kind === 'clear') {
      clean.push({ kind: 'clear', color: sanitizePaintHexColor(op.color, '#ffffff') });
    } else if (kind === 'clear-rect') {
      clean.push({
        kind: 'clear-rect',
        color: sanitizePaintHexColor(op.color, '#ffffff'),
        x: Number(op.x) || 0,
        y: Number(op.y) || 0,
        w: Number(op.w) || 0,
        h: Number(op.h) || 0,
      });
    } else if (kind === 'stroke') {
      const tool =
        op.tool === 'pencil' || op.tool === 'eraser' ? op.tool : ('brush' as const);
      const rawPoints = Array.isArray(op.points) ? op.points : [];
      const points: Array<[number, number]> = [];
      for (const pt of rawPoints.slice(0, 4000)) {
        if (Array.isArray(pt) && pt.length >= 2) {
          points.push([Math.round(Number(pt[0]) || 0), Math.round(Number(pt[1]) || 0)]);
        }
      }
      if (points.length > 0) {
        clean.push({
          kind: 'stroke',
          tool,
          color: sanitizePaintHexColor(op.color, '#000000'),
          size: Math.min(64, Math.max(1, Number(op.size) || 2)),
          points,
        });
      }
    } else if (kind === 'line') {
      clean.push({
        kind: 'line',
        color: sanitizePaintHexColor(op.color, '#000000'),
        size: Math.min(64, Math.max(1, Number(op.size) || 2)),
        x1: Number(op.x1) || 0,
        y1: Number(op.y1) || 0,
        x2: Number(op.x2) || 0,
        y2: Number(op.y2) || 0,
      });
    } else if (kind === 'rect' || kind === 'ellipse') {
      const fillMode =
        op.fillMode === 'filled' || op.fillMode === 'both' ? op.fillMode : 'outline';
      clean.push({
        kind,
        color: sanitizePaintHexColor(op.color, '#000000'),
        fillColor: sanitizePaintHexColor(op.fillColor, '#ffffff'),
        size: Math.min(64, Math.max(1, Number(op.size) || 2)),
        fillMode,
        x: Number(op.x) || 0,
        y: Number(op.y) || 0,
        w: Number(op.w) || 0,
        h: Number(op.h) || 0,
      });
    } else if (kind === 'fill') {
      clean.push({
        kind: 'fill',
        color: sanitizePaintHexColor(op.color, '#000000'),
        x: Math.round(Number(op.x) || 0),
        y: Math.round(Number(op.y) || 0),
      });
    } else if (kind === 'text') {
      clean.push({
        kind: 'text',
        color: sanitizePaintHexColor(op.color, '#000000'),
        fontFamily: typeof op.fontFamily === 'string' ? op.fontFamily : 'Arial',
        fontSizePx: Math.min(120, Math.max(8, Number(op.fontSizePx) || 20)),
        bold: Boolean(op.bold),
        text: String(op.text || '').slice(0, 1000),
        x: Number(op.x) || 0,
        y: Number(op.y) || 0,
      });
    } else if (kind === 'transform') {
      const action =
        op.action === 'flip-h' || op.action === 'flip-v' ? op.action : 'rotate-cw';
      clean.push({ kind: 'transform', action });
    }
  }
  return clean;
}

export function parseImportedPaintJson(
  rawTextOrObj: string | unknown,
  fallbackTitle = 'Modelo_Importado'
): { ok: true; project: WazzimaPaintProjectV1 } | { ok: false; error: string } {
  let parsed: unknown = rawTextOrObj;
  if (typeof rawTextOrObj === 'string') {
    const trimmed = rawTextOrObj.trim();
    if (!trimmed) {
      return { ok: false, error: 'O arquivo JSON selecionado está vazio.' };
    }
    if (new TextEncoder().encode(trimmed).length > PAINT_JSON_IMPORT_MAX_BYTES) {
      return { ok: false, error: 'O arquivo JSON excede o tamanho máximo suportado (5,4 MB).' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: 'JSON inválido. Selecione um arquivo .json válido do Paint.' };
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Estrutura JSON inválida para o editor de imagem.' };
  }
  const root = parsed as Record<string, unknown>;
  const candidate =
    root.payload && typeof root.payload === 'object' && isWazzimaPaintPayload(root.payload)
      ? (root.payload as unknown as Record<string, unknown>)
      : root;

  if (candidate.schema !== WAZZIMA_PAINT_JSON_SCHEMA && !Array.isArray(candidate.operations)) {
    return {
      ok: false,
      error: `Formato JSON não reconhecido. Esperado modelo "${WAZZIMA_PAINT_JSON_SCHEMA}".`,
    };
  }

  const now = new Date().toISOString();
  const width = Math.min(2400, Math.max(64, Math.round(Number(candidate.width) || 800)));
  const height = Math.min(1800, Math.max(64, Math.round(Number(candidate.height) || 540)));
  const rawId =
    typeof candidate.id === 'string' ? candidate.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_') : '';

  return {
    ok: true,
    project: {
      schema: WAZZIMA_PAINT_JSON_SCHEMA,
      id: rawId ? rawId.slice(0, 80) : `paint_${Date.now().toString(36)}`,
      title:
        typeof candidate.title === 'string' && candidate.title.trim()
          ? candidate.title.trim().slice(0, 120)
          : fallbackTitle,
      author:
        typeof candidate.author === 'string' && candidate.author.trim()
          ? candidate.author.trim().slice(0, 120)
          : 'Editor Wiki',
      width,
      height,
      backgroundColor: sanitizePaintHexColor(candidate.backgroundColor, '#ffffff'),
      createdAtIso:
        typeof candidate.createdAtIso === 'string' && candidate.createdAtIso
          ? candidate.createdAtIso.slice(0, 64)
          : now,
      updatedAtIso:
        typeof candidate.updatedAtIso === 'string' && candidate.updatedAtIso
          ? candidate.updatedAtIso.slice(0, 64)
          : now,
      operations: sanitizePaintOperations(candidate.operations),
      rasterSnapshotDataUrl: sanitizePaintDataUrl(candidate.rasterSnapshotDataUrl),
    },
  };
}

/**
 * Compacta um projeto Paint para caber com segurança no limite de 1 MiB do Firestore,
 * mantendo todas as operações vetoriais e, quando possível, um snapshot raster otimizado.
 */
export function compactPaintProjectForFirestore(
  project: WazzimaPaintProjectV1,
  maxBytes = PAINT_JSON_FIRESTORE_MAX_BYTES
): { payloadJson: string; project: WazzimaPaintProjectV1; sizeBytes: number; strippedSnapshot: boolean } {
  const encoder = new TextEncoder();
  const baseProject: WazzimaPaintProjectV1 = {
    ...project,
    operations: (project.operations || []).slice(-2400),
  };

  let payloadJson = JSON.stringify(baseProject);
  let sizeBytes = encoder.encode(payloadJson).length;
  if (sizeBytes <= maxBytes) {
    return { payloadJson, project: baseProject, sizeBytes, strippedSnapshot: false };
  }

  // Se ultrapassar o limite por causa do rasterSnapshotDataUrl grande, prioriza as operações
  if (baseProject.rasterSnapshotDataUrl && baseProject.operations.length > 0) {
    const withoutSnap: WazzimaPaintProjectV1 = { ...baseProject };
    delete withoutSnap.rasterSnapshotDataUrl;
    const jsonNoSnap = JSON.stringify(withoutSnap);
    const bytesNoSnap = encoder.encode(jsonNoSnap).length;
    if (bytesNoSnap <= maxBytes) {
      return {
        payloadJson: jsonNoSnap,
        project: withoutSnap,
        sizeBytes: bytesNoSnap,
        strippedSnapshot: true,
      };
    }
  }

  return { payloadJson, project: baseProject, sizeBytes, strippedSnapshot: false };
}

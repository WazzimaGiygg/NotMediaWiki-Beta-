import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Braces,
  Check,
  Circle,
  Copy,
  Crop,
  Database,
  Download,
  Eraser,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Grid,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Minus,
  PaintBucket,
  Palette,
  Pencil,
  Pipette,
  Redo2,
  RotateCw,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { UserSession } from '../types';
import {
  deleteJsonImageAssetFromFirestore,
  parseAssetToPaintProject,
  saveJsonImageAssetToFirestore,
  subscribeToJsonImageAssets,
  WikiJsonImageAsset,
} from '../services/jsonImageService';
import { encodeImageDataToGifBlob } from '../utils/gifEncoder';
import {
  computeJsonBytes,
  dataUrlToBlob,
  exportBlobWithSaveDialog,
  formatBytes,
} from '../utils/jsonImageDownload';
import {
  buildJsonImageTemplateSnippet,
  createEmptyPaintProject,
  floodFillCanvasContext,
  MS_PAINT_PALETTE,
  normalizePaintFileName,
  PAINT_BRUSH_SIZES,
  PAINT_CANVAS_PRESETS,
  PAINT_JSON_FIRESTORE_MAX_BYTES,
  PaintOperation,
  PaintShapeFillMode,
  PaintToolId,
  parseImportedPaintJson,
  renderPaintProjectToCanvas,
  sanitizePaintHexColor,
  WAZZIMA_PAINT_JSON_SCHEMA,
  WazzimaPaintProjectV1,
} from '../utils/paintProject';

export interface JsonImageEditorProps {
  currentUser: UserSession | null;
  mode?: 'modal' | 'standalone';
  onInsertWikitext?: (snippet: string) => void;
  onClose?: () => void;
  onBackToWiki?: () => void;
  initialAsset?: WikiJsonImageAsset | null;
}

interface HistorySnapshot {
  imageDataUrl: string;
  width: number;
  height: number;
  operations: PaintOperation[];
  hadRasterSnapshot: boolean;
}

interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TOOL_ITEMS: Array<{
  id: PaintToolId;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'pencil', label: 'Lápis', hint: 'Traço fino preciso', icon: Pencil },
  { id: 'brush', label: 'Pincel', hint: 'Traço suave ajustável', icon: Palette },
  { id: 'eraser', label: 'Borracha', hint: 'Apaga usando a Cor 2', icon: Eraser },
  { id: 'fill', label: 'Balde', hint: 'Preenchimento contínuo', icon: PaintBucket },
  { id: 'eyedropper', label: 'Conta-gotas', hint: 'Capturar cor da tela', icon: Pipette },
  { id: 'text', label: 'Texto', hint: 'Inserir texto na imagem', icon: Type },
  { id: 'line', label: 'Linha', hint: 'Linha reta (Shift = 45°)', icon: Minus },
  { id: 'rect', label: 'Retângulo', hint: 'Retângulo ou quadrado (Shift)', icon: Square },
  { id: 'ellipse', label: 'Elipse', hint: 'Elipse ou círculo (Shift)', icon: Circle },
  { id: 'select', label: 'Selecionar', hint: 'Selecionar e mover área', icon: Crop },
];

const PAINT_FONTS = ['Arial', 'Calibri', 'Georgia', 'Courier New', 'Verdana'] as const;
const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300] as const;
const MAX_HISTORY_ENTRIES = 28;

function clampCoord(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function normalizeRect(x1: number, y1: number, x2: number, y2: number): SelectionRect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    w: Math.abs(x2 - x1),
    h: Math.abs(y2 - y1),
  };
}

/** Miniatura segura em <canvas> para cada projeto JSON salvo no Firestore */
const AssetCanvasThumbnail: React.FC<{ asset: WikiJsonImageAsset }> = ({ asset }) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    const project = parseAssetToPaintProject(asset);
    if (!project) return;
    let cancelled = false;
    const offscreen = document.createElement('canvas');
    renderPaintProjectToCanvas(offscreen, project).then(() => {
      if (cancelled || !thumbRef.current) return;
      const target = thumbRef.current;
      const maxW = 240;
      const maxH = 150;
      const ratio = Math.min(maxW / offscreen.width, maxH / offscreen.height, 1);
      target.width = Math.max(1, Math.round(offscreen.width * ratio));
      target.height = Math.max(1, Math.round(offscreen.height * ratio));
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.fillStyle = project.backgroundColor || '#ffffff';
        ctx.fillRect(0, 0, target.width, target.height);
        ctx.drawImage(offscreen, 0, 0, target.width, target.height);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [asset]);

  return (
    <canvas
      ref={thumbRef}
      aria-label={asset.title}
      className="max-w-full max-h-32 rounded border border-slate-200 dark:border-slate-700 bg-white block mx-auto"
    />
  );
};

export const JsonImageEditor: React.FC<JsonImageEditorProps> = ({
  currentUser,
  mode = 'standalone',
  onInsertWikitext,
  onClose,
  onBackToWiki,
  initialAsset = null,
}) => {
  const authorName = currentUser?.username || 'Editor Wiki';
  const canDeleteAny = Boolean(
    currentUser && ['sysop', 'bureaucrat', 'moderator'].includes(currentUser.role)
  );
  const initialProject = useMemo(
    () => createEmptyPaintProject(authorName, 800, 520),
    [authorName]
  );

  const [activeTab, setActiveTab] = useState<'editor' | 'gallery'>('editor');
  const [projectMeta, setProjectMeta] = useState({
    id: initialProject.id,
    title: initialProject.title,
    author: initialProject.author,
    width: initialProject.width,
    height: initialProject.height,
    backgroundColor: initialProject.backgroundColor,
    createdAtIso: initialProject.createdAtIso,
  });
  const [activeDbAssetId, setActiveDbAssetId] = useState<string | null>(null);
  const [assetDescription, setAssetDescription] = useState('');

  const [tool, setTool] = useState<PaintToolId>('brush');
  const [primaryColor, setPrimaryColor] = useState('#000000');
  const [secondaryColor, setSecondaryColor] = useState('#ffffff');
  const [brushSize, setBrushSize] = useState<number>(4);
  const [shapeFillMode, setShapeFillMode] = useState<PaintShapeFillMode>('outline');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [showGrid, setShowGrid] = useState(false);

  const [fontFamily, setFontFamily] = useState<(typeof PAINT_FONTS)[number]>('Arial');
  const [fontSizePx, setFontSizePx] = useState<number>(24);
  const [fontBold, setFontBold] = useState<boolean>(false);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);

  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const floatingImageRef = useRef<HTMLCanvasElement | null>(null);
  const floatingOffsetRef = useRef<{ dx: number; dy: number } | null>(null);
  const draggingSelectionRef = useRef<boolean>(false);

  const [resizeOpen, setResizeOpen] = useState(false);
  const [resizeW, setResizeW] = useState('800');
  const [resizeH, setResizeH] = useState('520');
  const [resizeMode, setResizeMode] = useState<'scale' | 'canvas'>('scale');
  const [resizeLockAspect, setResizeLockAspect] = useState(true);
  const [resizeUnit, setResizeUnit] = useState<'px' | 'pct'>('px');
  const [resizePct, setResizePct] = useState('100');

  const [dbAssets, setDbAssets] = useState<WikiJsonImageAsset[]>([]);
  const [dbLoading, setDbLoading] = useState(true);
  const [isSavingDb, setIsSavingDb] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const operationsRef = useRef<PaintOperation[]>([]);
  const hasRasterBaselineRef = useRef<boolean>(false);
  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [opCount, setOpCount] = useState(0);

  const drawingRef = useRef<boolean>(false);
  const startPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const currentPointsRef = useRef<Array<[number, number]>>([]);
  const initializedRef = useRef<boolean>(false);

  const showNotice = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setNotice({ text, tone });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4800);
    return () => window.clearTimeout(t);
  }, [notice]);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current >= 0 && historyIdxRef.current < historyRef.current.length - 1);
    setOpCount(operationsRef.current.length);
  }, []);

  const pushHistory = useCallback(() => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    try {
      const snap: HistorySnapshot = {
        imageDataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
        operations: operationsRef.current.slice(-2400),
        hadRasterSnapshot: hasRasterBaselineRef.current,
      };
      const base = historyRef.current.slice(0, historyIdxRef.current + 1);
      base.push(snap);
      if (base.length > MAX_HISTORY_ENTRIES) {
        base.shift();
      }
      historyRef.current = base;
      historyIdxRef.current = base.length - 1;
      syncHistoryFlags();
    } catch {
      // Ignore canvas serialization error
    }
  }, [syncHistoryFlags]);

  const resetHistoryWithCurrentCanvas = useCallback(() => {
    historyRef.current = [];
    historyIdxRef.current = -1;
    pushHistory();
  }, [pushHistory]);

  const clearPreviewCanvas = useCallback(() => {
    const preview = previewCanvasRef.current;
    if (!preview) return;
    const pctx = preview.getContext('2d');
    if (pctx) pctx.clearRect(0, 0, preview.width, preview.height);
  }, []);

  const applyProjectToCanvas = useCallback(
    async (project: WazzimaPaintProjectV1, dbAssetId: string | null, noticeText?: string) => {
      const canvas = mainCanvasRef.current;
      const preview = previewCanvasRef.current;
      if (!canvas || !preview) return;
      floatingImageRef.current = null;
      setSelectionRect(null);
      setTextDraft(null);
      clearPreviewCanvas();

      await renderPaintProjectToCanvas(canvas, project);
      preview.width = canvas.width;
      preview.height = canvas.height;

      setProjectMeta({
        id: project.id,
        title: project.title,
        author: project.author || authorName,
        width: canvas.width,
        height: canvas.height,
        backgroundColor: sanitizePaintHexColor(project.backgroundColor, '#ffffff'),
        createdAtIso: project.createdAtIso || new Date().toISOString(),
      });
      setResizeW(String(canvas.width));
      setResizeH(String(canvas.height));
      setActiveDbAssetId(dbAssetId);
      operationsRef.current = [...project.operations];
      hasRasterBaselineRef.current = Boolean(project.rasterSnapshotDataUrl);
      resetHistoryWithCurrentCanvas();
      if (noticeText) showNotice(noticeText, 'ok');
    },
    [authorName, clearPreviewCanvas, resetHistoryWithCurrentCanvas, showNotice]
  );

  // Inicializa canvas na montagem
  useEffect(() => {
    if (initializedRef.current) return;
    const canvas = mainCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!canvas || !preview) return;
    initializedRef.current = true;
    if (initialAsset) {
      const parsed = parseAssetToPaintProject(initialAsset);
      if (parsed) {
        setAssetDescription(initialAsset.description || '');
        void applyProjectToCanvas(parsed, initialAsset.id, `Carregado do banco: ${initialAsset.title}`);
        return;
      }
    }
    canvas.width = initialProject.width;
    canvas.height = initialProject.height;
    preview.width = initialProject.width;
    preview.height = initialProject.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    resetHistoryWithCurrentCanvas();
  }, [applyProjectToCanvas, initialAsset, initialProject, resetHistoryWithCurrentCanvas]);

  // Assina lista de imagens JSON salvas no Firestore
  useEffect(() => {
    const unsub = subscribeToJsonImageAssets(items => {
      setDbAssets(items);
      setDbLoading(false);
    }, 50);
    return () => unsub();
  }, []);

  const restoreHistoryEntry = useCallback(
    async (idx: number) => {
      const snap = historyRef.current[idx];
      const canvas = mainCanvasRef.current;
      const preview = previewCanvasRef.current;
      if (!snap || !canvas || !preview) return;
      floatingImageRef.current = null;
      setSelectionRect(null);
      setTextDraft(null);
      clearPreviewCanvas();
      await new Promise<void>(resolve => {
        const img = new Image();
        img.onload = () => {
          canvas.width = snap.width;
          canvas.height = snap.height;
          preview.width = snap.width;
          preview.height = snap.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.clearRect(0, 0, snap.width, snap.height);
            ctx.drawImage(img, 0, 0);
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = snap.imageDataUrl;
      });
      operationsRef.current = [...snap.operations];
      hasRasterBaselineRef.current = snap.hadRasterSnapshot;
      setProjectMeta(prev => ({ ...prev, width: snap.width, height: snap.height }));
      historyIdxRef.current = idx;
      syncHistoryFlags();
    },
    [clearPreviewCanvas, syncHistoryFlags]
  );

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    void restoreHistoryEntry(historyIdxRef.current - 1);
  }, [restoreHistoryEntry]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    void restoreHistoryEntry(historyIdxRef.current + 1);
  }, [restoreHistoryEntry]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo]);

  const buildCurrentProject = useCallback(
    (includeRasterSnapshot = false): WazzimaPaintProjectV1 => {
      const canvas = mainCanvasRef.current;
      const w = canvas?.width || projectMeta.width;
      const h = canvas?.height || projectMeta.height;
      const ops = operationsRef.current.slice(-2400);
      let rasterSnapshotDataUrl: string | undefined;
      if (includeRasterSnapshot && canvas) {
        try {
          const url = canvas.toDataURL('image/png');
          if (url.length <= 4_200_000) {
            rasterSnapshotDataUrl = url;
          }
        } catch {
          // ignore
        }
      }
      return {
        schema: WAZZIMA_PAINT_JSON_SCHEMA,
        id: projectMeta.id,
        title: projectMeta.title.trim() || 'Desenho_sem_titulo',
        author: projectMeta.author || authorName,
        width: w,
        height: h,
        backgroundColor: projectMeta.backgroundColor || '#ffffff',
        createdAtIso: projectMeta.createdAtIso,
        updatedAtIso: new Date().toISOString(),
        operations: ops,
        ...(rasterSnapshotDataUrl ? { rasterSnapshotDataUrl } : {}),
      };
    },
    [authorName, projectMeta]
  );

  const commitFloatingSelection = useCallback(() => {
    const canvas = mainCanvasRef.current;
    const floating = floatingImageRef.current;
    if (!canvas || !floating || !selectionRect) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(floating, selectionRect.x, selectionRect.y);
      hasRasterBaselineRef.current = true;
      pushHistory();
    }
    floatingImageRef.current = null;
    clearPreviewCanvas();
  }, [clearPreviewCanvas, pushHistory, selectionRect]);

  const getCanvasPoint = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.round(clampCoord((e.clientX - rect.left) * scaleX, 0, canvas.width)),
      y: Math.round(clampCoord((e.clientY - rect.top) * scaleY, 0, canvas.height)),
    };
  }, []);

  const drawShapePreview = useCallback(
    (x1: number, y1: number, x2: number, y2: number, shift: boolean) => {
      const preview = previewCanvasRef.current;
      if (!preview) return;
      const pctx = preview.getContext('2d');
      if (!pctx) return;
      pctx.clearRect(0, 0, preview.width, preview.height);

      let ex = x2;
      let ey = y2;
      if (shift) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        if (tool === 'line') {
          const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const dist = Math.hypot(dx, dy);
          ex = Math.round(x1 + Math.cos(angle) * dist);
          ey = Math.round(y1 + Math.sin(angle) * dist);
        } else if (tool === 'rect' || tool === 'ellipse') {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          ex = x1 + Math.sign(dx || 1) * side;
          ey = y1 + Math.sign(dy || 1) * side;
        }
      }

      pctx.save();
      pctx.strokeStyle = primaryColor;
      pctx.fillStyle = shapeFillMode === 'filled' ? primaryColor : secondaryColor;
      pctx.lineWidth = brushSize;

      if (tool === 'line') {
        pctx.lineCap = 'round';
        pctx.beginPath();
        pctx.moveTo(x1, y1);
        pctx.lineTo(ex, ey);
        pctx.stroke();
      } else if (tool === 'rect') {
        const r = normalizeRect(x1, y1, ex, ey);
        if (shapeFillMode === 'filled' || shapeFillMode === 'both') {
          pctx.fillRect(r.x, r.y, r.w, r.h);
        }
        if (shapeFillMode === 'outline' || shapeFillMode === 'both') {
          pctx.strokeRect(r.x, r.y, r.w, r.h);
        }
      } else if (tool === 'ellipse') {
        const r = normalizeRect(x1, y1, ex, ey);
        pctx.beginPath();
        pctx.ellipse(
          r.x + r.w / 2,
          r.y + r.h / 2,
          Math.max(0.5, r.w / 2),
          Math.max(0.5, r.h / 2),
          0,
          0,
          Math.PI * 2
        );
        if (shapeFillMode === 'filled' || shapeFillMode === 'both') {
          pctx.fill();
        }
        if (shapeFillMode === 'outline' || shapeFillMode === 'both') {
          pctx.stroke();
        }
      } else if (tool === 'select') {
        const r = normalizeRect(x1, y1, ex, ey);
        pctx.strokeStyle = '#2563eb';
        pctx.lineWidth = 1.5;
        pctx.setLineDash([5, 4]);
        pctx.strokeRect(r.x, r.y, r.w, r.h);
      }
      pctx.restore();
    },
    [brushSize, primaryColor, secondaryColor, shapeFillMode, tool]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const pt = getCanvasPoint(e);
    setCursorCoords(pt);

    if (tool === 'eyedropper') {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const px = clampCoord(pt.x, 0, canvas.width - 1);
      const py = clampCoord(pt.y, 0, canvas.height - 1);
      const data = ctx.getImageData(px, py, 1, 1).data;
      const hex = rgbToHex(data[0], data[1], data[2]);
      if (e.button === 2) {
        setSecondaryColor(hex);
      } else {
        setPrimaryColor(hex);
      }
      showNotice(`Cor capturada: ${hex}`, 'ok');
      return;
    }

    if (tool === 'fill') {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const color = e.button === 2 ? secondaryColor : primaryColor;
      floodFillCanvasContext(ctx, pt.x, pt.y, color);
      operationsRef.current.push({ kind: 'fill', color, x: pt.x, y: pt.y });
      pushHistory();
      return;
    }

    if (tool === 'text') {
      setTextDraft({ x: pt.x, y: pt.y, value: '' });
      return;
    }

    if (tool === 'select') {
      if (
        floatingImageRef.current &&
        selectionRect &&
        pt.x >= selectionRect.x &&
        pt.x <= selectionRect.x + selectionRect.w &&
        pt.y >= selectionRect.y &&
        pt.y <= selectionRect.y + selectionRect.h
      ) {
        draggingSelectionRef.current = true;
        floatingOffsetRef.current = { dx: pt.x - selectionRect.x, dy: pt.y - selectionRect.y };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (floatingImageRef.current) {
        commitFloatingSelection();
      }
    }

    drawingRef.current = true;
    startPtRef.current = pt;
    currentPointsRef.current = [[pt.x, pt.y]];
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === 'pencil' || tool === 'brush' || tool === 'eraser') {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const strokeColor = tool === 'eraser' ? secondaryColor : primaryColor;
      const size = tool === 'pencil' ? Math.min(4, brushSize) : brushSize;
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.fillStyle = strokeColor;
      ctx.lineWidth = size;
      ctx.lineCap = tool === 'pencil' ? 'square' : 'round';
      ctx.lineJoin = tool === 'pencil' ? 'miter' : 'round';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.5, size / 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    setCursorCoords(pt);

    if (draggingSelectionRef.current && floatingImageRef.current && floatingOffsetRef.current && selectionRect) {
      const nextX = pt.x - floatingOffsetRef.current.dx;
      const nextY = pt.y - floatingOffsetRef.current.dy;
      setSelectionRect({ ...selectionRect, x: nextX, y: nextY });
      const preview = previewCanvasRef.current;
      if (preview) {
        const pctx = preview.getContext('2d');
        if (pctx) {
          pctx.clearRect(0, 0, preview.width, preview.height);
          pctx.drawImage(floatingImageRef.current, nextX, nextY);
          pctx.strokeStyle = '#2563eb';
          pctx.lineWidth = 1.5;
          pctx.setLineDash([5, 4]);
          pctx.strokeRect(nextX, nextY, selectionRect.w, selectionRect.h);
        }
      }
      return;
    }

    if (!drawingRef.current) return;

    if (tool === 'pencil' || tool === 'brush' || tool === 'eraser') {
      const canvas = mainCanvasRef.current;
      const ctx = canvas?.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const last = currentPointsRef.current[currentPointsRef.current.length - 1];
      const strokeColor = tool === 'eraser' ? secondaryColor : primaryColor;
      const size = tool === 'pencil' ? Math.min(4, brushSize) : brushSize;
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = size;
      ctx.lineCap = tool === 'pencil' ? 'square' : 'round';
      ctx.lineJoin = tool === 'pencil' ? 'miter' : 'round';
      ctx.beginPath();
      ctx.moveTo(last[0], last[1]);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      currentPointsRef.current.push([pt.x, pt.y]);
      return;
    }

    drawShapePreview(startPtRef.current.x, startPtRef.current.y, pt.x, pt.y, e.shiftKey);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingSelectionRef.current) {
      draggingSelectionRef.current = false;
      floatingOffsetRef.current = null;
      return;
    }
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pt = getCanvasPoint(e);
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (tool === 'pencil' || tool === 'brush' || tool === 'eraser') {
      const strokeColor = tool === 'eraser' ? secondaryColor : primaryColor;
      const size = tool === 'pencil' ? Math.min(4, brushSize) : brushSize;
      operationsRef.current.push({
        kind: 'stroke',
        tool,
        color: strokeColor,
        size,
        points: currentPointsRef.current.slice(0, 4000),
      });
      pushHistory();
      return;
    }

    let ex = pt.x;
    let ey = pt.y;
    if (e.shiftKey) {
      const dx = pt.x - startPtRef.current.x;
      const dy = pt.y - startPtRef.current.y;
      if (tool === 'line') {
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const dist = Math.hypot(dx, dy);
        ex = Math.round(startPtRef.current.x + Math.cos(angle) * dist);
        ey = Math.round(startPtRef.current.y + Math.sin(angle) * dist);
      } else if (tool === 'rect' || tool === 'ellipse') {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        ex = startPtRef.current.x + Math.sign(dx || 1) * side;
        ey = startPtRef.current.y + Math.sign(dy || 1) * side;
      }
    }

    if (tool === 'select') {
      const r = normalizeRect(startPtRef.current.x, startPtRef.current.y, ex, ey);
      if (r.w >= 4 && r.h >= 4) {
        const floating = document.createElement('canvas');
        floating.width = r.w;
        floating.height = r.h;
        const fctx = floating.getContext('2d');
        if (fctx) {
          fctx.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
          ctx.fillStyle = secondaryColor;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          operationsRef.current.push({
            kind: 'clear-rect',
            color: secondaryColor,
            x: r.x,
            y: r.y,
            w: r.w,
            h: r.h,
          });
          floatingImageRef.current = floating;
          setSelectionRect(r);
          const preview = previewCanvasRef.current;
          if (preview) {
            const pctx = preview.getContext('2d');
            if (pctx) {
              pctx.clearRect(0, 0, preview.width, preview.height);
              pctx.drawImage(floating, r.x, r.y);
              pctx.strokeStyle = '#2563eb';
              pctx.lineWidth = 1.5;
              pctx.setLineDash([5, 4]);
              pctx.strokeRect(r.x, r.y, r.w, r.h);
            }
          }
        }
      } else {
        clearPreviewCanvas();
        setSelectionRect(null);
      }
      return;
    }

    clearPreviewCanvas();

    if (tool === 'line') {
      ctx.save();
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = brushSize;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startPtRef.current.x, startPtRef.current.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.restore();
      operationsRef.current.push({
        kind: 'line',
        color: primaryColor,
        size: brushSize,
        x1: startPtRef.current.x,
        y1: startPtRef.current.y,
        x2: ex,
        y2: ey,
      });
      pushHistory();
      return;
    }

    if (tool === 'rect') {
      const r = normalizeRect(startPtRef.current.x, startPtRef.current.y, ex, ey);
      ctx.save();
      ctx.lineWidth = brushSize;
      if (shapeFillMode === 'filled' || shapeFillMode === 'both') {
        ctx.fillStyle = shapeFillMode === 'filled' ? primaryColor : secondaryColor;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
      if (shapeFillMode === 'outline' || shapeFillMode === 'both') {
        ctx.strokeStyle = primaryColor;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
      }
      ctx.restore();
      operationsRef.current.push({
        kind: 'rect',
        color: primaryColor,
        fillColor: secondaryColor,
        size: brushSize,
        fillMode: shapeFillMode,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
      });
      pushHistory();
      return;
    }

    if (tool === 'ellipse') {
      const r = normalizeRect(startPtRef.current.x, startPtRef.current.y, ex, ey);
      ctx.save();
      ctx.lineWidth = brushSize;
      ctx.beginPath();
      ctx.ellipse(
        r.x + r.w / 2,
        r.y + r.h / 2,
        Math.max(0.5, r.w / 2),
        Math.max(0.5, r.h / 2),
        0,
        0,
        Math.PI * 2
      );
      if (shapeFillMode === 'filled' || shapeFillMode === 'both') {
        ctx.fillStyle = shapeFillMode === 'filled' ? primaryColor : secondaryColor;
        ctx.fill();
      }
      if (shapeFillMode === 'outline' || shapeFillMode === 'both') {
        ctx.strokeStyle = primaryColor;
        ctx.stroke();
      }
      ctx.restore();
      operationsRef.current.push({
        kind: 'ellipse',
        color: primaryColor,
        fillColor: secondaryColor,
        size: brushSize,
        fillMode: shapeFillMode,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
      });
      pushHistory();
    }
  };

  const handleCommitText = () => {
    if (!textDraft || !textDraft.value.trim()) {
      setTextDraft(null);
      return;
    }
    const canvas = mainCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = primaryColor;
    ctx.font = `${fontBold ? 'bold ' : ''}${fontSizePx}px "${fontFamily}", sans-serif`;
    ctx.textBaseline = 'top';
    const lines = textDraft.value.split(/\r?\n/);
    lines.forEach((line, idx) => {
      ctx.fillText(line, textDraft.x, textDraft.y + idx * fontSizePx * 1.25);
    });
    ctx.restore();
    operationsRef.current.push({
      kind: 'text',
      color: primaryColor,
      fontFamily,
      fontSizePx,
      bold: fontBold,
      text: textDraft.value.slice(0, 1000),
      x: textDraft.x,
      y: textDraft.y,
    });
    setTextDraft(null);
    pushHistory();
  };

  const handleTransform = (action: 'rotate-cw' | 'flip-h' | 'flip-v') => {
    const canvas = mainCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!canvas || !preview) return;
    const temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    const tctx = temp.getContext('2d');
    if (!tctx) return;
    tctx.drawImage(canvas, 0, 0);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (action === 'flip-h') {
      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    } else if (action === 'flip-v') {
      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.translate(0, canvas.height);
      ctx.scale(1, -1);
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
    } else {
      const nextW = temp.height;
      const nextH = temp.width;
      canvas.width = nextW;
      canvas.height = nextH;
      preview.width = nextW;
      preview.height = nextH;
      ctx.save();
      ctx.translate(nextW, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(temp, 0, 0);
      ctx.restore();
      setProjectMeta(prev => ({ ...prev, width: nextW, height: nextH }));
      setResizeW(String(nextW));
      setResizeH(String(nextH));
    }

    operationsRef.current.push({ kind: 'transform', action });
    pushHistory();
  };

  const handleClearCanvas = () => {
    const canvas = mainCanvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    floatingImageRef.current = null;
    setSelectionRect(null);
    setTextDraft(null);
    clearPreviewCanvas();
    ctx.fillStyle = secondaryColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    operationsRef.current.push({ kind: 'clear', color: secondaryColor });
    pushHistory();
    showNotice('Tela preenchida com a Cor 2.', 'ok');
  };

  const handleNewProject = () => {
    const empty = createEmptyPaintProject(authorName, projectMeta.width, projectMeta.height);
    setAssetDescription('');
    void applyProjectToCanvas(empty, null, 'Novo desenho em branco criado.');
  };

  const openResizePanel = () => {
    const canvas = mainCanvasRef.current;
    const cw = canvas?.width || projectMeta.width;
    const ch = canvas?.height || projectMeta.height;
    setResizeW(String(cw));
    setResizeH(String(ch));
    setResizePct('100');
    setResizeOpen(prev => !prev);
  };

  const handleResizeWidthChange = (rawValue: string) => {
    setResizeW(rawValue);
    if (!resizeLockAspect) return;
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const baseW = Math.max(1, projectMeta.width);
    const baseH = Math.max(1, projectMeta.height);
    const nextH = Math.round((parsed * baseH) / baseW);
    setResizeH(String(Math.min(1800, Math.max(64, nextH))));
  };

  const handleResizeHeightChange = (rawValue: string) => {
    setResizeH(rawValue);
    if (!resizeLockAspect) return;
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const baseW = Math.max(1, projectMeta.width);
    const baseH = Math.max(1, projectMeta.height);
    const nextW = Math.round((parsed * baseW) / baseH);
    setResizeW(String(Math.min(2400, Math.max(64, nextW))));
  };

  const handleResizePctChange = (rawPct: string) => {
    setResizePct(rawPct);
    const pct = Number(rawPct);
    if (!Number.isFinite(pct) || pct <= 0) return;
    const nextW = Math.min(2400, Math.max(64, Math.round((projectMeta.width * pct) / 100)));
    const nextH = Math.min(1800, Math.max(64, Math.round((projectMeta.height * pct) / 100)));
    setResizeW(String(nextW));
    setResizeH(String(nextH));
  };

  const handleApplyResize = (targetW?: number, targetH?: number, overrideMode?: 'scale' | 'canvas') => {
    const canvas = mainCanvasRef.current;
    const preview = previewCanvasRef.current;
    if (!canvas || !preview) return;
    if (floatingImageRef.current) {
      commitFloatingSelection();
    }
    const mode = overrideMode ?? resizeMode;
    const w = Math.min(2400, Math.max(64, Math.round(targetW ?? (Number(resizeW) || canvas.width))));
    const h = Math.min(1800, Math.max(64, Math.round(targetH ?? (Number(resizeH) || canvas.height))));
    if (w === canvas.width && h === canvas.height) {
      setResizeOpen(false);
      return;
    }

    const temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    const tctx = temp.getContext('2d');
    if (tctx) tctx.drawImage(canvas, 0, 0);

    canvas.width = w;
    canvas.height = h;
    preview.width = w;
    preview.height = h;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.fillStyle = secondaryColor;
      ctx.fillRect(0, 0, w, h);
      if (mode === 'scale') {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(temp, 0, 0, temp.width, temp.height, 0, 0, w, h);
      } else {
        ctx.drawImage(temp, 0, 0);
      }
    }

    setProjectMeta(prev => ({ ...prev, width: w, height: h }));
    setResizeW(String(w));
    setResizeH(String(h));
    setResizePct('100');
    setResizeOpen(false);
    hasRasterBaselineRef.current = true;
    pushHistory();
    showNotice(
      mode === 'scale'
        ? `Imagem redimensionada para ${w} × ${h}px.`
        : `Tela ajustada para ${w} × ${h}px.`,
      'ok'
    );
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedPaintJson(text, file.name.replace(/\.json$/i, ''));
      if (!parsed.ok) {
        showNotice(parsed.error, 'err');
        return;
      }
      await applyProjectToCanvas(
        parsed.project,
        null,
        `JSON importado: ${file.name} (${parsed.project.operations.length} operações).`
      );
      setActiveTab('editor');
    } catch {
      showNotice('Falha ao ler o arquivo JSON selecionado.', 'err');
    }
  };

  const handleImportRasterImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showNotice('Selecione uma imagem PNG, JPEG, GIF ou WebP válida.', 'warn');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = async () => {
        const scale = Math.min(1, 1280 / img.width, 960 / img.height);
        const w = Math.max(64, Math.round(img.width * scale));
        const h = Math.max(64, Math.round(img.height * scale));
        const temp = document.createElement('canvas');
        temp.width = w;
        temp.height = h;
        const tctx = temp.getContext('2d');
        if (!tctx) return;
        tctx.drawImage(img, 0, 0, w, h);
        const compactUrl = temp.toDataURL('image/webp', 0.86);
        const proj = createEmptyPaintProject(authorName, w, h);
        proj.title = file.name.replace(/\.(png|jpg|jpeg|gif|webp)$/i, '');
        proj.rasterSnapshotDataUrl = compactUrl;
        await applyProjectToCanvas(proj, null, `Imagem carregada: ${file.name} (${w}×${h}px).`);
        setActiveTab('editor');
      };
      img.onerror = () => showNotice('Não foi possível decodificar a imagem.', 'err');
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleExportJson = async () => {
    const includeSnap = hasRasterBaselineRef.current;
    let project = buildCurrentProject(includeSnap);
    if (includeSnap && computeJsonBytes(project) > PAINT_JSON_FIRESTORE_MAX_BYTES) {
      project = buildCurrentProject(false);
    }
    const jsonText = JSON.stringify(project, null, 2);
    const fileName = normalizePaintFileName(project.title, 'json');
    const res = await exportBlobWithSaveDialog(
      new Blob([jsonText], { type: 'application/json' }),
      fileName,
      {
        mimeType: 'application/json',
        description: 'Projeto de imagem Paint JSON (wazzima-paint-json/v1)',
        extensions: ['.json'],
      }
    );
    if (res.status !== 'cancelled') {
      showNotice(`JSON exportado: ${res.fileName} (${formatBytes(res.sizeBytes)}).`, 'ok');
    }
  };

  const handleExportRaster = async (fmt: 'png' | 'jpg' | 'gif') => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return;
    const fileName = normalizePaintFileName(projectMeta.title, fmt);
    if (fmt === 'gif') {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const blob = encodeImageDataToGifBlob(imgData);
      const res = await exportBlobWithSaveDialog(blob, fileName, {
        mimeType: 'image/gif',
        description: 'Imagem GIF',
        extensions: ['.gif'],
      });
      if (res.status !== 'cancelled') {
        showNotice(`GIF exportado: ${res.fileName} (${formatBytes(res.sizeBytes)}).`, 'ok');
      }
      return;
    }
    const mime = fmt === 'jpg' ? 'image/jpeg' : 'image/png';
    const dataUrl = canvas.toDataURL(mime, fmt === 'jpg' ? 0.92 : undefined);
    const blob = dataUrlToBlob(dataUrl, mime);
    const res = await exportBlobWithSaveDialog(blob, fileName, {
      mimeType: mime,
      description: fmt === 'jpg' ? 'Imagem JPEG' : 'Imagem PNG',
      extensions: [`.${fmt}`],
    });
    if (res.status !== 'cancelled') {
      showNotice(`${fmt.toUpperCase()} exportado: ${res.fileName} (${formatBytes(res.sizeBytes)}).`, 'ok');
    }
  };

  const handleSaveToDatabase = async (insertIntoArticle: boolean) => {
    if (!currentUser) {
      showNotice('Faça login com sua conta Google para anexar imagens JSON ao banco de dados.', 'warn');
      return;
    }
    if (floatingImageRef.current) {
      commitFloatingSelection();
    }
    setIsSavingDb(true);
    try {
      const project = buildCurrentProject(hasRasterBaselineRef.current);
      const result = await saveJsonImageAssetToFirestore({
        project,
        currentUser,
        assetId: activeDbAssetId || undefined,
        description: assetDescription,
      });
      setActiveDbAssetId(result.asset.id);
      if (result.strippedSnapshot) {
        showNotice(
          `Salvo no banco (${formatBytes(result.asset.sizeBytes)}). Snapshot raster removido para respeitar o limite do Firestore.`,
          'warn'
        );
      } else {
        showNotice(
          `Imagem JSON salva no banco: ${result.asset.fileName} (${formatBytes(result.asset.sizeBytes)}).`,
          'ok'
        );
      }
      if (insertIntoArticle && onInsertWikitext) {
        onInsertWikitext(result.snippet);
      }
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Erro ao salvar imagem JSON no Firestore.',
        'err'
      );
    } finally {
      setIsSavingDb(false);
    }
  };

  const handleCopySnippet = async (asset: WikiJsonImageAsset) => {
    const snippet = buildJsonImageTemplateSnippet({ id: asset.id, title: asset.title });
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedId(asset.id);
      setTimeout(() => setCopiedId(null), 1800);
      showNotice(`Predefinição copiada: ${snippet}`, 'ok');
    } catch {
      showNotice(snippet, 'ok');
    }
  };

  const handleDownloadAssetJson = async (asset: WikiJsonImageAsset) => {
    const res = await exportBlobWithSaveDialog(
      new Blob([asset.payloadJson], { type: 'application/json' }),
      asset.fileName,
      {
        mimeType: 'application/json',
        description: 'Projeto de imagem Paint JSON (wazzima-paint-json/v1)',
        extensions: ['.json'],
      }
    );
    if (res.status !== 'cancelled') {
      showNotice(`Download concluído: ${res.fileName}`, 'ok');
    }
  };

  const handleDeleteAsset = async (asset: WikiJsonImageAsset) => {
    try {
      await deleteJsonImageAssetFromFirestore(asset.id);
      if (activeDbAssetId === asset.id) setActiveDbAssetId(null);
      setConfirmDeleteId(null);
      showNotice(`Imagem "${asset.title}" removida do banco de dados.`, 'ok');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Não foi possível excluir esta imagem.',
        'err'
      );
    }
  };

  const containerClasses =
    mode === 'modal'
      ? 'w-full max-w-6xl max-h-[92vh] flex flex-col rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl font-sans'
      : 'w-full max-w-7xl mx-auto flex flex-col rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-sans';

  return (
    <div className={containerClasses} data-testid="json-image-editor">
      {/* Hidden file inputs */}
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportJsonFile}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={handleImportRasterImage}
      />

      {/* Top Header */}
      <header className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Editor de Imagens JSON (Paint)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Formato <code className="font-mono">{WAZZIMA_PAINT_JSON_SCHEMA}</code> · Anexe ao Firestore e use em artigos com{' '}
              <code className="font-mono">{'{{ImagemJSON}}'}</code>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                activeTab === 'editor'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gallery')}
              data-testid="json-image-gallery-tab"
              className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                activeTab === 'gallery'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Banco ({dbAssets.length})</span>
            </button>
          </div>

          {onBackToWiki && mode === 'standalone' && (
            <button
              type="button"
              onClick={onBackToWiki}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              Voltar à Wiki
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar editor de imagens"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Notice bar */}
      {notice && (
        <div
          className={`px-4 py-2 text-xs border-b flex items-center justify-between gap-2 ${
            notice.tone === 'err'
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : notice.tone === 'warn'
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              : 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'gallery' ? (
        <div className="p-4 overflow-y-auto flex-1 min-h-[420px] bg-slate-50/50 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Imagens JSON salvas no banco de dados
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reabra para editar, baixe o arquivo <code className="font-mono">.json</code> ou insira diretamente nos artigos.
              </p>
            </div>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Importar .json local
            </button>
          </div>

          {dbLoading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Carregando imagens do Firestore...
            </p>
          ) : dbAssets.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900">
              <ImageIcon className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Nenhuma imagem JSON anexada ainda
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Desenhe no editor ou importe um arquivo <code className="font-mono">.json</code> e clique em &ldquo;Salvar no banco&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {dbAssets.map(asset => {
                const isOwnerOrMod = Boolean(
                  currentUser && (canDeleteAny || asset.uploaderUid === currentUser.id)
                );
                return (
                  <div
                    key={asset.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col gap-2.5"
                  >
                    <div className="h-36 flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-950 p-2 overflow-hidden">
                      <AssetCanvasThumbnail asset={asset} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {asset.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                        {asset.width}×{asset.height}px · {formatBytes(asset.sizeBytes)} · {asset.operationCount} ops
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Por {asset.uploaderName}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-auto pt-1 border-t border-slate-100 dark:border-slate-800">
                      {onInsertWikitext && (
                        <button
                          type="button"
                          onClick={() =>
                            onInsertWikitext(
                              buildJsonImageTemplateSnippet({ id: asset.id, title: asset.title })
                            )
                          }
                          className="px-2.5 py-1 text-[11px] font-semibold rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                        >
                          Inserir
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const proj = parseAssetToPaintProject(asset);
                          if (!proj) {
                            showNotice('Arquivo JSON corrompido.', 'err');
                            return;
                          }
                          setAssetDescription(asset.description || '');
                          setActiveTab('editor');
                          void applyProjectToCanvas(proj, asset.id, `Editando: ${asset.title}`);
                        }}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Abrir
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySnippet(asset)}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        title="Copiar predefinição {{ImagemJSON}}"
                      >
                        {copiedId === asset.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {'{{}}'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadAssetJson(asset)}
                        className="p-1 text-slate-600 dark:text-slate-300 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        title="Baixar .json"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      {isOwnerOrMod && (
                        confirmDeleteId === asset.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAsset(asset)}
                            className="ml-auto px-2 py-1 text-[11px] font-semibold rounded bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(asset.id)}
                            className="ml-auto p-1 text-rose-600 dark:text-rose-400 rounded border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                            title="Excluir do banco"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* File / Action Bar */}
          <div className="px-3 py-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={projectMeta.title}
              onChange={e => setProjectMeta(prev => ({ ...prev, title: e.target.value }))}
              placeholder="Título da imagem"
              aria-label="Título da imagem"
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium w-44 sm:w-52 outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleNewProject}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer"
              title="Novo desenho em branco"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Novo</span>
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer"
              title="Importar projeto .json do Paint"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Importar JSON</span>
            </button>
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 cursor-pointer"
              title="Abrir imagem PNG/JPG/GIF/WebP no editor"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Abrir Imagem</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="px-2 py-1 rounded border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 inline-flex items-center gap-1 font-medium cursor-pointer"
              title="Baixar arquivo .json exportado"
            >
              <Braces className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
            <div className="inline-flex items-center rounded border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-800">
              <button
                type="button"
                onClick={() => void handleExportRaster('png')}
                className="px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer border-r border-slate-200 dark:border-slate-700"
              >
                PNG
              </button>
              <button
                type="button"
                onClick={() => void handleExportRaster('jpg')}
                className="px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer border-r border-slate-200 dark:border-slate-700"
              >
                JPG
              </button>
              <button
                type="button"
                onClick={() => void handleExportRaster('gif')}
                className="px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                GIF
              </button>
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleSaveToDatabase(false)}
                disabled={isSavingDb}
                data-testid="json-image-save-db-btn"
                className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{isSavingDb ? 'Salvando...' : activeDbAssetId ? 'Atualizar no banco' : 'Salvar no banco'}</span>
              </button>
              {onInsertWikitext && (
                <button
                  type="button"
                  onClick={() => void handleSaveToDatabase(true)}
                  disabled={isSavingDb}
                  data-testid="json-image-save-insert-btn"
                  className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  Salvar e inserir no artigo
                </button>
              )}
            </div>
          </div>

          {/* Tools + Palette Ribbon */}
          <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
            {/* Undo / Redo / Transforms */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                title="Desfazer (Ctrl+Z)"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                title="Refazer (Ctrl+Y)"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleTransform('rotate-cw')}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Girar 90° horário"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleTransform('flip-h')}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Espelhar horizontal"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleTransform('flip-v')}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Espelhar vertical"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={openResizePanel}
                data-testid="json-image-resize-btn"
                aria-expanded={resizeOpen}
                className={`px-2 py-1 rounded border inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer transition-colors ${
                  resizeOpen
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Redimensionar imagem ou tela"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Redimensionar</span>
              </button>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
                title="Limpar tela com Cor 2"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Tool icons */}
            <div className="flex flex-wrap items-center gap-1 pr-2 border-r border-slate-200 dark:border-slate-700">
              {TOOL_ITEMS.map(item => {
                const Icon = item.icon;
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (floatingImageRef.current && item.id !== 'select') {
                        commitFloatingSelection();
                      }
                      setTool(item.id);
                    }}
                    title={`${item.label}: ${item.hint}`}
                    aria-label={item.label}
                    className={`p-1.5 rounded border cursor-pointer transition-colors ${
                      active
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            {/* Brush size + fill mode */}
            <div className="flex items-center gap-2 pr-2 border-r border-slate-200 dark:border-slate-700">
              <label className="text-[11px] text-slate-500 dark:text-slate-400">Tam.</label>
              <select
                value={brushSize}
                onChange={e => setBrushSize(Number(e.target.value))}
                className="px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
              >
                {PAINT_BRUSH_SIZES.map(sz => (
                  <option key={sz} value={sz}>
                    {sz}px
                  </option>
                ))}
              </select>
              {(tool === 'rect' || tool === 'ellipse') && (
                <select
                  value={shapeFillMode}
                  onChange={e => setShapeFillMode(e.target.value as PaintShapeFillMode)}
                  className="px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                >
                  <option value="outline">Contorno</option>
                  <option value="filled">Preenchido</option>
                  <option value="both">Ambos</option>
                </select>
              )}
              {tool === 'text' && (
                <>
                  <select
                    value={fontFamily}
                    onChange={e => setFontFamily(e.target.value as (typeof PAINT_FONTS)[number])}
                    className="px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                  >
                    {PAINT_FONTS.map(f => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={8}
                    max={120}
                    value={fontSizePx}
                    onChange={e => setFontSizePx(Math.max(8, Math.min(120, Number(e.target.value) || 20)))}
                    className="w-12 px-1.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => setFontBold(prev => !prev)}
                    className={`px-2 py-1 rounded border text-[11px] font-bold cursor-pointer ${
                      fontBold
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    B
                  </button>
                </>
              )}
            </div>

            {/* Active colors + Classic MS Paint 28-color palette */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <label className="flex flex-col items-center text-[9px] text-slate-500 cursor-pointer" title="Cor 1 (Primária)">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={e => setPrimaryColor(e.target.value)}
                    className="w-6 h-6 rounded border border-slate-300 cursor-pointer"
                  />
                  <span>Cor 1</span>
                </label>
                <label className="flex flex-col items-center text-[9px] text-slate-500 cursor-pointer" title="Cor 2 (Fundo/Borracha)">
                  <input
                    type="color"
                    value={secondaryColor}
                    onChange={e => setSecondaryColor(e.target.value)}
                    className="w-6 h-6 rounded border border-slate-300 cursor-pointer"
                  />
                  <span>Cor 2</span>
                </label>
              </div>
              <div className="grid grid-cols-14 gap-0.5">
                {MS_PAINT_PALETTE.map(hex => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setPrimaryColor(hex)}
                    onContextMenu={e => {
                      e.preventDefault();
                      setSecondaryColor(hex);
                    }}
                    aria-label={`Cor ${hex}`}
                    title={`${hex} (clique: Cor 1 · botão direito: Cor 2)`}
                    className={`w-4 h-4 rounded-[2px] border cursor-pointer ${
                      primaryColor.toLowerCase() === hex.toLowerCase()
                        ? 'border-blue-600 ring-1 ring-blue-500'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Canvas Workspace */}
          <div className="relative flex-1 min-h-[340px] max-h-[560px] overflow-auto bg-slate-200/80 dark:bg-slate-950 p-6 flex items-start justify-center">
            <div
              className="relative shadow-md border border-slate-400/70 dark:border-slate-700 bg-white shrink-0"
              style={{
                width: `${Math.round((projectMeta.width * zoomPct) / 100)}px`,
                height: `${Math.round((projectMeta.height * zoomPct) / 100)}px`,
              }}
            >
              <canvas
                ref={mainCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onContextMenu={e => e.preventDefault()}
                className="block w-full h-full touch-none"
                style={{
                  cursor:
                    tool === 'eyedropper'
                      ? 'crosshair'
                      : tool === 'text'
                      ? 'text'
                      : tool === 'select'
                      ? 'move'
                      : 'crosshair',
                }}
              />
              <canvas
                ref={previewCanvasRef}
                className="pointer-events-none absolute inset-0 w-full h-full"
              />
              {showGrid && (
                <div
                  className="pointer-events-none absolute inset-0 opacity-30"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(15,23,42,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.35) 1px, transparent 1px)',
                    backgroundSize: `${Math.max(8, Math.round((20 * zoomPct) / 100))}px ${Math.max(8, Math.round((20 * zoomPct) / 100))}px`,
                  }}
                />
              )}
              {textDraft && (
                <div
                  className="absolute z-10 p-1.5 rounded bg-white/95 border border-blue-500 shadow-lg flex flex-col gap-1"
                  style={{
                    left: `${Math.round((textDraft.x * zoomPct) / 100)}px`,
                    top: `${Math.round((textDraft.y * zoomPct) / 100)}px`,
                  }}
                >
                  <textarea
                    autoFocus
                    rows={2}
                    value={textDraft.value}
                    onChange={e => setTextDraft({ ...textDraft, value: e.target.value })}
                    placeholder="Digite o texto..."
                    className="text-xs text-slate-900 bg-white border border-slate-300 rounded px-1.5 py-1 outline-none w-48"
                  />
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setTextDraft(null)}
                      className="px-2 py-0.5 text-[11px] rounded border border-slate-300 text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleCommitText}
                      className="px-2 py-0.5 text-[11px] rounded bg-blue-600 text-white font-medium cursor-pointer"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Resize drawer (inline) */}
          {resizeOpen && (
            <div
              data-testid="json-image-resize-panel"
              className="px-4 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Redimensionar:
                </span>

                <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setResizeMode('scale')}
                    className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      resizeMode === 'scale'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Escalar imagem
                  </button>
                  <button
                    type="button"
                    onClick={() => setResizeMode('canvas')}
                    className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer border-l border-slate-300 dark:border-slate-700 ${
                      resizeMode === 'canvas'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    Apenas tela
                  </button>
                </div>

                <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-950">
                  <button
                    type="button"
                    onClick={() => setResizeUnit('px')}
                    className={`px-2 py-1 text-[11px] font-medium cursor-pointer ${
                      resizeUnit === 'px'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    px
                  </button>
                  <button
                    type="button"
                    onClick={() => setResizeUnit('pct')}
                    className={`px-2 py-1 text-[11px] font-medium cursor-pointer border-l border-slate-300 dark:border-slate-700 ${
                      resizeUnit === 'pct'
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    %
                  </button>
                </div>

                {resizeUnit === 'px' ? (
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] text-slate-500 dark:text-slate-400">L</label>
                    <input
                      type="number"
                      min={64}
                      max={2400}
                      value={resizeW}
                      aria-label="Largura em pixels"
                      onChange={e => handleResizeWidthChange(e.target.value)}
                      className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <span className="text-slate-400">×</span>
                    <label className="text-[11px] text-slate-500 dark:text-slate-400">A</label>
                    <input
                      type="number"
                      min={64}
                      max={1800}
                      value={resizeH}
                      aria-label="Altura em pixels"
                      onChange={e => handleResizeHeightChange(e.target.value)}
                      className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setResizeLockAspect(prev => !prev)}
                      title={resizeLockAspect ? 'Proporção travada (clique para liberar)' : 'Proporção livre (clique para travar)'}
                      aria-label="Manter proporção"
                      className={`p-1.5 rounded border cursor-pointer ${
                        resizeLockAspect
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                          : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {resizeLockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="number"
                      min={10}
                      max={400}
                      value={resizePct}
                      aria-label="Escala em porcentagem"
                      onChange={e => handleResizePctChange(e.target.value)}
                      className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <span className="text-slate-500">%</span>
                    {[25, 50, 75, 100, 150, 200].map(pct => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => handleResizePctChange(String(pct))}
                        className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-mono cursor-pointer"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                )}

                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {projectMeta.width}×{projectMeta.height} → {Number(resizeW) || projectMeta.width}×{Number(resizeH) || projectMeta.height}px
                </span>

                <button
                  type="button"
                  onClick={() => handleApplyResize()}
                  data-testid="json-image-resize-apply-btn"
                  className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Aplicar
                </button>
                <button
                  type="button"
                  onClick={() => setResizeOpen(false)}
                  className="ml-auto text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Fechar
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                  Predefinições:
                </span>
                {PAINT_CANVAS_PRESETS.map(p => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => handleApplyResize(p.width, p.height)}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Status Bar */}
          <footer className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <button
                type="button"
                onClick={() => setResizeOpen(prev => !prev)}
                className="hover:underline cursor-pointer"
                title="Clique para redimensionar"
              >
                {projectMeta.width} × {projectMeta.height}px
              </button>
              <span>{opCount} ops</span>
              <span>{cursorCoords ? `${cursorCoords.x}, ${cursorCoords.y}px` : '—'}</span>
              {activeDbAssetId && (
                <span className="text-emerald-700 dark:text-emerald-400">
                  ID: {activeDbAssetId}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGrid(prev => !prev)}
                className={`px-2 py-0.5 rounded border inline-flex items-center gap-1 cursor-pointer ${
                  showGrid
                    ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <Grid className="w-3 h-3" />
                Grade
              </button>
              <button
                type="button"
                onClick={() => {
                  const idx = ZOOM_STEPS.indexOf(zoomPct as (typeof ZOOM_STEPS)[number]);
                  if (idx > 0) setZoomPct(ZOOM_STEPS[idx - 1]);
                }}
                className="p-0.5 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                aria-label="Diminuir zoom"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <span className="font-mono w-10 text-center">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => {
                  const idx = ZOOM_STEPS.indexOf(zoomPct as (typeof ZOOM_STEPS)[number]);
                  if (idx >= 0 && idx < ZOOM_STEPS.length - 1) setZoomPct(ZOOM_STEPS[idx + 1]);
                }}
                className="p-0.5 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                aria-label="Aumentar zoom"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
};

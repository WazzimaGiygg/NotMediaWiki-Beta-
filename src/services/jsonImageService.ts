/**
 * Serviço Firestore para imagens JSON exportadas pelo Editor de Imagens (Paint)
 * compatível com o schema oficial "wazzima-paint-json/v1" do repositório
 * WazzimaGiygg/Gerenciador-do-Ecossistema-WazzimaGiygg.
 *
 * Salva diretamente em /wiki_image_assets/{assetId} no Firestore (funciona no plano Spark gratuito)
 * e fornece hidratação segura via <canvas> para a predefinição {{ImagemJSON|id=...}}.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { UserSession } from '../types';
import {
  buildJsonImageTemplateSnippet,
  compactPaintProjectForFirestore,
  normalizePaintFileName,
  PAINT_JSON_FIRESTORE_MAX_BYTES,
  parseImportedPaintJson,
  renderPaintProjectToCanvas,
  sanitizeJsonImageId,
  WAZZIMA_PAINT_JSON_SCHEMA,
  WazzimaPaintProjectV1,
} from '../utils/paintProject';

export const WIKI_IMAGE_ASSETS_COLLECTION = 'wiki_image_assets';

export interface WikiJsonImageAsset {
  id: string;
  schema: typeof WAZZIMA_PAINT_JSON_SCHEMA;
  title: string;
  fileName: string;
  description?: string;
  width: number;
  height: number;
  backgroundColor: string;
  operationCount: number;
  sizeBytes: number;
  payloadJson: string;
  uploaderUid: string;
  uploaderName: string;
  createdAt: string;
  updatedAt: string;
}

const assetMemoryCache = new Map<string, WikiJsonImageAsset>();
const inflightFetches = new Map<string, Promise<WikiJsonImageAsset | null>>();
const CACHE_MAX_ENTRIES = 60;

function cacheAsset(asset: WikiJsonImageAsset): void {
  if (assetMemoryCache.size >= CACHE_MAX_ENTRIES) {
    const firstKey = assetMemoryCache.keys().next().value;
    if (firstKey) assetMemoryCache.delete(firstKey);
  }
  assetMemoryCache.set(asset.id, asset);
}

export function getCachedJsonImageAsset(id: string): WikiJsonImageAsset | null {
  const safeId = sanitizeJsonImageId(id);
  if (!safeId) return null;
  return assetMemoryCache.get(safeId) || null;
}

export function generateJsonImageAssetId(title?: string): string {
  const slug = String(title || 'imagem')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const rand = Math.random().toString(36).slice(2, 8);
  const stamp = Date.now().toString(36);
  const base = slug || 'img';
  return `pimg_${base}_${stamp}_${rand}`.slice(0, 96);
}

export async function saveJsonImageAssetToFirestore(options: {
  project: WazzimaPaintProjectV1;
  currentUser: UserSession | null;
  assetId?: string;
  description?: string;
}): Promise<{ asset: WikiJsonImageAsset; snippet: string; strippedSnapshot: boolean }> {
  const fbUser = auth.currentUser;
  const uploaderUid = fbUser?.uid || options.currentUser?.id;
  if (!uploaderUid) {
    throw new Error('Faça login para anexar imagens JSON ao banco de dados.');
  }

  const uploaderName = (
    options.currentUser?.username ||
    fbUser?.displayName ||
    options.project.author ||
    'Editor'
  ).slice(0, 120);

  const safeTitle = (options.project.title || 'Desenho_sem_titulo').trim().slice(0, 150) || 'Desenho_sem_titulo';
  const fileName = normalizePaintFileName(safeTitle, 'json').slice(0, 150);

  const compacted = compactPaintProjectForFirestore(
    {
      ...options.project,
      title: safeTitle,
      author: uploaderName,
      updatedAtIso: new Date().toISOString(),
    },
    PAINT_JSON_FIRESTORE_MAX_BYTES
  );

  if (compacted.sizeBytes > PAINT_JSON_FIRESTORE_MAX_BYTES) {
    throw new Error(
      `O arquivo JSON (${Math.round(compacted.sizeBytes / 1024)} KB) excede o limite de segurança do Firestore (${Math.round(PAINT_JSON_FIRESTORE_MAX_BYTES / 1024)} KB). Reduza as dimensões ou o número de traços.`
    );
  }

  const existingId = options.assetId ? sanitizeJsonImageId(options.assetId) : null;
  const id = existingId || generateJsonImageAssetId(safeTitle);
  const now = new Date().toISOString();

  let createdAt = now;
  if (existingId) {
    try {
      const existingSnap = await getDoc(doc(db, WIKI_IMAGE_ASSETS_COLLECTION, existingId));
      if (existingSnap.exists()) {
        const data = existingSnap.data() as Partial<WikiJsonImageAsset>;
        if (typeof data.createdAt === 'string' && data.createdAt) {
          createdAt = data.createdAt;
        }
      }
    } catch {
      // ignore read failure; rules will enforce on write
    }
  }

  const asset: WikiJsonImageAsset = {
    id,
    schema: WAZZIMA_PAINT_JSON_SCHEMA,
    title: safeTitle,
    fileName,
    description: String(options.description || '').trim().slice(0, 500),
    width: Math.min(2400, Math.max(64, Math.round(compacted.project.width))),
    height: Math.min(1800, Math.max(64, Math.round(compacted.project.height))),
    backgroundColor: compacted.project.backgroundColor || '#ffffff',
    operationCount: compacted.project.operations.length,
    sizeBytes: compacted.sizeBytes,
    payloadJson: compacted.payloadJson,
    uploaderUid,
    uploaderName,
    createdAt,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, WIKI_IMAGE_ASSETS_COLLECTION, id), asset);
    cacheAsset(asset);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${WIKI_IMAGE_ASSETS_COLLECTION}/${id}`);
  }

  return {
    asset,
    snippet: buildJsonImageTemplateSnippet({
      id: asset.id,
      title: asset.title,
    }),
    strippedSnapshot: compacted.strippedSnapshot,
  };
}

export async function fetchJsonImageAssetById(
  assetId: string,
  options?: { bypassCache?: boolean }
): Promise<WikiJsonImageAsset | null> {
  const safeId = sanitizeJsonImageId(assetId);
  if (!safeId) return null;

  if (!options?.bypassCache) {
    const cached = assetMemoryCache.get(safeId);
    if (cached) return cached;
  }

  const pending = inflightFetches.get(safeId);
  if (pending) return pending;

  const task = (async () => {
    try {
      const snap = await getDoc(doc(db, WIKI_IMAGE_ASSETS_COLLECTION, safeId));
      if (!snap.exists()) return null;
      const asset = snap.data() as WikiJsonImageAsset;
      if (asset && typeof asset.payloadJson === 'string') {
        cacheAsset(asset);
        return asset;
      }
      return null;
    } catch (err) {
      console.warn(`[JsonImage] Falha ao carregar imagem ${safeId}:`, err);
      return null;
    } finally {
      inflightFetches.delete(safeId);
    }
  })();

  inflightFetches.set(safeId, task);
  return task;
}

export async function listJsonImageAssets(maxItems = 40): Promise<WikiJsonImageAsset[]> {
  try {
    const q = query(
      collection(db, WIKI_IMAGE_ASSETS_COLLECTION),
      orderBy('updatedAt', 'desc'),
      limit(Math.min(100, Math.max(1, maxItems)))
    );
    const snap = await getDocs(q);
    const items = snap.docs.map(d => d.data() as WikiJsonImageAsset);
    items.forEach(cacheAsset);
    return items;
  } catch (err) {
    console.warn('[JsonImage] Falha ao listar imagens JSON:', err);
    return [];
  }
}

export function subscribeToJsonImageAssets(
  callback: (assets: WikiJsonImageAsset[]) => void,
  maxItems = 40
): () => void {
  const q = query(
    collection(db, WIKI_IMAGE_ASSETS_COLLECTION),
    orderBy('updatedAt', 'desc'),
    limit(Math.min(100, Math.max(1, maxItems)))
  );
  return onSnapshot(
    q,
    snapshot => {
      const items = snapshot.docs.map(d => d.data() as WikiJsonImageAsset);
      items.forEach(cacheAsset);
      callback(items);
    },
    err => {
      console.warn('[JsonImage] Erro na assinatura de imagens JSON:', err);
    }
  );
}

export async function deleteJsonImageAssetFromFirestore(assetId: string): Promise<void> {
  const safeId = sanitizeJsonImageId(assetId);
  if (!safeId) {
    throw new Error('Identificador de imagem inválido.');
  }
  try {
    await deleteDoc(doc(db, WIKI_IMAGE_ASSETS_COLLECTION, safeId));
    assetMemoryCache.delete(safeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${WIKI_IMAGE_ASSETS_COLLECTION}/${safeId}`);
  }
}

export function parseAssetToPaintProject(asset: WikiJsonImageAsset): WazzimaPaintProjectV1 | null {
  const res = parseImportedPaintJson(asset.payloadJson, asset.title);
  return res.ok ? res.project : null;
}

/**
 * Hidrata com segurança todos os placeholders `.wiki-template-json-image[data-json-image-id]`
 * renderizando o projeto JSON (`wazzima-paint-json/v1`) em um `<canvas>` HTML5 puro.
 */
export async function hydrateJsonImageContainers(root: HTMLElement | null): Promise<number> {
  if (!root || typeof document === 'undefined') return 0;

  const figures = Array.from(
    root.querySelectorAll<HTMLElement>('.wiki-template-json-image[data-json-image-id]')
  );
  if (figures.length === 0) return 0;

  let renderedCount = 0;

  await Promise.all(
    figures.map(async figure => {
      const rawId = figure.getAttribute('data-json-image-id') || '';
      const safeId = sanitizeJsonImageId(rawId);
      const stage = figure.querySelector<HTMLElement>('[data-json-image-stage="true"]');
      const metaEl = figure.querySelector<HTMLElement>('[data-json-image-meta="true"]');
      if (!stage) return;

      const currentRenderedId = stage.getAttribute('data-rendered-id');
      if (safeId && currentRenderedId === safeId && stage.querySelector('canvas')) {
        return;
      }

      if (!safeId) {
        stage.textContent = 'Identificador de imagem JSON inválido.';
        return;
      }

      const asset = await fetchJsonImageAssetById(safeId);
      if (!stage.isConnected) return;

      if (!asset) {
        stage.innerHTML = '';
        const msg = document.createElement('div');
        msg.className = 'px-4 py-6 text-center text-xs text-amber-800 dark:text-amber-300 font-sans';
        msg.textContent = `Imagem JSON "${safeId}" não encontrada no banco de dados.`;
        stage.appendChild(msg);
        return;
      }

      const project = parseAssetToPaintProject(asset);
      if (!project) {
        stage.innerHTML = '';
        const msg = document.createElement('div');
        msg.className = 'px-4 py-6 text-center text-xs text-rose-700 dark:text-rose-300 font-sans';
        msg.textContent = `Estrutura JSON inválida para a imagem "${asset.title}".`;
        stage.appendChild(msg);
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute(
        'aria-label',
        figure.getAttribute('data-json-image-title') || asset.title
      );
      canvas.className = 'block w-full h-auto max-w-full';
      canvas.style.backgroundColor = project.backgroundColor || '#ffffff';

      await renderPaintProjectToCanvas(canvas, project);
      if (!stage.isConnected) return;

      stage.innerHTML = '';
      stage.appendChild(canvas);
      stage.setAttribute('data-rendered-id', safeId);
      if (metaEl) {
        metaEl.textContent = `${project.width} × ${project.height}px · ${asset.fileName}`;
      }
      renderedCount += 1;
    })
  );

  return renderedCount;
}

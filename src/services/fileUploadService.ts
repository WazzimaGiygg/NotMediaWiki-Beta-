import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import {
  app,
  auth,
  db,
  firebaseConfig,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { UploadedWikiFile, UserSession } from '../types';
import {
  buildWikiMediaMarkup,
  FileUploadExtensionConfig,
  isValidUploadFile,
  resolveUploadMimeType,
  translateFirebaseStorageBlazeError,
} from '../extensions/fileUploadExtension';

const COLLECTION_PATH = 'uploaded_files';

function sanitizeFileName(name: string): string {
  const cleaned = (name || 'arquivo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 120) || 'arquivo';
}

export function getWikiFirebaseStorage(bucket?: string) {
  const targetBucket = (bucket || firebaseConfig.storageBucket || '').trim();
  if (targetBucket) {
    return getStorage(app, `gs://${targetBucket.replace(/^gs:\/\//i, '')}`);
  }
  return getStorage(app);
}

export async function fetchUploadedFilesFromFirestore(): Promise<UploadedWikiFile[]> {
  try {
    const q = query(
      collection(db, COLLECTION_PATH),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as UploadedWikiFile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTION_PATH);
  }
}

export function subscribeUploadedFilesFromFirestore(
  onUpdate: (files: UploadedWikiFile[]) => void,
  onError?: (error: Error) => void
): () => void {
  const q = query(
    collection(db, COLLECTION_PATH),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    snap => {
      const files = snap.docs.map(d => d.data() as UploadedWikiFile);
      onUpdate(files);
    },
    error => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, COLLECTION_PATH);
      }
    }
  );
}

export async function uploadWikiFileToFirebaseStorage(
  file: File,
  options: {
    caption?: string;
    currentUser?: UserSession | null;
    config: FileUploadExtensionConfig;
    onProgress?: (percent: number) => void;
  }
): Promise<UploadedWikiFile> {
  const { caption, currentUser, config, onProgress } = options;

  if (!config.enabled || !config.enableUploads) {
    throw new Error(
      'A extensão FileUpload (5.0.0.XL.1) está desativada nas configurações do Wiki.'
    );
  }

  if (!config.blazePlanEnabled) {
    throw new Error(
      'Plano Firebase Blaze não confirmado: o administrador precisa ativar o plano Blaze no Console do Firebase e habilitar "$wgFirebaseBlazePlanEnabled" nas configurações da extensão 5.0.0.XL.1.'
    );
  }

  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error('Faça login com sua conta Google antes de enviar arquivos.');
  }

  if (currentUser?.isBanned) {
    throw new Error('Sua conta está suspensa e não possui permissão para enviar arquivos.');
  }

  if (currentUser?.role === 'reader') {
    throw new Error('Contas com papel de leitor não possuem permissão de upload.');
  }

  const validation = isValidUploadFile(file, config);
  if (!validation.valid) {
    throw new Error(validation.reason || 'Arquivo inválido.');
  }

  const fileId = `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const safeName = sanitizeFileName(file.name);
  const storagePath = `uploads/${fbUser.uid}/${fileId}_${safeName}`;

  const storage = getWikiFirebaseStorage(config.storageBucket);
  const storageRef = ref(storage, storagePath);

  const resolvedMimeType = resolveUploadMimeType(file.name, file.type);

  let downloadUrl = '';
  try {
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(storageRef, file, {
        contentType: resolvedMimeType,
        customMetadata: {
          uploaderUid: fbUser.uid,
          extensionVersion: '5.0.0.XL.1',
          classification: resolvedMimeType === 'text/plain' ? 'Arquivo texto' : 'Mídia',
        },
      });

      task.on(
        'state_changed',
        snapshot => {
          if (onProgress && snapshot.totalBytes > 0) {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            onProgress(pct);
          }
        },
        error => reject(error),
        () => resolve()
      );
    });
    downloadUrl = await getDownloadURL(storageRef);
  } catch (storageErr) {
    const translated = translateFirebaseStorageBlazeError(storageErr);
    throw new Error(translated.message);
  }

  const uploaderName =
    currentUser?.username ||
    fbUser.displayName ||
    fbUser.email?.split('@')[0] ||
    'Editor';

  const trimmedCaption = (caption || '').trim();
  const wikitextSnippet = buildWikiMediaMarkup(downloadUrl, trimmedCaption || file.name);
  const createdAt = new Date().toISOString();

  const record: UploadedWikiFile = {
    id: fileId,
    fileName: safeName,
    originalName: file.name,
    storagePath,
    downloadUrl,
    mimeType: resolvedMimeType,
    sizeBytes: file.size,
    ...(trimmedCaption ? { caption: trimmedCaption } : {}),
    wikitextSnippet,
    uploaderUid: fbUser.uid,
    uploaderName,
    createdAt,
  };

  try {
    await setDoc(doc(db, COLLECTION_PATH, fileId), record);
  } catch (fsError) {
    handleFirestoreError(fsError, OperationType.CREATE, `${COLLECTION_PATH}/${fileId}`);
  }

  return record;
}

export async function deleteUploadedWikiFile(
  item: UploadedWikiFile,
  storageBucket?: string
): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Autenticação obrigatória para remover arquivos.');
  }

  try {
    const storage = getWikiFirebaseStorage(storageBucket);
    const storageRef = ref(storage, item.storagePath);
    await deleteObject(storageRef);
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code !== 'storage/object-not-found') {
      console.warn('Notice removing Cloud Storage blob:', err);
    }
  }

  try {
    await deleteDoc(doc(db, COLLECTION_PATH, item.id));
  } catch (fsError) {
    handleFirestoreError(fsError, OperationType.DELETE, `${COLLECTION_PATH}/${item.id}`);
  }
}

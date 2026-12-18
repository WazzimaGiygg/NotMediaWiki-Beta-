import { WikiExtension } from '../types';
import { FIREBASE_PROJECT_ID, firebaseConfig } from '../firebaseConfig';

export const FILE_UPLOAD_EXTENSION_CODE = '5.0.0.XL.1';
export const EXTENSION_FILE_UPLOAD_ENABLED = true;

export const DEFAULT_ALLOWED_UPLOAD_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'pdf',
  'mp3',
  'mp4',
  'json',
  'txt',
];

export const DEFAULT_BLAZE_UPGRADE_CONSOLE_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/usage/details`;

export interface FileUploadExtensionConfig {
  enabled: boolean;
  enableUploads: boolean;
  blazePlanEnabled: boolean;
  storageBucket: string;
  blazeUpgradeUrl: string;
  maxUploadSizeMB: number;
  allowedExtensions: string[];
}

export const fileUploadExtension: WikiExtension = {
  id: 'ext-file-upload',
  name: 'FileUpload',
  namePt: 'Upload de Arquivos & Mídia (5.0.0.XL.1 · Plano Blaze)',
  version: FILE_UPLOAD_EXTENSION_CODE,
  category: 'media',
  author: 'WazzimaGiygg Media & Storage Engineering',
  description:
    'Extensão 5.0.0.XL.1 para envio de imagens, documentos PDF e mídias via Firebase Cloud Storage com catalogação no Firestore. Requer que o plano Firebase Blaze (Pay-as-you-go) esteja habilitado pelo administrador da conta.',
  enabled: EXTENSION_FILE_UPLOAD_ENABLED,
  type: 'extension',
  url: DEFAULT_BLAZE_UPGRADE_CONSOLE_URL,
  license: 'Apache-2.0',
  hooks: [
    {
      name: 'UploadVerifyFile',
      handler: 'FileUploadHooks::onVerifyBlazeAndFileConstraints',
      description:
        'Valida se o plano Firebase Blaze está habilitado pelo administrador e verifica extensão e limite de tamanho antes do envio.',
    },
    {
      name: 'UploadComplete',
      handler: 'FileUploadHooks::onPersistFileMetadata',
      description:
        'Registra o arquivo enviado na coleção /uploaded_files do Firestore e gera a sintaxe [[Arquivo:...]].',
    },
    {
      name: 'BeforePageDisplay',
      handler: 'FileUploadHooks::onInjectUploadAction',
      description:
        'Disponibiliza Especial:EnviarArquivo e o botão de envio no WikiEditor quando a extensão está ativa.',
    },
  ],
  config: [
    {
      key: '$wgEnableUploads',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description: 'Habilita o formulário e as rotas de envio de arquivos na enciclopédia.',
    },
    {
      key: '$wgFirebaseBlazePlanEnabled',
      type: 'boolean',
      value: false,
      defaultValue: false,
      description:
        'Confirma que o administrador ativou o plano Firebase Blaze (Pay-as-you-go) na conta Google Cloud / Firebase para liberar o Cloud Storage.',
    },
    {
      key: '$wgFirebaseStorageBucket',
      type: 'string',
      value: firebaseConfig.storageBucket || `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
      defaultValue: firebaseConfig.storageBucket || `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
      description: 'Bucket do Firebase Cloud Storage provisionado após ativação do plano Blaze.',
    },
    {
      key: '$wgBlazeUpgradeConsoleUrl',
      type: 'string',
      value: DEFAULT_BLAZE_UPGRADE_CONSOLE_URL,
      defaultValue: DEFAULT_BLAZE_UPGRADE_CONSOLE_URL,
      description: 'Link direto do Console Firebase para o administrador gerenciar o plano Blaze.',
    },
    {
      key: '$wgMaxUploadSizeMB',
      type: 'number',
      value: 10,
      defaultValue: 10,
      description: 'Tamanho máximo permitido por arquivo enviado (em MB, limite rígido 25 MB).',
    },
    {
      key: '$wgAllowedFileExtensions',
      type: 'json',
      value: DEFAULT_ALLOWED_UPLOAD_EXTENSIONS,
      defaultValue: DEFAULT_ALLOWED_UPLOAD_EXTENSIONS,
      description: 'Lista de extensões de arquivo permitidas para envio.',
    },
  ],
  manifestJson: {
    code: FILE_UPLOAD_EXTENSION_CODE,
    name: 'FileUpload',
    version: FILE_UPLOAD_EXTENSION_CODE,
    type: 'media',
    license_name: 'Apache-2.0',
    requires_firebase_blaze_plan: true,
    plan_required: 'Firebase Blaze (Pay-as-you-go)',
    administrator_action_required: true,
    storage_bucket: firebaseConfig.storageBucket || `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
    firestore_collection: 'uploaded_files',
  },
  lastUpdated: '2026-11-28',
};

function readParam<T>(ext: WikiExtension | undefined, key: string, fallback: T): T {
  const param = ext?.config?.find(c => c.key === key);
  return param && param.value !== undefined ? (param.value as T) : fallback;
}

export function getFileUploadConfig(extensions?: WikiExtension[]): FileUploadExtensionConfig {
  const ext = extensions?.find(
    e => e.id === fileUploadExtension.id || e.name === fileUploadExtension.name
  );
  const rawAllowed = readParam<unknown>(
    ext,
    '$wgAllowedFileExtensions',
    DEFAULT_ALLOWED_UPLOAD_EXTENSIONS
  );
  let allowedExtensions = DEFAULT_ALLOWED_UPLOAD_EXTENSIONS;
  if (Array.isArray(rawAllowed)) {
    allowedExtensions = rawAllowed.map(v => String(v).trim().toLowerCase()).filter(Boolean);
  } else if (typeof rawAllowed === 'string') {
    allowedExtensions = rawAllowed
      .split(',')
      .map(v => v.trim().toLowerCase())
      .filter(Boolean);
  }

  const rawMaxMb = Number(readParam<number>(ext, '$wgMaxUploadSizeMB', 10));
  const maxUploadSizeMB = Number.isFinite(rawMaxMb)
    ? Math.min(25, Math.max(1, rawMaxMb))
    : 10;

  return {
    enabled: ext ? Boolean(ext.enabled) : EXTENSION_FILE_UPLOAD_ENABLED,
    enableUploads: Boolean(readParam<boolean>(ext, '$wgEnableUploads', true)),
    blazePlanEnabled: Boolean(readParam<boolean>(ext, '$wgFirebaseBlazePlanEnabled', false)),
    storageBucket:
      String(
        readParam<string>(
          ext,
          '$wgFirebaseStorageBucket',
          firebaseConfig.storageBucket || `${FIREBASE_PROJECT_ID}.firebasestorage.app`
        ) || ''
      ).trim() || `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
    blazeUpgradeUrl:
      String(
        readParam<string>(ext, '$wgBlazeUpgradeConsoleUrl', DEFAULT_BLAZE_UPGRADE_CONSOLE_URL) ||
          ''
      ).trim() || DEFAULT_BLAZE_UPGRADE_CONSOLE_URL,
    maxUploadSizeMB,
    allowedExtensions,
  };
}

export function isValidUploadFile(
  file: { name: string; size: number; type?: string },
  config: FileUploadExtensionConfig
): { valid: boolean; reason?: string; extension: string } {
  const name = (file.name || '').trim();
  const dotIdx = name.lastIndexOf('.');
  const extension = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase() : '';

  if (!name || !extension) {
    return {
      valid: false,
      extension: '',
      reason: 'O arquivo precisa possuir uma extensão válida (ex.: .png, .jpg, .pdf).',
    };
  }

  if (
    config.allowedExtensions.length > 0 &&
    !config.allowedExtensions.includes(extension)
  ) {
    return {
      valid: false,
      extension,
      reason: `Extensão ".${extension}" não permitida. Permitidas: ${config.allowedExtensions.join(', ')}.`,
    };
  }

  const maxBytes = config.maxUploadSizeMB * 1024 * 1024;
  if (file.size <= 0) {
    return {
      valid: false,
      extension,
      reason: 'O arquivo selecionado está vazio (0 bytes).',
    };
  }

  if (file.size > maxBytes) {
    return {
      valid: false,
      extension,
      reason: `O arquivo excede o limite configurado de ${config.maxUploadSizeMB} MB.`,
    };
  }

  return { valid: true, extension };
}

/**
 * Classifica explicitamente arquivos JSON (.json / application/json) como arquivo texto (text/plain).
 */
export function resolveUploadMimeType(fileName: string, rawMimeType?: string): string {
  const lowerName = (fileName || '').trim().toLowerCase();
  const lowerMime = (rawMimeType || '').trim().toLowerCase();

  if (
    lowerName.endsWith('.json') ||
    lowerName.endsWith('.txt') ||
    lowerMime === 'application/json' ||
    lowerMime.includes('+json') ||
    lowerMime.startsWith('text/plain')
  ) {
    return 'text/plain';
  }

  return rawMimeType || 'application/octet-stream';
}

export function buildWikiMediaMarkup(downloadUrl: string, caption?: string): string {
  const cleanUrl = (downloadUrl || '').trim();
  const cleanCaption = (caption || '').replace(/[\[\]|]/g, '').trim();
  if (!cleanUrl) return '';
  return cleanCaption
    ? `[[Arquivo:${cleanUrl}|thumb|${cleanCaption}]]`
    : `[[Arquivo:${cleanUrl}|thumb]]`;
}

export function translateFirebaseStorageBlazeError(err: unknown): {
  isBlazeOrBillingError: boolean;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as any).code) : '';
  const combined = `${code} ${raw}`.toLowerCase();

  if (
    combined.includes('blaze') ||
    combined.includes('billing') ||
    combined.includes('bucket-not-found') ||
    combined.includes('storage/unknown') ||
    combined.includes('storage/unauthorized') ||
    combined.includes('payment') ||
    combined.includes('402') ||
    combined.includes('403')
  ) {
    return {
      isBlazeOrBillingError: true,
      message:
        'Upload bloqueado pelo Firebase Cloud Storage: o administrador da conta precisa ativar o plano Firebase Blaze (Pay-as-you-go) e provisionar o bucket de Storage no Console do Firebase.',
    };
  }

  return {
    isBlazeOrBillingError: false,
    message: raw || 'Falha ao enviar arquivo para o Firebase Cloud Storage.',
  };
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  ExternalLink,
  FileText,
  Flame,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { UploadedWikiFile, UserSession } from '../types';
import { useExtensions } from '../context/ExtensionsContext';
import { auth, hasBureaucratPrivileges, loginWithGoogle } from '../firebase';
import {
  FILE_UPLOAD_EXTENSION_CODE,
  fileUploadExtension,
  getFileUploadConfig,
} from '../extensions/fileUploadExtension';
import {
  deleteUploadedWikiFile,
  fetchUploadedFilesFromFirestore,
  subscribeUploadedFilesFromFirestore,
  uploadWikiFileToFirebaseStorage,
} from '../services/fileUploadService';
import { getReadableFileClassification } from '../services/firestoreExplorerService';

interface FileUploadPanelProps {
  currentUser?: UserSession | null;
  onInsertWikitext?: (snippet: string) => void;
  onClose?: () => void;
  mode?: 'page' | 'modal';
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FileUploadPanel: React.FC<FileUploadPanelProps> = ({
  currentUser,
  onInsertWikitext,
  onClose,
  mode = 'page',
}) => {
  const {
    extensions,
    fileUploadConfig: rawFileUploadConfig,
    getExtension,
    saveExtension,
    isExtensionEnabled,
  } = useExtensions();

  const fileUploadConfig = rawFileUploadConfig || getFileUploadConfig(extensions);
  const isEnabled = isExtensionEnabled ? isExtensionEnabled('FileUpload', true) : true;
  const isBureaucratOrAdmin = hasBureaucratPrivileges(currentUser, auth.currentUser?.email);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isEnablingBlazeFlag, setIsEnablingBlazeFlag] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedWikiFile[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoadingList(true);
    fetchUploadedFilesFromFirestore()
      .then(list => {
        if (mounted) {
          setUploadedFiles(list);
          setLoadingList(false);
        }
      })
      .catch(() => {
        if (mounted) setLoadingList(false);
      });

    const unsub = subscribeUploadedFilesFromFirestore(
      live => {
        if (mounted) {
          setUploadedFiles(live);
          setLoadingList(false);
        }
      },
      () => {
        if (mounted) setLoadingList(false);
      }
    );

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return uploadedFiles;
    return uploadedFiles.filter(
      f =>
        f.originalName.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        (f.caption && f.caption.toLowerCase().includes(q)) ||
        f.uploaderName.toLowerCase().includes(q)
    );
  }, [uploadedFiles, searchQuery]);

  const handleConfirmBlazePlan = async () => {
    if (!isBureaucratOrAdmin || !auth.currentUser) {
      setStatusError(
        'Apenas administradores ou burocratas autenticados via Google podem confirmar a ativação do plano Blaze.'
      );
      return;
    }

    setIsEnablingBlazeFlag(true);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const baseExt = getExtension('FileUpload') || fileUploadExtension;
      const nextConfig = baseExt.config.map(param =>
        param.key === '$wgFirebaseBlazePlanEnabled'
          ? { ...param, value: true }
          : param
      );
      await saveExtension({
        ...baseExt,
        enabled: true,
        config: nextConfig,
        lastUpdated: new Date().toISOString().split('T')[0],
      });
      setStatusSuccess(
        'Plano Firebase Blaze confirmado nas configurações da extensão 5.0.0.XL.1! Agora você pode enviar arquivos para o Cloud Storage.'
      );
    } catch (err: any) {
      setStatusError(err?.message || 'Erro ao atualizar configuração da extensão no Firestore.');
    } finally {
      setIsEnablingBlazeFlag(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setStatusError('Selecione um arquivo antes de iniciar o envio.');
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setStatusError(null);
    setStatusSuccess(null);

    try {
      const uploaded = await uploadWikiFileToFirebaseStorage(selectedFile, {
        caption,
        currentUser,
        config: fileUploadConfig,
        onProgress: pct => setUploadProgress(pct),
      });

      setStatusSuccess(
        `Arquivo "${uploaded.originalName}" enviado com sucesso para o Firebase Storage.`
      );
      setSelectedFile(null);
      setCaption('');
      setUploadProgress(100);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setUploadedFiles(prev => [uploaded, ...prev.filter(item => item.id !== uploaded.id)]);
    } catch (err: any) {
      setStatusError(err?.message || 'Falha ao enviar arquivo.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteFile = async (item: UploadedWikiFile) => {
    setStatusError(null);
    try {
      await deleteUploadedWikiFile(item, fileUploadConfig.storageBucket);
      setUploadedFiles(prev => prev.filter(f => f.id !== item.id));
    } catch (err: any) {
      setStatusError(err?.message || 'Não foi possível remover este arquivo.');
    }
  };

  const handleCopySnippet = async (item: UploadedWikiFile) => {
    try {
      await navigator.clipboard.writeText(item.wikitextSnippet);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(prev => (prev === item.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      data-testid="file-upload-panel"
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xs ${
        mode === 'modal' ? 'p-5 max-h-[88vh] overflow-y-auto' : 'p-5 sm:p-6'
      } space-y-5`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CloudUpload className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Especial:EnviarArquivo (Upload de Mídia)
            </h2>
            <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
              {FILE_UPLOAD_EXTENSION_CODE}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Envio de imagens, documentos PDF e mídias via Firebase Cloud Storage (<code className="font-mono">{fileUploadConfig.storageBucket}</code>) com inserção direta em artigos via <code>[[Arquivo:...]]</code>.
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel de upload"
            className="p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Firebase Blaze Plan Requirement Banner */}
      <div
        data-testid="blaze-plan-requirement-banner"
        className={`rounded-lg border p-4 text-xs space-y-3 ${
          fileUploadConfig.blazePlanEnabled
            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-200'
            : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {fileUploadConfig.blazePlanEnabled ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold">
                {fileUploadConfig.blazePlanEnabled
                  ? 'Plano Firebase Blaze ativo — Firebase Cloud Storage liberado'
                  : 'Requisito Administrativo: Plano Firebase Blaze Obrigatório (5.0.0.XL.1)'}
              </div>
              <p className="leading-relaxed opacity-90">
                {fileUploadConfig.blazePlanEnabled
                  ? `O administrador confirmou a habilitação do plano Blaze (Pay-as-you-go) para o bucket ${fileUploadConfig.storageBucket}.`
                  : `O Firebase Cloud Storage exige que o administrador da conta habilite o plano Firebase Blaze (Pay-as-you-go) no Console do Firebase antes de realizar uploads no bucket ${fileUploadConfig.storageBucket}.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={fileUploadConfig.blazeUpgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Console Firebase (Blaze)</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            {!fileUploadConfig.blazePlanEnabled && isBureaucratOrAdmin && (
              <button
                type="button"
                onClick={handleConfirmBlazePlan}
                disabled={isEnablingBlazeFlag}
                data-testid="confirm-blaze-plan-btn"
                className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isEnablingBlazeFlag ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>Já ativei o Plano Blaze · Liberar Uploads</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {!isEnabled && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            A extensão <strong>FileUpload (5.0.0.XL.1)</strong> está desativada no Gerenciador de Extensões.
          </span>
        </div>
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleUploadSubmit}
        className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/70 dark:bg-slate-800/30 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6 space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Selecionar arquivo (máx. {fileUploadConfig.maxUploadSizeMB} MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              data-testid="file-upload-input"
              accept={fileUploadConfig.allowedExtensions.map(ext => `.${ext}`).join(',')}
              disabled={!isEnabled || !fileUploadConfig.blazePlanEnabled || isUploading}
              onChange={e => {
                setStatusError(null);
                setStatusSuccess(null);
                setSelectedFile(e.target.files?.[0] || null);
              }}
              className="block w-full text-xs text-slate-700 dark:text-slate-200 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-slate-300 dark:file:border-slate-700 file:bg-white dark:file:bg-slate-800 file:text-xs file:font-semibold file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-100 disabled:opacity-50"
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Legenda / Descrição (opcional)
            </label>
            <input
              type="text"
              value={caption}
              onChange={e => setCaption(e.target.value)}
              placeholder="Ex.: Diagrama de arquitetura do servidor"
              disabled={!isEnabled || !fileUploadConfig.blazePlanEnabled || isUploading}
              className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 outline-none focus:border-blue-600 disabled:opacity-50"
            />
          </div>

          <div className="md:col-span-2">
            {!auth.currentUser ? (
              <button
                type="button"
                onClick={() => loginWithGoogle().catch(() => {})}
                className="w-full px-3 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded text-xs font-semibold cursor-pointer"
              >
                Entrar com Google
              </button>
            ) : (
              <button
                type="submit"
                data-testid="submit-file-upload-btn"
                disabled={
                  !isEnabled ||
                  !fileUploadConfig.blazePlanEnabled ||
                  !fileUploadConfig.enableUploads ||
                  !selectedFile ||
                  isUploading
                }
                className="w-full px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{uploadProgress}%</span>
                  </>
                ) : (
                  <>
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>Enviar</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Extensões aceitas: <span className="font-mono">{fileUploadConfig.allowedExtensions.join(', ')}</span>
          {selectedFile && (
            <span className="ml-2 text-slate-700 dark:text-slate-200 font-medium">
              · Selecionado: {selectedFile.name} ({formatBytes(selectedFile.size)})
            </span>
          )}
        </div>

        {statusError && (
          <div className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusError}</span>
          </div>
        )}

        {statusSuccess && (
          <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusSuccess}</span>
          </div>
        )}
      </form>

      {/* Uploaded Files Gallery / Catalog */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Arquivos Enviados ({uploadedFiles.length})
          </h3>
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Filtrar arquivos..."
            className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 outline-none focus:border-blue-500 w-52"
          />
        </div>

        {loadingList ? (
          <div className="py-8 text-center text-xs text-slate-400">Carregando repositório de arquivos...</div>
        ) : filteredFiles.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500 dark:text-slate-400">
            Nenhum arquivo enviado ainda. Após o administrador habilitar o plano Firebase Blaze, os uploads ficarão disponíveis aqui.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredFiles.map(item => {
              const isImage = item.mimeType.startsWith('image/');
              const readableClassification = getReadableFileClassification(
                item.originalName,
                item.mimeType
              );
              const isTextOrPdf =
                readableClassification === 'Arquivo texto' || item.mimeType.includes('pdf');
              const canDelete =
                isBureaucratOrAdmin ||
                (auth.currentUser && auth.currentUser.uid === item.uploaderUid);
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    {isImage ? (
                      <img
                        src={item.downloadUrl}
                        alt={item.caption || item.originalName}
                        className="w-16 h-16 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                        {isTextOrPdf ? (
                          <FileText className="w-6 h-6" />
                        ) : (
                          <ImageIcon className="w-6 h-6" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.originalName}
                      </div>
                      {item.caption && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                          {item.caption}
                        </div>
                      )}
                      <div className="text-[10px] font-mono text-slate-400">
                        {readableClassification} · {formatBytes(item.sizeBytes)} · Por {item.uploaderName}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      {onInsertWikitext && (
                        <button
                          type="button"
                          onClick={() => {
                            onInsertWikitext(item.wikitextSnippet);
                            onClose?.();
                          }}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Inserir no Artigo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopySnippet(item)}
                        className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded font-medium flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copiar [[Arquivo:...]]</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <a
                        href={item.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 text-slate-500 hover:text-blue-600"
                        title="Abrir arquivo original"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(item)}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Excluir arquivo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default FileUploadPanel;

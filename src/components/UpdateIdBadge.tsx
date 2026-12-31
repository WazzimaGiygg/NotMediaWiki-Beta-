import React, { useMemo, useState } from 'react';
import {
  X,
  FileText,
  ExternalLink,
  CheckCircle2,
  Eye,
  Activity,
  ArrowLeft,
} from 'lucide-react';
import {
  getWikiUpdateRecord,
  WIKI_UPDATES_REGISTRY,
  WIKI_UPDATE_SOURCE_PDFS,
  WikiUpdateGroup,
  WikiUpdateId,
  WikiUpdatePdfId,
  WikiUpdateSourcePdf,
} from '../data/updateRegistry';

function getSafeHttpsUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

interface UpdateIdBadgeProps {
  updateId: WikiUpdateId;
  className?: string;
  compact?: boolean;
  resource?: string;
  showResources?: boolean;
  onClick?: () => void;
}

/**
 * Selo de rastreabilidade do ID do Update com exibição opcional dos recursos
 * vinculados (GEW.19.C.132458.7EA & NMW.1E.C.134014.7EA).
 */
export const UpdateIdBadge: React.FC<UpdateIdBadgeProps> = ({
  updateId,
  className = '',
  compact = false,
  resource,
  showResources = false,
  onClick,
}) => {
  const record = getWikiUpdateRecord(updateId);
  const resourceSuffix = resource
    ? ` · Recurso: ${resource}`
    : showResources
      ? ` · Recursos: ${record.resources.join(', ')}`
      : '';
  const title = `${record.id} (${record.registeredAt}) — ${record.description}${resourceSuffix} · Origem: ${record.sourcePdfLabel}`;

  const classes = `inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-tight px-1.5 py-0.5 rounded border border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 whitespace-nowrap ${
    onClick ? 'cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors' : ''
  } ${className}`.trim();

  const innerContent = (
    <>
      {!compact && <span className="opacity-70">ID:</span>}
      <span>{record.id}</span>
      {resource && (
        <span className="text-[9px] font-normal text-emerald-700/90 dark:text-emerald-200/80 border-l border-emerald-300/70 dark:border-emerald-700/70 pl-1">
          {resource}
        </span>
      )}
      {!resource && showResources && record.resources.length > 0 && (
        <span className="text-[9px] font-normal text-emerald-700/90 dark:text-emerald-200/80 border-l border-emerald-300/70 dark:border-emerald-700/70 pl-1">
          {record.resources.length} rec.
        </span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        data-update-id={record.id}
        data-update-resource={resource || undefined}
        data-source-pdf={record.sourcePdf}
        className={classes}
      >
        {innerContent}
      </button>
    );
  }

  return (
    <span
      title={title}
      data-update-id={record.id}
      data-update-resource={resource || undefined}
      data-source-pdf={record.sourcePdf}
      className={classes}
    >
      {innerContent}
    </span>
  );
};

interface UpdatesReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenBackgroundLog?: () => void;
  initialPdfGroup?: WikiUpdateGroup;
  initialPdfId?: WikiUpdatePdfId;
}

/**
 * Modal de transparência e rastreabilidade dos IDs de Update (GEW + NMW),
 * exibindo os recursos vinculados ao ID (NMW.1E.C.134014.7EA) e o visualizador
 * integrado do PDF que deu origem a cada update (NMW.1E.C.134024.7EA).
 */
export const UpdatesReportModal: React.FC<UpdatesReportModalProps> = ({
  isOpen,
  onClose,
  onOpenBackgroundLog,
  initialPdfGroup,
  initialPdfId,
}) => {
  const [groupFilter, setGroupFilter] = useState<'ALL' | WikiUpdateGroup>('ALL');
  const [previewPdf, setPreviewPdf] = useState<WikiUpdateSourcePdf | null>(() => {
    if (initialPdfId) {
      return WIKI_UPDATE_SOURCE_PDFS.find(p => p.id === initialPdfId) || null;
    }
    if (!initialPdfGroup) return null;
    return WIKI_UPDATE_SOURCE_PDFS.find(p => p.group === initialPdfGroup) || null;
  });

  const filteredRecords = useMemo(() => {
    if (groupFilter === 'ALL') return WIKI_UPDATES_REGISTRY;
    return WIKI_UPDATES_REGISTRY.filter(r => r.group === groupFilter);
  }, [groupFilter]);

  const nmwCount = useMemo(
    () => WIKI_UPDATES_REGISTRY.filter(r => r.group === 'NMW').length,
    []
  );
  const gewCount = useMemo(
    () => WIKI_UPDATES_REGISTRY.filter(r => r.group === 'GEW').length,
    []
  );

  if (!isOpen) return null;

  const openPdfByUrl = (pdfUrl: string) => {
    const found = WIKI_UPDATE_SOURCE_PDFS.find(p => p.url === pdfUrl) || null;
    setPreviewPdf(found);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Relatório de Updates e IDs implementados"
      data-testid="updates-report-modal"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl font-sans">
        <header className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold truncate">
                  Central de Updates — IDs Implementados (NMW / GEW)
                </h2>
                <UpdateIdBadge updateId="NMW.1E.C.134024.7EA" compact />
                <UpdateIdBadge updateId="NMW.1E.C.134014.7EA" compact />
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                Rastreabilidade oficial · {WIKI_UPDATES_REGISTRY.length} registros publicados ({nmwCount} NMW · {gewCount} GEW)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onOpenBackgroundLog && (
              <button
                type="button"
                onClick={onOpenBackgroundLog}
                className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Log de Fundo</span>
              </button>
            )}
            {WIKI_UPDATE_SOURCE_PDFS.map(pdf => (
              <button
                key={pdf.id}
                type="button"
                onClick={() => setPreviewPdf(pdf)}
                data-testid={`open-source-pdf-${pdf.id.toLowerCase()}`}
                className={`px-2.5 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  previewPdf?.id === pdf.id
                    ? 'bg-emerald-700 border-emerald-500 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-emerald-300'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>{pdf.buttonLabel}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar relatório de updates"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Visualizador embutido do PDF de origem (NMW.1E.C.134024.7EA) */}
        {previewPdf ? (
          <div className="flex flex-col flex-1 min-h-0" data-testid="updates-pdf-viewer">
            <div className="px-4 py-2 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setPreviewPdf(null)}
                  className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar à tabela</span>
                </button>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{previewPdf.title}</div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {previewPdf.fileName} · {previewPdf.period}
                  </div>
                </div>
              </div>
              <a
                href={previewPdf.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <span>Abrir arquivo PDF</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex-1 min-h-[420px] bg-slate-200 dark:bg-slate-950">
              <iframe
                src={previewPdf.url}
                title={previewPdf.title}
                className="w-full h-full min-h-[420px] border-0"
              />
            </div>
          </div>
        ) : (
          <div className="p-4 overflow-y-auto flex-1 space-y-3">
            {/* Abas de filtro por PDF/Projeto */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setGroupFilter('ALL')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                    groupFilter === 'ALL'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Todos ({WIKI_UPDATES_REGISTRY.length})
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('NMW')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                    groupFilter === 'NMW'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  NotMediaWiki / NMW ({nmwCount})
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('GEW')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border cursor-pointer ${
                    groupFilter === 'GEW'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  GEW ({gewCount})
                </button>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Clique em &ldquo;Ver PDF de origem&rdquo; para abrir o relatório que originou o update.
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-emerald-800 text-white">
                    <th className="py-2.5 px-3 font-semibold">ID Update</th>
                    <th className="py-2.5 px-3 font-semibold">Descrição e Recursos Vinculados</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">PDF de Origem</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Registrado em</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredRecords.map(rec => (
                    <tr
                      key={rec.id}
                      className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top"
                    >
                      <td className="py-3 px-3 whitespace-nowrap">
                        <UpdateIdBadge updateId={rec.id} compact />
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                          {rec.project}
                        </div>
                      </td>
                      <td className="py-3 px-3 space-y-2">
                        <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                          {rec.description}
                        </p>
                        {(() => {
                          const safeRefUrl = getSafeHttpsUrl(rec.referenceUrl);
                          if (!safeRefUrl) return null;
                          return (
                            <a
                              href={safeRefUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-[10px] font-mono text-emerald-700 dark:text-emerald-300"
                            >
                              <span>Repositório de referência</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          );
                        })()}
                        {/* Exibe cada recurso pareado explicitamente com seu ID Update (NMW.1E.C.134014.7EA) */}
                        <div className="space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Recursos vinculados ({rec.resources.length})
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {rec.resources.map(resPath => (
                              <span
                                key={`${rec.id}:${resPath}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-slate-700 dark:text-slate-200"
                              >
                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                  {rec.id}
                                </span>
                                <span className="opacity-40">→</span>
                                <span>{resPath}</span>
                              </span>
                            ))}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            onClick={() => openPdfByUrl(rec.sourcePdf)}
                            className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Ver PDF de origem</span>
                          </button>
                          <a
                            href={rec.sourcePdf}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-mono text-slate-500 hover:text-emerald-600 dark:text-slate-400 inline-flex items-center gap-0.5"
                          >
                            <span>{rec.sourcePdfLabel}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {rec.registeredAt}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

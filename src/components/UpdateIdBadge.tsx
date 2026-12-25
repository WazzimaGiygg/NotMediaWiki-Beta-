import React from 'react';
import { X, FileText, ExternalLink, CheckCircle2 } from 'lucide-react';
import {
  getWikiUpdateRecord,
  WIKI_UPDATES_REGISTRY,
  WIKI_UPDATES_SOURCE_PDF,
  WikiUpdateId,
} from '../data/updateRegistry';

interface UpdateIdBadgeProps {
  updateId: WikiUpdateId;
  className?: string;
  compact?: boolean;
  onClick?: () => void;
}

/**
 * Selo discreto de rastreabilidade do ID do Update (GEW.19.C.132458.7EA).
 */
export const UpdateIdBadge: React.FC<UpdateIdBadgeProps> = ({
  updateId,
  className = '',
  compact = false,
  onClick,
}) => {
  const record = getWikiUpdateRecord(updateId);
  const title = `${record.id} (${record.registeredAt}) — ${record.description}`;

  const classes = `inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-tight px-1.5 py-0.5 rounded border border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 whitespace-nowrap ${
    onClick ? 'cursor-pointer hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors' : ''
  } ${className}`.trim();

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        data-update-id={record.id}
        className={classes}
      >
        {!compact && <span className="opacity-70">ID:</span>}
        <span>{record.id}</span>
      </button>
    );
  }

  return (
    <span title={title} data-update-id={record.id} className={classes}>
      {!compact && <span className="opacity-70">ID:</span>}
      <span>{record.id}</span>
    </span>
  );
};

interface UpdatesReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Modal de transparência e rastreabilidade dos IDs de Update implementados (GEW.19.C.132458.7EA).
 */
export const UpdatesReportModal: React.FC<UpdatesReportModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Relatório de Updates e IDs implementados"
      data-testid="updates-report-modal"
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl font-sans">
        <header className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">
                Central de Updates — IDs Implementados (GEW)
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Rastreabilidade oficial · Período 25/12/2026 · {WIKI_UPDATES_REGISTRY.length} registros publicados
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={WIKI_UPDATES_SOURCE_PDF}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-emerald-300 inline-flex items-center gap-1"
            >
              <span>Abrir PDF</span>
              <ExternalLink className="w-3 h-3" />
            </a>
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

        <div className="p-4 overflow-y-auto flex-1">
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-emerald-800 text-white">
                  <th className="py-2.5 px-3 font-semibold">ID Update</th>
                  <th className="py-2.5 px-3 font-semibold">Descrição</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Registrado em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {WIKI_UPDATES_REGISTRY.map(rec => (
                  <tr
                    key={rec.id}
                    className="bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top"
                  >
                    <td className="py-3 px-3 whitespace-nowrap">
                      <UpdateIdBadge updateId={rec.id} compact />
                    </td>
                    <td className="py-3 px-3 space-y-1.5">
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                        {rec.description}
                      </p>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        Recursos: {rec.resources.join(', ')}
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
      </div>
    </div>
  );
};

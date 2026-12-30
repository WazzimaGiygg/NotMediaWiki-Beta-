import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BackgroundLogEntry,
  BackgroundLogLevel,
  clearBackgroundLogs,
  downloadBackgroundLogsAsTxt,
  getBackgroundLogSessionMeta,
  getBackgroundLogs,
  logBackgroundEvent,
  subscribeBackgroundLogs,
} from '../services/backgroundLogService';
import { UpdateIdBadge } from './UpdateIdBadge';

interface BackgroundLogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LEVEL_STYLES: Record<BackgroundLogLevel, string> = {
  info: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  action: 'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  navigation: 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  network: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  warn: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  error: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
};

const LEVEL_LABELS: Record<BackgroundLogLevel, string> = {
  info: 'Info',
  action: 'Ação',
  navigation: 'Navegação',
  network: 'Rede',
  warn: 'Aviso',
  error: 'Erro',
};

function formatDateTimePtBr(iso: string): string {
  try {
    const d = new Date(iso);
    const pad = (n: number, len = 2) => String(n).padStart(len, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  } catch {
    return iso;
  }
}

/**
 * Modal completo para inspeção e download (.txt) do log de fundo em tempo real.
 * Updates: NMW.1E.C.1339.7EA & NMW.1E.C.1340.7EA
 */
export const BackgroundLogModal: React.FC<BackgroundLogModalProps> = ({ isOpen, onClose }) => {
  const [entries, setEntries] = useState<BackgroundLogEntry[]>(() => getBackgroundLogs());
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | BackgroundLogLevel>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    setEntries(getBackgroundLogs());
    logBackgroundEvent({
      level: 'action',
      category: 'log',
      action: 'abrir_visualizador',
      message: 'Usuário abriu o visualizador completo do log de fundo.',
    });
    const unsub = subscribeBackgroundLogs(next => {
      setEntries(next);
    });
    return () => unsub();
  }, [isOpen]);

  const sessionMeta = useMemo(() => getBackgroundLogSessionMeta(), [entries.length, isOpen]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    entries.forEach(e => set.add(e.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...entries]
      .reverse()
      .filter(entry => {
        if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
        if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
        if (!q) return true;
        const detailsStr = entry.details ? JSON.stringify(entry.details).toLowerCase() : '';
        return (
          entry.message.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q) ||
          entry.action.toLowerCase().includes(q) ||
          entry.route.toLowerCase().includes(q) ||
          detailsStr.includes(q)
        );
      });
  }, [entries, search, levelFilter, categoryFilter]);

  const counts = useMemo(() => {
    let errors = 0;
    let warns = 0;
    for (const e of entries) {
      if (e.level === 'error') errors += 1;
      if (e.level === 'warn') warns += 1;
    }
    return { total: entries.length, errors, warns };
  }, [entries]);

  if (!isOpen) return null;

  const toggleExpanded = (id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDownloadTxt = () => {
    const targetEntries = filteredEntries.slice().reverse();
    const filename = downloadBackgroundLogsAsTxt(
      targetEntries.length > 0 ? targetEntries : entries
    );
    setDownloadedFile(filename);
    logBackgroundEvent({
      level: 'action',
      category: 'log',
      action: 'download_txt',
      message: `Log de fundo exportado em ${filename} (${targetEntries.length} registros).`,
      details: { filename, count: targetEntries.length, filterLevel: levelFilter, filterCategory: categoryFilter },
    });
    setTimeout(() => setDownloadedFile(null), 4000);
  };

  const handleCopyEntry = async (entry: BackgroundLogEntry) => {
    const payload = JSON.stringify(entry, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard indisponível no ambiente atual
    }
  };

  const handleClear = () => {
    clearBackgroundLogs();
    setExpandedIds(new Set());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Log de fundo de atividades e informações completas"
      data-testid="background-log-modal"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl font-sans">
        <header className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Activity className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold truncate">
                  Log de Fundo — Registro Completo de Atividades
                </h2>
                <UpdateIdBadge updateId="NMW.1E.C.1339.7EA" compact resource="BackgroundLogModal" />
                <UpdateIdBadge updateId="NMW.1E.C.1340.7EA" compact resource="downloadTxt" />
              </div>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">
                Sessão {sessionMeta.sessionId} · {counts.total} registros · {counts.warns} avisos · {counts.errors} erros
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEntries(getBackgroundLogs())}
              aria-label="Atualizar registros do log"
              className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTxt}
              data-testid="background-log-download-txt-btn"
              className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar TXT</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              aria-label="Limpar log de fundo"
              title="Limpar registros atuais"
              className="px-2.5 py-1.5 rounded bg-rose-700/80 hover:bg-rose-600 text-[11px] font-medium text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Limpar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar log de fundo"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Informações de sessão e filtros */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono text-slate-600 dark:text-slate-400">
            <span>Início: {formatDateTimePtBr(sessionMeta.startedAt)}</span>
            <span>Idioma: {sessionMeta.language}</span>
            <span>Tela: {sessionMeta.viewport}</span>
            <span>Rede: {sessionMeta.online ? 'Online' : 'Offline'}</span>
            {downloadedFile && (
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                Arquivo baixado: {downloadedFile}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Buscar por ação, rota, mensagem ou detalhes..."
                aria-label="Filtrar log de fundo"
                className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <select
              value={levelFilter}
              onChange={e => setLevelFilter(e.target.value as 'all' | BackgroundLogLevel)}
              aria-label="Filtrar por nível"
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="all">Todos os níveis</option>
              <option value="info">Info</option>
              <option value="action">Ação</option>
              <option value="navigation">Navegação</option>
              <option value="network">Rede</option>
              <option value="warn">Aviso</option>
              <option value="error">Erro</option>
            </select>

            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoria"
              className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            >
              <option value="all">Todas as categorias</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {filteredEntries.length} exibidos
            </span>
          </div>
        </div>

        {/* Lista completa expansível */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {filteredEntries.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400">
              Nenhum registro corresponde aos filtros selecionados.
            </div>
          ) : (
            filteredEntries.map(entry => {
              const isExpanded = expandedIds.has(entry.id);
              return (
                <div
                  key={entry.id}
                  className="px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleExpanded(entry.id)}
                      className="flex-1 min-w-0 flex items-start gap-2 text-left cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] text-slate-400">
                            #{String(entry.seq).padStart(4, '0')}
                          </span>
                          <span
                            className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${LEVEL_STYLES[entry.level]}`}
                          >
                            {LEVEL_LABELS[entry.level]}
                          </span>
                          <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                            {entry.category} :: {entry.action}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {formatDateTimePtBr(entry.timestamp)} (+{entry.elapsedMs}ms)
                          </span>
                        </div>
                        <p className="text-slate-800 dark:text-slate-100 break-words leading-snug">
                          {entry.message}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyEntry(entry)}
                      aria-label="Copiar registro completo"
                      title="Copiar registro completo em JSON"
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 shrink-0 cursor-pointer"
                    >
                      {copiedId === entry.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-2 ml-5 p-2.5 rounded-md bg-slate-900 text-slate-100 font-mono text-[10px] overflow-x-auto space-y-1.5">
                      <div className="text-emerald-300">Rota: {entry.route}</div>
                      <pre className="whitespace-pre-wrap break-words leading-relaxed">
                        {JSON.stringify(entry, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

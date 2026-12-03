import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { GitCompare, Loader2, AlertCircle, ArrowRight, X } from 'lucide-react';
import { api } from '../api';
import { buildArticleDiffHash, parseDiffLookupInput } from '../utils/diffLinks';

export interface DiffLookupInputProps {
  variant?: 'compact' | 'panel';
  activeArticleSlug?: string;
  onOpenDiff?: (slug: string, revId?: string, oldRevId?: string) => void;
  onResolved?: () => void;
  onClose?: () => void;
  inputTestId?: string;
  submitTestId?: string;
  autoFocus?: boolean;
  className?: string;
}

export const DiffLookupInput: React.FC<DiffLookupInputProps> = ({
  variant = 'panel',
  activeArticleSlug,
  onOpenDiff,
  onResolved,
  onClose,
  inputTestId,
  submitTestId,
  autoFocus = false,
  className = '',
}) => {
  const [rawInput, setRawInput] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const helperId = useId();

  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const parsedPreview = useMemo(() => {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;
    return parseDiffLookupInput(trimmed, activeArticleSlug, { allowBareToken: true });
  }, [rawInput, activeArticleSlug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setErrorMsg('Informe um ID de revisão ou link de diff para carregar a comparação.');
      return;
    }

    setIsValidating(true);
    setErrorMsg(null);
    try {
      const resolution = await api.resolveDiffLookup(trimmed, activeArticleSlug, {
        allowBareToken: true,
      });
      if (!resolution.valid || !resolution.slug || !resolution.diffRevId) {
        setErrorMsg(
          resolution.error || 'ID de revisão ou link de diff inválido ou não encontrado.'
        );
        return;
      }

      if (onOpenDiff) {
        onOpenDiff(resolution.slug, resolution.diffRevId, resolution.oldRevId);
      } else {
        window.location.hash = buildArticleDiffHash(
          resolution.slug,
          resolution.diffRevId,
          resolution.oldRevId
        );
      }
      setRawInput('');
      setErrorMsg(null);
      onResolved?.();
    } catch {
      setErrorMsg('Falha ao verificar o ID de revisão. Tente novamente.');
    } finally {
      setIsValidating(false);
    }
  };

  if (variant === 'compact') {
    return (
      <div
        className={`w-full sm:w-96 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-3.5 text-xs space-y-2.5 ${className}`}
        role="dialog"
        aria-label="Pesquisar por ID de revisão ou link de diff"
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose?.();
          }
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GitCompare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div>
              <label
                htmlFor={inputId}
                className="font-bold text-slate-900 dark:text-slate-100 block"
              >
                Ir para Revisão ou Diff
              </label>
              <p id={helperId} className="text-[11px] text-slate-500 dark:text-slate-400">
                Cole um ID (ex.: <span className="font-mono tabular-nums">rev-101</span>) ou link de diff.
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar pesquisa de diff"
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={rawInput}
            onChange={e => {
              setRawInput(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            aria-describedby={helperId}
            data-testid={inputTestId || 'header-diff-lookup-input'}
            placeholder="rev-101 ou #/history/Artigo?diff=..."
            className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={isValidating}
            data-testid={submitTestId || 'header-diff-lookup-submit'}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            {isValidating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <>
                <span>Abrir Diff</span>
                <ArrowRight className="w-3 h-3" />
              </>
            )}
          </button>
        </form>

        {parsedPreview && !errorMsg && (
          <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded px-2 py-1 truncate">
            Alvo: <strong className="text-blue-700 dark:text-blue-400">{parsedPreview.diffRevId}</strong>
            {parsedPreview.oldRevId ? ` ← ${parsedPreview.oldRevId}` : ''}
            {parsedPreview.slug ? ` · ${parsedPreview.slug.replace(/_/g, ' ')}` : ''}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-[11px] flex items-start gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Consulta direta por ID de revisão ou link de diff"
      data-testid="search-diff-lookup-panel"
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-2.5 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <label
          htmlFor={inputId}
          className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
        >
          <GitCompare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Consulta Direta por ID de Revisão ou Link de Diff</span>
        </label>
        <span id={helperId} className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
          Aceita IDs (<span className="font-mono tabular-nums">rev-101</span>), rotas{' '}
          <span className="font-mono">#/history/...?diff=...</span> ou{' '}
          <span className="font-mono">Especial:Diff/...</span>
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <GitCompare className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={rawInput}
            onChange={e => {
              setRawInput(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            aria-describedby={helperId}
            data-testid={inputTestId || 'search-diff-lookup-input'}
            placeholder="Digite um ID de revisão (ex.: rev-101) ou cole um link de diff..."
            className="w-full bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
          />
        </div>
        <button
          type="submit"
          disabled={isValidating}
          data-testid={submitTestId || 'search-diff-lookup-submit'}
          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-50"
        >
          {isValidating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Verificando...</span>
            </>
          ) : (
            <>
              <GitCompare className="w-3.5 h-3.5" />
              <span>Carregar Comparação (Diff)</span>
            </>
          )}
        </button>
      </form>

      {parsedPreview && !errorMsg && (
        <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <span>Revisão identificada:</span>
          <strong className="text-blue-700 dark:text-blue-400">{parsedPreview.diffRevId}</strong>
          {parsedPreview.oldRevId && <span>vs {parsedPreview.oldRevId}</span>}
          {parsedPreview.slug && (
            <span className="text-slate-500 dark:text-slate-400">
              · {parsedPreview.slug.replace(/_/g, ' ')}
            </span>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </section>
  );
};

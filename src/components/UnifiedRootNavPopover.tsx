import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Home,
  Layers,
  Settings,
  Shield,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import {
  UNIFIED_EXPLORER_HASH,
  UNIFIED_ROOT_LABEL,
  UnifiedRootNavEntry,
  UnifiedRootNavId,
  getUnifiedRootNavEntries,
  navigateToUnifiedRootEntry,
} from '../services/unifiedRootExplorerCatalog';

const NAV_ICON_MAP: Record<
  UnifiedRootNavId,
  React.ComponentType<{ className?: string }>
> = {
  home: Home,
  reader: FileText,
  recent_changes: Clock,
  special: Layers,
  directory: Users,
  bureaucrats: Shield,
  editor: Edit3,
  promo_video: Video,
  import: Upload,
  dev_admin: Settings,
};

export interface UnifiedRootNavButtonProps {
  className?: string;
  onSelectLocalRoot?: () => void;
  localRootLabel?: string;
  onNavigateView?: (viewId: UnifiedRootNavId) => void;
  includeAdminLinks?: boolean;
}

export const UnifiedRootNavButton: React.FC<UnifiedRootNavButtonProps> = ({
  className,
  onSelectLocalRoot,
  localRootLabel = 'Ir para a pasta raiz deste navegador',
  onNavigateView,
  includeAdminLinks = true,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const entries = getUnifiedRootNavEntries({
    isAdminOrBureaucrat: includeAdminLinks,
  });

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleOpenEntry = (entry: UnifiedRootNavEntry) => {
    setOpen(false);
    navigateToUnifiedRootEntry(entry, onNavigateView);
  };

  return (
    <div ref={containerRef} className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        data-testid="unified-root-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        title="Diretório raiz unificado — ir para páginas da navegação"
        onClick={() => setOpen(prev => !prev)}
        className={
          className ||
          'flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-medium whitespace-nowrap shrink-0 cursor-pointer'
        }
      >
        <HardDrive className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
        <span>{UNIFIED_ROOT_LABEL}</span>
      </button>

      {open && (
        <div
          role="menu"
          data-testid="unified-root-menu"
          aria-label="Diretório raiz unificado — links de navegação"
          className="absolute left-0 top-full mt-1.5 z-50 w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1.5 text-xs"
        >
          <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
            Diretório Raiz (/) · Navegação
          </div>

          {onSelectLocalRoot && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSelectLocalRoot();
              }}
              className="w-full px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">{localRootLabel}</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            data-testid="unified-root-open-explorer"
            onClick={() => {
              setOpen(false);
              if (typeof window !== 'undefined') {
                window.location.hash = UNIFIED_EXPLORER_HASH;
              }
            }}
            className="w-full px-3 py-1.5 text-left text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-medium flex items-center gap-2 cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Abrir Navegador Unificado (/)</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <div className="max-h-72 overflow-y-auto">
            {entries.map(entry => {
              const Icon = NAV_ICON_MAP[entry.id] || ExternalLink;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="menuitem"
                  data-testid={`unified-root-link-${entry.id}`}
                  onClick={() => handleOpenEntry(entry)}
                  className="w-full px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span className="truncate flex-1">{entry.label}</span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {entry.hash.replace('#', '')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default UnifiedRootNavButton;

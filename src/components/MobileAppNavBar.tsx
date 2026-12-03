import React from 'react';
import { Home, BookOpen, Search, Shuffle, Smartphone } from 'lucide-react';
import { AppDeviceMode } from '../hooks/usePWAInstall';

interface MobileAppNavBarProps {
  currentView: string;
  deviceMode: AppDeviceMode;
  onSelectHome: () => void;
  onSelectReader: () => void;
  onFocusSearch?: () => void;
  onRandomArticle: () => void;
  onOpenAppOptions: () => void;
}

export const MobileAppNavBar: React.FC<MobileAppNavBarProps> = ({
  currentView,
  deviceMode,
  onSelectHome,
  onSelectReader,
  onFocusSearch,
  onRandomArticle,
  onOpenAppOptions,
}) => {
  if (deviceMode === 'tv') return null;

  // Show permanently when Mobile App mode is explicitly selected, or on <768px viewports unless locked to desktop
  const visibilityClass =
    deviceMode === 'mobile'
      ? 'flex'
      : deviceMode === 'desktop'
        ? 'hidden'
        : 'flex md:hidden';

  const handleSearchClick = () => {
    if (onFocusSearch) {
      onFocusSearch();
      return;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <nav
      data-testid="mobile-app-bottom-nav"
      aria-label="Navegação do Aplicativo Mobile"
      className={`${visibilityClass} fixed bottom-0 left-0 right-0 z-40 min-h-[60px] h-auto pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 items-center justify-around px-1.5 shadow-lg no-print print:hidden`}
    >
      <button
        type="button"
        onClick={onSelectHome}
        className={`flex-1 max-w-[84px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 transition-all active:scale-95 cursor-pointer ${
          currentView === 'home'
            ? 'bg-blue-50/90 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <Home className="w-5 h-5" />
        <span className="text-[10px] leading-none">Início</span>
      </button>

      <button
        type="button"
        onClick={onSelectReader}
        className={`flex-1 max-w-[84px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 transition-all active:scale-95 cursor-pointer ${
          currentView === 'reader'
            ? 'bg-blue-50/90 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <BookOpen className="w-5 h-5" />
        <span className="text-[10px] leading-none">Artigo</span>
      </button>

      <button
        type="button"
        onClick={handleSearchClick}
        className={`flex-1 max-w-[84px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 transition-all active:scale-95 cursor-pointer ${
          currentView === 'search'
            ? 'bg-blue-50/90 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <Search className="w-5 h-5" />
        <span className="text-[10px] leading-none">Buscar</span>
      </button>

      <button
        type="button"
        onClick={onRandomArticle}
        className="flex-1 max-w-[84px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-all active:scale-95 cursor-pointer"
      >
        <Shuffle className="w-5 h-5" />
        <span className="text-[10px] leading-none">Aleatória</span>
      </button>

      <button
        type="button"
        onClick={onOpenAppOptions}
        className={`flex-1 max-w-[84px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 transition-all active:scale-95 cursor-pointer ${
          deviceMode === 'mobile'
            ? 'bg-indigo-50/90 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
        }`}
      >
        <Smartphone className="w-5 h-5" />
        <span className="text-[10px] leading-none">App</span>
      </button>
    </nav>
  );
};

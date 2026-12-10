import React, { useMemo, useState } from 'react';
import { Palette, X, Check, Lock, RotateCcw, Sparkles, Sun, Moon, Monitor, Globe } from 'lucide-react';
import { useExtensions } from '../context/ExtensionsContext';

type ThemeFilterCategory = 'all' | 'wiki' | 'windows' | 'chrome';

export const ThemeSelectorModal: React.FC = () => {
  const {
    themeAppearanceConfig,
    activeTheme,
    setUserTheme,
    resetToDefaultTheme,
    isThemeSelectorOpen,
    closeThemeSelector,
    siteTitleConfig,
  } = useExtensions();

  const [categoryFilter, setCategoryFilter] = useState<ThemeFilterCategory>('all');

  const isWindowsTheme = (theme: { id: string; category?: string }) =>
    theme.category === 'windows' || theme.id.startsWith('windows-');

  const isChromeTheme = (theme: { id: string; category?: string }) =>
    theme.category === 'chrome' || theme.id.startsWith('chrome-');

  const counts = useMemo(() => {
    const all = themeAppearanceConfig.availableThemes.length;
    const windows = themeAppearanceConfig.availableThemes.filter(isWindowsTheme).length;
    const chrome = themeAppearanceConfig.availableThemes.filter(isChromeTheme).length;
    const wiki = all - windows - chrome;
    return { all, wiki, windows, chrome };
  }, [themeAppearanceConfig.availableThemes]);

  const filteredThemes = useMemo(() => {
    if (categoryFilter === 'windows') {
      return themeAppearanceConfig.availableThemes.filter(isWindowsTheme);
    }
    if (categoryFilter === 'chrome') {
      return themeAppearanceConfig.availableThemes.filter(isChromeTheme);
    }
    if (categoryFilter === 'wiki') {
      return themeAppearanceConfig.availableThemes.filter(
        t => !isWindowsTheme(t) && !isChromeTheme(t)
      );
    }
    return themeAppearanceConfig.availableThemes;
  }, [themeAppearanceConfig.availableThemes, categoryFilter]);

  if (!isThemeSelectorOpen) return null;

  const isLockedByBureaucrat =
    themeAppearanceConfig.extensionEnabled && !themeAppearanceConfig.allowUserThemeSwitch;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="theme-selector-modal-title"
      data-testid="theme-selector-modal"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-4xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <Palette className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="theme-selector-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Aparência &amp; Temas do {siteTitleConfig.siteTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Ativo: <strong>{activeTheme.name}</strong> · Padrão do burocrata:{' '}
                <span className="font-mono">{themeAppearanceConfig.defaultTheme.shortLabel}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeThemeSelector}
            aria-label="Fechar seletor de temas"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Evolution Info Banner */}
          <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-slate-800/70 border border-blue-200/80 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Catálogo evolutivo de temas do Wiki-site
              </p>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Escolha uma das aparências disponíveis abaixo, incluindo toda a linha histórica de sistemas operacionais Windows e todas as gerações do navegador Google Chrome. Novos temas e skins são adicionados gradualmente conforme este Wiki-site é aprimorado.
              </p>
            </div>
          </div>

          {/* Bureaucrat Lock Notice */}
          {isLockedByBureaucrat && (
            <div
              data-testid="theme-switch-locked-notice"
              className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
            >
              <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Tema fixado pela administração (Burocrata)</p>
                <p className="text-amber-800/90 dark:text-amber-300/90 mt-0.5">
                  A troca livre de tema pelos leitores foi desativada em <code className="font-mono">$wgAllowUserThemeSwitch</code>. O Wiki-site exibe o tema padrão <strong>{themeAppearanceConfig.defaultTheme.name}</strong>.
                </p>
              </div>
            </div>
          )}

          {/* Category Filter Bar */}
          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200/80 dark:border-slate-700/80"
            role="tablist"
            aria-label="Filtrar temas por categoria"
          >
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'all'}
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                categoryFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Todos ({counts.all})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'wiki'}
              onClick={() => setCategoryFilter('wiki')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                categoryFilter === 'wiki'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Wiki &amp; Editoriais ({counts.wiki})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'windows'}
              onClick={() => setCategoryFilter('windows')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums ${
                categoryFilter === 'windows'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>Sistemas Windows ({counts.windows})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === 'chrome'}
              onClick={() => setCategoryFilter('chrome')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums ${
                categoryFilter === 'chrome'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Versões Chrome ({counts.chrome})</span>
            </button>
          </div>

          {/* Themes Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredThemes.map(theme => {
              const isActive = activeTheme.id === theme.id;
              const isDefault = themeAppearanceConfig.defaultThemeId === theme.id;

              return (
                <button
                  key={theme.id}
                  type="button"
                  data-testid={`theme-card-${theme.id}`}
                  disabled={isLockedByBureaucrat}
                  onClick={() => {
                    setUserTheme(theme.id);
                  }}
                  className={`text-left p-3.5 rounded-lg border transition-all flex flex-col justify-between gap-3 ${
                    isActive
                      ? 'border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/30 ring-1 ring-blue-600/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  } ${isLockedByBureaucrat ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="space-y-2.5 w-full">
                    {/* Swatch Preview Bar */}
                    <div
                      className="w-full h-14 rounded-md border overflow-hidden flex flex-col justify-between p-2"
                      style={{
                        backgroundColor: theme.preview.canvas,
                        borderColor: theme.preview.border,
                        color: theme.preview.text,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-[11px] font-bold tracking-tight px-1.5 py-0.5 rounded-xs"
                          style={{
                            backgroundColor: theme.preview.surface,
                            color: theme.preview.text,
                          }}
                        >
                          {theme.shortLabel}
                        </span>
                        <span
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded-xs border"
                          style={{
                            backgroundColor: theme.preview.surface,
                            borderColor: theme.preview.border,
                            color: theme.preview.text,
                          }}
                        >
                          {theme.colorScheme === 'dark' ? 'Escuro' : 'Claro'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-12 rounded-xs"
                          style={{ backgroundColor: theme.preview.accent }}
                        />
                        <span
                          className="h-1.5 flex-1 rounded-xs opacity-40"
                          style={{ backgroundColor: theme.preview.surface }}
                        />
                      </div>
                    </div>

                    {/* Title & Checkmark */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <span>{theme.name}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {theme.description}
                        </p>
                        {theme.parodyMetadata && (
                          <p className="text-[11px] text-rose-800 dark:text-rose-300 mt-1.5 leading-snug font-medium">
                            {theme.parodyMetadata.entries.map(e => e.title).join(' · ')}
                          </p>
                        )}
                      </div>
                      {isActive && (
                        <span
                          className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0"
                          aria-label="Tema ativo"
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Clean Footer Metadata Line */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400 w-full tabular-nums">
                    <span className="flex items-center gap-1 truncate">
                      {theme.colorScheme === 'dark' ? (
                        <Moon className="w-3 h-3 text-indigo-400 shrink-0" />
                      ) : (
                        <Sun className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                      {theme.releaseYear ? (
                        <>
                          <span>{theme.releaseYear}</span>
                          <span aria-hidden="true">·</span>
                        </>
                      ) : null}
                      <span>v{theme.addedInVersion}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{theme.author}</span>
                    </span>
                    {isDefault && (
                      <span className="text-blue-600 dark:text-blue-400 font-semibold whitespace-nowrap shrink-0">
                        Padrão do Wiki
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={isLockedByBureaucrat}
            onClick={resetToDefaultTheme}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Padrão ({themeAppearanceConfig.defaultTheme.shortLabel})</span>
          </button>

          <button
            type="button"
            onClick={closeThemeSelector}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
};

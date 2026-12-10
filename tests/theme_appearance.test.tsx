import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockGetDocs,
  mockSetDoc,
  mockDeleteDoc,
  mockOnSnapshot,
  mockCollection,
  mockDoc,
  mockGetAuth,
} = vi.hoisted(() => {
  const authState = { currentUser: null };
  return {
    mockGetDocs: vi.fn(async () => ({ forEach: () => {} })),
    mockSetDoc: vi.fn(),
    mockDeleteDoc: vi.fn(),
    mockOnSnapshot: vi.fn(() => vi.fn()),
    mockCollection: vi.fn((_db: unknown, col: string) => ({ col })),
    mockDoc: vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
    mockGetAuth: vi.fn(() => authState),
  };
});

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => ({
  getAuth: mockGetAuth,
  GoogleAuthProvider: vi.fn(function () {
    return { setCustomParameters: vi.fn() };
  }),
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(() => vi.fn()),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: mockCollection,
  doc: mockDoc,
  setDoc: mockSetDoc,
  deleteDoc: mockDeleteDoc,
  getDocs: mockGetDocs,
  getDoc: vi.fn(),
  getDocFromServer: vi.fn(),
  onSnapshot: mockOnSnapshot,
  query: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
}));

import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import { mergeExtensionsWithDefaults } from '../src/firebase';
import {
  WIKI_THEMES_REGISTRY,
  getAvailableWikiThemes,
  resolveWikiTheme,
} from '../src/themes/themeRegistry';
import {
  getThemeAppearanceConfig,
  themeAppearanceExtension,
} from '../src/extensions/themeAppearanceExtension';
import { ThemeSelectorModal } from '../src/components/ThemeSelectorModal';
import { WikidiotaParodyBanner } from '../src/components/WikidiotaParodyBanner';
import { useExtensions } from '../src/context/ExtensionsContext';

vi.mock('../src/context/ExtensionsContext', async () => {
  const actual = await vi.importActual<typeof import('../src/context/ExtensionsContext')>(
    '../src/context/ExtensionsContext'
  );
  return {
    ...actual,
    useExtensions: vi.fn(),
  };
});

const mockedUseExtensions = vi.mocked(useExtensions);

describe('ThemeAppearance Extension ($wgDefaultTheme & Incremental Themes Registry)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers ThemeAppearance (ext-theme-appearance) in DEFAULT_EXTENSIONS as a skin UI extension', () => {
    const ext = DEFAULT_EXTENSIONS.find(e => e.id === 'ext-theme-appearance');
    expect(ext).toBeDefined();
    expect(ext?.name).toBe('ThemeAppearance');
    expect(ext?.type).toBe('skin');
    expect(ext?.category).toBe('ui');
    expect(ext?.enabled).toBe(true);
    expect(ext?.config.map(c => c.key)).toEqual([
      '$wgDefaultTheme',
      '$wgAllowUserThemeSwitch',
      '$wgShowThemePickerInHeader',
      '$wgExtraThemesJson',
    ]);
  });

  it('exposes built-in themes and supports incremental themes via $wgExtraThemesJson while ignoring malformed JSON', () => {
    const builtIn = getAvailableWikiThemes();
    expect(builtIn.length).toBe(WIKI_THEMES_REGISTRY.length);
    expect(builtIn.map(t => t.id)).toEqual([
      'vector-light',
      'vector-dark',
      'archival-sepia',
      'monobook-classic',
      'high-contrast-dark',
      'wikidiota',
      'windows-1',
      'windows-2',
      'windows-31',
      'windows-nt',
      'windows-95',
      'windows-98',
      'windows-2000',
      'windows-me',
      'windows-xp',
      'windows-vista',
      'windows-7',
      'windows-8',
      'windows-81',
      'windows-10',
      'windows-10-dark',
      'windows-11',
      'windows-11-dark',
      'chrome-1',
      'chrome-11',
      'chrome-29',
      'chrome-50',
      'chrome-69',
      'chrome-73',
      'chrome-73-dark',
      'chrome-90',
      'chrome-117',
      'chrome-117-dark',
      'chrome-126',
      'chrome-126-dark',
      'chrome-incognito',
      'chrome-canary',
      'chrome-chromium',
    ]);

    const extraJson = JSON.stringify([
      {
        id: 'cyber-forest',
        name: 'Floresta Digital',
        shortLabel: 'Floresta',
        description: 'Tema incremental futuro adicionado conforme o Wiki evolui.',
        colorScheme: 'dark',
        addedInVersion: '2.0.0',
        preview: {
          canvas: '#041f15',
          surface: '#062c1e',
          text: '#ecfdf5',
          accent: '#10b981',
          border: '#047857',
        },
      },
    ]);

    const expanded = getAvailableWikiThemes(extraJson);
    expect(expanded.length).toBe(WIKI_THEMES_REGISTRY.length + 1);
    const customTheme = resolveWikiTheme('cyber-forest', expanded);
    expect(customTheme.id).toBe('cyber-forest');
    expect(customTheme.name).toBe('Floresta Digital');
    expect(customTheme.colorScheme).toBe('dark');

    // Malformed JSON falls back gracefully to built-in registry
    expect(getAvailableWikiThemes('{not-valid-json').length).toBe(WIKI_THEMES_REGISTRY.length);
  });

  it('resolves bureaucrat Firebase overrides for $wgDefaultTheme, $wgAllowUserThemeSwitch, and disabled extension fallback', () => {
    const defaultCfg = getThemeAppearanceConfig(DEFAULT_EXTENSIONS);
    expect(defaultCfg.extensionEnabled).toBe(true);
    expect(defaultCfg.defaultThemeId).toBe('vector-light');
    expect(defaultCfg.allowUserThemeSwitch).toBe(true);

    const bureaucratOverride = {
      ...themeAppearanceExtension,
      config: themeAppearanceExtension.config.map(c => {
        if (c.key === '$wgDefaultTheme') return { ...c, value: 'archival-sepia' };
        if (c.key === '$wgAllowUserThemeSwitch') return { ...c, value: false };
        return c;
      }),
    };

    const merged = mergeExtensionsWithDefaults([bureaucratOverride], DEFAULT_EXTENSIONS);
    const resolvedCfg = getThemeAppearanceConfig(merged);

    expect(resolvedCfg.extensionEnabled).toBe(true);
    expect(resolvedCfg.defaultThemeId).toBe('archival-sepia');
    expect(resolvedCfg.defaultTheme.name).toContain('Pergaminho Editorial');
    expect(resolvedCfg.allowUserThemeSwitch).toBe(false);

    const disabledMerged = mergeExtensionsWithDefaults(
      [{ ...bureaucratOverride, enabled: false }],
      DEFAULT_EXTENSIONS
    );
    const disabledCfg = getThemeAppearanceConfig(disabledMerged);
    expect(disabledCfg.extensionEnabled).toBe(false);
    expect(disabledCfg.defaultThemeId).toBe('vector-light');
    expect(disabledCfg.showThemePickerInHeader).toBe(false);
  });

  it('renders ThemeSelectorModal with all available themes, active state, and bureaucrat lock notice when locked', () => {
    const unlockedCfg = getThemeAppearanceConfig(DEFAULT_EXTENSIONS);

    mockedUseExtensions.mockReturnValue({
      extensions: DEFAULT_EXTENSIONS,
      isLoadingExtensions: false,
      hasAttemptedInitialLoad: true,
      hasLoadedFromFirebase: true,
      extensionsLoadError: null,
      lastSyncAt: null,
      getExtension: vi.fn(),
      isExtensionEnabled: vi.fn(() => true),
      getExtensionParam: vi.fn(),
      siteTitleConfig: {
        extensionEnabled: true,
        siteTitle: 'NotMediaWiki',
        siteSubtitle: 'WazzimaGiygg',
        projectBadge: 'Projeto WazzimaGiygg',
        fullBrandName: 'NotMediaWiki | WazzimaGiygg',
      },
      themeAppearanceConfig: {
        ...unlockedCfg,
        allowUserThemeSwitch: false,
        defaultThemeId: 'monobook-classic',
        defaultTheme: resolveWikiTheme('monobook-classic', unlockedCfg.availableThemes),
      },
      activeTheme: resolveWikiTheme('monobook-classic', unlockedCfg.availableThemes),
      setUserTheme: vi.fn(() => false),
      resetToDefaultTheme: vi.fn(),
      isThemeSelectorOpen: true,
      openThemeSelector: vi.fn(),
      closeThemeSelector: vi.fn(),
      maintenanceConfig: {} as any,
      externalRedirectConfig: {} as any,
      supportTicketsConfig: {} as any,
      portalsConfig: {} as any,
      saveExtension: vi.fn(),
      syncAllExtensions: vi.fn(),
      deleteExtension: vi.fn(),
      refreshExtensions: vi.fn(),
      retryLoadExtensions: vi.fn(),
      setLocalExtensions: vi.fn(),
    });

    const html = renderToStaticMarkup(<ThemeSelectorModal />);
    expect(html).toContain('Aparência &amp; Temas do NotMediaWiki');
    expect(html).toContain('Catálogo evolutivo de temas do Wiki-site');
    expect(html).toContain('Novos temas e skins são adicionados gradualmente');
    expect(html).toContain('Tema fixado pela administração (Burocrata)');
    expect(html).toContain('Vector Claro (Padrão)');
    expect(html).toContain('Vector Noturno (Escuro)');
    expect(html).toContain('Pergaminho Editorial (Sépia)');
    expect(html).toContain('Monobook Clássico');
    expect(html).toContain('Alto Contraste (OLED)');
    expect(html).toContain('Wikidiota (Edição Paródia)');
    expect(html).toContain('Windows 1.0 (MS-DOS Executive)');
    expect(html).toContain('Windows 2.0 (Shell Sobreposto)');
    expect(html).toContain('Windows 3.1 (Program Manager)');
    expect(html).toContain('Windows NT (Workstation 3.x / 4.0)');
    expect(html).toContain('Windows 95 (Explorer Clássico)');
    expect(html).toContain('Windows 98 (Active Desktop)');
    expect(html).toContain('Windows 2000 (Professional)');
    expect(html).toContain('Windows Me (Millennium Edition)');
    expect(html).toContain('Windows XP (Luna Azul)');
    expect(html).toContain('Windows Vista (Aero Glass)');
    expect(html).toContain('Windows 7 (Aero Frutiger)');
    expect(html).toContain('Windows 8 (Metro UI)');
    expect(html).toContain('Windows 8.1 (Modern Desktop)');
    expect(html).toContain('Windows 10 (Fluent Claro)');
    expect(html).toContain('Windows 10 (Fluent Escuro)');
    expect(html).toContain('Windows 11 (Mica Claro)');
    expect(html).toContain('Windows 11 (Mica Escuro)');
    expect(html).toContain('Chrome 1–10 (Clássico 2008)');
    expect(html).toContain('Chrome 11–28 (Plano 2011)');
    expect(html).toContain('Chrome 29–49 (Aura &amp; Apps)');
    expect(html).toContain('Chrome 50–68 (Material Design 1.0)');
    expect(html).toContain('Chrome 69–72 (Material Theme 2018)');
    expect(html).toContain('Chrome 73–89 (Clássico Claro 2019)');
    expect(html).toContain('Chrome 73–89 (Modo Escuro Nativo)');
    expect(html).toContain('Chrome 90–116 (Material Refresh)');
    expect(html).toContain('Chrome 117–125 (Chrome Refresh 2023 Claro)');
    expect(html).toContain('Chrome 117–125 (Chrome Refresh 2023 Escuro)');
    expect(html).toContain('Chrome 126+ (Material You Expressivo Claro)');
    expect(html).toContain('Chrome 126+ (Material You Expressivo Escuro)');
    expect(html).toContain('Chrome Modo Anônimo (Incognito)');
    expect(html).toContain('Chrome Canary (Canal Experimental)');
    expect(html).toContain('Chromium (Open Source)');
    expect(html).toContain('Sistemas Windows (17)');
    expect(html).toContain('Versões Chrome (15)');
    expect(html).toContain('Padrão do Wiki');

    const win31 = resolveWikiTheme('windows-31', unlockedCfg.availableThemes);
    expect(win31.id).toBe('windows-31');
    expect(win31.preview.canvas).toBe('#008080');
    expect(win31.preview.accent).toBe('#000080');

    const win95 = resolveWikiTheme('windows-95', unlockedCfg.availableThemes);
    expect(win95.id).toBe('windows-95');
    expect(win95.colorScheme).toBe('light');
    expect(win95.preview.canvas).toBe('#008080');
    expect(win95.preview.surface).toBe('#c0c0c0');
    expect(win95.preview.accent).toBe('#000080');

    const winXp = resolveWikiTheme('windows-xp', unlockedCfg.availableThemes);
    expect(winXp.id).toBe('windows-xp');
    expect(winXp.releaseYear).toBe('2001');
    expect(winXp.colorScheme).toBe('light');

    const win11Dark = resolveWikiTheme('windows-11-dark', unlockedCfg.availableThemes);
    expect(win11Dark.id).toBe('windows-11-dark');
    expect(win11Dark.colorScheme).toBe('dark');
    expect(win11Dark.releaseYear).toBe('2021');

    const chrome1 = resolveWikiTheme('chrome-1', unlockedCfg.availableThemes);
    expect(chrome1.id).toBe('chrome-1');
    expect(chrome1.category).toBe('chrome');
    expect(chrome1.colorScheme).toBe('light');

    const chrome126Dark = resolveWikiTheme('chrome-126-dark', unlockedCfg.availableThemes);
    expect(chrome126Dark.id).toBe('chrome-126-dark');
    expect(chrome126Dark.category).toBe('chrome');
    expect(chrome126Dark.colorScheme).toBe('dark');

    const chromeIncognito = resolveWikiTheme('chrome-incognito', unlockedCfg.availableThemes);
    expect(chromeIncognito.id).toBe('chrome-incognito');
    expect(chromeIncognito.colorScheme).toBe('dark');
  });

  it('renders Wikidiota parody theme banner with satirical foundation and regime chronicles only when active', () => {
    const cfg = getThemeAppearanceConfig(DEFAULT_EXTENSIONS);
    const baseMock = {
      extensions: DEFAULT_EXTENSIONS,
      isLoadingExtensions: false,
      hasAttemptedInitialLoad: true,
      hasLoadedFromFirebase: true,
      extensionsLoadError: null,
      lastSyncAt: null,
      getExtension: vi.fn(),
      isExtensionEnabled: vi.fn(() => true),
      getExtensionParam: vi.fn(),
      siteTitleConfig: {
        extensionEnabled: true,
        siteTitle: 'NotMediaWiki',
        siteSubtitle: 'WazzimaGiygg',
        projectBadge: 'Projeto WazzimaGiygg',
        fullBrandName: 'NotMediaWiki | WazzimaGiygg',
      },
      themeAppearanceConfig: cfg,
      setUserTheme: vi.fn(() => true),
      resetToDefaultTheme: vi.fn(),
      isThemeSelectorOpen: false,
      openThemeSelector: vi.fn(),
      closeThemeSelector: vi.fn(),
      maintenanceConfig: {} as any,
      externalRedirectConfig: {} as any,
      supportTicketsConfig: {} as any,
      portalsConfig: {} as any,
      saveExtension: vi.fn(),
      syncAllExtensions: vi.fn(),
      deleteExtension: vi.fn(),
      refreshExtensions: vi.fn(),
      retryLoadExtensions: vi.fn(),
      setLocalExtensions: vi.fn(),
    };

    mockedUseExtensions.mockReturnValue({
      ...baseMock,
      activeTheme: resolveWikiTheme('vector-light', cfg.availableThemes),
    });
    expect(renderToStaticMarkup(<WikidiotaParodyBanner />)).toBe('');

    const wikidiotaTheme = resolveWikiTheme('wikidiota', cfg.availableThemes);
    expect(wikidiotaTheme.id).toBe('wikidiota');

    mockedUseExtensions.mockReturnValue({
      ...baseMock,
      activeTheme: wikidiotaTheme,
    });

    const bannerHtml = renderToStaticMarkup(<WikidiotaParodyBanner />);
    expect(bannerHtml).toContain('Wikiomite Foundation');
    expect(bannerHtml).toContain('Wikidiota');
    expect(bannerHtml).toContain('Feudo de LittleSunshine');
    expect(bannerHtml).toContain('Ditadura de Conde Edmond Dantès');
    expect(bannerHtml).toContain('Corrupção de Johannnes89');
    expect(bannerHtml).toContain('Reinado do Chronus');
  });
});

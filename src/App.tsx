import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { HomeScreen } from './components/HomeScreen';
import { ArticleViewer } from './components/ArticleViewer';
import { WikiEditor, EditorViewMode } from './components/WikiEditor';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DevAdminDashboard } from './components/DevAdminDashboard';
import { ArticleHistory } from './components/ArticleHistory';
import { SearchResults } from './components/SearchResults';
import { NewArticleModal } from './components/NewArticleModal';
import { UserDirectory } from './components/UserDirectory';
import { UserPageView, UserPageTab } from './components/UserPageView';
import { ChatDrawer } from './components/ChatDrawer';
import { DailyChecklistModal } from './components/DailyChecklistModal';
import { SpecialPagesHub } from './components/SpecialPagesHub';
import { RecentChangesPage } from './components/RecentChangesPage';
import { GoogleOneTapPopup } from './components/GoogleOneTapPopup';
import { PromoVideoStudio } from './components/PromoVideoStudio';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ImportPage } from './components/ImportPage';
import { JsonImageEditor } from './components/JsonImageEditor';
import { UnifiedRootExplorer } from './components/UnifiedRootExplorer';
import type { UnifiedRootNavId } from './services/unifiedRootExplorerCatalog';
import { MessageSquare } from 'lucide-react';
import { UserSession } from './types';
import { api } from './api';
import { wrapExternalUrl } from './utils/urlHelper';
import { fetchUsersFromFirestore, auth, onAuthStateChanged, logoutGoogle } from './firebase';
import { applyDefaultSiteSeo, applyDynamicSeoMeta, PRIMARY_CANONICAL_ORIGIN, SITE_BRAND_NAME } from './utils/seoManager';
import { LgpdRequestsProvider } from './context/LgpdRequestsContext';
import { ExtensionsProvider, useExtensions } from './context/ExtensionsContext';
import { BureaucratPage } from './components/BureaucratPage';
import { PortalView } from './components/PortalView';
import { MaintenanceScreen } from './components/MaintenanceScreen';
import { ExtensionsLoadFailureScreen } from './components/ExtensionsLoadFailureScreen';
import { hasBureaucratPrivileges } from './firebase';
import { enforceFrameBusting } from './utils/frameGuard';
import { WikiFooter } from './components/WikiFooter';
import { PrivacyCenterPage, type PrivacyCenterTab } from './components/PrivacyCenterPage';
import { PrivacyConsentBanner } from './components/PrivacyConsentBanner';
import { LGPD_INVESTIGATION_SLUG } from './data/lgpdInvestigationArticle';
import { ThemeSelectorModal } from './components/ThemeSelectorModal';
import { WikidiotaParodyBanner } from './components/WikidiotaParodyBanner';
import { GlobalSiteNoticeBanner } from './components/GlobalSiteNoticeBanner';
import { AppInstallModal } from './components/AppInstallModal';
import { MobileAppNavBar } from './components/MobileAppNavBar';
import { useAppPlatformMode } from './hooks/usePWAInstall';
import { isRuntimeExtensionEnabled } from './extensions';
import { getChatbotBlockerConfig } from './extensions/chatbotBlockerExtension';
import { getGeoIpBlockerConfig } from './extensions/geoIpBlockerExtension';
import { detectChatbotClientAccess } from './utils/chatbotGuard';
import {
  ClientGeoCheckResult,
  probeAndEvaluateClientGeoConnection,
} from './utils/geoIpClient';
import { ChatbotBlockedScreen } from './components/ChatbotBlockedScreen';
import { GeoBlockedScreen } from './components/GeoBlockedScreen';
import {
  buildArticleDiffHash,
  parseArticleDiffHash,
  parseSpecialDiffTarget,
  ParsedDiffTarget,
} from './utils/diffLinks';
import { MarioRecaptchaModal } from './components/MarioRecaptchaModal';
import { GoogleAuthenticatorModal } from './components/GoogleAuthenticatorModal';
import { ensureGoogleAuthenticatorVerified } from './services/googleAuthenticator';
import {
  clearAutoBotLoginState,
  isPrivilegedAdminOrBureaucrat,
  runAutoBotRoutineOnAdminLogin,
} from './services/autoBotLoginService';

interface WikiAppShellProps {
  currentUser: UserSession | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<UserSession | null>>;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);

  // Listen to Google Firebase Authentication state and enforce mandatory Google Authenticator 2FA
  useEffect(() => {
    let isEffectActive = true;
    const unsubAuth = onAuthStateChanged(auth, async (fbUser: any) => {
      if (fbUser) {
        try {
          const totpOk = await ensureGoogleAuthenticatorVerified({
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
          });
          if (!isEffectActive) return;

          if (!totpOk) {
            await logoutGoogle().catch(() => {});
            if (!isEffectActive) return;
            clearAutoBotLoginState();
            setCurrentUser(null);
            return;
          }

          const user = await api.getCurrentUser();
          if (!isEffectActive) return;
          setCurrentUser(user);
          if (user) {
            api.recordServerAccountTelemetry({
              browserTimezone:
                typeof Intl !== 'undefined'
                  ? Intl.DateTimeFormat().resolvedOptions().timeZone
                  : undefined,
              screenProfile:
                typeof window !== 'undefined' && window.screen
                  ? `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth || 24}`
                  : undefined,
              language: typeof navigator !== 'undefined' ? navigator.language : undefined,
            }).catch(() => {});

            if (isPrivilegedAdminOrBureaucrat(user)) {
              runAutoBotRoutineOnAdminLogin(user).catch(() => {});
            }
          }
        } catch {
          if (isEffectActive) {
            setCurrentUser(null);
          }
        }
      } else {
        clearAutoBotLoginState();
        setCurrentUser(null);
      }
    });

    const handleExplicitAdminLogin = (evt: Event) => {
      const detail = (evt as CustomEvent<{ user?: UserSession }>).detail;
      const loggedUser = detail?.user;
      if (loggedUser && isPrivilegedAdminOrBureaucrat(loggedUser)) {
        clearAutoBotLoginState(loggedUser.id);
        runAutoBotRoutineOnAdminLogin(loggedUser).catch(() => {});
      }
    };

    const handleExplicitLogout = () => {
      clearAutoBotLoginState();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('notmediawiki:admin-login', handleExplicitAdminLogin);
      window.addEventListener('notmediawiki:admin-logout', handleExplicitLogout);
    }

    return () => {
      isEffectActive = false;
      unsubAuth();
      if (typeof window !== 'undefined') {
        window.removeEventListener('notmediawiki:admin-login', handleExplicitAdminLogin);
        window.removeEventListener('notmediawiki:admin-logout', handleExplicitLogout);
      }
    };
  }, []);

  // Also trigger routine if currentUser state transitions to an authenticated admin/bureaucrat
  useEffect(() => {
    if (!currentUser) {
      clearAutoBotLoginState();
      return;
    }
    if (isPrivilegedAdminOrBureaucrat(currentUser)) {
      runAutoBotRoutineOnAdminLogin(currentUser).catch(() => {});
    }
  }, [currentUser?.id, currentUser?.role, currentUser?.email, currentUser?.isBanned]);

  return (
    <LgpdRequestsProvider currentUser={currentUser}>
      <ExtensionsProvider currentUser={currentUser}>
        <WikiAppShell currentUser={currentUser} setCurrentUser={setCurrentUser} />
        <MarioRecaptchaModal />
        <GoogleAuthenticatorModal />
      </ExtensionsProvider>
    </LgpdRequestsProvider>
  );
}

const WikiAppShell: React.FC<WikiAppShellProps> = ({ currentUser, setCurrentUser }) => {
  const [isIframeBlocked] = useState<boolean>(() => enforceFrameBusting());
  const [currentView, setCurrentView] = useState<string>('home');
  const [activeArticleSlug, setActiveArticleSlug] = useState<string>('MediaWiki');
  const [historyDiffTarget, setHistoryDiffTarget] = useState<ParsedDiffTarget | null>(null);
  const [specialPageName, setSpecialPageName] = useState<string>('SpecialPages');
  const [userPageInitialTab, setUserPageInitialTab] = useState<UserPageTab>('pagina');
  const [activePortal, setActivePortal] = useState<'livros' | 'universitario' | 'jornal'>('livros');
  const [privacyCenterTab, setPrivacyCenterTab] = useState<PrivacyCenterTab>('politica');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isNewArticleModalOpen, setIsNewArticleModalOpen] = useState(false);
  const [pendingNewArticle, setPendingNewArticle] = useState<{
    slug: string;
    title: string;
    wikitext: string;
    namespace: number;
    editorMode?: EditorViewMode;
  } | null>(null);
  const [isZenMode, setIsZenMode] = useState(false);
  const [isAppModalOpen, setIsAppModalOpen] = useState(false);
  const { deviceMode, setDeviceMode } = useAppPlatformMode();

  useEffect(() => {
    const handleOpenModalEvent = () => setIsAppModalOpen(true);
    window.addEventListener('notmediawiki:open-app-modal', handleOpenModalEvent);
    return () => window.removeEventListener('notmediawiki:open-app-modal', handleOpenModalEvent);
  }, []);

  const {
    extensions,
    isLoadingExtensions,
    hasAttemptedInitialLoad,
    hasLoadedFromFirebase,
    extensionsLoadError,
    siteTitleConfig,
    maintenanceConfig,
    chatbotBlockerConfig,
    geoIpBlockerConfig,
    saveExtension,
    retryLoadExtensions,
    isExtensionEnabled,
  } = useExtensions();

  const resolvedChatbotConfig = chatbotBlockerConfig || getChatbotBlockerConfig(extensions);
  const chatbotAccessCheck = detectChatbotClientAccess(resolvedChatbotConfig);
  const resolvedGeoConfig = geoIpBlockerConfig || getGeoIpBlockerConfig(extensions);
  const [geoBlockCheck, setGeoBlockCheck] = useState<ClientGeoCheckResult | null>(null);

  const geoPolicySignature = `${resolvedGeoConfig.isActive}|${resolvedGeoConfig.blockedCities.join(',')}|${resolvedGeoConfig.blockedCidrs.join(',')}`;

  useEffect(() => {
    let active = true;
    if (!resolvedGeoConfig.isActive) {
      setGeoBlockCheck(null);
      return () => {
        active = false;
      };
    }

    probeAndEvaluateClientGeoConnection(resolvedGeoConfig)
      .then(result => {
        if (active) setGeoBlockCheck(result);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [geoPolicySignature]);

  const isParodyBannerEnabled = isExtensionEnabled ? isExtensionEnabled('WikidiotaParodyBanner', true) : true;
  const isGoogleOneTapEnabled = isExtensionEnabled ? isExtensionEnabled('GoogleOneTapQuickLogin', true) : true;
  const isCommunityChatEnabled = isExtensionEnabled ? isExtensionEnabled('CommunityChat', true) : true;
  const isDailyChecklistEnabled = isExtensionEnabled ? isExtensionEnabled('DailyChecklist', true) : true;
  const isPwaAppEnabled = isExtensionEnabled ? isExtensionEnabled('PwaMobileDesktopApp', true) : true;
  const isMobileFrontendEnabled = isExtensionEnabled ? isExtensionEnabled('MobileFrontend', true) : true;
  const isThemeAppearanceEnabled = isExtensionEnabled ? isExtensionEnabled('ThemeAppearance', true) : true;
  const isUserDirectoryEnabled = isExtensionEnabled ? isExtensionEnabled('UserDirectoryProfiles', true) : true;
  const isHistoryEnabled = isExtensionEnabled ? isExtensionEnabled('DiffLedger', true) : true;
  const isCirrusSearchEnabled = isExtensionEnabled ? isExtensionEnabled('CirrusSearch', true) : true;
  const isSpecialPagesEnabled = isExtensionEnabled ? isExtensionEnabled('SpecialPagesHub', true) : true;
  const isRecentChangesEnabled = isExtensionEnabled ? isExtensionEnabled('EventStreams', true) : true;
  const isPromoVideoEnabled = isExtensionEnabled ? isExtensionEnabled('PromoVideoStudio', true) : true;
  const isRandomEnabled = isExtensionEnabled ? isExtensionEnabled('RandomArticle', true) : true;
  const isWikiSeoEnabled = isExtensionEnabled ? isExtensionEnabled('WikiSEO', true) : true;
  const isExternalRedirectEnabled = isExtensionEnabled ? isExtensionEnabled('ExternalRedirect', true) : true;

  // Reset Zen Mode whenever navigating away from the article reader
  useEffect(() => {
    if (currentView !== 'reader' && isZenMode) {
      setIsZenMode(false);
    }
  }, [currentView, isZenMode]);
  const [adminSubTab, setAdminSubTab] = useState<string>('users');
  const [bureaucratInitialTab, setBureaucratInitialTab] = useState<'extensions' | 'bureaucrats'>('extensions');
  const [readingProgress, setReadingProgress] = useState<number>(0);

  // Real-time Chat & User Pages & Daily Checklist State
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);
  const [chatTargetUser, setChatTargetUser] = useState<UserSession | null>(null);
  const [selectedUserForPage, setSelectedUserForPage] = useState<UserSession | null>(null);

  // Keep canonical & SEO metadata synchronized for non-article views using configured site title
  useEffect(() => {
    if (currentView === 'reader' || !isWikiSeoEnabled) return;
    const siteTitle = siteTitleConfig.siteTitle;
    const brandName = siteTitleConfig.fullBrandName || SITE_BRAND_NAME;

    if (currentView === 'search' && searchQuery.trim()) {
      applyDynamicSeoMeta({
        title: `Busca: ${searchQuery.trim()} — ${brandName}`,
        siteName: brandName,
        description: `Resultados oficiais de busca para "${searchQuery.trim()}" na enciclopédia ${siteTitle} (core.wazzimagiygg.com).`,
        canonicalUrl: `${PRIMARY_CANONICAL_ORIGIN}/`,
        ogType: 'website',
        jsonLd: null,
      });
    } else if (currentView === 'bureaucrats') {
      applyDynamicSeoMeta({
        title: `Página dos Burocratas & Extensões — ${brandName}`,
        siteName: brandName,
        description: `Painel oficial dos burocratas e gerenciamento de extensões do ${siteTitle} sincronizado via Firebase.`,
        canonicalUrl: `${PRIMARY_CANONICAL_ORIGIN}/#/burocratas`,
        ogType: 'website',
        jsonLd: null,
      });
    } else if (currentView === 'recent_changes') {
      applyDynamicSeoMeta({
        title: `Mudanças Recentes — ${brandName}`,
        siteName: brandName,
        description: `Registro em tempo real das mudanças recentes, criações de artigos e revisões da enciclopédia ${siteTitle}.`,
        canonicalUrl: `${PRIMARY_CANONICAL_ORIGIN}/#/mudancas-recentes`,
        ogType: 'website',
        jsonLd: null,
      });
    } else if (currentView === 'special') {
      applyDynamicSeoMeta({
        title: `Especial:${specialPageName} — ${brandName}`,
        siteName: brandName,
        description: `Página especial ${specialPageName} do ${siteTitle} oficial (core.wazzimagiygg.com) — Projetos WazzimaGiygg.`,
        canonicalUrl: `${PRIMARY_CANONICAL_ORIGIN}/#/special/${encodeURIComponent(specialPageName)}`,
        ogType: 'website',
        jsonLd: null,
      });
    } else {
      applyDefaultSiteSeo(siteTitleConfig.siteTitle, siteTitleConfig.siteSubtitle);
    }
  }, [currentView, searchQuery, specialPageName, siteTitleConfig, isWikiSeoEnabled]);

  useEffect(() => {
    // Sincronização de domínios permitidos com o Firebase Firestore ao iniciar
    api.getAllowedDomains().then(doms => {
      console.log(`[Firebase Cloud] ${doms.length} domínios permitidos carregados do Firestore.`);
      try {
        localStorage.setItem('notmediawiki_allowed_domains', JSON.stringify(doms.map(d => d.domain)));
      } catch {}
    }).catch(err => {
      console.warn('Notice: Allowed domains Firestore initialization:', err);
    });

    // Assinatura em tempo real para novos domínios adicionados direto no Firebase pelo burocrata
    const unsubDomains = api.subscribeAllowedDomains(cloudDomains => {
      if (cloudDomains && cloudDomains.length > 0) {
        try {
          localStorage.setItem('notmediawiki_allowed_domains', JSON.stringify(cloudDomains.map(d => d.domain)));
        } catch {}
      }
    });

    // Load available articles from Firestore to select initial active article
    api.getArticles().then(arts => {
      if (arts && arts.length > 0) {
        const defaultArt = arts.find(a => a.slug === 'MediaWiki') || arts[0];
        if (defaultArt) {
          setActiveArticleSlug(defaultArt.slug);
        }
      }
    }).catch(console.error);

    const handleHash = () => {
      const hash = window.location.hash;
      if (hash === '' || hash === '#' || hash === '#/' || hash === '#/home') {
        setCurrentView('home');
      } else if (hash === '#/random' || hash === '#/aleatorio' || hash === '#/aleatoria') {
        handleRandomArticle();
      } else if (hash === '#/mudancas-recentes' || hash === '#/recent-changes') {
        setCurrentView('recent_changes');
      } else if (hash.startsWith('#/wiki/Special:') || hash.startsWith('#/wiki/Especial:')) {
        const rawSpecial = decodeURIComponent(hash.replace('#/wiki/', ''));
        const specialDiff = parseSpecialDiffTarget(rawSpecial, activeArticleSlug);
        if (specialDiff) {
          setActiveArticleSlug(specialDiff.slug);
          setHistoryDiffTarget(specialDiff);
          setCurrentView('history');
          return;
        }
        const colonIdx = rawSpecial.indexOf(':');
        const spName = colonIdx >= 0 ? rawSpecial.substring(colonIdx + 1) : 'SpecialPages';
        const normalized = spName.toLowerCase().replace(/[\s_-]+/g, '').normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (['random', 'paginaaleatoria', 'aleatoria', 'aleatorio'].includes(normalized)) {
          handleRandomArticle();
        } else if (['burocratas', 'bureaucrats', 'burocrata'].includes(normalized)) {
          setCurrentView('bureaucrats');
        } else if (['predefinicoes', 'predefinicao', 'templates', 'template'].includes(normalized)) {
          setSpecialPageName('Templates');
          setCurrentView('special');
        } else if (['mudancasrecentes', 'recentchanges'].includes(normalized)) {
          setCurrentView('recent_changes');
        } else if (['exploradordecategorias', 'categoryexplorer', 'exploradorcategorias'].includes(normalized)) {
          setSpecialPageName('CategoryExplorer');
          setCurrentView('special');
        } else {
          setSpecialPageName(spName);
          setCurrentView('special');
        }
      } else if (hash === '#/special' || hash === '#/especial' || hash.startsWith('#/special/') || hash.startsWith('#/especial/')) {
        const spName = decodeURIComponent(hash.replace(/^#\/(?:special|especial)\/?/i, '')) || 'SpecialPages';
        const specialDiff = parseSpecialDiffTarget(`Special:${spName}`, activeArticleSlug);
        if (specialDiff) {
          setActiveArticleSlug(specialDiff.slug);
          setHistoryDiffTarget(specialDiff);
          setCurrentView('history');
          return;
        }
        const normalized = spName.toLowerCase().replace(/[\s_-]+/g, '').normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (['random', 'paginaaleatoria', 'aleatoria', 'aleatorio'].includes(normalized)) {
          handleRandomArticle();
        } else if (['burocratas', 'bureaucrats', 'burocrata'].includes(normalized)) {
          setCurrentView('bureaucrats');
        } else if (['predefinicoes', 'predefinicao', 'templates', 'template'].includes(normalized)) {
          setSpecialPageName('Templates');
          setCurrentView('special');
        } else if (['mudancasrecentes', 'recentchanges'].includes(normalized)) {
          setCurrentView('recent_changes');
        } else if (['exploradordecategorias', 'categoryexplorer', 'exploradorcategorias'].includes(normalized)) {
          setSpecialPageName('CategoryExplorer');
          setCurrentView('special');
        } else {
          setSpecialPageName(spName);
          setCurrentView('special');
        }
      } else if (hash.startsWith('#/wiki/')) {
        const slug = decodeURIComponent(hash.replace('#/wiki/', ''));
        if (slug.startsWith('Special:') || slug.startsWith('Especial:')) {
          const specialDiff = parseSpecialDiffTarget(slug, activeArticleSlug);
          if (specialDiff) {
            setActiveArticleSlug(specialDiff.slug);
            setHistoryDiffTarget(specialDiff);
            setCurrentView('history');
            return;
          }
          const colonIdx = slug.indexOf(':');
          const spName = colonIdx >= 0 ? slug.substring(colonIdx + 1) : 'SpecialPages';
          const normalized = spName.toLowerCase().replace(/[\s_-]+/g, '').normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          if (['random', 'paginaaleatoria', 'aleatoria', 'aleatorio'].includes(normalized)) {
            handleRandomArticle();
          } else if (['burocratas', 'bureaucrats', 'burocrata'].includes(normalized)) {
            setCurrentView('bureaucrats');
          } else if (['predefinicoes', 'predefinicao', 'templates', 'template'].includes(normalized)) {
            setSpecialPageName('Templates');
            setCurrentView('special');
          } else if (['mudancasrecentes', 'recentchanges'].includes(normalized)) {
            setCurrentView('recent_changes');
          } else if (['exploradordecategorias', 'categoryexplorer', 'exploradorcategorias'].includes(normalized)) {
            setSpecialPageName('CategoryExplorer');
            setCurrentView('special');
          } else {
            setSpecialPageName(spName);
            setCurrentView('special');
          }
        } else {
          setActiveArticleSlug(slug);
          setCurrentView('reader');
        }
      } else if (hash.startsWith('#/edit/')) {
        const slug = decodeURIComponent(hash.replace('#/edit/', ''));
        setActiveArticleSlug(slug);
        setCurrentView('editor');
      } else if (hash.startsWith('#/history/') || hash.startsWith('#/diff/')) {
        const parsedDiff = parseArticleDiffHash(hash);
        if (parsedDiff) {
          setActiveArticleSlug(parsedDiff.slug);
          setHistoryDiffTarget(parsedDiff.diffRevId ? parsedDiff : null);
          setCurrentView('history');
        }
      } else if (hash === '#/arbitration' || hash === '#/conselho-arbitragem') {
        setAdminSubTab('arbitration');
        setCurrentView('dev_admin');
      } else if (
        hash === '#/checkuser' ||
        hash === '#/fantoches' ||
        hash === '#/verificacao-contas'
      ) {
        setAdminSubTab('checkuser');
        setCurrentView('dev_admin');
      } else if (hash === '#/unblock' || hash === '#/desbloqueio') {
        setAdminSubTab('unblock');
        setCurrentView('dev_admin');
      } else if (
        hash === '#/data-removal' ||
        hash === '#/remocao-dados' ||
        hash === '#/solicitacao-exclusao' ||
        hash === '#/admin/admintools/solicitacaodeexlusao' ||
        hash === '#/admin/admintools/solicitacaodeexclusao'
      ) {
        setAdminSubTab('data_removal');
        setCurrentView('dev_admin');
      } else if (hash === '#/emergency' || hash === '#/emergencia') {
        setAdminSubTab('emergency');
        setCurrentView('dev_admin');
      } else if (hash === '#/lgpd' || hash === '#/marco-civil' || hash === '#/lgpd_rules') {
        setAdminSubTab('lgpd_rules');
        setCurrentView('dev_admin');
      } else if (hash === '#/users') {
        setAdminSubTab('users');
        setCurrentView('dev_admin');
      } else if (hash === '#/sitenotice' || hash === '#/site-notice' || hash === '#/avisos-globais') {
        setAdminSubTab('site_notice');
        setCurrentView('dev_admin');
      } else if (
        hash === '#/gerenciar-templates' ||
        hash === '#/templates-admin' ||
        hash === '#/admin/templates'
      ) {
        setAdminSubTab('templates');
        setCurrentView('dev_admin');
      } else if (hash === '#/domains' || hash === '#/allowed_domains') {
        setAdminSubTab('domains');
        setCurrentView('dev_admin');
      } else if (hash === '#/extensions') {
        setAdminSubTab('extensions');
        setCurrentView('dev_admin');
      } else if (hash === '#/logs') {
        setAdminSubTab('logs');
        setCurrentView('dev_admin');
      } else if (hash === '#/mesh') {
        setAdminSubTab('mesh');
        setCurrentView('dev_admin');
      } else if (hash === '#/firebase') {
        setAdminSubTab('firebase');
        setCurrentView('dev_admin');
      } else if (hash === '#/events') {
        setAdminSubTab('events');
        setCurrentView('dev_admin');
      } else if (hash === '#/migration') {
        setAdminSubTab('migration');
        setCurrentView('dev_admin');
      } else if (hash === '#/workbench') {
        setAdminSubTab('workbench');
        setCurrentView('dev_admin');
      } else if (hash === '#/usuarios' || hash === '#/directory') {
        setCurrentView('directory');
      } else if (hash === '#/minha-pagina') {
        setUserPageInitialTab('pagina');
        setCurrentView('user_page');
      } else if (hash.startsWith('#/usuario/')) {
        const rawUserPath = hash.replace('#/usuario/', '');
        const [rawUserPart, rawQueryPart] = rawUserPath.split('?');
        const hasContribsSuffix = /\/contribuicoes$/i.test(rawUserPart);
        const cleanUserPart = rawUserPart.replace(/\/contribuicoes$/i, '');
        const wantsContribsTab =
          hasContribsSuffix || (rawQueryPart && rawQueryPart.includes('tab=contribuicoes'));
        setUserPageInitialTab(wantsContribsTab ? 'contribuicoes' : 'pagina');
        const usernameQuery = decodeURIComponent(cleanUserPart);
        fetchUsersFromFirestore().then(allUsers => {
          const match = allUsers.find(
            u =>
              u.username.toLowerCase() === usernameQuery.toLowerCase() ||
              `${u.username}${u.userTag}`.toLowerCase() === usernameQuery.toLowerCase() ||
              u.userPageSlug?.toLowerCase() === `usuário:${usernameQuery}`.toLowerCase()
          );
          if (match) setSelectedUserForPage(match);
        });
        setCurrentView('user_page');
      } else if (hash === '#/vpn' || hash === '#/vpn_checker' || hash === '#/vpn-checker') {
        setAdminSubTab('vpn_checker');
        setCurrentView('dev_admin');
      } else if (hash === '#/blp' || hash === '#/etica' || hash === '#/blp_ethics') {
        setAdminSubTab('blp_ethics');
        setCurrentView('dev_admin');
      } else if (hash === '#/chat') {
        setIsChatOpen(true);
      } else if (hash === '#/checklist' || hash === '#/pontos' || hash === '#/missoes') {
        setIsChecklistOpen(true);
      } else if (hash === '#/video-comercial' || hash === '#/promo-video' || hash === '#/comercial') {
        setCurrentView('promo_video');
      } else if (hash === '#/burocratas' || hash === '#/bureaucrats' || hash === '#/burocrata') {
        setCurrentView('bureaucrats');
      } else if (hash === '#/portal/livros') {
        setActivePortal('livros');
        setCurrentView('portal');
      } else if (hash === '#/portal/universitario') {
        setActivePortal('universitario');
        setCurrentView('portal');
      } else if (hash === '#/portal/jornal') {
        setActivePortal('jornal');
        setCurrentView('portal');
      } else if (hash === '#/antispam' || hash === '#/anti-spam') {
        setAdminSubTab('antispam');
        setCurrentView('dev_admin');
      } else if (
        hash === '#/importar' ||
        hash === '#/import' ||
        hash === '#/importar-artigos'
      ) {
        setCurrentView('import');
      } else if (hash === '#/navegador' || hash === '#/explorador') {
        setCurrentView('explorer');
      } else if (
        hash === '#/editor-imagem' ||
        hash === '#/editor-de-imagens' ||
        hash === '#/imagem-json' ||
        hash === '#/paint'
      ) {
        setCurrentView('image_editor');
      } else if (hash === '#/privacidade' || hash === '#/politica-de-privacidade') {
        setPrivacyCenterTab('politica');
        setCurrentView('privacy_center');
      } else if (hash === '#/direitos-lgpd' || hash === '#/meus-dados') {
        setPrivacyCenterTab('direitos');
        setCurrentView('privacy_center');
      } else if (hash === '#/cookies') {
        setPrivacyCenterTab('cookies');
        setCurrentView('privacy_center');
      } else if (hash === '#/transparencia' || hash === '#/termos' || hash === '#/leis-europeias') {
        setPrivacyCenterTab('leis');
        setCurrentView('privacy_center');
      } else if (hash === '#/dsa' || hash === '#/denunciar-conteudo') {
        setPrivacyCenterTab('denuncia');
        setCurrentView('privacy_center');
      } else if (hash === '#/editor' || hash === '#/edit') {
        setCurrentView('editor');
      } else if (hash === '#/admin' || hash === '#/dev_admin') {
        setAdminSubTab('users');
        setCurrentView('dev_admin');
      }
    };

    handleHash();
    window.addEventListener('hashchange', handleHash);

    // Global interceptor: Any external link anywhere in the document is prefixed with the mandatory redirect URL
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const anchor = target.closest('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (!href) return;

      const isExternal =
        (/^https?:\/\//i.test(href) || href.startsWith('//')) &&
        !href.startsWith(window.location.origin) &&
        !href.startsWith('#');

      if (isExternal && !href.startsWith('https://wazzimagiygg.com/rv/?uid=')) {
        if (!isRuntimeExtensionEnabled('ExternalRedirect', undefined, true)) return;
        e.preventDefault();
        e.stopPropagation();
        const safeUrl = wrapExternalUrl(href);
        window.open(safeUrl, anchor.target || '_blank', 'noopener,noreferrer');
      }
    };

    document.addEventListener('click', handleGlobalClick, true);

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      const payload = event?.data;
      if (payload?.type === 'NAVIGATE_ARTICLE' && typeof payload.articleSlug === 'string' && payload.articleSlug.trim()) {
        const cleanSlug = payload.articleSlug.trim();
        setActiveArticleSlug(cleanSlug);
        setCurrentView('reader');
        setReadingProgress(0);
        window.location.hash = `#/wiki/${encodeURIComponent(cleanSlug)}`;
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    }

    return () => {
      unsubDomains();
      window.removeEventListener('hashchange', handleHash);
      document.removeEventListener('click', handleGlobalClick, true);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
      }
    };
  }, []);

  const handleRandomArticle = async () => {
    if (!isRuntimeExtensionEnabled('RandomArticle', extensions, true) || !isRandomEnabled) {
      return;
    }
    try {
      const article = await api.getRandomArticle(activeArticleSlug);
      if (article && article.slug) {
        handleNavigateArticle(article.slug);
      } else {
        handleNavigateArticle('MediaWiki');
      }
    } catch (err) {
      console.warn('Erro ao sortear artigo aleatório:', err);
      handleNavigateArticle('MediaWiki');
    }
  };

  const handleNavigateArticle = (slug: string) => {
    if (slug.startsWith('Special:') || slug.startsWith('Especial:')) {
      const specialDiff = parseSpecialDiffTarget(slug, activeArticleSlug);
      if (specialDiff) {
        handleOpenDiff(specialDiff.slug, specialDiff.diffRevId, specialDiff.oldRevId);
        return;
      }
      const colonIdx = slug.indexOf(':');
      const spName = colonIdx >= 0 ? slug.substring(colonIdx + 1) : 'SpecialPages';
      const normalized = spName.toLowerCase().replace(/_/g, '').normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (['random', 'paginaaleatoria', 'aleatoria', 'aleatorio'].includes(normalized)) {
        handleRandomArticle();
        return;
      }
      if (['burocratas', 'bureaucrats', 'burocrata'].includes(normalized)) {
        setCurrentView('bureaucrats');
        window.location.hash = '#/burocratas';
        return;
      }
      if (['mudancasrecentes', 'recentchanges'].includes(normalized)) {
        setCurrentView('recent_changes');
        window.location.hash = '#/mudancas-recentes';
        return;
      }
      setSpecialPageName(spName);
      setCurrentView('special');
      window.location.hash = `#/special/${encodeURIComponent(spName)}`;
      return;
    }
    setPendingNewArticle(null);
    setActiveArticleSlug(slug);
    setCurrentView('reader');
    setReadingProgress(0);
    window.location.hash = `#/wiki/${encodeURIComponent(slug)}`;
  };

  const handleOpenEdit = (slug: string) => {
    setPendingNewArticle(null);
    setActiveArticleSlug(slug);
    setCurrentView('editor');
    window.location.hash = `#/edit/${encodeURIComponent(slug)}`;
  };

  const handleOpenHistory = (slug: string) => {
    setHistoryDiffTarget(null);
    setActiveArticleSlug(slug);
    setCurrentView('history');
    window.location.hash = `#/history/${encodeURIComponent(slug)}`;
  };

  const handleOpenDiff = (slug: string, revId?: string, oldRevId?: string) => {
    setHistoryDiffTarget(revId ? { slug, diffRevId: revId, oldRevId } : null);
    setActiveArticleSlug(slug);
    setCurrentView('history');
    window.location.hash = buildArticleDiffHash(slug, revId, oldRevId);
  };

  const handleOpenUserByUsername = (username: string) => {
    const clean = (username || '').trim();
    if (!clean) return;
    fetchUsersFromFirestore().then(users => {
      const match = users.find(
        u =>
          u.username.toLowerCase() === clean.toLowerCase() ||
          `${u.username}${u.userTag || ''}`.toLowerCase() === clean.toLowerCase()
      );
      setSelectedUserForPage(
        match || {
          id: clean,
          username: clean,
          role: 'editor',
          editCount: 0,
          avatar: clean.substring(0, 2).toUpperCase(),
        }
      );
    }).catch(() => {
      setSelectedUserForPage({
        id: clean,
        username: clean,
        role: 'editor',
        editCount: 0,
        avatar: clean.substring(0, 2).toUpperCase(),
      });
    });
    setUserPageInitialTab('contribuicoes');
    setCurrentView('user_page');
    window.location.hash = `#/usuario/${encodeURIComponent(clean)}/contribuicoes`;
  };

  const handleOpenSearch = (query: string) => {
    setSearchQuery(query);
    setCurrentView('search');
    window.location.hash = `#/search?q=${encodeURIComponent(query)}`;
  };

  const handleUnifiedNavView = (view: UnifiedRootNavId) => {
    if (view === 'recent_changes') {
      setCurrentView('recent_changes');
      window.location.hash = '#/mudancas-recentes';
      return;
    }
    setCurrentView(view);
    if (view === 'home') {
      window.location.hash = '#/home';
    } else if (view === 'reader') {
      window.location.hash = `#/wiki/${encodeURIComponent(activeArticleSlug)}`;
    } else if (view === 'special') {
      setSpecialPageName('SpecialPages');
      window.location.hash = '#/special/SpecialPages';
    } else if (view === 'directory') {
      window.location.hash = '#/usuarios';
    } else if (view === 'bureaucrats') {
      window.location.hash = '#/burocratas';
    } else if (view === 'editor') {
      window.location.hash = '#/editor';
    } else if (view === 'import') {
      window.location.hash = '#/importar';
    } else if (view === 'promo_video') {
      window.location.hash = '#/video-comercial';
    } else if (view === 'dev_admin') {
      window.location.hash = '#/admin';
    }
  };

  if (isIframeBlocked) {
    return (
      <main
        role="main"
        aria-label="Aviso de exibição em iframe bloqueada"
        className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 font-sans"
      >
        <section
          role="region"
          aria-label="Proteção Anti-Clickjacking"
          className="max-w-md w-full bg-slate-900 border border-rose-800/60 rounded-xl p-6 text-center space-y-4 shadow-xl"
        >
          <div className="text-xs font-mono uppercase tracking-wider text-rose-400">
            Proteção Anti-Clickjacking (CSP frame-ancestors)
          </div>
          <h1 className="text-xl font-serif font-bold text-white">
            Exibição em iframe não permitida
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Por motivos de segurança, o <strong>{siteTitleConfig.siteTitle}</strong> não permite ser incorporado ou exibido dentro de iframes de terceiros.
          </p>
          <a
            href={typeof window !== 'undefined' ? window.location.href : PRIMARY_CANONICAL_ORIGIN}
            target="_top"
            rel="noopener noreferrer"
            role="link"
            aria-label={`Abrir ${siteTitleConfig.siteTitle} diretamente em nova aba`}
            className="inline-flex items-center justify-center px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Abrir {siteTitleConfig.siteTitle} diretamente
          </a>
        </section>
      </main>
    );
  }

  if (chatbotAccessCheck.blocked) {
    return (
      <ChatbotBlockedScreen
        siteTitle={siteTitleConfig.siteTitle}
        blockMessage={resolvedChatbotConfig.blockMessage}
        matchedAgent={chatbotAccessCheck.matchedAgent}
        reason={chatbotAccessCheck.reason}
      />
    );
  }

  if (geoBlockCheck?.blocked) {
    return (
      <GeoBlockedScreen
        siteTitle={siteTitleConfig.siteTitle}
        blockMessage={geoBlockCheck.blockMessage}
        matchedCity={geoBlockCheck.matchedCity}
        matchedCidr={geoBlockCheck.matchedCidr}
        detectedCity={geoBlockCheck.detectedCity}
        reason={geoBlockCheck.reason}
      />
    );
  }

  const isBureaucratUser =
    hasBureaucratPrivileges(currentUser, auth.currentUser?.email) &&
    Boolean(auth.currentUser || currentUser?.role === 'bureaucrat' || currentUser?.role === 'sysop');

  const signedInEmail = auth.currentUser?.email || currentUser?.email || null;
  const isExtensionsStartupBlocked =
    !isBureaucratUser && (!hasLoadedFromFirebase || Boolean(extensionsLoadError));

  if (isExtensionsStartupBlocked) {
    const gateMode: 'loading' | 'failed' =
      isLoadingExtensions && !hasAttemptedInitialLoad && !extensionsLoadError ? 'loading' : 'failed';
    return (
      <ExtensionsLoadFailureScreen
        mode={gateMode}
        errorMessage={extensionsLoadError}
        googleUserEmail={signedInEmail}
        isNonBureaucratSignedIn={Boolean(signedInEmail && !isBureaucratUser)}
        siteTitle={siteTitleConfig.siteTitle}
        onRetryLoad={async () => {
          await retryLoadExtensions();
        }}
      />
    );
  }

  const handleDisableMaintenance = async () => {
    const ext = extensions.find(e => e.id === 'ext-maintenance-mode');
    if (!ext) return;
    await saveExtension({
      ...ext,
      config: ext.config.map(c =>
        c.key === '$wgMaintenanceModeActive' ? { ...c, value: false } : c
      ),
    });
  };

  if (maintenanceConfig.isMaintenanceActive && !isBureaucratUser) {
    return (
      <MaintenanceScreen
        currentUser={currentUser}
        googleUserEmail={signedInEmail}
        isBureaucrat={isBureaucratUser}
        onBypassToAdmin={() => {
          setCurrentView('bureaucrats');
          window.location.hash = '#/burocratas';
        }}
        onDisableMaintenance={handleDisableMaintenance}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200">
      {/* Bureaucrat override banner when startup extension loading from Firebase failed */}
      {extensionsLoadError && isBureaucratUser && (
        <section
          data-testid="bureaucrat-extensions-error-banner"
          role="alert"
          aria-live="assertive"
          aria-label="Aviso de falha ao carregar extensões"
          className="bg-rose-700 text-white px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong>Falha ao carregar extensões na abertura do Wiki:</strong> {extensionsLoadError} — Acesso liberado exclusivamente pelo login de Burocrata.
          </span>
          <div role="group" aria-label="Ações de recuperação e navegação de extensões" className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              role="button"
              aria-label="Tentar recarregar configurações de extensões"
              onClick={() => {
                retryLoadExtensions();
              }}
              className="px-2.5 py-1 bg-rose-900 hover:bg-rose-950 text-white rounded font-semibold transition-colors cursor-pointer"
            >
              Tentar Recarregar
            </button>
            <button
              type="button"
              role="button"
              aria-label="Navegar para a Página dos Burocratas"
              onClick={() => {
                setCurrentView('bureaucrats');
                window.location.hash = '#/burocratas';
              }}
              className="px-2.5 py-1 bg-white text-rose-800 rounded font-semibold hover:bg-rose-50 transition-colors cursor-pointer"
            >
              Página dos Burocratas
            </button>
          </div>
        </section>
      )}

      {/* Bureaucrat indicator when maintenance mode is active */}
      {maintenanceConfig.isMaintenanceActive && isBureaucratUser && (
        <section
          role="status"
          aria-live="polite"
          aria-label="Indicador de modo de manutenção ativo"
          className="bg-amber-600 text-white px-4 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong>Modo de Manutenção Ativo:</strong> Visitantes gerais estão bloqueados conforme configuração do Firebase. Você possui acesso livre como Burocrata.
          </span>
          <button
            type="button"
            role="button"
            aria-label="Navegar para gerenciar extensão de manutenção na Página dos Burocratas"
            onClick={() => {
              setCurrentView('bureaucrats');
              window.location.hash = '#/burocratas';
            }}
            className="px-2.5 py-0.5 bg-white text-amber-800 rounded font-semibold hover:bg-amber-50 transition-colors cursor-pointer"
          >
            Gerenciar Extensão na Página dos Burocratas
          </button>
        </section>
      )}

      {/* Global Header */}
      {!(isZenMode && currentView === 'reader') && (
        <Header
          currentView={currentView}
          activeSpecialPage={specialPageName}
          onSelectView={view => handleUnifiedNavView(view as UnifiedRootNavId)}
          currentUser={currentUser}
          onUserChanged={setCurrentUser}
          onNavigateArticle={handleNavigateArticle}
          onOpenSearch={handleOpenSearch}
          onOpenNewArticle={() => setIsNewArticleModalOpen(true)}
          activeArticleSlug={activeArticleSlug}
          readingProgress={readingProgress}
          onOpenChat={() => setIsChatOpen(true)}
          onOpenDirectory={() => {
            setCurrentView('directory');
            window.location.hash = '#/usuarios';
          }}
          onOpenMyUserPage={() => {
            if (currentUser) {
              setSelectedUserForPage(currentUser);
              setUserPageInitialTab('pagina');
              setCurrentView('user_page');
              window.location.hash = '#/minha-pagina';
            }
          }}
          onOpenChecklist={() => setIsChecklistOpen(true)}
          onRandomArticle={handleRandomArticle}
          onOpenAppOptions={() => setIsAppModalOpen(true)}
          onOpenDiff={handleOpenDiff}
        />
      )}

      {/* Floating Google Quick Login Popup (Top Right Corner) */}
      {isGoogleOneTapEnabled && !(isZenMode && currentView === 'reader') && (
        <GoogleOneTapPopup
          currentUser={currentUser}
          onUserChanged={setCurrentUser}
        />
      )}

      {/* Global SiteNotice Banner (top of all wiki pages for all users) */}
      {!(isZenMode && currentView === 'reader') && (
        <GlobalSiteNoticeBanner
          onNavigateHash={hashUrl => {
            window.location.hash = hashUrl;
          }}
        />
      )}

      {/* Wikidiota Parody Theme Satirical Chronicle Banner */}
      {isParodyBannerEnabled && !(isZenMode && currentView === 'reader') && <WikidiotaParodyBanner />}

      {/* Main View Container */}
      <main role="main" aria-label="Conteúdo principal da enciclopédia" className="flex-1">
        {currentView === 'home' && (
          <section role="region" aria-label="Página inicial da enciclopédia">
            <HomeScreen
              currentUser={currentUser}
              onNavigateArticle={handleNavigateArticle}
              onEditArticle={handleOpenEdit}
              onOpenNewArticle={() => setIsNewArticleModalOpen(true)}
              onRandomArticle={handleRandomArticle}
              onOpenRecentChanges={() => {
                setCurrentView('recent_changes');
                window.location.hash = '#/mudancas-recentes';
              }}
              onOpenImportPage={() => {
                setCurrentView('import');
                window.location.hash = '#/importar';
              }}
            />
          </section>
        )}

        {currentView === 'reader' && (
          <section role="region" aria-label={`Leitura do artigo ${activeArticleSlug}`}>
            <ErrorBoundary
              fallbackTitle="Erro ao renderizar o artigo"
              onReset={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
            >
              <ArticleViewer
                key={activeArticleSlug}
                slug={activeArticleSlug}
                currentUser={currentUser}
                onNavigate={handleNavigateArticle}
                onEdit={handleOpenEdit}
                onHistory={handleOpenHistory}
                onDiff={handleOpenDiff}
                onNewArticle={() => setIsNewArticleModalOpen(true)}
                onProgressChange={setReadingProgress}
                onOpenChecklist={() => setIsChecklistOpen(true)}
                onRandomArticle={handleRandomArticle}
                onSearch={handleOpenSearch}
                isZenMode={isZenMode}
                onZenModeChange={setIsZenMode}
              />
            </ErrorBoundary>
          </section>
        )}

        {currentView === 'directory' && (
          <section role="region" aria-label="Diretório de usuários da comunidade">
            {isUserDirectoryEnabled ? (
              <UserDirectory
                currentUser={currentUser}
                onOpenUserPage={user => {
                  setSelectedUserForPage(user);
                  setUserPageInitialTab('pagina');
                  setCurrentView('user_page');
                  window.location.hash = `#/usuario/${encodeURIComponent(user.username + (user.userTag || ''))}`;
                }}
                onOpenUserContributions={user => {
                  setSelectedUserForPage(user);
                  setUserPageInitialTab('contribuicoes');
                  setCurrentView('user_page');
                  window.location.hash = `#/usuario/${encodeURIComponent(user.username + (user.userTag || ''))}/contribuicoes`;
                }}
                onStartChatWithUser={user => {
                  if (!isCommunityChatEnabled) return;
                  setChatTargetUser(user);
                  setIsChatOpen(true);
                }}
              />
            ) : (
              <DisabledExtensionView
                extensionName="UserDirectoryProfiles"
                featureLabel="Diretório de Usuários"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}

        {currentView === 'user_page' && (
          <section role="region" aria-label="Página pessoal e discussão de usuário">
            {isUserDirectoryEnabled ? (
              <UserPageView
                targetUser={selectedUserForPage || currentUser || {
                  id: 'mafersao1100',
                  username: 'Mafersao',
                  userTag: '#1100',
                  role: 'bureaucrat',
                  editCount: 5,
                  avatar: 'MA',
                  email: 'mafersao1100@gmail.com',
                }}
                currentUser={currentUser}
                initialTab={userPageInitialTab}
                onBack={() => {
                  setCurrentView('reader');
                  window.location.hash = `#/wiki/${encodeURIComponent(activeArticleSlug)}`;
                }}
                onNavigateArticle={handleNavigateArticle}
                onOpenHistory={handleOpenHistory}
                onOpenDiff={handleOpenDiff}
                onOpenRecentChanges={() => {
                  setCurrentView('recent_changes');
                  window.location.hash = '#/mudancas-recentes';
                }}
                onOpenSpecialContributions={username => {
                  const target = `Contributions:${username}`;
                  setSpecialPageName(target);
                  setCurrentView('special');
                  window.location.hash = `#/special/${encodeURIComponent(target)}`;
                }}
                onStartChat={user => {
                  if (!isCommunityChatEnabled) return;
                  setChatTargetUser(user);
                  setIsChatOpen(true);
                }}
              />
            ) : (
              <DisabledExtensionView
                extensionName="UserDirectoryProfiles"
                featureLabel="Páginas Pessoais de Usuários"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}

        {currentView === 'editor' && (
          <section role="region" aria-label={`Editor de artigo para ${activeArticleSlug}`}>
            <WikiEditor
              slug={activeArticleSlug}
              currentUser={currentUser}
              initialWikitext={pendingNewArticle?.slug === activeArticleSlug ? pendingNewArticle.wikitext : undefined}
              initialTitle={pendingNewArticle?.slug === activeArticleSlug ? pendingNewArticle.title : undefined}
              initialMode={pendingNewArticle?.slug === activeArticleSlug ? pendingNewArticle.editorMode : undefined}
              onSaved={slug => {
                setPendingNewArticle(null);
                setActiveArticleSlug(slug);
                setCurrentView('reader');
                window.location.hash = `#/wiki/${encodeURIComponent(slug)}`;
              }}
              onCancel={() => {
                setPendingNewArticle(null);
                setCurrentView('reader');
                window.location.hash = `#/wiki/${encodeURIComponent(activeArticleSlug)}`;
              }}
            />
          </section>
        )}

        {currentView === 'history' && (
          <section role="region" aria-label={`Histórico de revisões de ${activeArticleSlug}`}>
            {isHistoryEnabled ? (
              <ArticleHistory
                slug={activeArticleSlug}
                currentUser={currentUser}
                onNavigateArticle={handleNavigateArticle}
                onBackToReader={() => handleNavigateArticle(activeArticleSlug)}
                onEditArticle={handleOpenEdit}
                initialDiffNewId={
                  historyDiffTarget?.slug === activeArticleSlug
                    ? historyDiffTarget.diffRevId
                    : undefined
                }
                initialDiffOldId={
                  historyDiffTarget?.slug === activeArticleSlug
                    ? historyDiffTarget.oldRevId
                    : undefined
                }
              />
            ) : (
              <DisabledExtensionView
                extensionName="DiffLedger"
                featureLabel="Histórico de Revisões & Diffs"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}

        {currentView === 'bureaucrats' && (
          <section role="region" aria-label="Página dos burocratas e gerenciamento de extensões">
            <BureaucratPage
              currentUser={currentUser}
              onUserChanged={setCurrentUser}
              onBackToWiki={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
              onOpenAdminConsole={tab => {
                if (tab) setAdminSubTab(tab);
                setCurrentView('dev_admin');
                window.location.hash = '#/admin';
              }}
              onOpenImportPage={() => {
                setCurrentView('import');
                window.location.hash = '#/importar';
              }}
              onOpenUserPage={user => {
                setSelectedUserForPage(user);
                setCurrentView('user_page');
                window.location.hash = `#/usuario/${encodeURIComponent(user.username + (user.userTag || ''))}`;
              }}
              onStartChatWithUser={user => {
                setChatTargetUser(user);
                setIsChatOpen(true);
              }}
              initialTab={bureaucratInitialTab}
            />
          </section>
        )}

        {currentView === 'portal' && (
          <section role="region" aria-label={`Portal temático ${activePortal}`}>
            <PortalView
              portalType={activePortal}
              currentUser={currentUser}
              onNavigateHome={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
              onNavigateArticle={handleNavigateArticle}
              onOpenExtensionsManager={() => {
                setCurrentView('bureaucrats');
                window.location.hash = '#/burocratas';
              }}
            />
          </section>
        )}

        {currentView === 'image_editor' && (
          <section role="region" aria-label="Editor de Imagens JSON (Paint)" className="py-4 px-2 sm:px-4">
            <JsonImageEditor
              currentUser={currentUser}
              mode="standalone"
              onBackToWiki={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
            />
          </section>
        )}

        {currentView === 'import' && (
          <section role="region" aria-label="Página de importação de artigos">
            <ImportPage
              currentUser={currentUser}
              onUserChanged={setCurrentUser}
              onNavigateArticle={handleNavigateArticle}
              onBackToWiki={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
              onOpenSpecialPages={() => {
                setSpecialPageName('SpecialPages');
                setCurrentView('special');
                window.location.hash = '#/special/SpecialPages';
              }}
              onOpenBureaucrats={() => {
                setCurrentView('bureaucrats');
                window.location.hash = '#/burocratas';
              }}
              onOpenAdminConsole={tab => {
                if (tab) setAdminSubTab(tab);
                setCurrentView('dev_admin');
                window.location.hash = '#/admin';
              }}
            />
          </section>
        )}

        {currentView === 'dev_admin' && (
          <section role="region" aria-label="Painel de administração e desenvolvedor">
            <DevAdminDashboard
              activeArticleSlug={activeArticleSlug}
              currentUser={currentUser}
              onUserChanged={setCurrentUser}
              onNavigateArticle={handleNavigateArticle}
              onOpenDiff={handleOpenDiff}
              onOpenImportPage={() => {
                setCurrentView('import');
                window.location.hash = '#/importar';
              }}
              onOpenUserPageTab={tab => {
                const target = currentUser || {
                  id: 'mafersao1100',
                  username: 'Mafersao',
                  userTag: '#1100',
                  role: 'bureaucrat' as const,
                  editCount: 5,
                  avatar: 'MA',
                  email: 'mafersao1100@gmail.com',
                };
                setSelectedUserForPage(target);
                setUserPageInitialTab(tab);
                setCurrentView('user_page');
                window.location.hash = `#/usuario/${encodeURIComponent(target.username + (target.userTag || ''))}${tab !== 'pagina' ? `/${tab}` : ''}`;
              }}
              onOpenSpecialPage={pageId => {
                if (pageId === 'Random') {
                  handleRandomArticle();
                  return;
                }
                if (pageId === 'Bureaucrats') {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                  return;
                }
                const targetPage = pageId === 'ExportXml' ? 'SpecialPages' : pageId;
                setSpecialPageName(targetPage);
                setCurrentView('special');
                window.location.hash = `#/special/${encodeURIComponent(targetPage)}`;
              }}
              onOpenRecentChanges={() => {
                setCurrentView('recent_changes');
                window.location.hash = '#/mudancas-recentes';
              }}
              onOpenUserDirectory={() => {
                setCurrentView('directory');
                window.location.hash = '#/usuarios';
              }}
              onOpenRecentArticles={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
              onOpenBureaucratsDirectory={() => {
                setBureaucratInitialTab('bureaucrats');
                setCurrentView('bureaucrats');
                window.location.hash = '#/burocratas';
              }}
              onOpenNavView={handleUnifiedNavView}
              onBackToReader={() => {
                setCurrentView('reader');
                window.location.hash = `#/wiki/${encodeURIComponent(activeArticleSlug)}`;
              }}
              initialTab={adminSubTab}
            />
          </section>
        )}

        {currentView === 'explorer' && (
          <section role="region" aria-label="Navegador unificado de arquivos">
            <UnifiedRootExplorer
              currentUser={currentUser}
              onNavigateView={handleUnifiedNavView}
              onOpenAdminTab={tabId => {
                setAdminSubTab(tabId);
                setCurrentView('dev_admin');
                window.location.hash = '#/admin';
              }}
              onOpenUserPageTab={tab => {
                const target = currentUser || {
                  id: 'mafersao1100',
                  username: 'Mafersao',
                  userTag: '#1100',
                  role: 'bureaucrat' as const,
                  editCount: 5,
                  avatar: 'MA',
                  email: 'mafersao1100@gmail.com',
                };
                setSelectedUserForPage(target);
                setUserPageInitialTab(tab);
                setCurrentView('user_page');
                window.location.hash = `#/usuario/${encodeURIComponent(target.username + (target.userTag || ''))}${tab !== 'pagina' ? `/${tab}` : ''}`;
              }}
              onOpenSpecialPage={pageId => {
                if (pageId === 'Random') {
                  handleRandomArticle();
                  return;
                }
                if (pageId === 'Bureaucrats') {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                  return;
                }
                const targetPage = pageId === 'ExportXml' ? 'SpecialPages' : pageId;
                setSpecialPageName(targetPage);
                setCurrentView('special');
                window.location.hash = `#/special/${encodeURIComponent(targetPage)}`;
              }}
              onOpenRecentChanges={() => {
                setCurrentView('recent_changes');
                window.location.hash = '#/mudancas-recentes';
              }}
              onOpenUserDirectory={() => {
                setCurrentView('directory');
                window.location.hash = '#/usuarios';
              }}
              onOpenRecentArticles={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
              onOpenBureaucratsDirectory={() => {
                setBureaucratInitialTab('bureaucrats');
                setCurrentView('bureaucrats');
                window.location.hash = '#/burocratas';
              }}
              onBackToHome={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
              }}
            />
          </section>
        )}

        {currentView === 'recent_changes' && (
          <section role="region" aria-label="Mudanças recentes da enciclopédia">
            {isRecentChangesEnabled ? (
              <RecentChangesPage
                onNavigateArticle={handleNavigateArticle}
                onOpenHistory={handleOpenHistory}
                onOpenDiff={handleOpenDiff}
                onOpenUser={handleOpenUserByUsername}
                onOpenSpecialPages={() => {
                  setSpecialPageName('SpecialPages');
                  setCurrentView('special');
                  window.location.hash = '#/special/SpecialPages';
                }}
                onOpenCategoryExplorer={() => {
                  setSpecialPageName('CategoryExplorer');
                  setCurrentView('special');
                  window.location.hash = '#/special/CategoryExplorer';
                }}
              />
            ) : (
              <DisabledExtensionView
                extensionName="EventStreams"
                featureLabel="Mudanças Recentes"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}

        {currentView === 'special' && (
          <section role="region" aria-label={`Central de páginas especiais: ${specialPageName}`}>
            {isSpecialPagesEnabled ? (
              <SpecialPagesHub
                initialSpecialPage={specialPageName}
                currentUser={currentUser}
                onNavigateArticle={handleNavigateArticle}
                onOpenEdit={handleOpenEdit}
                onOpenHistory={handleOpenHistory}
                onOpenDiff={handleOpenDiff}
                onOpenUser={handleOpenUserByUsername}
                onRandomArticle={handleRandomArticle}
              />
            ) : (
              <DisabledExtensionView
                extensionName="SpecialPagesHub"
                featureLabel="Central de Páginas Especiais"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}

        {currentView === 'search' && (
          <section role="region" aria-label="Resultados de busca">
            {isCirrusSearchEnabled ? (
              <SearchResults
                initialQuery={searchQuery}
                activeArticleSlug={activeArticleSlug}
                onNavigateArticle={handleNavigateArticle}
                onOpenDiff={handleOpenDiff}
                onRandomArticle={handleRandomArticle}
              />
            ) : (
              <DisabledExtensionView
                extensionName="CirrusSearch"
                featureLabel="Busca Full-Text & Sugestões"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}

        {currentView === 'promo_video' && (
          <section role="region" aria-label="Estúdio de vídeo promocional">
            {isPromoVideoEnabled ? (
              <PromoVideoStudio
                onBack={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
              />
            ) : (
              <DisabledExtensionView
                extensionName="PromoVideoStudio"
                featureLabel="Estúdio de Vídeo Comercial"
                onGoHome={() => {
                  setCurrentView('home');
                  window.location.hash = '#/home';
                }}
                onManageExtensions={() => {
                  setCurrentView('bureaucrats');
                  window.location.hash = '#/burocratas';
                }}
              />
            )}
          </section>
        )}
        {currentView === 'privacy_center' && (
          <section role="region" aria-label="Central de Privacidade, LGPD, Marco Civil e Leis Europeias">
            <PrivacyCenterPage
              currentUser={currentUser}
              initialTab={privacyCenterTab}
              onBackToHome={() => {
                setCurrentView('home');
                window.location.hash = '#/home';
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onNavigateLgpdArticle={() => handleNavigateArticle(LGPD_INVESTIGATION_SLUG)}
            />
          </section>
        )}
      </main>

      {/* Global WikiZero / NotMediaWiki Footer with 88x31 Buttons & Display Mode Controls */}
      {!(isZenMode && currentView === 'reader') && (
        <WikiFooter
          onNavigateHome={() => {
            setCurrentView('home');
            window.location.hash = '#/home';
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onNavigateLgpd={() => handleNavigateArticle(LGPD_INVESTIGATION_SLUG)}
          onNavigateRecentChanges={() => {
            setCurrentView('recent_changes');
            window.location.hash = '#/mudancas-recentes';
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onNavigateCategories={() => {
            setSpecialPageName('CategoryExplorer');
            setCurrentView('special');
            window.location.hash = '#/special/CategoryExplorer';
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenPrivacyCenter={(tab = 'politica') => {
            const tabHashMap: Record<PrivacyCenterTab, string> = {
              politica: '#/privacidade',
              direitos: '#/direitos-lgpd',
              cookies: '#/cookies',
              leis: '#/transparencia',
              denuncia: '#/denunciar-conteudo',
            };
            setPrivacyCenterTab(tab);
            setCurrentView('privacy_center');
            window.location.hash = tabHashMap[tab];
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          deviceMode={deviceMode}
          onChangeDeviceMode={setDeviceMode}
          onOpenAppOptions={() => setIsAppModalOpen(true)}
        />
      )}

      {/* Modal to add new article */}
      <NewArticleModal
        isOpen={isNewArticleModalOpen}
        onClose={() => setIsNewArticleModalOpen(false)}
        onCreate={(slug, title, initialWikitext, namespace, editorMode) => {
          setPendingNewArticle({
            slug,
            title,
            wikitext: initialWikitext,
            namespace,
            editorMode,
          });
          setActiveArticleSlug(slug);
          setCurrentView('editor');
          window.location.hash = `#/edit/${encodeURIComponent(slug)}`;
        }}
      />

      {/* 3.05.3.af & 3.05.8.b - Daily Checklist & Monthly Points Modal */}
      {isDailyChecklistEnabled && (
        <DailyChecklistModal
          isOpen={isChecklistOpen}
          onClose={() => setIsChecklistOpen(false)}
          currentUser={currentUser}
          onUserChanged={setCurrentUser}
          onNavigateToArticle={handleNavigateArticle}
          onNavigateToEditor={slug => handleOpenEdit(slug || 'MediaWiki')}
        />
      )}

      {/* Real-time Chat Drawer */}
      {isCommunityChatEnabled && (
        <ChatDrawer
          currentUser={currentUser}
          isOpen={isChatOpen}
          onClose={() => setIsChatOpen(false)}
          targetUserForNewChat={chatTargetUser}
          onClearTargetUser={() => setChatTargetUser(null)}
        />
      )}

      {/* Offline connectivity indicator */}
      {isPwaAppEnabled && <OfflineIndicator />}

      {/* Theme Appearance Extension Modal */}
      {isThemeAppearanceEnabled && <ThemeSelectorModal />}

      {/* Mobile & Desktop App Install & Mode Options Modal */}
      {isPwaAppEnabled && (
        <AppInstallModal
          isOpen={isAppModalOpen}
          onClose={() => setIsAppModalOpen(false)}
          deviceMode={deviceMode}
          onChangeDeviceMode={setDeviceMode}
        />
      )}

      {/* Mobile Bottom Tab Bar */}
      {isMobileFrontendEnabled && !(isZenMode && currentView === 'reader') && (
        <MobileAppNavBar
          currentView={currentView}
          deviceMode={deviceMode}
          onSelectHome={() => {
            setCurrentView('home');
            window.location.hash = '#/home';
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelectReader={() => {
            setCurrentView('reader');
            window.location.hash = `#/wiki/${encodeURIComponent(activeArticleSlug)}`;
          }}
          onFocusSearch={() => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            const searchInput = document.querySelector<HTMLInputElement>('header input[type="text"]');
            if (searchInput) {
              setTimeout(() => searchInput.focus(), 180);
            } else {
              setCurrentView('search');
              window.location.hash = '#/search';
            }
          }}
          onRandomArticle={handleRandomArticle}
          onOpenAppOptions={() => setIsAppModalOpen(true)}
        />
      )}

      {/* Floating Chat Trigger Button */}
      {isCommunityChatEnabled && !isChatOpen && !(isZenMode && currentView === 'reader') && (
        <button
          type="button"
          role="button"
          aria-label="Abrir Chat Comunitário em Tempo Real"
          onClick={() => setIsChatOpen(true)}
          className={`fixed ${
            deviceMode === 'mobile'
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]'
              : deviceMode === 'desktop' || deviceMode === 'tv'
                ? 'bottom-5'
                : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5'
          } right-3 sm:right-5 z-40 min-h-[44px] min-w-[44px] p-3 sm:px-3.5 sm:py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-transform hover:scale-105 active:scale-95`}
          title="Abrir Chat em Tempo Real"
        >
          <MessageSquare className="w-4 h-4" aria-hidden="true" />
          <span className="text-xs font-bold hidden sm:inline">Chat Comunitário</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
        </button>
      )}
      <PrivacyConsentBanner
        currentUser={currentUser}
        onOpenPrivacyCenter={(tab = 'politica') => {
          const tabHashMap: Record<PrivacyCenterTab, string> = {
            politica: '#/privacidade',
            direitos: '#/direitos-lgpd',
            cookies: '#/cookies',
            leis: '#/transparencia',
            denuncia: '#/denunciar-conteudo',
          };
          setPrivacyCenterTab(tab);
          setCurrentView('privacy_center');
          window.location.hash = tabHashMap[tab];
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* Startup Extension Config Loading Indicator (non-blocking tiny badge if still syncing initially) */}
      {isLoadingExtensions && (
        <span className="sr-only" role="status" aria-label="Status de carregamento das configurações de extensões">
          Carregando configurações de extensões do Firebase...
        </span>
      )}
    </div>
  );
};

interface DisabledExtensionViewProps {
  extensionName: string;
  featureLabel: string;
  onGoHome: () => void;
  onManageExtensions: () => void;
}

const DisabledExtensionView: React.FC<DisabledExtensionViewProps> = ({
  extensionName,
  featureLabel,
  onGoHome,
  onManageExtensions,
}) => (
  <section
    data-testid={`disabled-view-${extensionName}`}
    role="region"
    aria-label={`Recurso indisponível: ${featureLabel}`}
    className="max-w-xl mx-auto my-12 px-4"
  >
    <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl p-6 text-center space-y-4 shadow-sm">
      <div className="text-xs font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400">
        Extensão Desativada: {extensionName}
      </div>
      <h2 className="text-lg font-serif font-bold text-slate-900 dark:text-slate-100">
        {featureLabel} indisponível no momento
      </h2>
      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
        Este recurso foi desativado no Gerenciador de Extensões do Wiki. Burocratas podem reativá-lo a qualquer momento na Página dos Burocratas.
      </p>
      <div role="group" aria-label="Navegação alternativa para extensão desativada" className="flex flex-wrap items-center justify-center gap-2 pt-1">
        <button
          type="button"
          role="button"
          aria-label="Voltar para a Página Inicial"
          onClick={onGoHome}
          className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
        >
          Voltar ao Início
        </button>
        <button
          type="button"
          role="button"
          aria-label="Navegar para gerenciar extensões na Página dos Burocratas"
          onClick={onManageExtensions}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Gerenciar em Burocratas
        </button>
      </div>
    </div>
  </section>
);

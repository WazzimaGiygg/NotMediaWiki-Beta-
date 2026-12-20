import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn();
const mockDeleteDoc = vi.fn();

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]', options: {} })),
  getApp: vi.fn(() => ({ name: '[DEFAULT]', options: {} })),
}));

vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({
    currentUser: {
      uid: 'bureaucrat-uid-1',
      email: 'pedrohenriquecardonaperes@gmail.com',
      emailVerified: true,
    },
  })),
  GoogleAuthProvider: class MockGoogleAuthProvider {
    setCustomParameters = vi.fn();
  },
  signInWithPopup: vi.fn(),
  signInWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(() => () => {}),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({ type: 'firestore' })),
  collection: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  query: vi.fn((target: unknown) => target),
  limit: vi.fn((n: number) => ({ limit: n })),
  where: vi.fn(() => ({})),
  orderBy: vi.fn(() => ({})),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  getDocFromServer: vi.fn(async () => ({ exists: () => true, data: () => ({}) })),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  onSnapshot: vi.fn(() => () => {}),
}));

import {
  buildDocumentTextFileEntry,
  classifyAdminRequestAsDocumentFile,
  classifyBotVerifierAsExecutableApp,
  classifyExtensionAsEditableAppFile,
  classifyJsonAsTextFile,
  classifyVpnTelemetryVerifierAsExecutableApp,
  deleteTextFileDocumentFromFirestore,
  FIRESTORE_COLLECTION_FOLDERS,
  getReadableFileClassification,
  getRootCollectionFolders,
  isAdminRequestDocumentPath,
  isBotExecutablePath,
  isEditableExtensionPath,
  isVpnTelemetryExecutablePath,
  listFirestoreDirectory,
  normalizeDocumentId,
  normalizeExplorerPath,
  parseAndValidateJsonObjectText,
  resolvePhysicalFirestorePath,
  saveTextFileDocumentToFirestore,
  sortExplorerEntries,
  SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
  SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
  SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
  SYSTEM_ADMIN_FOLDER_PATH,
  SYSTEM_ADMIN_LGPD_FOLDER_PATH,
  SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
  SYSTEM_BOT_VERIFIERS_FOLDER_PATH,
  SYSTEM_EXTENSIONS_INNER_FOLDER_PATH,
  SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH,
  SYSTEM_ROOT_FOLDER_PATH,
  SYSTEM_VPN_TELEMETRY_FOLDER_PATH,
} from '../src/services/firestoreExplorerService';
import { resolveUploadMimeType } from '../src/extensions/fileUploadExtension';
import { FirebaseFileExplorer } from '../src/components/admin/FirebaseFileExplorer';
import { ExtensionsFileExplorer } from '../src/components/admin/ExtensionsFileExplorer';
import { BotVerifiersFileExplorer } from '../src/components/admin/BotVerifiersFileExplorer';
import { BotManagementView } from '../src/components/admin/BotManagementView';
import { BotAgentManager } from '../src/components/admin/BotAgentManager';
import {
  evaluateVpnExecutableScope,
  VpnTelemetryFileExplorer,
} from '../src/components/admin/VpnTelemetryFileExplorer';
import { VpnAdminChecker } from '../src/components/admin/VpnAdminChecker';
import { AdminRequestsFileExplorer } from '../src/components/admin/AdminRequestsFileExplorer';
import { ArbitrationCouncil } from '../src/components/admin/ArbitrationCouncil';
import { CheckUserVerification } from '../src/components/admin/CheckUserVerification';
import { UnblockEvaluation } from '../src/components/admin/UnblockEvaluation';
import { AdminLgpdDashboard } from '../src/components/admin/AdminLgpdDashboard';
import { EmergencyContact } from '../src/components/admin/EmergencyContact';
import { LgpdRequestsProvider } from '../src/context/LgpdRequestsContext';
import { ExtensionsManager } from '../src/components/ExtensionsManager';
import { FirebaseSync } from '../src/components/FirebaseSync';
import { DevAdminDashboard } from '../src/components/DevAdminDashboard';
import { AdminConsoleFileExplorer } from '../src/components/admin/AdminConsoleFileExplorer';
import {
  UNIFIED_EXPLORER_HASH,
  UNIFIED_ROOT_NAV_ENTRIES,
  getUnifiedRootNavEntries,
} from '../src/services/unifiedRootExplorerCatalog';
import { UnifiedRootNavButton } from '../src/components/UnifiedRootNavPopover';
import { UnifiedRootExplorer } from '../src/components/UnifiedRootExplorer';
import {
  ADMIN_EXPLORER_FOLDERS,
  ADMIN_EXPLORER_MODULES,
  classifyAdminConfigTab,
  getAdminExplorerBreadcrumbs,
  getAdminExplorerChildren,
  SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
  SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
  SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH,
  SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
  SYSTEM_DATABASE_FIREBASE_FOLDER_PATH,
  SYSTEM_INFRASTRUCTURE_FOLDER_PATH,
} from '../src/services/adminConsoleExplorerCatalog';
import {
  USER_PAGE_EXPLORER_ITEMS,
  classifyUserPageTab,
  getUserPageExplorerBreadcrumbs,
} from '../src/services/userPageExplorerCatalog';
import { UserPageFileExplorer } from '../src/components/UserPageFileExplorer';
import { UserPageView } from '../src/components/UserPageView';
import {
  SPECIAL_PAGE_EXPLORER_ITEMS,
  SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH,
  SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH,
  classifySpecialPage,
  getMonthlyLimitedEvents,
  getSpecialPagesBreadcrumbs,
} from '../src/services/specialPagesExplorerCatalog';
import { SpecialPagesFileExplorer } from '../src/components/SpecialPagesFileExplorer';
import { SpecialPagesHub } from '../src/components/SpecialPagesHub';
import { RecentChangesFileExplorer } from '../src/components/RecentChangesFileExplorer';
import { RecentChangesPage } from '../src/components/RecentChangesPage';
import {
  SYSTEM_ADMIN_ARTICLES_FOLDER_PATH,
  classifyArticleDocument,
  getArticlesExplorerBreadcrumbs,
  getMonthlyLimitedArticles,
} from '../src/services/articlesExplorerCatalog';
import { ArticlesFileExplorer } from '../src/components/ArticlesFileExplorer';
import {
  SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH,
  SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH,
  SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH,
  classifyUserDocument,
  getMonthlyLimitedUsers,
  getRecentArticlesExplorerBreadcrumbs,
  getUserDirectoryBreadcrumbs,
} from '../src/services/directoryExplorerCatalog';
import { UsersFileExplorer } from '../src/components/UsersFileExplorer';
import { DEFAULT_EXTENSIONS } from '../src/data/defaultExtensions';
import { botAgentService, DEFAULT_BOT_CONFIGS } from '../src/services/botAgentService';
import { botService, BOT_TREE_CONFIGS } from '../src/services/BotService';
import { Article, VpnDetectionLog, WikiEvent } from '../src/types';

describe('Firebase File Explorer & JSON/Collection Classification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('classifies all JSON files as text files (Arquivo texto / text/plain)', () => {
    expect(classifyJsonAsTextFile('config.json')).toEqual({
      classification: 'Arquivo texto',
      mimeType: 'text/plain',
      isJsonTextFile: true,
      isEditableApplicationFile: false,
      isExecutableApplication: false,
      displayExtension: '.json',
    });

    expect(classifyJsonAsTextFile('application/json')).toEqual({
      classification: 'Arquivo texto',
      mimeType: 'text/plain',
      isJsonTextFile: true,
      isEditableApplicationFile: false,
      isExecutableApplication: false,
      displayExtension: '.json',
    });

    expect(getReadableFileClassification('ext.json', 'application/json')).toBe('Arquivo texto');
    expect(getReadableFileClassification('manifest.json', 'application/octet-stream')).toBe('Arquivo texto');
    expect(resolveUploadMimeType('backup_wiki.json', 'application/json')).toBe('text/plain');
    expect(resolveUploadMimeType('dados.json', '')).toBe('text/plain');
    expect(resolveUploadMimeType('foto.png', 'image/png')).toBe('image/png');
  });

  it('classifies all Firestore collections as Pastas with accurate security policies', () => {
    const folders = getRootCollectionFolders(['custom_audit_folder']);
    expect(folders.length).toBe(FIRESTORE_COLLECTION_FOLDERS.length + 1);

    for (const folder of folders) {
      expect(folder.kind).toBe('folder');
      expect(folder.classification).toBe('Pasta');
      expect(folder.mimeType).toBe('inode/directory');
    }

    const revisionsFolder = folders.find(f => f.id === 'revisions');
    expect(revisionsFolder?.policy.updateAllowed).toBe(false);
    expect(revisionsFolder?.policy.deletable).toBe(false);

    const totpFolder = folders.find(f => f.id === 'user_totp_secrets');
    expect(totpFolder?.policy.restrictedList).toBe(true);
  });

  it('lists Firestore documents as Arquivo texto (.json) and exposes subcollection Pastas', async () => {
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'wazzimagiygg',
          data: () => ({
            title: 'WazzimaGiygg',
            slug: 'wazzimagiygg',
            updatedAt: '2026-12-10T10:00:00.000Z',
          }),
        },
      ],
    });

    const docs = await listFirestoreDirectory('articles');
    expect(docs).toHaveLength(1);
    expect(docs[0].name).toBe('wazzimagiygg.json');
    expect(docs[0].kind).toBe('file');
    expect(docs[0].classification).toBe('Arquivo texto');
    expect(docs[0].mimeType).toBe('text/plain');
    expect(docs[0].subcollections).toEqual(['revisions', 'versions']);
    expect(docs[0].sizeBytes).toBeGreaterThan(20);
    expect(docs[0].textContent).toContain('"title": "WazzimaGiygg"');

    // Inspecting document path as folder reveals both the document text file and its subcollections as Pastas
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      id: 'wazzimagiygg',
      data: () => ({ title: 'WazzimaGiygg' }),
    });
    const subEntries = await listFirestoreDirectory('articles/wazzimagiygg');
    const subFolders = subEntries.filter(e => e.kind === 'folder');
    expect(subFolders.map(f => f.name)).toEqual(['revisions', 'versions']);
    expect(subFolders.every(f => f.classification === 'Pasta')).toBe(true);
  });

  it('uses safe owner-only getDoc for restricted user_totp_secrets folder', async () => {
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      id: 'bureaucrat-uid-1',
      data: () => ({ enabled: true, issuer: 'NotMediaWiki' }),
    });

    const entries = await listFirestoreDirectory('user_totp_secrets');
    expect(mockGetDocs).not.toHaveBeenCalled();
    expect(mockGetDoc).toHaveBeenCalledTimes(1);
    expect(entries).toHaveLength(1);
    expect(entries[0].classification).toBe('Arquivo texto');
    expect(entries[0].name).toBe('bureaucrat-uid-1.json');
  });

  it('validates JSON text and enforces immutability policies on save/delete', async () => {
    expect(parseAndValidateJsonObjectText('[1,2,3]').valid).toBe(false);
    expect(parseAndValidateJsonObjectText('{ invalido').valid).toBe(false);
    expect(parseAndValidateJsonObjectText('{"ok": true}').valid).toBe(true);
    expect(normalizeDocumentId('meu_doc.json')).toBe('meu_doc');

    // Immutable folder blocks update & delete
    await expect(
      saveTextFileDocumentToFirestore('revisions', 'rev-1', '{"title":"edit"}', { isNew: false })
    ).rejects.toThrow();
    await expect(deleteTextFileDocumentFromFirestore('revisions/rev-1')).rejects.toThrow();
    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(mockDeleteDoc).not.toHaveBeenCalled();

    // Mutable folder allows save & delete
    mockSetDoc.mockResolvedValueOnce(undefined);
    const saved = await saveTextFileDocumentToFirestore(
      'wiki_metadata',
      'config.json',
      '{"siteName":"NotMediaWiki"}',
      { isNew: false }
    );
    expect(saved.name).toBe('config.json');
    expect(saved.classification).toBe('Arquivo texto');
    expect(mockSetDoc).toHaveBeenCalledTimes(1);

    mockDeleteDoc.mockResolvedValueOnce(undefined);
    await deleteTextFileDocumentFromFirestore('wiki_metadata/config');
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
  });

  it('sorts OS entries keeping Pastas before Arquivos texto', () => {
    const folderA = getRootCollectionFolders().find(f => f.id === 'articles')!;
    const folderZ = getRootCollectionFolders().find(f => f.id === 'users')!;
    const fileB = buildDocumentTextFileEntry('articles', 'alpha', { a: 1 });
    const fileC = buildDocumentTextFileEntry('articles', 'zeta', { a: 1, b: 'longer_payload' });

    const sortedAsc = sortExplorerEntries([fileC, folderZ, fileB, folderA], 'name', 'asc');
    expect(sortedAsc.map(i => i.id)).toEqual(['articles', 'users', 'alpha', 'zeta']);

    const sortedSizeDesc = sortExplorerEntries([fileB, folderZ, fileC], 'size', 'desc');
    expect(sortedSizeDesc[0].kind).toBe('folder');
    expect(sortedSizeDesc[1].id).toBe('zeta');
  });

  it('renders OS File Explorer inside FirebaseSync and Admin Firebase tab', () => {
    const adminUser = {
      id: 'bureaucrat-uid-1',
      username: 'Burocrata',
      role: 'bureaucrat' as const,
      editCount: 50,
      avatar: 'BR',
    };

    const explorerHtml = renderToStaticMarkup(
      <FirebaseFileExplorer currentUser={adminUser} onNavigateArticle={vi.fn()} />
    );
    expect(explorerHtml).toContain('data-testid="firebase-file-explorer"');
    expect(explorerHtml).toContain('Navegador de Arquivos do Banco de Dados Firebase');
    expect(explorerHtml).toContain('Firebase Cloud (/)');
    expect(explorerHtml).toContain('Pasta');
    expect(explorerHtml).toContain('Arquivo texto');
    expect(explorerHtml).toContain('articles');

    const syncHtml = renderToStaticMarkup(
      <FirebaseSync currentUser={adminUser} onNavigateArticle={vi.fn()} />
    );
    expect(syncHtml).toContain('data-testid="firebase-file-explorer"');

    const dashboardHtml = renderToStaticMarkup(
      <DevAdminDashboard
        activeArticleSlug="wazzimagiygg"
        currentUser={adminUser}
        onNavigateArticle={vi.fn()}
        onBackToReader={vi.fn()}
        initialTab="firebase"
      />
    );
    expect(dashboardHtml).toContain('data-testid="firebase-file-explorer"');
    expect(dashboardHtml).toContain('Firebase Cloud');
  });

  it('classifies all extensions as Arquivo de aplicação editável (.ext.json)', () => {
    expect(classifyExtensionAsEditableAppFile('Cite')).toEqual({
      classification: 'Arquivo de aplicação editável',
      mimeType: 'application/x-wiki-extension+json',
      isEditableApplicationFile: true,
      displayExtension: '.ext.json',
    });

    expect(classifyJsonAsTextFile('VisualEditor.ext.json')).toEqual({
      classification: 'Arquivo de aplicação editável',
      mimeType: 'application/x-wiki-extension+json',
      isJsonTextFile: true,
      isEditableApplicationFile: true,
      isExecutableApplication: false,
      displayExtension: '.ext.json',
    });

    expect(
      getReadableFileClassification('ext-site-title.ext.json', 'application/x-wiki-extension+json')
    ).toBe('Arquivo de aplicação editável');
    expect(isEditableExtensionPath('extensions')).toBe(true);
    expect(isEditableExtensionPath('sistema/extensões/Pasta das extensões')).toBe(true);
    expect(isEditableExtensionPath('articles')).toBe(false);
  });

  it('enforces hierarchy sistema > extensões > Pasta das extensões and resolves Firestore paths', async () => {
    expect(normalizeExplorerPath('/sistema/extensões/Pasta das extensões')).toBe(
      SYSTEM_EXTENSIONS_INNER_FOLDER_PATH
    );
    expect(resolvePhysicalFirestorePath('sistema/extensões/Pasta das extensões')).toBe('extensions');
    expect(resolvePhysicalFirestorePath('sistema/extensoes/pasta_das_extensoes/ext-cite')).toBe(
      'extensions/ext-cite'
    );

    const rootEntries = await listFirestoreDirectory('');
    const systemRoot = rootEntries.find(e => e.path === SYSTEM_ROOT_FOLDER_PATH);
    expect(systemRoot?.name).toBe('sistema');
    expect(systemRoot?.classification).toBe('Pasta');

    const systemEntries = await listFirestoreDirectory('sistema');
    const extParent = systemEntries.find(e => e.path === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH);
    expect(extParent?.name).toBe('extensões');
    expect(extParent?.classification).toBe('Pasta');

    const extParentEntries = await listFirestoreDirectory('sistema/extensões');
    const extInner = extParentEntries.find(e => e.path === SYSTEM_EXTENSIONS_INNER_FOLDER_PATH);
    expect(extInner?.name).toBe('Pasta das extensões');
    expect(extInner?.classification).toBe('Pasta');
    expect(extInner?.physicalCollectionPath).toBe('extensions');

    mockGetDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'ext-cite',
          data: () => ({
            id: 'ext-cite',
            name: 'Cite',
            enabled: true,
            lastUpdated: '2026-12-12',
          }),
        },
      ],
    });

    const innerFiles = await listFirestoreDirectory('sistema/extensões/Pasta das extensões');
    expect(innerFiles).toHaveLength(1);
    expect(innerFiles[0].name).toBe('ext-cite.ext.json');
    expect(innerFiles[0].classification).toBe('Arquivo de aplicação editável');
    expect(innerFiles[0].mimeType).toBe('application/x-wiki-extension+json');
    expect(innerFiles[0].extension).toBe('.ext.json');
    expect(innerFiles[0].physicalCollectionPath).toBe('extensions');

    mockSetDoc.mockResolvedValueOnce(undefined);
    const savedApp = await saveTextFileDocumentToFirestore(
      'sistema/extensões/Pasta das extensões',
      'ext-cite.ext.json',
      JSON.stringify({ id: 'ext-cite', name: 'Cite', enabled: false }),
      { isNew: false }
    );
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(savedApp.classification).toBe('Arquivo de aplicação editável');
    expect(savedApp.name).toBe('ext-cite.ext.json');
  });

  it('renders ExtensionsFileExplorer and integrates OS explorer tab inside ExtensionsManager', () => {
    const explorerHtml = renderToStaticMarkup(
      <ExtensionsFileExplorer
        extensions={DEFAULT_EXTENSIONS.slice(0, 4)}
        canManageExtensions={true}
        onToggleExtension={vi.fn()}
        onOpenEditModal={vi.fn()}
        onOpenConfigModal={vi.fn()}
        onOpenTestModal={vi.fn()}
        onOpenAddModal={vi.fn()}
        onDeleteCustomExtension={vi.fn()}
        onSaveExtensionJson={vi.fn(async () => {})}
        onRefreshFromCloud={vi.fn()}
      />
    );

    expect(explorerHtml).toContain('data-testid="extensions-file-explorer"');
    expect(explorerHtml).toContain('sistema');
    expect(explorerHtml).toContain('extensões');
    expect(explorerHtml).toContain('Pasta das extensões');
    expect(explorerHtml).toContain('Arquivo de aplicação editável');
    expect(explorerHtml).toContain('.ext.json');

    const adminUser = {
      id: 'bureaucrat-uid-1',
      username: 'Burocrata',
      role: 'bureaucrat' as const,
      editCount: 50,
      avatar: 'BR',
    };

    const managerHtml = renderToStaticMarkup(<ExtensionsManager currentUser={adminUser} />);
    expect(managerHtml).toContain('data-testid="extensions-os-explorer-tab"');
    expect(managerHtml).toContain('Navegador de Arquivos (sistema/extensões)');
  });

  it('classifies bot verifiers as Aplicativo executável (.bot.exe) inside sistema/Verificadores de Bots alongside nested extensions', async () => {
    expect(classifyBotVerifierAsExecutableApp('RecentAndAllVerifierBot')).toEqual({
      classification: 'Aplicativo executável',
      mimeType: 'application/x-wiki-bot-executable+json',
      isExecutableApplication: true,
      displayExtension: '.bot.exe',
    });

    expect(classifyJsonAsTextFile('RecentAndAllVerifierBot.bot.exe')).toEqual({
      classification: 'Aplicativo executável',
      mimeType: 'application/x-wiki-bot-executable+json',
      isJsonTextFile: true,
      isEditableApplicationFile: false,
      isExecutableApplication: true,
      displayExtension: '.bot.exe',
    });

    expect(
      getReadableFileClassification('CitationBot.bot.exe', 'application/x-wiki-bot-executable+json')
    ).toBe('Aplicativo executável');
    expect(isBotExecutablePath('bot_agents_config')).toBe(true);
    expect(isBotExecutablePath('sistema/Verificadores de Bots')).toBe(true);
    expect(isBotExecutablePath('extensions')).toBe(false);

    expect(normalizeExplorerPath('/sistema/Verificadores de Bots')).toBe(
      SYSTEM_BOT_VERIFIERS_FOLDER_PATH
    );
    expect(resolvePhysicalFirestorePath('sistema/Verificadores de Bots')).toBe('bot_agents_config');
    expect(resolvePhysicalFirestorePath('sistema/verificadores_bots/recent_and_all_bot')).toBe(
      'bot_agents_config/recent_and_all_bot'
    );

    const systemEntries = await listFirestoreDirectory('sistema');
    const botsFolder = systemEntries.find(e => e.path === SYSTEM_BOT_VERIFIERS_FOLDER_PATH);
    const extParent = systemEntries.find(e => e.path === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH);
    expect(botsFolder?.name).toBe('Verificadores de Bots');
    expect(botsFolder?.classification).toBe('Pasta');
    expect(extParent?.name).toBe('extensões');

    mockGetDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'recent_and_all_bot',
          data: () => ({
            id: 'recent_and_all_bot',
            name: 'RecentAndAllVerifierBot',
            enabled: true,
            executableClassification: 'Aplicativo executável',
          }),
        },
      ],
    });

    const botFiles = await listFirestoreDirectory('sistema/verificadores_bots');
    expect(botFiles).toHaveLength(1);
    expect(botFiles[0].name).toBe('recent_and_all_bot.bot.exe');
    expect(botFiles[0].classification).toBe('Aplicativo executável');
    expect(botFiles[0].mimeType).toBe('application/x-wiki-bot-executable+json');
    expect(botFiles[0].extension).toBe('.bot.exe');
  });

  it('includes RecentAndAllVerifierBot for verifying both recent and all articles', async () => {
    const agentBot = DEFAULT_BOT_CONFIGS.find(b => b.id === 'recent_and_all_bot');
    const treeBot = BOT_TREE_CONFIGS.find(b => b.id === 'recent_and_all_bot');
    expect(agentBot).toBeDefined();
    expect(agentBot?.executableClassification).toBe('Aplicativo executável');
    expect(agentBot?.settings.verificationScope).toBe('recent_and_all');
    expect(treeBot).toBeDefined();
    expect(treeBot?.executableClassification).toBe('Aplicativo executável');

    botAgentService.setArticleSaver(async () => ({ ok: true }));
    const nowIso = new Date().toISOString();
    const oldIso = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    const articles: Article[] = [
      {
        id: 'art-recent-1',
        slug: 'Artigo_Recente_Verificador',
        title: 'Artigo Recente Verificador',
        namespace: 0,
        summary: 'Recente',
        latestRevisionId: 'rev-r1',
        createdAt: nowIso,
        updatedAt: nowIso,
        categories: [],
        views: 1,
        wikitext:
          'Texto recente longo sem nenhuma fonte ou referência bibliográfica para validar a detecção do bot unificado em artigos recentes cadastrados na wiki.',
      },
      {
        id: 'art-old-1',
        slug: 'Artigo_Antigo_Verificador',
        title: 'Artigo Antigo Verificador',
        namespace: 0,
        summary: 'Antigo',
        latestRevisionId: 'rev-o1',
        createdAt: oldIso,
        updatedAt: oldIso,
        categories: [],
        views: 1,
        wikitext:
          'Texto antigo longo sem nenhuma fonte ou referência bibliográfica para validar a detecção do bot unificado quando o escopo selecionado for todos os artigos.',
      },
    ];

    const recentOnlyResults = await botAgentService.runScan(articles, {
      selectedBots: ['recent_and_all_bot'],
      verificationScope: 'recent',
      recentHours: 24,
      autoInsertTopWarnings: false,
    });
    expect(recentOnlyResults.some(r => r.articleSlug === 'Artigo_Recente_Verificador')).toBe(true);
    expect(recentOnlyResults.some(r => r.articleSlug === 'Artigo_Antigo_Verificador')).toBe(false);

    const allResults = await botAgentService.runScan(articles, {
      selectedBots: ['recent_and_all_bot'],
      verificationScope: 'all',
      recentHours: 24,
      autoInsertTopWarnings: false,
    });
    expect(allResults.some(r => r.articleSlug === 'Artigo_Recente_Verificador')).toBe(true);
    expect(allResults.some(r => r.articleSlug === 'Artigo_Antigo_Verificador')).toBe(true);

    const serviceAllResults = await botService.runScan(articles, {
      selectedBots: ['recent_and_all_bot'],
      verificationScope: 'all',
      autoInsertTopWarnings: false,
    });
    expect(serviceAllResults.some(r => r.articleSlug === 'Artigo_Antigo_Verificador')).toBe(true);
  });

  it('renders BotVerifiersFileExplorer and OS explorer tabs in BotManagementView and BotAgentManager', () => {
    const html = renderToStaticMarkup(
      <BotVerifiersFileExplorer
        configs={DEFAULT_BOT_CONFIGS}
        articles={[]}
        extensions={DEFAULT_EXTENSIONS.slice(0, 3)}
        onToggleBot={vi.fn()}
        onChangeBotMode={vi.fn()}
        onExecuteBotVerifier={vi.fn(async () => [])}
        onRefresh={vi.fn()}
      />
    );

    expect(html).toContain('data-testid="bot-verifiers-file-explorer"');
    expect(html).toContain('RecentAndAllVerifierBot.bot.exe');
    expect(html).toContain('Aplicativo executável');
    expect(html).toContain('Pasta das extensões');
    expect(html).toContain('Verificadores de Bots');

    const botMgmtHtml = renderToStaticMarkup(<BotManagementView />);
    expect(botMgmtHtml).toContain('data-testid="bots-os-explorer-tab"');
    expect(botMgmtHtml).toContain('Aplicativo executável');

    const botAgentHtml = renderToStaticMarkup(<BotAgentManager />);
    expect(botAgentHtml).toContain('data-testid="bots-agent-os-explorer-tab"');
    expect(botAgentHtml).toContain('Aplicativo executável');
  });

  it('classifies Verificador de VPN, Proxies e Auditoria Telemática as Aplicativo executável (.vpn.exe) inside sistema', async () => {
    expect(classifyVpnTelemetryVerifierAsExecutableApp('RecentAndAllNetworkBot')).toEqual({
      classification: 'Aplicativo executável',
      mimeType: 'application/x-wiki-vpn-executable+json',
      isExecutableApplication: true,
      displayExtension: '.vpn.exe',
    });

    expect(classifyJsonAsTextFile('RecentAndAllNetworkBot.vpn.exe')).toEqual({
      classification: 'Aplicativo executável',
      mimeType: 'application/x-wiki-vpn-executable+json',
      isJsonTextFile: true,
      isEditableApplicationFile: false,
      isExecutableApplication: true,
      displayExtension: '.vpn.exe',
    });

    expect(
      getReadableFileClassification('vpn-1.vpn.exe', 'application/x-wiki-vpn-executable+json')
    ).toBe('Aplicativo executável');
    expect(normalizeDocumentId('vpn-1.vpn.exe')).toBe('vpn-1');

    expect(isVpnTelemetryExecutablePath('vpn_detections')).toBe(true);
    expect(isVpnTelemetryExecutablePath('account_telemetry')).toBe(true);
    expect(isVpnTelemetryExecutablePath('system_telemetry')).toBe(true);
    expect(
      isVpnTelemetryExecutablePath('sistema/Verificador de VPN, Proxies e Auditoria Telemática')
    ).toBe(true);
    expect(isVpnTelemetryExecutablePath('extensions')).toBe(false);

    expect(
      normalizeExplorerPath('/sistema/Verificador de VPN, Proxies e Auditoria Telemática')
    ).toBe(SYSTEM_VPN_TELEMETRY_FOLDER_PATH);
    expect(resolvePhysicalFirestorePath(SYSTEM_VPN_TELEMETRY_FOLDER_PATH)).toBe('vpn_detections');
    expect(resolvePhysicalFirestorePath(`${SYSTEM_VPN_TELEMETRY_FOLDER_PATH}/vpn-log-1`)).toBe(
      'vpn_detections/vpn-log-1'
    );

    const systemEntries = await listFirestoreDirectory('sistema');
    const vpnFolder = systemEntries.find(e => e.path === SYSTEM_VPN_TELEMETRY_FOLDER_PATH);
    const botsFolder = systemEntries.find(e => e.path === SYSTEM_BOT_VERIFIERS_FOLDER_PATH);
    const extParent = systemEntries.find(e => e.path === SYSTEM_EXTENSIONS_PARENT_FOLDER_PATH);
    expect(vpnFolder?.name).toBe('Verificador de VPN, Proxies e Auditoria Telemática');
    expect(vpnFolder?.classification).toBe('Pasta');
    expect(botsFolder?.name).toBe('Verificadores de Bots');
    expect(extParent?.name).toBe('extensões');

    mockGetDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'vpn-log-recent',
          data: () => ({
            id: 'vpn-log-recent',
            ip: '185.220.101.5',
            isVpn: true,
            status: 'bloqueado',
            detectedAt: new Date().toISOString(),
          }),
        },
      ],
    });

    const vpnFiles = await listFirestoreDirectory(SYSTEM_VPN_TELEMETRY_FOLDER_PATH);
    expect(vpnFiles).toHaveLength(1);
    expect(vpnFiles[0].name).toBe('vpn-log-recent.vpn.exe');
    expect(vpnFiles[0].classification).toBe('Aplicativo executável');
    expect(vpnFiles[0].mimeType).toBe('application/x-wiki-vpn-executable+json');
    expect(vpnFiles[0].extension).toBe('.vpn.exe');
  });

  it('evaluates recent vs all VPN & proxy logs and renders VpnTelemetryFileExplorer & VpnAdminChecker', () => {
    const nowIso = new Date().toISOString();
    const oldIso = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    const sampleLogs: VpnDetectionLog[] = [
      {
        id: 'vpn-recent-flagged',
        username: 'AnonRecent',
        ip: '185.220.101.5',
        isVpn: true,
        isProxy: true,
        isTor: false,
        isDatacenter: true,
        riskScore: 88,
        confidence: 'critico',
        country: 'Países Baixos',
        timezoneMismatch: true,
        reasons: ['VPN + Datacenter + TZ divergente'],
        status: 'bloqueado',
        detectedAt: nowIso,
      },
      {
        id: 'vpn-old-flagged',
        username: 'OldProxyUser',
        ip: '45.142.120.10',
        isVpn: false,
        isProxy: true,
        isTor: false,
        isDatacenter: true,
        riskScore: 65,
        confidence: 'alto',
        country: 'Alemanha',
        timezoneMismatch: false,
        reasons: ['Proxy aberto antigo'],
        status: 'alerta',
        detectedAt: oldIso,
      },
    ];

    const recentEval = evaluateVpnExecutableScope(
      'recent_and_all_network_bot',
      sampleLogs,
      'recent',
      ['Moscou'],
      24
    );
    expect(recentEval.inspectedCount).toBe(1);
    expect(recentEval.flaggedCount).toBe(1);
    expect(recentEval.findings[0].log.id).toBe('vpn-recent-flagged');

    const allEval = evaluateVpnExecutableScope(
      'recent_and_all_network_bot',
      sampleLogs,
      'all',
      ['Moscou'],
      24
    );
    expect(allEval.inspectedCount).toBe(2);
    expect(allEval.flaggedCount).toBe(2);

    const explorerHtml = renderToStaticMarkup(
      <VpnTelemetryFileExplorer
        detections={sampleLogs}
        extensions={DEFAULT_EXTENSIONS.slice(0, 3)}
        onRunLiveVpnAudit={vi.fn(async () => sampleLogs[0])}
        onInspectDetection={vi.fn()}
        onDeleteDetection={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(explorerHtml).toContain('data-testid="vpn-telemetry-file-explorer"');
    expect(explorerHtml).toContain('RecentAndAllNetworkBot.vpn.exe');
    expect(explorerHtml).toContain('VpnConnectionGuard.vpn.exe');
    expect(explorerHtml).toContain('ProxyDetectorGuard.vpn.exe');
    expect(explorerHtml).toContain('TelematicAuditEngine.vpn.exe');
    expect(explorerHtml).toContain('Aplicativo executável');
    expect(explorerHtml).toContain('Pasta das extensões');
    expect(explorerHtml).toContain('Verificar Recentes');
    expect(explorerHtml).toContain('Verificar Todos');

    const adminCheckerHtml = renderToStaticMarkup(<VpnAdminChecker />);
    expect(adminCheckerHtml).toContain('data-testid="vpn-os-explorer-tab"');
    expect(adminCheckerHtml).toContain('Aplicativo executável');
    expect(adminCheckerHtml).toContain('Verificar Recentes');
    expect(adminCheckerHtml).toContain('Verificar Todos');
  });

  it('classifies ArbCom, CheckUser, Desbloqueio, LGPD and Emergência as adapted Pedido em documento inside sistema/administração', async () => {
    expect(classifyAdminRequestAsDocumentFile('arbitration_cases')).toEqual({
      classification: 'Pedido em documento (Arbitragem)',
      mimeType: 'application/x-wiki-request-arbitration+json',
      isAdminRequestDocument: true,
      displayExtension: '.arb.doc.json',
    });
    expect(classifyAdminRequestAsDocumentFile('checkuser_investigations')).toEqual({
      classification: 'Pedido em documento (CheckUser / Verificação)',
      mimeType: 'application/x-wiki-request-checkuser+json',
      isAdminRequestDocument: true,
      displayExtension: '.cu.doc.json',
    });
    expect(classifyAdminRequestAsDocumentFile('unblock_requests')).toEqual({
      classification: 'Pedido em documento (Desbloqueio)',
      mimeType: 'application/x-wiki-request-unblock+json',
      isAdminRequestDocument: true,
      displayExtension: '.unb.doc.json',
    });
    expect(classifyAdminRequestAsDocumentFile('data_removals')).toEqual({
      classification: 'Pedido em documento (Exclusão LGPD / Oversight)',
      mimeType: 'application/x-wiki-request-lgpd+json',
      isAdminRequestDocument: true,
      displayExtension: '.lgpd.doc.json',
    });
    expect(classifyAdminRequestAsDocumentFile('emergency_reports')).toEqual({
      classification: 'Pedido em documento (Emergência 24/7)',
      mimeType: 'application/x-wiki-request-emergency+json',
      isAdminRequestDocument: true,
      displayExtension: '.sos.doc.json',
    });

    expect(classifyJsonAsTextFile('arb-1.arb.doc.json').classification).toBe(
      'Pedido em documento (Arbitragem)'
    );
    expect(classifyJsonAsTextFile('cu-1.cu.doc.json').classification).toBe(
      'Pedido em documento (CheckUser / Verificação)'
    );
    expect(classifyJsonAsTextFile('unb-1.unb.doc.json').classification).toBe(
      'Pedido em documento (Desbloqueio)'
    );
    expect(classifyJsonAsTextFile('rem-1.lgpd.doc.json').classification).toBe(
      'Pedido em documento (Exclusão LGPD / Oversight)'
    );
    expect(classifyJsonAsTextFile('emg-1.sos.doc.json').classification).toBe(
      'Pedido em documento (Emergência 24/7)'
    );

    expect(
      getReadableFileClassification('arb-1.arb.doc.json', 'application/x-wiki-request-arbitration+json')
    ).toBe('Pedido em documento (Arbitragem)');
    expect(normalizeDocumentId('rem-1.lgpd.doc.json')).toBe('rem-1');
    expect(normalizeDocumentId('emg-1.sos.doc.json')).toBe('emg-1');

    expect(isAdminRequestDocumentPath('arbitration_cases')).toBe(true);
    expect(isAdminRequestDocumentPath(SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH)).toBe(true);
    expect(isAdminRequestDocumentPath('unblock_requests')).toBe(true);
    expect(isAdminRequestDocumentPath('data_removals')).toBe(true);
    expect(isAdminRequestDocumentPath('emergency_reports')).toBe(true);
    expect(isAdminRequestDocumentPath('extensions')).toBe(false);

    expect(normalizeExplorerPath('/sistema/administração/Conselho de Arbitragem (ArbCom)')).toBe(
      SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH
    );
    expect(normalizeExplorerPath('/sistema/administracao/avaliacao_de_desbloqueio')).toBe(
      SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH
    );
    expect(resolvePhysicalFirestorePath(SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH)).toBe(
      'arbitration_cases'
    );
    expect(resolvePhysicalFirestorePath(`${SYSTEM_ADMIN_LGPD_FOLDER_PATH}/rem-1`)).toBe(
      'data_removals/rem-1'
    );
    expect(resolvePhysicalFirestorePath(`${SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH}/emg-1`)).toBe(
      'emergency_reports/emg-1'
    );

    const systemEntries = await listFirestoreDirectory(SYSTEM_ROOT_FOLDER_PATH);
    const adminFolder = systemEntries.find(e => e.path === SYSTEM_ADMIN_FOLDER_PATH);
    expect(adminFolder?.name).toBe('administração');
    expect(adminFolder?.classification).toBe('Pasta');

    const adminSubfolders = await listFirestoreDirectory(SYSTEM_ADMIN_FOLDER_PATH);
    expect(adminSubfolders.map(f => f.path)).toEqual([
      SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH,
      SYSTEM_ADMIN_CHECKUSER_FOLDER_PATH,
      SYSTEM_ADMIN_UNBLOCK_FOLDER_PATH,
      SYSTEM_ADMIN_LGPD_FOLDER_PATH,
      SYSTEM_ADMIN_EMERGENCY_FOLDER_PATH,
    ]);

    mockGetDocs.mockResolvedValueOnce({
      docs: [
        {
          id: 'arb-2026-01',
          data: () => ({
            id: 'arb-2026-01',
            caseNumber: 'ARB-2026-01',
            title: 'Caso arbitral de teste',
            status: 'deliberacao',
            createdAt: '2026-10-08T10:00:00Z',
          }),
        },
      ],
    });

    const arbFiles = await listFirestoreDirectory(SYSTEM_ADMIN_ARBITRATION_FOLDER_PATH);
    expect(arbFiles).toHaveLength(1);
    expect(arbFiles[0].name).toBe('arb-2026-01.arb.doc.json');
    expect(arbFiles[0].classification).toBe('Pedido em documento (Arbitragem)');
    expect(arbFiles[0].mimeType).toBe('application/x-wiki-request-arbitration+json');
    expect(arbFiles[0].extension).toBe('.arb.doc.json');
  });

  it('renders AdminRequestsFileExplorer and OS explorer tabs in all 5 admin request modules', () => {
    const explorerHtml = renderToStaticMarkup(
      <AdminRequestsFileExplorer
        initialModule="arbitration"
        arbitrationCases={[
          {
            id: 'arb-test-1',
            caseNumber: 'ARB-2026-99',
            title: 'Recurso Arbitral em Documento',
            parties: ['UsuarioA', 'AdminB'],
            openedBy: 'AdminB',
            status: 'deliberacao',
            description: 'Descrição detalhada de teste',
            evidence: ['Diff #1'],
            votes: [],
            createdAt: '2026-10-08T10:00:00Z',
          },
        ]}
      />
    );

    expect(explorerHtml).toContain('data-testid="admin-requests-file-explorer"');
    expect(explorerHtml).toContain('arb-test-1.arb.doc.json');
    expect(explorerHtml).toContain('Pedido em documento (Arbitragem)');
    expect(explorerHtml).toContain('administração');
    expect(explorerHtml).toContain('Conselho de Arbitragem (ArbCom)');
    expect(explorerHtml).toContain('Gestão de Verificação de Contas &amp; Correlação Automática');
    expect(explorerHtml).toContain('Avaliação de Desbloqueio (Revisão de Sanções)');
    expect(explorerHtml).toContain('Central de Solicitações de Exclusão (LGPD / Oversight)');
    expect(explorerHtml).toContain('Contato de Emergência &amp; Plantão 24/7');

    const arbHtml = renderToStaticMarkup(<ArbitrationCouncil currentUser={null} />);
    expect(arbHtml).toContain('data-testid="arbcom-os-explorer-tab"');
    expect(arbHtml).toContain('Pedido em documento (Arbitragem)');

    const cuHtml = renderToStaticMarkup(<CheckUserVerification currentUser={null} />);
    expect(cuHtml).toContain('data-testid="checkuser-os-explorer-tab"');
    expect(cuHtml).toContain('Pedido em documento (CheckUser / Verificação)');

    const unblockHtml = renderToStaticMarkup(<UnblockEvaluation currentUser={null} />);
    expect(unblockHtml).toContain('data-testid="unblock-os-explorer-tab"');
    expect(unblockHtml).toContain('Pedido em documento (Desbloqueio)');

    const lgpdHtml = renderToStaticMarkup(
      <LgpdRequestsProvider currentUser={null} initialRequests={[]} disableFirestoreSync>
        <AdminLgpdDashboard currentUser={null} />
      </LgpdRequestsProvider>
    );
    expect(lgpdHtml).toContain('data-testid="lgpd-os-explorer-tab"');
    expect(lgpdHtml).toContain('Pedido em documento (Exclusão LGPD / Oversight)');

    const emgHtml = renderToStaticMarkup(<EmergencyContact currentUser={null} />);
    expect(emgHtml).toContain('data-testid="emergency-os-explorer-tab"');
    expect(emgHtml).toContain('Pedido em documento (Emergência 24/7)');
  });

  it('classifies all remaining admin categories and settings in AdminConsoleFileExplorer while preserving normal panels', () => {
    // Catalog covers all 24 admin sections
    expect(ADMIN_EXPLORER_MODULES.length).toBe(24);
    expect(ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH)).toBe(true);
    expect(ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH)).toBe(true);
    expect(ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_OPERATIONS_FOLDER_PATH)).toBe(true);
    expect(ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_INFRASTRUCTURE_FOLDER_PATH)).toBe(true);
    expect(ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_DATABASE_FIREBASE_FOLDER_PATH)).toBe(true);

    expect(classifyAdminConfigTab('lgpd_rules')).toEqual({
      classification: 'Configuração de norma jurídica',
      mimeType: 'application/x-wiki-policy-config+json',
      extension: '.norma.cfg.json',
      folderPath: SYSTEM_ADMIN_GOVERNANCE_RULES_FOLDER_PATH,
    });
    expect(classifyAdminConfigTab('users')?.classification).toBe('Diretório de contas e permissões');
    expect(classifyAdminConfigTab('site_notice')?.classification).toBe('Configuração de aviso global');
    expect(classifyAdminConfigTab('templates')?.classification).toBe('Biblioteca de pré-definições');
    expect(classifyAdminConfigTab('antispam')?.classification).toBe('Configuração de segurança anti-spam');
    expect(classifyAdminConfigTab('domains')?.classification).toBe('Política de domínios permitidos');
    expect(classifyAdminConfigTab('daily_checklist')?.classification).toBe('Configuração de gamificação');
    expect(classifyAdminConfigTab('history')?.classification).toBe('Registro de auditoria (Ledger)');
    expect(classifyAdminConfigTab('logs')?.classification).toBe('Arquivo de log em tempo real');
    expect(classifyAdminConfigTab('mesh')?.classification).toBe('Console de telemetria');
    expect(classifyAdminConfigTab('events')?.classification).toBe('Fluxo de eventos (SSE / Kafka)');
    expect(classifyAdminConfigTab('migration')?.classification).toBe('Ferramenta de migração');
    expect(classifyAdminConfigTab('workbench')?.classification).toBe('Console de API REST');

    const modChildren = getAdminExplorerChildren(SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH, {
      canImportArticles: false,
    });
    expect(modChildren.some(c => c.id === 'mod_import_articles')).toBe(false);
    expect(modChildren.some(c => c.id === 'mod_users')).toBe(true);

    const modChildrenBureaucrat = getAdminExplorerChildren(
      SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH,
      { canImportArticles: true }
    );
    expect(modChildrenBureaucrat.some(c => c.id === 'mod_import_articles')).toBe(true);

    expect(
      getAdminExplorerBreadcrumbs(SYSTEM_ADMIN_MODERATION_CONFIG_FOLDER_PATH).map(b => b.label)
    ).toEqual(['sistema', 'administração', 'Moderação & Configurações do Wiki']);

    const explorerHtml = renderToStaticMarkup(
      <AdminConsoleFileExplorer
        activeTab="users"
        onSelectTab={vi.fn()}
        tabEnabledMap={{ users: true, lgpd_rules: false }}
        canImportArticles
      />
    );

    expect(explorerHtml).toContain('data-testid="admin-console-file-explorer"');
    expect(explorerHtml).toContain('Gerenciamento de Usuários');
    expect(explorerHtml).toContain('Diretório de contas e permissões');
    expect(explorerHtml).toContain('Avisos Globais (SiteNotice)');
    expect(explorerHtml).toContain('Gerenciar Templates');
    expect(explorerHtml).toContain('Proteção Anti-Spam');
    expect(explorerHtml).toContain('Domínios Permitidos');
    expect(explorerHtml).toContain('Normas, LGPD &amp; Ética');
    expect(explorerHtml).toContain('Infraestrutura &amp; Telemetria');

    const dashboardHtml = renderToStaticMarkup(
      <DevAdminDashboard
        activeArticleSlug="MediaWiki"
        currentUser={{
          id: 'uid-admin',
          username: 'AdminTeste',
          role: 'bureaucrat',
          editCount: 10,
          avatar: 'AT',
        }}
        onNavigateArticle={vi.fn()}
        onBackToReader={vi.fn()}
        initialTab="users"
      />
    );
    expect(dashboardHtml).toContain('data-testid="admin-mode-explorer-btn"');
    expect(dashboardHtml).toContain('data-testid="admin-mode-tabs-btn"');
    expect(dashboardHtml).toContain('data-testid="admin-console-file-explorer"');
    expect(dashboardHtml).toContain('Gerenciamento de Usuários');
    expect(dashboardHtml).toContain('Página do Usuário');
  });

  it('classifies all 7 User Page tabs in OS File Explorer under sistema > administração > Página do Usuário', () => {
    expect(USER_PAGE_EXPLORER_ITEMS.length).toBe(7);
    expect(
      ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH)
    ).toBe(true);

    expect(classifyUserPageTab('pagina')).toEqual({
      classification: 'Página de perfil (Wikitext)',
      mimeType: 'text/x-wiki-userpage',
      extension: '.userpage.wiki',
      folderPath: SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH,
      fileName: 'PaginaDeUsuario.userpage.wiki',
    });
    expect(classifyUserPageTab('contribuicoes')?.extension).toBe('.contrib.log.json');
    expect(classifyUserPageTab('karma')?.extension).toBe('.karma.cfg.json');
    expect(classifyUserPageTab('userboxes')?.extension).toBe('.userboxes.json');
    expect(classifyUserPageTab('discussao')?.extension).toBe('.talk.doc.wiki');
    expect(classifyUserPageTab('checklist')?.extension).toBe('.checklist.cfg.json');
    expect(classifyUserPageTab('tutorial')?.extension).toBe('.infobox.doc.md');

    expect(
      getUserPageExplorerBreadcrumbs(SYSTEM_ADMIN_USER_PAGE_FOLDER_PATH).map(b => b.label)
    ).toEqual(['sistema', 'administração', 'Página do Usuário']);

    const userExplorerHtml = renderToStaticMarkup(
      <UserPageFileExplorer
        activeTab="pagina"
        onSelectTab={vi.fn()}
        contributionsCount={4}
        karmaPoints={25}
        userboxesCount={2}
        talkPostsCount={3}
        checklistPoints={1.4}
      />
    );
    expect(userExplorerHtml).toContain('data-testid="userpage-file-explorer"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-pagina"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-contribuicoes"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-karma"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-userboxes"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-discussao"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-checklist"');
    expect(userExplorerHtml).toContain('data-testid="userpage-tab-tutorial"');
    expect(userExplorerHtml).toContain('4 edição(ões)');
    expect(userExplorerHtml).toContain('25 pts');
    expect(userExplorerHtml).toContain('1.40 pts');

    const userPageHtml = renderToStaticMarkup(
      <UserPageView
        targetUser={{
          id: 'uid-alice',
          username: 'AliceWiki',
          userTag: '#0101',
          role: 'editor',
          editCount: 4,
          avatar: 'AW',
        }}
        currentUser={{
          id: 'uid-alice',
          username: 'AliceWiki',
          userTag: '#0101',
          role: 'editor',
          editCount: 4,
          avatar: 'AW',
        }}
        initialTab="pagina"
        onBack={vi.fn()}
        onStartChat={vi.fn()}
      />
    );
    expect(userPageHtml).toContain('data-testid="userpage-mode-explorer-btn"');
    expect(userPageHtml).toContain('data-testid="userpage-mode-tabs-btn"');
    expect(userPageHtml).toContain('data-testid="userpage-file-explorer"');
    expect(userPageHtml).toContain('data-testid="userpage-tab-contribuicoes"');
  });

  it('classifies Special Pages and monthly-limited Recent Changes in OS File Explorer under sistema > administração', () => {
    expect(SPECIAL_PAGE_EXPLORER_ITEMS.length).toBeGreaterThanOrEqual(12);
    expect(
      ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH)
    ).toBe(true);
    expect(
      ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH)
    ).toBe(true);

    expect(classifySpecialPage('RecentChanges')?.extension).toBe('.rc.log.json');
    expect(classifySpecialPage('AllPages')?.extension).toBe('.allpages.idx.json');
    expect(classifySpecialPage('CategoryExplorer')?.extension).toBe('.cat.exp.json');
    expect(classifySpecialPage('ExportXml')?.extension).toBe('.dump.xml');

    expect(
      getSpecialPagesBreadcrumbs(SYSTEM_ADMIN_SPECIAL_PAGES_FOLDER_PATH).map(b => b.label)
    ).toEqual(['sistema', 'administração', 'Páginas Especiais']);
    expect(
      getSpecialPagesBreadcrumbs(`${SYSTEM_ADMIN_RECENT_CHANGES_FOLDER_PATH}/2026-12`).map(
        b => b.label
      )
    ).toEqual(['sistema', 'administração', 'Mudanças Recentes', 'Dezembro de 2026']);

    const sampleEvents: WikiEvent[] = [
      {
        id: 'evt-dec-1',
        type: 'new',
        database: 'ptnotmediawiki',
        page_title: 'Artigo_Dezembro',
        page_namespace: 0,
        user_text: 'EditorDez',
        rev_id: 'rev-dec-1',
        rev_timestamp: '2026-12-15T12:00:00.000Z',
        rev_len: 1200,
        rev_sha1: 'sha1',
        rev_minor_edit: false,
        comment: 'Criado em dezembro',
        meta: { uri: '', request_id: 'r1', dt: '2026-12-15T12:00:00.000Z', id: 'evt-dec-1', domain: '', stream: '' },
      },
      {
        id: 'evt-nov-1',
        type: 'edit',
        database: 'ptnotmediawiki',
        page_title: 'Artigo_Novembro',
        page_namespace: 0,
        user_text: 'EditorNov',
        rev_id: 'rev-nov-1',
        rev_timestamp: '2026-11-20T15:00:00.000Z',
        rev_len: 900,
        rev_sha1: 'sha2',
        rev_minor_edit: true,
        comment: 'Editado em novembro',
        meta: { uri: '', request_id: 'r2', dt: '2026-11-20T15:00:00.000Z', id: 'evt-nov-1', domain: '', stream: '' },
      },
    ];

    const decPartition = getMonthlyLimitedEvents(sampleEvents);
    expect(decPartition.activeMonthKey).toBe('2026-12');
    expect(decPartition.months.length).toBe(2);
    expect(decPartition.visibleEvents.length).toBe(1);
    expect(decPartition.visibleEvents[0].id).toBe('evt-dec-1');
    expect(decPartition.hiddenEventsCount).toBe(1);

    const novPartition = getMonthlyLimitedEvents(sampleEvents, '2026-11');
    expect(novPartition.activeMonthKey).toBe('2026-11');
    expect(novPartition.visibleEvents.length).toBe(1);
    expect(novPartition.visibleEvents[0].id).toBe('evt-nov-1');

    const rcExplorerHtml = renderToStaticMarkup(
      <RecentChangesFileExplorer
        months={decPartition.months}
        activeMonthKey={decPartition.activeMonthKey}
        onSelectMonth={vi.fn()}
        eventsInMonth={decPartition.visibleEvents}
        totalEventsCount={sampleEvents.length}
        hiddenEventsCount={decPartition.hiddenEventsCount}
        onNavigateArticle={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );
    expect(rcExplorerHtml).toContain('data-testid="recent-changes-file-explorer"');
    expect(rcExplorerHtml).toContain('data-testid="rc-month-folder-2026-12"');
    expect(rcExplorerHtml).toContain('data-testid="rc-month-folder-2026-11"');
    expect(rcExplorerHtml).toContain('Artigo Dezembro');
    expect(rcExplorerHtml).not.toContain('Artigo Novembro');
    expect(rcExplorerHtml).toContain('1 em outros meses');

    const rcPageHtml = renderToStaticMarkup(
      <RecentChangesPage
        initialEvents={sampleEvents}
        onNavigateArticle={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );
    expect(rcPageHtml).toContain('data-testid="rc-mode-explorer-btn"');
    expect(rcPageHtml).toContain('data-testid="rc-mode-list-btn"');
    expect(rcPageHtml).toContain('data-testid="recent-changes-month-bar"');
    expect(rcPageHtml).toContain('data-testid="recent-changes-file-explorer"');
    expect(rcPageHtml).toContain('Artigo Dezembro');
    expect(rcPageHtml).not.toContain('Artigo Novembro');

    const spExplorerHtml = renderToStaticMarkup(
      <SpecialPagesFileExplorer
        activePage="SpecialPages"
        visiblePageIds={['SpecialPages', 'RecentChanges', 'AllPages', 'CategoryExplorer']}
        onSelectPage={vi.fn()}
      />
    );
    expect(spExplorerHtml).toContain('data-testid="special-pages-file-explorer"');
    expect(spExplorerHtml).toContain('data-testid="special-explorer-row-RecentChanges"');
    expect(spExplorerHtml).toContain('data-testid="special-explorer-row-AllPages"');

    const spHubHtml = renderToStaticMarkup(
      <SpecialPagesHub
        initialSpecialPage="SpecialPages"
        onNavigateArticle={vi.fn()}
        onOpenEdit={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );
    expect(spHubHtml).toContain('data-testid="special-mode-explorer-btn"');
    expect(spHubHtml).toContain('data-testid="special-mode-tabs-btn"');
    expect(spHubHtml).toContain('data-testid="special-pages-file-explorer"');

    const adminExplorerHtml = renderToStaticMarkup(
      <AdminConsoleFileExplorer
        activeTab="users"
        onSelectTab={vi.fn()}
        tabEnabledMap={{ users: true }}
        canImportArticles
      />
    );
    expect(adminExplorerHtml).toContain('Páginas Especiais');
    expect(adminExplorerHtml).toContain('Mudanças Recentes');
  });

  it('classifies All Articles ("Artigos") by month in OS File Explorer under sistema > administração > Artigos', () => {
    expect(
      ADMIN_EXPLORER_FOLDERS.some(f => f.path === SYSTEM_ADMIN_ARTICLES_FOLDER_PATH)
    ).toBe(true);

    expect(
      getArticlesExplorerBreadcrumbs(`${SYSTEM_ADMIN_ARTICLES_FOLDER_PATH}/2026-12`).map(
        b => b.label
      )
    ).toEqual(['sistema', 'administração', 'Artigos', 'Dezembro de 2026']);

    const sampleArticles: Article[] = [
      {
        id: 'art-1',
        slug: 'Artigo_Dez',
        title: 'Artigo Dezembro',
        namespace: 0,
        wikitext: 'Conteúdo atualizado em dezembro.',
        summary: 'Resumo de dezembro',
        latestRevisionId: 'rev-1',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-10T12:00:00.000Z',
        categories: ['História'],
        views: 42,
      },
      {
        id: 'art-2',
        slug: 'Artigo_Nov',
        title: 'Artigo Novembro',
        namespace: 0,
        wikitext: 'Conteúdo de novembro.',
        summary: 'Resumo de novembro',
        latestRevisionId: 'rev-2',
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-15T12:00:00.000Z',
        categories: ['Ciência'],
        views: 15,
      },
      {
        id: 'art-3',
        slug: 'Predefinição:Exemplo',
        title: 'Predefinição:Exemplo',
        namespace: 10,
        wikitext: '{{#invoke:test}}',
        summary: 'Template',
        latestRevisionId: 'rev-3',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
        categories: [],
        views: 5,
      },
    ];

    expect(classifyArticleDocument(sampleArticles[0]).extension).toBe('.wiki');
    expect(classifyArticleDocument(sampleArticles[0]).classification).toBe('Artigo enciclopédico');
    expect(classifyArticleDocument(sampleArticles[2]).extension).toBe('.tpl.wiki');
    expect(classifyArticleDocument(sampleArticles[2]).classification).toBe('Predefinição (NS10)');

    const decPartition = getMonthlyLimitedArticles(sampleArticles);
    expect(decPartition.activeMonthKey).toBe('2026-12');
    expect(decPartition.months.length).toBe(2);
    expect(decPartition.visibleArticles.length).toBe(2);
    expect(decPartition.hiddenArticlesCount).toBe(1);

    const novPartition = getMonthlyLimitedArticles(sampleArticles, '2026-11');
    expect(novPartition.activeMonthKey).toBe('2026-11');
    expect(novPartition.visibleArticles.length).toBe(1);
    expect(novPartition.visibleArticles[0].slug).toBe('Artigo_Nov');

    const explorerHtml = renderToStaticMarkup(
      <ArticlesFileExplorer
        months={decPartition.months}
        activeMonthKey={decPartition.activeMonthKey}
        onSelectMonth={vi.fn()}
        articlesInMonth={decPartition.visibleArticles}
        totalArticlesCount={sampleArticles.length}
        hiddenArticlesCount={decPartition.hiddenArticlesCount}
        onNavigateArticle={vi.fn()}
        onOpenEdit={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );
    expect(explorerHtml).toContain('data-testid="articles-file-explorer"');
    expect(explorerHtml).toContain('data-testid="articles-month-folder-2026-12"');
    expect(explorerHtml).toContain('data-testid="articles-month-folder-2026-11"');
    expect(explorerHtml).toContain('Artigo Dezembro');
    expect(explorerHtml).not.toContain('Artigo Novembro');
    expect(explorerHtml).toContain('1 em outros meses');

    const allPagesHtml = renderToStaticMarkup(
      <SpecialPagesHub
        initialSpecialPage="AllPages"
        onNavigateArticle={vi.fn()}
        onOpenEdit={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );
    expect(allPagesHtml).toContain('data-testid="allpages-month-bar"');
    expect(allPagesHtml).toContain('data-testid="articles-mode-explorer-btn"');
    expect(allPagesHtml).toContain('data-testid="articles-mode-grid-btn"');
    expect(allPagesHtml).toContain('data-testid="articles-file-explorer"');

    const adminExplorerHtml = renderToStaticMarkup(
      <AdminConsoleFileExplorer
        activeTab="users"
        onSelectTab={vi.fn()}
        tabEnabledMap={{ users: true }}
        canImportArticles
        articles={sampleArticles}
      />
    );
    expect(adminExplorerHtml).toContain('Artigos');
  });

  it('classifies All Users, Recent Articles, and Bureaucrats by month in OS File Explorer under sistema > administração', () => {
    expect(ADMIN_EXPLORER_MODULES.length).toBe(24);
    expect(SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH).toBe('sistema/administracao/todos_os_usuarios');
    expect(SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH).toBe('sistema/administracao/artigos_recentes');
    expect(SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH).toBe('sistema/administracao/burocratas');

    expect(
      getUserDirectoryBreadcrumbs(`${SYSTEM_ADMIN_ALL_USERS_FOLDER_PATH}/2026-12`, 'all_users').map(
        c => c.label
      )
    ).toEqual(['sistema', 'administração', 'Todos os Usuários', 'Dezembro de 2026']);

    expect(
      getUserDirectoryBreadcrumbs(`${SYSTEM_ADMIN_BUREAUCRATS_FOLDER_PATH}/2026-12`, 'bureaucrats').map(
        c => c.label
      )
    ).toEqual(['sistema', 'administração', 'Burocratas', 'Dezembro de 2026']);

    expect(
      getRecentArticlesExplorerBreadcrumbs(`${SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH}/2026-12`).map(
        c => c.label
      )
    ).toEqual(['sistema', 'administração', 'Artigos Recentes', 'Dezembro de 2026']);

    const sampleUsers = [
      {
        id: 'u-1',
        username: 'BurocrataDez',
        userTag: '#1001',
        role: 'bureaucrat' as const,
        editCount: 120,
        karma: 90,
        avatar: 'BD',
        lastLoginAt: '2026-12-12T10:00:00.000Z',
      },
      {
        id: 'u-2',
        username: 'EditorDez',
        userTag: '#1002',
        role: 'editor' as const,
        editCount: 40,
        karma: 30,
        avatar: 'ED',
        lastLoginAt: '2026-12-08T10:00:00.000Z',
      },
      {
        id: 'u-3',
        username: 'SysopNov',
        userTag: '#1003',
        role: 'sysop' as const,
        editCount: 75,
        karma: 60,
        avatar: 'SN',
        lastLoginAt: '2026-11-20T10:00:00.000Z',
      },
    ];

    expect(classifyUserDocument(sampleUsers[0], 'bureaucrats').extension).toBe('.bureaucrat.user.json');
    expect(classifyUserDocument(sampleUsers[1], 'all_users').extension).toBe('.editor.user.json');
    expect(classifyUserDocument(sampleUsers[2], 'bureaucrats').extension).toBe('.sysop.user.json');

    const allUsersDec = getMonthlyLimitedUsers(sampleUsers, undefined, 'all_users');
    expect(allUsersDec.activeMonthKey).toBe('2026-12');
    expect(allUsersDec.months.length).toBe(2);
    expect(allUsersDec.visibleUsers.length).toBe(2);
    expect(allUsersDec.hiddenUsersCount).toBe(1);

    const usersExplorerHtml = renderToStaticMarkup(
      <UsersFileExplorer
        scope="all_users"
        months={allUsersDec.months}
        activeMonthKey={allUsersDec.activeMonthKey}
        onSelectMonth={vi.fn()}
        usersInMonth={allUsersDec.visibleUsers}
        totalUsersCount={sampleUsers.length}
        hiddenUsersCount={allUsersDec.hiddenUsersCount}
        onOpenUserPage={vi.fn()}
        onOpenUserContributions={vi.fn()}
        onStartChatWithUser={vi.fn()}
      />
    );
    expect(usersExplorerHtml).toContain('data-testid="users-file-explorer"');
    expect(usersExplorerHtml).toContain('data-testid="users-month-folder-2026-12"');
    expect(usersExplorerHtml).toContain('data-testid="users-month-folder-2026-11"');
    expect(usersExplorerHtml).toContain('BurocrataDez');
    expect(usersExplorerHtml).not.toContain('SysopNov');
    expect(usersExplorerHtml).toContain('1 em outros meses');

    const bureaucratsOnly = sampleUsers.filter(u => u.role === 'bureaucrat' || u.role === 'sysop');
    const burDec = getMonthlyLimitedUsers(bureaucratsOnly, undefined, 'bureaucrats');
    expect(burDec.visibleUsers.length).toBe(1);
    expect(burDec.hiddenUsersCount).toBe(1);

    const burExplorerHtml = renderToStaticMarkup(
      <UsersFileExplorer
        scope="bureaucrats"
        months={burDec.months}
        activeMonthKey={burDec.activeMonthKey}
        onSelectMonth={vi.fn()}
        usersInMonth={burDec.visibleUsers}
        totalUsersCount={bureaucratsOnly.length}
        hiddenUsersCount={burDec.hiddenUsersCount}
        onOpenUserPage={vi.fn()}
        onStartChatWithUser={vi.fn()}
      />
    );
    expect(burExplorerHtml).toContain('data-testid="bureaucrats-file-explorer"');
    expect(burExplorerHtml).toContain('BurocrataDez');
    expect(burExplorerHtml).not.toContain('EditorDez');

    const recentArticles = [
      {
        id: 'ra-1',
        slug: 'Artigo_Recente_Dez',
        title: 'Artigo Recente Dez',
        namespace: 0,
        wikitext: 'Texto de dezembro',
        summary: 'Resumo',
        latestRevisionId: 'r1',
        createdAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z',
        categories: [],
        views: 10,
      },
      {
        id: 'ra-2',
        slug: 'Artigo_Recente_Nov',
        title: 'Artigo Recente Nov',
        namespace: 0,
        wikitext: 'Texto de novembro',
        summary: 'Resumo',
        latestRevisionId: 'r2',
        createdAt: '2026-11-05T10:00:00.000Z',
        updatedAt: '2026-11-10T10:00:00.000Z',
        categories: [],
        views: 5,
      },
    ];
    const recentDec = getMonthlyLimitedArticles(recentArticles);
    const recentExplorerHtml = renderToStaticMarkup(
      <ArticlesFileExplorer
        months={recentDec.months}
        activeMonthKey={recentDec.activeMonthKey}
        onSelectMonth={vi.fn()}
        articlesInMonth={recentDec.visibleArticles}
        totalArticlesCount={recentArticles.length}
        hiddenArticlesCount={recentDec.hiddenArticlesCount}
        onNavigateArticle={vi.fn()}
        onOpenEdit={vi.fn()}
        rootFolderPath={SYSTEM_ADMIN_RECENT_ARTICLES_FOLDER_PATH}
        rootLabel="Artigos Recentes"
        testIdPrefix="recent-articles"
      />
    );
    expect(recentExplorerHtml).toContain('data-testid="recent-articles-file-explorer"');
    expect(recentExplorerHtml).toContain('Artigos Recentes');
    expect(recentExplorerHtml).toContain('Artigo Recente Dez');
    expect(recentExplorerHtml).not.toContain('Artigo Recente Nov');

    const adminExplorerHtml = renderToStaticMarkup(
      <AdminConsoleFileExplorer
        activeTab="users"
        onSelectTab={vi.fn()}
        tabEnabledMap={{ users: true }}
        canImportArticles
        articles={recentArticles}
        users={sampleUsers}
      />
    );
    expect(adminExplorerHtml).toContain('Todos os Usuários');
    expect(adminExplorerHtml).toContain('Artigos Recentes');
    expect(adminExplorerHtml).toContain('Burocratas');
  });

  it('unifies all explorers around the root directory linking to navigation pages', () => {
    expect(UNIFIED_EXPLORER_HASH).toBe('#/navegador');
    expect(UNIFIED_ROOT_NAV_ENTRIES.map(e => e.id)).toEqual([
      'home',
      'reader',
      'recent_changes',
      'special',
      'directory',
      'bureaucrats',
      'editor',
      'promo_video',
      'import',
      'dev_admin',
    ]);

    const publicEntries = getUnifiedRootNavEntries({ isAdminOrBureaucrat: false });
    expect(publicEntries.some(e => e.id === 'import')).toBe(false);
    expect(publicEntries.some(e => e.id === 'dev_admin')).toBe(false);
    expect(publicEntries.some(e => e.id === 'home')).toBe(true);
    expect(publicEntries.some(e => e.id === 'directory')).toBe(true);
    expect(publicEntries.some(e => e.id === 'bureaucrats')).toBe(true);

    // Keep the 24 internal admin modules intact
    expect(ADMIN_EXPLORER_MODULES.length).toBe(24);

    // UnifiedRootNavButton renders consistently across explorers
    const rootBtnHtml = renderToStaticMarkup(
      <UnifiedRootNavButton onSelectLocalRoot={vi.fn()} localRootLabel="Raiz local" />
    );
    expect(rootBtnHtml).toContain('data-testid="unified-root-btn"');
    expect(rootBtnHtml).toContain('Meu Sistema (/)');

    // AdminConsoleFileExplorer opened at root '/' displays all nav links alongside 'sistema'
    const adminRootHtml = renderToStaticMarkup(
      <AdminConsoleFileExplorer
        activeTab=""
        initialFolderPath=""
        onSelectTab={vi.fn()}
        tabEnabledMap={{}}
        canImportArticles
      />
    );
    expect(adminRootHtml).toContain('Início');
    expect(adminRootHtml).toContain('Artigos');
    expect(adminRootHtml).toContain('Mudanças Recentes');
    expect(adminRootHtml).toContain('Páginas Especiais');
    expect(adminRootHtml).toContain('Usuários');
    expect(adminRootHtml).toContain('Burocratas');
    expect(adminRootHtml).toContain('Editor');
    expect(adminRootHtml).toContain('Vídeo Comercial');
    expect(adminRootHtml).toContain('Importar');
    expect(adminRootHtml).toContain('Administração');
    expect(adminRootHtml).toContain('sistema');

    // Standalone UnifiedRootExplorer renders cleanly
    const standaloneHtml = renderToStaticMarkup(
      <UnifiedRootExplorer
        currentUser={{
          id: 'u-admin',
          username: 'AdminTeste',
          role: 'bureaucrat',
          editCount: 5,
          avatar: 'AT',
        }}
        onNavigateView={vi.fn()}
        onOpenAdminTab={vi.fn()}
        onOpenUserPageTab={vi.fn()}
        onOpenSpecialPage={vi.fn()}
        onOpenRecentChanges={vi.fn()}
        onOpenUserDirectory={vi.fn()}
        onOpenRecentArticles={vi.fn()}
        onOpenBureaucratsDirectory={vi.fn()}
        onBackToHome={vi.fn()}
      />
    );
    expect(standaloneHtml).toContain('data-testid="unified-root-explorer-page"');
    expect(standaloneHtml).toContain('Navegador Unificado de Arquivos');
    expect(standaloneHtml).toContain('Mudanças Recentes');

    // Other explorers render the shared unified root button
    const articlesBtnCheck = renderToStaticMarkup(
      <ArticlesFileExplorer
        months={[]}
        activeMonthKey=""
        onSelectMonth={vi.fn()}
        articlesInMonth={[]}
        totalArticlesCount={0}
        hiddenArticlesCount={0}
        onNavigateArticle={vi.fn()}
        onOpenEdit={vi.fn()}
      />
    );
    expect(articlesBtnCheck).toContain('data-testid="unified-root-btn"');

    const usersBtnCheck = renderToStaticMarkup(
      <UsersFileExplorer
        scope="all_users"
        months={[]}
        activeMonthKey=""
        onSelectMonth={vi.fn()}
        usersInMonth={[]}
        totalUsersCount={0}
        hiddenUsersCount={0}
        onOpenUserPage={vi.fn()}
      />
    );
    expect(usersBtnCheck).toContain('data-testid="unified-root-btn"');
  });
});

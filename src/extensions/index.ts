import { systemLogsExtension, EXTENSION_SYSTEM_LOGS_ENABLED } from './systemLogsExtension';
import { serviceMeshExtension, EXTENSION_SERVICE_MESH_ENABLED } from './serviceMeshExtension';
import { eventStreamsExtension, EXTENSION_EVENT_STREAMS_ENABLED } from './eventStreamsExtension';
import { phpMigrationExtension, EXTENSION_PHP_MIGRATION_ENABLED } from './phpMigrationExtension';
import { apiWorkbenchExtension, EXTENSION_API_WORKBENCH_ENABLED } from './apiWorkbenchExtension';
import { dailyChecklistExtension, EXTENSION_DAILY_CHECKLIST_ENABLED } from './dailyChecklistExtension';
import { botAgentExtension, EXTENSION_BOT_AGENT_ENABLED } from './botAgentExtension';
import { botManagerExtension, EXTENSION_BOT_MANAGER_ENABLED } from './bots/BotManagerExtension';
import { supportTicketsExtension, getSupportTicketsConfig } from './supportTicketsExtension';
import { externalRedirectExtension, getExternalRedirectConfig } from './externalRedirectExtension';
import { maintenanceModeExtension, getMaintenanceModeConfig } from './maintenanceModeExtension';
import {
  chatbotBlockerExtension,
  getChatbotBlockerConfig,
  EXTENSION_CHATBOT_BLOCKER_ENABLED,
} from './chatbotBlockerExtension';
import {
  geoIpBlockerExtension,
  getGeoIpBlockerConfig,
  EXTENSION_GEO_IP_BLOCKER_ENABLED,
} from './geoIpBlockerExtension';
import {
  fileUploadExtension,
  getFileUploadConfig,
  EXTENSION_FILE_UPLOAD_ENABLED,
} from './fileUploadExtension';
import {
  memoryGuardExtension,
  getMemoryGuardConfig,
  EXTENSION_MEMORY_GUARD_ENABLED,
} from './memoryGuardExtension';
import {
  vandalismAlertExtension,
  getVandalismAlertConfig,
  EXTENSION_VANDALISM_ALERT_ENABLED,
} from './vandalismAlertExtension';
import {
  getAntiSpamPolicyFromExtensions,
  evaluateClientSpam,
  recordClientSpamSuccess,
  buildSpamBlacklistConfigParams,
  ANTI_SPAM_STORAGE_KEY,
} from './antiSpamExtension';
import {
  wikiLivrosExtension,
  wikiUniversitarioExtension,
  jornalWazzimaGiyggExtension,
  PORTAL_EXTENSIONS,
  getPortalsConfig,
} from './portalsExtension';
import {
  templatesExtension,
  infoboxExtension,
  focusReadingModeExtension,
  pdfPrintExportExtension,
  articleFeedbackKarmaExtension,
  draftAutosaveRealtimeExtension,
  communityChatExtension,
  userDirectoryProfilesExtension,
  talkPagesExtension,
  watchlistSubscriptionsExtension,
  specialPagesHubExtension,
  categoryTreeExtension,
  randomArticleExtension,
  pwaMobileDesktopAppExtension,
  promoVideoStudioExtension,
  wikidiotaParodyBannerExtension,
  governanceAndComplianceExtension,
  homePageCustomizerExtension,
  googleOneTapQuickLoginExtension,
  WIKI_FEATURE_EXTENSIONS,
} from './wikiFeatureExtensions';

export {
  systemLogsExtension,
  EXTENSION_SYSTEM_LOGS_ENABLED,
  serviceMeshExtension,
  EXTENSION_SERVICE_MESH_ENABLED,
  eventStreamsExtension,
  EXTENSION_EVENT_STREAMS_ENABLED,
  phpMigrationExtension,
  EXTENSION_PHP_MIGRATION_ENABLED,
  apiWorkbenchExtension,
  EXTENSION_API_WORKBENCH_ENABLED,
  dailyChecklistExtension,
  EXTENSION_DAILY_CHECKLIST_ENABLED,
  botAgentExtension,
  EXTENSION_BOT_AGENT_ENABLED,
  botManagerExtension,
  EXTENSION_BOT_MANAGER_ENABLED,
  supportTicketsExtension,
  getSupportTicketsConfig,
  externalRedirectExtension,
  getExternalRedirectConfig,
  maintenanceModeExtension,
  getMaintenanceModeConfig,
  chatbotBlockerExtension,
  getChatbotBlockerConfig,
  EXTENSION_CHATBOT_BLOCKER_ENABLED,
  geoIpBlockerExtension,
  getGeoIpBlockerConfig,
  EXTENSION_GEO_IP_BLOCKER_ENABLED,
  wikiLivrosExtension,
  wikiUniversitarioExtension,
  jornalWazzimaGiyggExtension,
  fileUploadExtension,
  getFileUploadConfig,
  EXTENSION_FILE_UPLOAD_ENABLED,
  memoryGuardExtension,
  getMemoryGuardConfig,
  EXTENSION_MEMORY_GUARD_ENABLED,
  vandalismAlertExtension,
  getVandalismAlertConfig,
  EXTENSION_VANDALISM_ALERT_ENABLED,
  getAntiSpamPolicyFromExtensions,
  evaluateClientSpam,
  recordClientSpamSuccess,
  buildSpamBlacklistConfigParams,
  ANTI_SPAM_STORAGE_KEY,
  PORTAL_EXTENSIONS,
  getPortalsConfig,
  templatesExtension,
  infoboxExtension,
  focusReadingModeExtension,
  pdfPrintExportExtension,
  articleFeedbackKarmaExtension,
  draftAutosaveRealtimeExtension,
  communityChatExtension,
  userDirectoryProfilesExtension,
  talkPagesExtension,
  watchlistSubscriptionsExtension,
  specialPagesHubExtension,
  categoryTreeExtension,
  randomArticleExtension,
  pwaMobileDesktopAppExtension,
  promoVideoStudioExtension,
  wikidiotaParodyBannerExtension,
  governanceAndComplianceExtension,
  homePageCustomizerExtension,
  googleOneTapQuickLoginExtension,
  WIKI_FEATURE_EXTENSIONS,
};

export const MANAGED_FEATURE_EXTENSIONS = [
  systemLogsExtension,
  serviceMeshExtension,
  eventStreamsExtension,
  phpMigrationExtension,
  apiWorkbenchExtension,
  dailyChecklistExtension,
  botAgentExtension,
  botManagerExtension,
  supportTicketsExtension,
  externalRedirectExtension,
  maintenanceModeExtension,
  chatbotBlockerExtension,
  geoIpBlockerExtension,
  fileUploadExtension,
  memoryGuardExtension,
  vandalismAlertExtension,
  wikiLivrosExtension,
  wikiUniversitarioExtension,
  jornalWazzimaGiyggExtension,
  ...WIKI_FEATURE_EXTENSIONS,
];

/**
 * Leitura síncrona do estado de uma extensão por id ou name, consultando
 * lista explícita ou cache em localStorage (`notmediawiki_extensions`).
 */
export function isRuntimeExtensionEnabled(
  idOrName: string,
  runtimeExtensions?: { id: string; name?: string; enabled: boolean }[],
  fallback = true
): boolean {
  const normalizedTarget = idOrName.toLowerCase();
  let source = runtimeExtensions;

  if (!source || source.length === 0) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem('notmediawiki_extensions');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            source = parsed;
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  if (source && source.length > 0) {
    const found = source.find(
      e => e.id === idOrName || (e.name && e.name.toLowerCase() === normalizedTarget)
    );
    if (found !== undefined) {
      return Boolean(found.enabled);
    }
  }

  return fallback;
}

/**
 * Retorna se um recurso específico está habilitado, verificando
 * prioritariamente as extensões ativas (seja no arquivo ou no estado persistido).
 */
export function isFeatureExtensionEnabled(
  featureId: 'logs' | 'mesh' | 'events' | 'migration' | 'workbench' | 'checklist' | 'bots' | 'support' | 'redirect' | 'maintenance' | 'chatbotBlocker' | 'geoIpBlocker' | 'fileUpload' | 'memoryGuard' | 'vandalismAlert' | 'livros' | 'universitario' | 'jornal',
  runtimeExtensions?: { id: string; name?: string; enabled: boolean }[]
): boolean {
  const idMap: Record<string, { fileEnabled: boolean; extId: string }> = {
    logs: { fileEnabled: EXTENSION_SYSTEM_LOGS_ENABLED, extId: systemLogsExtension.id },
    mesh: { fileEnabled: EXTENSION_SERVICE_MESH_ENABLED, extId: serviceMeshExtension.id },
    events: { fileEnabled: EXTENSION_EVENT_STREAMS_ENABLED, extId: eventStreamsExtension.id },
    migration: { fileEnabled: EXTENSION_PHP_MIGRATION_ENABLED, extId: phpMigrationExtension.id },
    workbench: { fileEnabled: EXTENSION_API_WORKBENCH_ENABLED, extId: apiWorkbenchExtension.id },
    checklist: { fileEnabled: EXTENSION_DAILY_CHECKLIST_ENABLED, extId: dailyChecklistExtension.id },
    bots: { fileEnabled: EXTENSION_BOT_MANAGER_ENABLED && EXTENSION_BOT_AGENT_ENABLED, extId: botManagerExtension.id },
    support: { fileEnabled: true, extId: supportTicketsExtension.id },
    redirect: { fileEnabled: true, extId: externalRedirectExtension.id },
    maintenance: { fileEnabled: true, extId: maintenanceModeExtension.id },
    chatbotBlocker: { fileEnabled: EXTENSION_CHATBOT_BLOCKER_ENABLED, extId: chatbotBlockerExtension.id },
    geoIpBlocker: { fileEnabled: EXTENSION_GEO_IP_BLOCKER_ENABLED, extId: geoIpBlockerExtension.id },
    fileUpload: { fileEnabled: EXTENSION_FILE_UPLOAD_ENABLED, extId: fileUploadExtension.id },
    memoryGuard: { fileEnabled: EXTENSION_MEMORY_GUARD_ENABLED, extId: memoryGuardExtension.id },
    vandalismAlert: { fileEnabled: EXTENSION_VANDALISM_ALERT_ENABLED, extId: vandalismAlertExtension.id },
    livros: { fileEnabled: true, extId: wikiLivrosExtension.id },
    universitario: { fileEnabled: true, extId: wikiUniversitarioExtension.id },
    jornal: { fileEnabled: true, extId: jornalWazzimaGiyggExtension.id },
  };

  const meta = idMap[featureId];
  if (!meta) return true;

  if (!meta.fileEnabled) return false;

  if (runtimeExtensions && runtimeExtensions.length > 0) {
    const found = runtimeExtensions.find(e => e.id === meta.extId || (featureId === 'bots' && e.id === botAgentExtension.id));
    if (found !== undefined) {
      return Boolean(found.enabled);
    }
  }

  return meta.fileEnabled;
}

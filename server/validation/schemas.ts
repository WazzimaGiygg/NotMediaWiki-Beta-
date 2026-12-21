import { z } from 'zod';

export const articleSaveSchema = z.object({
  slug: z.string().min(1).max(255).regex(/^[a-zA-Z0-9_\-.:/%]+$/, {
    message: 'Slug contém caracteres inválidos',
  }),
  title: z.string().min(1).max(255),
  wikitext: z.string().max(200000, {
    message: 'Wikitext excede o limite máximo de 200.000 caracteres',
  }),
  summary: z.string().max(2000).optional(),
  comment: z.string().max(1000).optional(),
  isMinor: z.boolean().optional(),
  namespace: z.number().int().min(0).default(0),
  website_hp: z.string().max(500).optional(),
});

export const articleRollbackSchema = z.object({
  targetRevId: z.string().min(1).max(128),
});

export const parsoidParseSchema = z.object({
  wikitext: z.string().max(200000),
  title: z.string().max(255).optional(),
});

export const userCreateSchema = z.object({
  username: z.string().min(2).max(100),
  role: z.enum(['sysop', 'bureaucrat', 'moderator', 'editor', 'reader', 'bot']),
  email: z.string().email().max(255).optional(),
});

export const userUpdateSchema = z.object({
  username: z.string().min(2).max(100).optional(),
  role: z.enum(['sysop', 'bureaucrat', 'moderator', 'editor', 'reader', 'bot']).optional(),
  email: z.string().email().max(255).optional(),
  isBanned: z.boolean().optional(),
  banReason: z.string().max(500).optional(),
});

export const userBanSchema = z.object({
  reason: z.string().min(3).max(500),
});

export const simulateTrafficSchema = z.object({
  multiplier: z.number().min(1).max(20).default(3),
});

export const searchQuerySchema = z.object({
  q: z.string().max(500),
  namespace: z.string().optional().transform(val => {
    if (!val) return undefined;
    const parsed = parseInt(val, 10);
    return Number.isNaN(parsed) ? undefined : parsed;
  }),
});

export const eventsHistorySchema = z.object({
  limit: z.string().optional().transform(val => {
    if (!val) return 50;
    const parsed = parseInt(val, 10);
    return Number.isNaN(parsed) || parsed <= 0 ? 50 : Math.min(parsed, 100);
  }),
});

export const chatbotBlockerPolicySchema = z.object({
  enabled: z.boolean().optional(),
  blockMode: z
    .enum(['block_all_chatbots', 'allow_traditional_search_only', 'strict_zero_ai'])
    .optional(),
  statusCode: z.number().int().min(400).max(599).optional(),
  blockMessage: z.string().min(1).max(600).optional(),
  injectNoAiMeta: z.boolean().optional(),
  customBlockedAgents: z.array(z.string().min(2).max(120)).max(50).optional(),
});

export const antiSpamPolicySchema = z.object({
  enabled: z.boolean().optional(),
  sensitivity: z.enum(['permissive', 'balanced', 'strict']).optional(),
  scoreThreshold: z.number().int().min(20).max(150).optional(),
  maxExternalLinksArticle: z.number().int().min(1).max(200).optional(),
  maxExternalLinksChatOrTalk: z.number().int().min(0).max(50).optional(),
  cooldownSecondsArticle: z.number().int().min(0).max(300).optional(),
  cooldownSecondsChat: z.number().int().min(0).max(120).optional(),
  cooldownSecondsTalk: z.number().int().min(0).max(300).optional(),
  maxActionsPerMinute: z.number().int().min(1).max(200).optional(),
  maxChatMessagesPerMinute: z.number().int().min(1).max(200).optional(),
  duplicateWindowSeconds: z.number().int().min(0).max(3600).optional(),
  blockUrlShorteners: z.boolean().optional(),
  blockRepetitiveFlood: z.boolean().optional(),
  blockSpamKeywords: z.boolean().optional(),
  exemptAdmins: z.boolean().optional(),
  customBlockedDomains: z.array(z.string().min(2).max(160)).max(200).optional(),
  customBlockedKeywords: z.array(z.string().min(2).max(160)).max(200).optional(),
  allowlistedDomains: z.array(z.string().min(2).max(160)).max(200).optional(),
});

export const antiSpamCheckSchema = z.object({
  content: z.string().max(100000),
  title: z.string().max(255).optional(),
  comment: z.string().max(1000).optional(),
  context: z
    .enum([
      'article_edit',
      'article_create',
      'chat_message',
      'talk_post',
      'article_rating',
      'unblock_appeal',
      'user_page_edit',
    ])
    .default('article_edit'),
  honeypotValue: z.string().max(500).optional(),
});

export const accountTelemetrySchema = z.object({
  browserTimezone: z.string().max(64).optional(),
  screenProfile: z.string().max(64).optional(),
  language: z.string().max(32).optional(),
  asn: z.string().max(128).optional(),
  city: z.string().max(128).optional(),
  countryCode: z.string().max(16).optional(),
  canvasSignatureHash: z.string().max(128).optional(),
  webglSignatureHash: z.string().max(128).optional(),
  hardwareProfileHash: z.string().max(128).optional(),
  isVpn: z.boolean().optional(),
});

export const linkedAccountEvaluateSchema = z.object({
  minPairScore: z.number().int().min(15).max(95).optional(),
  clusterThreshold: z.number().int().min(25).max(95).optional(),
  temporalWindowMinutes: z.number().int().min(5).max(720).optional(),
  includeDeclaredAlts: z.boolean().optional(),
  enableIdfAttenuation: z.boolean().optional(),
  enableExculpatorySignals: z.boolean().optional(),
  users: z.array(z.any()).max(300).optional(),
  telemetry: z.array(z.any()).max(300).optional(),
});

export const accountVerificationUpdateSchema = z.object({
  username: z.string().min(1).max(128).optional(),
  verificationStatus: z.enum([
    'nao_verificada',
    'em_analise',
    'verificada_legitima',
    'conta_alternativa_declarada',
    'suspeita_vinculo',
    'fantoche_confirmado',
    'bloqueada_evasao',
  ]),
  trustLevel: z.enum(['alto', 'medio', 'baixo', 'restrito']).optional(),
  declaredPrimaryAccount: z.string().max(128).optional(),
  notes: z.string().max(1000).optional(),
});

export const linkedPairStatusSchema = z.object({
  status: z.enum([
    'pendente',
    'confirmado_vinculo',
    'conta_alternativa_legitima',
    'descartado_falso_positivo',
    'sancionado',
  ]),
  investigationId: z.string().max(128).optional(),
  notes: z.string().max(1000).optional(),
});

export const checkUserRangeBlockCreateSchema = z.object({
  pattern: z.string().min(2).max(128).regex(/^[a-zA-Z0-9.:/\-]+$/, {
    message: 'Padrão CIDR ou ASN inválido',
  }),
  blockType: z.enum(['cidr', 'asn']),
  scope: z.enum(['account_creation', 'editing', 'full_access']).default('editing'),
  reason: z.string().min(3).max(500),
  relatedCaseCode: z.string().max(64).optional(),
  expiresInHours: z.number().int().min(1).max(87600).optional(),
});

export const checkUserRangeBlockToggleSchema = z.object({
  active: z.boolean(),
});

export const checkUserCompareSchema = z.object({
  accountAId: z.string().min(1).max(128),
  accountBId: z.string().min(1).max(128),
  justification: z.string().min(3).max(500).optional(),
  temporalWindowMinutes: z.number().int().min(5).max(720).optional(),
  enableIdfAttenuation: z.boolean().optional(),
  enableExculpatorySignals: z.boolean().optional(),
});

export const checkUserAuditLogCreateSchema = z.object({
  action: z.enum([
    'target_query',
    'auto_link_scan',
    'pair_disposition',
    'verification_update',
    'range_block_create',
    'range_block_toggle',
    'account_compare',
    'dossier_export',
    'case_action',
  ]),
  target: z.string().min(1).max(255),
  justification: z.string().min(3).max(500),
  resultSummary: z.string().max(1000).default(''),
});

export const geoIpBlockerPolicySchema = z.object({
  enabled: z.boolean().optional(),
  blockedCities: z.array(z.string().min(2).max(120)).max(100).optional(),
  blockedCidrs: z.array(z.string().min(3).max(128)).max(200).optional(),
  statusCode: z.number().int().min(400).max(599).optional(),
  blockMessage: z.string().min(5).max(600).optional(),
  lookupRemoteIp: z.boolean().optional(),
});

export const geoIpCheckSchema = z.object({
  ip: z.string().max(64).optional(),
  city: z.string().max(128).optional(),
  countryCode: z.string().max(16).optional(),
});

export const trendingInternetImportSchema = z.object({
  topic: z.string().max(120).optional().default('Geral'),
  query: z.string().max(200).optional(),
  language: z.enum(['pt', 'en', 'es']).optional().default('pt'),
  limit: z.number().int().min(1).max(8).optional().default(5),
});

export const externalUrlImportSchema = z.object({
  url: z.string().url().max(2000),
  customTitle: z.string().max(255).optional(),
  topic: z.string().max(120).optional(),
  categories: z.array(z.string().min(1).max(80)).max(10).optional(),
});

export const batchImportArticlesSchema = z.object({
  articles: z.array(articleSaveSchema).min(1).max(100),
});

export const memoryGuardPolicySchema = z.object({
  enabled: z.boolean().optional(),
  softThresholdPercent: z.number().int().min(40).max(95).optional(),
  criticalThresholdPercent: z.number().int().min(60).max(98).optional(),
  maxHtmlCacheEntries: z.number().int().min(10).max(500).optional(),
  maxEventHistory: z.number().int().min(20).max(500).optional(),
  maxRssMb: z.number().int().min(128).max(4096).optional(),
  shedHeavyRequests: z.boolean().optional(),
  autoPurgeCooldownMs: z.number().int().min(2000).max(120000).optional(),
});

export const vandalismAlertSchema = z.object({
  protocol: z.string().min(4).max(64),
  articleSlug: z.string().min(1).max(255),
  articleTitle: z.string().min(1).max(255),
  authorName: z.string().min(1).max(128),
  riskScore: z.number().min(0).max(100),
  severity: z.enum(['baixa', 'media', 'alta', 'critica']),
  byteDropPercent: z.number().min(0).max(100).optional().default(0),
  reasons: z.array(z.string().max(400)).max(10).default([]),
  matchedPatterns: z.array(z.string().max(120)).max(12).default([]),
  templateInserted: z.boolean().default(true),
  excerpt: z.string().max(500).optional().default(''),
});




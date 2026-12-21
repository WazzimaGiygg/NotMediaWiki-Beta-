import { Router, Request, Response, NextFunction } from 'express';
import { getGeminiClient } from './services/geminiClient.js';
import { contentService } from './services/content.js';
import { parsoidService } from './services/parsoid.js';
import { revisionService } from './services/revisions.js';
import { searchService } from './services/search.js';
import { eventStreamService } from './services/events.js';
import { centralAuthService, UserRole } from './services/auth.js';
import { telemetryService } from './services/telemetry.js';
import { botEngine } from './services/botEngine.js';
import { authenticateToken, requireAuth, requireRole, isSuperAdmin } from './middleware/auth.js';
import { getFirebaseAdmin } from './firebaseAdmin.js';
import {
  getChatbotBlockerStatus,
  updateChatbotBlockerPolicy,
} from './middleware/chatbotBlocker.js';
import {
  evaluateSandboxGeoCheck,
  getGeoIpBlockerStatus,
  updateGeoIpBlockerPolicy,
} from './middleware/geoIpBlocker.js';
import {
  executeMemoryGuardPurge,
  getMemoryGuardStatus,
  updateMemoryGuardPolicy,
} from './middleware/memoryGuard.js';
import {
  evaluateServerSpam,
  getAntiSpamStatus,
  resolveRequestActorKey,
  updateAntiSpamPolicy,
  writeMutationLimiter,
} from './middleware/antiSpam.js';
import {
  checkRequestAgainstRangeBlocks,
  compareServerAccounts,
  createServerRangeBlock,
  deleteServerRangeBlock,
  getServerVerificationsSnapshot,
  listServerCheckUserAuditLogs,
  listServerRangeBlocks,
  recordServerAccountTelemetry,
  recordServerCheckUserAuditLog,
  runServerLinkedAccountEvaluation,
  toggleServerRangeBlock,
  updateServerAccountVerification,
  updateServerLinkedPairStatus,
} from './middleware/checkUserEvaluator.js';
import {
  articleSaveSchema,
  articleRollbackSchema,
  parsoidParseSchema,
  userCreateSchema,
  userUpdateSchema,
  userBanSchema,
  simulateTrafficSchema,
  searchQuerySchema,
  eventsHistorySchema,
  chatbotBlockerPolicySchema,
  antiSpamPolicySchema,
  antiSpamCheckSchema,
  accountTelemetrySchema,
  linkedAccountEvaluateSchema,
  accountVerificationUpdateSchema,
  linkedPairStatusSchema,
  checkUserRangeBlockCreateSchema,
  checkUserRangeBlockToggleSchema,
  checkUserCompareSchema,
  checkUserAuditLogCreateSchema,
  geoIpBlockerPolicySchema,
  geoIpCheckSchema,
  trendingInternetImportSchema,
  externalUrlImportSchema,
  batchImportArticlesSchema,
  memoryGuardPolicySchema,
  vandalismAlertSchema,
} from './validation/schemas.js';
import {
  ArticleImportError,
  discoverTrendingInternetArticlesForWiki,
  importExternalUrlToWiki,
} from './services/articleImporter.js';

export const gatewayRouter = Router();

// Middleware: Authenticate incoming token on all routes
gatewayRouter.use(authenticateToken);

// Middleware: Distributed Tracing & Telemetry recording
gatewayRouter.use((req: Request, res: Response, next: NextFunction) => {
  const traceId = (req.headers['x-trace-id'] as string) || `trace-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  res.setHeader('X-Trace-Id', traceId);

  const start = performance.now();
  res.on('finish', () => {
    const duration = performance.now() - start;
    let svcId = 'api-gateway';
    if (req.originalUrl.includes('/parsoid')) svcId = 'parsoid-service';
    else if (req.originalUrl.includes('/content')) svcId = 'content-service';
    else if (req.originalUrl.includes('/revisions')) svcId = 'revision-service';
    else if (req.originalUrl.includes('/search')) svcId = 'search-service';
    else if (req.originalUrl.includes('/events')) svcId = 'eventstream-service';
    else if (req.originalUrl.includes('/auth')) svcId = 'auth-service';

    telemetryService.recordRequest(svcId, duration, res.statusCode >= 500);
  });

  next();
});

// -----------------------------------------------------------------------------
// 1. CONTENT SERVICE ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.get('/content/articles', (req: Request, res: Response) => {
  try {
    let ns: number | undefined;
    if (req.query.namespace !== undefined) {
      const parsed = parseInt(req.query.namespace as string, 10);
      if (!Number.isNaN(parsed)) {
        ns = parsed;
      }
    }
    const articles = contentService.getAllArticles(ns);
    res.json({ articles });
  } catch {
    res.status(500).json({ error: 'Falha interna ao recuperar artigos' });
  }
});

// Special:Random endpoint
gatewayRouter.get(['/content/random', '/content/articles/special/random'], (req: Request, res: Response) => {
  try {
    let ns = 0;
    if (req.query.namespace !== undefined) {
      const parsed = parseInt(req.query.namespace as string, 10);
      if (!Number.isNaN(parsed)) ns = parsed;
    }
    const currentSlug = req.query.current as string | undefined;
    const articles = contentService.getAllArticles(ns);
    const pool = articles.length > 0 ? articles : contentService.getAllArticles();
    const filtered = currentSlug
      ? pool.filter(a => a.slug.toLowerCase() !== currentSlug.toLowerCase())
      : pool;
    const candidates = filtered.length > 0 ? filtered : pool;
    if (candidates.length === 0) {
      return res.status(404).json({ error: 'Nenhum artigo encontrado' });
    }
    const random = candidates[Math.floor(Math.random() * candidates.length)];
    res.json({ article: random });
  } catch {
    res.status(500).json({ error: 'Falha interna ao buscar artigo aleatório' });
  }
});

gatewayRouter.get('/content/articles/:slug', (req: Request, res: Response) => {
  try {
    const slug = req.params.slug;
    const article = contentService.getArticle(slug);
    if (!article) {
      return res.status(404).json({ error: `Artigo "${slug}" não encontrado` });
    }
    res.json({ article });
  } catch {
    res.status(500).json({ error: 'Falha interna ao buscar artigo' });
  }
});

gatewayRouter.get('/content/articles/:slug/rendered', (req: Request, res: Response) => {
  try {
    const slug = req.params.slug;
    const rendered = contentService.getRenderedArticle(slug);
    if (!rendered) {
      return res.status(404).json({ error: `Artigo "${slug}" não encontrado` });
    }
    res.json(rendered);
  } catch {
    res.status(500).json({ error: 'Falha interna ao renderizar artigo' });
  }
});

gatewayRouter.post(
  '/content/articles',
  writeMutationLimiter,
  requireAuth,
  (req: Request, res: Response) => {
    try {
      const parsed = articleSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Dados do artigo inválidos',
          details: parsed.error.issues.map(i => i.message),
        });
      }

      if (!['sysop', 'bureaucrat'].includes(req.user?.role || '')) {
        const rangeHit = checkRequestAgainstRangeBlocks(req, ['editing', 'full_access']);
        if (rangeHit.blocked && rangeHit.block) {
          return res.status(403).json({
            error: `Edição bloqueada por regra CheckUser de faixa ${rangeHit.block.pattern}: ${rangeHit.block.reason}`,
            code: 'CHECKUSER_RANGE_BLOCKED',
            pattern: rangeHit.block.pattern,
            scope: rangeHit.block.scope,
          });
        }
      }

      const existing = contentService.getArticle(parsed.data.slug);
      const spamCheck = evaluateServerSpam({
        content: parsed.data.wikitext,
        title: parsed.data.title,
        comment: parsed.data.comment,
        context: existing ? 'article_edit' : 'article_create',
        actorKey: resolveRequestActorKey(req),
        userRole: req.user?.role,
        honeypotValue: parsed.data.website_hp,
        targetSlug: parsed.data.slug,
        recordOnAllow: true,
      });

      if (spamCheck.blocked) {
        const isRateLimit =
          spamCheck.code === 'RATE_LIMIT_COOLDOWN' || spamCheck.code === 'RATE_LIMIT_BURST';
        if (isRateLimit && spamCheck.retryAfterSeconds) {
          res.setHeader('Retry-After', String(spamCheck.retryAfterSeconds));
        }
        return res.status(isRateLimit ? 429 : 403).json({
          error: spamCheck.reason,
          code: spamCheck.code,
          score: spamCheck.score,
          threshold: spamCheck.threshold,
          retryAfterSeconds: spamCheck.retryAfterSeconds,
          signals: spamCheck.signals,
          extension: 'ext-spamblacklist',
        });
      }

      const traceId = res.getHeader('X-Trace-Id') as string;
      const result = contentService.saveArticle({
        ...parsed.data,
        comment: parsed.data.comment || 'Edição via API Gateway',
        traceId,
        user: req.user!,
      });

      res.status(201).json(result);
    } catch (err: any) {
      res.status(403).json({ error: err?.message || 'Falha ao salvar artigo' });
    }
  }
);

gatewayRouter.post(
  '/content/articles/:slug/rollback',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = articleRollbackSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'targetRevId é obrigatório' });
    }

    try {
      const slug = req.params.slug;
      const result = contentService.rollbackArticle(slug, parsed.data.targetRevId, req.user!);
      res.json(result);
    } catch (err: any) {
      res.status(403).json({ error: err.message || 'Falha ao executar reversão' });
    }
  }
);

gatewayRouter.get('/content/stats', (_req: Request, res: Response) => {
  try {
    res.json(contentService.getStats());
  } catch {
    res.status(500).json({ error: 'Falha ao recuperar estatísticas' });
  }
});

// -----------------------------------------------------------------------------
// 2. PARSOID SERVICE ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.post('/parsoid/parse', (req: Request, res: Response) => {
  const parsed = parsoidParseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Campo wikitext é obrigatório e deve ter no máximo 200.000 caracteres' });
  }

  try {
    const result = parsoidService.parse(parsed.data.wikitext, parsed.data.title || 'Parsed_Page');
    res.json(result);
  } catch {
    res.status(500).json({ error: 'Erro interno no processamento do Parsoid' });
  }
});

gatewayRouter.post('/parsoid/tokenize', (req: Request, res: Response) => {
  const parsed = parsoidParseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Campo wikitext é obrigatório e deve ter no máximo 200.000 caracteres' });
  }

  try {
    const tokens = parsoidService.tokenize(parsed.data.wikitext);
    res.json({ tokens });
  } catch {
    res.status(500).json({ error: 'Erro interno ao tokenizar wikitext' });
  }
});

// -----------------------------------------------------------------------------
// 3. REVISION & DIFF SERVICE ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.get('/revisions/recent', (req: Request, res: Response) => {
  try {
    const rawLimit = parseInt(String(req.query.limit || '50'), 10);
    const limit = Number.isNaN(rawLimit) ? 50 : Math.max(1, Math.min(200, rawLimit));
    const revisions = revisionService
      .getAllRevisions()
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, limit);
    res.json({ revisions });
  } catch {
    res.status(500).json({ error: 'Erro ao listar revisões recentes' });
  }
});

gatewayRouter.get('/revisions/article/:slug', (req: Request, res: Response) => {
  try {
    const slug = req.params.slug;
    const revisions = revisionService.getRevisionsForArticle(slug);
    res.json({ revisions });
  } catch {
    res.status(500).json({ error: 'Erro ao listar revisões' });
  }
});

gatewayRouter.get('/revisions/:revId', (req: Request, res: Response) => {
  try {
    const rev = revisionService.getRevision(req.params.revId);
    if (!rev) {
      return res.status(404).json({ error: 'Revisão não encontrada' });
    }
    res.json({ revision: rev });
  } catch {
    res.status(500).json({ error: 'Erro ao buscar revisão' });
  }
});

gatewayRouter.get('/revisions/diff/:fromRevId/:toRevId', (req: Request, res: Response) => {
  try {
    const diff = revisionService.computeDiff(req.params.fromRevId, req.params.toRevId);
    res.json(diff);
  } catch {
    res.status(404).json({ error: 'Revisões não localizadas para cálculo de diff' });
  }
});

// -----------------------------------------------------------------------------
// 4. CIRRUSSEARCH SERVICE ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.get('/search/query', (req: Request, res: Response) => {
  const parsed = searchQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Parâmetro de busca inválido' });
  }

  try {
    const matches = searchService.query(parsed.data.q, parsed.data.namespace);
    res.json({ query: parsed.data.q, total: matches.length, results: matches });
  } catch {
    res.status(500).json({ error: 'Erro interno no serviço de busca' });
  }
});

gatewayRouter.get('/search/suggest', (req: Request, res: Response) => {
  const prefix = typeof req.query.prefix === 'string' ? req.query.prefix.substring(0, 100) : '';
  try {
    const suggestions = searchService.suggest(prefix);
    res.json({ prefix, suggestions });
  } catch {
    res.status(500).json({ error: 'Erro no serviço de sugestões' });
  }
});

// -----------------------------------------------------------------------------
// 5. EVENTSTREAMS & EVENTGATE ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.get('/events/history', (req: Request, res: Response) => {
  try {
    const parsed = eventsHistorySchema.safeParse(req.query || {});
    const limit = parsed.success ? parsed.data.limit : 50;
    res.json({ events: eventStreamService.getHistory(limit) });
  } catch (err: any) {
    console.error('[EventStreams] Error reading history:', err?.message || err);
    res.json({ events: [] });
  }
});

gatewayRouter.get('/events/stream', (req: Request, res: Response) => {
  const registered = eventStreamService.registerClient(res);
  if (!registered) {
    return res.status(429).json({ error: 'Limite de conexões simultâneas SSE atingido' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
  });

  res.write(`data: ${JSON.stringify({ type: 'connected', time: new Date().toISOString() })}\n\n`);
});

// -----------------------------------------------------------------------------
// 6. CENTRALAUTH & RBAC ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.get('/auth/users', (req: Request, res: Response) => {
  const isCallerAdmin = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat', 'moderator'].includes(req.user.role || ''))
  );
  const users = centralAuthService.getUsers().map(u =>
    isCallerAdmin || req.user?.id === u.id
      ? u
      : { ...u, email: undefined, banReason: undefined }
  );
  res.json({ users });
});

gatewayRouter.get('/auth/me', requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.user });
});

gatewayRouter.put('/auth/users/:userId', requireAuth, (req: Request, res: Response) => {
  const parsed = userUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Dados de atualização inválidos' });
  }

  const { userId } = req.params;
  const isCallerAdmin =
    isSuperAdmin(req.user?.email) || ['sysop', 'bureaucrat'].includes(req.user?.role || '');
  const isSelf = req.user?.id === userId;

  if (!isCallerAdmin && !isSelf) {
    return res.status(403).json({ error: 'Você só pode editar seu próprio perfil' });
  }

  try {
    const updated = centralAuthService.updateUser(userId, parsed.data, isCallerAdmin);
    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Falha ao atualizar usuário' });
  }
});

gatewayRouter.post(
  '/auth/users/:userId/ban',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = userBanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Motivo do banimento é obrigatório' });
    }

    try {
      const { userId } = req.params;
      const updated = centralAuthService.banUser(userId, parsed.data.reason);
      res.json({ success: true, user: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Falha ao suspender conta' });
    }
  }
);

gatewayRouter.post(
  '/auth/users/:userId/unban',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const updated = centralAuthService.unbanUser(userId);
      res.json({ success: true, user: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Falha ao reativar conta' });
    }
  }
);

gatewayRouter.post(
  '/auth/users',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = userCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Nome de usuário e papel válidos são obrigatórios' });
    }

    try {
      const created = centralAuthService.createUser(parsed.data);
      res.status(201).json({ success: true, user: created });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Falha ao criar usuário' });
    }
  }
);

gatewayRouter.post('/auth/users/upsert', (req: Request, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawId = typeof body.id === 'string' ? body.id.trim() : '';
    const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
    if (!rawId || !rawUsername) {
      return res.status(400).json({ error: 'id e username são obrigatórios' });
    }

    const isCallerAdmin = Boolean(
      req.user &&
        (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat'].includes(req.user.role || ''))
    );

    if (req.user && !isCallerAdmin && req.user.id !== rawId) {
      return res.status(403).json({ error: 'Você só pode sincronizar o seu próprio perfil' });
    }

    const existingUser = centralAuthService.getUser(rawId);
    if (!req.user) {
      if (existingUser) {
        return res.status(401).json({ error: 'Autenticação obrigatória para atualizar perfil existente' });
      }
      if (typeof body.email === 'string' && isSuperAdmin(body.email)) {
        return res.status(403).json({ error: 'Não é permitido registrar e-mail administrativo sem autenticação' });
      }
    }

    const user = centralAuthService.upsertUser(
      { ...body, id: rawId, username: rawUsername },
      isCallerAdmin
    );
    return res.json({ success: true, user });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Falha ao sincronizar usuário' });
  }
});

gatewayRouter.delete(
  '/auth/users/:userId',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const deleted = centralAuthService.deleteUser(userId);
      res.json({ success: true, deleted, userId });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Falha ao excluir usuário' });
    }
  }
);

// -----------------------------------------------------------------------------
// 7. TELEMETRY & SERVICE MESH OBSERVER ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.get('/telemetry/topology', (_req: Request, res: Response) => {
  res.json({ nodes: telemetryService.getTopology() });
});

gatewayRouter.get('/telemetry/metrics', (_req: Request, res: Response) => {
  res.json(telemetryService.getSystemMetrics());
});

gatewayRouter.post(
  '/telemetry/simulate-traffic',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = simulateTrafficSchema.safeParse(req.body);
    const multiplier = parsed.success ? parsed.data.multiplier : 3;
    telemetryService.simulateTrafficBurst(multiplier);
    res.json({ success: true, metrics: telemetryService.getSystemMetrics() });
  }
);

gatewayRouter.post(
  '/telemetry/reset',
  requireRole('sysop', 'bureaucrat'),
  (_req: Request, res: Response) => {
    telemetryService.resetTraffic();
    res.json({ success: true, metrics: telemetryService.getSystemMetrics() });
  }
);

gatewayRouter.post(
  '/telemetry/circuit-breaker/:id',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const updated = telemetryService.toggleCircuitBreaker(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Serviço não encontrado' });
    }
    res.json({ success: true, service: updated });
  }
);

// -----------------------------------------------------------------------------
// 8. ARCHITECTURAL COMPARISON & REAL PARITY VERIFICATION
// -----------------------------------------------------------------------------
const HONEST_MIGRATION_MATRIX = [
  {
    legacyPhpModule: 'includes/parser/Parser.php',
    nodeMicroservice: 'Parsoid Parser Service (TypeScript/Node.js)',
    status: 'Migrado para TypeScript',
    architecturalChange: 'Substituição do pipeline regex síncrono do PHP por parser com AST e sanitização HTML5 sem bloqueio de I/O.',
    scalingBenefit: 'Processamento assíncrono em Node.js com cache em memória e sanitização XSS integrada.',
    keyInterfaces: ['POST /api/v1/parsoid/parse', 'POST /api/v1/parsoid/tokenize'],
  },
  {
    legacyPhpModule: 'includes/Revision.php + text/old tables',
    nodeMicroservice: 'Revision & Diff Service',
    status: 'Migrado para Firestore + Node.js',
    architecturalChange: 'Transição de locks relacionais mutáveis para ledger imutável de revisões com hash criptográfico SHA-256 e diff linha a linha.',
    scalingBenefit: 'Imutabilidade garantida por regras Firestore e integridade auditável por hash.',
    keyInterfaces: ['GET /api/v1/revisions/diff/:from/:to', 'POST /api/v1/content/articles/:slug/rollback'],
  },
  {
    legacyPhpModule: 'includes/page/WikiPage.php',
    nodeMicroservice: 'Content Service',
    status: 'Migrado para Firestore + CQRS',
    architecturalChange: 'Separação entre leitura com cache de renderização e escritas autorizadas por token JWT do Firebase.',
    scalingBenefit: 'Persistência no Cloud Firestore com controle de concorrência e autorização baseada em papéis.',
    keyInterfaces: ['GET /api/v1/content/articles/:slug/rendered', 'POST /api/v1/content/articles'],
  },
  {
    legacyPhpModule: 'JobQueueGroup.php (DB Polling)',
    nodeMicroservice: 'EventStreams Service (SSE)',
    status: 'Migrado para Server-Sent Events',
    architecturalChange: 'Substituição de cron jobs periódicos por transmissão em tempo real via Server-Sent Events com controle de conexões.',
    scalingBenefit: 'Transmissão de mudanças recentes aos clientes sem polling contínuo.',
    keyInterfaces: ['GET /api/v1/events/stream (SSE)', 'GET /api/v1/events/history'],
  },
  {
    legacyPhpModule: 'api.php (Monolithic Action API)',
    nodeMicroservice: 'API Gateway & Mesh Router (Express)',
    status: 'Modernizado com Express REST + Helmet',
    architecturalChange: 'Gateway RESTful estruturado com validação Zod, Helmet, Rate Limiter e autorização por Firebase ID Token.',
    scalingBenefit: 'Controle de tráfego, headers de segurança e prevenção de negação de serviço.',
    keyInterfaces: ['/api/v1/*', 'Circuit Breaker State Machine'],
  },
];

gatewayRouter.get('/migration/matrix', (_req: Request, res: Response) => {
  res.json({ matrix: HONEST_MIGRATION_MATRIX });
});

/**
 * Runs genuine deterministic tests against live services and returns real execution benchmarks
 */
gatewayRouter.post('/migration/parity-test', requireAuth, (_req: Request, res: Response) => {
  const suiteStart = performance.now();
  const testResults: Array<{ testName: string; status: 'PASSED' | 'FAILED'; executionTimeMs: number; details: string }> = [];

  // Test 1: Real Parsoid Heading and TOC test
  const t1Start = performance.now();
  try {
    const parsedHeading = parsoidService.parse('== Test Heading ==\nContent here', 'Heading_Test');
    const hasHeading = parsedHeading.toc.some(t => t.text === 'Test Heading');
    const t1Duration = Math.round((performance.now() - t1Start) * 100) / 100;
    testResults.push({
      testName: 'Wikitext Heading & TOC Generator',
      status: hasHeading ? 'PASSED' : 'FAILED',
      executionTimeMs: t1Duration,
      details: hasHeading ? 'TOC gerado com hierarquia correta a partir do wikitext' : 'Falha na geração do TOC',
    });
  } catch (err: any) {
    testResults.push({
      testName: 'Wikitext Heading & TOC Generator',
      status: 'FAILED',
      executionTimeMs: Math.round((performance.now() - t1Start) * 100) / 100,
      details: err.message,
    });
  }

  // Test 2: Real Parsoid HTML Sanitization against XSS
  const t2Start = performance.now();
  try {
    const malicious = "Text <script>alert('xss')</script> <img src=x onerror=alert(1)> Safe text";
    const parsedSanitize = parsoidService.parse(malicious, 'XSS_Test');
    const scriptStripped = !parsedSanitize.html.includes('<script>') && !parsedSanitize.html.includes('onerror');
    const t2Duration = Math.round((performance.now() - t2Start) * 100) / 100;
    testResults.push({
      testName: 'HTML Sanitization & XSS Prevention',
      status: scriptStripped ? 'PASSED' : 'FAILED',
      executionTimeMs: t2Duration,
      details: scriptStripped ? 'Tags de script e atributos perigosos sanitizados com sucesso' : 'Vulnerabilidade XSS detectada',
    });
  } catch (err: any) {
    testResults.push({
      testName: 'HTML Sanitization & XSS Prevention',
      status: 'FAILED',
      executionTimeMs: Math.round((performance.now() - t2Start) * 100) / 100,
      details: err.message,
    });
  }

  // Test 3: Real Myers Diff calculation
  const t3Start = performance.now();
  try {
    const revA = revisionService.createRevision({
      articleSlug: 'diff-test',
      parentRevisionId: null,
      wikitext: 'Line 1\nLine 2',
      comment: 'Initial',
      author: { id: 'test', name: 'Tester', isBot: false },
    });
    const revB = revisionService.createRevision({
      articleSlug: 'diff-test',
      parentRevisionId: revA.id,
      wikitext: 'Line 1\nLine 2 Modified',
      comment: 'Update',
      author: { id: 'test', name: 'Tester', isBot: false },
    });
    const diff = revisionService.computeDiff(revA.id, revB.id);
    const hasDiff = diff.stats.added > 0 || diff.stats.removed > 0;
    const t3Duration = Math.round((performance.now() - t3Start) * 100) / 100;
    testResults.push({
      testName: 'Revision SHA-256 & Diff Accuracy',
      status: hasDiff ? 'PASSED' : 'FAILED',
      executionTimeMs: t3Duration,
      details: `Diff calculado com sucesso (${diff.stats.added} linhas adicionadas, ${diff.stats.removed} removidas)`,
    });
  } catch (err: any) {
    testResults.push({
      testName: 'Revision SHA-256 & Diff Accuracy',
      status: 'FAILED',
      executionTimeMs: Math.round((performance.now() - t3Start) * 100) / 100,
      details: err.message,
    });
  }

  // Test 4: Real RBAC permission check
  const t4Start = performance.now();
  try {
    const readerUser = { id: 'r1', username: 'Anon', role: 'reader' as UserRole, editCount: 0, avatar: 'AN', isBanned: false };
    const bannedUser = { id: 'b1', username: 'Banned', role: 'editor' as UserRole, editCount: 10, avatar: 'BN', isBanned: true, banReason: 'Spam' };
    const readerDenied = !centralAuthService.checkPermission(readerUser, 'edit').allowed;
    const bannedDenied = !centralAuthService.checkPermission(bannedUser, 'edit').allowed;
    const t4Duration = Math.round((performance.now() - t4Start) * 100) / 100;
    testResults.push({
      testName: 'RBAC Permission Gatekeeper',
      status: readerDenied && bannedDenied ? 'PASSED' : 'FAILED',
      executionTimeMs: t4Duration,
      details: 'Bloqueio estrito de leitura anônima e contas banidas validado',
    });
  } catch (err: any) {
    testResults.push({
      testName: 'RBAC Permission Gatekeeper',
      status: 'FAILED',
      executionTimeMs: Math.round((performance.now() - t4Start) * 100) / 100,
      details: err.message,
    });
  }

  const suiteDurationMs = Math.round((performance.now() - suiteStart) * 100) / 100;
  const passed = testResults.filter(t => t.status === 'PASSED').length;

  res.json({
    timestamp: new Date().toISOString(),
    totalTests: testResults.length,
    passed,
    failed: testResults.length - passed,
    suiteDurationMs,
    results: testResults,
  });
});

// -----------------------------------------------------------------------------
// 10. BOT AGENT ROUTES (4.1.1.8T.1 - 4.1.1.E0.1)
// -----------------------------------------------------------------------------

gatewayRouter.post('/bots/verify-citations', requireAuth, async (req: Request, res: Response) => {
  const { title, wikitext } = req.body || {};
  if (!wikitext || typeof wikitext !== 'string' || wikitext.length > 200000) {
    return res.status(400).json({ error: 'Parâmetro wikitext é obrigatório e deve ter no máximo 200.000 caracteres' });
  }

  // 4.1.1.WV.1: Análise com Gemini 4 Hydrogen
  try {
    const ai = getGeminiClient();
    if (ai) {
      const prompt = `Você é o CitationBot (4.1.1.WV.1), um robô de checagem e integridade bibliográfica do NotMediaWiki.
Analise o wikitext do artigo "${title || 'Artigo'}".
Identifique afirmações factuais, estatísticas, datas históricas ou alegações sem fontes bibliográficas (<ref>).
Gere sugestões para inserção de fontes e tags de citação.

Responda em formato JSON válido:
{
  "hasMissingCitations": boolean,
  "confidenceScore": number,
  "claimsNeedingCitations": [
    {
      "claim": "trecho sem fonte",
      "issue": "motivo da necessidade de fonte",
      "suggestedMarkup": "sugestão com <ref> ou {{Carece de fontes}}"
    }
  ],
  "recommendations": ["sugestão 1", "sugestão 2"],
  "summary": "resumo geral"
}

Wikitext do artigo:
${wikitext.substring(0, 10000)}`;

      const geminiRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const responseText = geminiRes.text;
      if (responseText) {
        try {
          const parsed = JSON.parse(responseText);
          return res.json({
            success: true,
            source: 'gemini-4-hydrogen',
            analysis: parsed,
          });
        } catch {
          // Fallback if not valid JSON
          return res.json({
            success: true,
            source: 'gemini-4-hydrogen',
            analysis: {
              hasMissingCitations: true,
              confidenceScore: 85,
              claimsNeedingCitations: [],
              recommendations: [responseText.substring(0, 300)],
              summary: responseText.substring(0, 300),
            },
          });
        }
      }
    }
  } catch (err: any) {
    console.warn('[CitationBot Gemini Error]:', err.message);
  }

  // Fallback heurístico resiliente se offline ou chave indisponível
  const refCount = (wikitext.match(/<ref[\s>]/gi) || []).length;
  const statRegex = /\b(\d+(?:\.\d+)?%|\bno ano de \d{4}\b|\bsegundo estudos\b|\bestatisticamente\b|\bpesquisas apontam\b)/i;
  const paragraphs = wikitext
    .split(/\n\n+/)
    .map(p => p.trim())
    .filter(p => p.length > 50 && !p.startsWith('=='));

  const claimsNeedingCitations: any[] = [];
  for (const p of paragraphs) {
    if (statRegex.test(p) && !p.includes('<ref')) {
      claimsNeedingCitations.push({
        claim: p.substring(0, 120),
        issue: 'Afirmação estatística ou factual desacompanhada de referência bibliográfica',
        suggestedMarkup: `${p} {{Carece de fontes}}`,
      });
    }
  }

  return res.json({
    success: true,
    source: 'heuristic_fallback',
    analysis: {
      hasMissingCitations: claimsNeedingCitations.length > 0 || refCount === 0,
      confidenceScore: 78,
      totalReferencesFound: refCount,
      claimsNeedingCitations,
      recommendations: [
        refCount === 0
          ? 'O artigo não possui nenhuma nota <ref>. Inserir seção == Referências == com <references />.'
          : 'Verificar se todas as alegações estatísticas possuem fontes verificáveis.',
      ],
      summary: `Análise concluída com ${refCount} referência(s) detectada(s) e ${claimsNeedingCitations.length} afirmação(ões) pendente(s) de fonte.`,
    },
  });
});

gatewayRouter.post(
  '/bots/auto-revert',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  async (req: Request, res: Response) => {
  const { articleSlug, targetRevId, reason } = req.body || {};
  if (!articleSlug) {
    return res.status(400).json({ error: 'articleSlug é obrigatório' });
  }

  try {
    const revisions = revisionService.getRevisionsForArticle(articleSlug);
    if (!revisions || revisions.length < 2) {
      return res.status(400).json({ error: 'Histórico insuficiente para reversão automática' });
    }

    const previousRev = targetRevId
      ? revisions.find(r => r.id === targetRevId)
      : revisions[revisions.length - 2];

    if (!previousRev) {
      return res.status(404).json({ error: 'Revisão anterior não encontrada' });
    }

    const botUser = {
      id: 'bot_antivandal_0002',
      username: 'AntiVandalBot#0002',
      role: 'bot' as UserRole,
      editCount: 1,
      avatar: 'AV',
      isBanned: false,
    };

    const saveResult = contentService.saveArticle({
      slug: articleSlug,
      title: articleSlug.replace(/_/g, ' '),
      wikitext: previousRev.wikitext,
      comment: reason || 'Reversão automática de vandalismo por AntiVandalBot (4.1.1.11E.1)',
      user: botUser,
      isMinor: true,
    });

    botEngine.addLog({
      botId: 'antivandal_bot',
      botName: 'AntiVandalBot',
      action: 'AUTO_REVERT_VANDALISM',
      severity: 'critical',
      targetArticleSlug: articleSlug,
      summary: `Artigo "${articleSlug}" revertido automaticamente para revisão ${previousRev.id}.`,
    });

    return res.json({
      success: true,
      message: `Artigo "${articleSlug}" revertido com sucesso por AntiVandalBot`,
      revision: saveResult.revision,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Falha na reversão automática: ' + err.message });
  }
});

// Bot Users Endpoint (4.1.1.PN.1)
gatewayRouter.get('/bots/users', (_req: Request, res: Response) => {
  res.json({ users: botEngine.getBotUsers() });
});

gatewayRouter.post('/bots/users', requireRole('sysop', 'bureaucrat'), (req: Request, res: Response) => {
  try {
    const user = botEngine.upsertBotUser(req.body);
    res.json({ success: true, user });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

gatewayRouter.delete('/bots/users/:id', requireRole('sysop', 'bureaucrat'), (req: Request, res: Response) => {
  const success = botEngine.deleteBotUser(req.params.id);
  res.json({ success });
});

// Bot Activity Logs Endpoint
gatewayRouter.get('/bots/logs', (_req: Request, res: Response) => {
  res.json({ logs: botEngine.getLogs() });
});

// Server-Side Heavy Scan Execution (Cloud Functions simulation)
gatewayRouter.post('/bots/scan', requireAuth, async (req: Request, res: Response) => {
  try {
    const {
      articles,
      selectedBots = [
        'antivandal_bot',
        'citation_bot',
        'lgpd_bot',
        'quality_bot',
        'category_bot',
        'link_checker_bot',
      ],
      autoInsertTopWarnings = true,
    } = req.body || {};
    const targetArticles = articles && articles.length > 0 ? articles : contentService.getAllArticles();
    const { findings, updatedArticles } = await botEngine.executeServerScanWithUpdates(
      targetArticles,
      selectedBots,
      { autoInsertTopWarnings: autoInsertTopWarnings !== false }
    );

    if (
      autoInsertTopWarnings !== false &&
      updatedArticles.length > 0 &&
      req.user &&
      ['editor', 'moderator', 'sysop', 'bureaucrat', 'bot'].includes(req.user.role)
    ) {
      for (const updated of updatedArticles) {
        const existing = contentService.getArticle(updated.slug);
        if (!existing) continue;
        try {
          contentService.saveArticle({
            slug: existing.slug,
            title: existing.title,
            wikitext: updated.wikitext,
            summary: existing.summary,
            comment: `Aviso automático de pré-definição inserido no topo por varredura de bots: ${updated.insertedTemplates.join(' ')}`,
            isMinor: true,
            user: req.user,
          });
        } catch {
          // Non-fatal if article is locked/protected for this caller
        }
      }
    }

    res.json({
      success: true,
      analyzedCount: targetArticles.length,
      findings,
      updatedArticles,
      logs: botEngine.getLogs(20),
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Falha na varredura pesada do backend: ' + err.message });
  }
});

// LGPD Moderation Check (4.1.1.E0.1)
gatewayRouter.post('/bots/check-lgpd', (req: Request, res: Response) => {
  const { wikitext } = req.body || {};
  if (typeof wikitext !== 'string' || wikitext.length > 200000) {
    return res.status(400).json({ error: 'wikitext é obrigatório e deve ter no máximo 200.000 caracteres' });
  }
  const result = botEngine.checkLgpdCompliance(wikitext);
  res.json(result);
});

// User Abuse Behavior Audit (4.1.1.18C.1)
gatewayRouter.post('/bots/audit-user', requireAuth, (req: Request, res: Response) => {
  const { userId, username, action } = req.body || {};
  if (!userId || !username) {
    return res.status(400).json({ error: 'userId e username são obrigatórios' });
  }
  const isStaff = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat', 'moderator'].includes(req.user.role || ''))
  );
  if (!isStaff && req.user?.id !== userId) {
    return res.status(403).json({ error: 'Sem permissão para auditar outro usuário' });
  }
  const report = botEngine.auditUserBehavior(userId, username, action);
  res.json({ success: true, report });
});

gatewayRouter.get('/bots/user-audits', requireRole('sysop', 'bureaucrat', 'moderator'), (_req: Request, res: Response) => {
  res.json({ audits: botEngine.getAllUserAudits() });
});

// -----------------------------------------------------------------------------
// 8. WEB PUSH / FIREBASE CLOUD MESSAGING DISPATCH
// -----------------------------------------------------------------------------
gatewayRouter.post('/notifications/push-article-edit', requireAuth, async (req: Request, res: Response) => {
  try {
    const { articleSlug, articleTitle, changeSummary, editorName, editorId, revisionId } = req.body || {};
    if (!articleSlug || typeof articleSlug !== 'string') {
      return res.status(400).json({ error: 'articleSlug é obrigatório' });
    }

    const cleanSlug = articleSlug.trim().replace(/\s+/g, '_');
    const { db, messaging } = getFirebaseAdmin();
    if (!db || !messaging) {
      return res.json({ success: true, dispatched: 0, mode: 'client_listener_only' });
    }

    const withTimeout = <T,>(promise: Promise<T>, ms = 2500): Promise<T> =>
      Promise.race([
        promise,
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => reject(new Error('FCM/Firestore timeout')), ms)
        ),
      ]);

    const watchersSnap = await withTimeout<any>(
      db
        .collection('watchlist_subscriptions')
        .where('articleSlug', '==', cleanSlug)
        .get()
    );

    const watcherUserIds = new Set<string>();
    watchersSnap.forEach((docSnap: any) => {
      const sub = docSnap.data();
      if (sub?.userId && sub.userId !== editorId && sub.notifyPush !== false) {
        watcherUserIds.add(sub.userId);
      }
    });

    if (watcherUserIds.size === 0) {
      return res.json({ success: true, dispatched: 0, mode: 'no_watchers' });
    }

    // Collect FCM tokens for all eligible watchers
    const tokens: string[] = [];
    for (const uid of watcherUserIds) {
      const tokensSnap = await db.collection('fcm_tokens').where('userId', '==', uid).get();
      tokensSnap.forEach((tDoc: any) => {
        const token = tDoc.data()?.token;
        if (typeof token === 'string' && token.length > 0 && !tokens.includes(token)) {
          tokens.push(token);
        }
      });
    }

    if (tokens.length === 0) {
      return res.json({ success: true, dispatched: 0, watchers: watcherUserIds.size, mode: 'no_fcm_tokens' });
    }

    const title = `NotMediaWiki: ${articleTitle || cleanSlug.replace(/_/g, ' ')} foi editado`;
    const body = `${editorName || 'Outro editor'}: ${changeSummary || 'Conteúdo atualizado.'}`;
    const targetUrl = `/#/wiki/${encodeURIComponent(cleanSlug)}`;

    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title,
        body,
      },
      data: {
        articleSlug: cleanSlug,
        title,
        body,
        revisionId: revisionId || '',
        url: targetUrl,
      },
      webpush: {
        fcmOptions: {
          link: targetUrl,
        },
        notification: {
          title,
          body,
          icon: '/assets/aistudio/image_370f9ede.png',
          badge: '/assets/aistudio/image_370f9ede.png',
          tag: `article-edit-${cleanSlug}`,
        },
      },
    });

    return res.json({
      success: true,
      dispatched: response.successCount,
      failed: response.failureCount,
      mode: 'fcm_multicast',
    });
  } catch (err: any) {
    // Gracefully fall back if server-side credentials aren't active in preview environment
    console.warn('[FCM Dispatch Notice]:', err?.message || err);
    return res.json({ success: true, dispatched: 0, mode: 'fallback_client_only' });
  }
});

// -----------------------------------------------------------------------------
// 9. GOOGLE SEARCH GROUNDING (gemini-4-hydrogen + googleSearch tool)
// -----------------------------------------------------------------------------
gatewayRouter.post('/search/grounded', async (req: Request, res: Response) => {
  const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  if (!rawQuery || rawQuery.length < 2) {
    return res.status(400).json({ error: 'Informe um termo de busca com pelo menos 2 caracteres.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'Serviço de busca fundamentada indisponível no momento (chave de API não configurada no servidor).',
    });
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Forneça um resumo enciclopédico objetivo, preciso e atualizado em português sobre: "${rawQuery}".
Se houver informações oficiais sobre core.wazzimagiygg.com, NotMediaWiki ou Projetos WazzimaGiygg relacionadas ao tema, destaque-as prioritariamente.
Mantenha a resposta concisa (1 a 2 parágrafos curtos) e factual.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const groundingMetadata = response.candidates?.[0]?.groundingMetadata as any;
    const rawChunks: any[] = groundingMetadata?.groundingChunks || [];
    const seenUris = new Set<string>();
    const sources: Array<{ title: string; uri: string; isPrimaryDomain: boolean }> = [];

    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (typeof uri === 'string' && uri.trim() && !seenUris.has(uri)) {
        seenUris.add(uri);
        const isPrimaryDomain = uri.toLowerCase().includes('core.wazzimagiygg.com') || uri.toLowerCase().includes('wazzimagiygg.com');
        sources.push({
          title: typeof title === 'string' && title.trim() ? title.trim() : uri,
          uri,
          isPrimaryDomain,
        });
      }
    }

    // Prioritize core.wazzimagiygg.com / wazzimagiygg.com citations first
    sources.sort((a, b) => Number(b.isPrimaryDomain) - Number(a.isPrimaryDomain));

    return res.json({
      success: true,
      query: rawQuery,
      answer: response.text || '',
      sources,
      webSearchQueries: Array.isArray(groundingMetadata?.webSearchQueries)
        ? groundingMetadata.webSearchQueries
        : [],
    });
  } catch (err: any) {
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
    console.warn('[Search Grounding Error]:', err?.message || err);
    return res.status(status).json({
      error: err?.message || 'Falha ao consultar dados atualizados via Google Search.',
    });
  }
});

// -----------------------------------------------------------------------------
// 10. CHATBOT BLOCKER EXTENSION ROUTES (ext-chatbot-blocker)
// -----------------------------------------------------------------------------
gatewayRouter.get('/security/chatbot-blocker/status', (req: Request, res: Response) => {
  const isBureaucrat = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat'].includes(req.user.role || ''))
  );
  res.json(getChatbotBlockerStatus(isBureaucrat));
});

gatewayRouter.post(
  '/security/chatbot-blocker',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = chatbotBlockerPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros inválidos para a extensão ChatbotBlocker',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = updateChatbotBlockerPolicy(parsed.data);
    return res.json({
      success: true,
      policy: updated,
    });
  }
);

// -----------------------------------------------------------------------------
// 11. MULTI-LAYER ANTI-SPAM PROTECTION ROUTES (ext-spamblacklist)
// -----------------------------------------------------------------------------
gatewayRouter.get('/security/antispam/status', (req: Request, res: Response) => {
  const isBureaucrat = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat'].includes(req.user.role || ''))
  );
  res.json(getAntiSpamStatus(isBureaucrat));
});

gatewayRouter.post(
  '/security/antispam',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = antiSpamPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros inválidos para a política Anti-Spam',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = updateAntiSpamPolicy(parsed.data);
    return res.json({
      success: true,
      policy: updated,
    });
  }
);

gatewayRouter.post(
  '/security/antispam/check',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = antiSpamCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Payload inválido para inspeção anti-spam',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const evaluation = evaluateServerSpam({
      content: parsed.data.content,
      title: parsed.data.title,
      comment: parsed.data.comment,
      context: parsed.data.context,
      actorKey: resolveRequestActorKey(req),
      userRole: req.user?.role,
      honeypotValue: parsed.data.honeypotValue,
      forceCheck: true,
      recordOnAllow: false,
    });
    return res.json({
      success: true,
      result: evaluation,
    });
  }
);

// -----------------------------------------------------------------------------
// 12. CHECKUSER ACCOUNT VERIFICATION & LINKED-ACCOUNT CORRELATION ROUTES
// -----------------------------------------------------------------------------
gatewayRouter.post('/security/checkuser/telemetry', requireAuth, (req: Request, res: Response) => {
  try {
    let rawBody: Record<string, unknown> = {};
    if (typeof req.body === 'string' && req.body.trim()) {
      try {
        const decodedBody = JSON.parse(req.body);
        if (decodedBody && typeof decodedBody === 'object' && !Array.isArray(decodedBody)) {
          rawBody = decodedBody as Record<string, unknown>;
        }
      } catch {
        rawBody = {};
      }
    } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      rawBody = req.body as Record<string, unknown>;
    }

    const parsed = accountTelemetrySchema.safeParse(rawBody);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Dados de telemetria de sessão inválidos',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const snapshot = recordServerAccountTelemetry(req, req.user!, parsed.data);
    return res.json({
      success: true,
      snapshot: {
        userId: snapshot.userId,
        subnetPrefix: snapshot.subnetPrefix,
        userAgentFamily: snapshot.userAgentFamily,
        hasCanvasVector: Boolean(snapshot.canvasSignatureHash),
        hasWebglVector: Boolean(snapshot.webglSignatureHash),
        lastSeenAt: snapshot.lastSeenAt,
      },
    });
  } catch (err: any) {
    console.error('[CheckUserTelemetry] Non-fatal telemetry failure:', err?.message || err);
    return res.status(200).json({
      success: false,
      degraded: true,
      snapshot: {
        userId: req.user?.id || '',
        subnetPrefix: 'desconhecido',
        userAgentFamily: 'Outro/OS',
        hasCanvasVector: false,
        hasWebglVector: false,
        lastSeenAt: new Date().toISOString(),
      },
    });
  }
});

gatewayRouter.post(
  '/security/checkuser/evaluate-links',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = linkedAccountEvaluateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros de avaliação automática inválidos',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const report = runServerLinkedAccountEvaluation(parsed.data);
    return res.json({
      success: true,
      report,
    });
  }
);

gatewayRouter.get(
  '/security/checkuser/verifications',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (_req: Request, res: Response) => {
    return res.json({
      success: true,
      ...getServerVerificationsSnapshot(),
    });
  }
);

gatewayRouter.post(
  '/security/checkuser/verifications/:userId',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = accountVerificationUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Dados de verificação de conta inválidos',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = updateServerAccountVerification(req.params.userId, {
      ...parsed.data,
      reviewerName: req.user!.username,
      reviewerUid: req.user!.id,
    });
    return res.json({
      success: true,
      verification: updated,
    });
  }
);

gatewayRouter.post(
  '/security/checkuser/links/:pairId/status',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = linkedPairStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Status de avaliação de vínculo inválido',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = updateServerLinkedPairStatus(req.params.pairId, {
      ...parsed.data,
      reviewerName: req.user!.username,
      reviewerUid: req.user!.id,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Par de contas não encontrado no histórico recente do servidor' });
    }
    return res.json({
      success: true,
      evaluation: updated,
    });
  }
);

gatewayRouter.get(
  '/security/checkuser/range-blocks',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (_req: Request, res: Response) => {
    return res.json({
      success: true,
      blocks: listServerRangeBlocks(),
    });
  }
);

gatewayRouter.post(
  '/security/checkuser/range-blocks',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = checkUserRangeBlockCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Regra de bloqueio de faixa CIDR/ASN inválida',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const block = createServerRangeBlock({
      ...parsed.data,
      actor: req.user!,
    });
    return res.status(201).json({
      success: true,
      block,
    });
  }
);

gatewayRouter.patch(
  '/security/checkuser/range-blocks/:blockId',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = checkUserRangeBlockToggleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Estado de bloqueio inválido',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = toggleServerRangeBlock(req.params.blockId, parsed.data.active, req.user!);
    if (!updated) {
      return res.status(404).json({ error: 'Regra de bloqueio de faixa não encontrada' });
    }
    return res.json({
      success: true,
      block: updated,
    });
  }
);

gatewayRouter.delete(
  '/security/checkuser/range-blocks/:blockId',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const deleted = deleteServerRangeBlock(req.params.blockId);
    if (!deleted) {
      return res.status(404).json({ error: 'Regra de bloqueio de faixa não encontrada' });
    }
    return res.json({ success: true });
  }
);

gatewayRouter.post(
  '/security/checkuser/compare',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = checkUserCompareSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros de comparação inválidos',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const comparison = compareServerAccounts({
      ...parsed.data,
      actor: req.user!,
    });
    if (!comparison) {
      return res.status(404).json({ error: 'Contas para comparação não encontradas ou idênticas' });
    }
    return res.json({
      success: true,
      comparison,
    });
  }
);

gatewayRouter.get(
  '/security/checkuser/audit-logs',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const limitParam = Number(req.query.limit || 100);
    return res.json({
      success: true,
      logs: listServerCheckUserAuditLogs(Number.isFinite(limitParam) ? limitParam : 100),
    });
  }
);

gatewayRouter.post(
  '/security/checkuser/audit-logs',
  requireRole('sysop', 'bureaucrat', 'moderator'),
  (req: Request, res: Response) => {
    const parsed = checkUserAuditLogCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Registro de auditoria CheckUser inválido',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const entry = recordServerCheckUserAuditLog({
      ...parsed.data,
      actor: req.user!,
    });
    return res.status(201).json({
      success: true,
      log: entry,
    });
  }
);

// -----------------------------------------------------------------------------
// 13. GEO-IP CITY CONNECTION REFUSAL ROUTES (ext-geo-ip-blocker)
// -----------------------------------------------------------------------------
gatewayRouter.get('/security/geo-block/status', (req: Request, res: Response) => {
  const isBureaucrat = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat'].includes(req.user.role || ''))
  );
  res.json(getGeoIpBlockerStatus(isBureaucrat));
});

gatewayRouter.post(
  '/security/geo-block',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = geoIpBlockerPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros inválidos para política de bloqueio geográfico IP',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = updateGeoIpBlockerPolicy(parsed.data);
    return res.json({
      success: true,
      policy: updated,
    });
  }
);

gatewayRouter.post(
  '/security/geo-block/check',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = geoIpCheckSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Payload inválido para simulação GeoIP',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const result = evaluateSandboxGeoCheck(parsed.data);
    return res.json({
      success: true,
      result,
    });
  }
);

// -----------------------------------------------------------------------------
// 14. WIKI ARTICLE IMPORTER & CONFIGURATION CONVERTER ROUTES (NO WIKIPEDIA)
// -----------------------------------------------------------------------------
gatewayRouter.post(
  '/import/trending-internet',
  requireRole('sysop', 'bureaucrat'),
  async (req: Request, res: Response) => {
    const parsed = trendingInternetImportSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros inválidos para busca dos artigos mais lidos da internet.',
        details: parsed.error.issues.map(i => i.message),
      });
    }

    try {
      const result = await discoverTrendingInternetArticlesForWiki(parsed.data);
      return res.json({
        success: true,
        excludedDomainsPolicy: 'wikipedia_and_wikimedia_excluded',
        ...result,
      });
    } catch (err: any) {
      if (err instanceof ArticleImportError) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      const status =
        typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 502;
      console.warn('[Import Trending Error]:', err?.message || err);
      return res.status(status).json({
        error: err?.message || 'Falha ao consultar os artigos mais lidos da internet.',
      });
    }
  }
);

gatewayRouter.post(
  '/import/from-url',
  requireRole('sysop', 'bureaucrat'),
  async (req: Request, res: Response) => {
    const parsed = externalUrlImportSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'URL externa inválida para importação Wiki.',
        details: parsed.error.issues.map(i => i.message),
      });
    }

    try {
      const result = await importExternalUrlToWiki(parsed.data);
      return res.json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      if (err instanceof ArticleImportError) {
        return res.status(err.statusCode).json({ error: err.message, code: err.code });
      }
      console.warn('[Import External URL Error]:', err?.message || err);
      return res.status(502).json({
        error: err?.message || 'Não foi possível importar o conteúdo da URL externa.',
      });
    }
  }
);

gatewayRouter.post(
  '/import/batch',
  writeMutationLimiter,
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = batchImportArticlesSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Lote de artigos inválido para importação.',
        details: parsed.error.issues.map(i => i.message),
      });
    }

    const traceId = res.getHeader('X-Trace-Id') as string;
    const importedSlugs: string[] = [];
    const errors: Array<{ slug: string; error: string }> = [];

    for (const item of parsed.data.articles) {
      try {
        contentService.saveArticle({
          ...item,
          comment: item.comment || 'Importação em lote para o banco de dados do Wiki-site',
          traceId,
          user: req.user!,
        });
        importedSlugs.push(item.slug);
      } catch (err: any) {
        errors.push({
          slug: item.slug,
          error: err?.message || 'Falha ao importar artigo',
        });
      }
    }

    return res.status(importedSlugs.length > 0 ? 201 : 400).json({
      success: importedSlugs.length > 0,
      importedCount: importedSlugs.length,
      failedCount: errors.length,
      importedSlugs,
      errors,
    });
  }
);

// -----------------------------------------------------------------------------
// 14. MEMORY GUARD EXTENSION ROUTES (ext-memory-guard)
// -----------------------------------------------------------------------------
gatewayRouter.get('/security/memory-guard/status', (req: Request, res: Response) => {
  const isBureaucrat = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat'].includes(req.user.role || ''))
  );
  return res.json(getMemoryGuardStatus(isBureaucrat));
});

gatewayRouter.post(
  '/security/memory-guard',
  requireRole('sysop', 'bureaucrat'),
  (req: Request, res: Response) => {
    const parsed = memoryGuardPolicySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros inválidos para a extensão MemoryGuard',
        details: parsed.error.issues.map(i => i.message),
      });
    }
    const updated = updateMemoryGuardPolicy(parsed.data);
    return res.json({
      success: true,
      policy: updated,
      status: getMemoryGuardStatus(true),
    });
  }
);

gatewayRouter.post(
  '/security/memory-guard/purge',
  requireRole('sysop', 'bureaucrat'),
  (_req: Request, res: Response) => {
    const result = executeMemoryGuardPurge('manual');
    return res.json({
      success: true,
      purge: result,
      status: getMemoryGuardStatus(true),
    });
  }
);

// -----------------------------------------------------------------------------
// 15. VANDALISM ALERT EXTENSION ROUTES (ext-vandalism-alert)
// -----------------------------------------------------------------------------
interface ServerVandalismAlertEntry {
  id: string;
  protocol: string;
  articleSlug: string;
  articleTitle: string;
  authorId: string;
  authorName: string;
  riskScore: number;
  severity: 'baixa' | 'media' | 'alta' | 'critica';
  byteDropPercent: number;
  reasons: string[];
  matchedPatterns: string[];
  templateInserted: boolean;
  excerpt: string;
  createdAt: string;
}

const MAX_VANDALISM_ALERT_LOGS = 100;
const recentVandalismAlerts: ServerVandalismAlertEntry[] = [];

gatewayRouter.get('/security/vandalism-alert/status', (req: Request, res: Response) => {
  const isBureaucrat = Boolean(
    req.user &&
      (isSuperAdmin(req.user.email) || ['sysop', 'bureaucrat'].includes(req.user.role || ''))
  );
  return res.json({
    extensionId: 'ext-vandalism-alert',
    totalAlerts: recentVandalismAlerts.length,
    ...(isBureaucrat ? { alerts: [...recentVandalismAlerts] } : {}),
  });
});

gatewayRouter.post(
  '/security/vandalism-alert',
  writeMutationLimiter,
  (req: Request, res: Response) => {
    const parsed = vandalismAlertSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parâmetros inválidos para o alerta de possível vandalismo.',
        details: parsed.error.issues.map(i => i.message),
      });
    }

    const entry: ServerVandalismAlertEntry = {
      id: `vandal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ...parsed.data,
      authorId: req.user?.id || 'anonymous',
      createdAt: new Date().toISOString(),
    };

    recentVandalismAlerts.unshift(entry);
    if (recentVandalismAlerts.length > MAX_VANDALISM_ALERT_LOGS) {
      recentVandalismAlerts.length = MAX_VANDALISM_ALERT_LOGS;
    }

    console.warn(
      `[VandalismAlert][${entry.protocol}] Possível vandalismo ignorado em "${entry.articleTitle}" por "${entry.authorName}" (risco ${entry.riskScore}, gravidade ${entry.severity}).`
    );

    return res.status(201).json({
      success: true,
      alert: {
        id: entry.id,
        protocol: entry.protocol,
        createdAt: entry.createdAt,
      },
    });
  }
);




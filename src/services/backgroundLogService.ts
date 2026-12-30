/**
 * Serviço de Log de Fundo (NMW.1E.C.1339.7EA & NMW.1E.C.1340.7EA).
 * Registra continuamente durante o tempo de uso todas as ações, navegações,
 * requisições de rede, eventos do sistema e avisos/erros sanitizados.
 * Permite visualização completa e exportação em arquivo .txt.
 */

export type BackgroundLogLevel =
  | 'info'
  | 'action'
  | 'navigation'
  | 'network'
  | 'warn'
  | 'error';

export interface BackgroundLogEntry {
  seq: number;
  id: string;
  sessionId: string;
  timestamp: string;
  elapsedMs: number;
  level: BackgroundLogLevel;
  category: string;
  action: string;
  message: string;
  route: string;
  details?: Record<string, unknown>;
}

export interface BackgroundLogSessionMeta {
  sessionId: string;
  startedAt: string;
  userAgent: string;
  language: string;
  viewport: string;
  online: boolean;
  initialUrl: string;
}

export interface LogBackgroundEventInput {
  level?: BackgroundLogLevel;
  category: string;
  action: string;
  message: string;
  details?: Record<string, unknown>;
}

const STORAGE_KEY = 'nmw_background_activity_log_v1';
const MAX_MEMORY_ENTRIES = 1000;
const MAX_STORAGE_ENTRIES = 400;
const MAX_STRING_LENGTH = 1600;
const SENSITIVE_KEY_RE =
  /(password|passwd|secret|token|apikey|api_key|authorization|cookie|credential|totp|otp|private[_-]?key|client[_-]?secret)/i;

let seqCounter = 0;
let sessionStartMs = Date.now();
let sessionMeta: BackgroundLogSessionMeta = createSessionMeta();
let logEntries: BackgroundLogEntry[] = loadStoredLogs();
let listenersInstalled = false;
let isLoggingConsole = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
const subscribers = new Set<(entries: BackgroundLogEntry[]) => void>();
let cleanupFns: Array<() => void> = [];

function createSessionMeta(): BackgroundLogSessionMeta {
  const startedAt = new Date().toISOString();
  const sessionId = `nmw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  if (typeof window === 'undefined') {
    return {
      sessionId,
      startedAt,
      userAgent: 'server/ssr',
      language: 'pt-BR',
      viewport: '0x0',
      online: true,
      initialUrl: '/',
    };
  }
  return {
    sessionId,
    startedAt,
    userAgent: navigator.userAgent || 'unknown',
    language: navigator.language || 'pt-BR',
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    online: typeof navigator.onLine === 'boolean' ? navigator.onLine : true,
    initialUrl: `${window.location.pathname}${window.location.hash}`,
  };
}

function getCurrentRoute(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.hash || ''}`;
}

function loadStoredLogs(): BackgroundLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is BackgroundLogEntry =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.message === 'string')
    );
    const maxSeq = valid.reduce((acc, item) => Math.max(acc, Number(item.seq) || 0), 0);
    seqCounter = maxSeq;
    return valid.slice(-MAX_MEMORY_ENTRIES);
  } catch {
    return [];
  }
}

function schedulePersist(): void {
  if (typeof window === 'undefined') return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const slice = logEntries.slice(-MAX_STORAGE_ENTRIES);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slice));
    } catch {
      // Silencioso caso o armazenamento local esteja cheio ou bloqueado
    }
  }, 350);
}

function notifySubscribers(): void {
  const snapshot = [...logEntries];
  subscribers.forEach(cb => {
    try {
      cb(snapshot);
    } catch {
      // Ignora erro de assinante individual
    }
  });
}

export function sanitizeLogUrl(rawUrl: string): string {
  try {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:')) return 'data:[conteudo-omitido]';
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://local.invalid';
    const parsed = new URL(trimmed, base);
    parsed.searchParams.forEach((_val, key) => {
      if (SENSITIVE_KEY_RE.test(key)) {
        parsed.searchParams.set(key, '[REDIGIDO]');
      }
    });
    const isSameOrigin = typeof window !== 'undefined' && parsed.origin === window.location.origin;
    return isSameOrigin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    return String(rawUrl).slice(0, 300);
  }
}

export function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && value.length > 120) {
      return `${value.slice(0, 48)}...[imagem-omitida:${value.length}chars]`;
    }
    if (value.length > MAX_STRING_LENGTH) {
      return `${value.slice(0, MAX_STRING_LENGTH)}...[truncado:${value.length}chars]`;
    }
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: sanitizeLogValue(value.message, depth + 1),
      stack: value.stack ? String(value.stack).slice(0, 800) : undefined,
    };
  }
  if (depth >= 4) return '[profundidade-maxima]';
  if (Array.isArray(value)) {
    return value.slice(0, 30).map(item => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value as Record<string, unknown>).slice(0, 40);
    for (const key of keys) {
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = '[REDIGIDO]';
      } else {
        out[key] = sanitizeLogValue((value as Record<string, unknown>)[key], depth + 1);
      }
    }
    return out;
  }
  return String(value).slice(0, 200);
}

export function logBackgroundEvent(input: LogBackgroundEventInput): BackgroundLogEntry {
  seqCounter += 1;
  const now = Date.now();
  const safeDetails = input.details
    ? (sanitizeLogValue(input.details) as Record<string, unknown>)
    : undefined;

  const entry: BackgroundLogEntry = {
    seq: seqCounter,
    id: `${sessionMeta.sessionId}-${seqCounter}`,
    sessionId: sessionMeta.sessionId,
    timestamp: new Date(now).toISOString(),
    elapsedMs: Math.max(0, now - sessionStartMs),
    level: input.level || 'info',
    category: input.category || 'sistema',
    action: input.action || 'evento',
    message: String(sanitizeLogValue(input.message)),
    route: getCurrentRoute(),
    ...(safeDetails && Object.keys(safeDetails).length > 0 ? { details: safeDetails } : {}),
  };

  logEntries.push(entry);
  if (logEntries.length > MAX_MEMORY_ENTRIES) {
    logEntries = logEntries.slice(-MAX_MEMORY_ENTRIES);
  }
  schedulePersist();
  notifySubscribers();
  return entry;
}

export function getBackgroundLogs(): BackgroundLogEntry[] {
  return [...logEntries];
}

export function getBackgroundLogSessionMeta(): BackgroundLogSessionMeta {
  if (typeof window !== 'undefined') {
    return {
      ...sessionMeta,
      online: typeof navigator.onLine === 'boolean' ? navigator.onLine : sessionMeta.online,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    };
  }
  return { ...sessionMeta };
}

export function subscribeBackgroundLogs(
  callback: (entries: BackgroundLogEntry[]) => void
): () => void {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

export function clearBackgroundLogs(): void {
  logEntries = [];
  seqCounter = 0;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignora restrições de armazenamento
    }
  }
  logBackgroundEvent({
    level: 'info',
    category: 'log',
    action: 'limpar_log',
    message: 'Log de fundo limpo pelo usuário. Novo ciclo iniciado.',
  });
}

function describeElementTarget(target: EventTarget | null): Record<string, unknown> | null {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return null;
  }
  const el = target.closest('button, a, [role="button"], [role="tab"], input, select, textarea, summary') || target;
  const tag = el.tagName.toLowerCase();
  const inputType = el instanceof HTMLInputElement ? (el.type || 'text').toLowerCase() : undefined;
  const isSensitiveField =
    inputType === 'password' ||
    SENSITIVE_KEY_RE.test(el.getAttribute('name') || '') ||
    SENSITIVE_KEY_RE.test(el.getAttribute('id') || '');
  const textRaw =
    tag === 'input' || tag === 'textarea' || isSensitiveField
      ? ''
      : (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100);

  return {
    tag,
    ...(el.id ? { id: el.id } : {}),
    ...(el.getAttribute('data-testid') ? { testId: el.getAttribute('data-testid') } : {}),
    ...(el.getAttribute('aria-label') ? { ariaLabel: el.getAttribute('aria-label') } : {}),
    ...(el.getAttribute('name') ? { name: el.getAttribute('name') } : {}),
    ...(el.getAttribute('data-update-id') ? { updateId: el.getAttribute('data-update-id') } : {}),
    ...(inputType ? { inputType } : {}),
    ...(textRaw ? { label: textRaw } : {}),
  };
}

function shouldSkipNetworkUrl(url: string): boolean {
  if (!url) return true;
  if (url.includes('/favicon') || url.endsWith('.map')) return true;
  return false;
}

export function installBackgroundLogListeners(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (listenersInstalled) return uninstallBackgroundLogListeners;

  listenersInstalled = true;
  sessionStartMs = Date.now();
  sessionMeta = createSessionMeta();

  logBackgroundEvent({
    level: 'info',
    category: 'sessao',
    action: 'inicio',
    message: 'Monitoramento em segundo plano iniciado (NMW.1E.C.1339.7EA).',
    details: {
      sessionId: sessionMeta.sessionId,
      language: sessionMeta.language,
      viewport: sessionMeta.viewport,
      online: sessionMeta.online,
      initialUrl: sessionMeta.initialUrl,
      userAgent: sessionMeta.userAgent,
      previousEntriesLoaded: logEntries.length,
    },
  });

  const onHashChange = () => {
    logBackgroundEvent({
      level: 'navigation',
      category: 'navegacao',
      action: 'hashchange',
      message: `Navegação para ${window.location.hash || '/'}`,
      details: { url: sanitizeLogUrl(window.location.href) },
    });
  };

  const onPopState = () => {
    logBackgroundEvent({
      level: 'navigation',
      category: 'navegacao',
      action: 'popstate',
      message: `Histórico alterado para ${getCurrentRoute()}`,
      details: { url: sanitizeLogUrl(window.location.href) },
    });
  };

  const onClick = (event: MouseEvent) => {
    const info = describeElementTarget(event.target);
    if (!info) return;
    const tag = String(info.tag || '');
    if (!['button', 'a', 'summary', 'input', 'select'].includes(tag) && !info.testId && !info.ariaLabel) {
      return;
    }
    const label = String(info.ariaLabel || info.label || info.testId || info.id || tag);
    logBackgroundEvent({
      level: 'action',
      category: 'interface',
      action: 'clique',
      message: `Clique em "${label}" (${tag})`,
      details: info,
    });
  };

  const onSubmit = (event: SubmitEvent) => {
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    logBackgroundEvent({
      level: 'action',
      category: 'formulario',
      action: 'envio',
      message: `Envio de formulário${form?.id ? ` #${form.id}` : ''}`,
      details: form
        ? {
            id: form.id || undefined,
            name: form.getAttribute('name') || undefined,
            method: form.method || 'get',
            action: sanitizeLogUrl(form.action || ''),
          }
        : undefined,
    });
  };

  const onChange = (event: Event) => {
    const info = describeElementTarget(event.target);
    if (!info) return;
    const nameOrId = String(info.name || info.id || '');
    if (info.inputType === 'password' || SENSITIVE_KEY_RE.test(nameOrId)) {
      return;
    }
    let summary: Record<string, unknown> = { ...info };
    if (event.target instanceof HTMLSelectElement) {
      summary = { ...summary, selectedValue: sanitizeLogValue(event.target.value) };
    } else if (event.target instanceof HTMLInputElement && (event.target.type === 'checkbox' || event.target.type === 'radio')) {
      summary = { ...summary, checked: event.target.checked };
    }
    logBackgroundEvent({
      level: 'action',
      category: 'interface',
      action: 'alteracao',
      message: `Alteração em ${String(info.ariaLabel || info.name || info.id || info.tag)}`,
      details: summary,
    });
  };

  const onOnline = () => {
    logBackgroundEvent({
      level: 'info',
      category: 'conectividade',
      action: 'online',
      message: 'Conexão de rede restabelecida.',
    });
  };

  const onOffline = () => {
    logBackgroundEvent({
      level: 'warn',
      category: 'conectividade',
      action: 'offline',
      message: 'Conexão de rede perdida (modo offline).',
    });
  };

  const onVisibilityChange = () => {
    logBackgroundEvent({
      level: 'info',
      category: 'sessao',
      action: 'visibilidade',
      message: document.hidden ? 'Aba colocada em segundo plano.' : 'Aba retornou ao foco.',
      details: { hidden: document.hidden },
    });
  };

  const onWindowError = (event: ErrorEvent) => {
    logBackgroundEvent({
      level: 'error',
      category: 'erro_runtime',
      action: 'window_error',
      message: event.message || 'Erro de execução não tratado.',
      details: {
        filename: event.filename ? sanitizeLogUrl(event.filename) : undefined,
        lineno: event.lineno,
        colno: event.colno,
        error: event.error ? sanitizeLogValue(event.error) : undefined,
      },
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    logBackgroundEvent({
      level: 'error',
      category: 'erro_runtime',
      action: 'unhandled_rejection',
      message: 'Promise rejeitada sem tratamento.',
      details: { reason: sanitizeLogValue(event.reason) },
    });
  };

  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('popstate', onPopState);
  document.addEventListener('click', onClick, true);
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('change', onChange, true);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  cleanupFns.push(() => {
    window.removeEventListener('hashchange', onHashChange);
    window.removeEventListener('popstate', onPopState);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('submit', onSubmit, true);
    document.removeEventListener('change', onChange, true);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  });

  // Intercepta console.warn e console.error sem recursão
  const originalWarn = console.warn.bind(console);
  const originalError = console.error.bind(console);
  console.warn = (...args: unknown[]) => {
    originalWarn(...args);
    if (isLoggingConsole) return;
    isLoggingConsole = true;
    try {
      logBackgroundEvent({
        level: 'warn',
        category: 'console',
        action: 'warn',
        message: args.map(a => (typeof a === 'string' ? a : JSON.stringify(sanitizeLogValue(a)))).join(' '),
      });
    } catch {
      // Ignora erro ao serializar argumento do console
    } finally {
      isLoggingConsole = false;
    }
  };
  console.error = (...args: unknown[]) => {
    originalError(...args);
    if (isLoggingConsole) return;
    isLoggingConsole = true;
    try {
      logBackgroundEvent({
        level: 'error',
        category: 'console',
        action: 'error',
        message: args.map(a => (typeof a === 'string' ? a : JSON.stringify(sanitizeLogValue(a)))).join(' '),
      });
    } catch {
      // Ignora erro ao serializar argumento do console
    } finally {
      isLoggingConsole = false;
    }
  };
  cleanupFns.push(() => {
    console.warn = originalWarn;
    console.error = originalError;
  });

  // Intercepta window.fetch para registrar chamadas de rede (URLs e metadados sanitizados)
  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const started = Date.now();
      const rawUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const safeUrl = sanitizeLogUrl(rawUrl);
      const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();

      if (shouldSkipNetworkUrl(safeUrl)) {
        return originalFetch(input, init);
      }

      try {
        const response = await originalFetch(input, init);
        logBackgroundEvent({
          level: response.ok ? 'network' : 'warn',
          category: 'rede',
          action: method,
          message: `${method} ${safeUrl} → ${response.status} (${Date.now() - started}ms)`,
          details: {
            url: safeUrl,
            method,
            status: response.status,
            ok: response.ok,
            durationMs: Date.now() - started,
          },
        });
        return response;
      } catch (err) {
        logBackgroundEvent({
          level: 'error',
          category: 'rede',
          action: method,
          message: `Falha de rede em ${method} ${safeUrl} (${Date.now() - started}ms)`,
          details: {
            url: safeUrl,
            method,
            durationMs: Date.now() - started,
            error: sanitizeLogValue(err),
          },
        });
        throw err;
      }
    };
    cleanupFns.push(() => {
      window.fetch = originalFetch;
    });
  }

  return uninstallBackgroundLogListeners;
}

export function uninstallBackgroundLogListeners(): void {
  if (!listenersInstalled) return;
  listenersInstalled = false;
  cleanupFns.forEach(fn => {
    try {
      fn();
    } catch {
      // Ignora erro na desmontagem
    }
  });
  cleanupFns = [];
}

export function formatBackgroundLogsAsTxt(
  entries: BackgroundLogEntry[] = getBackgroundLogs(),
  meta: BackgroundLogSessionMeta = getBackgroundLogSessionMeta()
): string {
  const exportedAt = new Date().toISOString();
  const levelCounts: Record<string, number> = {};
  const categoryCounts: Record<string, number> = {};

  for (const e of entries) {
    levelCounts[e.level] = (levelCounts[e.level] || 0) + 1;
    categoryCounts[e.category] = (categoryCounts[e.category] || 0) + 1;
  }

  const lines: string[] = [
    '========================================================================',
    'NOTMEDIAWIKI — LOG DE FUNDO DE ATIVIDADES E DIAGNÓSTICO',
    'Updates relacionados: NMW.1E.C.1339.7EA | NMW.1E.C.1340.7EA',
    '========================================================================',
    `Exportado em: ${exportedAt}`,
    `Sessão ID:    ${meta.sessionId}`,
    `Iniciada em:  ${meta.startedAt}`,
    `URL inicial:  ${meta.initialUrl}`,
    `Idioma:       ${meta.language}`,
    `Viewport:     ${meta.viewport}`,
    `Online:       ${meta.online ? 'Sim' : 'Não'}`,
    `User-Agent:   ${meta.userAgent}`,
    `Total logs:   ${entries.length}`,
    `Por nível:    ${Object.entries(levelCounts).map(([k, v]) => `${k}=${v}`).join(', ') || 'nenhum'}`,
    `Por categoria:${Object.entries(categoryCounts).map(([k, v]) => ` ${k}=${v}`).join(',') || ' nenhuma'}`,
    '------------------------------------------------------------------------',
    '',
  ];

  if (entries.length === 0) {
    lines.push('Nenhum registro encontrado no período selecionado.');
  } else {
    for (const entry of entries) {
      lines.push(
        `[#${String(entry.seq).padStart(4, '0')}] ${entry.timestamp} (+${entry.elapsedMs}ms) | ${entry.level.toUpperCase()} | ${entry.category} :: ${entry.action}`
      );
      lines.push(`Rota: ${entry.route}`);
      lines.push(`Mensagem: ${entry.message}`);
      if (entry.details) {
        lines.push('Detalhes:');
        const json = JSON.stringify(entry.details, null, 2);
        for (const l of json.split('\n')) {
          lines.push(`  ${l}`);
        }
      }
      lines.push('------------------------------------------------------------------------');
    }
  }

  lines.push('');
  lines.push('Fim do relatório de log de fundo — NotMediaWiki');
  return lines.join('\n');
}

export function buildBackgroundLogFilename(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `notmediawiki-log-${stamp}.txt`;
}

export function downloadBackgroundLogsAsTxt(
  entries: BackgroundLogEntry[] = getBackgroundLogs()
): string {
  const content = formatBackgroundLogsAsTxt(entries);
  const filename = buildBackgroundLogFilename();

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return filename;
}

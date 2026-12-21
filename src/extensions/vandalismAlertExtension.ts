import type { WikiExtension } from '../types.js';

export const EXTENSION_VANDALISM_ALERT_ENABLED = true;
export const DEFAULT_POSSIBLE_VANDALISM_TEMPLATE = 'Possível vandalismo';

export type VandalismSeverity = 'baixa' | 'media' | 'alta' | 'critica';

export interface VandalismAlertConfig {
  extensionEnabled: boolean;
  isActive: boolean;
  allowIgnore: boolean;
  autoInsertTemplate: boolean;
  notifyAdminCentral: boolean;
  byteLossThresholdPercent: number;
  minRiskScore: number;
  templateName: string;
  customPatterns: string[];
}

export interface VandalismDetectionInput {
  articleSlug: string;
  articleTitle: string;
  wikitext: string;
  previousWikitext?: string;
  summary?: string;
}

export interface VandalismDetectionResult {
  isSuspected: boolean;
  riskScore: number;
  severity: VandalismSeverity;
  byteDropPercent: number;
  reasons: string[];
  matchedPatterns: string[];
  summary: string;
}

/**
 * Padrões clássicos de vandalismo, desfiguração (defacement), xingamentos e testes destrutivos.
 */
const DEFAULT_VANDALISM_PATTERNS: Array<{ label: string; regex: RegExp; weight: number }> = [
  {
    label: 'Desfiguração ou reivindicação de ataque',
    regex: /\b(hackeado\s+por|pwned\s+by|defaced\s+by|owned\s+by|invadido\s+por)\b/gi,
    weight: 60,
  },
  {
    label: 'Termos explícitos de vandalismo ou ofensa',
    regex: /\b(vandalismo|lixo|bobagem|ot[aá]rio|idiota|burro|merda|porra|caralho|puta|arrombado|desgra[çc]ado)\b/gi,
    weight: 45,
  },
  {
    label: 'Repetição excessiva de caracteres (spam/teclado)',
    regex: /(.)\1{7,}/g,
    weight: 40,
  },
  {
    label: 'Texto de teste ou preenchimento aleatório',
    regex: /\b(teste\s+de\s+edi[cç][aã]o|teste\s+teste|asdfgh|qwertyui|zxcvbnm)\b/gi,
    weight: 35,
  },
];

/**
 * Extensão VandalismAlert (ext-vandalism-alert)
 * Alerta o editor em tempo real durante a edição quando detecta sinais de possível vandalismo.
 * O usuário pode revisar o texto ou ignorar o alerta; caso ignore, a predefinição
 * {{Possível vandalismo}} é adicionada automaticamente ao artigo e a Central dos Administradores é notificada.
 */
export const vandalismAlertExtension: WikiExtension = {
  id: 'ext-vandalism-alert',
  name: 'VandalismAlert',
  namePt: 'Alerta de Possível Vandalismo na Edição',
  version: '1.0.0',
  category: 'security',
  author: 'NotMediaWiki Moderation & Safety Team',
  description:
    'Monitora edições em tempo real e emite alerta preventivo de possível vandalismo. O editor pode voltar para revisar ou ignorar o aviso — nesse caso, a predefinição {{Possível vandalismo}} é inserida automaticamente no artigo e a Central dos Administradores é contactada com protocolo de auditoria.',
  enabled: EXTENSION_VANDALISM_ALERT_ENABLED,
  type: 'extension',
  url: 'https://core.wazzimagiygg.com/#/burocratas',
  license: 'Apache-2.0',
  hooks: [
    {
      name: 'EditFilterMergedContent',
      handler: 'VandalismAlertHooks::onWarnPossibleVandalism',
      description:
        'Analisa a edição antes de salvar e exibe diálogo de alerta permitindo revisar ou ignorar (com marcação automática).',
    },
    {
      name: 'PageContentSaveComplete',
      handler: 'VandalismAlertHooks::onNotifyAdminCentral',
      description:
        'Quando o usuário ignora o alerta e publica a edição, registra o incidente na Central dos Administradores com protocolo.',
    },
    {
      name: 'BeforePageDisplay',
      handler: 'VandalismAlertHooks::onShowLiveEditorWarning',
      description:
        'Exibe aviso preventivo não bloqueante diretamente no editor enquanto o usuário digita.',
    },
  ],
  config: [
    {
      key: '$wgVandalismAlertActive',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description: 'Ativa ou desativa a detecção e o alerta de possível vandalismo durante a edição.',
    },
    {
      key: '$wgVandalismAlertAllowIgnore',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Permite ao editor ignorar o alerta e prosseguir com o salvamento (adicionando a predefinição e avisando os administradores).',
    },
    {
      key: '$wgVandalismAlertAutoTemplate',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Insere automaticamente a predefinição {{Possível vandalismo}} no topo do artigo quando o alerta é ignorado.',
    },
    {
      key: '$wgVandalismAlertNotifyAdminCentral',
      type: 'boolean',
      value: true,
      defaultValue: true,
      description:
        'Envia notificação automática para a Central dos Administradores sempre que um alerta for ignorado.',
    },
    {
      key: '$wgVandalismAlertByteLossPercent',
      type: 'number',
      value: 35,
      defaultValue: 35,
      description:
        'Percentual mínimo de remoção de conteúdo (em relação à versão anterior) que aciona alerta de esvaziamento (10% a 90%).',
    },
    {
      key: '$wgVandalismAlertMinRiskScore',
      type: 'number',
      value: 40,
      defaultValue: 40,
      description:
        'Pontuação mínima de risco (20 a 100) para considerar a edição como possível vandalismo.',
    },
    {
      key: '$wgVandalismAlertTemplateName',
      type: 'string',
      value: DEFAULT_POSSIBLE_VANDALISM_TEMPLATE,
      defaultValue: DEFAULT_POSSIBLE_VANDALISM_TEMPLATE,
      description: 'Nome da predefinição adicionada automaticamente ao artigo (padrão: Possível vandalismo).',
    },
    {
      key: '$wgVandalismAlertCustomPatterns',
      type: 'string',
      value: '',
      defaultValue: '',
      description: 'Lista opcional (separada por vírgulas) de palavras ou expressões extras a monitorar.',
    },
  ],
  manifestJson: {
    name: 'VandalismAlert',
    version: '1.0.0',
    type: 'security',
    license_name: 'Apache-2.0',
    allows_user_override_with_template: true,
    notifies_admin_central: true,
  },
  lastUpdated: '2026-12-21',
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function getVandalismAlertConfig(extensions?: WikiExtension[]): VandalismAlertConfig {
  let ext: WikiExtension | undefined = vandalismAlertExtension;

  if (extensions && extensions.length > 0) {
    const found = extensions.find(
      e => e.id === vandalismAlertExtension.id || e.name.toLowerCase() === 'vandalismalert'
    );
    if (found) ext = found;
  } else if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem('notmediawiki_extensions');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const found = parsed.find(
            (e: any) =>
              e?.id === vandalismAlertExtension.id ||
              String(e?.name || '').toLowerCase() === 'vandalismalert'
          );
          if (found) ext = found;
        }
      }
    } catch {
      // Ignora falhas de leitura do storage
    }
  }

  const extensionEnabled = Boolean(ext?.enabled ?? EXTENSION_VANDALISM_ALERT_ENABLED);

  const findConfig = <T,>(key: string, fallback: T): T => {
    const param = ext?.config?.find(c => c.key === key);
    if (param && param.value !== undefined && param.value !== null) {
      return param.value as T;
    }
    return fallback;
  };

  const activeFlag = Boolean(findConfig<boolean>('$wgVandalismAlertActive', true));
  const rawTemplate = String(
    findConfig<string>('$wgVandalismAlertTemplateName', DEFAULT_POSSIBLE_VANDALISM_TEMPLATE)
  )
    .replace(/[{}|]/g, '')
    .trim();

  const rawCustom = String(findConfig<string>('$wgVandalismAlertCustomPatterns', ''));
  const customPatterns = rawCustom
    .split(/[,;\n]+/)
    .map(s => s.trim())
    .filter(s => s.length >= 2)
    .slice(0, 50);

  return {
    extensionEnabled,
    isActive: extensionEnabled && activeFlag,
    allowIgnore: Boolean(findConfig<boolean>('$wgVandalismAlertAllowIgnore', true)),
    autoInsertTemplate: Boolean(findConfig<boolean>('$wgVandalismAlertAutoTemplate', true)),
    notifyAdminCentral: Boolean(findConfig<boolean>('$wgVandalismAlertNotifyAdminCentral', true)),
    byteLossThresholdPercent: clampNumber(
      findConfig<number>('$wgVandalismAlertByteLossPercent', 35),
      10,
      90,
      35
    ),
    minRiskScore: clampNumber(findConfig<number>('$wgVandalismAlertMinRiskScore', 40), 20, 100, 40),
    templateName: rawTemplate || DEFAULT_POSSIBLE_VANDALISM_TEMPLATE,
    customPatterns,
  };
}

/**
 * Remove a própria predefinição {{Possível vandalismo|...}} antes de analisar o texto
 * para evitar falsos positivos em revisões posteriores legítimas.
 */
function stripPossibleVandalismTemplate(wikitext: string): string {
  return (wikitext || '').replace(
    /\{\{\s*(?:poss[íi]vel\s+vandalismo|possible\s+vandalism|vandalismo\s+suspeito|aviso\s+poss[íi]vel\s+vandalismo)(?:\|[\s\S]*?)?\}\}/gi,
    ''
  );
}

export function hasPossibleVandalismTemplate(
  wikitext: string,
  templateName: string = DEFAULT_POSSIBLE_VANDALISM_TEMPLATE
): boolean {
  const escaped = templateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `\\{\\{\\s*(?:${escaped}|poss[íi]vel\\s+vandalismo|possible\\s+vandalism)(?:\\s*\\||\\s*\\}\\})`,
    'i'
  );
  return pattern.test(wikitext || '');
}

/**
 * Detecta sinais de possível vandalismo em uma edição de artigo.
 */
export function detectPossibleVandalism(
  input: VandalismDetectionInput,
  config: VandalismAlertConfig = getVandalismAlertConfig()
): VandalismDetectionResult {
  if (!config.isActive) {
    return {
      isSuspected: false,
      riskScore: 0,
      severity: 'baixa',
      byteDropPercent: 0,
      reasons: [],
      matchedPatterns: [],
      summary: 'Verificação desativada.',
    };
  }

  const currentText = stripPossibleVandalismTemplate(input.wikitext || '').trim();
  const prevText = stripPossibleVandalismTemplate(input.previousWikitext || '').trim();
  const reasons: string[] = [];
  const matchedPatterns: string[] = [];
  let riskScore = 0;
  let byteDropPercent = 0;

  // 1. Esvaziamento / remoção massiva de conteúdo
  if (prevText.length > 150) {
    const removed = prevText.length - currentText.length;
    if (removed > 0) {
      byteDropPercent = Math.round((removed / prevText.length) * 1000) / 10;
      if (currentText.length <= 20 && prevText.length > 150) {
        riskScore += 85;
        reasons.push(`Esvaziamento quase total da página (${byteDropPercent.toFixed(1)}% removido).`);
        matchedPatterns.push('esvaziamento_total');
      } else if (byteDropPercent >= config.byteLossThresholdPercent) {
        const dropScore = byteDropPercent >= 70 ? 65 : 45;
        riskScore += dropScore;
        reasons.push(
          `Remoção expressiva de conteúdo (${byteDropPercent.toFixed(1)}% de perda, ${removed} caracteres removidos).`
        );
        matchedPatterns.push(`remocao_${Math.round(byteDropPercent)}pct`);
      }
    }
  }

  // 2. Padrões conhecidos de vandalismo / ofensa / spam de caracteres
  for (const rule of DEFAULT_VANDALISM_PATTERNS) {
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    const matches = currentText.match(regex);
    if (matches && matches.length > 0) {
      const sample = Array.from(new Set(matches.map(m => m.trim().slice(0, 32)))).slice(0, 3);
      riskScore += rule.weight;
      reasons.push(`${rule.label}: "${sample.join(', ')}".`);
      matchedPatterns.push(...sample);
    }
  }

  // 3. Padrões personalizados configurados pelos burocratas
  for (const custom of config.customPatterns) {
    if (currentText.toLowerCase().includes(custom.toLowerCase())) {
      riskScore += 45;
      reasons.push(`Termo monitorado pelos administradores: "${custom}".`);
      matchedPatterns.push(custom);
    }
  }

  // 4. Excesso de texto em CAIXA ALTA (grito/desfiguração)
  const letters = currentText.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || [];
  if (letters.length >= 60) {
    const upper = currentText.match(/[A-ZÀ-ÖØ-Þ]/g) || [];
    const upperRatio = upper.length / letters.length;
    if (upperRatio >= 0.78) {
      riskScore += 35;
      reasons.push(`Uso excessivo de letras maiúsculas (${Math.round(upperRatio * 100)}% do texto).`);
      matchedPatterns.push('excesso_caixa_alta');
    }
  }

  // 5. Repetição de linhas idênticas (flood visual)
  const lines = currentText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length >= 4);
  if (lines.length >= 5) {
    const counts = new Map<string, number>();
    for (const line of lines) {
      counts.set(line, (counts.get(line) || 0) + 1);
    }
    const maxRepeat = Math.max(...counts.values());
    if (maxRepeat >= 4) {
      riskScore += 40;
      reasons.push(`Linha repetida ${maxRepeat} vezes consecutivas ou no corpo do artigo.`);
      matchedPatterns.push('flood_linhas_repetidas');
    }
  }

  const clampedScore = Math.min(100, riskScore);
  const isSuspected = clampedScore >= config.minRiskScore && reasons.length > 0;

  let severity: VandalismSeverity = 'baixa';
  if (clampedScore >= 80) {
    severity = 'critica';
  } else if (clampedScore >= 60) {
    severity = 'alta';
  } else if (clampedScore >= 40) {
    severity = 'media';
  }

  return {
    isSuspected,
    riskScore: clampedScore,
    severity,
    byteDropPercent,
    reasons,
    matchedPatterns: Array.from(new Set(matchedPatterns)).slice(0, 12),
    summary: isSuspected
      ? reasons[0]
      : 'Nenhum padrão de vandalismo detectado nesta edição.',
  };
}

function escapeTemplateParamValue(value: string): string {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[|{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

/**
 * Gera protocolo único de rastreamento para a Central dos Administradores (ex.: VND-2026-4821).
 */
export function generateVandalismAlertProtocol(): string {
  const year = new Date().getFullYear();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `VND-${year}-${suffix}`;
}

/**
 * Adiciona a predefinição {{Possível vandalismo|...}} no topo do wikitext de forma idempotente.
 */
export function prependPossibleVandalismTemplate(
  wikitext: string,
  meta: {
    reason: string;
    author: string;
    protocol: string;
    severity: VandalismSeverity;
    date?: string;
  },
  config: VandalismAlertConfig = getVandalismAlertConfig()
): string {
  const templateName = config.templateName || DEFAULT_POSSIBLE_VANDALISM_TEMPLATE;
  if (hasPossibleVandalismTemplate(wikitext, templateName)) {
    return wikitext;
  }

  const dateStr = meta.date || new Date().toISOString().split('T')[0];
  const tag = `{{${templateName}|motivo=${escapeTemplateParamValue(
    meta.reason
  )}|autor=${escapeTemplateParamValue(meta.author)}|data=${escapeTemplateParamValue(
    dateStr
  )}|protocolo=${escapeTemplateParamValue(meta.protocol)}|gravidade=${escapeTemplateParamValue(
    meta.severity
  )}}}`;

  const body = (wikitext || '').trimStart();
  return body ? `${tag}\n\n${body}` : tag;
}

export interface VandalismAdminNotificationPayload {
  protocol: string;
  articleSlug: string;
  articleTitle: string;
  authorId: string;
  authorName: string;
  summary: string;
  detection: VandalismDetectionResult;
  excerpt: string;
  templateInserted: boolean;
}

/**
 * Envia o alerta de possível vandalismo ignorado para a rota do servidor (Central dos Administradores).
 * Retorna true se o servidor confirmou recebimento.
 */
export async function sendVandalismAlertToServer(
  payload: VandalismAdminNotificationPayload,
  idToken?: string | null
): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  try {
    const res = await fetch('/api/v1/security/vandalism-alert', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({
        protocol: payload.protocol,
        articleSlug: payload.articleSlug,
        articleTitle: payload.articleTitle,
        authorName: payload.authorName,
        riskScore: payload.detection.riskScore,
        severity: payload.detection.severity,
        byteDropPercent: payload.detection.byteDropPercent,
        reasons: payload.detection.reasons.slice(0, 10),
        matchedPatterns: payload.detection.matchedPatterns.slice(0, 12),
        templateInserted: payload.templateInserted,
        excerpt: payload.excerpt.slice(0, 360),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

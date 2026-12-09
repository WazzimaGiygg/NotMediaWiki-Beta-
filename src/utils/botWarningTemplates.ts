export interface BotTopWarningFindingInput {
  id: string;
  botId: string;
  botName: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  details: string;
  suggestion?: string;
}

export interface BuiltBotWarningTemplate {
  templateMarkup: string;
  templateName: string;
  dedupeKey: string;
}

export interface PrependWarningResult {
  updatedWikitext: string;
  insertedTemplates: string[];
  allWarningTemplates: string[];
  findingTemplateMap: Record<string, string>;
  modified: boolean;
}

const normalizeForMatch = (value: string): string =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function sanitizeTemplateArg(value: string, maxLen: number = 220): string {
  const cleaned = (value || '')
    .replace(/[\{\}\|<>\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLen - 3)).trim()}...`;
}

export function formatBotWarningDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Mapeia qualquer irregularidade encontrada pelos robôs para uma predefinição
 * oficial de aviso no topo do artigo.
 */
export function buildBotIrregularityTemplate(
  finding: BotTopWarningFindingInput,
  dateLabel: string = formatBotWarningDate()
): BuiltBotWarningTemplate {
  const combinedNorm = normalizeForMatch(`${finding.id} ${finding.title} ${finding.details}`);

  if (finding.botId === 'citation_bot') {
    const isCompletelyUnreferenced =
      finding.id.includes('cite_none') ||
      finding.id.includes('cite_zero') ||
      combinedNorm.includes('completamente sem fontes') ||
      combinedNorm.includes('completamente sem citacoes') ||
      combinedNorm.includes('nenhuma nota de rodape') ||
      combinedNorm.includes('nenhuma citacao') ||
      combinedNorm.includes('nenhuma referencia') ||
      combinedNorm.includes('0 referencias');

    if (isCompletelyUnreferenced) {
      return {
        templateMarkup: `{{Sem fontes|data=${dateLabel}}}`,
        templateName: 'Sem fontes',
        dedupeKey: 'template:sem-fontes',
      };
    }

    return {
      templateMarkup: `{{Mais fontes|data=${dateLabel}|assunto=Verificação automática (CitationBot)}}`,
      templateName: 'Mais fontes',
      dedupeKey: 'template:mais-fontes',
    };
  }

  if (finding.botId === 'lgpd_bot') {
    return {
      templateMarkup:
        '{{Aviso|tipo=erro|título=Alerta LGPD: Dados Pessoais Detectados|texto=A varredura automática identificou possível exposição de dados pessoais (LGPD / Marco Civil). Recomenda-se ocultação e revisão imediata.}}',
      templateName: 'Aviso (LGPD)',
      dedupeKey: 'aviso:alerta lgpd',
    };
  }

  if (finding.botId === 'antivandal_bot') {
    return {
      templateMarkup:
        '{{Aviso|tipo=erro|título=Alerta Anti-Vandalismo e Integridade|texto=O monitoramento automático detectou indícios de vandalismo, remoção massiva ou conteúdo impróprio neste verbete. Recomenda-se verificação e eventual reversão.}}',
      templateName: 'Aviso (Anti-Vandalismo)',
      dedupeKey: 'aviso:alerta anti-vandalismo',
    };
  }

  if (finding.botId === 'quality_bot') {
    return {
      templateMarkup: `{{Revisão|motivo=Sinalizado automaticamente pelo QualityBot para revisão de estrutura, introdução e referências.|data=${dateLabel}}}`,
      templateName: 'Revisão',
      dedupeKey: 'template:revisao',
    };
  }

  if (finding.botId === 'link_checker_bot') {
    return {
      templateMarkup:
        '{{Aviso|tipo=aviso|título=Links Externos Inseguros ou Inativos|texto=Foram detectados links externos sem HTTPS ou potencialmente inativos neste artigo. Recomenda-se atualizar ou substituir as URLs citadas.}}',
      templateName: 'Aviso (Links Externos)',
      dedupeKey: 'aviso:links externos',
    };
  }

  if (finding.botId === 'category_bot') {
    return {
      templateMarkup: `{{Wikificação|motivo=Artigo sinalizado pelo CategoryBot sem categorias atribuídas. Adicione ao menos uma categoria temática ao final do verbete.|data=${dateLabel}}}`,
      templateName: 'Wikificação',
      dedupeKey: 'template:wikificacao',
    };
  }

  const tipo =
    finding.severity === 'critical' ? 'erro' : finding.severity === 'warning' ? 'aviso' : 'info';
  const safeTitle = sanitizeTemplateArg(finding.title || 'Irregularidade Detectada', 80);
  const safeDetails = sanitizeTemplateArg(
    finding.details || finding.suggestion || 'Irregularidade detectada durante varredura automática.',
    220
  );

  return {
    templateMarkup: `{{Aviso|tipo=${tipo}|título=Alerta Automático: ${safeTitle}|texto=${safeDetails}}}`,
    templateName: 'Aviso',
    dedupeKey: `aviso:${normalizeForMatch(safeTitle)}`,
  };
}

export function hasExistingWarningTemplate(
  wikitext: string,
  built: BuiltBotWarningTemplate
): boolean {
  const source = wikitext || '';
  const normSource = normalizeForMatch(source);

  if (normSource.includes(normalizeForMatch(built.templateMarkup))) {
    return true;
  }

  if (built.dedupeKey === 'template:sem-fontes') {
    return /\{\{\s*(?:sem\s+fontes|sem\s+referencias|falta\s+de\s+fontes|unreferenced)(?:\s*\||\s*\}\})/i.test(
      normSource
    );
  }

  if (built.dedupeKey === 'template:mais-fontes') {
    return (
      /\{\{\s*(?:mais\s+fontes|sem\s+notas|faltam\s+fontes|more\s+citations\s+needed|refimprove)(?:\s*\||\s*\}\})/i.test(
        normSource
      ) ||
      /\{\{\s*(?:sem\s+fontes|sem\s+referencias|falta\s+de\s+fontes|unreferenced)(?:\s*\||\s*\}\})/i.test(
        normSource
      )
    );
  }

  if (built.dedupeKey === 'template:revisao') {
    return /\{\{\s*(?:revisao|reciclagem|cleanup)(?:\s*\||\s*\}\})/i.test(normSource);
  }

  if (built.dedupeKey === 'template:wikificacao') {
    return /\{\{\s*(?:wikificacao|wikificar|formatar|wikify)(?:\s*\||\s*\}\})/i.test(normSource);
  }

  if (built.dedupeKey.startsWith('aviso:')) {
    const labelPrefix = built.dedupeKey.slice('aviso:'.length).trim();
    if (labelPrefix) {
      const pattern = new RegExp(
        `\\{\\{\\s*(?:aviso|ambox|caixa\\s+de\\s+aviso|alerta)\\b[^}]*(?:titulo|title)\\s*=\\s*[^}|]*${escapeRegex(
          labelPrefix
        )}`,
        'i'
      );
      return pattern.test(normSource);
    }
  }

  return false;
}

const SEVERITY_PRIORITY: Record<'critical' | 'warning' | 'info', number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

const BOT_PRIORITY: Record<string, number> = {
  lgpd_bot: 0,
  antivandal_bot: 1,
  citation_bot: 2,
  link_checker_bot: 3,
  quality_bot: 4,
  category_bot: 5,
};

/**
 * Insere automaticamente no topo do wikitexto do artigo os avisos de pré-definição
 * referentes às irregularidades encontradas pelos robôs, evitando duplicatas.
 */
export function prependWarningTemplatesToWikitext(
  wikitext: string,
  findings: BotTopWarningFindingInput[],
  dateLabel: string = formatBotWarningDate()
): PrependWarningResult {
  const original = wikitext || '';
  if (!findings || findings.length === 0) {
    return {
      updatedWikitext: original,
      insertedTemplates: [],
      allWarningTemplates: [],
      findingTemplateMap: {},
      modified: false,
    };
  }

  const orderedFindings = [...findings].sort((a, b) => {
    const sevDiff = SEVERITY_PRIORITY[a.severity] - SEVERITY_PRIORITY[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return (BOT_PRIORITY[a.botId] ?? 99) - (BOT_PRIORITY[b.botId] ?? 99);
  });

  const findingTemplateMap: Record<string, string> = {};
  const allWarningTemplates: string[] = [];
  const insertedTemplates: string[] = [];
  const seenKeysInBatch = new Set<string>();

  for (const finding of orderedFindings) {
    const built = buildBotIrregularityTemplate(finding, dateLabel);
    findingTemplateMap[finding.id] = built.templateMarkup;

    if (!allWarningTemplates.includes(built.templateMarkup)) {
      allWarningTemplates.push(built.templateMarkup);
    }

    if (seenKeysInBatch.has(built.dedupeKey)) {
      continue;
    }
    seenKeysInBatch.add(built.dedupeKey);

    if (!hasExistingWarningTemplate(original, built)) {
      insertedTemplates.push(built.templateMarkup);
    }
  }

  if (insertedTemplates.length === 0) {
    return {
      updatedWikitext: original,
      insertedTemplates: [],
      allWarningTemplates,
      findingTemplateMap,
      modified: false,
    };
  }

  const trimmedBody = original.replace(/^\s+/, '');
  const headerBlock = insertedTemplates.join('\n');
  const updatedWikitext = trimmedBody ? `${headerBlock}\n\n${trimmedBody}` : headerBlock;

  return {
    updatedWikitext,
    insertedTemplates,
    allWarningTemplates,
    findingTemplateMap,
    modified: updatedWikitext !== original,
  };
}

export interface ArticleChangeTalkWarningInput {
  articleSlug: string;
  articleTitle: string;
  editorName: string;
  changeSummary?: string;
  revisionId?: string;
  isRollback?: boolean;
  timestamp?: string;
}

export interface BuiltArticleChangeTalkWarning {
  templateMarkup: string;
  templateName: string;
  text: string;
}

function formatTalkTimestamp(timestamp?: string): string {
  const date = timestamp ? new Date(timestamp) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleString('pt-BR');
  }
  return date.toLocaleString('pt-BR');
}

/**
 * Constrói um aviso com pré-definição {{Aviso|...}} para a página de discussão
 * do autor sempre que ocorrer uma notificação de alteração em artigo.
 */
export function buildArticleChangeTalkWarning(
  input: ArticleChangeTalkWarningInput
): BuiltArticleChangeTalkWarning {
  const cleanSlug = (input.articleSlug || '').trim().replace(/\s+/g, '_');
  const safeTitle = sanitizeTemplateArg(input.articleTitle || cleanSlug.replace(/_/g, ' '), 100);
  const safeEditor = sanitizeTemplateArg(input.editorName || 'Editor', 60);
  const safeSummary = sanitizeTemplateArg(
    input.changeSummary || 'Atualização no conteúdo do artigo',
    180
  );
  const safeRev = sanitizeTemplateArg(input.revisionId || '', 64);
  const dateText = sanitizeTemplateArg(formatTalkTimestamp(input.timestamp), 40);
  const actionVerb = input.isRollback ? 'revertido' : 'alterado';
  const articleLink = cleanSlug ? `[[${cleanSlug}|${safeTitle}]]` : `'''${safeTitle}'''`;
  const diffSnippet =
    cleanSlug && safeRev ? ` [[Especial:Diff/${cleanSlug}/${safeRev}|Ver diferenças (Diff)]].` : '';

  const tipo = input.isRollback ? 'aviso' : 'info';
  const titulo = input.isRollback
    ? `Notificação de Reversão em ${safeTitle}`
    : `Notificação de Alteração em ${safeTitle}`;
  const texto = `O artigo ${articleLink} foi ${actionVerb} por '''${safeEditor}''' em ${dateText}. Resumo da edição: "${safeSummary}".${diffSnippet}`;

  const templateMarkup = `{{Aviso|tipo=${tipo}|título=${titulo}|texto=${texto}}}`;

  return {
    templateMarkup,
    templateName: 'Aviso',
    text: templateMarkup,
  };
}

export interface BuiltBotFindingsTalkWarning {
  summaryTemplate: string;
  irregularityTemplates: string[];
  templateNames: string[];
  dedupeSignature: string;
  text: string;
}

/**
 * Constrói um aviso para a página de discussão do autor do artigo combinando
 * {{Aviso|...}} contextualizado com as pré-definições oficiais das
 * irregularidades detectadas pelos robôs.
 */
export function buildBotFindingsTalkWarning(input: {
  articleSlug: string;
  articleTitle: string;
  findings: BotTopWarningFindingInput[];
  timestamp?: string;
  dateLabel?: string;
}): BuiltBotFindingsTalkWarning {
  const cleanSlug = (input.articleSlug || '').trim().replace(/\s+/g, '_');
  const safeTitle = sanitizeTemplateArg(input.articleTitle || cleanSlug.replace(/_/g, ' '), 100);
  const findings = input.findings || [];
  const dateLabel = input.dateLabel || formatBotWarningDate();
  const dateText = sanitizeTemplateArg(formatTalkTimestamp(input.timestamp), 40);

  const ordered = [...findings].sort((a, b) => {
    const sevDiff = SEVERITY_PRIORITY[a.severity] - SEVERITY_PRIORITY[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return (BOT_PRIORITY[a.botId] ?? 99) - (BOT_PRIORITY[b.botId] ?? 99);
  });

  const botNames: string[] = [];
  const dedupeKeys: string[] = [];
  const templateNames: string[] = ['Aviso'];
  const irregularityTemplates: string[] = [];
  const seenKeys = new Set<string>();
  const findingSummaries: string[] = [];

  for (const f of ordered) {
    if (f.botName && !botNames.includes(f.botName)) {
      botNames.push(sanitizeTemplateArg(f.botName, 40));
    }
    const built = buildBotIrregularityTemplate(f, dateLabel);
    if (!seenKeys.has(built.dedupeKey)) {
      seenKeys.add(built.dedupeKey);
      dedupeKeys.push(built.dedupeKey);
      irregularityTemplates.push(built.templateMarkup);
      if (!templateNames.includes(built.templateName)) {
        templateNames.push(built.templateName);
      }
    }
    const safeFindingTitle = sanitizeTemplateArg(f.title, 90);
    if (safeFindingTitle && !findingSummaries.includes(safeFindingTitle) && findingSummaries.length < 4) {
      findingSummaries.push(safeFindingTitle);
    }
  }

  const hasCritical = ordered.some(f => f.severity === 'critical');
  const hasWarning = ordered.some(f => f.severity === 'warning');
  const tipo = hasCritical ? 'erro' : hasWarning ? 'aviso' : 'info';
  const articleLink = cleanSlug ? `[[${cleanSlug}|${safeTitle}]]` : `'''${safeTitle}'''`;
  const botsLabel = botNames.length > 0 ? botNames.join(', ') : 'Sistema de Bots';
  const findingsText =
    findingSummaries.length > 0
      ? ` Apontamentos: ${findingSummaries.join('; ')}.`
      : '';

  const summaryTemplate = `{{Aviso|tipo=${tipo}|título=Notificação de Bot em ${safeTitle}|texto=Os robôs ('''${botsLabel}''') detectaram '''${ordered.length}''' ocorrência(s) no artigo ${articleLink} em ${dateText} e aplicaram os avisos de pré-definição abaixo.${findingsText}}}`;

  const nonAvisoTemplates = irregularityTemplates.filter(
    tpl => !/^\{\{\s*aviso\b/i.test(tpl.trim())
  );
  const extraAvisoTemplates = irregularityTemplates.filter(
    tpl => /^\{\{\s*aviso\b/i.test(tpl.trim())
  );

  // Mantém o {{Aviso}} contextual do artigo + as pré-definições específicas da irregularidade
  const blocks = [summaryTemplate, ...nonAvisoTemplates, ...extraAvisoTemplates].slice(0, 5);
  const dedupeSignature = dedupeKeys.sort().join('|') || 'bot-alert';

  return {
    summaryTemplate,
    irregularityTemplates,
    templateNames,
    dedupeSignature,
    text: blocks.join('\n\n'),
  };
}


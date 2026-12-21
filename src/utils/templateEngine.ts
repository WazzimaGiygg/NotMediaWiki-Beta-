import { Article, TemplateDiagnostic, TemplateDiagnosticType } from '../types';
import { BUILTIN_MEDIAWIKI_TEMPLATES } from '../data/defaultTemplates';
import { parseTitle } from './namespaces';
import {
  extractYouTubeVideoInfo,
  formatYouTubeTimestamp,
  sanitizeYouTubeWidth,
} from './youtubeEmbed';
import {
  sanitizeJsonImageId,
  sanitizeJsonImageWidth,
} from './paintProject';

export interface TemplateExpansionOptions {
  pageTitle?: string;
  siteName?: string;
  customTemplates?: Article[];
  isTemplatePage?: boolean;
  maxDepth?: number;
  highlightDiagnostics?: boolean;
}

export interface TemplateExpansionResult {
  wikitext: string;
  usedTemplates: string[];
  missingTemplates: string[];
  errors: string[];
  diagnostics: TemplateDiagnostic[];
}

export interface ParsedTemplateCall {
  name: string;
  positional: string[];
  named: Record<string, string>;
  params: Record<string, string>;
  rawBody: string;
}

const MAX_RECURSION_DEPTH = 5;

export function normalizeTemplateKey(rawName: string): string {
  let clean = (rawName || '').trim();
  // Strip optional leading colon (e.g. {{:Predefinição:Teste}})
  if (clean.startsWith(':')) clean = clean.slice(1).trim();
  // Strip Namespace 10 prefixes
  clean = clean.replace(/^(?:predefinição|predef|template)\s*:/i, '').trim();
  return clean
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function escapeHtmlAttr(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Escapes HTML special characters AND Parsoid wiki-markup delimiters inside diagnostic spans/titles
 * so Parsoid never parses brackets, quotes, backticks, or emphasis inside debug highlights.
 */
function escapeDiagnosticText(value: string): string {
  return (value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;')
    .replace(/\[/g, '&#91;')
    .replace(/\]/g, '&#93;')
    .replace(/`/g, '&#96;')
    .replace(/\*/g, '&#42;')
    .replace(/=/g, '&#61;');
}

function isInsideTagOrWikilink(textBefore: string): boolean {
  const lastOpenTag = textBefore.lastIndexOf('<');
  const lastCloseTag = textBefore.lastIndexOf('>');
  if (lastOpenTag > lastCloseTag) return true;

  const lastOpenLink = textBefore.lastIndexOf('[[');
  const lastCloseLink = textBefore.lastIndexOf(']]');
  if (lastOpenLink > lastCloseLink) return true;

  return false;
}

function buildInvalidBraceHtml(
  snippet: string,
  issueType: Extract<TemplateDiagnosticType, 'unclosed_braces' | 'unmatched_closing' | 'invalid_name'>,
  message: string,
  diagId?: string
): string {
  const safeSnippet = escapeDiagnosticText(snippet);
  const safeMsg = escapeDiagnosticText(message);
  const idAttr = diagId ? ` id="${escapeHtmlAttr(diagId)}" data-template-diagnostic-id="${escapeHtmlAttr(diagId)}"` : '';
  return `<span${idAttr} class="wiki-template-debug wiki-template-invalid-braces inline-flex items-baseline gap-1 px-1 py-0.5 rounded border border-rose-300 dark:border-rose-700/80 bg-rose-50/90 dark:bg-rose-950/45 text-rose-800 dark:text-rose-200 underline decoration-wavy decoration-rose-500 font-mono text-[0.88em]" data-template-issue="${issueType}" title="${safeMsg}"><span aria-hidden="true" class="select-none text-[0.85em] font-bold">✕</span>${safeSnippet}</span>`;
}

function buildMissingParamHtml(
  label: string,
  missingParams: string[],
  issueType: Extract<TemplateDiagnosticType, 'unresolved_param' | 'missing_required_param'>,
  message: string,
  diagId?: string,
  inlineMode = true
): string {
  const safeLabel = escapeDiagnosticText(label);
  const safeMsg = escapeDiagnosticText(message);
  const safeParams = escapeHtmlAttr(missingParams.join(', '));
  const idAttr = diagId ? ` id="${escapeHtmlAttr(diagId)}" data-template-diagnostic-id="${escapeHtmlAttr(diagId)}"` : '';
  const layoutClass = inlineMode
    ? 'inline-flex items-baseline gap-1 px-1.5 py-0.5'
    : 'mt-2 inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5';
  return `<span${idAttr} class="wiki-template-debug wiki-template-missing-param ${layoutClass} rounded border border-amber-300 dark:border-amber-700/80 bg-amber-50/90 dark:bg-amber-950/45 text-amber-900 dark:text-amber-200 underline decoration-wavy decoration-amber-500 font-mono text-[11px] not-italic" data-template-issue="${issueType}" data-missing-param="${safeParams}" title="${safeMsg}"><span aria-hidden="true" class="select-none font-bold">⚠</span>${safeLabel}</span>`;
}

function sanitizeImageSrc(src: string): string {
  const trimmed = (src || '').trim();
  if (/^(?:https?:\/\/|\/assets\/)/i.test(trimmed)) {
    return escapeHtmlAttr(trimmed);
  }
  return '';
}

function compactHtmlBlock(html: string): string {
  return html
    .replace(/>\s+</g, '><')
    .replace(/\r?\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Processes <onlyinclude>, <noinclude>, and <includeonly> directives faithfully.
 * - isTransclusion = true: extracts onlyinclude if present, strips <noinclude>, unwraps <includeonly>
 * - isTransclusion = false (viewing the Template: page directly): strips <includeonly>, unwraps <noinclude> and <onlyinclude>
 */
export function applyIncludeDirectives(rawWikitext: string, isTransclusion: boolean): string {
  let text = rawWikitext || '';

  if (isTransclusion) {
    const onlyMatches = Array.from(text.matchAll(/<onlyinclude>([\s\S]*?)<\/onlyinclude>/gi));
    if (onlyMatches.length > 0) {
      text = onlyMatches.map(m => m[1]).join('');
    }
    text = text.replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '');
    text = text.replace(/<\/?includeonly>/gi, '');
    text = text.replace(/<\/?onlyinclude>/gi, '');
    return text;
  }

  // Viewing Template: page directly
  text = text.replace(/<includeonly>[\s\S]*?<\/includeonly>/gi, '');
  text = text.replace(/<\/?noinclude>/gi, '');
  text = text.replace(/<\/?onlyinclude>/gi, '');
  return text;
}

/**
 * Splits content on top-level `|` characters, ignoring nested {{...}}, {{{...}}}, [[...]], and {|...|}.
 */
export function splitTopLevelPipes(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let braceDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    const next = body[i + 1];

    if (ch === '{' && next === '{') {
      braceDepth += 2;
      current += '{{';
      i++;
      continue;
    }
    if (ch === '}' && next === '}') {
      braceDepth = Math.max(0, braceDepth - 2);
      current += '}}';
      i++;
      continue;
    }
    if (ch === '{' && next === '|') {
      braceDepth += 2;
      current += '{|';
      i++;
      continue;
    }
    if (ch === '|' && next === '}' && braceDepth >= 2) {
      braceDepth = Math.max(0, braceDepth - 2);
      current += '|}';
      i++;
      continue;
    }
    if (ch === '[' && next === '[') {
      bracketDepth += 2;
      current += '[[';
      i++;
      continue;
    }
    if (ch === ']' && next === ']') {
      bracketDepth = Math.max(0, bracketDepth - 2);
      current += ']]';
      i++;
      continue;
    }

    if (ch === '|' && braceDepth === 0 && bracketDepth === 0) {
      parts.push(current);
      current = '';
      continue;
    }

    current += ch;
  }

  parts.push(current);
  return parts;
}

/**
 * Finds the first `=` at top level (outside {{...}} and [[...]]).
 */
function findTopLevelEquals(segment: string): number {
  let braceDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    const next = segment[i + 1];

    if (ch === '{' && next === '{') {
      braceDepth += 2;
      i++;
      continue;
    }
    if (ch === '}' && next === '}') {
      braceDepth = Math.max(0, braceDepth - 2);
      i++;
      continue;
    }
    if (ch === '[' && next === '[') {
      bracketDepth += 2;
      i++;
      continue;
    }
    if (ch === ']' && next === ']') {
      bracketDepth = Math.max(0, bracketDepth - 2);
      i++;
      continue;
    }

    if (ch === '=' && braceDepth === 0 && bracketDepth === 0) {
      return i;
    }
  }

  return -1;
}

export function parseTemplateCallBody(rawBody: string): ParsedTemplateCall {
  const segments = splitTopLevelPipes(rawBody);
  const name = (segments[0] || '').trim();
  const positional: string[] = [];
  const named: Record<string, string> = {};
  const params: Record<string, string> = {};

  let posIdx = 1;
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    const eqIdx = findTopLevelEquals(seg);
    if (eqIdx !== -1) {
      const key = seg.slice(0, eqIdx).trim();
      const val = seg.slice(eqIdx + 1).trim();
      if (key) {
        named[key] = val;
        params[key] = val;
        params[key.toLowerCase()] = val;
      }
    } else {
      const val = seg.trim();
      positional.push(val);
      params[String(posIdx)] = val;
      posIdx++;
    }
  }

  return { name, positional, named, params, rawBody };
}

export interface SubstituteParamsOptions {
  highlightUnresolved?: boolean;
  onUnresolvedParam?: (paramName: string, rawSnippet: string) => string | void;
}

/**
 * Replaces {{{param|default}}} placeholders cleanly, supporting nested {{{...}}} and {{...}}.
 */
export function substituteTemplateParameters(
  templateWikitext: string,
  params: Record<string, string>,
  options?: SubstituteParamsOptions
): string {
  let output = '';
  let i = 0;

  while (i < templateWikitext.length) {
    if (templateWikitext.startsWith('{{{', i)) {
      // Find matching }}} using stack of 2/3 brace openings
      const stack: number[] = [3];
      let j = i + 3;

      while (j < templateWikitext.length && stack.length > 0) {
        if (templateWikitext[j] === '{') {
          let openCount = 0;
          while (templateWikitext[j + openCount] === '{') openCount++;
          let rem = openCount;
          while (rem >= 2) {
            if (rem === 3 || (rem >= 5 && rem % 2 === 1)) {
              stack.push(3);
              rem -= 3;
            } else {
              stack.push(2);
              rem -= 2;
            }
          }
          j += openCount;
          continue;
        }
        if (templateWikitext[j] === '}') {
          let closeCount = 0;
          while (templateWikitext[j + closeCount] === '}') closeCount++;
          let consumed = 0;
          while (stack.length > 0 && closeCount - consumed >= stack[stack.length - 1]) {
            const top = stack.pop()!;
            consumed += top;
          }
          j += consumed > 0 ? consumed : closeCount;
          continue;
        }
        j++;
      }

      if (stack.length === 0) {
        const inner = templateWikitext.slice(i + 3, j - 3);
        const parts = splitTopLevelPipes(inner);
        const rawKey = (parts[0] || '').trim();
        const hasDefault = parts.length > 1;
        const defaultRaw = hasDefault ? parts.slice(1).join('|') : '';

        const directMatch = params[rawKey] ?? params[rawKey.toLowerCase()];
        if (directMatch !== undefined && directMatch !== '') {
          output += directMatch;
        } else if (hasDefault) {
          output += substituteTemplateParameters(defaultRaw, params, options);
        } else if (directMatch !== undefined) {
          output += '';
        } else {
          const rawPlaceholder = `{{{${rawKey}}}}`;
          const diagId = options?.onUnresolvedParam?.(rawKey, rawPlaceholder);
          if (options?.highlightUnresolved && !isInsideTagOrWikilink(output)) {
            output += buildMissingParamHtml(
              rawPlaceholder,
              [rawKey],
              'unresolved_param',
              `Parâmetro ausente sem valor padrão: ${rawPlaceholder}`,
              typeof diagId === 'string' ? diagId : undefined,
              true
            );
          } else {
            output += rawPlaceholder;
          }
        }
        i = j;
        continue;
      }
    }

    output += templateWikitext[i];
    i++;
  }

  return output;
}

/**
 * Extracts all parameter placeholder names declared in a Namespace 10 template wikitext.
 */
export function extractTemplateDeclaredParams(templateWikitext: string): string[] {
  const found = new Set<string>();
  const matches = templateWikitext.matchAll(/\{\{\{([^{}|]+)/g);
  for (const m of matches) {
    const name = m[1].trim();
    if (name) found.add(name);
  }
  return Array.from(found);
}

/**
 * Evaluates standard MediaWiki magic words like {{PAGENAME}}, {{SITENAME}}, {{CURRENTYEAR}}, etc.
 */
function resolveMagicWord(
  rawName: string,
  pageTitle: string,
  siteName: string
): string | null {
  const upper = rawName.trim().toUpperCase().replace(/\s+/g, '');
  const parsed = parseTitle(pageTitle || 'Artigo');
  const now = new Date();
  const monthsPt = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];

  switch (upper) {
    case 'PAGENAME':
    case 'NOMEDAPAGINA':
      return parsed.baseTitle || pageTitle;
    case 'FULLPAGENAME':
    case 'NOMECOMPLETODAPAGINA':
      return parsed.fullTitle || pageTitle;
    case 'NAMESPACE':
    case 'DOMINIO':
      return parsed.namespaceDef.localized || parsed.namespaceDef.canonical || '';
    case 'SITENAME':
    case 'NOMEDOSITE':
      return siteName || 'NotMediaWiki';
    case 'CURRENTYEAR':
    case 'ANOATUAL':
      return String(now.getFullYear());
    case 'CURRENTMONTH':
    case 'MESATUAL':
      return String(now.getMonth() + 1).padStart(2, '0');
    case 'CURRENTMONTHNAME':
    case 'NOMEDOMESATUAL':
      return monthsPt[now.getMonth()];
    case 'CURRENTDAY':
    case 'DIAATUAL':
      return String(now.getDate());
    case 'CURRENTDATE':
      return `${now.getDate()} de ${monthsPt[now.getMonth()]} de ${now.getFullYear()}`;
    default:
      return null;
  }
}

function getParam(call: ParsedTemplateCall, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const val = call.params[key] ?? call.params[key.toLowerCase()];
    if (val !== undefined && val.trim() !== '') {
      return val.trim();
    }
  }
  return fallback;
}

function escapeTemplateHtml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStructuredInfoboxCard(opts: {
  templateAttr: string;
  title: string;
  subtitle?: string;
  imageSrc?: string;
  imageCaption?: string;
  rows: Array<{ label: string; value: string; italicValue?: boolean }>;
  headerBgClass?: string;
  missingParams?: string[];
  missingWarnHtml?: string;
}): string {
  const safeImg = opts.imageSrc ? sanitizeImageSrc(opts.imageSrc) : '';
  const imgHtml = safeImg
    ? `<div class="mb-3 flex flex-col items-center gap-1.5 pb-2 border-b border-slate-200/70 dark:border-slate-800/70"><img src="${safeImg}" alt="${escapeHtmlAttr(opts.title)}" class="max-h-32 w-auto object-contain rounded" />${opts.imageCaption ? `<span class="text-[11px] text-slate-500 dark:text-slate-400 text-center">${escapeTemplateHtml(opts.imageCaption)}</span>` : ''}</div>`
    : '';
  const rowsHtml = opts.rows
    .map(
      r =>
        `<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><th class="text-left font-semibold py-1.5 pr-2 align-top text-slate-700 dark:text-slate-300 w-2/5">${escapeTemplateHtml(r.label)}</th><td class="py-1.5 text-slate-600 dark:text-slate-400 break-words ${r.italicValue ? 'italic' : ''}">${escapeTemplateHtml(r.value)}</td></tr>`
    )
    .join('');

  return compactHtmlBlock(
    `<aside class="wiki-template infobox ${opts.missingParams && opts.missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} float-right clear-right ml-6 mb-4 w-72 md:w-80 border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 rounded-lg p-4 text-sm shadow-xs font-sans" data-template="${escapeHtmlAttr(opts.templateAttr)}">
      <div class="text-center pb-2 mb-3 border-b border-slate-200 dark:border-slate-800 ${opts.headerBgClass || ''}">
        <div class="font-bold text-base text-slate-900 dark:text-slate-100">${escapeTemplateHtml(opts.title)}</div>
        ${opts.subtitle ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${escapeTemplateHtml(opts.subtitle)}</div>` : ''}
        ${opts.missingWarnHtml || ''}
      </div>
      ${imgHtml}
      ${rowsHtml ? `<table class="w-full text-xs border-collapse">${rowsHtml}</table>` : ''}
    </aside>`
  );
}

function convertWikipediaUnit(value: number, fromRaw: string, toRaw?: string): { primary: string; converted: string } | null {
  const from = (fromRaw || '').trim().toLowerCase();
  const to = (toRaw || '').trim().toLowerCase();
  const fmt = (n: number) => (Math.abs(n) >= 100 ? n.toFixed(1).replace(/\.0$/, '') : n.toFixed(2).replace(/\.?0+$/, ''));

  if ((from === 'km' && (!to || to === 'mi'))) {
    return { primary: `${fmt(value)} km`, converted: `${fmt(value * 0.621371)} mi` };
  }
  if ((from === 'mi' && (!to || to === 'km'))) {
    return { primary: `${fmt(value)} mi`, converted: `${fmt(value * 1.60934)} km` };
  }
  if ((from === 'm' && (!to || to === 'ft'))) {
    return { primary: `${fmt(value)} m`, converted: `${fmt(value * 3.28084)} ft` };
  }
  if ((from === 'ft' && (!to || to === 'm'))) {
    return { primary: `${fmt(value)} ft`, converted: `${fmt(value * 0.3048)} m` };
  }
  if ((from === 'kg' && (!to || to === 'lb'))) {
    return { primary: `${fmt(value)} kg`, converted: `${fmt(value * 2.20462)} lb` };
  }
  if ((from === 'lb' && (!to || to === 'kg'))) {
    return { primary: `${fmt(value)} lb`, converted: `${fmt(value * 0.453592)} kg` };
  }
  if ((from === 'c' || from === '°c') && (!to || to === 'f' || to === '°f')) {
    return { primary: `${fmt(value)} °C`, converted: `${fmt((value * 9) / 5 + 32)} °F` };
  }
  if ((from === 'f' || from === '°f') && (!to || to === 'c' || to === '°c')) {
    return { primary: `${fmt(value)} °F`, converted: `${fmt(((value - 32) * 5) / 9)} °C` };
  }
  if ((from === 'km2' || from === 'km²') && (!to || to === 'mi2' || to === 'mi²' || to === 'sqmi')) {
    return { primary: `${fmt(value)} km²`, converted: `${fmt(value * 0.386102)} mi²` };
  }
  if ((from === 'mi2' || from === 'mi²' || from === 'sqmi') && (!to || to === 'km2' || to === 'km²')) {
    return { primary: `${fmt(value)} mi²`, converted: `${fmt(value * 2.58999)} km²` };
  }
  if ((from === 'l' && (!to || to === 'gal'))) {
    return { primary: `${fmt(value)} L`, converted: `${fmt(value * 0.264172)} gal` };
  }
  if ((from === 'gal' && (!to || to === 'l'))) {
    return { primary: `${fmt(value)} gal`, converted: `${fmt(value * 3.78541)} L` };
  }
  return null;
}

/**
 * Renders built-in standard MediaWiki Predefinições to clean semantic HTML.
 * Follows editorial design discipline: crisp all-around hairline borders (zero thick border-l-4),
 * explicit status labels, and full dark/theme support.
 */
function renderBuiltinTemplate(
  call: ParsedTemplateCall,
  normalizedKey: string,
  pageTitle: string,
  registerMissingRequired?: (templateLabel: string, missingParams: string[]) => string | undefined,
  highlightDiagnostics = true
): string | null {
  // Preserve unregistered {{Infobox <subtype>}} (e.g. {{Infobox software}} / {{Infobox user}}) for ClientParsoidService native handler.
  if (/^infobox\s+/i.test(call.name.trim()) && !findBuiltinTemplate(call.name)) {
    return null;
  }

  // 1. {{Aviso}} / {{Ambox}} / {{Alerta}}
  if (['aviso', 'ambox', 'caixa de aviso', 'alerta'].includes(normalizedKey)) {
    const tipoRaw = getParam(call, ['tipo', 'type', '1'], 'info').toLowerCase();
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'cabeçalho'], '');
    const rawTexto = getParam(call, ['texto', 'text', 'mensagem', '2'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawTexto ? 'texto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso', missingParams) : undefined;
    const titulo = rawTitulo || 'Aviso Editorial';
    const texto = rawTexto || 'Este artigo possui uma sinalização editorial da comunidade.';

    let toneClass = 'bg-sky-50/85 dark:bg-sky-950/35 border-sky-200 dark:border-sky-800/80 text-sky-950 dark:text-sky-100';
    let badgeClass = 'text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 bg-white/80 dark:bg-sky-900/40';
    let labelText = 'INFORMAÇÃO';
    let iconChar = 'ℹ';

    if (['aviso', 'cuidado', 'warning', 'content'].includes(tipoRaw)) {
      toneClass = 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800/80 text-amber-950 dark:text-amber-100';
      badgeClass = 'text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 bg-white/85 dark:bg-amber-900/40';
      labelText = 'AVISO';
      iconChar = '⚠';
    } else if (['erro', 'grave', 'critical', 'delete', 'eliminacao'].includes(tipoRaw)) {
      toneClass = 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800/80 text-rose-950 dark:text-rose-100';
      badgeClass = 'text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 bg-white/85 dark:bg-rose-900/40';
      labelText = 'ATENÇÃO CRÍTICA';
      iconChar = '✕';
    } else if (['sucesso', 'ok', 'aprovado'].includes(tipoRaw)) {
      toneClass = 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800/80 text-emerald-950 dark:text-emerald-100';
      badgeClass = 'text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 bg-white/85 dark:bg-emerald-900/40';
      labelText = 'VERIFICADO';
      iconChar = '✓';
    } else if (['manutencao', 'manutenção', 'estilo', 'style'].includes(tipoRaw)) {
      toneClass = 'bg-violet-50/85 dark:bg-violet-950/35 border-violet-200 dark:border-violet-800/80 text-violet-950 dark:text-violet-100';
      badgeClass = 'text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800 bg-white/85 dark:bg-violet-900/40';
      labelText = 'MANUTENÇÃO';
      iconChar = '⚙';
    }

    const missingHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(
            `Parâmetro(s) obrigatório(s) ausente(s) em {{Aviso}}: ${missingParams.join(', ')}`,
            missingParams,
            'missing_required_param',
            `Preencha ${missingParams.map(p => `${p}=...`).join(' e ')} em {{Aviso}}`,
            diagId,
            false
          )
        : '';

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} not-prose my-4 rounded-lg border p-4 ${toneClass}" role="note" data-template="Aviso">
        <div class="flex items-start gap-3">
          <span class="shrink-0 w-7 h-7 rounded-md border flex items-center justify-center text-sm font-bold ${badgeClass}" aria-hidden="true">${iconChar}</span>
          <div class="min-w-0 flex-1 font-sans">
            <div class="flex flex-wrap items-center gap-2 mb-1">
              <span class="text-[10px] font-mono uppercase tracking-wider font-semibold opacity-75">${labelText}</span>
              <span class="text-xs font-bold">${titulo}</span>
            </div>
            <div class="text-xs leading-relaxed opacity-90">${texto}</div>
            ${missingHtml}
          </div>
        </div>
      </div>`
    );
  }

  // 2. {{Esboço}} / {{Stub}}
  if (['esboço', 'esboco', 'stub', 'mínimo', 'minimo'].includes(normalizedKey)) {
    const tema = getParam(call, ['1', 'tema', 'topic'], '');
    const temaSegment = tema ? ` sobre <strong>${tema}</strong>` : '';
    const editTarget = encodeURIComponent(pageTitle.replace(/\s+/g, '_'));
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-stub not-prose my-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/70 p-3.5 text-xs text-slate-700 dark:text-slate-300 font-sans flex items-center gap-3" role="note" data-template="Esboço">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-sm" aria-hidden="true">✎</span>
        <div class="leading-relaxed">
          <em>Este artigo${temaSegment} é um <strong>esboço</strong>. Você pode ajudar a enciclopédia <a href="#/edit/${editTarget}" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">expandindo-o</a>.</em>
        </div>
      </div>`
    );
  }

  // 3. {{Sem fontes}} / {{Unreferenced}}
  if (['sem fontes', 'sem referências', 'sem referencias', 'falta de fontes', 'unreferenced'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${data})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-unreferenced not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-amber-950 dark:text-amber-100 font-sans" role="note" data-template="Sem fontes">
        <div class="flex items-start gap-3">
          <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center text-sm font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">?</span>
          <div class="text-xs leading-relaxed">
            <strong class="block font-bold mb-0.5">Este artigo ou seção não cita fontes confiáveis.${dataNote}</strong>
            <span>Ajude a melhorar este verbete adicionando referências com <code>&lt;ref&gt;...&lt;/ref&gt;</code> para garantir verificabilidade.</span>
          </div>
        </div>
      </div>`
    );
  }

  // 4. {{Em construção}} / {{WIP}}
  if (['em construção', 'em construcao', 'em edição', 'em edicao', 'wip', 'under construction'].includes(normalizedKey)) {
    const usuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const nota = getParam(call, ['nota', 'motivo', 'note', '2'], '');
    const who = usuario ? ` por <strong>${usuario}</strong>` : '';
    const extra = nota ? `<div class="mt-1 opacity-90">${nota}</div>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-wip not-prose my-4 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/85 dark:bg-blue-950/35 p-4 text-blue-950 dark:text-blue-100 font-sans text-xs" role="note" data-template="Em construção">
        <div class="flex items-start gap-3">
          <span class="shrink-0 w-7 h-7 rounded-md border border-blue-200 dark:border-blue-800 bg-white/90 dark:bg-blue-900/40 flex items-center justify-center text-sm text-blue-700 dark:text-blue-300" aria-hidden="true">⚒</span>
          <div class="leading-relaxed">
            <strong>Esta página encontra-se em construção ou expansão ativa${who}.</strong>
            ${extra}
          </div>
        </div>
      </div>`
    );
  }

  // 5. {{Desambiguação}}
  if (['desambiguação', 'desambiguacao', 'disambig', 'desambig'].includes(normalizedKey)) {
    const termo = getParam(call, ['termo', '1'], pageTitle);
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-disambig not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-3.5 text-xs text-slate-700 dark:text-slate-300 font-sans flex items-center gap-3" role="note" data-template="Desambiguação">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center font-mono font-bold text-slate-700 dark:text-slate-200" aria-hidden="true">⇄</span>
        <div>Esta é uma página de <strong>desambiguação</strong> que lista artigos com títulos semelhantes ou associados a <strong>${termo}</strong>.</div>
      </div>`
    );
  }

  // 6. {{Spoiler}}
  if (['spoiler', 'revelação', 'revelacao'].includes(normalizedKey)) {
    const obra = getParam(call, ['obra', '1'], '');
    const obraText = obra ? ` sobre <strong>${obra}</strong>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-spoiler not-prose my-4 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/30 p-3.5 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-center gap-3" role="note" data-template="Spoiler">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold text-rose-700 dark:text-rose-300" aria-hidden="true">!</span>
        <div><strong>Aviso editorial:</strong> esta seção contém revelações sobre o enredo${obraText} (<em>spoilers</em>).</div>
      </div>`
    );
  }

  // 6b. {{Em tradução}} / {{Tradução}}
  if (['em tradução', 'em traducao', 'tradução', 'traducao', 'translating'].includes(normalizedKey)) {
    const idioma = getParam(call, ['idioma', '1', 'lang'], 'outro idioma');
    const artigo = getParam(call, ['artigo', '2', 'article'], '');
    const artigoText = artigo ? ` a partir do verbete <em>${artigo}</em>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-translating not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/80 dark:bg-indigo-950/35 p-3.5 text-xs text-indigo-950 dark:text-indigo-100 font-sans flex items-center gap-3" role="note" data-template="Em tradução">
        <span class="shrink-0 w-7 h-7 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white/90 dark:bg-indigo-900/40 flex items-center justify-center font-mono font-bold text-indigo-700 dark:text-indigo-300" aria-hidden="true">文</span>
        <div class="leading-relaxed"><strong>Em tradução:</strong> este artigo está sendo traduzido do <strong>${idioma}</strong>${artigoText}. Algumas seções podem ainda estar em adaptação.</div>
      </div>`
    );
  }

  // 6c. {{Evento atual}} / {{Current}}
  if (['evento atual', 'current', 'notícia recente', 'noticia recente'].includes(normalizedKey)) {
    const assunto = getParam(call, ['assunto', '1', 'subject'], '');
    const data = getParam(call, ['data', '2', 'date'], '');
    const assuntoText = assunto ? ` sobre <strong>${assunto}</strong>` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${data})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-current not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-3.5 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-center gap-3" role="note" data-template="Evento atual">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">⏱</span>
        <div class="leading-relaxed"><strong>Evento atual${dataNote}:</strong> este artigo documenta um acontecimento em curso${assuntoText}; as informações podem evoluir rapidamente conforme novas fontes surgem.</div>
      </div>`
    );
  }

  // 6d. {{Parcial}} / {{NPOV}}
  if (['parcial', 'npov', 'parcialidade', 'pov'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', '1', 'reason'], 'A neutralidade deste verbete ou seção foi questionada pela comunidade.');
    const data = getParam(call, ['data', '2', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${data})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-npov not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Parcial">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⚖</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Aviso de Imparcialidade (NPOV)${dataNote}</strong>
          <span>${motivo}</span>
        </div>
      </div>`
    );
  }

  // 6e. {{Revisão}} / {{Cleanup}}
  if (['revisão', 'revisao', 'reciclagem', 'cleanup'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', '1', 'reason'], 'Esta página requer revisão ortográfica, formatação wiki e organização de referências.');
    const data = getParam(call, ['data', '2', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${data})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-cleanup not-prose my-4 rounded-lg border border-violet-200 dark:border-violet-800/80 bg-violet-50/85 dark:bg-violet-950/35 p-4 text-xs text-violet-950 dark:text-violet-100 font-sans flex items-start gap-3" role="note" data-template="Revisão">
        <span class="shrink-0 w-7 h-7 rounded-md border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-violet-900/40 flex items-center justify-center font-bold text-violet-700 dark:text-violet-300" aria-hidden="true">✎</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Revisão Editorial Solicitada${dataNote}</strong>
          <span>${motivo}</span>
        </div>
      </div>`
    );
  }

  // 7. {{Artigo principal}} / {{AP}} / {{Main}}
  if (['artigo principal', 'ap', 'main'].includes(normalizedKey)) {
    const targets = [
      ...call.positional,
      ...[call.named['artigo'], call.named['1'], call.named['2'], call.named['3']].filter(Boolean),
    ]
      .map(t => t.trim())
      .filter(Boolean);

    if (targets.length === 0) {
      const diagId = registerMissingRequired?.('Artigo principal', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote not-prose my-2" data-template="Artigo principal">${buildMissingParamHtml(
          '{{Artigo principal}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe o título do artigo principal, ex: {{Artigo principal|MediaWiki}}',
          diagId,
          true
        )}</div>`
      );
    }
    const linksHtml = targets
      .map(t => `<a href="#/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${t}</a>`)
      .join(', ');

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Artigo principal">
        ↳ Ver ${targets.length > 1 ? 'artigos principais' : 'artigo principal'}: ${linksHtml}
      </div>`
    );
  }

  // 8. {{Veja também}} / {{Ver também}}
  if (['veja também', 'veja tambem', 'ver também', 'ver tambem', 'see also'].includes(normalizedKey)) {
    const targets = call.positional.map(t => t.trim()).filter(Boolean);
    if (targets.length === 0) {
      const diagId = registerMissingRequired?.('Veja também', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote not-prose my-2" data-template="Veja também">${buildMissingParamHtml(
          '{{Veja também}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe ao menos um artigo recomendado, ex: {{Veja também|Parsoid}}',
          diagId,
          true
        )}</div>`
      );
    }
    const linksHtml = targets
      .map(t => `<a href="#/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${t}</a>`)
      .join(', ');

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Veja também">
        ↳ Veja também: ${linksHtml}
      </div>`
    );
  }

  // 8b. {{Sem saída}} / {{Deadend}}
  if (['sem saída', 'sem saida', 'deadend'].includes(normalizedKey)) {
    const data = getParam(call, ['data', '1', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${data})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-deadend not-prose my-4 rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-center gap-3" role="note" data-template="Sem saída">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-mono font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⇄</span>
        <div><strong>Página sem saída${dataNote}:</strong> este artigo contém poucas ou nenhuma ligação interna (<code>[[artigo]]</code>) para outros verbetes da enciclopédia.</div>
      </div>`
    );
  }

  // 8c. {{Predefinição|Nome|p1|p2}} / {{Tl|Nome}}
  if (['predefinição', 'predefinicao', 'predef', 'tl', 'template link'].includes(normalizedKey)) {
    const rawTargetName = getParam(call, ['1', 'nome'], '').replace(/^(?:Predefinição|Predef|Template):/i, '').trim();
    if (!rawTargetName) {
      const diagId = registerMissingRequired?.('Predefinição', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml(
          '{{Predefinição}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe o nome da pré-definição, ex: {{Predefinição|Aviso}}',
          diagId,
          true
        );
      }
    }
    const targetName = rawTargetName || 'Aviso';
    const targetSlug = `Predefinição:${targetName.replace(/\s+/g, '_')}`;
    const extraParams = call.positional.slice(1).map(p => p.trim()).filter(Boolean);
    const paramsSuffix = extraParams.length > 0 ? `|${extraParams.join('|')}` : '';
    return `<code class="wiki-template-tl font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200" data-template="Predefinição">{{<a href="#/wiki/${encodeURIComponent(targetSlug)}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-semibold">${targetName}</a>${paramsSuffix}}}</code>`;
  }

  // 9. {{Carece de fontes}} / {{Citation needed}} (inline)
  if (['carece de fontes', 'citation needed', 'cn', 'sem fonte'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const titleAttr = data ? `Esta afirmação carece de fontes desde ${escapeHtmlAttr(data)}` : 'Esta afirmação carece de fontes confiáveis';
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-slate-500 dark:text-slate-400 ml-0.5 select-none" data-template="Carece de fontes" title="${titleAttr}">[<i>carece de fontes</i>]</sup>`;
  }

  // 10. {{Ligação inativa}} / {{Dead link}} (inline)
  if (['ligação inativa', 'ligacao inativa', 'link quebrado', 'dead link'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const titleAttr = data ? `Ligação externa inativa verificada em ${escapeHtmlAttr(data)}` : 'Ligação externa indisponível ou quebrada';
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-rose-600 dark:text-rose-400 ml-0.5 select-none" data-template="Ligação inativa" title="${titleAttr}">[<i>ligação inativa</i>]</sup>`;
  }

  // 11. {{Citação}} / {{Quote}}
  if (['citação', 'citacao', 'quote', 'cquote'].includes(normalizedKey)) {
    const texto = getParam(call, ['texto', '1', 'quote'], '');
    const autor = getParam(call, ['autor', '2', 'author'], '');
    const fonte = getParam(call, ['fonte', '3', 'source'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Citação', ['texto']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-quote my-4" data-template="Citação">${buildMissingParamHtml(
          '{{Citação}}: parâmetro obrigatório ausente (texto)',
          ['texto'],
          'missing_required_param',
          'Informe texto=... em {{Citação}}',
          diagId,
          true
        )}</div>`
      );
    }
    const attribution = [autor ? `<strong>${autor}</strong>` : '', fonte ? `<em>${fonte}</em>` : '']
      .filter(Boolean)
      .join(', ');

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-quote my-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900/70 px-5 py-4" data-template="Citação">
        <div class="font-serif italic text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">“${texto}”</div>
        ${attribution ? `<div class="mt-2 text-xs font-sans text-slate-500 dark:text-slate-400">— ${attribution}</div>` : ''}
      </div>`
    );
  }

  // 12. {{Nota}} / {{Note}}
  if (['nota', 'note', 'callout', 'observação', 'observacao'].includes(normalizedKey)) {
    const tipo = getParam(call, ['tipo', 'type'], 'info').toLowerCase();
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Nota');
    const texto = getParam(call, ['texto', 'text', '1'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Nota', ['texto']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-note not-prose my-4" data-template="Nota">${buildMissingParamHtml(
          '{{Nota}}: parâmetro obrigatório ausente (texto)',
          ['texto'],
          'missing_required_param',
          'Informe texto=... em {{Nota}}',
          diagId,
          true
        )}</div>`
      );
    }

    let colorClass = 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200';
    if (tipo === 'dica' || tipo === 'tip') {
      colorClass = 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100';
    } else if (tipo === 'alerta' || tipo === 'warn') {
      colorClass = 'border-amber-200 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100';
    }

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-note not-prose my-4 rounded-lg border p-3.5 text-xs font-sans ${colorClass}" data-template="Nota">
        <div class="font-bold mb-1">${titulo}</div>
        <div class="leading-relaxed opacity-95">${texto}</div>
      </div>`
    );
  }

  // 13. {{Destaque}} / {{Artigo destacado}}
  if (['destaque', 'artigo destacado', 'featured article'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const texto = getParam(call, ['texto', '2'], 'Este artigo recebeu reconhecimento editorial de destaque pela comunidade.');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-featured not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/75 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-center gap-3" data-template="Destaque">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 flex items-center justify-center text-amber-600 dark:text-amber-300 font-bold" aria-hidden="true">★</span>
        <div>
          <strong>Artigo em Destaque${data ? ` (${data})` : ''}:</strong> ${texto}
        </div>
      </div>`
    );
  }

  // 14. {{Infocaixa}} / {{Ficha técnica}} / bare {{Infobox|...}}
  if (['infocaixa', 'infobox genérica', 'infobox generica', 'ficha técnica', 'ficha tecnica', 'infobox'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', 'name'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const subtitulo = getParam(call, ['subtítulo', 'subtitulo', 'subtitle'], '');
    const rawImg = getParam(call, ['imagem', 'image', 'logo'], '');
    const safeImg = sanitizeImageSrc(rawImg);
    const legenda = getParam(call, ['legenda', 'caption'], '');

    const rows: Array<{ label: string; value: string }> = [];
    const consumedKeys = new Set(['título', 'titulo', 'title', 'nome', 'name', 'subtítulo', 'subtitulo', 'subtitle', 'imagem', 'image', 'logo', 'legenda', 'caption']);

    // Numbered rótuloN / dadosN pairs (1..12)
    for (let idx = 1; idx <= 12; idx++) {
      const rKey = `rótulo${idx}`;
      const rAltKey = `rotulo${idx}`;
      const rEnKey = `label${idx}`;
      const dKey = `dados${idx}`;
      const dEnKey = `data${idx}`;
      const label = getParam(call, [rKey, rAltKey, rEnKey], '');
      const value = getParam(call, [dKey, dEnKey], '');
      consumedKeys.add(rKey);
      consumedKeys.add(rAltKey);
      consumedKeys.add(rEnKey);
      consumedKeys.add(dKey);
      consumedKeys.add(dEnKey);
      if (label && value) {
        rows.push({ label, value });
      }
    }

    // Any remaining custom named parameters
    for (const [k, v] of Object.entries(call.named)) {
      if (consumedKeys.has(k.toLowerCase()) || !v.trim()) continue;
      rows.push({ label: k, value: v.trim() });
    }

    let imgBlock = '';
    if (safeImg) {
      imgBlock = `<div class="mb-3 flex flex-col items-center gap-1.5 pb-2 border-b border-slate-200/70 dark:border-slate-800/70">
        <img src="${safeImg}" alt="${escapeHtmlAttr(titulo)}" class="max-h-28 w-auto object-contain rounded" />
        ${legenda ? `<span class="text-[11px] text-slate-500 dark:text-slate-400 text-center">${legenda}</span>` : ''}
      </div>`;
    }

    const rowsHtml = rows
      .map(
        r =>
          `<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0">
            <th class="text-left font-semibold py-1.5 pr-2 align-top text-slate-700 dark:text-slate-300 w-2/5">${r.label}</th>
            <td class="py-1.5 text-slate-600 dark:text-slate-400 break-words">${r.value}</td>
          </tr>`
      )
      .join('');

    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(
            `Parâmetro ausente em {{Infocaixa}}: ${missingParams.join(', ')}`,
            missingParams,
            'missing_required_param',
            'Informe título=... na {{Infocaixa}}',
            diagId,
            false
          )
        : '';

    return compactHtmlBlock(
      `<aside class="wiki-template infobox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} float-right clear-right ml-6 mb-4 w-72 md:w-80 border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 rounded-lg p-4 text-sm shadow-xs font-sans" data-template="Infocaixa">
        <div class="text-center pb-2 mb-3 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-base text-slate-900 dark:text-slate-100">${titulo}</div>
          ${subtitulo ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${subtitulo}</div>` : ''}
          ${missingWarnHtml}
        </div>
        ${imgBlock}
        ${rowsHtml ? `<table class="w-full text-xs border-collapse">${rowsHtml}</table>` : ''}
      </aside>`
    );
  }

  // 14b. {{Infocaixa pessoa}} / {{Infobox pessoa}} / {{Infobox biografia}}
  if (['infocaixa pessoa', 'infobox pessoa', 'infobox biografia'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa pessoa', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const subtitulo = getParam(call, ['subtítulo', 'subtitulo', 'subtitle'], '');
    const rawImg = getParam(call, ['imagem', 'image', 'foto'], '');
    const safeImg = sanitizeImageSrc(rawImg);
    const legenda = getParam(call, ['legenda', 'caption'], '');
    const bioFields: Array<{ label: string; keys: string[] }> = [
      { label: 'Nascimento', keys: ['nascimento', 'data_nascimento', 'birth_date'] },
      { label: 'Local', keys: ['local', 'local_nascimento', 'birth_place'] },
      { label: 'Ocupação', keys: ['ocupação', 'ocupacao', 'occupation', 'profissão', 'profissao'] },
      { label: 'Nacionalidade', keys: ['nacionalidade', 'nationality'] },
      { label: 'Contribuições', keys: ['obras', 'obras_notáveis', 'obras_notaveis', 'notable_works'] },
      { label: 'Website', keys: ['website', 'site'] },
    ];
    const rows = bioFields
      .map(f => ({ label: f.label, value: getParam(call, f.keys, '') }))
      .filter(r => r.value);

    const imgHtml = safeImg
      ? `<div class="mb-3 flex flex-col items-center gap-1.5 pb-2 border-b border-slate-200/70 dark:border-slate-800/70"><img src="${safeImg}" alt="${escapeHtmlAttr(nome)}" class="max-h-32 w-auto object-contain rounded" />${legenda ? `<span class="text-[11px] text-slate-500 dark:text-slate-400 text-center">${legenda}</span>` : ''}</div>`
      : '';
    const rowsHtml = rows
      .map(
        r =>
          `<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><th class="text-left font-semibold py-1.5 pr-2 align-top text-slate-700 dark:text-slate-300 w-2/5">${r.label}</th><td class="py-1.5 text-slate-600 dark:text-slate-400 break-words">${r.value}</td></tr>`
      )
      .join('');

    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(
            `Parâmetro ausente em {{Infocaixa pessoa}}: ${missingParams.join(', ')}`,
            missingParams,
            'missing_required_param',
            'Informe nome=... em {{Infocaixa pessoa}}',
            diagId,
            false
          )
        : '';

    return compactHtmlBlock(
      `<aside class="wiki-template infobox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} float-right clear-right ml-6 mb-4 w-72 md:w-80 border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 rounded-lg p-4 text-sm shadow-xs font-sans" data-template="Infocaixa pessoa">
        <div class="text-center pb-2 mb-3 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-base text-slate-900 dark:text-slate-100">${nome}</div>
          ${subtitulo ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${subtitulo}</div>` : ''}
          ${missingWarnHtml}
        </div>
        ${imgHtml}
        ${rowsHtml ? `<table class="w-full text-xs border-collapse">${rowsHtml}</table>` : ''}
      </aside>`
    );
  }

  // 14c. {{Infocaixa organização}} / {{Infobox empresa}}
  if (['infocaixa organização', 'infocaixa organizacao', 'infobox organização', 'infobox organizacao', 'infobox empresa'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa organização', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const subtitulo = getParam(call, ['subtítulo', 'subtitulo', 'tipo', 'type'], '');
    const rawImg = getParam(call, ['imagem', 'image', 'logo'], '');
    const safeImg = sanitizeImageSrc(rawImg);
    const legenda = getParam(call, ['legenda', 'caption'], '');
    const orgFields: Array<{ label: string; keys: string[] }> = [
      { label: 'Tipo', keys: ['tipo', 'type'] },
      { label: 'Fundação', keys: ['fundação', 'fundacao', 'founded'] },
      { label: 'Sede', keys: ['sede', 'headquarters', 'local'] },
      { label: 'Fundadores', keys: ['fundadores', 'founders'] },
      { label: 'Área de atuação', keys: ['área', 'area', 'industry'] },
      { label: 'Website', keys: ['website', 'site'] },
    ];
    const rows = orgFields
      .map(f => ({ label: f.label, value: getParam(call, f.keys, '') }))
      .filter(r => r.value);

    const imgHtml = safeImg
      ? `<div class="mb-3 flex flex-col items-center gap-1.5 pb-2 border-b border-slate-200/70 dark:border-slate-800/70"><img src="${safeImg}" alt="${escapeHtmlAttr(nome)}" class="max-h-24 w-auto object-contain rounded" />${legenda ? `<span class="text-[11px] text-slate-500 dark:text-slate-400 text-center">${legenda}</span>` : ''}</div>`
      : '';
    const rowsHtml = rows
      .map(
        r =>
          `<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><th class="text-left font-semibold py-1.5 pr-2 align-top text-slate-700 dark:text-slate-300 w-2/5">${r.label}</th><td class="py-1.5 text-slate-600 dark:text-slate-400 break-words">${r.value}</td></tr>`
      )
      .join('');

    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(
            `Parâmetro ausente em {{Infocaixa organização}}: ${missingParams.join(', ')}`,
            missingParams,
            'missing_required_param',
            'Informe nome=... em {{Infocaixa organização}}',
            diagId,
            false
          )
        : '';

    return compactHtmlBlock(
      `<aside class="wiki-template infobox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} float-right clear-right ml-6 mb-4 w-72 md:w-80 border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 rounded-lg p-4 text-sm shadow-xs font-sans" data-template="Infocaixa organização">
        <div class="text-center pb-2 mb-3 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-base text-slate-900 dark:text-slate-100">${nome}</div>
          ${subtitulo ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${subtitulo}</div>` : ''}
          ${missingWarnHtml}
        </div>
        ${imgHtml}
        ${rowsHtml ? `<table class="w-full text-xs border-collapse">${rowsHtml}</table>` : ''}
      </aside>`
    );
  }

  // 15. {{Navbox}} / {{Caixa de navegação}}
  if (['navbox', 'navegação', 'navegacao', 'caixa de navegação', 'caixa de navegacao'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navbox', missingParams) : undefined;
    const titulo = rawTitulo || 'Navegação';
    const groups: Array<{ label: string; list: string }> = [];

    for (let idx = 1; idx <= 8; idx++) {
      const label = getParam(call, [`grupo${idx}`, `group${idx}`], '');
      const list = getParam(call, [`lista${idx}`, `list${idx}`], '');
      if (label || list) {
        groups.push({ label: label || `Tópico ${idx}`, list });
      }
    }

    const rowsHtml = groups
      .map(
        g =>
          `<tr class="border-t border-slate-200 dark:border-slate-800">
            <th class="bg-slate-100/90 dark:bg-slate-800/80 text-right font-semibold px-3 py-2 text-slate-700 dark:text-slate-200 w-36 align-middle">${g.label}</th>
            <td class="px-3 py-2 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900/50">${g.list}</td>
          </tr>`
      )
      .join('');

    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? `<div class="px-3 py-2 border-t border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30">${buildMissingParamHtml(
            `Parâmetro ausente em {{Navbox}}: ${missingParams.join(', ')}`,
            missingParams,
            'missing_required_param',
            'Informe título=... na {{Navbox}}',
            diagId,
            true
          )}</div>`
        : '';

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-navbox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} my-6 rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden font-sans text-xs shadow-2xs" role="navigation" aria-label="${escapeHtmlAttr(titulo)}" data-template="Navbox">
        <div class="bg-slate-200/80 dark:bg-slate-800 px-4 py-2 font-bold text-center text-slate-900 dark:text-slate-100 tracking-wide">
          ${titulo}
        </div>
        ${rowsHtml ? `<table class="w-full border-collapse">${rowsHtml}</table>` : ''}
        ${missingWarnHtml}
      </div>`
    );
  }

  // 16. {{Esclarecimento necessário}} / {{Clarify}} (inline)
  if (['esclarecimento necessário', 'esclarecimento necessario', 'clarify', 'esclarecer'].includes(normalizedKey)) {
    const razao = getParam(call, ['razão', 'razao', 'reason', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const tipParts = [razao || 'Este trecho necessita de esclarecimento editorial', data ? `(${data})` : ''].filter(Boolean);
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-amber-700 dark:text-amber-400 ml-0.5 select-none" data-template="Esclarecimento necessário" title="${escapeHtmlAttr(tipParts.join(' '))}">[<i>esclarecimento necessário</i>]</sup>`;
  }

  // 17. {{Tecla}} / {{Kbd}} (inline keyboard shortcuts)
  if (['tecla', 'kbd', 'teclado'].includes(normalizedKey)) {
    const keys = call.positional.map(k => k.trim()).filter(Boolean);
    const singleNamed = getParam(call, ['tecla', 'key'], '');
    if (keys.length === 0 && !singleNamed) {
      const diagId = registerMissingRequired?.('Tecla', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml(
          '{{Tecla}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe ao menos uma tecla, ex: {{Tecla|Ctrl|K}}',
          diagId,
          true
        );
      }
    }
    const effectiveKeys = keys.length > 0 ? keys : singleNamed ? [singleNamed] : ['Enter'];
    const renderedKeys = effectiveKeys
      .map(
        k =>
          `<kbd class="inline-block px-1.5 py-0.5 text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded shadow-2xs">${k}</kbd>`
      )
      .join('<span class="mx-0.5 text-slate-400 font-mono text-[10px]">+</span>');
    return `<span class="wiki-template-kbd inline-flex items-center align-baseline" data-template="Tecla">${renderedKeys}</span>`;
  }

  // 18. {{Citar web}} / {{Cite web}} (inline formatted bibliographic citation)
  if (['citar web', 'cite web', 'referência web', 'referencia web'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const url = getParam(call, ['url', 'link', '2'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const publicado = getParam(call, ['publicado', 'publisher', 'obra', 'work'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !url ? 'url' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar web', missingParams) : undefined;
    const titulo = rawTitulo || 'Documento Web';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${titulo}»</a>`
      : `<span>«${titulo}»</span>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(
            `parâmetro ausente: ${missingParams.join(', ')}`,
            missingParams,
            'missing_required_param',
            `Preencha ${missingParams.map(p => `${p}=...`).join(' e ')} em {{Citar web}}`,
            diagId,
            true
          )
        : '';
    const meta = [autor ? `${autor}.` : '', titlePart, publicado ? `<em>${publicado}</em>` : '', data ? `(${data})` : '', missingBadge]
      .filter(Boolean)
      .join(' ');
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar web">${meta}</cite>`;
  }

  // 19. {{Colunas}} / {{Lista de colunas}} / {{Div col}}
  if (['colunas', 'lista de colunas', 'div col'].includes(normalizedKey)) {
    const colCountRaw = Number(getParam(call, ['colunas', 'cols', '2'], '2'));
    const colClass = colCountRaw === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2';
    const rawContent = getParam(call, ['1', 'conteúdo', 'conteudo', 'content'], '');
    if (!rawContent) {
      const diagId = registerMissingRequired?.('Colunas', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-columns my-4" data-template="Colunas">${buildMissingParamHtml(
          '{{Colunas}}: parâmetro obrigatório ausente (1 / conteúdo)',
          ['1'],
          'missing_required_param',
          'Informe itens separados por · ou quebra de linha em {{Colunas}}',
          diagId,
          true
        )}</div>`
      );
    }
    const items = rawContent
      .split(/\s*·\s*|\n+/)
      .map(s => s.replace(/^\*\s*/, '').trim())
      .filter(Boolean);
    const itemsHtml = items
      .map(item => `<div class="py-0.5 text-xs text-slate-700 dark:text-slate-300">• ${item}</div>`)
      .join('');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-columns my-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-3.5 grid grid-cols-1 ${colClass} gap-x-6 gap-y-1 font-sans" data-template="Colunas">
        ${itemsHtml}
      </div>`
    );
  }

  // 20. {{Reflist}} / {{Referências}}
  if (['reflist', 'referências', 'referencias', 'listaref'].includes(normalizedKey)) {
    return `<div class="wiki-template-reflist-anchor" data-template="Reflist"></div>`;
  }

  // 21. {{Mais fontes}} / {{More citations needed}}
  if (['mais fontes', 'sem notas', 'faltam fontes', 'more citations needed', 'refimprove'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const assunto = getParam(call, ['assunto', 'seção', 'secao', 'topic', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const assuntoNote = assunto ? ` Na seção <strong>${escapeTemplateHtml(assunto)}</strong>.` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Mais fontes">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">+</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Este artigo precisa de fontes adicionais para verificação.${dataNote}</strong>
          <span>Ajude a melhorar este verbete citando referências confiáveis e independentes.${assuntoNote}</span>
        </div>
      </div>`
    );
  }

  // 22. {{Wikificação}} / {{Wikificar}} / {{Wikify}}
  if (['wikificação', 'wikificacao', 'wikificar', 'formatar', 'wikify'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], 'Recomenda-se formatar seções, ligações internas ([[wikilinks]]) e referências segundo o manual de estilo.');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-violet-200 dark:border-violet-800/80 bg-violet-50/85 dark:bg-violet-950/35 p-4 text-xs text-violet-950 dark:text-violet-100 font-sans flex items-start gap-3" role="note" data-template="Wikificação">
        <span class="shrink-0 w-7 h-7 rounded-md border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-violet-900/40 flex items-center justify-center font-mono font-bold text-violet-700 dark:text-violet-300" aria-hidden="true">[[]]</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Este verbete precisa ser wikificado.${dataNote}</strong>
          <span>${escapeTemplateHtml(motivo)}</span>
        </div>
      </div>`
    );
  }

  // 23. {{Fusão}} / {{Fundir com}} / {{Merge}}
  if (['fusão', 'fusao', 'fundir', 'fundir com', 'merge'].includes(normalizedKey)) {
    const alvo = getParam(call, ['1', 'artigo', 'destino', 'target'], '');
    const data = getParam(call, ['data', 'date'], '');
    const motivo = getParam(call, ['motivo', 'reason'], '');
    if (!alvo) {
      const diagId = registerMissingRequired?.('Fusão', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-ambox my-4" data-template="Fusão">${buildMissingParamHtml(
          '{{Fusão}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe o artigo de destino, ex: {{Fusão|Artigo Destino}}',
          diagId,
          true
        )}</div>`
      );
    }
    const targetHref = `#/wiki/${encodeURIComponent(alvo.replace(/\s+/g, '_'))}`;
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const motivoHtml = motivo ? ` <span class="opacity-90">Motivo: ${escapeTemplateHtml(motivo)}</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans flex items-start gap-3" role="note" data-template="Fusão">
        <span class="shrink-0 w-7 h-7 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white/90 dark:bg-indigo-900/40 flex items-center justify-center font-bold text-indigo-700 dark:text-indigo-300" aria-hidden="true">⇄</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Proposta de fusão de conteúdo${dataNote}</strong>
          <span>Foi sugerido que este artigo seja fundido com <a href="${targetHref}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(alvo)}</a>.${motivoHtml}</span>
        </div>
      </div>`
    );
  }

  // 24. {{Atualizar}} / {{Desatualizado}} / {{Update}}
  if (['atualizar', 'desatualizado', 'update', 'out of date'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const parte = getParam(call, ['parte', 'part', 'motivo', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const parteHtml = parte ? ` Trecho sinalizado: <strong>${escapeTemplateHtml(parte)}</strong>.` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Atualizar">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">↻</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Este artigo ou seção necessita de atualização.${dataNote}</strong>
          <span>Algumas informações podem estar desatualizadas em relação a eventos ou versões recentes.${parteHtml}</span>
        </div>
      </div>`
    );
  }

  // 25. {{Publicidade}} / {{Advert}}
  if (['publicidade', 'propaganda', 'advert', 'tom promocional'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], 'O texto parece conter linguagem promocional e deve ser reescrito em tom enciclopédico neutro.');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/85 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Publicidade">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold text-rose-700 dark:text-rose-300" aria-hidden="true">!</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Aviso de redação promocional ou publicitária.${dataNote}</strong>
          <span>${escapeTemplateHtml(motivo)}</span>
        </div>
      </div>`
    );
  }

  // 26. {{Controverso}} / {{Disputed}}
  if (['controverso', 'polêmico', 'polemico', 'disputado', 'disputed'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', 'reason', '1'], 'A exatidão factual de afirmações neste artigo está em debate editorial.');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Controverso">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">?</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Exatidão factual contestada.${dataNote}</strong>
          <span>${escapeTemplateHtml(motivo)}</span>
        </div>
      </div>`
    );
  }

  // 27. {{Protegido}} / {{Pp}} / {{Protected}}
  if (['protegido', 'pp', 'semiprotegido', 'protected'].includes(normalizedKey)) {
    const nivel = getParam(call, ['nível', 'nivel', 'level', '1'], 'semiproteção');
    const motivo = getParam(call, ['motivo', 'reason', '2'], 'Página protegida conforme política editorial de preservação.');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-protected not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/80 p-3.5 text-xs text-slate-800 dark:text-slate-200 font-sans flex items-center gap-3" role="note" data-template="Protegido">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200" aria-hidden="true">🔒</span>
        <div class="leading-relaxed">
          <strong>Página sob ${escapeTemplateHtml(nivel)}:</strong> ${escapeTemplateHtml(motivo)}
        </div>
      </div>`
    );
  }

  // 28. {{Redireciona}} / {{Redirect}}
  if (['redireciona', 'redirect', 'redir'].includes(normalizedKey)) {
    const termo = getParam(call, ['1', 'termo'], '');
    const destino = getParam(call, ['2', 'destino'], '');
    if (!termo) {
      const diagId = registerMissingRequired?.('Redireciona', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote my-2" data-template="Redireciona">${buildMissingParamHtml(
          '{{Redireciona}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe o termo redirecionado, ex: {{Redireciona|Wiki|Wiki (desambiguação)}}',
          diagId,
          true
        )}</div>`
      );
    }
    const targetName = destino || `${termo} (desambiguação)`;
    const href = `#/wiki/${encodeURIComponent(targetName.replace(/\s+/g, '_'))}`;
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Redireciona">
        ↳ “${escapeTemplateHtml(termo)}” redireciona para este artigo. Para outros significados, veja <a href="${href}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(targetName)}</a>.
      </div>`
    );
  }

  // 29. {{Sobre}} / {{About}} / {{Ver desambiguação}}
  if (['sobre', 'ver desambiguação', 'ver desambiguacao', 'about', 'outros usos'].includes(normalizedKey)) {
    const assunto = getParam(call, ['1', 'assunto'], '');
    const outroUso = getParam(call, ['2'], 'outros significados');
    const destino = getParam(call, ['3', 'destino'], `${pageTitle} (desambiguação)`);
    if (!assunto) {
      const diagId = registerMissingRequired?.('Sobre', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote my-2" data-template="Sobre">${buildMissingParamHtml(
          '{{Sobre}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe o assunto deste artigo, ex: {{Sobre|o software|outros significados|Termo (desambiguação)}}',
          diagId,
          true
        )}</div>`
      );
    }
    const href = `#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}`;
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Sobre">
        ↳ Este artigo é sobre ${escapeTemplateHtml(assunto)}. Para ${escapeTemplateHtml(outroUso)}, veja <a href="${href}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a>.
      </div>`
    );
  }

  // 30. {{Distinguir}} / {{Não confundir}} / {{Distinguish}}
  if (['distinguir', 'não confundir', 'nao confundir', 'distinguish'].includes(normalizedKey)) {
    const targets = call.positional.map(t => t.trim()).filter(Boolean);
    if (targets.length === 0) {
      const diagId = registerMissingRequired?.('Distinguir', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote my-2" data-template="Distinguir">${buildMissingParamHtml(
          '{{Distinguir}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe ao menos um termo semelhante, ex: {{Distinguir|JavaScript|TypeScript}}',
          diagId,
          true
        )}</div>`
      );
    }
    const linksHtml = targets
      .map(t => `<a href="#/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(t)}</a>`)
      .join(' ou ');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Distinguir">
        ↳ Não confundir com ${linksHtml}.
      </div>`
    );
  }

  // 31. {{Portal}} / {{Portais}}
  if (['portal', 'portais', 'portal3'].includes(normalizedKey)) {
    const portals = call.positional.map(p => p.trim()).filter(Boolean);
    if (portals.length === 0) {
      const diagId = registerMissingRequired?.('Portal', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-portal my-3" data-template="Portal">${buildMissingParamHtml(
          '{{Portal}}: parâmetro obrigatório ausente (1)',
          ['1'],
          'missing_required_param',
          'Informe ao menos um portal, ex: {{Portal|Tecnologia|Ciência}}',
          diagId,
          true
        )}</div>`
      );
    }
    const chipsHtml = portals
      .map(p => {
        const target = `Portal:${p.replace(/^Portal:/i, '').trim()}`;
        const href = `#/wiki/${encodeURIComponent(target.replace(/\s+/g, '_'))}`;
        return `<a href="${href}" class="wiki-link inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"><span aria-hidden="true">❖</span>Portal ${escapeTemplateHtml(p.replace(/^Portal:/i, '').trim())}</a>`;
      })
      .join(' ');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-portal not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 px-3.5 py-2.5 flex flex-wrap items-center gap-2 font-sans" data-template="Portal">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">Portais:</span>
        ${chipsHtml}
      </div>`
    );
  }

  // 32. {{Correlatos}} / {{Wikimedia}}
  if (['correlatos', 'projetos irmãos', 'projetos irmaos', 'wikimedia', 'sister project links'].includes(normalizedKey)) {
    const projects: Array<{ label: string; value: string; baseUrl: string }> = [
      { label: 'Wikimedia Commons', value: getParam(call, ['commons', '1'], ''), baseUrl: 'https://commons.wikimedia.org/wiki/' },
      { label: 'Wikiquote', value: getParam(call, ['wikiquote', '2'], ''), baseUrl: 'https://pt.wikiquote.org/wiki/' },
      { label: 'Wikcionário', value: getParam(call, ['wikcionario', 'wikcionário', 'wiktionary', '3'], ''), baseUrl: 'https://pt.wiktionary.org/wiki/' },
      { label: 'Wikisource', value: getParam(call, ['wikisource', '4'], ''), baseUrl: 'https://pt.wikisource.org/wiki/' },
    ].filter(p => p.value);

    const items = projects.length > 0 ? projects : [{ label: 'Wikimedia Commons', value: pageTitle, baseUrl: 'https://commons.wikimedia.org/wiki/' }];
    const listHtml = items
      .map(
        p =>
          `<li class="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"><span class="text-slate-600 dark:text-slate-400">${p.label}</span><a href="${escapeHtmlAttr(p.baseUrl + encodeURIComponent(p.value.replace(/\s+/g, '_')))}" target="_blank" rel="noopener noreferrer" class="font-medium text-blue-700 dark:text-blue-400 hover:underline truncate">${escapeTemplateHtml(p.value)}</a></li>`
      )
      .join('');
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-sister not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/75 p-3.5 text-xs font-sans max-w-md" data-template="Correlatos">
        <div class="font-bold text-slate-800 dark:text-slate-200 pb-1.5 mb-1.5 border-b border-slate-200 dark:border-slate-800">Projetos correlatos Wikimedia</div>
        <ul class="m-0 p-0 list-none">${listHtml}</ul>
      </aside>`
    );
  }

  // 33. {{Controle de autoridade}} / {{Authority control}}
  if (['controle de autoridade', 'authority control', 'autoridade'].includes(normalizedKey)) {
    const entries: Array<{ label: string; value: string; url: string }> = [
      { label: 'VIAF', value: getParam(call, ['VIAF', 'viaf'], ''), url: 'https://viaf.org/viaf/' },
      { label: 'ISNI', value: getParam(call, ['ISNI', 'isni'], ''), url: 'https://isni.org/isni/' },
      { label: 'ORCID', value: getParam(call, ['ORCID', 'orcid'], ''), url: 'https://orcid.org/' },
      { label: 'LCCN', value: getParam(call, ['LCCN', 'lccn'], ''), url: 'https://id.loc.gov/authorities/names/' },
      { label: 'GND', value: getParam(call, ['GND', 'gnd'], ''), url: 'https://d-nb.info/gnd/' },
      { label: 'Wikidata', value: getParam(call, ['Wikidata', 'wikidata'], ''), url: 'https://www.wikidata.org/wiki/' },
    ].filter(e => e.value);

    const chipsHtml =
      entries.length > 0
        ? entries
            .map(
              e =>
                `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"><strong class="text-slate-600 dark:text-slate-300">${e.label}:</strong> <a href="${escapeHtmlAttr(e.url + encodeURIComponent(e.value.replace(/\s+/g, '')))}" target="_blank" rel="noopener noreferrer" class="font-mono text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(e.value)}</a></span>`
            )
            .join(' ')
        : `<span class="text-slate-500 dark:text-slate-400 italic">Sem identificadores externos informados.</span>`;

    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-authority not-prose my-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-4 py-2.5 font-sans text-xs flex flex-wrap items-center gap-2" role="navigation" aria-label="Controle de autoridade" data-template="Controle de autoridade">
        <span class="font-bold text-slate-700 dark:text-slate-200 mr-1">Controle de autoridade</span>
        ${chipsHtml}
      </div>`
    );
  }

  // 34. {{Infocaixa país}} / {{Info/País}}
  if (['infocaixa país', 'infocaixa pais', 'info/país', 'info/pais'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa país', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Capital', value: getParam(call, ['capital'], '') },
      { label: 'Idioma oficial', value: getParam(call, ['idioma', 'língua', 'lingua', 'idiomas'], '') },
      { label: 'Governo', value: getParam(call, ['governo', 'sistema'], '') },
      { label: 'População', value: getParam(call, ['população', 'populacao'], '') },
      { label: 'Área total', value: getParam(call, ['área', 'area'], '') },
      { label: 'Moeda', value: getParam(call, ['moeda', 'currency'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa país}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa país}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa país',
      title: nome,
      subtitle: 'País / Território',
      imageSrc: getParam(call, ['imagem', 'bandeira', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 35. {{Infocaixa município}} / {{Info/Município}} / {{Infocaixa cidade}}
  if (['infocaixa município', 'infocaixa municipio', 'info/município', 'info/municipio', 'infocaixa cidade', 'info/cidade'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa município', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Estado', value: getParam(call, ['estado', 'uf', 'província', 'provincia'], '') },
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao'], '') },
      { label: 'População', value: getParam(call, ['população', 'populacao'], '') },
      { label: 'Área', value: getParam(call, ['área', 'area'], '') },
      { label: 'Fuso horário', value: getParam(call, ['fuso', 'timezone'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa município}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa município}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa município',
      title: nome,
      subtitle: 'Município / Cidade',
      imageSrc: getParam(call, ['imagem', 'brasão', 'brasao', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 36. {{Infocaixa filme}} / {{Info/Filme}}
  if (['infocaixa filme', 'info/filme', 'infocaixa cinema'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa filme', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const rows = [
      { label: 'Direção', value: getParam(call, ['direção', 'direcao', 'diretor', 'director'], '') },
      { label: 'Roteiro', value: getParam(call, ['roteiro', 'writer'], '') },
      { label: 'Elenco', value: getParam(call, ['elenco', 'starring'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Duração', value: getParam(call, ['duração', 'duracao', 'runtime'], '') },
      { label: 'Ano', value: getParam(call, ['ano', 'lançamento', 'lancamento', 'year'], '') },
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa filme}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Infocaixa filme}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa filme',
      title: titulo,
      subtitle: 'Filme',
      imageSrc: getParam(call, ['imagem', 'poster', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 37. {{Infocaixa livro}} / {{Info/Livro}}
  if (['infocaixa livro', 'info/livro', 'infocaixa obra'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa livro', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const rows = [
      { label: 'Autor', value: getParam(call, ['autor', 'author'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Editora', value: getParam(call, ['editora', 'publisher'], '') },
      { label: 'Lançamento', value: getParam(call, ['ano', 'lançamento', 'lancamento', 'year'], '') },
      { label: 'Páginas', value: getParam(call, ['páginas', 'paginas', 'pages'], '') },
      { label: 'ISBN', value: getParam(call, ['isbn'], '') },
      { label: 'Idioma', value: getParam(call, ['idioma', 'language'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa livro}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Infocaixa livro}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa livro',
      title: titulo,
      subtitle: 'Obra Literária',
      imageSrc: getParam(call, ['imagem', 'capa', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 38. {{Infocaixa jogo}} / {{Info/Jogo}}
  if (['infocaixa jogo', 'info/jogo', 'infocaixa videojogo', 'info/videojogo'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa jogo', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const rows = [
      { label: 'Desenvolvedora', value: getParam(call, ['desenvolvedora', 'developer'], '') },
      { label: 'Publicadora', value: getParam(call, ['publicadora', 'publisher'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Plataformas', value: getParam(call, ['plataformas', 'plataforma', 'platforms'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'ano', 'release'], '') },
      { label: 'Modos', value: getParam(call, ['modos', 'modes'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa jogo}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Infocaixa jogo}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa jogo',
      title: titulo,
      subtitle: 'Jogo Eletrônico',
      imageSrc: getParam(call, ['imagem', 'capa', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 39. {{Infocaixa álbum}} / {{Info/Álbum}}
  if (['infocaixa álbum', 'infocaixa album', 'info/álbum', 'info/album', 'infocaixa disco'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa álbum', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'type'], 'Álbum musical');
    const rows = [
      { label: 'Artista', value: getParam(call, ['artista', 'artist', 'banda'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'ano', 'released'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Duração', value: getParam(call, ['duração', 'duracao', 'length'], '') },
      { label: 'Gravadora', value: getParam(call, ['gravadora', 'label'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa álbum}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa álbum}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa álbum',
      title: nome,
      subtitle: tipo,
      imageSrc: getParam(call, ['imagem', 'capa', 'cover', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 40. {{Infocaixa taxonomia}} / {{Info/Taxonomia}} / {{Taxocaixa}}
  if (['infocaixa taxonomia', 'info/taxonomia', 'taxocaixa', 'taxobox'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa taxonomia', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const estado = getParam(call, ['estado', 'conservação', 'conservacao', 'status'], '');
    const rows: Array<{ label: string; value: string; italicValue?: boolean }> = [
      { label: 'Reino', value: getParam(call, ['reino', 'regnum'], '') },
      { label: 'Filo', value: getParam(call, ['filo', 'divisão', 'divisao', 'phylum'], '') },
      { label: 'Classe', value: getParam(call, ['classe', 'classis'], '') },
      { label: 'Ordem', value: getParam(call, ['ordem', 'ordo'], '') },
      { label: 'Família', value: getParam(call, ['família', 'familia', 'familia'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genus'], ''), italicValue: true },
      { label: 'Espécie', value: getParam(call, ['espécie', 'especie', 'species', 'binomial'], ''), italicValue: true },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa taxonomia}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa taxonomia}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa taxonomia',
      title: nome,
      subtitle: estado ? `Conservação: ${estado}` : 'Classificação científica',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 41. {{Quem?}} / {{Quando?}} / {{Por quê?}} (inline editorial markers)
  if (['quem?', 'quem', 'who'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const tip = data ? `Atribuição vaga sinalizada em ${escapeHtmlAttr(data)}` : 'Quem afirma isso? Requer atribuição específica';
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-slate-500 dark:text-slate-400 ml-0.5 select-none" data-template="Quem?" title="${tip}">[<i>quem?</i>]</sup>`;
  }

  if (['quando?', 'quando', 'when'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const tip = data ? `Referência temporal vaga sinalizada em ${escapeHtmlAttr(data)}` : 'Quando isso ocorreu? Especificar período ou data';
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-slate-500 dark:text-slate-400 ml-0.5 select-none" data-template="Quando?" title="${tip}">[<i>quando?</i>]</sup>`;
  }

  if (['por quê?', 'por que?', 'por quê', 'por que', 'why'].includes(normalizedKey)) {
    const razao = getParam(call, ['razão', 'razao', 'reason', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const tipParts = [razao || 'Por quê? Necessita justificativa ou explicação causal', data ? `(${data})` : ''].filter(Boolean);
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-amber-700 dark:text-amber-400 ml-0.5 select-none" data-template="Por quê?" title="${escapeHtmlAttr(tipParts.join(' '))}">[<i>por quê?</i>]</sup>`;
  }

  // 42. {{Caixa de diálogo}} / {{Ocultar}} / {{Collapse}}
  if (['caixa de diálogo', 'caixa de dialogo', 'ocultar', 'collapse', 'cot'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Conteúdo recolhido');
    const conteudo = getParam(call, ['1', 'conteúdo', 'conteudo', 'content', 'texto'], '');
    if (!conteudo) {
      const diagId = registerMissingRequired?.('Caixa de diálogo', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-4" data-template="Caixa de diálogo">${buildMissingParamHtml(
          '{{Caixa de diálogo}}: parâmetro obrigatório ausente (1 / conteúdo)',
          ['1'],
          'missing_required_param',
          'Informe o conteúdo oculto em {{Caixa de diálogo|título=...|1=...}}',
          diagId,
          true
        )}</div>`
      );
    }
    return compactHtmlBlock(
      `<details class="wiki-template wiki-template-collapse not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 font-sans text-xs overflow-hidden" data-template="Caixa de diálogo">
        <summary class="px-3.5 py-2 font-semibold text-slate-800 dark:text-slate-200 bg-slate-100/90 dark:bg-slate-800/80 cursor-pointer select-none hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors">${escapeTemplateHtml(titulo)}</summary>
        <div class="p-3.5 text-slate-700 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800">${escapeTemplateHtml(conteudo)}</div>
      </details>`
    );
  }

  // 43. {{Sem quebra}} / {{Nowrap}}
  if (['sem quebra', 'nowrap', 'nobr'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Sem quebra', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Sem quebra}}: parâmetro obrigatório ausente (1)', ['1'], 'missing_required_param', 'Informe o texto, ex: {{Sem quebra|100 km/h}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-nowrap whitespace-nowrap" data-template="Sem quebra">${escapeTemplateHtml(texto)}</span>`;
  }

  // 44. {{Símbolo}} / {{Done}} / {{Feito}} / {{Não feito}}
  if (['símbolo', 'simbolo', 'done', 'feito', 'não feito', 'nao feito', 'check', 'cross'].includes(normalizedKey)) {
    const defaultMode = ['não feito', 'nao feito', 'cross'].includes(normalizedKey) ? 'nao' : 'feito';
    const estadoRaw = getParam(call, ['1', 'estado', 'status'], defaultMode).toLowerCase();
    const defaultLabel = estadoRaw === 'nao' || estadoRaw === 'não' ? 'Não feito' : estadoRaw === 'pendente' ? 'Pendente' : estadoRaw === 'atencao' || estadoRaw === 'atenção' ? 'Atenção' : 'Feito';
    const label = getParam(call, ['2', 'texto', 'label'], ['done', 'feito', 'não feito', 'nao feito'].includes(normalizedKey) ? defaultLabel : '');
    let icon = '✓';
    let colorClass = 'text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40';
    if (['nao', 'não', 'cross', 'no', 'x'].includes(estadoRaw)) {
      icon = '✕';
      colorClass = 'text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40';
    } else if (['pendente', 'neutro', 'pending', '?'].includes(estadoRaw)) {
      icon = '◔';
      colorClass = 'text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40';
    } else if (['atencao', 'atenção', 'warn', '!'].includes(estadoRaw)) {
      icon = '⚠';
      colorClass = 'text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40';
    }
    return `<span class="wiki-template-symbol inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-sans font-semibold ${colorClass}" data-template="Símbolo"><span aria-hidden="true">${icon}</span>${label ? `<span>${escapeTemplateHtml(label)}</span>` : ''}</span>`;
  }

  // 45. {{Citar livro}} / {{Cite book}}
  if (['citar livro', 'cite book', 'referência livro', 'referencia livro'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const autor = getParam(call, ['autor', 'author', 'sobrenome'], '');
    const editora = getParam(call, ['editora', 'publisher'], '');
    const local = getParam(call, ['local', 'location'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const paginas = getParam(call, ['páginas', 'paginas', 'pages', 'p'], '');
    const isbn = getParam(call, ['isbn'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar livro', missingParams) : undefined;
    const titulo = rawTitulo || 'Obra impressa';
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=... em {{Citar livro}}', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      `<em>${escapeTemplateHtml(titulo)}</em>.`,
      local && editora ? `${escapeTemplateHtml(local)}: ${escapeTemplateHtml(editora)},` : editora ? `${escapeTemplateHtml(editora)},` : local ? `${escapeTemplateHtml(local)},` : '',
      ano ? `${escapeTemplateHtml(ano)}.` : '',
      paginas ? `p. ${escapeTemplateHtml(paginas)}.` : '',
      isbn ? `<span class="font-mono text-[11px] opacity-85">ISBN ${escapeTemplateHtml(isbn)}</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar livro">${parts.join(' ')}</cite>`;
  }

  // 46. {{Citar periódico}} / {{Citar jornal}} / {{Cite journal}}
  if (['citar periódico', 'citar periodico', 'citar jornal', 'cite journal', 'cite paper'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawJornal = getParam(call, ['jornal', 'periódico', 'periodico', 'revista', 'journal'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const volume = getParam(call, ['volume', 'vol'], '');
    const numero = getParam(call, ['número', 'numero', 'issue'], '');
    const paginas = getParam(call, ['páginas', 'paginas', 'pages'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const doi = getParam(call, ['doi'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawJornal ? 'jornal' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar periódico', missingParams) : undefined;
    const titulo = rawTitulo || 'Artigo científico';
    const jornal = rawJornal || 'Periódico';
    const issueMeta = [volume ? `v. ${escapeTemplateHtml(volume)}` : '', numero ? `n. ${escapeTemplateHtml(numero)}` : '', paginas ? `p. ${escapeTemplateHtml(paginas)}` : ''].filter(Boolean).join(', ');
    const doiHtml = doi ? ` <a href="${escapeHtmlAttr(`https://doi.org/${doi.replace(/^https?:\/\/doi\.org\//i, '')}`)}" target="_blank" rel="noopener noreferrer" class="font-mono text-[11px] text-blue-700 dark:text-blue-400 hover:underline">doi:${escapeTemplateHtml(doi)}</a>` : '';
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetro ausente: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', `Informe ${missingParams.map(p => `${p}=...`).join(' e ')} em {{Citar periódico}}`, diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      `«${escapeTemplateHtml(titulo)}».`,
      `<em>${escapeTemplateHtml(jornal)}</em>`,
      issueMeta ? `(${issueMeta})` : '',
      ano ? `(${escapeTemplateHtml(ano)}).` : '',
      doiHtml,
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar periódico">${parts.join(' ')}</cite>`;
  }

  // 47. {{Citar notícia}} / {{Cite news}}
  if (['citar notícia', 'citar noticia', 'cite news', 'referência notícia', 'referencia noticia'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const jornal = getParam(call, ['jornal', 'publicado', 'newspaper', 'work'], '');
    const url = getParam(call, ['url', 'link'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar notícia', missingParams) : undefined;
    const titulo = rawTitulo || 'Notícia';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titleHtml = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `<span>«${escapeTemplateHtml(titulo)}»</span>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=... em {{Citar notícia}}', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titleHtml,
      jornal ? `<em>${escapeTemplateHtml(jornal)}</em>` : '',
      data ? `(${escapeTemplateHtml(data)})` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar notícia">${parts.join(' ')}</cite>`;
  }

  // 48. {{Coord}} / {{Coordenadas}}
  if (['coord', 'coordenadas', 'geocoord'].includes(normalizedKey)) {
    const latRaw = getParam(call, ['1', 'lat', 'latitude'], '');
    const lonRaw = getParam(call, ['2', 'lon', 'lng', 'longitude'], '');
    const nome = getParam(call, ['nome', 'name', 'title'], '');
    const missingParams = [!latRaw ? '1' : '', !lonRaw ? '2' : ''].filter(Boolean);
    if (missingParams.length > 0) {
      const diagId = registerMissingRequired?.('Coord', missingParams);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Coord}}: latitude/longitude ausentes', missingParams, 'missing_required_param', 'Informe latitude e longitude, ex: {{Coord|-15.79|-47.88}}', diagId, true);
      }
      return '';
    }
    const latNum = Number(latRaw);
    const lonNum = Number(lonRaw);
    const formatted =
      Number.isFinite(latNum) && Number.isFinite(lonNum)
        ? `${Math.abs(latNum).toFixed(4)}° ${latNum >= 0 ? 'N' : 'S'}, ${Math.abs(lonNum).toFixed(4)}° ${lonNum >= 0 ? 'L' : 'O'}`
        : `${latRaw}, ${lonRaw}`;
    const mapHref =
      Number.isFinite(latNum) && Number.isFinite(lonNum)
        ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(latNum))}&mlon=${encodeURIComponent(String(lonNum))}#map=12/${encodeURIComponent(String(latNum))}/${encodeURIComponent(String(lonNum))}`
        : '';
    const labelHtml = nome ? ` (${escapeTemplateHtml(nome)})` : '';
    return mapHref
      ? `<a href="${escapeHtmlAttr(mapHref)}" target="_blank" rel="noopener noreferrer" class="wiki-template-coord inline-flex items-center gap-1 font-mono text-xs text-blue-700 dark:text-blue-400 hover:underline" data-template="Coord" title="Abrir coordenadas no mapa">📍 ${escapeTemplateHtml(formatted)}${labelHtml}</a>`
      : `<span class="wiki-template-coord font-mono text-xs" data-template="Coord">📍 ${escapeTemplateHtml(formatted)}${labelHtml}</span>`;
  }

  // 49. {{Converter}} / {{Convert}}
  if (['converter', 'convert', 'conversão', 'conversao'].includes(normalizedKey)) {
    const valRaw = getParam(call, ['1', 'valor'], '');
    const unitFrom = getParam(call, ['2', 'de'], '');
    const unitTo = getParam(call, ['3', 'para'], '');
    const numVal = Number(valRaw.replace(',', '.'));
    if (!valRaw || !unitFrom || !Number.isFinite(numVal)) {
      const missingParams = [!valRaw ? '1' : '', !unitFrom ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Converter', missingParams.length ? missingParams : ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Converter}}: valor ou unidade inválida', missingParams.length ? missingParams : ['1'], 'missing_required_param', 'Use {{Converter|100|km|mi}}', diagId, true);
      }
      return escapeTemplateHtml(`${valRaw} ${unitFrom}`.trim());
    }
    const converted = convertWikipediaUnit(numVal, unitFrom, unitTo);
    if (!converted) {
      return `<span class="wiki-template-convert" data-template="Converter">${escapeTemplateHtml(valRaw)} ${escapeTemplateHtml(unitFrom)}</span>`;
    }
    return `<span class="wiki-template-convert" data-template="Converter">${escapeTemplateHtml(converted.primary)} (${escapeTemplateHtml(converted.converted)})</span>`;
  }

  // 50. {{Dni}} / {{Data}} / {{Birth date and age}}
  if (['dni', 'data', 'idade', 'birth date and age'].includes(normalizedKey)) {
    const d = Number(getParam(call, ['1', 'dia'], ''));
    const m = Number(getParam(call, ['2', 'mes', 'mês'], ''));
    const y = Number(getParam(call, ['3', 'ano'], ''));
    if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y) || d < 1 || m < 1 || m > 12 || y < 1) {
      const diagId = registerMissingRequired?.('Dni', ['1', '2', '3']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Dni}}: informe dia|mês|ano', ['1', '2', '3'], 'missing_required_param', 'Use {{Dni|15|1|2001}}', diagId, true);
      }
      return '';
    }
    const monthsPt = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const now = new Date();
    let age = now.getFullYear() - y;
    const beforeBirthday = now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d);
    if (beforeBirthday) age -= 1;
    const ageText = age >= 0 && y >= 1800 ? ` (${age} anos)` : '';
    return `<time class="wiki-template-date" datetime="${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}" data-template="Dni">${d} de ${monthsPt[m - 1]} de ${y}${ageText}</time>`;
  }

  // 51. {{Lang}} / {{Língua}}
  if (['lang', 'língua', 'lingua', 'idioma', 'langx'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'lang', 'código', 'codigo'], '');
    const text = getParam(call, ['2', 'texto', 'text'], '');
    if (!code || !text) {
      const missing = [!code ? '1' : '', !text ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Lang', missing);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Lang}}: informe código e texto', missing, 'missing_required_param', 'Use {{Lang|en|open knowledge}}', diagId, true);
      }
      return escapeTemplateHtml(text);
    }
    return `<span class="wiki-template-lang italic" lang="${escapeHtmlAttr(code)}" title="Idioma: ${escapeHtmlAttr(code)}" data-template="Lang">${escapeTemplateHtml(text)}</span>`;
  }

  // 52. {{Site oficial}} / {{Official website}}
  if (['site oficial', 'oficial', 'official website', 'página oficial', 'pagina oficial'].includes(normalizedKey)) {
    const url = getParam(call, ['1', 'url', 'site'], '');
    const label = getParam(call, ['nome', '2', 'name', 'label'], 'Site oficial');
    if (!url || !/^https?:\/\//i.test(url)) {
      const diagId = registerMissingRequired?.('Site oficial', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Site oficial}}: URL inválida ou ausente', ['1'], 'missing_required_param', 'Use {{Site oficial|https://exemplo.org}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-official inline-flex items-center gap-1 text-xs font-sans" data-template="Site oficial">🌐 <a href="${escapeHtmlAttr(url)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeTemplateHtml(label)}</a></span>`;
  }

  // 53. {{Infocaixa software}} / {{Info/Software}} / {{Ficha de software}}
  if (['infocaixa software', 'info/software', 'ficha de software'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa software', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Desenvolvedor', value: getParam(call, ['desenvolvedor', 'developer', 'autor', 'author'], '') },
      { label: 'Versão estável', value: getParam(call, ['versão', 'versao', 'version'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'release'], '') },
      { label: 'Linguagem', value: getParam(call, ['linguagem', 'language', 'programming_language'], '') },
      { label: 'Sistema', value: getParam(call, ['sistema', 'so', 'operating_system', 'plataforma'], '') },
      { label: 'Licença', value: getParam(call, ['licença', 'licenca', 'license'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa software}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa software}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa software',
      title: nome,
      subtitle: 'Software / Projeto Digital',
      imageSrc: getParam(call, ['imagem', 'logo', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 54. {{Infocaixa artista musical}} / {{Info/Artista musical}} / {{Infocaixa banda}}
  if (['infocaixa artista musical', 'info/artista musical', 'info/música/artista', 'info/musica/artista', 'infocaixa banda'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa artista musical', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Origem', value: getParam(call, ['origem', 'origin', 'local'], '') },
      { label: 'Gêneros', value: getParam(call, ['gênero', 'genero', 'gêneros', 'generos', 'genre'], '') },
      { label: 'Atividade', value: getParam(call, ['período', 'periodo', 'years_active', 'atividade'], '') },
      { label: 'Gravadora', value: getParam(call, ['gravadora', 'label'], '') },
      { label: 'Integrantes', value: getParam(call, ['integrantes', 'membros', 'members'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa artista musical}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa artista musical}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa artista musical',
      title: nome,
      subtitle: 'Artista / Banda Musical',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 55. {{Infocaixa evento}} / {{Info/Evento}}
  if (['infocaixa evento', 'info/evento', 'infocaixa conferência', 'infocaixa conferencia'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa evento', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const tipo = getParam(call, ['tipo', 'type'], 'Evento');
    const rows = [
      { label: 'Data', value: getParam(call, ['data', 'date', 'período', 'periodo'], '') },
      { label: 'Local', value: getParam(call, ['local', 'location', 'cidade'], '') },
      { label: 'Participantes', value: getParam(call, ['participantes', 'participants', 'organizadores'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa evento}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Infocaixa evento}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa evento',
      title: titulo,
      subtitle: tipo,
      imageSrc: getParam(call, ['imagem', 'logo', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 56. {{Infocaixa universidade}} / {{Info/Universidade}} / {{Info/Instituição de ensino}}
  if (['infocaixa universidade', 'info/universidade', 'info/instituição de ensino', 'info/instituicao de ensino'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa universidade', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const sigla = getParam(call, ['sigla', 'acronym'], '');
    const rows = [
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded'], '') },
      { label: 'Tipo', value: getParam(call, ['tipo', 'type'], '') },
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'local', 'sede'], '') },
      { label: 'Reitor', value: getParam(call, ['reitor', 'diretor'], '') },
      { label: 'Estudantes', value: getParam(call, ['estudantes', 'alunos', 'students'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa universidade}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa universidade}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa universidade',
      title: nome,
      subtitle: sigla ? `Instituição de Ensino (${sigla})` : 'Instituição de Ensino Superior',
      imageSrc: getParam(call, ['imagem', 'brasão', 'brasao', 'logo'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 57. {{Infocaixa empresa}} / {{Info/Empresa}}
  if (['infocaixa empresa', 'info/empresa'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa empresa', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'type'], 'Empresa');
    const rows = [
      { label: 'Setor', value: getParam(call, ['setor', 'área', 'area', 'industry'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded'], '') },
      { label: 'Sede', value: getParam(call, ['sede', 'headquarters', 'local'], '') },
      { label: 'Fundadores', value: getParam(call, ['fundadores', 'founders'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa empresa}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa empresa}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa empresa',
      title: nome,
      subtitle: tipo,
      imageSrc: getParam(call, ['imagem', 'logo', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 58. {{Artigo bom}} / {{Bom artigo}} / {{Good article}}
  if (['artigo bom', 'bom artigo', 'good article'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const texto = getParam(call, ['texto', '2'], 'Este artigo cumpriu os critérios editoriais de Artigo Bom pela qualidade de suas fontes e redação.');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-good not-prose my-4 rounded-lg border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/75 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-950 dark:text-emerald-100 font-sans flex items-center gap-3" role="note" data-template="Artigo bom">
        <span class="shrink-0 w-7 h-7 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-emerald-900/40 flex items-center justify-center text-emerald-600 dark:text-emerald-300 font-bold" aria-hidden="true">✦</span>
        <div><strong>Artigo Bom${data ? ` (${escapeTemplateHtml(data)})` : ''}:</strong> ${escapeTemplateHtml(texto)}</div>
      </div>`
    );
  }

  // 59. {{Escopo global}} / {{Globalizar}}
  if (['escopo global', 'globalizar', 'globalize', 'visão mundial', 'visao mundial'].includes(normalizedKey)) {
    const regiao = getParam(call, ['região', 'regiao', 'region', '1'], 'específica');
    const data = getParam(call, ['data', 'date', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const motivoHtml = motivo ? ` ${escapeTemplateHtml(motivo)}` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Escopo global">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">🌐</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Perspectiva geográfica limitada (${escapeTemplateHtml(regiao)})${dataNote}</strong>
          <span>Os exemplos e dados deste verbete refletem principalmente uma visão regional e podem ser ampliados para escopo mundial.${motivoHtml}</span>
        </div>
      </div>`
    );
  }

  // 60. {{Fonte primária}} / {{Primary sources}}
  if (['fonte primária', 'fonte primaria', 'fontes primárias', 'fontes primarias', 'primary sources'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const assunto = getParam(call, ['assunto', 'seção', 'secao', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const assuntoNote = assunto ? ` Seção: <strong>${escapeTemplateHtml(assunto)}</strong>.` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Fonte primária">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">☷</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Dependência de fontes primárias${dataNote}</strong>
          <span>Este artigo apoia-se majoritariamente em fontes primárias. Adicione análises secundárias independentes e revisadas por terceiros.${assuntoNote}</span>
        </div>
      </div>`
    );
  }

  // 61. {{Traduzido de}} / {{Translated page}}
  if (['traduzido de', 'tradução de', 'traducao de', 'translated page'].includes(normalizedKey)) {
    const langCode = getParam(call, ['1', 'idioma', 'lang'], '');
    const originTitle = getParam(call, ['2', 'artigo', 'title'], '');
    const versao = getParam(call, ['versao', 'versão', 'data', 'version'], '');
    if (!langCode || !originTitle) {
      const missing = [!langCode ? '1' : '', !originTitle ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Traduzido de', missing);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-3" data-template="Traduzido de">${buildMissingParamHtml('{{Traduzido de}}: informe idioma e artigo original', missing, 'missing_required_param', 'Use {{Traduzido de|en|Article}}', diagId, true)}</div>`
      );
    }
    const safeLang = encodeURIComponent(langCode.toLowerCase());
    const safeUrl = `https://${safeLang}.wikipedia.org/wiki/${encodeURIComponent(originTitle.replace(/\s+/g, '_'))}`;
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-translated not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 font-sans flex items-center gap-2.5" role="note" data-template="Traduzido de">
        <span class="font-mono font-bold text-indigo-700 dark:text-indigo-300" aria-hidden="true">⇄</span>
        <span>Conteúdo inicialmente traduzido de <a href="${escapeHtmlAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-semibold">${escapeTemplateHtml(originTitle)}</a> (<span class="font-mono uppercase">${escapeTemplateHtml(langCode)}</span>${versao ? ` · ${escapeTemplateHtml(versao)}` : ''}).</span>
      </div>`
    );
  }

  // 62. {{Anexo}} / {{Ver anexo}}
  if (['anexo', 'ver anexo', 'appendix'].includes(normalizedKey)) {
    const targets = call.positional.map(t => t.trim()).filter(Boolean);
    if (targets.length === 0) {
      const diagId = registerMissingRequired?.('Anexo', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote my-2" data-template="Anexo">${buildMissingParamHtml('{{Anexo}}: parâmetro obrigatório ausente (1)', ['1'], 'missing_required_param', 'Use {{Anexo|Anexo:Lista}}', diagId, true)}</div>`
      );
    }
    const linksHtml = targets
      .map(t => `<a href="#/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(t)}</a>`)
      .join(', ');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Anexo">
        ↳ Ver lista detalhada em: ${linksHtml}
      </div>`
    );
  }

  // 63. {{Cronologia}} / {{Timeline}}
  if (['cronologia', 'timeline', 'linha do tempo'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Linha do Tempo');
    const items: string[] = [];
    for (let idx = 1; idx <= 10; idx++) {
      const item = getParam(call, [`item${idx}`, `${idx}`], '');
      if (item) items.push(item);
    }
    if (items.length === 0) {
      const diagId = registerMissingRequired?.('Cronologia', ['item1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-4" data-template="Cronologia">${buildMissingParamHtml('{{Cronologia}}: informe ao menos item1=...', ['item1'], 'missing_required_param', 'Informe item1=... em {{Cronologia}}', diagId, true)}</div>`
      );
    }
    const listHtml = items
      .map(
        it =>
          `<li class="relative pl-4 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs text-slate-700 dark:text-slate-300"><span class="absolute left-0 top-2.5 w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true"></span>${escapeTemplateHtml(it)}</li>`
      )
      .join('');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-timeline not-prose my-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900/70 p-4 font-sans" data-template="Cronologia">
        <div class="font-bold text-xs text-slate-900 dark:text-slate-100 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">${escapeTemplateHtml(titulo)}</div>
        <ol class="m-0 p-0 list-none">${listHtml}</ol>
      </div>`
    );
  }

  // 64. {{Galeria}} / {{Gallery}}
  if (['galeria', 'gallery', 'galeria de imagens'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], '');
    const cards: Array<{ src: string; caption: string }> = [];
    for (let idx = 1; idx <= 8; idx++) {
      const src = sanitizeImageSrc(getParam(call, [`img${idx}`, `imagem${idx}`], ''));
      const caption = getParam(call, [`leg${idx}`, `legenda${idx}`, `caption${idx}`], '');
      if (src) cards.push({ src, caption });
    }
    if (cards.length === 0) {
      const diagId = registerMissingRequired?.('Galeria', ['img1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-4" data-template="Galeria">${buildMissingParamHtml('{{Galeria}}: informe ao menos img1=https://...', ['img1'], 'missing_required_param', 'Use {{Galeria|img1=https://...|leg1=Descrição}}', diagId, true)}</div>`
      );
    }
    const gridHtml = cards
      .map(
        c =>
          `<figure class="m-0 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-2 flex flex-col items-center gap-1.5"><img src="${c.src}" alt="${escapeHtmlAttr(c.caption || 'Imagem da galeria')}" class="max-h-36 w-auto object-contain rounded" />${c.caption ? `<figcaption class="text-[11px] text-slate-600 dark:text-slate-400 text-center">${escapeTemplateHtml(c.caption)}</figcaption>` : ''}</figure>`
      )
      .join('');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-gallery not-prose my-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 font-sans" data-template="Galeria">
        ${titulo ? `<div class="text-xs font-bold text-slate-800 dark:text-slate-200 mb-2.5">${escapeTemplateHtml(titulo)}</div>` : ''}
        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">${gridHtml}</div>
      </div>`
    );
  }

  // 65. {{Imagem dupla}} / {{Multiple image}}
  if (['imagem dupla', 'multiple image', 'double image'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], '');
    const img1 = sanitizeImageSrc(getParam(call, ['img1', 'imagem1', 'image1'], ''));
    const img2 = sanitizeImageSrc(getParam(call, ['img2', 'imagem2', 'image2'], ''));
    const leg1 = getParam(call, ['leg1', 'legenda1', 'caption1'], '');
    const leg2 = getParam(call, ['leg2', 'legenda2', 'caption2'], '');
    if (!img1 || !img2) {
      const missing = [!img1 ? 'img1' : '', !img2 ? 'img2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Imagem dupla', missing);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-4" data-template="Imagem dupla">${buildMissingParamHtml('{{Imagem dupla}}: informe img1 e img2 válidos', missing, 'missing_required_param', 'Use {{Imagem dupla|img1=https://...|img2=https://...}}', diagId, true)}</div>`
      );
    }
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-double-image not-prose my-5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900/70 p-3.5 font-sans max-w-2xl" data-template="Imagem dupla">
        ${titulo ? `<div class="text-xs font-bold text-slate-800 dark:text-slate-200 mb-2 text-center">${escapeTemplateHtml(titulo)}</div>` : ''}
        <div class="grid grid-cols-2 gap-3">
          <figure class="m-0 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-2 flex flex-col items-center gap-1"><img src="${img1}" alt="${escapeHtmlAttr(leg1 || 'Imagem 1')}" class="max-h-40 w-auto object-contain rounded" />${leg1 ? `<figcaption class="text-[11px] text-slate-600 dark:text-slate-400 text-center">${escapeTemplateHtml(leg1)}</figcaption>` : ''}</figure>
          <figure class="m-0 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-2 flex flex-col items-center gap-1"><img src="${img2}" alt="${escapeHtmlAttr(leg2 || 'Imagem 2')}" class="max-h-40 w-auto object-contain rounded" />${leg2 ? `<figcaption class="text-[11px] text-slate-600 dark:text-slate-400 text-center">${escapeTemplateHtml(leg2)}</figcaption>` : ''}</figure>
        </div>
      </div>`
    );
  }

  // 66. {{Voto}} / {{Apoio}} / {{Contra}} / {{Neutro}}
  if (['voto', 'apoio', 'contra', 'neutro'].includes(normalizedKey)) {
    const defaultPos = ['apoio', 'contra', 'neutro'].includes(normalizedKey) ? normalizedKey : 'apoio';
    const posRaw = getParam(call, ['1', 'posição', 'posicao', 'tipo'], defaultPos).toLowerCase();
    const comentario = getParam(call, ['2', 'comentário', 'comentario', 'texto'], '');
    let label = 'Apoio';
    let symbol = '✓';
    let tone = 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200';
    if (['contra', 'oppose', 'nao'].includes(posRaw)) {
      label = 'Contra';
      symbol = '✕';
      tone = 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200';
    } else if (['neutro', 'neutral', 'abstenção', 'abstencao'].includes(posRaw)) {
      label = 'Neutro';
      symbol = '●';
      tone = 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200';
    } else if (['comentario', 'comentário', 'comment'].includes(posRaw)) {
      label = 'Comentário';
      symbol = '💬';
      tone = 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200';
    }
    return `<span class="wiki-template-vote inline-flex items-center gap-1.5 text-xs font-sans" data-template="Voto"><span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold ${tone}"><span aria-hidden="true">${symbol}</span>${label}</span>${comentario ? `<span class="text-slate-700 dark:text-slate-300">${escapeTemplateHtml(comentario)}</span>` : ''}</span>`;
  }

  // 67. {{Etiqueta}} / {{Badge}} / {{Tag}} / {{Marcador}}
  if (['etiqueta', 'badge', 'tag', 'marcador'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'label'], '');
    const tipo = getParam(call, ['tipo', 'type', '2'], 'info').toLowerCase();
    if (!texto) {
      const diagId = registerMissingRequired?.('Etiqueta', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Etiqueta}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Etiqueta|Estável|ok}}', diagId, true);
      }
      return '';
    }
    let tone = 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200';
    if (['ok', 'sucesso', 'success'].includes(tipo)) {
      tone = 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200';
    } else if (['aviso', 'warn', 'warning'].includes(tipo)) {
      tone = 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200';
    } else if (['erro', 'danger', 'error'].includes(tipo)) {
      tone = 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200';
    } else if (['neutro', 'neutral'].includes(tipo)) {
      tone = 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
    }
    return `<span class="wiki-template-badge inline-flex items-center px-1.5 py-0.5 rounded border text-[11px] font-mono font-semibold ${tone}" data-template="Etiqueta">${escapeTemplateHtml(texto)}</span>`;
  }

  // 68. {{Áudio}} / {{Audio}} / {{Som}}
  if (['áudio', 'audio', 'som', 'pronúncia', 'pronuncia'].includes(normalizedKey)) {
    const srcRaw = getParam(call, ['1', 'arquivo', 'url'], '');
    const label = getParam(call, ['2', 'rótulo', 'rotulo', 'label'], 'Ouvir áudio');
    if (!srcRaw) {
      const diagId = registerMissingRequired?.('Áudio', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Áudio}}: arquivo ou URL ausente', ['1'], 'missing_required_param', 'Use {{Áudio|https://...|Ouvir pronúncia}}', diagId, true);
      }
      return '';
    }
    const isUrl = /^https?:\/\//i.test(srcRaw);
    return isUrl
      ? `<a href="${escapeHtmlAttr(srcRaw)}" target="_blank" rel="noopener noreferrer" class="wiki-template-audio inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-sans text-blue-700 dark:text-blue-400 hover:underline" data-template="Áudio"><span aria-hidden="true">🔊</span><span>${escapeTemplateHtml(label)}</span></a>`
      : `<span class="wiki-template-audio inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Áudio"><span aria-hidden="true">🔊</span><span>${escapeTemplateHtml(label)} (${escapeTemplateHtml(srcRaw)})</span></span>`;
  }

  // 69. {{IPA}} / {{AFI}} / {{Pronúncia IPA}}
  if (['ipa', 'afi', 'pronúncia ipa', 'pronuncia ipa'].includes(normalizedKey)) {
    const ipaText = getParam(call, ['1', 'transcrição', 'transcricao'], '');
    const lang = getParam(call, ['lang', 'idioma', '2'], '');
    if (!ipaText) {
      const diagId = registerMissingRequired?.('IPA', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{IPA}}: transcrição ausente', ['1'], 'missing_required_param', 'Use {{IPA|ˈwiki|pt}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-ipa font-mono text-xs px-1 py-0.5 rounded bg-slate-100/80 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200" title="${lang ? `Pronúncia AFI (${escapeHtmlAttr(lang)})` : 'Alfabeto Fonético Internacional (IPA)'}" data-template="IPA">${lang ? `<span class="text-[10px] text-slate-500 mr-1">${escapeTemplateHtml(lang)}:</span>` : ''}/${escapeTemplateHtml(ipaText.replace(/^[/[\]]+|[/[\]]+$/g, ''))}/</span>`;
  }

  // 70. {{Moeda}} / {{Preço}} / {{Currency}}
  if (['moeda', 'preço', 'preco', 'currency'].includes(normalizedKey)) {
    const amountRaw = getParam(call, ['1', 'valor'], '');
    const codeRaw = getParam(call, ['2', 'moeda', 'code'], 'BRL').toUpperCase();
    if (!amountRaw) {
      const diagId = registerMissingRequired?.('Moeda', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Moeda}}: valor ausente', ['1'], 'missing_required_param', 'Use {{Moeda|1500|BRL}}', diagId, true);
      }
      return '';
    }
    const symbols: Record<string, string> = { BRL: 'R$', USD: 'US$', EUR: '€', GBP: '£', JPY: '¥', BTC: '₿' };
    const sym = symbols[codeRaw] || codeRaw;
    return `<span class="wiki-template-currency whitespace-nowrap font-sans font-medium text-slate-900 dark:text-slate-100" data-template="Moeda" title="Moeda: ${escapeHtmlAttr(codeRaw)}">${escapeTemplateHtml(sym)} ${escapeTemplateHtml(amountRaw)}</span>`;
  }

  // 71. {{Barra de progresso}} / {{Progresso}} / {{Progress bar}}
  if (['barra de progresso', 'progresso', 'progress bar'].includes(normalizedKey)) {
    const rawPct = Number(getParam(call, ['1', 'percentual', 'value'], '0').replace('%', '').trim());
    const pct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0;
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Progresso');
    const cor = getParam(call, ['cor', 'color'], 'emerald').toLowerCase();
    let barColor = 'bg-emerald-600 dark:bg-emerald-500';
    if (cor === 'blue') barColor = 'bg-blue-600 dark:bg-blue-500';
    else if (cor === 'amber') barColor = 'bg-amber-500 dark:bg-amber-400';
    else if (cor === 'rose') barColor = 'bg-rose-600 dark:bg-rose-500';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-progress not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900/70 p-3 font-sans max-w-md" data-template="Barra de progresso">
        <div class="flex items-center justify-between text-xs mb-1.5">
          <span class="font-semibold text-slate-800 dark:text-slate-200">${escapeTemplateHtml(titulo)}</span>
          <span class="font-mono font-bold text-slate-700 dark:text-slate-300">${pct}%</span>
        </div>
        <div class="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full ${barColor}" style="width: ${pct}%"></div>
        </div>
      </div>`
    );
  }

  // 72. {{Matemática}} / {{Math}} / {{Fórmula}}
  if (['matemática', 'matematica', 'math', 'fórmula', 'formula'].includes(normalizedKey)) {
    const rawSegments = splitTopLevelPipes(call.rawBody).slice(1);
    const explicitNamed = getParam(call, ['expressão', 'expressao', 'expr'], '');
    const rawFirst = (rawSegments[0] || '').replace(/^1\s*=/, '').trim();
    const expr = explicitNamed || getParam(call, ['1'], '') || rawFirst;
    if (!expr) {
      const diagId = registerMissingRequired?.('Matemática', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Matemática}}: expressão ausente', ['1'], 'missing_required_param', 'Use {{Matemática|E = mc²}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-math font-serif italic px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100" data-template="Matemática">${escapeTemplateHtml(expr)}</span>`;
  }

  // 73. {{Código}} / {{Code}}
  if (['código', 'codigo', 'code', 'inline code'].includes(normalizedKey)) {
    const rawSegments = splitTopLevelPipes(call.rawBody).slice(1);
    const explicitNamed = getParam(call, ['código', 'codigo', 'code'], '');
    const rawFirst = (rawSegments[0] || '').replace(/^1\s*=/, '').trim();
    const snippet = explicitNamed || getParam(call, ['1'], '') || rawFirst;
    const lang = getParam(call, ['lang', 'linguagem', '2'], '') || (rawSegments[1] && !rawSegments[1].includes('=') ? rawSegments[1].trim() : '');
    if (!snippet) {
      const diagId = registerMissingRequired?.('Código', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Código}}: trecho ausente', ['1'], 'missing_required_param', 'Use {{Código|npm run build}}', diagId, true);
      }
      return '';
    }
    return `<code class="wiki-template-code font-mono text-xs px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100" ${lang ? `title="Linguagem: ${escapeHtmlAttr(lang)}"` : ''} data-template="Código">${escapeTemplateHtml(snippet)}</code>`;
  }

  // 74. {{ISBN}}
  if (normalizedKey === 'isbn') {
    const isbn = getParam(call, ['1', 'isbn', 'código', 'codigo'], '');
    if (!isbn) {
      const diagId = registerMissingRequired?.('ISBN', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{ISBN}}: código ausente', ['1'], 'missing_required_param', 'Use {{ISBN|978-85-359-0277-8}}', diagId, true);
      }
      return '';
    }
    const cleanIsbn = isbn.replace(/[^0-9Xx]/g, '');
    const href = `https://openlibrary.org/isbn/${encodeURIComponent(cleanIsbn || isbn)}`;
    return `<span class="wiki-template-isbn font-mono text-xs whitespace-nowrap" data-template="ISBN">ISBN <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(isbn)}</a></span>`;
  }

  // 75. {{DOI}}
  if (normalizedKey === 'doi') {
    const doi = getParam(call, ['1', 'doi', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'title', '2'], '');
    if (!doi) {
      const diagId = registerMissingRequired?.('DOI', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{DOI}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{DOI|10.1000/182}}', diagId, true);
      }
      return '';
    }
    const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, '').trim();
    const href = `https://doi.org/${encodeURIComponent(cleanDoi).replace(/%2F/g, '/')}`;
    return `<span class="wiki-template-doi font-mono text-xs whitespace-nowrap" data-template="DOI">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}doi:<a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanDoi)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 76. {{Múltiplos problemas}} / {{Multiple issues}}
  if (['múltiplos problemas', 'multiplos problemas', 'multiple issues', 'vários problemas', 'varios problemas', 'problemas múltiplos', 'problemas multiplos'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date'], '');
    const issues: string[] = [];
    const isTruthy = (val: string) => ['sim', 'yes', '1', 'true', 's'].includes(val.trim().toLowerCase());
    if (isTruthy(getParam(call, ['fontes', 'sem fontes', 'refimprove', 'unreferenced'], ''))) {
      issues.push('Carece de fontes ou referências verificáveis independentes.');
    }
    if (isTruthy(getParam(call, ['wikificar', 'wikificação', 'wikificacao', 'wikify'], ''))) {
      issues.push('Necessita de wikificação e padronização de seções.');
    }
    if (isTruthy(getParam(call, ['atualizar', 'desatualizado', 'update'], ''))) {
      issues.push('Contém informações que podem estar desatualizadas.');
    }
    if (isTruthy(getParam(call, ['parcial', 'npov', 'pov'], ''))) {
      issues.push('A imparcialidade (ponto de vista neutro) requer revisão.');
    }
    if (isTruthy(getParam(call, ['esboço', 'esboco', 'stub'], ''))) {
      issues.push('Ainda é um esboço introdutório que pode ser expandido.');
    }
    for (let idx = 1; idx <= 5; idx++) {
      const extra = getParam(call, [`problema${idx}`, `issue${idx}`, `${idx}`], '');
      if (extra) issues.push(escapeTemplateHtml(extra));
    }
    if (issues.length === 0) {
      issues.push('Este artigo apresenta múltiplos pontos de melhoria editorial.');
    }
    const listHtml = issues.map(item => `<li class="py-0.5 leading-relaxed">${item}</li>`).join('');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox wiki-template-multiple-issues not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Múltiplos problemas">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">☰</span>
        <div class="min-w-0 flex-1">
          <strong class="block font-bold mb-1">Este artigo possui múltiplos problemas editoriais${dataNote}:</strong>
          <ul class="m-0 pl-4 list-disc space-y-0.5">${listHtml}</ul>
        </div>
      </div>`
    );
  }

  // 77. {{Sem contexto}} / {{Ctx}} / {{Context}}
  if (['sem contexto', 'ctx', 'context', 'contextualizar'].includes(normalizedKey)) {
    const area = getParam(call, ['área', 'area', 'assunto', 'topic', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const areaNote = area ? ` na área de <strong>${escapeTemplateHtml(area)}</strong>` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Sem contexto">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">§</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Este artigo carece de contexto introdutório${dataNote}</strong>
          <span>A seção inicial não explica de forma clara a definição e relevância do tema${areaNote} para leitores não familiarizados.</span>
        </div>
      </div>`
    );
  }

  // 78. {{Autobiografia}} / {{Conflito de interesses}} / {{COI}}
  if (['autobiografia', 'conflito de interesses', 'coi', 'autopromoção', 'autopromocao'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', 'reason', '1'], 'Um dos principais colaboradores deste verbete pode possuir vínculo pessoal ou institucional com o tema.');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Autobiografia">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⚑</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Possível conflito de interesses ou autobiografia${dataNote}</strong>
          <span>${escapeTemplateHtml(motivo)}</span>
        </div>
      </div>`
    );
  }

  // 79. {{Sem imagem}} / {{Pedido de imagem}} / {{Image requested}}
  if (['sem imagem', 'pedido de imagem', 'image requested', 'ilustrar'].includes(normalizedKey)) {
    const tema = getParam(call, ['tema', 'assunto', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const temaNote = tema ? ` Sugestão visual: <strong>${escapeTemplateHtml(tema)}</strong>.` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Sem imagem">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">▣</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Pedido de fotografia ou ilustração livre${dataNote}</strong>
          <span>Editores são convidados a enviar mídia compatível para ilustrar este verbete.${temaNote}</span>
        </div>
      </div>`
    );
  }

  // 80. {{Violação de direitos autorais}} / {{VDA}} / {{Copyvio}}
  if (['violação de direitos autorais', 'violacao de direitos autorais', 'vda', 'copyvio', 'direitos autorais'].includes(normalizedKey)) {
    const url = getParam(call, ['url', 'fonte', 'source', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const safeUrl = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const urlNote = safeUrl
      ? ` Fonte sob análise: <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium break-all">${escapeTemplateHtml(url)}</a>.`
      : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Violação de direitos autorais">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold text-rose-700 dark:text-rose-300" aria-hidden="true">©</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Suspeita de violação de direitos autorais${dataNote}</strong>
          <span>O conteúdo desta página encontra-se em revisão de licenciamento e não deve ser republicado sem atribuição ou reescrita original.${urlNote}</span>
        </div>
      </div>`
    );
  }

  // 81. {{Outro significado}} / {{For}} / {{Outros significados}}
  if (['outro significado', 'for', 'outros significados', 'outras pessoas', 'hatnote'].includes(normalizedKey)) {
    const uso = getParam(call, ['1', 'uso', 'significado'], '');
    const destino = getParam(call, ['2', 'destino', 'artigo'], '');
    if (!uso || !destino) {
      const missing = [!uso ? '1' : '', !destino ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Outro significado', missing);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote my-2" data-template="Outro significado">${buildMissingParamHtml('{{Outro significado}}: informe significado e artigo de destino', missing, 'missing_required_param', 'Use {{Outro significado|a cidade|São Paulo}}', diagId, true)}</div>`
      );
    }
    const href = `#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}`;
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Outro significado">
        ↳ Para ${escapeTemplateHtml(uso)}, veja <a href="${href}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a>.
      </div>`
    );
  }

  // 82. {{Sucessão}} / {{Caixa de sucessão}} / {{Succession box}}
  if (['sucessão', 'sucessao', 'caixa de sucessão', 'caixa de sucessao', 'succession box', 'start box'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'cargo'], '');
    const anos = getParam(call, ['anos', 'período', 'periodo', 'years'], '');
    const antes = getParam(call, ['antes', 'before', 'antecessor'], '—');
    const depois = getParam(call, ['depois', 'after', 'sucessor'], '—');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Sucessão', missingParams) : undefined;
    const titulo = rawTitulo || 'Cargo / Título';
    const missingWarn =
      missingParams.length > 0 && highlightDiagnostics
        ? `<div class="px-3 py-1.5 border-t border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30">${buildMissingParamHtml('Parâmetro ausente em {{Sucessão}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Sucessão}}', diagId, true)}</div>`
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-succession not-prose my-5 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden font-sans text-xs" role="navigation" aria-label="Caixa de sucessão" data-template="Sucessão">
        <table class="w-full border-collapse text-center">
          <tbody>
            <tr class="divide-x divide-slate-200 dark:divide-slate-700">
              <td class="w-1/3 p-3 bg-slate-50/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 align-middle">
                <div class="text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">Precedido por</div>
                <div class="font-medium">${escapeTemplateHtml(antes)}</div>
              </td>
              <td class="w-1/3 p-3 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 align-middle">
                <div class="font-bold">${escapeTemplateHtml(titulo)}</div>
                ${anos ? `<div class="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">${escapeTemplateHtml(anos)}</div>` : ''}
              </td>
              <td class="w-1/3 p-3 bg-slate-50/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 align-middle">
                <div class="text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">Sucedido por</div>
                <div class="font-medium">${escapeTemplateHtml(depois)}</div>
              </td>
            </tr>
          </tbody>
        </table>
        ${missingWarn}
      </div>`
    );
  }

  // 83. {{Ligação interlinguística}} / {{Ill}} / {{Interwiki}}
  if (['ligação interlinguística', 'ligacao interlinguistica', 'ill', 'interwiki', 'link-en', 'interlinguística', 'interlinguistica'].includes(normalizedKey)) {
    const localTitle = getParam(call, ['1', 'artigo', 'pt'], '');
    const langCode = getParam(call, ['2', 'idioma', 'lang'], 'en').toLowerCase();
    const foreignTitle = getParam(call, ['3', 'estrangeiro', 'foreign'], localTitle);
    if (!localTitle) {
      const diagId = registerMissingRequired?.('Ligação interlinguística', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Ligação interlinguística}}: artigo local ausente', ['1'], 'missing_required_param', 'Use {{Ill|Artigo local|en|Foreign title}}', diagId, true);
      }
      return '';
    }
    const localHref = `#/wiki/${encodeURIComponent(localTitle.replace(/\s+/g, '_'))}`;
    const safeLang = encodeURIComponent(langCode || 'en');
    const foreignUrl = `https://${safeLang}.wikipedia.org/wiki/${encodeURIComponent((foreignTitle || localTitle).replace(/\s+/g, '_'))}`;
    return `<span class="wiki-template-ill inline-flex items-baseline gap-0.5" data-template="Ligação interlinguística"><a href="${localHref}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(localTitle)}</a><sup class="font-mono text-[10px] text-slate-500 dark:text-slate-400">[<a href="${escapeHtmlAttr(foreignUrl)}" target="_blank" rel="noopener noreferrer" class="hover:underline text-slate-600 dark:text-slate-300" title="Ver na Wikipédia (${escapeHtmlAttr(langCode)}): ${escapeHtmlAttr(foreignTitle || localTitle)}">${escapeTemplateHtml(langCode || 'en')}</a>]</sup></span>`;
  }

  // 84. {{Menu lateral}} / {{Sidebar}} / {{Caixa lateral}}
  if (['menu lateral', 'sidebar', 'caixa lateral', 'série', 'serie'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'cabeçalho', 'cabecalho'], '');
    const subtitulo = getParam(call, ['subtítulo', 'subtitulo', 'subtitle'], '');
    const safeImg = sanitizeImageSrc(getParam(call, ['imagem', 'image'], ''));
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Menu lateral', missingParams) : undefined;
    const titulo = rawTitulo || 'Série de Artigos';
    const sections: Array<{ heading: string; list: string }> = [];
    for (let idx = 1; idx <= 6; idx++) {
      const heading = getParam(call, [`tópico${idx}`, `topico${idx}`, `grupo${idx}`, `heading${idx}`], '');
      const list = getParam(call, [`lista${idx}`, `list${idx}`, `conteúdo${idx}`, `conteudo${idx}`], '');
      if (heading || list) {
        sections.push({ heading: heading || `Tópico ${idx}`, list });
      }
    }
    const sectionsHtml = sections
      .map(
        s =>
          `<div class="border-t border-slate-200 dark:border-slate-800 pt-2 mt-2">
            <div class="font-semibold text-[11px] text-slate-700 dark:text-slate-200 mb-1">${escapeTemplateHtml(s.heading)}</div>
            <div class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">${escapeTemplateHtml(s.list)}</div>
          </div>`
      )
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Menu lateral}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Menu lateral}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-sidebar ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} float-right clear-right ml-6 mb-4 w-64 md:w-72 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/85 dark:bg-slate-900/80 p-3.5 font-sans text-xs shadow-xs" role="navigation" aria-label="${escapeHtmlAttr(titulo)}" data-template="Menu lateral">
        <div class="text-center pb-2 border-b border-slate-200 dark:border-slate-800">
          <div class="text-[11px] font-medium text-slate-500 dark:text-slate-400">Parte de uma série sobre</div>
          <div class="font-bold text-sm text-slate-900 dark:text-slate-100 mt-0.5">${escapeTemplateHtml(titulo)}</div>
          ${subtitulo ? `<div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${escapeTemplateHtml(subtitulo)}</div>` : ''}
          ${missingWarnHtml}
        </div>
        ${safeImg ? `<div class="my-2.5 flex justify-center"><img src="${safeImg}" alt="${escapeHtmlAttr(titulo)}" class="max-h-24 w-auto object-contain rounded" /></div>` : ''}
        ${sectionsHtml}
      </aside>`
    );
  }

  // 85. {{Infocaixa político}} / {{Info/Político}}
  if (['infocaixa político', 'infocaixa politico', 'info/político', 'info/politico', 'infocaixa presidente', 'info/governante'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa político', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const cargo = getParam(call, ['cargo', 'título_cargo', 'office'], '');
    const rows = [
      { label: 'Mandato', value: getParam(call, ['mandato', 'período', 'periodo', 'term'], '') },
      { label: 'Antecessor(a)', value: getParam(call, ['antecessor', 'predecessor'], '') },
      { label: 'Sucessor(a)', value: getParam(call, ['sucessor', 'successor'], '') },
      { label: 'Partido', value: getParam(call, ['partido', 'party'], '') },
      { label: 'Nascimento', value: getParam(call, ['nascimento', 'data_nascimento', 'birth_date'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa político}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa político}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa político',
      title: nome,
      subtitle: cargo || 'Autoridade Pública',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 86. {{Infocaixa cientista}} / {{Info/Cientista}}
  if (['infocaixa cientista', 'info/cientista', 'info/acadêmico', 'info/academico', 'cientista'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa cientista', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Nascimento', value: getParam(call, ['nascimento', 'birth_date'], '') },
      { label: 'Nacionalidade', value: getParam(call, ['nacionalidade', 'nationality'], '') },
      { label: 'Campo', value: getParam(call, ['campo', 'área', 'area', 'fields'], '') },
      { label: 'Instituições', value: getParam(call, ['instituição', 'instituicao', 'workplaces'], '') },
      { label: 'Tese', value: getParam(call, ['tese', 'thesis_title'], '') },
      { label: 'Prêmios', value: getParam(call, ['prêmios', 'premios', 'awards'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa cientista}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa cientista}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa cientista',
      title: nome,
      subtitle: 'Pesquisador / Cientista',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 87. {{Infocaixa clube de futebol}} / {{Info/Clube de futebol}}
  if (['infocaixa clube de futebol', 'info/clube de futebol', 'infocaixa futebol', 'info/time'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa clube de futebol', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const alcunha = getParam(call, ['alcunha', 'apelido', 'nickname'], '');
    const rows = [
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded'], '') },
      { label: 'Estádio', value: getParam(call, ['estádio', 'estadio', 'ground'], '') },
      { label: 'Capacidade', value: getParam(call, ['capacidade', 'capacity'], '') },
      { label: 'Liga', value: getParam(call, ['liga', 'competição', 'competicao', 'league'], '') },
      { label: 'Treinador', value: getParam(call, ['técnico', 'tecnico', 'treinador', 'manager'], '') },
      { label: 'Presidente', value: getParam(call, ['presidente', 'chairman'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa clube de futebol}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa clube de futebol}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa clube de futebol',
      title: nome,
      subtitle: alcunha || 'Clube de Futebol',
      imageSrc: getParam(call, ['imagem', 'escudo', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 88. {{Infocaixa série de televisão}} / {{Info/Série de televisão}}
  if (['infocaixa série de televisão', 'infocaixa serie de televisao', 'info/série de televisão', 'info/serie de televisao', 'info/série', 'info/serie', 'infocaixa série', 'infocaixa serie'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa série de televisão', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const rows = [
      { label: 'Criação', value: getParam(call, ['criador', 'creator'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Elenco', value: getParam(call, ['elenco', 'starring'], '') },
      { label: 'Temporadas', value: getParam(call, ['temporadas', 'num_seasons'], '') },
      { label: 'Episódios', value: getParam(call, ['episódios', 'episodios', 'num_episodes'], '') },
      { label: 'Emissora', value: getParam(call, ['emissora', 'network'], '') },
      { label: 'Exibição', value: getParam(call, ['transmissão', 'transmissao', 'exibição', 'exibicao'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa série de televisão}}: título', missingParams, 'missing_required_param', 'Informe título=... em {{Infocaixa série de televisão}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa série de televisão',
      title: titulo,
      subtitle: 'Série de Televisão',
      imageSrc: getParam(call, ['imagem', 'poster', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 89. {{Infocaixa elemento químico}} / {{Info/Elemento químico}}
  if (['infocaixa elemento químico', 'infocaixa elemento quimico', 'info/elemento químico', 'info/elemento quimico', 'info/elemento', 'elemento químico', 'elemento quimico'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const rawSimbolo = getParam(call, ['símbolo', 'simbolo', 'symbol', '2'], '');
    const rawNumero = getParam(call, ['número', 'numero', 'number', 'z', '3'], '');
    const missingParams = [!rawNome ? 'nome' : '', !rawSimbolo ? 'símbolo' : '', !rawNumero ? 'número' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa elemento químico', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const simbolo = rawSimbolo || '?';
    const numero = rawNumero || '—';
    const rows = [
      { label: 'Número atômico', value: numero },
      { label: 'Símbolo', value: simbolo },
      { label: 'Massa atômica', value: getParam(call, ['massa', 'atomic_mass'], '') },
      { label: 'Grupo', value: getParam(call, ['grupo', 'group'], '') },
      { label: 'Período', value: getParam(call, ['período', 'periodo', 'period'], '') },
      { label: 'Série química', value: getParam(call, ['categoria', 'série', 'serie', 'series'], '') },
      { label: 'Estado (CNTP)', value: getParam(call, ['estado', 'phase'], '') },
    ].filter(r => r.value);
    const rowsHtml = rows
      .map(
        r =>
          `<tr class="border-b border-slate-100 dark:border-slate-800/70 last:border-0"><th class="text-left font-semibold py-1.5 pr-2 align-top text-slate-700 dark:text-slate-300 w-2/5">${escapeTemplateHtml(r.label)}</th><td class="py-1.5 text-slate-600 dark:text-slate-400 break-words tabular-nums">${escapeTemplateHtml(r.value)}</td></tr>`
      )
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Infocaixa elemento químico}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe nome, símbolo e número atômico', diagId, false)
        : '';
    return compactHtmlBlock(
      `<aside class="wiki-template infobox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} float-right clear-right ml-6 mb-4 w-72 md:w-80 border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 rounded-lg p-4 text-sm shadow-xs font-sans" data-template="Infocaixa elemento químico">
        <div class="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-200 dark:border-slate-800">
          <div class="min-w-0">
            <div class="font-bold text-base text-slate-900 dark:text-slate-100 truncate">${escapeTemplateHtml(nome)}</div>
            <div class="text-xs text-slate-500 dark:text-slate-400">Elemento químico</div>
          </div>
          <div class="shrink-0 w-12 h-12 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex flex-col items-center justify-center leading-none">
            <span class="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">${escapeTemplateHtml(numero)}</span>
            <span class="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">${escapeTemplateHtml(simbolo)}</span>
          </div>
        </div>
        ${missingWarnHtml}
        <table class="w-full text-xs border-collapse">${rowsHtml}</table>
      </aside>`
    );
  }

  // 90. {{Infocaixa canção}} / {{Info/Canção}}
  if (['infocaixa canção', 'infocaixa cancao', 'info/canção', 'info/cancao', 'infocaixa música', 'infocaixa musica', 'info/single'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa canção', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Artista', value: getParam(call, ['artista', 'artist'], '') },
      { label: 'Álbum', value: getParam(call, ['álbum', 'album'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'released'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Duração', value: getParam(call, ['duração', 'duracao', 'length'], '') },
      { label: 'Compositor', value: getParam(call, ['compositor', 'writer'], '') },
      { label: 'Gravadora', value: getParam(call, ['gravadora', 'label'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa canção}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa canção}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa canção',
      title: nome,
      subtitle: 'Canção / Single',
      imageSrc: getParam(call, ['imagem', 'capa', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 91. {{Sic}}
  if (['sic', 'sic!'].includes(normalizedKey)) {
    const termo = getParam(call, ['1', 'termo'], '');
    const nota = getParam(call, ['nota', 'razão', 'razao', '2'], 'Grafia mantida fielmente conforme a fonte original');
    const sup = `<sup class="wiki-template-sic font-sans text-[10px] text-slate-500 dark:text-slate-400 ml-0.5 select-none" data-template="Sic" title="${escapeHtmlAttr(nota)}">[<i>sic</i>]</sup>`;
    return termo ? `<span>${escapeTemplateHtml(termo)}${sup}</span>` : sup;
  }

  // 92. {{Carece de página}} / {{Page needed}} / {{Pn}}
  if (['carece de página', 'carece de pagina', 'página necessária', 'pagina necessaria', 'page needed', 'pn'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const titleAttr = data ? `Indicação de página ausente marcada em ${escapeHtmlAttr(data)}` : 'Esta citação requer indicação da página exata da obra';
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-slate-500 dark:text-slate-400 ml-0.5 select-none" data-template="Carece de página" title="${titleAttr}">[<i>página necessária</i>]</sup>`;
  }

  // 93. {{Fonte não confiável?}} / {{Unreliable source?}}
  if (['fonte não confiável?', 'fonte nao confiavel?', 'fonte não confiável', 'fonte nao confiavel', 'unreliable source?', 'fonte duvidosa'].includes(normalizedKey)) {
    const razao = getParam(call, ['razão', 'razao', 'reason', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const tipParts = [razao || 'A confiabilidade editorial desta fonte foi questionada', data ? `(${data})` : ''].filter(Boolean);
    return `<sup class="wiki-template-inline noprint font-sans text-[10px] text-amber-700 dark:text-amber-400 ml-0.5 select-none" data-template="Fonte não confiável?" title="${escapeHtmlAttr(tipParts.join(' '))}">[<i>fonte não confiável?</i>]</sup>`;
  }

  // 94. {{Poema}} / {{Poem}}
  if (['poema', 'poem', 'verso', 'estrofe'].includes(normalizedKey)) {
    const texto = getParam(call, ['texto', '1', 'versos'], '');
    const autor = getParam(call, ['autor', 'author', '2'], '');
    const obra = getParam(call, ['obra', 'título', 'titulo', '3'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Poema', ['texto']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-4" data-template="Poema">${buildMissingParamHtml('{{Poema}}: parâmetro obrigatório ausente (texto)', ['texto'], 'missing_required_param', 'Informe texto=... em {{Poema}}', diagId, true)}</div>`
      );
    }
    const verseHtml = escapeTemplateHtml(texto).replace(/\r?\n/g, '<br />');
    const attribution = [autor ? `<strong>${escapeTemplateHtml(autor)}</strong>` : '', obra ? `<em>${escapeTemplateHtml(obra)}</em>` : '']
      .filter(Boolean)
      .join(', ');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-poem my-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-6 py-4 max-w-xl" data-template="Poema">
        <div class="font-serif text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">${verseHtml}</div>
        ${attribution ? `<div class="mt-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs font-sans text-slate-500 dark:text-slate-400">— ${attribution}</div>` : ''}
      </div>`
    );
  }

  // 95. {{Legenda}} / {{Legend}}
  if (['legenda', 'legend', 'cor legenda'].includes(normalizedKey)) {
    const rawColor = getParam(call, ['1', 'cor', 'color'], '');
    const label = getParam(call, ['2', 'texto', 'label'], '');
    if (!rawColor || !label) {
      const missing = [!rawColor ? '1' : '', !label ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Legenda', missing);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Legenda}}: informe cor e descrição', missing, 'missing_required_param', 'Use {{Legenda|#2563eb|Áreas urbanas}}', diagId, true);
      }
      return '';
    }
    const safeColorRegex = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|red|blue|green|yellow|orange|purple|pink|black|white|gray|grey|teal|indigo|cyan|amber|emerald|slate|navy|olive|maroon)$/i;
    const safeColor = safeColorRegex.test(rawColor.trim()) ? rawColor.trim() : '#64748b';
    return `<span class="wiki-template-legend inline-flex items-center gap-1.5 text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Legenda"><span class="inline-block w-3 h-3 rounded-xs border border-slate-400/70 dark:border-slate-600 shrink-0" style="background-color: ${escapeHtmlAttr(safeColor)};" aria-hidden="true"></span><span>${escapeTemplateHtml(label)}</span></span>`;
  }

  // 96. {{Lista horizontal}} / {{Flatlist}} / {{Hlist}}
  if (['lista horizontal', 'flatlist', 'hlist', 'lista em linha'].includes(normalizedKey)) {
    const rawContent = getParam(call, ['1', 'itens', 'lista', 'items'], '');
    if (!rawContent) {
      const diagId = registerMissingRequired?.('Lista horizontal', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-3" data-template="Lista horizontal">${buildMissingParamHtml('{{Lista horizontal}}: informe os itens', ['1'], 'missing_required_param', 'Use {{Lista horizontal|Item 1 · Item 2 · Item 3}}', diagId, true)}</div>`
      );
    }
    const items = rawContent
      .split(/\s*·\s*|\n+|,\s*/)
      .map(s => s.replace(/^\*\s*/, '').trim())
      .filter(Boolean);
    const rendered = items
      .map(it => `<span>${escapeTemplateHtml(it)}</span>`)
      .join('<span class="mx-1.5 text-slate-400 select-none" aria-hidden="true">·</span>');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hlist my-3 text-xs font-sans text-slate-700 dark:text-slate-300 flex flex-wrap items-center" data-template="Lista horizontal">${rendered}</div>`
    );
  }

  // 97. {{Falecimento e idade}} / {{Death date and age}} / {{Dda}}
  if (['falecimento e idade', 'morte', 'death date and age', 'dda'].includes(normalizedKey)) {
    const dd = Number(getParam(call, ['1', 'dia_morte'], ''));
    const dm = Number(getParam(call, ['2', 'mes_morte', 'mês_morte'], ''));
    const dy = Number(getParam(call, ['3', 'ano_morte'], ''));
    const bd = Number(getParam(call, ['4', 'dia_nasc'], ''));
    const bm = Number(getParam(call, ['5', 'mes_nasc', 'mês_nasc'], ''));
    const by = Number(getParam(call, ['6', 'ano_nasc'], ''));
    const valid =
      [dd, dm, dy, bd, bm, by].every(n => Number.isFinite(n) && n >= 1) &&
      dm <= 12 &&
      bm <= 12 &&
      dd <= 31 &&
      bd <= 31;
    if (!valid) {
      const diagId = registerMissingRequired?.('Falecimento e idade', ['1', '2', '3', '4', '5', '6']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Falecimento e idade}}: informe dia|mês|ano do óbito e dia|mês|ano de nascimento', ['1', '2', '3', '4', '5', '6'], 'missing_required_param', 'Use {{Falecimento e idade|18|4|1955|14|3|1879}}', diagId, true);
      }
      return '';
    }
    const monthsPt = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    let age = dy - by;
    if (dm < bm || (dm === bm && dd < bd)) age -= 1;
    const ageNote = age >= 0 ? ` (${age} anos)` : '';
    return `<time class="wiki-template-death-date" datetime="${String(dy).padStart(4, '0')}-${String(dm).padStart(2, '0')}-${String(dd).padStart(2, '0')}" data-template="Falecimento e idade">${dd} de ${monthsPt[dm - 1]} de ${dy}${ageNote}</time>`;
  }

  // 98. {{Calcular idade}} / {{Age}} / {{Anos decorridos}}
  if (['calcular idade', 'age', 'anos decorridos', 'idade exata'].includes(normalizedKey)) {
    const y = Number(getParam(call, ['1', 'ano', 'year'], ''));
    const m = Number(getParam(call, ['2', 'mes', 'mês', 'month'], ''));
    const d = Number(getParam(call, ['3', 'dia', 'day'], ''));
    const unidade = getParam(call, ['unidade', 'unit'], 'nao').toLowerCase();
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d) || y < 1 || m < 1 || m > 12 || d < 1 || d > 31) {
      const diagId = registerMissingRequired?.('Calcular idade', ['1', '2', '3']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Calcular idade}}: informe ano|mês|dia', ['1', '2', '3'], 'missing_required_param', 'Use {{Calcular idade|2001|1|15}}', diagId, true);
      }
      return '';
    }
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) {
      age -= 1;
    }
    const safeAge = Math.max(0, age);
    const suffix = ['sim', 'yes', 'anos'].includes(unidade) ? ' anos' : '';
    return `<span class="wiki-template-age tabular-nums font-medium" data-template="Calcular idade">${safeAge}${suffix}</span>`;
  }

  // 99. {{Citar vídeo}} / {{Cite AV media}} / {{Cite video}}
  if (['citar vídeo', 'citar video', 'cite av media', 'citar audiovisual', 'cite video'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const publicado = getParam(call, ['publicado', 'publisher', 'canal'], '');
    const formato = getParam(call, ['formato', 'format', 'meio'], 'Vídeo');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar vídeo', missingParams) : undefined;
    const titulo = rawTitulo || 'Material audiovisual';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `<span>«${escapeTemplateHtml(titulo)}»</span>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=... em {{Citar vídeo}}', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titlePart,
      formato ? `(${escapeTemplateHtml(formato)}).` : '',
      publicado ? `<em>${escapeTemplateHtml(publicado)}</em>` : '',
      data ? `(${escapeTemplateHtml(data)})` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar vídeo">${parts.join(' ')}</cite>`;
  }

  // 100. {{Citar tese}} / {{Cite thesis}}
  if (['citar tese', 'cite thesis', 'citar dissertação', 'citar dissertacao'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const tipo = getParam(call, ['tipo', 'type'], 'Tese de Doutorado');
    const instituicao = getParam(call, ['instituição', 'instituicao', 'publisher'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar tese', missingParams) : undefined;
    const titulo = rawTitulo || 'Trabalho acadêmico';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=... em {{Citar tese}}', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titlePart,
      tipo ? `(${escapeTemplateHtml(tipo)}).` : '',
      instituicao ? `${escapeTemplateHtml(instituicao)},` : '',
      ano ? `${escapeTemplateHtml(ano)}.` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar tese">${parts.join(' ')}</cite>`;
  }

  // 101. {{ArXiv}} / {{Preprint}}
  if (['arxiv', 'preprint'].includes(normalizedKey)) {
    const rawId = getParam(call, ['1', 'arxiv', 'id'], '');
    if (!rawId) {
      const diagId = registerMissingRequired?.('ArXiv', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{ArXiv}}: código ausente', ['1'], 'missing_required_param', 'Use {{ArXiv|2301.00001}}', diagId, true);
      }
      return '';
    }
    const cleanId = rawId.replace(/^arXiv:/i, '').trim();
    const href = `https://arxiv.org/abs/${encodeURIComponent(cleanId).replace(/%2F/g, '/')}`;
    return `<span class="wiki-template-arxiv font-mono text-xs whitespace-nowrap" data-template="ArXiv">arXiv:<a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanId)}</a></span>`;
  }

  // 102. {{ISSN}}
  if (normalizedKey === 'issn') {
    const issn = getParam(call, ['1', 'issn', 'código', 'codigo'], '');
    if (!issn) {
      const diagId = registerMissingRequired?.('ISSN', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{ISSN}}: código ausente', ['1'], 'missing_required_param', 'Use {{ISSN|0028-0836}}', diagId, true);
      }
      return '';
    }
    const cleanIssn = issn.replace(/[^0-9Xx-]/g, '');
    const href = `https://portal.issn.org/resource/ISSN/${encodeURIComponent(cleanIssn || issn)}`;
    return `<span class="wiki-template-issn font-mono text-xs whitespace-nowrap" data-template="ISSN">ISSN <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(issn)}</a></span>`;
  }

  // 103. {{Fração}} / {{Frac}} / {{Sfrac}}
  if (['fração', 'fracao', 'frac', 'sfrac'].includes(normalizedKey)) {
    const p1 = getParam(call, ['1'], '');
    const p2 = getParam(call, ['2'], '');
    const p3 = getParam(call, ['3'], '');
    if (!p1 || !p2) {
      const missing = [!p1 ? '1' : '', !p2 ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Fração', missing);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Fração}}: informe numerador e denominador', missing, 'missing_required_param', 'Use {{Fração|3|4}}', diagId, true);
      }
      return '';
    }
    if (p3) {
      return `<span class="wiki-template-frac inline-flex items-baseline gap-0.5 tabular-nums font-sans" data-template="Fração"><span>${escapeTemplateHtml(p1)}</span><span class="inline-flex items-baseline text-[0.85em]"><sup>${escapeTemplateHtml(p2)}</sup>⁄<sub>${escapeTemplateHtml(p3)}</sub></span></span>`;
    }
    return `<span class="wiki-template-frac inline-flex items-baseline tabular-nums font-sans text-[0.92em]" data-template="Fração"><sup>${escapeTemplateHtml(p1)}</sup>⁄<sub>${escapeTemplateHtml(p2)}</sub></span>`;
  }

  // 104. {{Porcentagem}} / {{Percentage}} / {{Pct}}
  if (['porcentagem', 'percentage', 'pct'].includes(normalizedKey)) {
    const numRaw = getParam(call, ['1', 'numerador'], '');
    const denRaw = getParam(call, ['2', 'denominador'], '');
    const decRaw = Number(getParam(call, ['3', 'decimais', 'decimals'], '1'));
    const num = Number(numRaw.replace(',', '.'));
    const den = Number(denRaw.replace(',', '.'));
    if (!numRaw || !denRaw || !Number.isFinite(num) || !Number.isFinite(den) || den === 0) {
      const missing = [!numRaw ? '1' : '', !denRaw ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Porcentagem', missing.length ? missing : ['2']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Porcentagem}}: informe numerador e denominador válido', missing.length ? missing : ['2'], 'missing_required_param', 'Use {{Porcentagem|45|200|1}}', diagId, true);
      }
      return '';
    }
    const decimals = Number.isFinite(decRaw) ? Math.max(0, Math.min(4, Math.trunc(decRaw))) : 1;
    const pct = ((num / den) * 100).toFixed(decimals).replace('.', ',');
    return `<span class="wiki-template-percentage tabular-nums font-medium" data-template="Porcentagem">${escapeTemplateHtml(pct)}%</span>`;
  }

  // 105. {{Eliminar}} / {{ESR}} / {{Prod}}
  if (['eliminar', 'esr', 'eliminação semirrápida', 'eliminacao semirrapida', 'prod'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', 'reason', '1'], 'Este artigo foi proposto para eliminação semirrápida por possível ausência de fontes independentes ou notoriedade enciclopédica.');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Eliminar">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold text-rose-700 dark:text-rose-300" aria-hidden="true">✕</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Proposta de eliminação semirrápida${dataNote}</strong>
          <span>${escapeTemplateHtml(motivo)}</span>
        </div>
      </div>`
    );
  }

  // 106. {{Falta de notabilidade}} / {{Notabilidade}} / {{Notability}}
  if (['falta de notabilidade', 'notabilidade', 'notability', 'relevância', 'relevancia'].includes(normalizedKey)) {
    const assunto = getParam(call, ['assunto', 'tema', 'topic', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const assuntoNote = assunto ? ` conforme os critérios de <strong>${escapeTemplateHtml(assunto)}</strong>` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Falta de notabilidade">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">★</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Notoriedade enciclopédica questionada${dataNote}</strong>
          <span>A relevância do tema deste verbete pode não estar suficientemente demonstrada${assuntoNote}. Por favor, adicione referências secundárias fiáveis e independentes.</span>
        </div>
      </div>`
    );
  }

  // 107. {{Artigo órfão}} / {{Órfão}} / {{Orphan}}
  if (['artigo órfão', 'artigo orfao', 'órfão', 'orfao', 'orphan', 'sem ligações internas', 'sem ligacoes internas'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Artigo órfão">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">⛓</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Artigo órfão (poucas ligações de entrada)${dataNote}</strong>
          <span>Poucos ou nenhum outros artigos ligam para esta página. Ajude criando ligações internas em verbetes relacionados.</span>
        </div>
      </div>`
    );
  }

  // 108. {{Pesquisa inédita}} / {{Original research}} / {{NOR}}
  if (['pesquisa inédita', 'pesquisa inedita', 'inédito', 'inedito', 'original research', 'nor'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', 'reason', '1'], 'Este artigo pode conter pesquisa inédita ou sínteses não publicadas por fontes fiáveis e verificáveis.');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Pesquisa inédita">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">!</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Possível pesquisa inédita (NOR)${dataNote}</strong>
          <span>${escapeTemplateHtml(motivo)}</span>
        </div>
      </div>`
    );
  }

  // 109. {{Seção vazia}} / {{Em branco}} / {{Empty section}}
  if (['seção vazia', 'secao vazia', 'em branco', 'empty section', 'expandir seção', 'expandir secao'].includes(normalizedKey)) {
    const tema = getParam(call, ['tema', 'assunto', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const temaNote = tema ? ` Tópico sugerido: <strong>${escapeTemplateHtml(tema)}</strong>.` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/60 p-3.5 text-xs text-slate-800 dark:text-slate-200 font-sans flex items-start gap-3" role="note" data-template="Seção vazia">
        <span class="shrink-0 w-6 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300" aria-hidden="true">+</span>
        <div class="leading-relaxed">
          <strong class="font-semibold">Seção em expansão${dataNote}:</strong>
          <span>Esta seção ainda está vazia ou incompleta. Você pode ajudar adicionando informações referenciadas.${temaNote}</span>
        </div>
      </div>`
    );
  }

  // 110. {{Expandir por idioma}} / {{Páginas a traduzir}} / {{Expand language}}
  if (['expandir por idioma', 'páginas a traduzir', 'paginas a traduzir', 'expand language', 'expandir idioma'].includes(normalizedKey)) {
    const langCode = getParam(call, ['1', 'idioma', 'lang'], '');
    const foreignTitle = getParam(call, ['2', 'artigo', 'title'], pageTitle);
    const data = getParam(call, ['data', 'date', '3'], '');
    if (!langCode) {
      const diagId = registerMissingRequired?.('Expandir por idioma', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-3" data-template="Expandir por idioma">${buildMissingParamHtml('{{Expandir por idioma}}: informe o código do idioma (ex.: en)', ['1'], 'missing_required_param', 'Use {{Expandir por idioma|en|Nome do artigo}}', diagId, true)}</div>`
      );
    }
    const safeLang = encodeURIComponent(langCode.toLowerCase());
    const safeHref = `https://${safeLang}.wikipedia.org/wiki/${encodeURIComponent((foreignTitle || pageTitle).replace(/\s+/g, '_'))}`;
    const dataNote = data ? ` <span class="text-[11px] font-mono opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Expandir por idioma">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold font-mono uppercase text-[11px] text-sky-700 dark:text-sky-300" aria-hidden="true">${escapeTemplateHtml(langCode)}</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Este artigo pode ser expandido com texto da Wikipédia (${escapeTemplateHtml(langCode.toUpperCase())})${dataNote}</strong>
          <span>Consulte o verbete correspondente <a href="${escapeHtmlAttr(safeHref)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeTemplateHtml(foreignTitle || pageTitle)}</a> para traduzir e incorporar fontes.</span>
        </div>
      </div>`
    );
  }

  // 111. {{Índice alfabético}} / {{Compact ToC}} / {{Alphanumeric TOC}}
  if (['índice alfabético', 'indice alfabetico', 'compact toc', 'alphanumeric toc', 'índice a-z', 'indice a-z'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title', '1'], 'Índice Alfabético');
    const includeNums = !['nao', 'não', 'no', '0', 'false'].includes(getParam(call, ['numeros', 'números', 'numbers', 'num'], 'sim').toLowerCase());
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const numLink = includeNums
      ? `<a href="#0-9" class="px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400 font-mono text-[11px] tabular-nums">0–9</a>`
      : '';
    const letterLinks = letters
      .map(
        ch =>
          `<a href="#${ch}" class="px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400 font-semibold">${ch}</a>`
      )
      .join('');
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-compact-toc not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/70 px-3.5 py-2.5 font-sans text-xs" aria-label="${escapeHtmlAttr(titulo)}" data-template="Índice alfabético">
        <div class="flex flex-wrap items-center gap-1">
          <span class="font-semibold text-slate-700 dark:text-slate-200 mr-2">${escapeTemplateHtml(titulo)}:</span>
          ${numLink}
          ${letterLinks}
        </div>
      </nav>`
    );
  }

  // 112. {{Arquivo de discussão}} / {{Archive box}}
  if (['arquivo de discussão', 'arquivo de discussao', 'archive box', 'caixas de arquivo', 'arquivo de página', 'arquivo de pagina'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Arquivos de discussão');
    const archives: string[] = [];
    for (let idx = 1; idx <= 6; idx++) {
      const item = getParam(call, [`arquivo${idx}`, `${idx}`, `archive${idx}`], '');
      if (item) archives.push(item);
    }
    const missingParams = archives.length === 0 ? ['arquivo1'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Arquivo de discussão', missingParams) : undefined;
    const linksHtml = archives
      .map(name => {
        const href = `#/wiki/${encodeURIComponent(name.replace(/\s+/g, '_'))}`;
        return `<li class="py-0.5"><a href="${href}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeTemplateHtml(name)}</a></li>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Arquivo de discussão}}: arquivo1', missingParams, 'missing_required_param', 'Informe arquivo1=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-archivebox not-prose float-right clear-right ml-6 mb-4 w-60 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-3.5 font-sans text-xs shadow-xs" data-template="Arquivo de discussão">
        <div class="font-bold text-slate-900 dark:text-slate-100 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <span aria-hidden="true">▤</span>
          <span>${escapeTemplateHtml(titulo)}</span>
        </div>
        ${linksHtml ? `<ul class="m-0 pl-4 list-disc space-y-0.5 text-slate-700 dark:text-slate-300">${linksHtml}</ul>` : '<p class="text-slate-500 dark:text-slate-400">Nenhum arquivo listado.</p>'}
        ${missingWarnHtml}
      </aside>`
    );
  }

  // 113. {{Caixa de usuário}} / {{Userbox}} / {{Babel}}
  if (['caixa de usuário', 'caixa de usuario', 'userbox', 'babel', 'página de usuário', 'pagina de usuario'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'código', 'codigo', 'id'], '');
    const text = getParam(call, ['2', 'texto', 'info'], '');
    const rawColor = getParam(call, ['cor', 'color', 'bg'], '#2563eb');
    if (!code || !text) {
      const missing = [!code ? '1' : '', !text ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Caixa de usuário', missing);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-2" data-template="Caixa de usuário">${buildMissingParamHtml('{{Caixa de usuário}}: informe código e descrição', missing, 'missing_required_param', 'Use {{Caixa de usuário|pt-N|Este usuário fala português}}', diagId, true)}</div>`
      );
    }
    const safeColorRegex = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|red|blue|green|amber|emerald|slate|indigo|teal|violet|rose|navy)$/i;
    const safeColor = safeColorRegex.test(rawColor.trim()) ? rawColor.trim() : '#2563eb';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-userbox not-prose my-2 inline-flex items-stretch max-w-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden font-sans text-xs shadow-2xs" data-template="Caixa de usuário">
        <div class="w-14 shrink-0 flex items-center justify-center font-bold font-mono text-white px-2 py-2 text-center select-none" style="background-color: ${escapeHtmlAttr(safeColor)};">${escapeTemplateHtml(code)}</div>
        <div class="px-3 py-2 text-slate-700 dark:text-slate-300 leading-snug flex items-center">${escapeTemplateHtml(text)}</div>
      </div>`
    );
  }

  // 114. {{Artigo relacionado}} / {{Further}} / {{Mais informações}}
  if (['artigo relacionado', 'further', 'mais informações', 'mais informacoes', 'leitura adicional'].includes(normalizedKey)) {
    const p1 = getParam(call, ['1', 'artigo'], '');
    const p2 = getParam(call, ['2'], '');
    const items = [p1, p2].filter(Boolean);
    if (items.length === 0) {
      const diagId = registerMissingRequired?.('Artigo relacionado', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template wiki-template-hatnote my-2" data-template="Artigo relacionado">${buildMissingParamHtml('{{Artigo relacionado}}: informe ao menos 1 artigo', ['1'], 'missing_required_param', 'Use {{Artigo relacionado|MediaWiki}}', diagId, true)}</div>`
      );
    }
    const linksHtml = items
      .map(t => `<a href="#/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(t)}</a>`)
      .join(' e ');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose pl-3 py-1 my-2 text-xs italic text-slate-600 dark:text-slate-400 font-sans" data-template="Artigo relacionado">
        ↳ Para mais informações sobre este assunto, consulte ${linksHtml}.
      </div>`
    );
  }

  // 115. {{Voltar ao topo}} / {{Topo}} / {{Back to top}}
  if (['voltar ao topo', 'topo', 'back to top'].includes(normalizedKey)) {
    const label = getParam(call, ['1', 'rótulo', 'rotulo', 'label', 'texto'], '↑ Voltar ao topo');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-back-to-top not-prose my-3 flex justify-end font-sans text-xs" data-template="Voltar ao topo">
        <a href="#top" class="inline-flex items-center px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:border-slate-300 dark:hover:border-slate-600 transition-colors">${escapeTemplateHtml(label)}</a>
      </div>`
    );
  }

  // 116. {{Infocaixa planeta}} / {{Info/Planeta}}
  if (['infocaixa planeta', 'info/planeta', 'info/astro', 'info/corpo celeste'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa planeta', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'type'], '');
    const rows = [
      { label: 'Sistema', value: getParam(call, ['sistema', 'estrela', 'system'], '') },
      { label: 'Massa', value: getParam(call, ['massa', 'mass'], '') },
      { label: 'Raio médio', value: getParam(call, ['raio', 'radius'], '') },
      { label: 'Período orbital', value: getParam(call, ['período', 'periodo', 'orbital_period'], '') },
      { label: 'Satélites', value: getParam(call, ['satélites', 'satelites', 'moons'], '') },
      { label: 'Descoberta', value: getParam(call, ['descoberta', 'discovered'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa planeta}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa planeta}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa planeta',
      title: nome,
      subtitle: tipo || 'Corpo Celeste',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 117. {{Infocaixa doença}} / {{Info/Doença}}
  if (['infocaixa doença', 'infocaixa doenca', 'info/doença', 'info/doenca', 'info/patologia', 'info/medicina'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa doença', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Especialidade', value: getParam(call, ['especialidade', 'specialty'], '') },
      { label: 'Sintomas', value: getParam(call, ['sintomas', 'symptoms'], '') },
      { label: 'Causas', value: getParam(call, ['causas', 'causes'], '') },
      { label: 'Diagnóstico', value: getParam(call, ['diagnóstico', 'diagnostico', 'diagnosis'], '') },
      { label: 'Tratamento', value: getParam(call, ['tratamento', 'treatment'], '') },
      { label: 'CID-10 / CID-11', value: getParam(call, ['cid10', 'cid', 'icd10'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa doença}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa doença}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa doença',
      title: nome,
      subtitle: 'Informação Médica',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 118. {{Infocaixa linguagem de programação}} / {{Info/Linguagem}}
  if (['infocaixa linguagem de programação', 'infocaixa linguagem de programacao', 'info/linguagem de programação', 'info/linguagem de programacao', 'info/linguagem', 'infocaixa linguagem'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa linguagem de programação', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Paradigma', value: getParam(call, ['paradigma', 'paradigm'], '') },
      { label: 'Criador', value: getParam(call, ['criador', 'designer', 'autor'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'year', 'ano'], '') },
      { label: 'Tipagem', value: getParam(call, ['tipagem', 'typing'], '') },
      { label: 'Extensões', value: getParam(call, ['extensão', 'extensao', 'extensions'], '') },
      { label: 'Licença', value: getParam(call, ['licença', 'licenca', 'license'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa linguagem de programação}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa linguagem de programação}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa linguagem de programação',
      title: nome,
      subtitle: 'Linguagem de Programação',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 119. {{Infocaixa aeronave}} / {{Info/Aeronave}}
  if (['infocaixa aeronave', 'info/aeronave', 'info/avião', 'info/aviao'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa aeronave', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'type'], '');
    const rows = [
      { label: 'Fabricante', value: getParam(call, ['fabricante', 'manufacturer'], '') },
      { label: 'Primeiro voo', value: getParam(call, ['primeiro_voo', 'primeiro voo', 'first flight'], '') },
      { label: 'Introdução', value: getParam(call, ['introdução', 'introducao', 'introduction'], '') },
      { label: 'Estado', value: getParam(call, ['status', 'estado'], '') },
      { label: 'Produzidos', value: getParam(call, ['produzidos', 'unidades', 'number built'], '') },
      { label: 'Velocidade', value: getParam(call, ['velocidade', 'speed'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa aeronave}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa aeronave}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa aeronave',
      title: nome,
      subtitle: tipo || 'Aeronave',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 120. {{Infocaixa edifício}} / {{Info/Edifício}}
  if (['infocaixa edifício', 'infocaixa edificio', 'info/edifício', 'info/edificio', 'info/construção', 'info/construcao', 'info/monumento'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa edifício', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'local', 'location'], '') },
      { label: 'Arquiteto', value: getParam(call, ['arquiteto', 'architect'], '') },
      { label: 'Altura', value: getParam(call, ['altura', 'height'], '') },
      { label: 'Andares', value: getParam(call, ['andares', 'floors', 'pavimentos'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'opened'], '') },
      { label: 'Estilo', value: getParam(call, ['estilo', 'style'], '') },
      { label: 'Uso', value: getParam(call, ['uso', 'use'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa edifício}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa edifício}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa edifício',
      title: nome,
      subtitle: 'Arquitetura & Edifício',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 121. {{Infocaixa conflito militar}} / {{Info/Batalha}} / {{Info/Conflito}}
  if (['infocaixa conflito militar', 'info/batalha', 'info/conflito', 'info/guerra'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa conflito militar', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const conflito = getParam(call, ['conflito', 'conflict', 'guerra'], '');
    const rows = [
      { label: 'Data', value: getParam(call, ['data', 'date'], '') },
      { label: 'Local', value: getParam(call, ['local', 'place'], '') },
      { label: 'Resultado', value: getParam(call, ['resultado', 'result'], '') },
      { label: 'Beligerantes', value: getParam(call, ['beligerantes', 'combatant1'], '') },
      { label: 'Comandantes', value: getParam(call, ['comandantes', 'commanders'], '') },
      { label: 'Baixas', value: getParam(call, ['baixas', 'casualties'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa conflito militar}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa conflito militar}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa conflito militar',
      title: nome,
      subtitle: conflito ? `Parte de ${conflito}` : 'Conflito Histórico',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 122. {{Infocaixa rio}} / {{Info/Rio}}
  if (['infocaixa rio', 'info/rio', 'info/curso de água', 'info/curso de agua'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa rio', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Países', value: getParam(call, ['países', 'paises', 'country'], '') },
      { label: 'Nascente', value: getParam(call, ['nascente', 'source'], '') },
      { label: 'Foz', value: getParam(call, ['foz', 'mouth'], '') },
      { label: 'Comprimento', value: getParam(call, ['comprimento', 'length', 'extensão', 'extensao'], '') },
      { label: 'Bacia', value: getParam(call, ['bacia', 'basin'], '') },
      { label: 'Vazão média', value: getParam(call, ['caudal', 'vazão', 'vazao', 'discharge'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa rio}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa rio}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa rio',
      title: nome,
      subtitle: 'Curso de Água / Hidrografia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 123. {{Texto pequeno}} / {{Small}}
  if (['texto pequeno', 'small', 'pequeno'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'text'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Texto pequeno', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Texto pequeno}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Texto pequeno|nota}}', diagId, true);
      }
      return '';
    }
    return `<small class="wiki-template-small text-[0.82em] text-slate-600 dark:text-slate-400" data-template="Texto pequeno">${escapeTemplateHtml(texto)}</small>`;
  }

  // 124. {{Abreviatura}} / {{Abbr}} / {{Sigla}}
  if (['abreviatura', 'abbr', 'sigla', 'tooltip'].includes(normalizedKey)) {
    const sigla = getParam(call, ['1', 'sigla', 'abbr'], '');
    const significado = getParam(call, ['2', 'significado', 'title'], '');
    if (!sigla || !significado) {
      const missing = [!sigla ? '1' : '', !significado ? '2' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Abreviatura', missing);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Abreviatura}}: informe sigla e significado', missing, 'missing_required_param', 'Use {{Abreviatura|HTTP|HyperText Transfer Protocol}}', diagId, true);
      }
      return '';
    }
    return `<abbr class="wiki-template-abbr underline decoration-dotted decoration-slate-400 dark:decoration-slate-500 cursor-help" title="${escapeHtmlAttr(significado)}" data-template="Abreviatura">${escapeTemplateHtml(sigla)}</abbr>`;
  }

  // 125. {{Lista com marcadores}} / {{Plainlist}} / {{Bulleted list}}
  if (['lista com marcadores', 'plainlist', 'bulleted list', 'lista simples'].includes(normalizedKey)) {
    const rawContent = getParam(call, ['1', 'itens', 'lista', 'items'], '');
    const bulletParam = getParam(call, ['marcador', 'bullet'], 'sim').toLowerCase();
    if (!rawContent) {
      const diagId = registerMissingRequired?.('Lista com marcadores', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-3" data-template="Lista com marcadores">${buildMissingParamHtml('{{Lista com marcadores}}: informe os itens', ['1'], 'missing_required_param', 'Use {{Lista com marcadores|Item 1; Item 2}}', diagId, true)}</div>`
      );
    }
    const items = rawContent
      .split(/\s*;\s*|\s*·\s*|\n+/)
      .map(s => s.replace(/^\*\s*/, '').trim())
      .filter(Boolean);
    const listClass = ['nao', 'não', 'no', 'false', '0'].includes(bulletParam) || normalizedKey === 'plainlist'
      ? 'm-0 pl-0 list-none space-y-1'
      : 'm-0 pl-5 list-disc space-y-1';
    const itemsHtml = items.map(it => `<li class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${escapeTemplateHtml(it)}</li>`).join('');
    return compactHtmlBlock(
      `<ul class="wiki-template wiki-template-plainlist ${listClass} my-3 font-sans" data-template="Lista com marcadores">${itemsHtml}</ul>`
    );
  }

  // 126. {{Centralizar}} / {{Center}} / {{Alinhar}}
  if (['centralizar', 'center', 'alinhar'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'text'], '');
    const alignRaw = getParam(call, ['alinhamento', 'align'], 'center').toLowerCase();
    if (!texto) {
      const diagId = registerMissingRequired?.('Centralizar', ['1']);
      if (!highlightDiagnostics) return '';
      return compactHtmlBlock(
        `<div class="wiki-template my-2" data-template="Centralizar">${buildMissingParamHtml('{{Centralizar}}: informe o texto', ['1'], 'missing_required_param', 'Use {{Centralizar|Texto}}', diagId, true)}</div>`
      );
    }
    const alignClass = alignRaw === 'right' || alignRaw === 'direita'
      ? 'text-right'
      : alignRaw === 'left' || alignRaw === 'esquerda'
        ? 'text-left'
        : 'text-center';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-align ${alignClass} my-3 text-slate-800 dark:text-slate-200" data-template="Centralizar">${escapeTemplateHtml(texto)}</div>`
    );
  }

  // 127. {{Texto grande}} / {{Large}} / {{Resize}}
  if (['texto grande', 'large', 'resize'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'text'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Texto grande', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Texto grande}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Texto grande|Destaque}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-large text-[1.18em] font-medium text-slate-900 dark:text-slate-100" data-template="Texto grande">${escapeTemplateHtml(texto)}</span>`;
  }

  // 128. {{Lista de tarefas}} / {{To do}} / {{Todo}}
  if (['lista de tarefas', 'to do', 'todo', 'afazeres'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Lista de tarefas editoriais');
    const items: string[] = [];
    for (let idx = 1; idx <= 8; idx++) {
      const it = getParam(call, [`item${idx}`, `${idx}`], '');
      if (it) items.push(it);
    }
    const missingParams = items.length === 0 ? ['item1'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista de tarefas', missingParams) : undefined;
    const listHtml = items.map(it => `<li class="py-0.5 text-slate-700 dark:text-slate-300">${escapeTemplateHtml(it)}</li>`).join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? `<div class="mt-2">${buildMissingParamHtml('Parâmetro ausente em {{Lista de tarefas}}: item1', missingParams, 'missing_required_param', 'Informe item1=... em {{Lista de tarefas}}', diagId, true)}</div>`
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-todo not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/70 p-4 text-xs font-sans" data-template="Lista de tarefas">
        <div class="font-bold text-slate-900 dark:text-slate-100 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <span aria-hidden="true">☑</span>
          <span>${escapeTemplateHtml(titulo)}</span>
        </div>
        ${listHtml ? `<ul class="m-0 pl-5 list-disc space-y-0.5">${listHtml}</ul>` : ''}
        ${missingWarnHtml}
      </div>`
    );
  }

  // 129. {{Citar enciclopédia}} / {{Cite encyclopedia}}
  if (['citar enciclopédia', 'citar enciclopedia', 'cite encyclopedia', 'citar dicionário', 'citar dicionario'].includes(normalizedKey)) {
    const rawVerbete = getParam(call, ['verbete', 'título', 'titulo', 'title', 'entry', '1'], '');
    const rawEnciclopedia = getParam(call, ['enciclopédia', 'enciclopedia', 'encyclopedia', 'obra', '2'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const editora = getParam(call, ['editora', 'publisher'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawVerbete ? 'verbete' : '', !rawEnciclopedia ? 'enciclopédia' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar enciclopédia', missingParams) : undefined;
    const verbete = rawVerbete || 'Verbete';
    const enciclopedia = rawEnciclopedia || 'Enciclopédia';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const entryPart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(verbete)}»</a>`
      : `<span>«${escapeTemplateHtml(verbete)}»</span>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe verbete=... e enciclopédia=...', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      entryPart + '.',
      `In: <em>${escapeTemplateHtml(enciclopedia)}</em>.`,
      editora ? `${escapeTemplateHtml(editora)},` : '',
      ano ? `${escapeTemplateHtml(ano)}.` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar enciclopédia">${parts.join(' ')}</cite>`;
  }

  // 130. {{Citar conferência}} / {{Cite conference}} / {{Cite proceedings}}
  if (['citar conferência', 'citar conferencia', 'cite conference', 'cite proceedings', 'citar anais'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawEvento = getParam(call, ['evento', 'conferência', 'conferencia', 'conference', 'booktitle', '2'], '');
    const autor = getParam(call, ['autor', 'author'], '');
    const local = getParam(call, ['local', 'location'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const paginas = getParam(call, ['páginas', 'paginas', 'pages'], '');
    const doi = getParam(call, ['doi'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawEvento ? 'evento' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar conferência', missingParams) : undefined;
    const titulo = rawTitulo || 'Artigo em Anais';
    const evento = rawEvento || 'Conferência';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `<span>«${escapeTemplateHtml(titulo)}»</span>`;
    const doiPart = doi
      ? `doi:<a href="https://doi.org/${escapeHtmlAttr(encodeURIComponent(doi).replace(/%2F/g, '/'))}" target="_blank" rel="noopener noreferrer" class="font-mono text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(doi)}</a>.`
      : '';
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e evento=...', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titlePart + '.',
      `Anais de <em>${escapeTemplateHtml(evento)}</em>.`,
      local ? `${escapeTemplateHtml(local)},` : '',
      ano ? `${escapeTemplateHtml(ano)}.` : '',
      paginas ? `pp. ${escapeTemplateHtml(paginas)}.` : '',
      doiPart,
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar conferência">${parts.join(' ')}</cite>`;
  }

  // 131. {{Citar episódio}} / {{Cite episode}} / {{Cite podcast}}
  if (['citar episódio', 'citar episodio', 'cite episode', 'cite podcast', 'citar podcast'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawSerie = getParam(call, ['série', 'serie', 'series', '2'], '');
    const temporada = getParam(call, ['temporada', 'season'], '');
    const episodio = getParam(call, ['episódio', 'episodio', 'number'], '');
    const emissora = getParam(call, ['emissora', 'network'], '');
    const data = getParam(call, ['data', 'ano', 'airdate', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawSerie ? 'série' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar episódio', missingParams) : undefined;
    const titulo = rawTitulo || 'Episódio';
    const serie = rawSerie || 'Série';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `<span>«${escapeTemplateHtml(titulo)}»</span>`;
    const meta = [temporada ? `T${temporada}` : '', episodio ? `Ep. ${episodio}` : ''].filter(Boolean).join(' · ');
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e série=...', diagId, true)
        : '';
    const parts = [
      titlePart + '.',
      `<em>${escapeTemplateHtml(serie)}</em>`,
      meta ? `(${escapeTemplateHtml(meta)}).` : '',
      emissora ? `${escapeTemplateHtml(emissora)},` : '',
      data ? `${escapeTemplateHtml(data)}.` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar episódio">${parts.join(' ')}</cite>`;
  }

  // 132. {{PubMed}} / {{PMID}} / {{PMC}}
  if (['pubmed', 'pmid', 'pmc'].includes(normalizedKey)) {
    const rawId = getParam(call, ['1', 'pmid', 'id'], '');
    const pmc = getParam(call, ['pmc'], '');
    if (!rawId) {
      const diagId = registerMissingRequired?.('PubMed', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{PubMed}}: PMID ausente', ['1'], 'missing_required_param', 'Use {{PubMed|12345678}}', diagId, true);
      }
      return '';
    }
    const cleanPmid = rawId.replace(/[^0-9]/g, '') || rawId.trim();
    const pmidHref = `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(cleanPmid)}/`;
    const cleanPmc = pmc ? pmc.replace(/[^A-Za-z0-9]/g, '') : '';
    const pmcHtml = cleanPmc
      ? ` · PMC <a href="https://pmc.ncbi.nlm.nih.gov/articles/${encodeURIComponent(cleanPmc)}/" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanPmc)}</a>`
      : '';
    return `<span class="wiki-template-pubmed font-mono text-xs tabular-nums whitespace-nowrap" data-template="PubMed">PMID <a href="${escapeHtmlAttr(pmidHref)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanPmid)}</a>${pmcHtml}</span>`;
  }

  // 133. {{Formatar número}} / {{Formatnum}}
  if (['formatar número', 'formatar numero', 'formatnum'].includes(normalizedKey)) {
    const rawVal = getParam(call, ['1', 'valor', 'numero', 'número'], '');
    if (!rawVal) {
      const diagId = registerMissingRequired?.('Formatar número', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Formatar número}}: valor ausente', ['1'], 'missing_required_param', 'Use {{Formatar número|1234567.89}}', diagId, true);
      }
      return '';
    }
    const parsedNum = Number(rawVal.replace(/\s+/g, '').replace(',', '.'));
    if (!Number.isFinite(parsedNum)) {
      return `<span class="wiki-template-formatnum tabular-nums" data-template="Formatar número">${escapeTemplateHtml(rawVal)}</span>`;
    }
    const formatted = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6 }).format(parsedNum);
    return `<span class="wiki-template-formatnum tabular-nums" data-template="Formatar número">${escapeTemplateHtml(formatted)}</span>`;
  }

  // 134. {{Há quanto tempo}} / {{Time ago}} / {{Tempo decorrido}}
  if (['há quanto tempo', 'ha quanto tempo', 'time ago', 'tempo decorrido'].includes(normalizedKey)) {
    const rawDate = getParam(call, ['1', 'data', 'date'], '');
    if (!rawDate) {
      const diagId = registerMissingRequired?.('Há quanto tempo', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Há quanto tempo}}: data ausente', ['1'], 'missing_required_param', 'Use {{Há quanto tempo|2021-01-15}}', diagId, true);
      }
      return '';
    }
    const isoTarget = /^\d{4}$/.test(rawDate) ? `${rawDate}-01-01T00:00:00Z` : rawDate;
    const parsedDate = new Date(isoTarget);
    if (Number.isNaN(parsedDate.getTime())) {
      return `<span class="wiki-template-timeago tabular-nums" data-template="Há quanto tempo">${escapeTemplateHtml(rawDate)}</span>`;
    }
    const diffMs = Date.now() - parsedDate.getTime();
    const absDays = Math.round(Math.abs(diffMs) / 86400000);
    const future = diffMs < 0;
    let phrase: string;
    if (absDays >= 365) {
      const years = Math.floor(absDays / 365);
      phrase = `${future ? 'em' : 'há'} ${years} ${years === 1 ? 'ano' : 'anos'}`;
    } else if (absDays >= 30) {
      const months = Math.floor(absDays / 30);
      phrase = `${future ? 'em' : 'há'} ${months} ${months === 1 ? 'mês' : 'meses'}`;
    } else {
      phrase = `${future ? 'em' : 'há'} ${absDays} ${absDays === 1 ? 'dia' : 'dias'}`;
    }
    return `<time class="wiki-template-timeago tabular-nums" datetime="${escapeHtmlAttr(rawDate)}" title="${escapeHtmlAttr(rawDate)}" data-template="Há quanto tempo">${escapeTemplateHtml(phrase)}</time>`;
  }

  // 135. {{Wikidata}} / {{QID}} / {{Item Wikidata}}
  if (['wikidata', 'qid', 'item wikidata'].includes(normalizedKey)) {
    const rawId = getParam(call, ['1', 'id', 'qid'], '');
    const label = getParam(call, ['2', 'rótulo', 'rotulo', 'label'], '');
    if (!rawId) {
      const diagId = registerMissingRequired?.('Wikidata', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Wikidata}}: código QID ausente', ['1'], 'missing_required_param', 'Use {{Wikidata|Q52}}', diagId, true);
      }
      return '';
    }
    const cleanQid = rawId.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || rawId.trim();
    const href = `https://www.wikidata.org/wiki/${encodeURIComponent(cleanQid)}`;
    return `<span class="wiki-template-wikidata font-mono text-xs whitespace-nowrap" data-template="Wikidata">${label ? `${escapeTemplateHtml(label)} (` : ''}Wikidata:<a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanQid)}</a>${label ? ')' : ''}</span>`;
  }

  // 136. {{ORCID}}
  if (normalizedKey === 'orcid') {
    const rawId = getParam(call, ['1', 'id', 'orcid'], '');
    const nome = getParam(call, ['2', 'nome', 'name'], '');
    if (!rawId) {
      const diagId = registerMissingRequired?.('ORCID', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{ORCID}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{ORCID|0000-0002-1825-0097}}', diagId, true);
      }
      return '';
    }
    const cleanOrcid = rawId.replace(/^https?:\/\/orcid\.org\//i, '').replace(/[^0-9Xx-]/g, '');
    const href = `https://orcid.org/${encodeURIComponent(cleanOrcid || rawId)}`;
    return `<span class="wiki-template-orcid font-mono text-xs tabular-nums whitespace-nowrap" data-template="ORCID">${nome ? `${escapeTemplateHtml(nome)} (` : ''}ORCID <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanOrcid || rawId)}</a>${nome ? ')' : ''}</span>`;
  }

  // 137. {{Dividir}} / {{Split}} / {{Divisão}} / {{Desmembrar}}
  if (['dividir', 'split', 'divisão', 'divisao', 'desmembrar'].includes(normalizedKey)) {
    const rawArt1 = getParam(call, ['artigo1', '1', 'destino', 'target'], '');
    const art2 = getParam(call, ['artigo2', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArt1 ? ['artigo1'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Dividir', missingParams) : undefined;
    const targets = [rawArt1, art2].filter(Boolean);
    const targetsHtml = targets
      .map(t => `<a href="#/wiki/${encodeURIComponent(t.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(t)}</a>`)
      .join(' e ');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Dividir}}: artigo1', missingParams, 'missing_required_param', 'Informe artigo1=... em {{Dividir}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-violet-300 dark:border-violet-800/80 bg-violet-50/85 dark:bg-violet-950/35 p-4 text-xs text-violet-950 dark:text-violet-100 font-sans flex items-start gap-3" role="note" data-template="Dividir">
        <span class="shrink-0 w-7 h-7 rounded-md border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-violet-900/40 flex items-center justify-center font-bold text-violet-700 dark:text-violet-300" aria-hidden="true">⇄</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Proposta de divisão de artigo${dataNote}</strong>
          <span>Foi proposto dividir este artigo em ${targetsHtml || 'subartigos independentes'} para maior clareza enciclopédica.</span>
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 138. {{Tradução automática}} / {{Machine translation}} / {{Rough translation}} / {{Má tradução}}
  if (['tradução automática', 'traducao automatica', 'machine translation', 'rough translation', 'má tradução', 'ma traducao'].includes(normalizedKey)) {
    const idioma = getParam(call, ['idioma', 'língua', 'lingua', 'lang', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const langNote = idioma ? ` a partir do idioma <strong>${escapeTemplateHtml(idioma)}</strong>` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Tradução automática">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">文</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Possível tradução automática${dataNote}</strong>
          <span>Este artigo apresenta sinais de tradução literal${langNote} e necessita revisão gramatical e terminológica em português.</span>
        </div>
      </div>`
    );
  }

  // 139. {{Mais técnico}} / {{Technical}} / {{Jargão}} / {{Técnico demais}}
  if (['mais técnico', 'mais tecnico', 'technical', 'jargão', 'jargao', 'técnico demais', 'tecnico demais'].includes(normalizedKey)) {
    const assunto = getParam(call, ['assunto', 'seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const focusNote = assunto ? ` Foco sugerido: <strong>${escapeTemplateHtml(assunto)}</strong>.` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Mais técnico">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⚙</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Conteúdo excessivamente técnico${dataNote}</strong>
          <span>Este verbete pode exigir explicações mais acessíveis para leitores não especialistas.${focusNote}</span>
        </div>
      </div>`
    );
  }

  // 140. {{Lista incompleta}} / {{Incomplete list}} / {{Dynamic list}} / {{Incompleto}}
  if (['lista incompleta', 'incomplete list', 'dynamic list', 'incompleto'].includes(normalizedKey)) {
    const tema = getParam(call, ['tema', 'observação', 'observacao', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const temaNote = tema ? ` Escopo pendente: <strong>${escapeTemplateHtml(tema)}</strong>.` : '';
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-3 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-3.5 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Lista incompleta">
        <span class="shrink-0 w-6 h-6 rounded border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">≡</span>
        <div class="leading-relaxed">
          <strong class="font-semibold">Lista dinâmica incompleta${dataNote}:</strong>
          <span>Você pode ajudar ampliando esta relação com entradas devidamente referenciadas.${temaNote}</span>
        </div>
      </div>`
    );
  }

  // 141. {{Revisão por pares}} / {{Peer review}} / {{Em revisão}} / {{Avaliação editorial}}
  if (['revisão por pares', 'revisao por pares', 'peer review', 'em revisão', 'em revisao', 'avaliação editorial', 'avaliacao editorial'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const nota = getParam(call, ['nota', 'foco', 'topic', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const notaNote = nota ? ` <span>Foco: ${escapeTemplateHtml(nota)}.</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Revisão por pares">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">✓</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Artigo em revisão por pares${dataNote}</strong>
          <span>Editores da comunidade estão avaliando estilo, verificabilidade e completude deste verbete.${notaNote}</span>
        </div>
      </div>`
    );
  }

  // 142. {{Aviso médico}} / {{Medical disclaimer}} / {{Conteúdo médico}}
  if (['aviso médico', 'aviso medico', 'medical disclaimer', 'conteúdo médico', 'conteudo medico'].includes(normalizedKey)) {
    const nota = getParam(call, ['nota', 'observação', 'observacao', '1'], '');
    const extra = nota ? ` <span>${escapeTemplateHtml(nota)}</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans flex items-start gap-3" role="note" data-template="Aviso médico">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center font-bold text-rose-700 dark:text-rose-400" aria-hidden="true">✚</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5 text-slate-900 dark:text-slate-100">Aviso médico enciclopédico</strong>
          <span>As informações clínicas aqui apresentadas têm caráter estritamente informativo e não substituem aconselhamento, diagnóstico ou tratamento por profissional de saúde habilitado.${extra}</span>
        </div>
      </div>`
    );
  }

  // 143. {{Cabeçalho de discussão}} / {{Talk header}} / {{Caixa de discussão}}
  if (['cabeçalho de discussão', 'cabecalho de discussao', 'talk header', 'caixa de discussão', 'caixa de discussao'].includes(normalizedKey)) {
    const artigo = getParam(call, ['artigo', 'page', '1'], pageTitle);
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-talkheader not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-700 dark:text-slate-300 font-sans" aria-label="Cabeçalho da página de discussão" data-template="Cabeçalho de discussão">
        <div class="font-bold text-slate-900 dark:text-slate-100 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span>Página de discussão${artigo ? `: ${escapeTemplateHtml(artigo)}` : ''}</span>
          <span class="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">Assine com ~~~~</span>
        </div>
        <ul class="m-0 pl-4 list-disc space-y-1">
          <li>Este espaço destina-se exclusivamente ao debate sobre melhorias no artigo, nunca como fórum sobre o assunto em si.</li>
          <li>Mantenha a civilidade, presuma boa-fé e fundamente propostas com fontes independentes e verificáveis.</li>
        </ul>
      </section>`
    );
  }

  // 144. {{Navegação sequencial}} / {{Sequência}} / {{Previous-next}} / {{Barra sequencial}}
  if (['navegação sequencial', 'navegacao sequencial', 'sequência', 'sequencia', 'previous-next', 'barra sequencial'].includes(normalizedKey)) {
    const anterior = getParam(call, ['anterior', 'prev', 'previous', '1'], '');
    const rawAtual = getParam(call, ['atual', 'current', '2'], '');
    const proximo = getParam(call, ['proximo', 'próximo', 'next', '3'], '');
    const missingParams = !rawAtual ? ['atual'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navegação sequencial', missingParams) : undefined;
    const atual = rawAtual || pageTitle || 'Atual';
    const prevHtml = anterior
      ? `<a href="#/wiki/${encodeURIComponent(anterior.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">← ${escapeTemplateHtml(anterior)}</a>`
      : `<span class="text-slate-400 dark:text-slate-500">—</span>`;
    const nextHtml = proximo
      ? `<a href="#/wiki/${encodeURIComponent(proximo.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeTemplateHtml(proximo)} →</a>`
      : `<span class="text-slate-400 dark:text-slate-500">—</span>`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Navegação sequencial}}: atual', missingParams, 'missing_required_param', 'Informe atual=... em {{Navegação sequencial}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-seqnav not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/70 px-4 py-2.5 font-sans text-xs" aria-label="Navegação sequencial" data-template="Navegação sequencial">
        <div class="grid grid-cols-3 items-center gap-2">
          <div class="text-left truncate">${prevHtml}</div>
          <div class="text-center font-bold text-slate-900 dark:text-slate-100 truncate">${escapeTemplateHtml(atual)}</div>
          <div class="text-right truncate">${nextHtml}</div>
        </div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 145. {{Mapa de localização}} / {{Location map}} / {{Localização geográfica}} / {{Mapa}}
  if (['mapa de localização', 'mapa de localizacao', 'location map', 'localização geográfica', 'localizacao geografica', 'mapa'].includes(normalizedKey)) {
    const rawPais = getParam(call, ['país', 'pais', 'região', 'regiao', 'country', '1'], '');
    const rawRotulo = getParam(call, ['rótulo', 'rotulo', 'label', 'local', '2'], '');
    const rawLat = getParam(call, ['lat', 'latitude', '3'], '');
    const rawLon = getParam(call, ['lon', 'long', 'longitude', '4'], '');
    const missingParams = [
      !rawPais ? 'país' : '',
      !rawRotulo ? 'rótulo' : '',
      !rawLat ? 'lat' : '',
      !rawLon ? 'lon' : '',
    ].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Mapa de localização', missingParams) : undefined;
    const pais = rawPais || 'Região';
    const rotulo = rawRotulo || pageTitle || 'Localização';
    const latNum = Number(rawLat.replace(',', '.'));
    const lonNum = Number(rawLon.replace(',', '.'));
    const hasCoords = Boolean(rawLat && rawLon && Number.isFinite(latNum) && Number.isFinite(lonNum));
    const osmHref = hasCoords
      ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(latNum))}&mlon=${encodeURIComponent(String(lonNum))}#map=7/${encodeURIComponent(String(latNum))}/${encodeURIComponent(String(lonNum))}`
      : '';
    const coordLine = hasCoords
      ? `<span class="font-mono tabular-nums text-slate-700 dark:text-slate-300">${escapeTemplateHtml(latNum.toFixed(4))}, ${escapeTemplateHtml(lonNum.toFixed(4))}</span>`
      : `<span class="text-slate-500 dark:text-slate-400">Coordenadas não informadas</span>`;
    const osmLinkHtml = osmHref
      ? `<a href="${escapeHtmlAttr(osmHref)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">Abrir no OpenStreetMap ↗</a>`
      : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Mapa de localização}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe país=..., rótulo=..., lat=... e lon=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-location-map not-prose float-right clear-right ml-6 mb-4 w-72 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 font-sans text-xs shadow-xs" data-template="Mapa de localização">
        <div class="font-bold text-slate-900 dark:text-slate-100 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span>Mapa de localização</span>
          <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400">${escapeTemplateHtml(pais)}</span>
        </div>
        <div class="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1.5">
          <div class="font-semibold text-slate-900 dark:text-slate-100">⌖ ${escapeTemplateHtml(rotulo)}</div>
          <div>${coordLine}</div>
          ${osmLinkHtml ? `<div>${osmLinkHtml}</div>` : ''}
        </div>
        ${missingWarnHtml}
      </aside>`
    );
  }

  // 146. {{Wikiprojeto}} / {{WikiProject}} / {{Projeto temático}} / {{Avaliação projeto}}
  if (['wikiprojeto', 'wikiproject', 'projeto temático', 'projeto tematico', 'avaliação projeto', 'avaliacao projeto'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'projeto', 'name', '1'], '');
    const qualidade = getParam(call, ['qualidade', 'class', '2'], 'B');
    const importancia = getParam(call, ['importância', 'importancia', 'importance', '3'], 'Média');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Wikiprojeto', missingParams) : undefined;
    const nome = rawNome || 'Enciclopédia Livre';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Wikiprojeto}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Wikiprojeto}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-wikiproject not-prose my-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-3.5 font-sans text-xs text-slate-800 dark:text-slate-200" data-template="Wikiprojeto">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="font-bold text-slate-900 dark:text-slate-100">WikiProjeto ${escapeTemplateHtml(nome)}</div>
          <div class="flex items-center gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
            <span>Qualidade: <strong class="text-slate-900 dark:text-slate-100">${escapeTemplateHtml(qualidade)}</strong></span>
            <span>Importância: <strong class="text-slate-900 dark:text-slate-100">${escapeTemplateHtml(importancia)}</strong></span>
          </div>
        </div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 147. {{Árvore de categorias}} / {{Category tree}} / {{Subcategorias}}
  if (['árvore de categorias', 'arvore de categorias', 'category tree', 'subcategorias'].includes(normalizedKey)) {
    const rawRaiz = getParam(call, ['raiz', 'categoria', 'category', '1'], '');
    const subRaw = getParam(call, ['subcategorias', 'subcats', 'items', '2'], '');
    const missingParams = !rawRaiz ? ['raiz'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Árvore de categorias', missingParams) : undefined;
    const raiz = rawRaiz || 'Conhecimento';
    const subs = subRaw
      ? subRaw.split(/[;\n]+/).map(s => s.trim()).filter(Boolean)
      : [];
    const rootHref = `#/wiki/Categoria:${encodeURIComponent(raiz.replace(/\s+/g, '_'))}`;
    const subsHtml = subs
      .map(
        sub =>
          `<li class="py-0.5"><a href="#/wiki/Categoria:${encodeURIComponent(sub.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(sub)}</a></li>`
      )
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Árvore de categorias}}: raiz', missingParams, 'missing_required_param', 'Informe raiz=... em {{Árvore de categorias}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-categorytree not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/70 p-3.5 font-sans text-xs" aria-label="Árvore de categorias" data-template="Árvore de categorias">
        <div class="font-bold text-slate-900 dark:text-slate-100 mb-1.5">
          ▸ <a href="${rootHref}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">Categoria:${escapeTemplateHtml(raiz)}</a>
        </div>
        ${subsHtml ? `<ul class="m-0 pl-5 list-disc space-y-0.5 text-slate-700 dark:text-slate-300">${subsHtml}</ul>` : ''}
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 148. {{Infocaixa atleta}} / {{Info/Atleta}} / {{Info/Desportista}} / {{Info/Futebolista}}
  if (['infocaixa atleta', 'info/atleta', 'info/desportista', 'info/futebolista'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa atleta', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const modalidade = getParam(call, ['modalidade', 'esporte', 'sport'], '');
    const rows = [
      { label: 'Modalidade', value: modalidade },
      { label: 'Nacionalidade', value: getParam(call, ['nacionalidade', 'país', 'pais', 'nationality'], '') },
      { label: 'Nascimento', value: getParam(call, ['nascimento', 'birth_date'], '') },
      { label: 'Posição / Prova', value: getParam(call, ['posição', 'posicao', 'position', 'prova'], '') },
      { label: 'Clube / Equipe', value: getParam(call, ['clube', 'equipe', 'club', 'team'], '') },
      { label: 'Títulos e medalhas', value: getParam(call, ['medalhas', 'títulos', 'titulos', 'medals'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa atleta}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa atleta}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa atleta',
      title: nome,
      subtitle: modalidade || 'Carreira Desportiva',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 149. {{Infocaixa montanha}} / {{Info/Montanha}} / {{Info/Pico}} / {{Info/Cordilheira}}
  if (['infocaixa montanha', 'info/montanha', 'info/pico', 'info/cordilheira'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa montanha', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Altitude', value: getParam(call, ['altitude', 'elevação', 'elevacao', 'elevation'], '') },
      { label: 'Cordilheira', value: getParam(call, ['cordilheira', 'maciço', 'macico', 'range'], '') },
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'location'], '') },
      { label: 'Primeira ascensão', value: getParam(call, ['primeira_ascensão', 'primeira ascensão', 'primeira_ascensao', 'first_ascent'], '') },
      { label: 'Coordenadas', value: getParam(call, ['coordenadas', 'coords', 'coordinates'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa montanha}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa montanha}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa montanha',
      title: nome,
      subtitle: 'Relevo & Montanha',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 150. {{Infocaixa automóvel}} / {{Info/Automóvel}} / {{Info/Automovel}} / {{Info/Carro}} / {{Info/Veículo}}
  if (['infocaixa automóvel', 'infocaixa automovel', 'info/automóvel', 'info/automovel', 'info/carro', 'info/veículo', 'info/veiculo'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'modelo', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa automóvel', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Fabricante', value: getParam(call, ['fabricante', 'montadora', 'manufacturer'], '') },
      { label: 'Produção', value: getParam(call, ['produção', 'producao', 'production'], '') },
      { label: 'Classe', value: getParam(call, ['classe', 'segmento', 'class'], '') },
      { label: 'Motorização', value: getParam(call, ['motor', 'motorização', 'motorizacao', 'engine'], '') },
      { label: 'Transmissão', value: getParam(call, ['transmissão', 'transmissao', 'transmission'], '') },
      { label: 'Cronologia', value: getParam(call, ['antecessor', 'predecessor', 'sucessor'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa automóvel}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa automóvel}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa automóvel',
      title: nome,
      subtitle: 'Ficha Técnica Automotiva',
      imageSrc: getParam(call, ['imagem', 'foto', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 151. {{Infocaixa estação}} / {{Info/Estação}} / {{Info/Estacao}} / {{Info/Metrô}} / {{Info/Aeroporto}}
  if (['infocaixa estação', 'infocaixa estacao', 'info/estação', 'info/estacao', 'info/metrô', 'info/metro', 'info/aeroporto'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa estação', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'type'], '');
    const rows = [
      { label: 'Tipo', value: tipo },
      { label: 'Localidade', value: getParam(call, ['cidade', 'localidade', 'city', 'location'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'opened'], '') },
      { label: 'Linhas', value: getParam(call, ['linhas', 'operadoras', 'lines'], '') },
      { label: 'Plataformas', value: getParam(call, ['plataformas', 'pistas', 'platforms'], '') },
      { label: 'Código', value: getParam(call, ['código', 'codigo', 'code', 'iata'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa estação}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa estação}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa estação',
      title: nome,
      subtitle: tipo || 'Infraestrutura de Transportes',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 152. {{Infocaixa prêmio}} / {{Info/Prêmio}} / {{Info/Premio}} / {{Info/Prémio}} / {{Info/Honraria}}
  if (['infocaixa prêmio', 'infocaixa premio', 'infocaixa prémio', 'info/prêmio', 'info/premio', 'info/prémio', 'info/honraria'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa prêmio', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Outorgado por', value: getParam(call, ['outorgado_por', 'outorgado por', 'presenter', 'instituição', 'instituicao'], '') },
      { label: 'País / Alcance', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Primeira edição', value: getParam(call, ['primeira_edição', 'primeira edição', 'primeira_edicao', 'year'], '') },
      { label: 'Categoria', value: getParam(call, ['categoria', 'área', 'area', 'category'], '') },
      { label: 'Site oficial', value: getParam(call, ['website', 'site', 'url'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa prêmio}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa prêmio}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa prêmio',
      title: nome,
      subtitle: 'Distinção & Honraria',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 153. {{Infocaixa idioma}} / {{Info/Idioma}} / {{Info/Língua}} / {{Info/Lingua}}
  if (['infocaixa idioma', 'info/idioma', 'info/língua', 'info/lingua'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa idioma', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Família linguística', value: getParam(call, ['família', 'familia', 'family'], '') },
      { label: 'Falantes', value: getParam(call, ['falantes', 'speakers'], '') },
      { label: 'Oficial em', value: getParam(call, ['países', 'paises', 'states', 'oficial'], '') },
      { label: 'Sistema de escrita', value: getParam(call, ['escrita', 'script', 'alfabeto'], '') },
      { label: 'ISO 639', value: getParam(call, ['iso639', 'iso', 'código', 'codigo'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa idioma}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa idioma}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa idioma',
      title: nome,
      subtitle: 'Linguística & Idioma',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 154. {{Infocaixa moeda}} / {{Info/Moeda}} / {{Info/Divisa}}
  if (['infocaixa moeda', 'info/moeda', 'info/divisa'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa moeda', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Código ISO 4217', value: getParam(call, ['código', 'codigo', 'iso', 'code'], '') },
      { label: 'Símbolo', value: getParam(call, ['símbolo', 'simbolo', 'symbol'], '') },
      { label: 'Países usuários', value: getParam(call, ['países', 'paises', 'using_countries'], '') },
      { label: 'Banco emissor', value: getParam(call, ['banco_central', 'banco central', 'issuing_authority'], '') },
      { label: 'Subunidade', value: getParam(call, ['subunidade', 'subunit'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa moeda}}: nome', missingParams, 'missing_required_param', 'Informe nome=... em {{Infocaixa moeda}}', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa moeda',
      title: nome,
      subtitle: 'Economia & Moeda',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 155. {{Texto riscado}} / {{Strike}} / {{Riscado}} / {{Tachado}}
  if (['texto riscado', 'strike', 'riscado', 'tachado'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'text'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Texto riscado', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Texto riscado}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Texto riscado|trecho}}', diagId, true);
      }
      return '';
    }
    return `<del class="wiki-template-strike text-slate-500 dark:text-slate-400 line-through" data-template="Texto riscado">${escapeTemplateHtml(texto)}</del>`;
  }

  // 156. {{Texto sublinhado}} / {{Underline}} / {{Sublinhado}}
  if (['texto sublinhado', 'underline', 'sublinhado'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'text'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Texto sublinhado', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Texto sublinhado}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Texto sublinhado|termo}}', diagId, true);
      }
      return '';
    }
    return `<u class="wiki-template-underline underline decoration-slate-400 dark:decoration-slate-500 underline-offset-2" data-template="Texto sublinhado">${escapeTemplateHtml(texto)}</u>`;
  }

  // 157. {{Texto marcado}} / {{Highlight}} / {{Mark}} / {{Realçar}}
  if (['texto marcado', 'highlight', 'mark', 'realçar', 'realcar'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'text'], '');
    if (!texto) {
      const diagId = registerMissingRequired?.('Texto marcado', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Texto marcado}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Texto marcado|trecho}}', diagId, true);
      }
      return '';
    }
    return `<mark class="wiki-template-highlight rounded-xs bg-amber-100 dark:bg-amber-900/55 px-1 text-slate-900 dark:text-amber-100" data-template="Texto marcado">${escapeTemplateHtml(texto)}</mark>`;
  }

  // 158. {{Caixa de rolagem}} / {{Scroll box}} / {{Área de rolagem}}
  if (['caixa de rolagem', 'scroll box', 'área de rolagem', 'area de rolagem'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title', 'cabeçalho', 'cabecalho'], '');
    const content = getParam(call, ['1', 'conteúdo', 'conteudo', 'content', 'texto', 'text'], '');
    if (!content) {
      const diagId = registerMissingRequired?.('Caixa de rolagem', ['1']);
      if (highlightDiagnostics) {
        return compactHtmlBlock(
          `<div class="wiki-template my-3" data-template="Caixa de rolagem">${buildMissingParamHtml('{{Caixa de rolagem}}: conteúdo ausente', ['1'], 'missing_required_param', 'Use {{Caixa de rolagem|1=Item 1\\nItem 2}}', diagId, true)}</div>`
        );
      }
      return '';
    }
    const headerHtml = titulo
      ? `<div class="px-3 py-2 border-b border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 font-semibold text-xs text-slate-800 dark:text-slate-100">${escapeTemplateHtml(titulo)}</div>`
      : '';
    const formattedLines = content
      .split(/\r?\n/)
      .map(line => `<div>${escapeTemplateHtml(line) || '&nbsp;'}</div>`)
      .join('');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-scrollbox not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden font-sans text-xs" data-template="Caixa de rolagem">
        ${headerHtml}
        <div class="max-h-48 overflow-y-auto p-3 space-y-1 text-slate-700 dark:text-slate-300 leading-relaxed">${formattedLines}</div>
      </div>`
    );
  }

  // 159. {{Limpar fluxo}} / {{Clear}} / {{Quebra de flutuação}}
  if (['limpar fluxo', 'clear', 'quebra de flutuação', 'quebra de flutuacao'].includes(normalizedKey)) {
    return `<div class="wiki-template-clear clear-both" data-template="Limpar fluxo" aria-hidden="true"></div>`;
  }

  // 160. {{Nota explicativa}} / {{Efn}} / {{Nota curta}}
  if (['nota explicativa', 'efn', 'nota curta'].includes(normalizedKey)) {
    const nota = getParam(call, ['1', 'texto', 'nota', 'text'], '');
    const rotulo = getParam(call, ['rótulo', 'rotulo', 'label', '2'], 'nota');
    if (!nota) {
      const diagId = registerMissingRequired?.('Nota explicativa', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Nota explicativa}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Nota explicativa|Esclarecimento}}', diagId, true);
      }
      return '';
    }
    return `<sup class="wiki-template-efn font-sans text-[11px] font-medium text-blue-700 dark:text-blue-400 cursor-help select-none" title="${escapeHtmlAttr(nota)}" data-template="Nota explicativa" data-note="${escapeHtmlAttr(nota)}">[${escapeTemplateHtml(rotulo)}]</sup>`;
  }

  // 161. {{Citar lei}} / {{Cite act}} / {{Citar decreto}} / {{Legislação}}
  if (['citar lei', 'cite act', 'citar decreto', 'legislação', 'legislacao'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'ementa', '1'], '');
    const numero = getParam(call, ['número', 'numero', 'number', 'lei'], '');
    const jurisdicao = getParam(call, ['jurisdição', 'jurisdicao', 'jurisdiction', 'país', 'pais'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar lei', missingParams) : undefined;
    const titulo = rawTitulo || 'Diploma Legal';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `<span>«${escapeTemplateHtml(titulo)}»</span>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, true)
        : '';
    const parts = [
      jurisdicao ? `${escapeTemplateHtml(jurisdicao)}.` : '',
      numero ? `<strong>${escapeTemplateHtml(numero)}</strong>.` : '',
      titlePart + '.',
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar lei">${parts.join(' ')}</cite>`;
  }

  // 162. {{Citar mapa}} / {{Cite map}} / {{Citar cartografia}}
  if (['citar mapa', 'cite map', 'citar cartografia'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const autor = getParam(call, ['autor', 'cartógrafo', 'cartografo', 'author'], '');
    const escala = getParam(call, ['escala', 'scale'], '');
    const editora = getParam(call, ['editora', 'publisher'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar mapa', missingParams) : undefined;
    const titulo = rawTitulo || 'Mapa Cartográfico';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titlePart + ' [mapa].',
      escala ? `Escala <span class="tabular-nums">${escapeTemplateHtml(escala)}</span>.` : '',
      editora ? `${escapeTemplateHtml(editora)},` : '',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar mapa">${parts.join(' ')}</cite>`;
  }

  // 163. {{Citar comunicado}} / {{Cite press release}} / {{Comunicado de imprensa}}
  if (['citar comunicado', 'cite press release', 'comunicado de imprensa'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawOrg = getParam(call, ['organização', 'organizacao', 'publisher', 'emissora', '2'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawOrg ? 'organização' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar comunicado', missingParams) : undefined;
    const titulo = rawTitulo || 'Comunicado de Imprensa';
    const org = rawOrg || 'Instituição';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `<span>«${escapeTemplateHtml(titulo)}»</span>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e organização=...', diagId, true)
        : '';
    const parts = [
      titlePart + ' (Comunicado de imprensa).',
      `<em>${escapeTemplateHtml(org)}</em>.`,
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar comunicado">${parts.join(' ')}</cite>`;
  }

  // 164. {{Fuso horário}} / {{Timezone}} / {{UTC}}
  if (['fuso horário', 'fuso horario', 'timezone', 'utc'].includes(normalizedKey)) {
    const rawOffset = getParam(call, ['1', 'offset', 'utc', 'fuso'], '');
    const nome = getParam(call, ['2', 'nome', 'label', 'descrição', 'descricao'], '');
    if (!rawOffset) {
      const diagId = registerMissingRequired?.('Fuso horário', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Fuso horário}}: deslocamento UTC ausente', ['1'], 'missing_required_param', 'Use {{Fuso horário|-3|Horário de Brasília}}', diagId, true);
      }
      return '';
    }
    const cleanOffset = rawOffset.replace(/^UTC/i, '').trim();
    const signed = /^[+-]/.test(cleanOffset) ? cleanOffset : cleanOffset === '0' ? '±0' : `+${cleanOffset}`;
    const labelText = nome ? ` (${escapeTemplateHtml(nome)})` : '';
    return `<span class="wiki-template-timezone font-mono text-xs tabular-nums whitespace-nowrap" data-template="Fuso horário">UTC${escapeTemplateHtml(signed)}${labelText ? `<span class="font-sans text-slate-600 dark:text-slate-400">${labelText}</span>` : ''}</span>`;
  }

  // 165. {{Duração}} / {{Duration}} / {{Tempo de execução}}
  if (['duração', 'duracao', 'duration', 'tempo de execução', 'tempo de execucao'].includes(normalizedKey)) {
    const hRaw = getParam(call, ['h', 'horas', 'hours'], '');
    const mRaw = getParam(call, ['m', 'minutos', 'minutes', '1'], '');
    const sRaw = getParam(call, ['s', 'segundos', 'seconds', '2'], '');
    if (!mRaw && !hRaw && !sRaw) {
      const diagId = registerMissingRequired?.('Duração', ['m']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Duração}}: informe minutos (m=...)', ['m'], 'missing_required_param', 'Use {{Duração|h=1|m=42|s=15}}', diagId, true);
      }
      return '';
    }
    if (!mRaw) {
      registerMissingRequired?.('Duração', ['m']);
    }
    const h = hRaw ? Math.max(0, Math.trunc(Number(hRaw) || 0)) : 0;
    const m = mRaw ? Math.max(0, Math.trunc(Number(mRaw) || 0)) : 0;
    const s = sRaw ? Math.max(0, Math.trunc(Number(sRaw) || 0)) : 0;
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const display = h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
    const isoDur = `PT${h > 0 ? `${h}H` : ''}${m}M${s}S`;
    return `<time class="wiki-template-duration font-mono text-xs tabular-nums" datetime="${escapeHtmlAttr(isoDur)}" data-template="Duração">${escapeTemplateHtml(display)}</time>`;
  }

  // 166. {{Variação percentual}} / {{Change}} / {{Delta}} / {{Variação}}
  if (['variação percentual', 'variacao percentual', 'change', 'delta', 'variação', 'variacao'].includes(normalizedKey)) {
    const curRaw = getParam(call, ['1', 'atual', 'novo', 'current'], '');
    const baseRaw = getParam(call, ['2', 'anterior', 'base', 'previous'], '');
    const decRaw = Number(getParam(call, ['3', 'decimais', 'decimals'], '1'));
    const cur = Number(curRaw.replace(/\s+/g, '').replace(',', '.'));
    const base = Number(baseRaw.replace(/\s+/g, '').replace(',', '.'));
    const missing = [!curRaw ? '1' : '', !baseRaw ? '2' : ''].filter(Boolean);
    if (missing.length > 0 || !Number.isFinite(cur) || !Number.isFinite(base) || base === 0) {
      const diagId = registerMissingRequired?.('Variação percentual', missing.length ? missing : ['2']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Variação percentual}}: informe valor atual e base diferente de zero', missing.length ? missing : ['2'], 'missing_required_param', 'Use {{Variação percentual|120|100}}', diagId, true);
      }
      return '';
    }
    const decimals = Number.isFinite(decRaw) ? Math.max(0, Math.min(4, Math.trunc(decRaw))) : 1;
    const deltaPct = ((cur - base) / base) * 100;
    const absFormatted = Math.abs(deltaPct).toFixed(decimals).replace('.', ',');
    const sign = deltaPct > 0 ? '+' : deltaPct < 0 ? '−' : '=';
    const colorClass =
      deltaPct > 0
        ? 'text-emerald-700 dark:text-emerald-400'
        : deltaPct < 0
          ? 'text-rose-700 dark:text-rose-400'
          : 'text-slate-600 dark:text-slate-300';
    return `<span class="wiki-template-change tabular-nums font-semibold ${colorClass}" data-template="Variação percentual">${escapeTemplateHtml(`${sign}${absFormatted}%`)}</span>`;
  }

  // 167. {{Eliminação rápida}} / {{ER}} / {{Speedy deletion}} / {{Db}} / {{Eliminação imediata}}
  if (['eliminação rápida', 'eliminacao rapida', 'er', 'speedy deletion', 'db', 'eliminação imediata', 'eliminacao imediata'].includes(normalizedKey)) {
    const rawRegra = getParam(call, ['regra', 'critério', 'criterio', 'rule', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const autor = getParam(call, ['autor', 'proponente', 'user'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawRegra ? ['regra'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Eliminação rápida', missingParams) : undefined;
    const regra = rawRegra || 'Critério administrativo não especificado';
    const metaParts = [
      autor ? `Indicado por <a href="#/wiki/Usuário:${encodeURIComponent(autor.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-rose-800 dark:text-rose-200 hover:underline">${escapeTemplateHtml(autor)}</a>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Eliminação rápida}}: regra', missingParams, 'missing_required_param', 'Informe regra=... em {{Eliminação rápida}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Eliminação rápida">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold font-mono text-[11px] text-rose-700 dark:text-rose-300" aria-hidden="true">ER</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Marcação para eliminação rápida · ${escapeTemplateHtml(regra)}</div>
          <p class="m-0">Esta página aguarda eliminação imediata por administrador mediante critério objetivo.${motivo ? ` Justificativa: ${escapeTemplateHtml(motivo)}` : ''}</p>
          ${metaParts ? `<div class="text-[11px] text-rose-800/85 dark:text-rose-200/80">${metaParts}</div>` : ''}
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 168. {{Eliminação por consenso}} / {{EC}} / {{Afd}} / {{Páginas para eliminar}} / {{PE}}
  if (['eliminação por consenso', 'eliminacao por consenso', 'ec', 'afd', 'páginas para eliminar', 'paginas para eliminar', 'pe'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'artigo', 'page', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const prazo = getParam(call, ['prazo', 'duration', '3'], '7 dias');
    const status = getParam(call, ['status', 'situação', 'situacao', 'resultado'], 'Em discussão');
    const missingParams = !rawPagina ? ['página'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Eliminação por consenso', missingParams) : undefined;
    const pagina = rawPagina || pageTitle;
    const ecHref = `#/wiki/Wikipédia:Páginas_para_eliminar/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Eliminação por consenso}}: página', missingParams, 'missing_required_param', 'Informe página=... em {{Eliminação por consenso}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Eliminação por consenso">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold font-mono text-[11px] text-amber-700 dark:text-amber-300" aria-hidden="true">EC</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Eliminação por consenso · Status: ${escapeTemplateHtml(status)}</div>
          <p class="m-0">A permanência de <a href="${ecHref}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a> está em avaliação comunitária (<span class="tabular-nums">${escapeTemplateHtml(prazo)}</span>).${motivo ? ` Motivo: ${escapeTemplateHtml(motivo)}` : ''}</p>
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 169. {{Bloqueado}} / {{Bloqueio}} / {{Blocked}} / {{Indefblocked}} / {{Bloqueio de usuário}}
  if (['bloqueado', 'bloqueio', 'blocked', 'indefblocked', 'bloqueio de usuário', 'bloqueio de usuario'].includes(normalizedKey)) {
    const rawDuracao = getParam(call, ['duração', 'duracao', 'duration', 'tempo', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const tipo = getParam(call, ['tipo', 'abrangência', 'abrangencia', 'type'], 'total');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', 'by'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawDuracao ? 'duração' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueado', missingParams) : undefined;
    const duracao = rawDuracao || 'Prazo administrativo';
    const motivo = rawMotivo || 'Violação das normas comunitárias.';
    const metaParts = [
      `Abrangência: ${escapeTemplateHtml(tipo)}`,
      admin ? `Administrador: <a href="#/wiki/Usuário:${encodeURIComponent(admin.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(admin)}</a>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueado}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe duração=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin wiki-template-block not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Bloqueado">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold text-rose-700 dark:text-rose-300" aria-hidden="true">⊘</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Conta bloqueada administrativamente · Duração: <span class="tabular-nums">${escapeTemplateHtml(duracao)}</span></div>
          <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
          <div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${metaParts}</div>
          ${missingWarnHtml}
        </div>
      </section>`
    );
  }

  // 170. {{Aviso de bloqueio}} / {{Uw-block}} / {{Block warning}} / {{Último aviso administrativo}}
  if (['aviso de bloqueio', 'uw-block', 'block warning', 'último aviso administrativo', 'ultimo aviso administrativo'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], 'Último aviso');
    const pagina = getParam(call, ['página', 'pagina', 'page'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de bloqueio', missingParams) : undefined;
    const motivo = rawMotivo || 'Edições incompatíveis com as políticas editoriais.';
    const pageNote = pagina
      ? ` na página <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a>`
      : '';
    const dataNote = data ? ` · <span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de bloqueio}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Aviso de bloqueio}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Aviso de bloqueio">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⚠</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">${escapeTemplateHtml(nivel)} administrativo${dataNote}</div>
          <p class="m-0">A persistência da conduta (${escapeTemplateHtml(motivo)})${pageNote} poderá resultar em bloqueio de edição por um administrador.</p>
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 171. {{Bloqueio de IP}} / {{IP bloqueado}} / {{Rangeblock}} / {{Anonblock}} / {{Proxy aberto}}
  if (['bloqueio de ip', 'ip bloqueado', 'rangeblock', 'anonblock', 'proxy aberto'].includes(normalizedKey)) {
    const rawFaixa = getParam(call, ['faixa', 'ip', 'cidr', 'range', '1'], '');
    const rawDuracao = getParam(call, ['duração', 'duracao', 'duration', '2'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawFaixa ? 'faixa' : '', !rawDuracao ? 'duração' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio de IP', missingParams) : undefined;
    const faixa = rawFaixa || 'Endereço IP';
    const duracao = rawDuracao || 'Temporário';
    const motivo = rawMotivo || 'Bloqueio preventivo de edição anônima.';
    const dataNote = data ? ` · <span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio de IP}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe faixa=..., duração=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Bloqueio de IP">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold font-mono text-[11px] text-rose-700 dark:text-rose-300" aria-hidden="true">IP</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Bloqueio de faixa/IP: <span class="font-mono tabular-nums">${escapeTemplateHtml(faixa)}</span> · <span class="tabular-nums">${escapeTemplateHtml(duracao)}</span>${dataNote}</div>
          <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)} Usuários registrados podem solicitar isenção de bloqueio de IP caso sejam afetados indiretamente.</p>
          ${missingWarnHtml}
        </div>
      </section>`
    );
  }

  // 172. {{Bloqueio desfeito}} / {{Desbloqueado}} / {{Unblock}} / {{Desbloqueio}}
  if (['bloqueio desfeito', 'desbloqueado', 'unblock', 'desbloqueio'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio desfeito', missingParams) : undefined;
    const motivo = rawMotivo || 'Revisão administrativa deferida.';
    const meta = [
      admin ? `Desbloqueado por <a href="#/wiki/Usuário:${encodeURIComponent(admin.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(admin)}</a>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Bloqueio desfeito}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Bloqueio desfeito}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans flex items-start gap-3" role="note" data-template="Bloqueio desfeito">
        <span class="shrink-0 w-7 h-7 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-emerald-900/40 flex items-center justify-center font-bold text-emerald-700 dark:text-emerald-300" aria-hidden="true">✓</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Desbloqueio administrativo concedido</div>
          <p class="m-0"><strong>Justificativa:</strong> ${escapeTemplateHtml(motivo)}</p>
          ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
          ${missingWarnHtml}
        </div>
      </section>`
    );
  }

  // 173. {{Proteção em cascata}} / {{Cascade protection}} / {{Cascata}} / {{Pp-cascade}}
  if (['proteção em cascata', 'protecao em cascata', 'cascade protection', 'cascata', 'pp-cascade'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'source', 'page', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const missingParams = !rawOrigem ? ['origem'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção em cascata', missingParams) : undefined;
    const origem = rawOrigem || 'Página Principal';
    const origemHref = `#/wiki/${encodeURIComponent(origem.replace(/\s+/g, '_'))}`;
    const dataNote = data ? ` <span class="font-mono tabular-nums text-[11px] opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção em cascata}}: origem', missingParams, 'missing_required_param', 'Informe origem=... em {{Proteção em cascata}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox wiki-template-admin not-prose my-4 rounded-lg border border-indigo-300 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans flex items-start gap-3" role="note" data-template="Proteção em cascata">
        <span class="shrink-0 w-7 h-7 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white/90 dark:bg-indigo-900/40 flex items-center justify-center font-bold text-indigo-700 dark:text-indigo-300" aria-hidden="true">⛓</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Proteção em cascata ativa${dataNote}</div>
          <p class="m-0">Esta página encontra-se protegida apenas para administradores porque está transcluída em <a href="${origemHref}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(origem)}</a>, que possui proteção em cascata.</p>
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 174. {{Pedido de proteção}} / {{RFPP}} / {{Solicitação de proteção}} / {{Proteção solicitada}}
  if (['pedido de proteção', 'pedido de protecao', 'rfpp', 'solicitação de proteção', 'solicitacao de protecao', 'proteção solicitada', 'protecao solicitada'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawNivel = getParam(call, ['nível', 'nivel', 'level', '2'], '');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Em análise');
    const justificativa = getParam(call, ['justificativa', 'despacho', 'reason'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawNivel ? 'nível' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Pedido de proteção', missingParams) : undefined;
    const pagina = rawPagina || pageTitle;
    const nivel = rawNivel || 'semiproteção';
    const pageHref = `#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Pedido de proteção}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e nível=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Pedido de proteção">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Pedido de proteção · <a href="${pageHref}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a></div>
          <span class="font-semibold text-slate-700 dark:text-slate-200">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <div>Nível: <strong>${escapeTemplateHtml(nivel)}</strong>${justificativa ? ` · ${escapeTemplateHtml(justificativa)}` : ''}${admin ? ` · Responsável: <a href="#/wiki/Usuário:${encodeURIComponent(admin.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(admin)}</a>` : ''}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 175. {{Histórico fundido}} / {{História fundida}} / {{Merged history}} / {{Fusão de histórico}}
  if (['histórico fundido', 'historico fundido', 'história fundida', 'historia fundida', 'merged history', 'fusão de histórico', 'fusao de historico'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'source', '1'], '');
    const rawDestino = getParam(call, ['destino', 'target', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date', '4'], '');
    const missingParams = [!rawOrigem ? 'origem' : '', !rawDestino ? 'destino' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Histórico fundido', missingParams) : undefined;
    const origem = rawOrigem || 'Página de Origem';
    const destino = rawDestino || pageTitle;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Histórico fundido}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe origem=... e destino=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans flex items-start gap-3" data-template="Histórico fundido">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200" aria-hidden="true">⇄</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold text-slate-900 dark:text-slate-100">Fusão de histórico executada</div>
          <p class="m-0">As revisões de <a href="#/wiki/${encodeURIComponent(origem.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(origem)}</a> foram fundidas em <a href="#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a> para preservação de atribuição autoral.${admin ? ` Executado por ${escapeTemplateHtml(admin)}.` : ''}${data ? ` <span class="font-mono tabular-nums">(${escapeTemplateHtml(data)})</span>` : ''}</p>
          ${missingWarnHtml}
        </div>
      </section>`
    );
  }

  // 176. {{Ocultação de revisão}} / {{Supressão}} / {{Oversight}} / {{RevDel}}
  if (['ocultação de revisão', 'ocultacao de revisao', 'supressão', 'supressao', 'oversight', 'revdel'].includes(normalizedKey)) {
    const rawRev = getParam(call, ['revisão', 'revisao', 'rev', 'oldid', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'critério', 'criterio', 'reason', '2'], '');
    const resp = getParam(call, ['responsável', 'responsavel', 'supervisor', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawRev ? 'revisão' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Ocultação de revisão', missingParams) : undefined;
    const rev = rawRev || 'rev-1';
    const motivo = rawMotivo || 'Proteção de dados pessoais ou remoção de conteúdo suprimível.';
    const meta = [
      resp ? `Supervisor: ${escapeTemplateHtml(resp)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Ocultação de revisão}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe revisão=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/90 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1" data-template="Ocultação de revisão">
        <div class="font-bold text-slate-900 dark:text-slate-100">Revisão suprimida / ocultada · <span class="font-mono tabular-nums">${escapeTemplateHtml(rev)}</span></div>
        <p class="m-0"><strong>Critério:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 177. {{Decisão administrativa}} / {{Despacho administrativo}} / {{Admin decision}} / {{Pedido a administradores}}
  if (['decisão administrativa', 'decisao administrativa', 'despacho administrativo', 'admin decision', 'pedido a administradores'].includes(normalizedKey)) {
    const rawAssunto = getParam(call, ['assunto', 'objeto', 'subject', '1'], '');
    const rawDecisao = getParam(call, ['decisão', 'decisao', 'decision', 'status', '2'], '');
    const justificativa = getParam(call, ['justificativa', 'fundamentação', 'fundamentacao', 'reason'], '');
    const resp = getParam(call, ['responsável', 'responsavel', 'administrador', 'admin'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawAssunto ? 'assunto' : '', !rawDecisao ? 'decisão' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Decisão administrativa', missingParams) : undefined;
    const assunto = rawAssunto || 'Pedido administrativo';
    const decisao = rawDecisao || 'Em análise';
    const meta = [
      resp ? `Administrador: <a href="#/wiki/Usuário:${encodeURIComponent(resp.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(resp)}</a>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Decisão administrativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe assunto=... e decisão=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Decisão administrativa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Despacho Administrativo · ${escapeTemplateHtml(assunto)}</div>
          <span class="font-semibold text-slate-800 dark:text-slate-100">Decisão: ${escapeTemplateHtml(decisao)}</span>
        </div>
        ${justificativa ? `<p class="m-0 leading-relaxed">${escapeTemplateHtml(justificativa)}</p>` : ''}
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 178. {{Verificação de contas}} / {{CheckUser}} / {{CU}} / {{Inquérito CheckUser}}
  if (['verificação de contas', 'verificacao de contas', 'checkuser', 'cu', 'inquérito checkuser', 'inquerito checkuser'].includes(normalizedKey)) {
    const rawCaso = getParam(call, ['caso', 'case', 'inquérito', 'inquerito', '1'], '');
    const rawResultado = getParam(call, ['resultado', 'parecer', 'result', '2'], '');
    const verificador = getParam(call, ['verificador', 'checkuser', 'cu', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawCaso ? 'caso' : '', !rawResultado ? 'resultado' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Verificação de contas', missingParams) : undefined;
    const caso = rawCaso || 'Inquérito CheckUser';
    const resultado = rawResultado || 'Em análise';
    const meta = [
      verificador ? `Verificador: <a href="#/wiki/Usuário:${encodeURIComponent(verificador.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(verificador)}</a>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Verificação de contas}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe caso=... e resultado=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Verificação de contas">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold text-slate-900 dark:text-slate-100">Verificação CheckUser · ${escapeTemplateHtml(caso)}</div>
          <span class="font-semibold text-indigo-900 dark:text-indigo-200">Resultado: ${escapeTemplateHtml(resultado)}</span>
        </div>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 179. {{Estatuto concedido}} / {{Atribuição de estatuto}} / {{Userright}} / {{Adminship}} / {{Promoção de estatuto}}
  if (['estatuto concedido', 'atribuição de estatuto', 'atribuicao de estatuto', 'userright', 'adminship', 'promoção de estatuto', 'promocao de estatuto'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', 'right', 'grupo', '2'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', '3'], '');
    const consenso = getParam(call, ['consenso', 'votação', 'votacao', 'votos'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Estatuto concedido', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Administrador';
    const userHref = `#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}`;
    const meta = [
      consenso ? `Consenso: ${escapeTemplateHtml(consenso)}` : '',
      burocrata ? `Burocrata: <a href="#/wiki/Usuário:${encodeURIComponent(burocrata.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(burocrata)}</a>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Estatuto concedido}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e estatuto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans flex items-start gap-3" data-template="Estatuto concedido">
        <span class="shrink-0 w-7 h-7 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-emerald-900/40 flex items-center justify-center font-bold text-emerald-700 dark:text-emerald-300" aria-hidden="true">★</span>
        <div class="leading-relaxed space-y-1 flex-1 min-w-0">
          <div class="font-bold">Atribuição de estatuto de burocrata · ${escapeTemplateHtml(estatuto)}</div>
          <p class="m-0">A conta <a href="${userHref}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a> recebeu oficialmente as permissões de <strong>${escapeTemplateHtml(estatuto)}</strong>.</p>
          ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
          ${missingWarnHtml}
        </div>
      </section>`
    );
  }

  // 180. {{Remoção de estatuto}} / {{Desatribuição}} / {{Desysop}} / {{Remoção de flag}}
  if (['remoção de estatuto', 'remocao de estatuto', 'desatribuição', 'desatribuicao', 'desysop', 'remoção de flag', 'remocao de flag'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', 'right', 'grupo', '2'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '3'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Remoção de estatuto', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Administrador';
    const motivo = rawMotivo || 'Renúncia voluntária.';
    const meta = [
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Remoção de estatuto}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=..., estatuto=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1" data-template="Remoção de estatuto">
        <div class="font-bold text-slate-900 dark:text-slate-100">Remoção de estatuto · ${escapeTemplateHtml(estatuto)}</div>
        <p class="m-0">O estatuto de <strong>${escapeTemplateHtml(estatuto)}</strong> foi removido de <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>. <strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 181. {{Conta renomeada}} / {{Renomeação de conta}} / {{User renamed}} / {{SUL rename}}
  if (['conta renomeada', 'renomeação de conta', 'renomeacao de conta', 'user renamed', 'sul rename'].includes(normalizedKey)) {
    const rawAntigo = getParam(call, ['antigo', 'old', '1'], '');
    const rawNovo = getParam(call, ['novo', 'new', '2'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawAntigo ? 'antigo' : '', !rawNovo ? 'novo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Conta renomeada', missingParams) : undefined;
    const antigo = rawAntigo || 'ContaAnterior';
    const novo = rawNovo || 'ContaAtualizada';
    const meta = [
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Conta renomeada}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe antigo=... e novo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1" data-template="Conta renomeada">
        <div class="font-bold">Renomeação global de conta</div>
        <p class="m-0">A conta anteriormente identificada como <span class="font-mono">${escapeTemplateHtml(antigo)}</span> foi renomeada para <a href="#/wiki/Usuário:${encodeURIComponent(novo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(novo)}</a> com preservação integral do histórico.</p>
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 182. {{Conta de bot}} / {{Bot}} / {{Robô}} / {{Flag de bot}}
  if (['conta de bot', 'bot', 'robô', 'robo', 'flag de bot'].includes(normalizedKey)) {
    const rawOperador = getParam(call, ['operador', 'operator', 'mantenedor', '1'], '');
    const rawTarefa = getParam(call, ['tarefa', 'task', 'escopo', '2'], '');
    const status = getParam(call, ['status', 'estado', '3'], 'Ativo');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const aprovacao = getParam(call, ['aprovação', 'aprovacao', 'approval', 'pedido'], '');
    const missingParams = [!rawOperador ? 'operador' : '', !rawTarefa ? 'tarefa' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Conta de bot', missingParams) : undefined;
    const operador = rawOperador || 'Operador';
    const tarefa = rawTarefa || 'Manutenção automatizada autorizada.';
    const meta = [
      burocrata ? `Autorizado por: ${escapeTemplateHtml(burocrata)}` : '',
      aprovacao ? `Registro: ${escapeTemplateHtml(aprovacao)}` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Conta de bot}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe operador=... e tarefa=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Conta de bot">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Conta automatizada (Bot) · Operador: <a href="#/wiki/Usuário:${encodeURIComponent(operador.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(operador)}</a></div>
          <span class="font-semibold text-slate-700 dark:text-slate-200">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0"><strong>Tarefa autorizada:</strong> ${escapeTemplateHtml(tarefa)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 183. {{Pedido a burocrata}} / {{Solicitação a burocratas}} / {{Bureaucrat notice}} / {{Pedido de estatuto}}
  if (['pedido a burocrata', 'solicitação a burocratas', 'solicitacao a burocratas', 'bureaucrat notice', 'pedido de estatuto'].includes(normalizedKey)) {
    const rawSolicitante = getParam(call, ['solicitante', 'usuário', 'usuario', 'user', '1'], '');
    const rawTipo = getParam(call, ['tipo', 'solicitação', 'solicitacao', 'type', '2'], '');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Em análise');
    const despacho = getParam(call, ['despacho', 'parecer', 'reason'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const missingParams = [!rawSolicitante ? 'solicitante' : '', !rawTipo ? 'tipo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Pedido a burocrata', missingParams) : undefined;
    const solicitante = rawSolicitante || 'Solicitante';
    const tipo = rawTipo || 'Atribuição de estatuto';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Pedido a burocrata}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe solicitante=... e tipo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Pedido a burocrata">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Pedido aos Burocratas · ${escapeTemplateHtml(tipo)}</div>
          <span class="font-semibold text-slate-700 dark:text-slate-200">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <div>Solicitante: <a href="#/wiki/Usuário:${encodeURIComponent(solicitante.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(solicitante)}</a>${burocrata ? ` · Burocrata: ${escapeTemplateHtml(burocrata)}` : ''}</div>
        ${despacho ? `<p class="m-0 leading-relaxed"><strong>Despacho:</strong> ${escapeTemplateHtml(despacho)}</p>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 184. {{Conta alternativa}} / {{Sockpuppet}} / {{Fantoche}} / {{Conta legítima}} / {{Alt account}}
  if (['conta alternativa', 'sockpuppet', 'fantoche', 'conta legítima', 'conta legitima', 'alt account'].includes(normalizedKey)) {
    const rawPrincipal = getParam(call, ['conta_principal', 'conta principal', 'main', 'user', '1'], '');
    const rawSituacao = getParam(call, ['situação', 'situacao', 'status', '2'], '');
    const verificacao = getParam(call, ['verificação', 'verificacao', 'nota', 'note', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPrincipal ? 'conta_principal' : '', !rawSituacao ? 'situação' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Conta alternativa', missingParams) : undefined;
    const principal = rawPrincipal || 'ContaPrincipal';
    const situacao = rawSituacao || 'Autorizada';
    const isAbuse = /abuso|bloquead/i.test(situacao);
    const toneClasses = isAbuse
      ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 text-rose-950 dark:text-rose-100'
      : 'border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 text-slate-800 dark:text-slate-200';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Conta alternativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe conta_principal=... e situação=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border p-4 text-xs font-sans space-y-1 ${toneClasses}" data-template="Conta alternativa">
        <div class="font-bold">Conta alternativa · Situação: ${escapeTemplateHtml(situacao)}</div>
        <p class="m-0">Vinculada à conta principal <a href="#/wiki/Usuário:${encodeURIComponent(principal.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(principal)}</a>.${verificacao ? ` ${escapeTemplateHtml(verificacao)}` : ''}${data ? ` <span class="font-mono tabular-nums">(${escapeTemplateHtml(data)})</span>` : ''}</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 185. {{Proteção por criação}} / {{Salted}} / {{Protegida contra recriação}} / {{Pp-create}}
  if (['proteção por criação', 'protecao por criacao', 'salted', 'protegida contra recriação', 'protegida contra recriacao', 'pp-create'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], 'proteção total');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção por criação', missingParams) : undefined;
    const motivo = rawMotivo || 'Título protegido contra recriação indevida.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção por criação}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Proteção por criação}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1" data-template="Proteção por criação">
        <div class="font-bold">Título protegido contra recriação · Nível: ${escapeTemplateHtml(nivel)}</div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 186. {{Proteção de movimentação}} / {{Move protected}} / {{Pp-move}} / {{Movimentação protegida}}
  if (['proteção de movimentação', 'protecao de movimentacao', 'move protected', 'pp-move', 'movimentação protegida', 'movimentacao protegida'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], 'administradores');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', 'expiry'], 'indefinido');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção de movimentação', missingParams) : undefined;
    const motivo = rawMotivo || 'Prevenção contra renomeações indevidas.';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção de movimentação}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Proteção de movimentação}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-900 dark:text-slate-100 font-sans space-y-1" data-template="Proteção de movimentação">
        <div class="font-bold">Proteção de movimentação · Restrição: ${escapeTemplateHtml(nivel)} <span class="font-mono font-normal text-slate-500 dark:text-slate-400">(${escapeTemplateHtml(prazo)})</span></div>
        <p class="m-0">A renomeação desta página está restrita. <strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}${data ? ` <span class="font-mono tabular-nums text-slate-500 dark:text-slate-400">(${escapeTemplateHtml(data)})</span>` : ''}</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 187. {{Filtro de edições}} / {{AbuseFilter}} / {{Filtro de abuso}} / {{Disparo de filtro}}
  if (['filtro de edições', 'filtro de edicoes', 'abusefilter', 'filtro de abuso', 'disparo de filtro'].includes(normalizedKey)) {
    const rawFiltro = getParam(call, ['filtro', 'filter', 'regra', '1'], '');
    const acao = getParam(call, ['ação', 'acao', 'action', '2'], 'Etiquetado');
    const pagina = getParam(call, ['página', 'pagina', 'page', '3'], '');
    const usuario = getParam(call, ['usuário', 'usuario', 'user'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawFiltro ? ['filtro'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Filtro de edições', missingParams) : undefined;
    const filtro = rawFiltro || '#1 · Filtro editorial';
    const meta = [
      pagina ? `Página: <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a>` : '',
      usuario ? `Conta: <span class="font-mono">${escapeTemplateHtml(usuario)}</span>` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Filtro de edições}}: filtro', missingParams, 'missing_required_param', 'Informe filtro=... em {{Filtro de edições}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Filtro de edições">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Filtro automático de edições · ${escapeTemplateHtml(filtro)}</div>
          <span class="font-semibold text-amber-800 dark:text-amber-300">Ação: ${escapeTemplateHtml(acao)}</span>
        </div>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 188. {{Bloqueio parcial}} / {{Partial block}} / {{Bloqueio de página}} / {{Bloqueio de tópico}}
  if (['bloqueio parcial', 'partial block', 'bloqueio de página', 'bloqueio de pagina', 'bloqueio de tópico', 'bloqueio de topico'].includes(normalizedKey)) {
    const rawEscopo = getParam(call, ['escopo', 'página', 'pagina', 'scope', 'pages', '1'], '');
    const rawDuracao = getParam(call, ['duração', 'duracao', 'duration', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], 'Prevenção de conflito editorial localizado.');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawEscopo ? 'escopo' : '', !rawDuracao ? 'duração' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio parcial', missingParams) : undefined;
    const escopo = rawEscopo || 'Páginas especificadas';
    const duracao = rawDuracao || '15 dias';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio parcial}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe escopo=... e duração=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Bloqueio parcial">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Bloqueio administrativo parcial · Prazo: <span class="font-mono tabular-nums">${escapeTemplateHtml(duracao)}</span></div>
          <span class="font-medium">Escopo restrito</span>
        </div>
        <div><strong>Páginas / Domínios bloqueados:</strong> ${escapeTemplateHtml(escopo)}</div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 189. {{Isenção de bloqueio de IP}} / {{IPBE}} / {{IP block exempt}} / {{Isento de bloqueio}}
  if (['isenção de bloqueio de ip', 'isencao de bloqueio de ip', 'ipbe', 'ip block exempt', 'isento de bloqueio'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], 'Evitar bloqueio colateral de faixa de IP.');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const validade = getParam(call, ['validade', 'prazo', 'expiry'], '6 meses');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Isenção de bloqueio de IP', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      validade ? `Validade: ${escapeTemplateHtml(validade)}` : '',
      admin ? `Autorizado por: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Isenção de bloqueio de IP}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Isenção de bloqueio de IP}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1" data-template="Isenção de bloqueio de IP">
        <div class="font-bold">Privilégio IPBE · Isenção de bloqueio de IP concedida</div>
        <p class="m-0">A conta <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a> possui autorização IPBE. <strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 190. {{Revisão editorial}} / {{Páginas vigiadas}} / {{Sighted}} / {{Edição patrulhada}} / {{Patrolled}}
  if (['revisão editorial', 'revisao editorial', 'páginas vigiadas', 'paginas vigiadas', 'sighted', 'edição patrulhada', 'edicao patrulhada', 'patrolled'].includes(normalizedKey)) {
    const rawRevisao = getParam(call, ['revisão', 'revisao', 'rev', 'oldid', '1'], '');
    const pagina = getParam(call, ['página', 'pagina', 'page', '2'], '');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Verificada');
    const revisor = getParam(call, ['revisor', 'reviewer', 'admin'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawRevisao ? ['revisão'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Revisão editorial', missingParams) : undefined;
    const revisao = rawRevisao || 'rev-1';
    const diffHref = pagina
      ? `#/history/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}?diff=${encodeURIComponent(revisao)}`
      : '';
    const revDisplay = diffHref
      ? `<a href="${diffHref}" class="wiki-diff-link font-mono text-blue-700 dark:text-blue-400 hover:underline font-semibold">${escapeTemplateHtml(revisao)} (ver diff)</a>`
      : `<span class="font-mono font-semibold">${escapeTemplateHtml(revisao)}</span>`;
    const meta = [
      revisor ? `Revisor: ${escapeTemplateHtml(revisor)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Revisão editorial}}: revisão', missingParams, 'missing_required_param', 'Informe revisão=... em {{Revisão editorial}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/35 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1" data-template="Revisão editorial">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="font-bold">Patrulha / Revisão editorial · Status: ${escapeTemplateHtml(status)}</div>
          <div class="text-[11px]">Revisão: ${revDisplay}</div>
        </div>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 191. {{Restauro de página}} / {{Página restaurada}} / {{Undeleted}} / {{Restauração administrativa}}
  if (['restauro de página', 'restauro de pagina', 'página restaurada', 'pagina restaurada', 'undeleted', 'restauração administrativa', 'restauracao administrativa'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Restauro de página', missingParams) : undefined;
    const pagina = rawPagina || 'Página Restaurada';
    const motivo = rawMotivo || 'Restauração deferida após revisão administrativa.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Restauro de página}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/35 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1" data-template="Restauro de página">
        <div class="font-bold">Restauração administrativa de página</div>
        <p class="m-0">A página <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a> e seu histórico foram restaurados. <strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 192. {{Movimentação administrativa}} / {{Renomeação administrativa}} / {{Histórico movido}} / {{Página movida}}
  if (['movimentação administrativa', 'movimentacao administrativa', 'renomeação administrativa', 'renomeacao administrativa', 'histórico movido', 'historico movido', 'página movida', 'pagina movida'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'from', 'antigo', '1'], '');
    const rawDestino = getParam(call, ['destino', 'to', 'novo', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawOrigem ? 'origem' : '', !rawDestino ? 'destino' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Movimentação administrativa', missingParams) : undefined;
    const origem = rawOrigem || 'Título Anterior';
    const destino = rawDestino || 'Título Canônico';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Movimentação administrativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe origem=... e destino=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1" data-template="Movimentação administrativa">
        <div class="font-bold text-slate-900 dark:text-slate-100">Movimentação administrativa de título</div>
        <p class="m-0">Página movida de <span class="font-mono">${escapeTemplateHtml(origem)}</span> para <a href="#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a>.${motivo ? ` <strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}` : ''}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 193. {{Importação transwiki}} / {{Importado}} / {{Transwiki}} / {{Importação de histórico}}
  if (['importação transwiki', 'importacao transwiki', 'importado', 'transwiki', 'importação de histórico', 'importacao de historico'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'source', 'page', '1'], '');
    const rawProjeto = getParam(call, ['projeto', 'wiki', 'project', '2'], '');
    const importador = getParam(call, ['importador', 'importer', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawOrigem ? 'origem' : '', !rawProjeto ? 'projeto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Importação transwiki', missingParams) : undefined;
    const origem = rawOrigem || 'Página Original';
    const projeto = rawProjeto || 'MediaWiki XML';
    const meta = [
      importador ? `Importador: ${escapeTemplateHtml(importador)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Importação transwiki}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe origem=... e projeto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1" data-template="Importação transwiki">
        <div class="font-bold text-slate-900 dark:text-slate-100">Certificado de importação transwiki</div>
        <p class="m-0">Histórico importado de <strong>${escapeTemplateHtml(origem)}</strong> (${escapeTemplateHtml(projeto)}) preservando integralmente a autoria das revisões.</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 194. {{Encerramento de discussão}} / {{Discussão encerrada}} / {{Closed discussion}} / {{Arquivo de consenso}}
  if (['encerramento de discussão', 'encerramento de discussao', 'discussão encerrada', 'discussao encerrada', 'closed discussion', 'arquivo de consenso'].includes(normalizedKey)) {
    const rawResultado = getParam(call, ['resultado', 'result', 'decisão', 'decisao', '1'], '');
    const rawJustificativa = getParam(call, ['justificativa', 'resumo', 'reason', '2'], '');
    const encerrador = getParam(call, ['encerrador', 'closer', 'burocrata', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawResultado ? 'resultado' : '', !rawJustificativa ? 'justificativa' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Encerramento de discussão', missingParams) : undefined;
    const resultado = rawResultado || 'Consenso aprovado';
    const justificativa = rawJustificativa || 'Discussão encerrada conforme leitura do consenso.';
    const meta = [
      encerrador ? `Encerrado por: ${escapeTemplateHtml(encerrador)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Encerramento de discussão}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe resultado=... e justificativa=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Encerramento de discussão">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Discussão encerrada</div>
          <span class="font-semibold text-blue-700 dark:text-blue-400">Resultado: ${escapeTemplateHtml(resultado)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Conclusão:</strong> ${escapeTemplateHtml(justificativa)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 195. {{Sancionamento comunitário}} / {{Sanção editorial}} / {{Tópico banido}} / {{Restrição temática}} / {{Topic ban}}
  if (['sancionamento comunitário', 'sancionamento comunitario', 'sanção editorial', 'sancao editorial', 'tópico banido', 'topico banido', 'restrição temática', 'restricao tematica', 'topic ban'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawRestricao = getParam(call, ['restrição', 'restricao', 'sanção', 'sancao', 'topic', '2'], '');
    const duracao = getParam(call, ['duração', 'duracao', 'duration', 'vigência', 'vigencia', '3'], '6 meses');
    const decisao = getParam(call, ['decisão', 'decisao', 'decision', 'caso'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawRestricao ? 'restrição' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Sancionamento comunitário', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const restricao = rawRestricao || 'Restrição temática ativa.';
    const meta = [
      duracao ? `Vigência: <span class="font-mono tabular-nums">${escapeTemplateHtml(duracao)}</span>` : '',
      decisao ? `Deliberação: ${escapeTemplateHtml(decisao)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Sancionamento comunitário}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e restrição=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/85 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1" data-template="Sancionamento comunitário">
        <div class="font-bold">Sanção de restrição temática ou de interação</div>
        <p class="m-0">Aplica-se a <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>: ${escapeTemplateHtml(restricao)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 196. {{Aprovação de steward}} / {{Steward action}} / {{Ação global}} / {{Meta-wiki}} / {{Burocrata global}}
  if (['aprovação de steward', 'aprovacao de steward', 'steward action', 'ação global', 'acao global', 'meta-wiki', 'burocrata global'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawAcao = getParam(call, ['ação', 'acao', 'action', '2'], '');
    const justificativa = getParam(call, ['justificativa', 'reason', 'referência', 'referencia', '3'], '');
    const steward = getParam(call, ['steward', 'burocrata', 'responsável', 'responsavel'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawAcao ? 'ação' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aprovação de steward', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const acao = rawAcao || 'Ação administrativa global';
    const meta = [
      steward ? `Steward: ${escapeTemplateHtml(steward)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Aprovação de steward}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e ação=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1" data-template="Aprovação de steward">
        <div class="font-bold">Ação global de Steward / Burocrata Global · ${escapeTemplateHtml(acao)}</div>
        <p class="m-0">Conta envolvida: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>.${justificativa ? ` <strong>Referência:</strong> ${escapeTemplateHtml(justificativa)}` : ''}</p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 197. {{Diff}} / {{Dif}} / {{Especial:Diff}} / {{Comparar revisão}}
  if (['diff', 'dif', 'especial:diff', 'special:diff', 'comparar revisão', 'comparar revisao'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', 'artigo', '1'], '');
    const rawRevisao = getParam(call, ['revisão', 'revisao', 'rev', 'diff', '2'], '');
    const anterior = getParam(call, ['anterior', 'old', 'oldid', 'base', '3'], '');
    const rotulo = getParam(call, ['rótulo', 'rotulo', 'label', 'texto', '4'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawRevisao ? 'revisão' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Diff', missingParams) : undefined;

    if (missingParams.length > 0 && (!rawPagina || !rawRevisao)) {
      if (highlightDiagnostics) {
        return buildMissingParamHtml(
          `{{Diff}}: informe página e revisão`,
          missingParams,
          'missing_required_param',
          'Use {{Diff|página=MediaWiki|revisão=rev-2}}',
          diagId,
          true
        );
      }
      return '';
    }

    const encodedSlug = encodeURIComponent(rawPagina.replace(/\s+/g, '_'));
    const href = `#/history/${encodedSlug}?diff=${encodeURIComponent(rawRevisao)}${anterior ? `&old=${encodeURIComponent(anterior)}` : ''}`;
    const displayLabel = rotulo || `dif (${rawPagina} · ${rawRevisao})`;
    return `<a href="${escapeHtmlAttr(href)}" class="wiki-template-diff wiki-diff-link inline-flex items-center gap-1 font-mono text-xs text-blue-700 dark:text-blue-400 hover:underline font-medium" data-template="Diff" data-diff-slug="${escapeHtmlAttr(rawPagina)}" data-diff-rev="${escapeHtmlAttr(rawRevisao)}"${anterior ? ` data-diff-old="${escapeHtmlAttr(anterior)}"` : ''}>${escapeTemplateHtml(displayLabel)}</a>`;
  }

  // 198. {{Proteção de predefinição}} / {{Pp-template}} / {{Template protected}} / {{Editor de predefinições}}
  if (['proteção de predefinição', 'protecao de predefinicao', 'pp-template', 'template protected', 'editor de predefinições', 'editor de predefinicoes'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], 'editores de predefinições');
    const transclusoes = getParam(call, ['transclusões', 'transclusoes', 'uso', 'transclusions'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção de predefinição', missingParams) : undefined;
    const motivo = rawMotivo || 'Predefinição de alto uso protegida contra alterações indevidas.';
    const meta = [
      transclusoes ? `Alcance: <span class="font-mono tabular-nums">${escapeTemplateHtml(transclusoes)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção de predefinição}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Proteção de predefinição}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Proteção de predefinição">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Proteção de predefinição</div>
          <span class="font-medium">Nível: ${escapeTemplateHtml(nivel)}</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 199. {{Proteção estendida}} / {{Pp-extended}} / {{Extended protected}} / {{Autoconfirmados estendidos}}
  if (['proteção estendida', 'protecao estendida', 'pp-extended', 'extended protected', 'autoconfirmados estendidos'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', 'expiry', '2'], '30 dias');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção estendida', missingParams) : undefined;
    const motivo = rawMotivo || 'Edição restrita a usuários autoconfirmados estendidos.';
    const meta = [
      prazo ? `Prazo: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção estendida}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Proteção estendida}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Proteção estendida">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-sky-200/80 dark:border-sky-800/70">
          <div class="font-bold">Proteção estendida (30 dias / 500 edições)</div>
          <span class="font-medium">Autoconfirmados estendidos</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 200. {{Proteção pendente}} / {{Pp-pc}} / {{Pending changes}} / {{Alterações pendentes}} / {{Revisão pendente}}
  if (['proteção pendente', 'protecao pendente', 'pp-pc', 'pending changes', 'alterações pendentes', 'alteracoes pendentes', 'revisão pendente', 'revisao pendente'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], 'nível 1 (revisores)');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', 'expiry'], 'indefinido');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção pendente', missingParams) : undefined;
    const motivo = rawMotivo || 'Alterações não revisadas aguardam aprovação de revisor.';
    const meta = [
      prazo ? `Prazo: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção pendente}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Proteção pendente}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Proteção pendente">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Proteção de alterações pendentes</div>
          <span class="font-medium">${escapeTemplateHtml(nivel)}</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 201. {{Pedido de edição}} / {{Edit protected}} / {{EP}} / {{FPER}} / {{Pedido em página protegida}}
  if (['pedido de edição', 'pedido de edicao', 'edit protected', 'ep', 'fper', 'pedido em página protegida', 'pedido em pagina protegida'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawAlteracao = getParam(call, ['alteração', 'alteracao', 'mudança', 'mudanca', 'change', '2'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level'], 'proteção total');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Aberto');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawAlteracao ? 'alteração' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Pedido de edição', missingParams) : undefined;
    const pagina = rawPagina || 'Artigo Protegido';
    const alteracao = rawAlteracao || 'Solicitação de atualização consensual.';
    const meta = [
      `Proteção: ${escapeTemplateHtml(nivel)}`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Pedido de edição}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e alteração=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Pedido de edição">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Pedido de edição em página protegida · <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a></div>
          <span class="font-semibold text-blue-700 dark:text-blue-400">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Alteração solicitada:</strong> ${escapeTemplateHtml(alteracao)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 202. {{Pedido de desbloqueio}} / {{Desbloquear}} / {{Unblock request}} / {{Revisão de bloqueio}} / {{Appeal block}}
  if (['pedido de desbloqueio', 'desbloquear', 'unblock request', 'revisão de bloqueio', 'revisao de bloqueio', 'appeal block'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Pendente');
    const parecer = getParam(call, ['parecer', 'resposta', 'despacho'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Pedido de desbloqueio', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Solicitação de revisão administrativa.';
    const meta = [
      admin ? `Avaliador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Pedido de desbloqueio}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Pedido de desbloqueio">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Pedido de revisão de bloqueio · <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a></div>
          <span class="font-semibold text-amber-800 dark:text-amber-300">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Justificativa:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${parecer ? `<p class="m-0 leading-relaxed"><strong>Parecer:</strong> ${escapeTemplateHtml(parecer)}</p>` : ''}
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 203. {{Aviso de guerra de edições}} / {{Uw-3rr}} / {{3RR}} / {{Guerra de edições}} / {{Regra das três reversões}}
  if (['aviso de guerra de edições', 'aviso de guerra de edicoes', 'uw-3rr', '3rr', 'guerra de edições', 'guerra de edicoes', 'regra das três reversões', 'regra das tres reversoes'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const reversoes = getParam(call, ['reversões', 'reversoes', 'contagem', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawPagina ? ['página'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de guerra de edições', missingParams) : undefined;
    const pagina = rawPagina || 'Artigo em Disputa';
    const meta = [
      reversoes ? `Ocorrência: <span class="font-mono tabular-nums">${escapeTemplateHtml(reversoes)}</span>` : '',
      admin ? `Emitido por: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de guerra de edições}}: página', missingParams, 'missing_required_param', 'Informe página=... em {{Aviso de guerra de edições}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Aviso de guerra de edições">
        <div class="font-bold">Advertência · Regra das Três Reversões (3RR)</div>
        <p class="m-0 leading-relaxed">Foram detectadas reversões sucessivas em <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a>. Utilize a página de discussão para construir consenso antes de novas alterações.</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 204. {{Reversão administrativa}} / {{Rollback}} / {{Reversão em massa}} / {{Reversor}}
  if (['reversão administrativa', 'reversao administrativa', 'rollback', 'reversão em massa', 'reversao em massa', 'reversor'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const revisao = getParam(call, ['revisão', 'revisao', 'rev', 'diff', '3'], '');
    const responsavel = getParam(call, ['responsável', 'responsavel', 'reversor', 'admin'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Reversão administrativa', missingParams) : undefined;
    const pagina = rawPagina || 'Artigo';
    const motivo = rawMotivo || 'Reversão administrativa para versão íntegra.';
    const diffHref = revisao
      ? `#/history/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}?diff=${encodeURIComponent(revisao)}`
      : '';
    const meta = [
      diffHref ? `<a href="${escapeHtmlAttr(diffHref)}" class="wiki-diff-link font-mono text-blue-700 dark:text-blue-400 hover:underline font-semibold">${escapeTemplateHtml(revisao)} (ver diff)</a>` : '',
      responsavel ? `Executor: ${escapeTemplateHtml(responsavel)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Reversão administrativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Reversão administrativa">
        <div class="font-bold text-slate-900 dark:text-slate-100">Reversão administrativa (Rollback) · <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a></div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 205. {{Lista negra de spam}} / {{Spam blacklist}} / {{SBL}} / {{Bloqueio de domínio}}
  if (['lista negra de spam', 'spam blacklist', 'sbl', 'bloqueio de domínio', 'bloqueio de dominio'].includes(normalizedKey)) {
    const rawDominio = getParam(call, ['domínio', 'dominio', 'domain', 'url', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const referencia = getParam(call, ['referência', 'referencia', 'ref', 'pedido'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawDominio ? 'domínio' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista negra de spam', missingParams) : undefined;
    const dominio = rawDominio || 'dominio-bloqueado.invalid';
    const motivo = rawMotivo || 'Inclusão preventiva por envio repetido de spam.';
    const meta = [
      referencia ? `Referência: <span class="font-mono">${escapeTemplateHtml(referencia)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Lista negra de spam}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe domínio=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/30 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Lista negra de spam">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200/80 dark:border-rose-800/70">
          <div class="font-bold">Filtro Global de Ligações (Spam-blacklist)</div>
          <span class="font-mono font-semibold">${escapeTemplateHtml(dominio)}</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 206. {{Supressão de conta}} / {{HideUser}} / {{Ocultação de usuário}} / {{Oversight de conta}}
  if (['supressão de conta', 'supressao de conta', 'hideuser', 'ocultação de usuário', 'ocultacao de usuario', 'oversight de conta'].includes(normalizedKey)) {
    const rawId = getParam(call, ['identificador', 'caso', 'referência', 'referencia', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const supervisor = getParam(call, ['supervisor', 'oversight', 'steward', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawId ? 'identificador' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Supressão de conta', missingParams) : undefined;
    const identificador = rawId || 'Conta suprimida';
    const motivo = rawMotivo || 'Supressão administrativa via HideUser.';
    const meta = [
      supervisor ? `Supervisor: ${escapeTemplateHtml(supervisor)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Supressão de conta}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe identificador=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Supressão de conta">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Supressão de nome de usuário (HideUser)</div>
          <span class="font-mono font-semibold">${escapeTemplateHtml(identificador)}</span>
        </div>
        <p class="m-0"><strong>Critério de privacidade:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 207. {{Conta trancada globalmente}} / {{Locked}} / {{Global lock}} / {{Bloqueio global}} / {{Conta bloqueada globalmente}}
  if (['conta trancada globalmente', 'locked', 'global lock', 'bloqueio global', 'conta bloqueada globalmente'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const steward = getParam(call, ['steward', 'responsável', 'responsavel', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Conta trancada globalmente', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Conta trancada globalmente em toda a rede wiki.';
    const meta = [
      steward ? `Steward: ${escapeTemplateHtml(steward)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Conta trancada globalmente}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/85 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Conta trancada globalmente">
        <div class="font-bold">Conta unificada trancada globalmente (Global Lock)</div>
        <p class="m-0">A conta <span class="font-semibold">${escapeTemplateHtml(usuario)}</span> está bloqueada em todos os projetos associados. <strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 208. {{Administrador de interface}} / {{IntAdmin}} / {{Interface admin}} / {{Admin de interface}} / {{Editor de interface}}
  if (['administrador de interface', 'intadmin', 'interface admin', 'admin de interface', 'editor de interface'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const acao = getParam(call, ['ação', 'acao', 'action', 'status', '2'], 'Concedido');
    const escopo = getParam(call, ['escopo', 'scope'], 'CSS/JS global do site');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Administrador de interface', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      escopo ? `Escopo: ${escapeTemplateHtml(escopo)}` : '',
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Administrador de interface}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Administrador de interface}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Administrador de interface">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto Técnico · Administrador de Interface</div>
          <span class="font-semibold">Ação: ${escapeTemplateHtml(acao)}</span>
        </div>
        <p class="m-0">Titular: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>.</p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 209. {{Usurpação de conta}} / {{User usurpation}} / {{CHU usurp}} / {{Usurpação de nome}}
  if (['usurpação de conta', 'usurpacao de conta', 'user usurpation', 'chu usurp', 'usurpação de nome', 'usurpacao de nome'].includes(normalizedKey)) {
    const rawConta = getParam(call, ['conta', 'alvo', 'target', '1'], '');
    const rawSolicitante = getParam(call, ['solicitante', 'requerente', 'user', '2'], '');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Em análise');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawConta ? 'conta' : '', !rawSolicitante ? 'solicitante' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Usurpação de conta', missingParams) : undefined;
    const conta = rawConta || 'ContaAlvo';
    const solicitante = rawSolicitante || 'Solicitante';
    const meta = [
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Usurpação de conta}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe conta=... e solicitante=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Usurpação de conta">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Usurpação / Reatribuição de conta</div>
          <span class="font-semibold text-blue-700 dark:text-blue-400">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0">Identificador alvo: <span class="font-mono font-semibold">${escapeTemplateHtml(conta)}</span> · Requerente: <a href="#/wiki/Usuário:${encodeURIComponent(solicitante.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(solicitante)}</a></p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 210. {{Teste de bot}} / {{Bot trial}} / {{Auditoria de bot}} / {{BAG trial}}
  if (['teste de bot', 'bot trial', 'auditoria de bot', 'bag trial'].includes(normalizedKey)) {
    const rawRobo = getParam(call, ['robô', 'robo', 'bot', '1'], '');
    const rawOperador = getParam(call, ['operador', 'operator', 'user', '2'], '');
    const edicoes = getParam(call, ['edições', 'edicoes', 'limite', 'edits', '3'], '50 edições');
    const status = getParam(call, ['status', 'situação', 'situacao'], 'Em testes');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawRobo ? 'robô' : '', !rawOperador ? 'operador' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Teste de bot', missingParams) : undefined;
    const robo = rawRobo || 'MeuBot';
    const operador = rawOperador || 'Operador';
    const meta = [
      `Cota de teste: <span class="font-mono tabular-nums">${escapeTemplateHtml(edicoes)}</span>`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Teste de bot}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe robô=... e operador=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Teste de bot">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Autorização de testes de bot · <span class="font-mono">${escapeTemplateHtml(robo)}</span></div>
          <span class="font-semibold text-slate-700 dark:text-slate-200">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0">Operador supervisor: <a href="#/wiki/Usuário:${encodeURIComponent(operador.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(operador)}</a>.</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 211. {{Inatividade administrativa}} / {{Inactive admin}} / {{Revisão por inatividade}} / {{Desnomeação por inatividade}}
  if (['inatividade administrativa', 'inactive admin', 'revisão por inatividade', 'revisao por inatividade', 'desnomeação por inatividade', 'desnomeacao por inatividade'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', 'cargo', '2'], '');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', 'deadline', '3'], '30 dias');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Inatividade administrativa', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Administrador';
    const meta = [
      `Prazo: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Inatividade administrativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e estatuto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Inatividade administrativa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Aviso de revisão por inatividade</div>
          <span class="font-semibold">Estatuto: ${escapeTemplateHtml(estatuto)}</span>
        </div>
        <p class="m-0">A conta <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a> atingiu o período de inatividade regulamentar e terá as permissões revistas após o prazo.</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 212. {{Lista negra de títulos}} / {{Title blacklist}} / {{Filtro de títulos}} / {{Blacklist de títulos}}
  if (['lista negra de títulos', 'lista negra de titulos', 'title blacklist', 'filtro de títulos', 'filtro de titulos', 'blacklist de títulos', 'blacklist de titulos'].includes(normalizedKey)) {
    const rawPadrao = getParam(call, ['padrão', 'padrao', 'regex', 'regra', 'pattern', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPadrao ? 'padrão' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista negra de títulos', missingParams) : undefined;
    const padrao = rawPadrao || '^TítuloProibido.*';
    const motivo = rawMotivo || 'Prevenção de criação de títulos abusivos.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Lista negra de títulos}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe padrão=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/30 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Lista negra de títulos">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200/80 dark:border-rose-800/70">
          <div class="font-bold">Filtro de Títulos (Titleblacklist)</div>
          <code class="font-mono text-[11px] font-semibold">${escapeTemplateHtml(padrao)}</code>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 213. {{Bloqueio automático}} / {{Autoblock}} / {{Autobloqueio}} / {{Bloqueio colateral}}
  if (['bloqueio automático', 'bloqueio automatico', 'autoblock', 'autobloqueio', 'bloqueio colateral'].includes(normalizedKey)) {
    const rawId = getParam(call, ['id_bloqueio', 'id', 'bloqueio', 'autoblock', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', 'resolução', 'resolucao', '2'], '');
    const usuario = getParam(call, ['usuário', 'usuario', 'user', '3'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawId ? 'id_bloqueio' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio automático', missingParams) : undefined;
    const idBloqueio = rawId || '#1000';
    const motivo = rawMotivo || 'Bloqueio automático temporário herdado de sessão anterior.';
    const meta = [
      usuario ? `Conta: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio automático}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe id_bloqueio=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Bloqueio automático">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Bloqueio automático do sistema (Autoblock)</div>
          <span class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(idBloqueio)}</span>
        </div>
        <p class="m-0"><strong>Registro:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 214. {{Alteração de filtro global}} / {{Global abuse filter}} / {{Filtro global}} / {{GlobalFilter}}
  if (['alteração de filtro global', 'alteracao de filtro global', 'global abuse filter', 'filtro global', 'globalfilter'].includes(normalizedKey)) {
    const rawFiltro = getParam(call, ['filtro', 'filter', '1'], '');
    const acao = getParam(call, ['ação', 'acao', 'action', '2'], 'Ativado (etiquetar)');
    const escopo = getParam(call, ['escopo', 'scope', 'wikis', '3'], 'Todas as wikis');
    const steward = getParam(call, ['steward', 'responsável', 'responsavel', 'admin'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawFiltro ? ['filtro'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Alteração de filtro global', missingParams) : undefined;
    const filtro = rawFiltro || 'Filtro Global #1';
    const meta = [
      escopo ? `Escopo: ${escapeTemplateHtml(escopo)}` : '',
      steward ? `Steward: ${escapeTemplateHtml(steward)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Alteração de filtro global}}: filtro', missingParams, 'missing_required_param', 'Informe filtro=... em {{Alteração de filtro global}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Alteração de filtro global">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Filtro Global de Abuso · ${escapeTemplateHtml(filtro)}</div>
          <span class="font-semibold">Ação: ${escapeTemplateHtml(acao)}</span>
        </div>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 215. {{Edição em massa autorizada}} / {{Mass edit}} / {{AWB}} / {{AutoWikiBrowser}} / {{Edição semiautomática}}
  if (['edição em massa autorizada', 'edicao em massa autorizada', 'mass edit', 'awb', 'autowikibrowser', 'edição semiautomática', 'edicao semiautomatica'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEscopo = getParam(call, ['escopo', 'scope', 'tarefa', '2'], '');
    const ferramenta = getParam(call, ['ferramenta', 'tool', '3'], 'AutoWikiBrowser (AWB)');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEscopo ? 'escopo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Edição em massa autorizada', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const escopo = rawEscopo || 'Manutenção editorial assistida.';
    const meta = [
      admin ? `Autorizado por: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Edição em massa autorizada}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e escopo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Edição em massa autorizada">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Autorização de edição em lote · ${escapeTemplateHtml(ferramenta)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Escopo aprovado:</strong> ${escapeTemplateHtml(escopo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 216. {{Verificador de contas nomeado}} / {{CheckUser appointed}} / {{Acesso CheckUser}} / {{Flag CheckUser}}
  if (['verificador de contas nomeado', 'checkuser appointed', 'acesso checkuser', 'flag checkuser'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const acao = getParam(call, ['ação', 'acao', 'action', '2'], 'Concedido');
    const quorum = getParam(call, ['quórum', 'quorum', 'consenso', '3'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', 'steward'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Verificador de contas nomeado', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      quorum ? `Quórum: ${escapeTemplateHtml(quorum)}` : '',
      burocrata ? `Burocrata / Steward: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Verificador de contas nomeado}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Verificador de contas nomeado}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Verificador de contas nomeado">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto de Verificador de Contas (CheckUser)</div>
          <span class="font-semibold">Ação: ${escapeTemplateHtml(acao)}</span>
        </div>
        <p class="m-0">Titular designado: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>.</p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 217. {{Supervisor nomeado}} / {{Oversight appointed}} / {{Supressor}} / {{Suppressor}}
  if (['supervisor nomeado', 'oversight appointed', 'supressor', 'suppressor'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const acao = getParam(call, ['ação', 'acao', 'action', '2'], 'Concedido');
    const mandato = getParam(call, ['mandato', 'vigência', 'vigencia', 'term', '3'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', 'steward'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Supervisor nomeado', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      mandato ? `Mandato: <span class="font-mono tabular-nums">${escapeTemplateHtml(mandato)}</span>` : '',
      burocrata ? `Burocrata / Steward: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Supervisor nomeado}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Supervisor nomeado}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Supervisor nomeado">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto de Supervisor (Oversight / Supressão)</div>
          <span class="font-semibold">Ação: ${escapeTemplateHtml(acao)}</span>
        </div>
        <p class="m-0">Titular autorizado: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>.</p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 218. {{Pedido de verificação}} / {{SPI}} / {{Sockpuppet investigation}} / {{Investigação de fantoches}} / {{Suspeita de sockpuppet}}
  if (['pedido de verificação', 'pedido de verificacao', 'spi', 'sockpuppet investigation', 'investigação de fantoches', 'investigacao de fantoches', 'suspeita de sockpuppet'].includes(normalizedKey)) {
    const rawSuspeita = getParam(call, ['conta_suspeita', 'conta', 'suspeita', 'usuário', 'usuario', '1'], '');
    const rawIndicios = getParam(call, ['indícios', 'indicios', 'evidências', 'evidencias', 'motivo', '2'], '');
    const status = getParam(call, ['status', 'situação', 'situacao', '3'], 'Aberto');
    const relator = getParam(call, ['relator', 'solicitante', 'user'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawSuspeita ? 'conta_suspeita' : '', !rawIndicios ? 'indícios' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Pedido de verificação', missingParams) : undefined;
    const suspeita = rawSuspeita || 'ContaSuspeita';
    const indicios = rawIndicios || 'Indícios comportamentais anexados para verificação.';
    const meta = [
      relator ? `Relator: ${escapeTemplateHtml(relator)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Pedido de verificação}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe conta_suspeita=... e indícios=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Pedido de verificação">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Pedido de investigação CheckUser (SPI) · <a href="#/wiki/Usuário:${encodeURIComponent(suspeita.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(suspeita)}</a></div>
          <span class="font-semibold text-amber-800 dark:text-amber-300">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Indícios:</strong> ${escapeTemplateHtml(indicios)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 219. {{Arquivamento administrativo}} / {{Speedy close}} / {{Encerramento rápido}} / {{NAC}} / {{Close as snow}}
  if (['arquivamento administrativo', 'speedy close', 'encerramento rápido', 'encerramento rapido', 'nac', 'close as snow'].includes(normalizedKey)) {
    const rawDiscussao = getParam(call, ['discussão', 'discussao', 'página', 'pagina', 'topic', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const encerrador = getParam(call, ['encerrador', 'closer', 'burocrata', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawDiscussao ? 'discussão' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Arquivamento administrativo', missingParams) : undefined;
    const discussao = rawDiscussao || 'Discussão comunitária';
    const motivo = rawMotivo || 'Arquivado administrativamente por consenso inequívoco.';
    const meta = [
      encerrador ? `Encerrado por: ${escapeTemplateHtml(encerrador)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Arquivamento administrativo}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe discussão=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Arquivamento administrativo">
        <div class="font-bold text-slate-900 dark:text-slate-100">Arquivamento rápido administrativo · ${escapeTemplateHtml(discussao)}</div>
        <p class="m-0"><strong>Fundamentação:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 220. {{Isenção de filtro de taxa}} / {{Confirmed}} / {{Confirmado}} / {{Autoconfirmado manual}} / {{Flood flag}}
  if (['isenção de filtro de taxa', 'isencao de filtro de taxa', 'confirmed', 'confirmado', 'autoconfirmado manual', 'flood flag'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const tipo = getParam(call, ['tipo', 'flag', 'estatuto', '2'], 'Flood flag (edição silenciosa)');
    const duracao = getParam(call, ['duração', 'duracao', 'duration', '3'], '24 horas');
    const motivo = getParam(call, ['motivo', 'reason'], '');
    const admin = getParam(call, ['administrador', 'admin', 'burocrata'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Isenção de filtro de taxa', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      duracao ? `Validade: <span class="font-mono tabular-nums">${escapeTemplateHtml(duracao)}</span>` : '',
      admin ? `Concedida por: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Isenção de filtro de taxa}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Isenção de filtro de taxa}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Isenção de filtro de taxa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-sky-200/80 dark:border-sky-800/70">
          <div class="font-bold">${escapeTemplateHtml(tipo)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        ${motivo ? `<p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>` : ''}
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 221. {{Mediação administrativa}} / {{Admin mediation}} / {{Aviso de mediação}} / {{Disputa mediada}}
  if (['mediação administrativa', 'mediacao administrativa', 'admin mediation', 'aviso de mediação', 'aviso de mediacao', 'disputa mediada'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawMediador = getParam(call, ['mediador', 'administrador', 'admin', '2'], '');
    const termos = getParam(call, ['termos', 'regras', 'terms', '3'], '');
    const status = getParam(call, ['status', 'situação', 'situacao'], 'Em mediação');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawMediador ? 'mediador' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Mediação administrativa', missingParams) : undefined;
    const pagina = rawPagina || 'Página em Mediação';
    const mediador = rawMediador || 'Mediador';
    const meta = [
      `Mediador: ${escapeTemplateHtml(mediador)}`,
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Mediação administrativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e mediador=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Mediação administrativa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-sky-200/80 dark:border-sky-800/70">
          <div class="font-bold">Mediação administrativa ativa · <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a></div>
          <span class="font-semibold">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        ${termos ? `<p class="m-0 leading-relaxed"><strong>Regras da mediação:</strong> ${escapeTemplateHtml(termos)}</p>` : ''}
        <div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 222. {{Revisão de eliminação}} / {{DRV}} / {{Deletion review}} / {{Pedido de revisão de eliminação}}
  if (['revisão de eliminação', 'revisao de eliminacao', 'drv', 'deletion review', 'pedido de revisão de eliminação', 'pedido de revisao de eliminacao'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawDecisaoOriginal = getParam(call, ['decisão_original', 'decisao_original', 'origem', '2'], '');
    const status = getParam(call, ['status', 'resultado', '3'], 'Em revisão');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawDecisaoOriginal ? 'decisão_original' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Revisão de eliminação', missingParams) : undefined;
    const pagina = rawPagina || 'Artigo';
    const decisaoOriginal = rawDecisaoOriginal || 'Eliminação administrativa anterior';
    const meta = [
      admin ? `Avaliador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Revisão de eliminação}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e decisão_original=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Revisão de eliminação">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Revisão de eliminação (DRV) · ${escapeTemplateHtml(pagina)}</div>
          <span class="font-semibold text-blue-700 dark:text-blue-400">Resultado: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0"><strong>Ato contestado:</strong> ${escapeTemplateHtml(decisaoOriginal)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 223. {{Fusão de contas}} / {{User merge}} / {{Unificação de conta}} / {{SUL merge}}
  if (['fusão de contas', 'fusao de contas', 'user merge', 'unificação de conta', 'unificacao de conta', 'sul merge'].includes(normalizedKey)) {
    const rawLocal = getParam(call, ['conta_local', 'origem', 'from', '1'], '');
    const rawDestino = getParam(call, ['conta_destino', 'destino', 'to', '2'], '');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', '3'], '');
    const status = getParam(call, ['status', 'situação', 'situacao'], 'Concluída');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawLocal ? 'conta_local' : '', !rawDestino ? 'conta_destino' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Fusão de contas', missingParams) : undefined;
    const local = rawLocal || 'ContaOrigem';
    const destino = rawDestino || 'ContaDestino';
    const meta = [
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Fusão de contas}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe conta_local=... e conta_destino=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Fusão de contas">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Fusão / Unificação de conta SUL</div>
          <span class="font-semibold text-emerald-700 dark:text-emerald-400">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0">Conta legada <span class="font-mono">${escapeTemplateHtml(local)}</span> unificada em <a href="#/wiki/Usuário:${encodeURIComponent(destino.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a>.</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 224. {{Registro de importação em massa}} / {{Bulk import}} / {{Importação XML}} / {{Importador}}
  if (['registro de importação em massa', 'registro de importacao em massa', 'bulk import', 'importação xml', 'importacao xml', 'importador'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'xml', 'fonte', 'source', '1'], '');
    const rawResponsavel = getParam(call, ['responsável', 'responsavel', 'importador', 'burocrata', '2'], '');
    const quantidade = getParam(call, ['quantidade', 'volume', 'count', '3'], 'Lote XML completo');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawOrigem ? 'origem' : '', !rawResponsavel ? 'responsável' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Registro de importação em massa', missingParams) : undefined;
    const origem = rawOrigem || 'Pacote XML';
    const responsavel = rawResponsavel || 'Importador';
    const meta = [
      `Executor: ${escapeTemplateHtml(responsavel)}`,
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Registro de importação em massa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe origem=... e responsável=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Registro de importação em massa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Importação em massa (XML) · ${escapeTemplateHtml(origem)}</div>
          <span class="font-mono tabular-nums text-[11px] font-semibold">${escapeTemplateHtml(quantidade)}</span>
        </div>
        <div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 225. {{Renúncia de estatuto}} / {{Admin resignation}} / {{Self desysop}} / {{Retorno voluntário}} / {{Desnomeação voluntária}}
  if (['renúncia de estatuto', 'renuncia de estatuto', 'admin resignation', 'self desysop', 'retorno voluntário', 'retorno voluntario', 'desnomeação voluntária', 'desnomeacao voluntaria'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', 'cargo', '2'], '');
    const condicao = getParam(call, ['condição', 'condicao', 'status', '3'], 'Em boas condições (good standing)');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Renúncia de estatuto', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Administrador';
    const meta = [
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Renúncia de estatuto}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e estatuto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Renúncia de estatuto">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Renúncia voluntária de estatuto · ${escapeTemplateHtml(estatuto)}</div>
          <span class="font-medium text-emerald-700 dark:text-emerald-400">${escapeTemplateHtml(condicao)}</span>
        </div>
        <p class="m-0">Titular: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a> devolveu as ferramentas administrativas voluntariamente.</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 226. {{Semiproteção}} / {{Pp-semi}} / {{Pp-semi-indef}} / {{Semi-protected}}
  if (['semiproteção', 'semiprotecao', 'pp-semi', 'pp-semi-indef', 'semi-protected'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', 'expiry', '2'], '14 dias');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Semiproteção', missingParams) : undefined;
    const motivo = rawMotivo || 'Prevenção de vandalismo por contas não autoconfirmadas.';
    const meta = [
      prazo ? `Prazo: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Semiproteção}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Semiproteção}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/85 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Semiproteção">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Página semiprotegida</div>
          <span class="font-semibold">Acesso restrito a contas autoconfirmadas</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 227. {{Proteção total}} / {{Pp-protected}} / {{Proteção completa}} / {{Full protection}}
  if (['proteção total', 'protecao total', 'pp-protected', 'proteção completa', 'protecao completa', 'full protection'].includes(normalizedKey)) {
    const rawMotivo = getParam(call, ['motivo', 'reason', '1'], '');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', 'expiry', '2'], '7 dias');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawMotivo ? ['motivo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção total', missingParams) : undefined;
    const motivo = rawMotivo || 'Guerra de edições ou proteção institucional de conteúdo.';
    const meta = [
      prazo ? `Prazo: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Proteção total}}: motivo', missingParams, 'missing_required_param', 'Informe motivo=... em {{Proteção total}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Proteção total">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Página sob proteção total</div>
          <span class="font-semibold">Edição restrita a administradores</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 228. {{Desproteção de página}} / {{Unprotect}} / {{Página desprotegida}} / {{Unprotected}}
  if (['desproteção de página', 'desprotecao de pagina', 'unprotect', 'página desprotegida', 'pagina desprotegida', 'unprotected'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Desproteção de página', missingParams) : undefined;
    const pagina = rawPagina || 'Página';
    const motivo = rawMotivo || 'Restrição removida após estabilização editorial.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Desproteção de página}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Desproteção de página">
        <div class="font-bold">Proteção administrativa removida · <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a></div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 229. {{Bloqueio de proxy aberto}} / {{Open proxy}} / {{Proxy bloqueado}} / {{Blocked proxy}} / {{VPN block}}
  if (['bloqueio de proxy aberto', 'open proxy', 'proxy bloqueado', 'blocked proxy', 'vpn block'].includes(normalizedKey)) {
    const rawFaixa = getParam(call, ['faixa', 'ip', 'cidr', 'range', '1'], '');
    const rawDuracao = getParam(call, ['duração', 'duracao', 'prazo', 'duration', '2'], '');
    const servico = getParam(call, ['serviço', 'servico', 'tipo', 'service', '3'], 'Proxy aberto / VPN pública');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawFaixa ? 'faixa' : '', !rawDuracao ? 'duração' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio de proxy aberto', missingParams) : undefined;
    const faixa = rawFaixa || '198.51.100.1';
    const duracao = rawDuracao || '2 anos';
    const meta = [
      `Serviço: ${escapeTemplateHtml(servico)}`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio de proxy aberto}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe faixa=... e duração=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Bloqueio de proxy aberto">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Bloqueio de proxy aberto / anonimizador</div>
          <code class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(faixa)}</code>
        </div>
        <p class="m-0"><strong>Validade técnica:</strong> <span class="font-mono tabular-nums">${escapeTemplateHtml(duracao)}</span> (editores afetados podem solicitar isenção de bloqueio de IP).</p>
        <div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 230. {{Bloqueio por vandalismo}} / {{Uw-vaublock}} / {{Vandalismo exclusivo}} / {{Vandal-only block}}
  if (['bloqueio por vandalismo', 'uw-vaublock', 'vandalismo exclusivo', 'vandal-only block'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio por vandalismo', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Conta utilizada exclusivamente para vandalismo.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio por vandalismo}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Bloqueio por vandalismo">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Bloqueio indefinido por vandalismo exclusivo</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 231. {{Aviso de conta imprópria}} / {{Uw-ublock}} / {{Nome impróprio}} / {{Username block}}
  if (['aviso de conta imprópria', 'aviso de conta impropria', 'uw-ublock', 'nome impróprio', 'nome improprio', 'username block'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawCriterio = getParam(call, ['critério', 'criterio', 'motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawCriterio ? 'critério' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de conta imprópria', missingParams) : undefined;
    const usuario = rawUsuario || 'ContaImpropria';
    const criterio = rawCriterio || 'Violação da política de nomes de usuário.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Aviso de conta imprópria}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e critério=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Aviso de conta imprópria">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Bloqueio preventivo por nome de usuário impróprio</div>
          <span class="font-mono text-[11px] font-semibold">${escapeTemplateHtml(usuario)}</span>
        </div>
        <p class="m-0"><strong>Enquadramento:</strong> ${escapeTemplateHtml(criterio)} O titular pode solicitar renomeação a um burocrata.</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 232. {{Omissão de redirecionamento}} / {{Suppress redirect}} / {{Supressão de redirecionamento}} / {{Move without redirect}}
  if (['omissão de redirecionamento', 'omissao de redirecionamento', 'suppress redirect', 'supressão de redirecionamento', 'supressao de redirecionamento', 'move without redirect'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'from', 'antigo', '1'], '');
    const rawDestino = getParam(call, ['destino', 'to', 'novo', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], 'Suprimido redirecionamento desnecessário.');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawOrigem ? 'origem' : '', !rawDestino ? 'destino' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Omissão de redirecionamento', missingParams) : undefined;
    const origem = rawOrigem || 'Título Anterior';
    const destino = rawDestino || 'Título Correto';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Omissão de redirecionamento}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe origem=... e destino=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Omissão de redirecionamento">
        <div class="font-bold text-slate-900 dark:text-slate-100">Movimentação sem redirecionamento (suppressredirect)</div>
        <p class="m-0"><span class="line-through text-slate-500 dark:text-slate-400">${escapeTemplateHtml(origem)}</span> → <a href="#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a></p>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 233. {{Eliminação em massa}} / {{Nuke}} / {{Eliminação em lote}} / {{Mass delete}}
  if (['eliminação em massa', 'eliminacao em massa', 'nuke', 'eliminação em lote', 'eliminacao em lote', 'mass delete'].includes(normalizedKey)) {
    const rawAlvo = getParam(call, ['alvo', 'usuário', 'usuario', 'user', 'target', '1'], '');
    const rawQuantidade = getParam(call, ['quantidade', 'total', 'count', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], 'Remoção em lote via Special:Nuke.');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawAlvo ? 'alvo' : '', !rawQuantidade ? 'quantidade' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Eliminação em massa', missingParams) : undefined;
    const alvo = rawAlvo || 'ContaSpam';
    const quantidade = rawQuantidade || 'Lote de páginas';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Eliminação em massa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe alvo=... e quantidade=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/30 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Eliminação em massa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200/80 dark:border-rose-800/70">
          <div class="font-bold">Eliminação em massa (Special:Nuke) · <a href="#/wiki/Usuário:${encodeURIComponent(alvo.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(alvo)}</a></div>
          <span class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(quantidade)}</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 234. {{Alteração de etiqueta de edição}} / {{Change tags}} / {{Etiqueta administrativa}} / {{Tag log}}
  if (['alteração de etiqueta de edição', 'alteracao de etiqueta de edicao', 'change tags', 'etiqueta administrativa', 'tag log'].includes(normalizedKey)) {
    const rawEtiqueta = getParam(call, ['etiqueta', 'tag', '1'], '');
    const acao = getParam(call, ['ação', 'acao', 'action', '2'], 'Aplicada à revisão');
    const revisao = getParam(call, ['revisão', 'revisao', 'rev', '3'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawEtiqueta ? ['etiqueta'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Alteração de etiqueta de edição', missingParams) : undefined;
    const etiqueta = rawEtiqueta || 'etiqueta-administrativa';
    const meta = [
      revisao ? `Revisão: <code class="font-mono tabular-nums">${escapeTemplateHtml(revisao)}</code>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Alteração de etiqueta de edição}}: etiqueta', missingParams, 'missing_required_param', 'Informe etiqueta=... em {{Alteração de etiqueta de edição}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Alteração de etiqueta de edição">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Etiqueta de edição (ChangeTags) · <code class="font-mono">${escapeTemplateHtml(etiqueta)}</code></div>
          <span class="font-semibold">${escapeTemplateHtml(acao)}</span>
        </div>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 235. {{Burocrata nomeado}} / {{Bureaucrat appointed}} / {{Eleição de burocrata}} / {{RFB}}
  if (['burocrata nomeado', 'bureaucrat appointed', 'eleição de burocrata', 'eleicao de burocrata', 'rfb'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const quorum = getParam(call, ['quórum', 'quorum', 'resultado', 'votos', '2'], 'Consenso comunitário aprovado');
    const executor = getParam(call, ['executor', 'steward', 'burocrata', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Burocrata nomeado', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      `Resultado: <span class="font-mono tabular-nums">${escapeTemplateHtml(quorum)}</span>`,
      executor ? `Executor: ${escapeTemplateHtml(executor)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Burocrata nomeado}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Burocrata nomeado}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Burocrata nomeado">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Nomeação de Burocrata (RfB)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 236. {{Administrador nomeado}} / {{Admin appointed}} / {{RFA}} / {{Eleição de administrador}}
  if (['administrador nomeado', 'admin appointed', 'rfa', 'eleição de administrador', 'eleicao de administrador'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const votos = getParam(call, ['votos', 'quórum', 'quorum', 'resultado', '2'], 'Aprovado em consulta comunitária');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Administrador nomeado', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const meta = [
      `Apuração: <span class="font-mono tabular-nums">${escapeTemplateHtml(votos)}</span>`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Administrador nomeado}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=... em {{Administrador nomeado}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Administrador nomeado">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Nomeação de Administrador (RfA)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 237. {{Ocultação de registro administrativo}} / {{Log suppression}} / {{Ocultação de log}} / {{LogRevDel}}
  if (['ocultação de registro administrativo', 'ocultacao de registro administrativo', 'log suppression', 'ocultação de log', 'ocultacao de log', 'logrevdel'].includes(normalizedKey)) {
    const rawRegistro = getParam(call, ['registro', 'log', 'id', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const campos = getParam(call, ['campos', 'fields', '3'], 'Comentário e detalhes privados');
    const responsavel = getParam(call, ['responsável', 'responsavel', 'supervisor', 'admin'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawRegistro ? 'registro' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Ocultação de registro administrativo', missingParams) : undefined;
    const registro = rawRegistro || 'Registro #1';
    const motivo = rawMotivo || 'Supressão administrativa de campos sensíveis do log.';
    const meta = [
      `Campos: ${escapeTemplateHtml(campos)}`,
      responsavel ? `Responsável: ${escapeTemplateHtml(responsavel)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Ocultação de registro administrativo}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe registro=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Ocultação de registro administrativo">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Supressão de registro administrativo (LogRevDel)</div>
          <span class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(registro)}</span>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        <div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 238. {{Sanção discricionária}} / {{Discretionary sanctions}} / {{Sanções arbitrárias}} / {{Ds/alert}}
  if (['sanção discricionária', 'sancao discricionaria', 'discretionary sanctions', 'sanções arbitrárias', 'sancoes arbitrarias', 'ds/alert'].includes(normalizedKey)) {
    const rawTema = getParam(call, ['tema', 'tópico', 'topico', 'topic', '1'], '');
    const rawRegra = getParam(call, ['regra', 'restrição', 'restricao', 'alerta', '2'], '');
    const usuario = getParam(call, ['usuário', 'usuario', 'user', '3'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawTema ? 'tema' : '', !rawRegra ? 'regra' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Sanção discricionária', missingParams) : undefined;
    const tema = rawTema || 'Área Temática Designada';
    const regra = rawRegra || 'Regime de tolerância zero para guerras de edição e ataques pessoais.';
    const meta = [
      usuario ? `Notificado: <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Sanção discricionária}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe tema=... e regra=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Sanção discricionária">
        <div class="font-bold">Aviso de Sanções Discricionárias · ${escapeTemplateHtml(tema)}</div>
        <p class="m-0 leading-relaxed"><strong>Norma vigente:</strong> ${escapeTemplateHtml(regra)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 239. {{Decisão de arbitragem}} / {{ArbCom}} / {{Arbitration case}} / {{Deliberação de arbitragem}}
  if (['decisão de arbitragem', 'decisao de arbitragem', 'arbcom', 'arbitration case', 'deliberação de arbitragem', 'deliberacao de arbitragem'].includes(normalizedKey)) {
    const rawCaso = getParam(call, ['caso', 'case', '1'], '');
    const rawDeliberacao = getParam(call, ['deliberação', 'deliberacao', 'decisão', 'decisao', 'ruling', '2'], '');
    const relator = getParam(call, ['relator', 'arbitro', 'árbitro', '3'], '');
    const status = getParam(call, ['status', 'situação', 'situacao'], 'Finalizada');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawCaso ? 'caso' : '', !rawDeliberacao ? 'deliberação' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Decisão de arbitragem', missingParams) : undefined;
    const caso = rawCaso || 'Caso Arbitral';
    const deliberacao = rawDeliberacao || 'Deliberação arbitral aprovada pelo colegiado.';
    const meta = [
      relator ? `Relator: ${escapeTemplateHtml(relator)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Decisão de arbitragem}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe caso=... e deliberação=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Decisão de arbitragem">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Conselho de Arbitragem (ArbCom) · ${escapeTemplateHtml(caso)}</div>
          <span class="font-semibold">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Deliberação:</strong> ${escapeTemplateHtml(deliberacao)}</p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 240. {{Contribuição paga não declarada}} / {{Undisclosed paid}} / {{COI block}} / {{Paid}} / {{Edição paga}}
  if (['contribuição paga não declarada', 'contribuicao paga nao declarada', 'undisclosed paid', 'coi block', 'paid', 'edição paga', 'edicao paga'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawAlvo = getParam(call, ['alvo', 'empresa', 'organização', 'organizacao', 'target', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawAlvo ? 'alvo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Contribuição paga não declarada', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const alvo = rawAlvo || 'Entidade não declarada';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Contribuição paga não declarada}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e alvo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Contribuição paga não declarada">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Conformidade · Contribuição paga não declarada</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Vínculo identificado:</strong> ${escapeTemplateHtml(alvo)}. É obrigatória a declaração explícita de conflito de interesses antes de retomar edições.</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 241. {{Bloqueio de criação de conta}} / {{Nocreate}} / {{Account creation blocked}} / {{Criação bloqueada}}
  if (['bloqueio de criação de conta', 'bloqueio de criacao de conta', 'nocreate', 'account creation blocked', 'criação bloqueada', 'criacao bloqueada'].includes(normalizedKey)) {
    const rawFaixa = getParam(call, ['faixa', 'ip', 'cidr', 'range', '1'], '');
    const rawDuracao = getParam(call, ['duração', 'duracao', 'prazo', 'duration', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], 'Prevenção de criação automatizada de contas.');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawFaixa ? 'faixa' : '', !rawDuracao ? 'duração' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio de criação de conta', missingParams) : undefined;
    const faixa = rawFaixa || '203.0.113.0/24';
    const duracao = rawDuracao || '90 dias';
    const meta = [
      `Validade: <span class="font-mono tabular-nums">${escapeTemplateHtml(duracao)}</span>`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio de criação de conta}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe faixa=... e duração=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Bloqueio de criação de conta">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Criação de novas contas desativada (nocreate)</div>
          <code class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(faixa)}</code>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        <div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 242. {{Restrição de comunicação}} / {{Notalk}} / {{Noemail}} / {{Talk revoked}} / {{Discussão revogada}}
  if (['restrição de comunicação', 'restricao de comunicacao', 'notalk', 'noemail', 'talk revoked', 'discussão revogada', 'discussao revogada'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const escopo = getParam(call, ['escopo', 'canais', 'scope', '3'], 'Página de discussão e e-mail');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Restrição de comunicação', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Uso abusivo dos canais de contestação durante o bloqueio.';
    const meta = [
      `Canais: ${escapeTemplateHtml(escopo)}`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Restrição de comunicação}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Restrição de comunicação">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Canais de comunicação revogados</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        <div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 243. {{Eliminação de arquivo}} / {{File deletion}} / {{Arquivo eliminado}} / {{Eliminação de mídia}}
  if (['eliminação de arquivo', 'eliminacao de arquivo', 'file deletion', 'arquivo eliminado', 'eliminação de mídia', 'eliminacao de midia'].includes(normalizedKey)) {
    const rawArquivo = getParam(call, ['arquivo', 'ficheiro', 'file', '1'], '');
    const rawCriterio = getParam(call, ['critério', 'criterio', 'motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawArquivo ? 'arquivo' : '', !rawCriterio ? 'critério' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Eliminação de arquivo', missingParams) : undefined;
    const arquivo = rawArquivo || 'Ficheiro:Exemplo.png';
    const criterio = rawCriterio || 'Licença incompatível ou ausente.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Eliminação de arquivo}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe arquivo=... e critério=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50/80 dark:bg-rose-950/30 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Eliminação de arquivo">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200/80 dark:border-rose-800/70">
          <div class="font-bold">Eliminação de arquivo de mídia</div>
          <code class="font-mono text-[11px] font-semibold">${escapeTemplateHtml(arquivo)}</code>
        </div>
        <p class="m-0"><strong>Critério:</strong> ${escapeTemplateHtml(criterio)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 244. {{Reversão de arquivo}} / {{File revert}} / {{Versão restaurada de mídia}} / {{Media revert}}
  if (['reversão de arquivo', 'reversao de arquivo', 'file revert', 'versão restaurada de mídia', 'versao restaurada de midia', 'media revert'].includes(normalizedKey)) {
    const rawArquivo = getParam(call, ['arquivo', 'ficheiro', 'file', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const versao = getParam(call, ['versão', 'versao', 'timestamp', '3'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawArquivo ? 'arquivo' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Reversão de arquivo', missingParams) : undefined;
    const arquivo = rawArquivo || 'Ficheiro:Exemplo.svg';
    const motivo = rawMotivo || 'Versão anterior restaurada administrativamente.';
    const meta = [
      versao ? `Versão restaurada: <span class="font-mono tabular-nums">${escapeTemplateHtml(versao)}</span>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Reversão de arquivo}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe arquivo=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Reversão de arquivo">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Reversão de versão de arquivo</div>
          <code class="font-mono text-[11px] font-semibold">${escapeTemplateHtml(arquivo)}</code>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 245. {{Bloqueio de mídia externa}} / {{Bad image list}} / {{Lista de imagens bloqueadas}} / {{Media blacklist}}
  if (['bloqueio de mídia externa', 'bloqueio de midia externa', 'bad image list', 'lista de imagens bloqueadas', 'media blacklist'].includes(normalizedKey)) {
    const rawArquivo = getParam(call, ['arquivo', 'ficheiro', 'file', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawArquivo ? 'arquivo' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio de mídia externa', missingParams) : undefined;
    const arquivo = rawArquivo || 'Ficheiro:Restrito.jpg';
    const motivo = rawMotivo || 'Prevenção de transclusão abusiva.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio de mídia externa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe arquivo=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/85 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Bloqueio de mídia externa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Restrição de mídia (Bad_image_list)</div>
          <code class="font-mono text-[11px] font-semibold">${escapeTemplateHtml(arquivo)}</code>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-amber-900/80 dark:text-amber-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 246. {{Exceção de filtro de edições}} / {{AbuseFilter exemption}} / {{Exceção de filtro}} / {{Filter bypass}}
  if (['exceção de filtro de edições', 'excecao de filtro de edicoes', 'abusefilter exemption', 'exceção de filtro', 'excecao de filtro', 'filter bypass'].includes(normalizedKey)) {
    const rawFiltro = getParam(call, ['filtro', 'filter', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const beneficiario = getParam(call, ['beneficiário', 'beneficiario', 'usuário', 'usuario', '3'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawFiltro ? 'filtro' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Exceção de filtro de edições', missingParams) : undefined;
    const filtro = rawFiltro || 'Filtro #1';
    const motivo = rawMotivo || 'Ajuste administrativo de regra para eliminar falso positivo.';
    const meta = [
      beneficiario ? `Beneficiário: <a href="#/wiki/Usuário:${encodeURIComponent(beneficiario.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(beneficiario)}</a>` : '',
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Exceção de filtro de edições}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe filtro=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Exceção de filtro de edições">
        <div class="font-bold">Ajuste / Exceção de AbuseFilter · ${escapeTemplateHtml(filtro)}</div>
        <p class="m-0"><strong>Motivo técnico:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 247. {{Desbloqueio condicionado}} / {{Standard offer}} / {{Segunda chance}} / {{Conditional unblock}} / {{One-strike unblock}}
  if (['desbloqueio condicionado', 'standard offer', 'segunda chance', 'conditional unblock', 'one-strike unblock'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawCondicao = getParam(call, ['condição', 'condicao', 'termos', 'terms', '2'], '');
    const prazo = getParam(call, ['prazo', 'duração', 'duracao', '3'], '12 meses');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawCondicao ? 'condição' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Desbloqueio condicionado', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const condicao = rawCondicao || 'Compromisso estrito com as normas de convivência e edição.';
    const meta = [
      `Observação: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Desbloqueio condicionado}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e condição=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Desbloqueio condicionado">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Desbloqueio condicionado (Standard Offer)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0 leading-relaxed"><strong>Condições probatórias:</strong> ${escapeTemplateHtml(condicao)}</p>
        <div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 248. {{Sanção por violação autoral}} / {{Copyvio block}} / {{Violação autoral reiterada}} / {{Copyright enforcement}}
  if (['sanção por violação autoral', 'sancao por violacao autoral', 'copyvio block', 'violação autoral reiterada', 'violacao autoral reiterada', 'copyright enforcement'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawOcorrencias = getParam(call, ['ocorrências', 'ocorrencias', 'motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawOcorrencias ? 'ocorrências' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Sanção por violação autoral', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const ocorrencias = rawOcorrencias || 'Reincidência em cópia literal sem licença compatível.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Sanção por violação autoral}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e ocorrências=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Sanção por violação autoral">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Sanção por violação reiterada de direitos autorais</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Registro de ocorrências:</strong> ${escapeTemplateHtml(ocorrencias)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 249. {{Renomeação global}} / {{Global rename}} / {{Special:GlobalRenameUser}} / {{Steward rename}}
  if (['renomeação global', 'renomeacao global', 'global rename', 'special:globalrenameuser', 'steward rename'].includes(normalizedKey)) {
    const rawAntigo = getParam(call, ['antigo', 'origem', 'old', '1'], '');
    const rawNovo = getParam(call, ['novo', 'destino', 'new', '2'], '');
    const executor = getParam(call, ['executor', 'steward', 'burocrata', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawAntigo ? 'antigo' : '', !rawNovo ? 'novo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Renomeação global', missingParams) : undefined;
    const antigo = rawAntigo || 'ContaAntiga';
    const novo = rawNovo || 'ContaNova';
    const meta = [
      executor ? `Executor global: ${escapeTemplateHtml(executor)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Renomeação global}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe antigo=... e novo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Renomeação global">
        <div class="font-bold">Renomeação Global Unificada (SUL)</div>
        <p class="m-0"><span class="font-mono">${escapeTemplateHtml(antigo)}</span> → <a href="#/wiki/Usuário:${encodeURIComponent(novo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(novo)}</a></p>
        ${meta ? `<div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 250. {{Redefinição de autenticação 2FA}} / {{2FA reset}} / {{Redefinição de 2FA}} / {{Reset two-factor}}
  if (['redefinição de autenticação 2fa', 'redefinicao de autenticacao 2fa', '2fa reset', 'redefinição de 2fa', 'redefinicao de 2fa', 'reset two-factor'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const executor = getParam(call, ['executor', 'steward', 'burocrata', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Redefinição de autenticação 2FA', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Verificação formal de identidade concluída.';
    const meta = [
      executor ? `Responsável: ${escapeTemplateHtml(executor)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Redefinição de autenticação 2FA}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Redefinição de autenticação 2FA">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Redefinição emergencial de 2FA</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Validação:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 251. {{Autorização de bot global}} / {{Global bot}} / {{Bot global}} / {{Interwiki bot flag}}
  if (['autorização de bot global', 'autorizacao de bot global', 'global bot', 'bot global', 'interwiki bot flag'].includes(normalizedKey)) {
    const rawRobo = getParam(call, ['robô', 'robo', 'bot', '1'], '');
    const rawOperador = getParam(call, ['operador', 'operator', '2'], '');
    const tarefa = getParam(call, ['tarefa', 'task', 'escopo', '3'], 'Manutenção automatizada conforme política global.');
    const steward = getParam(call, ['steward', 'executor'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawRobo ? 'robô' : '', !rawOperador ? 'operador' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Autorização de bot global', missingParams) : undefined;
    const robo = rawRobo || 'GlobalWikiBot';
    const operador = rawOperador || 'Operador';
    const meta = [
      `Operador: <a href="#/wiki/Usuário:${encodeURIComponent(operador.replace(/\s+/g, '_'))}" class="wiki-link font-medium text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(operador)}</a>`,
      steward ? `Steward: ${escapeTemplateHtml(steward)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Autorização de bot global}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe robô=... e operador=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Autorização de bot global">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto de Bot Global · ${escapeTemplateHtml(robo)}</div>
          <span class="font-semibold">Política Padrão Interwiki</span>
        </div>
        <p class="m-0"><strong>Escopo autorizado:</strong> ${escapeTemplateHtml(tarefa)}</p>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 252. {{Banimento comunitário}} / {{Community ban}} / {{Site ban}}
  if (['banimento comunitário', 'banimento comunitario', 'community ban', 'site ban'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawOrigem = getParam(call, ['origem', 'consenso', 'decisão', 'decisao', '2'], '');
    const admin = getParam(call, ['administrador', 'burocrata', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawOrigem ? 'origem' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Banimento comunitário', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const origem = rawOrigem || 'Consenso comunitário formal.';
    const meta = [
      admin ? `Registrado por: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Banimento comunitário}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e origem=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Banimento comunitário">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Banimento comunitário integral do projeto</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Deliberação de origem:</strong> ${escapeTemplateHtml(origem)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 253. {{Remoção emergencial de estatuto}} / {{Emergency desysop}} / {{Remoção emergencial}} / {{Account compromised}}
  if (['remoção emergencial de estatuto', 'remocao emergencial de estatuto', 'emergency desysop', 'remoção emergencial', 'remocao emergencial', 'account compromised'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', 'cargo', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], 'Suspensão cautelar por indício de comprometimento.');
    const executor = getParam(call, ['executor', 'steward', 'burocrata'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Remoção emergencial de estatuto', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Administrador';
    const meta = [
      executor ? `Executor: ${escapeTemplateHtml(executor)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Remoção emergencial de estatuto}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e estatuto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Remoção emergencial de estatuto">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Suspensão emergencial de estatuto · ${escapeTemplateHtml(estatuto)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Motivo cautelar:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 254. {{Em uso}} / {{In use}} / {{G-inuse}} / {{Em edição ativa}}
  if (['em uso', 'in use', 'g-inuse', 'em edição ativa', 'em edicao ativa'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', 'editor', '1'], '');
    const prazo = getParam(call, ['prazo', 'tempo', 'duration', '2'], 'algumas horas');
    const tema = getParam(call, ['tema', 'seção', 'secao', 'scope', '3'], '');
    const missingParams = !rawUsuario ? ['usuário'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Em uso', missingParams) : undefined;
    const usuario = rawUsuario || 'EditorAtivo';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Em uso}}: usuário', missingParams, 'missing_required_param', 'Informe usuário=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Em uso">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">✎</span>
        <div class="min-w-0 flex-1 space-y-1">
          <strong class="block font-bold">Artigo em edição ativa</strong>
          <p class="m-0 leading-relaxed">Esta página está sendo editada intensivamente por <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a> (prazo estimado: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>)${tema ? ` — foco: <strong>${escapeTemplateHtml(tema)}</strong>` : ''}. Aguarde antes de realizar edições paralelas para evitar conflitos.</p>
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 255. {{Prosa}} / {{Em formato de lista}} / {{Prose}} / {{Converter em prosa}}
  if (['prosa', 'em formato de lista', 'prose', 'converter em prosa'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Prosa">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">¶</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}»` : 'Este artigo ou seção'} encontra-se em formato de lista${dataNote}</strong>
          <span>Ajude convertendo os tópicos em prosa enciclopédica fluida com referências integradas.</span>
        </div>
      </div>`
    );
  }

  // 256. {{Copidesque}} / {{Copy edit}} / {{Revisão ortográfica}}
  if (['copidesque', 'copy edit', 'revisão ortográfica', 'revisao ortografica'].includes(normalizedKey)) {
    const rawFoco = getParam(call, ['foco', 'motivo', 'for', 'aspecto', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const missingParams = !rawFoco ? ['foco'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Copidesque', missingParams) : undefined;
    const foco = rawFoco || 'Revisão ortográfica, gramatical e de fluidez textual.';
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Copidesque}}: foco', missingParams, 'missing_required_param', 'Informe foco=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox ${missingParams.length > 0 ? 'wiki-template-has-missing-params ring-1 ring-amber-400/70 dark:ring-amber-600/70' : ''} not-prose my-4 rounded-lg border border-violet-200 dark:border-violet-800/80 bg-violet-50/85 dark:bg-violet-950/35 p-4 text-xs text-violet-950 dark:text-violet-100 font-sans flex items-start gap-3" role="note" data-template="Copidesque">
        <span class="shrink-0 w-7 h-7 rounded-md border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-violet-900/40 flex items-center justify-center font-bold text-violet-700 dark:text-violet-300" aria-hidden="true">Aa</span>
        <div class="min-w-0 flex-1 space-y-1">
          <strong class="block font-bold">Necessita de copidesque e revisão linguística${dataNote}</strong>
          <p class="m-0 leading-relaxed">${escapeTemplateHtml(foco)}</p>
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 257. {{Aviso legal}} / {{Legal disclaimer}} / {{Aviso jurídico}}
  if (['aviso legal', 'legal disclaimer', 'aviso jurídico', 'aviso juridico'].includes(normalizedKey)) {
    const jurisdicao = getParam(call, ['jurisdição', 'jurisdicao', 'jurisdiction', 'área', 'area', '1'], '');
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans flex items-start gap-3" role="note" data-template="Aviso legal">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center font-bold text-slate-700 dark:text-slate-300" aria-hidden="true">§</span>
        <div class="leading-relaxed">
          <strong class="block font-bold text-slate-900 dark:text-slate-100 mb-0.5">Aviso de conteúdo jurídico${jurisdicao ? ` · ${escapeTemplateHtml(jurisdicao)}` : ''}</strong>
          <span>As informações jurídicas deste artigo têm finalidade estritamente informativa e enciclopédica, não constituindo consultoria legal profissional.</span>
        </div>
      </div>`
    );
  }

  // 258. {{Navegação por ano}} / {{Year nav}} / {{Anos}} / {{Cronologia anual}}
  if (['navegação por ano', 'navegacao por ano', 'year nav', 'anos', 'cronologia anual'].includes(normalizedKey)) {
    const rawAno = getParam(call, ['ano', 'year', '1'], '');
    const prefixo = getParam(call, ['prefixo', 'prefix', '2'], '');
    const missingParams = !rawAno ? ['ano'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navegação por ano', missingParams) : undefined;
    const baseYear = Number.parseInt(rawAno || '2026', 10);
    const centerYear = Number.isFinite(baseYear) ? baseYear : 2026;
    const years = [centerYear - 3, centerYear - 2, centerYear - 1, centerYear, centerYear + 1, centerYear + 2, centerYear + 3];
    const itemsHtml = years
      .map(y => {
        const label = `${prefixo}${y}`;
        if (y === centerYear) {
          return `<span class="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold font-mono tabular-nums">${escapeTemplateHtml(String(y))}</span>`;
        }
        return `<a href="#/wiki/${encodeURIComponent(label.replace(/\s+/g, '_'))}" class="wiki-link px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400 font-mono tabular-nums">${escapeTemplateHtml(String(y))}</a>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Navegação por ano}}: ano', missingParams, 'missing_required_param', 'Informe ano=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-yearnav not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans space-y-1.5" aria-label="Navegação por ano" data-template="Navegação por ano">
        <div class="flex flex-wrap items-center justify-center gap-1.5">${prefixo ? `<span class="text-slate-600 dark:text-slate-400 font-medium mr-1">${escapeTemplateHtml(prefixo.trim())}:</span>` : ''}${itemsHtml}</div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 259. {{Glossário}} / {{Glossary link}} / {{Ver glossário}}
  if (['glossário', 'glossario', 'glossary link', 'ver glossário', 'ver glossario'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'glossary', '1'], '');
    const termo = getParam(call, ['termo', 'term', 'entrada', '2'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Glossário', missingParams) : undefined;
    const artigo = rawArtigo || 'Glossário';
    const href = `#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Glossário}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans flex flex-wrap items-center gap-2" data-template="Glossário">
        <span>Consulte ${termo ? `<strong>${escapeTemplateHtml(termo)}</strong> em ` : ''}<a href="${href}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(artigo)}</a>.</span>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 260. {{Árvore genealógica}} / {{Family tree}} / {{Genealogia}} / {{Linhagem}}
  if (['árvore genealógica', 'arvore genealogica', 'family tree', 'genealogia', 'linhagem'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title'], 'Árvore genealógica');
    const ancestrais = getParam(call, ['ancestrais', 'pais', 'roots', '1'], '');
    const rawSujeito = getParam(call, ['sujeito', 'centro', 'subject', '2'], '');
    const descendentes = getParam(call, ['descendentes', 'filhos', 'descendants', '3'], '');
    const missingParams = !rawSujeito ? ['sujeito'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Árvore genealógica', missingParams) : undefined;
    const sujeito = rawSujeito || 'Nó central';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Árvore genealógica}}: sujeito', missingParams, 'missing_required_param', 'Informe sujeito=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-familytree not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 p-4 text-xs font-sans text-center space-y-2.5" data-template="Árvore genealógica">
        <div class="font-bold text-slate-900 dark:text-slate-100">${escapeTemplateHtml(titulo)}</div>
        ${ancestrais ? `<div class="inline-block px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300">${escapeTemplateHtml(ancestrais)}</div><div class="text-slate-400 dark:text-slate-500 font-mono" aria-hidden="true">↓</div>` : ''}
        <div><span class="inline-block px-3.5 py-1.5 rounded-md border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 font-bold text-blue-950 dark:text-blue-100">${escapeTemplateHtml(sujeito)}</span></div>
        ${descendentes ? `<div class="text-slate-400 dark:text-slate-500 font-mono" aria-hidden="true">↓</div><div class="inline-block px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300">${escapeTemplateHtml(descendentes)}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 261. {{Infocaixa rodovia}} / {{Info/Rodovia}} / {{Infobox road}}
  if (['infocaixa rodovia', 'info/rodovia', 'infobox road'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa rodovia', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Extensão', value: getParam(call, ['extensão', 'extensao', 'length', 'km'], '') },
      { label: 'Extremo inicial', value: getParam(call, ['início', 'inicio', 'start', 'terminus_a'], '') },
      { label: 'Extremo final', value: getParam(call, ['término', 'termino', 'end', 'terminus_b'], '') },
      { label: 'Jurisdição', value: getParam(call, ['jurisdição', 'jurisdicao', 'jurisdiction', 'operador'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa rodovia}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa rodovia',
      title: nome,
      subtitle: 'Infraestrutura Rodoviária',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 262. {{Infocaixa museu}} / {{Info/Museu}} / {{Infobox museum}}
  if (['infocaixa museu', 'info/museu', 'infobox museum'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa museu', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'location', 'cidade'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'established', 'ano'], '') },
      { label: 'Acervo', value: getParam(call, ['acervo', 'collection', 'obras'], '') },
      { label: 'Website', value: getParam(call, ['website', 'site', 'url'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa museu}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa museu',
      title: nome,
      subtitle: 'Museu & Patrimônio Cultural',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 263. {{Infocaixa escritor}} / {{Info/Escritor}} / {{Infobox writer}}
  if (['infocaixa escritor', 'info/escritor', 'infobox writer'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa escritor', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Nascimento', value: getParam(call, ['nascimento', 'birth_date', 'data_nascimento'], '') },
      { label: 'Nacionalidade', value: getParam(call, ['nacionalidade', 'nationality', 'país', 'pais'], '') },
      { label: 'Gêneros', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Movimento', value: getParam(call, ['movimento', 'movement', 'escola'], '') },
      { label: 'Obras principais', value: getParam(call, ['obras', 'notable_works', 'principais_obras'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa escritor}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa escritor',
      title: nome,
      subtitle: 'Biografia Literária',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 264. {{Infocaixa navio}} / {{Info/Navio}} / {{Infobox ship}} / {{Infocaixa embarcação}}
  if (['infocaixa navio', 'info/navio', 'infobox ship', 'infocaixa embarcação', 'infocaixa embarcacao'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa navio', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'classe', 'class', 'type'], '');
    const rows = [
      { label: 'Classe / Tipo', value: tipo },
      { label: 'Operador', value: getParam(call, ['operador', 'marinha', 'operator'], '') },
      { label: 'Comprimento', value: getParam(call, ['comprimento', 'length', 'eslora'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'launched', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa navio}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa navio',
      title: nome,
      subtitle: tipo || 'Ficha Naval',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 265. {{Infocaixa hospital}} / {{Info/Hospital}} / {{Infobox hospital}}
  if (['infocaixa hospital', 'info/hospital', 'infobox hospital'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa hospital', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'location', 'cidade'], '') },
      { label: 'Leitos', value: getParam(call, ['leitos', 'beds', 'capacidade'], '') },
      { label: 'Especialidades', value: getParam(call, ['especialidades', 'tipo', 'speciality'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa hospital}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa hospital',
      title: nome,
      subtitle: 'Instituição Hospitalar',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 266. {{Caixa de citação}} / {{Quote box}} / {{Citação destacada}}
  if (['caixa de citação', 'caixa de citacao', 'quote box', 'citação destacada', 'citacao destacada'].includes(normalizedKey)) {
    const rawTexto = getParam(call, ['texto', 'quote', 'citação', 'citacao', '1'], '');
    const autor = getParam(call, ['autor', 'author', '2'], '');
    const fonte = getParam(call, ['fonte', 'source', 'obra', '3'], '');
    const alinhamento = getParam(call, ['alinhamento', 'align'], 'centro').toLowerCase();
    const missingParams = !rawTexto ? ['texto'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Caixa de citação', missingParams) : undefined;
    const texto = rawTexto || 'Citação editorial destacada.';
    const alignClass = alinhamento === 'esquerda' || alinhamento === 'left' ? 'text-left' : alinhamento === 'direita' || alinhamento === 'right' ? 'text-right' : 'text-center';
    const attribution = [autor ? `<strong>${escapeTemplateHtml(autor)}</strong>` : '', fonte ? `<span class="italic">${escapeTemplateHtml(fonte)}</span>` : ''].filter(Boolean).join(', ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Caixa de citação}}: texto', missingParams, 'missing_required_param', 'Informe texto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<figure class="wiki-template wiki-template-quotebox not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 p-4 font-sans ${alignClass}" data-template="Caixa de citação">
        <blockquote class="m-0 text-sm italic leading-relaxed text-slate-800 dark:text-slate-200">“${escapeTemplateHtml(texto)}”</blockquote>
        ${attribution ? `<figcaption class="mt-2 text-xs text-slate-600 dark:text-slate-400">— ${attribution}</figcaption>` : ''}
        ${missingWarnHtml}
      </figure>`
    );
  }

  // 267. {{Etimologia}} / {{Origem do termo}} / {{Etymology}}
  if (['etimologia', 'origem do termo', 'etymology'].includes(normalizedKey)) {
    const idioma = getParam(call, ['1', 'idioma', 'lang'], '');
    const etimo = getParam(call, ['2', 'termo', 'étimo', 'etimo'], '');
    const glosa = getParam(call, ['3', 'glosa', 'significado'], '');
    const missingParams = [!idioma ? '1' : '', !etimo ? '2' : ''].filter(Boolean);
    if (missingParams.length > 0) {
      const diagId = registerMissingRequired?.('Etimologia', missingParams);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Etimologia}}: informe idioma e étimo', missingParams, 'missing_required_param', 'Use {{Etimologia|latim|encyclopaedia}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-etymology text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Etimologia">do ${escapeTemplateHtml(idioma)} <em class="font-serif text-slate-900 dark:text-slate-100">${escapeTemplateHtml(etimo)}</em>${glosa ? ` («${escapeTemplateHtml(glosa)}»)` : ''}</span>`;
  }

  // 268. {{Etiqueta de versão}} / {{Release badge}} / {{Desde a versão}} / {{Since version}}
  if (['etiqueta de versão', 'etiqueta de versao', 'release badge', 'desde a versão', 'desde a versao', 'since version'].includes(normalizedKey)) {
    const versao = getParam(call, ['1', 'versão', 'versao', 'version'], '');
    const status = getParam(call, ['status', 'estado', '2'], '').toLowerCase();
    if (!versao) {
      const diagId = registerMissingRequired?.('Etiqueta de versão', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Etiqueta de versão}}: versão ausente', ['1'], 'missing_required_param', 'Use {{Etiqueta de versão|v2.4.0}}', diagId, true);
      }
      return '';
    }
    let tone = 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200';
    if (['estável', 'estavel', 'stable'].includes(status)) {
      tone = 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200';
    } else if (['beta', 'experimental', 'rc'].includes(status)) {
      tone = 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200';
    } else if (['obsoleto', 'deprecated', 'removido'].includes(status)) {
      tone = 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200';
    }
    return `<span class="wiki-template-version inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-mono tabular-nums font-semibold ${tone}" data-template="Etiqueta de versão">${escapeTemplateHtml(versao)}${status ? ` · ${escapeTemplateHtml(status)}` : ''}</span>`;
  }

  // 269. {{Nota de tradução}} / {{Tradução literal}} / {{Lit}} / {{Literalmente}}
  if (['nota de tradução', 'nota de traducao', 'tradução literal', 'traducao literal', 'lit', 'literalmente'].includes(normalizedKey)) {
    const literal = getParam(call, ['1', 'significado', 'tradução', 'traducao', 'lit'], '');
    const idioma = getParam(call, ['idioma', 'lang', '2'], '');
    if (!literal) {
      const diagId = registerMissingRequired?.('Nota de tradução', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Nota de tradução}}: significado literal ausente', ['1'], 'missing_required_param', 'Use {{Nota de tradução|instrução circular}}', diagId, true);
      }
      return '';
    }
    return `<span class="wiki-template-lit text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Nota de tradução">${idioma ? `${escapeTemplateHtml(idioma)}, ` : ''}<abbr title="tradução literal" class="no-underline font-medium">lit.</abbr> «${escapeTemplateHtml(literal)}»</span>`;
  }

  // 270. {{Citar relatório}} / {{Cite report}} / {{Citar informe}}
  if (['citar relatório', 'citar relatorio', 'cite report', 'citar informe'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const autor = getParam(call, ['autor', 'author', 'instituição', 'instituicao'], '');
    const numero = getParam(call, ['número', 'numero', 'number', 'série', 'serie'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar relatório', missingParams) : undefined;
    const titulo = rawTitulo || 'Relatório Técnico';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titlePart + '.',
      numero ? `(${escapeTemplateHtml(numero)}).` : '',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar relatório">${parts.join(' ')}</cite>`;
  }

  // 271. {{Citar software}} / {{Cite software}}
  if (['citar software', 'cite software'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const dev = getParam(call, ['desenvolvedor', 'autor', 'developer', 'author'], '');
    const versao = getParam(call, ['versão', 'versao', 'version'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link', 'repositório', 'repositorio'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar software', missingParams) : undefined;
    const titulo = rawTitulo || 'Software';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, true)
        : '';
    const parts = [
      dev ? `${escapeTemplateHtml(dev)}.` : '',
      titlePart,
      versao ? `<span class="font-mono tabular-nums">(v. ${escapeTemplateHtml(versao)})</span>` : '',
      '[software].',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar software">${parts.join(' ')}</cite>`;
  }

  // 272. {{Citar patente}} / {{Cite patent}} / {{Patente}}
  if (['citar patente', 'cite patent', 'patente'].includes(normalizedKey)) {
    const rawNumero = getParam(call, ['número', 'numero', 'patent-number', '1'], '');
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '2'], '');
    const titular = getParam(call, ['titular', 'inventor', 'assignee', 'autor'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const missingParams = [!rawNumero ? 'número' : '', !rawTitulo ? 'título' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar patente', missingParams) : undefined;
    const numero = rawNumero || 'Patente';
    const titulo = rawTitulo || 'Documento de Patente';
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe número=... e título=...', diagId, true)
        : '';
    const parts = [
      titular ? `${escapeTemplateHtml(titular)}.` : '',
      `«${escapeTemplateHtml(titulo)}».`,
      `Patente <span class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(numero)}</span>.`,
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar patente">${parts.join(' ')}</cite>`;
  }

  // 273. {{OCLC}} / {{WorldCat}}
  if (['oclc', 'worldcat'].includes(normalizedKey)) {
    const oclc = getParam(call, ['1', 'oclc', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!oclc) {
      const diagId = registerMissingRequired?.('OCLC', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{OCLC}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{OCLC|1023456789}}', diagId, true);
      }
      return '';
    }
    const cleanOclc = oclc.replace(/[^0-9]/g, '');
    const href = `https://www.worldcat.org/oclc/${encodeURIComponent(cleanOclc || oclc)}`;
    return `<span class="wiki-template-oclc font-mono text-xs tabular-nums whitespace-nowrap" data-template="OCLC">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}OCLC <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanOclc || oclc)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 274. {{Desvio de bloqueio}} / {{Block evasion}} / {{Evasão de bloqueio}} / {{Sock block}}
  if (['desvio de bloqueio', 'block evasion', 'evasão de bloqueio', 'evasao de bloqueio', 'sock block'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawOriginal = getParam(call, ['conta_original', 'principal', 'master', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawOriginal ? 'conta_original' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Desvio de bloqueio', missingParams) : undefined;
    const usuario = rawUsuario || 'ContaSecundaria';
    const original = rawOriginal || 'ContaPrincipal';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Desvio de bloqueio}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e conta_original=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Desvio de bloqueio">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Bloqueio por evasão de sanção (Block evasion)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0">Conta identificada em contorno de bloqueio vigente em <a href="#/wiki/Usuário:${encodeURIComponent(original.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(original)}</a>.</p>
        ${meta ? `<div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 275. {{Revisão de texto oculto}} / {{Content removal}} / {{Remoção por difamação}} / {{BLP suppression}}
  if (['revisão de texto oculto', 'revisao de texto oculto', 'content removal', 'remoção por difamação', 'remocao por difamacao', 'blp suppression'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', 'artigo', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const resp = getParam(call, ['responsável', 'responsavel', 'supervisor', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Revisão de texto oculto', missingParams) : undefined;
    const pagina = rawPagina || 'Artigo';
    const motivo = rawMotivo || 'Supressão por proteção em biografia de pessoa viva.';
    const meta = [
      resp ? `Responsável: ${escapeTemplateHtml(resp)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Revisão de texto oculto}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Revisão de texto oculto">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Remoção saneadora / Revisão de texto oculto</div>
          <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a>
        </div>
        <p class="m-0"><strong>Fundamentação:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-slate-600 dark:text-slate-400">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 276. {{Proteção por vandalismo em massa}} / {{Mass vandalism protection}} / {{Emergency protect}}
  if (['proteção por vandalismo em massa', 'protecao por vandalismo em massa', 'mass vandalism protection', 'emergency protect'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level'], 'autoconfirmados');
    const rawPrazo = getParam(call, ['prazo', 'duração', 'duracao', 'duration', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPagina ? 'página' : '', !rawPrazo ? 'prazo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Proteção por vandalismo em massa', missingParams) : undefined;
    const pagina = rawPagina || pageTitle;
    const prazo = rawPrazo || '72 horas';
    const meta = [
      `Nível: ${escapeTemplateHtml(nivel)}`,
      `Duração: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Proteção por vandalismo em massa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe página=... e prazo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Proteção por vandalismo em massa">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Proteção emergencial contra vandalismo coordenado</div>
          <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a>
        </div>
        <div class="text-[11px] text-amber-900/85 dark:text-amber-200/85">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 277. {{Estatuto de importador}} / {{Importer flag}} / {{Importador nomeado}} / {{Transwiki importer}}
  if (['estatuto de importador', 'importer flag', 'importador nomeado', 'transwiki importer'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawAcao = getParam(call, ['ação', 'acao', 'action', '2'], '');
    const escopo = getParam(call, ['escopo', 'scope'], 'Importação transwiki');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawAcao ? 'ação' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Estatuto de importador', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const acao = rawAcao || 'Concedido';
    const meta = [
      `Escopo: ${escapeTemplateHtml(escopo)}`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Estatuto de importador}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e ação=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Estatuto de importador">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto de Importador · ${escapeTemplateHtml(acao)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 278. {{Estatuto de isento de captcha}} / {{Confirmed flag}} / {{Auto-confirmed override}} / {{Captcha exempt}}
  if (['estatuto de isento de captcha', 'confirmed flag', 'auto-confirmed override', 'captcha exempt'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Estatuto de isento de captcha', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Conta verificada manualmente.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Estatuto de isento de captcha}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Estatuto de isento de captcha">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Conta Confirmada (Confirmed / Isenção de Captcha)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 279. {{Estatuto de criador de contas}} / {{Account creator}} / {{Criador de contas nomeado}}
  if (['estatuto de criador de contas', 'account creator', 'criador de contas nomeado'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEvento = getParam(call, ['evento', 'projeto', 'event', '2'], '');
    const prazo = getParam(call, ['prazo', 'validade', 'duration'], '7 dias');
    const burocrata = getParam(call, ['burocrata', 'administrador', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEvento ? 'evento' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Estatuto de criador de contas', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const evento = rawEvento || 'Evento editorial autorizado';
    const meta = [
      `Vigência: <span class="font-mono tabular-nums">${escapeTemplateHtml(prazo)}</span>`,
      burocrata ? `Autorizado por: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Estatuto de criador de contas}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e evento=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Estatuto de criador de contas">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-sky-200/80 dark:border-sky-800/70">
          <div class="font-bold">Estatuto de Criador de Contas (Accountcreator)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Evento / Oficina:</strong> ${escapeTemplateHtml(evento)}</p>
        <div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 280. {{Estatuto de patrulheiro}} / {{Patroller flag}} / {{Reversor nomeado}} / {{Rollback flag}}
  if (['estatuto de patrulheiro', 'patroller flag', 'reversor nomeado', 'rollback flag'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', '2'], '');
    const acao = getParam(call, ['ação', 'acao', 'action'], 'Concedido');
    const admin = getParam(call, ['administrador', 'burocrata', 'admin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Estatuto de patrulheiro', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Reversor';
    const meta = [
      `Ação: ${escapeTemplateHtml(acao)}`,
      admin ? `Responsável: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Estatuto de patrulheiro}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e estatuto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Estatuto de patrulheiro">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto de Patrulha · ${escapeTemplateHtml(estatuto)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 281. {{Estatuto de eliminador}} / {{Eliminator flag}} / {{Eliminador nomeado}}
  if (['estatuto de eliminador', 'eliminator flag', 'eliminador nomeado'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawAcao = getParam(call, ['ação', 'acao', 'action', '2'], '');
    const consenso = getParam(call, ['consenso', 'quórum', 'quorum', 'pedido', '3'], 'Consenso comunitário.');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawAcao ? 'ação' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Estatuto de eliminador', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const acao = rawAcao || 'Concedido';
    const meta = [
      `Consenso: ${escapeTemplateHtml(consenso)}`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Estatuto de eliminador}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e ação=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Estatuto de eliminador">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Estatuto de Eliminador · ${escapeTemplateHtml(acao)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 282. {{Alteração de configuração local}} / {{Site notice}} / {{MediaWiki config}} / {{Interface edit}}
  if (['alteração de configuração local', 'alteracao de configuracao local', 'site notice', 'mediawiki config', 'interface edit'].includes(normalizedKey)) {
    const rawRecurso = getParam(call, ['recurso', 'página', 'pagina', 'page', '1'], '');
    const rawAlteracao = getParam(call, ['alteração', 'alteracao', 'change', 'descrição', 'descricao', '2'], '');
    const resp = getParam(call, ['responsável', 'responsavel', 'admin', 'intadmin', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawRecurso ? 'recurso' : '', !rawAlteracao ? 'alteração' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Alteração de configuração local', missingParams) : undefined;
    const recurso = rawRecurso || 'MediaWiki:Sitenotice';
    const alteracao = rawAlteracao || 'Atualização de configuração local.';
    const meta = [
      resp ? `Responsável: ${escapeTemplateHtml(resp)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Alteração de configuração local}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe recurso=... e alteração=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Alteração de configuração local">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-sky-200/80 dark:border-sky-800/70">
          <div class="font-bold">Alteração de Interface / Configuração Local</div>
          <code class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 border border-sky-200 dark:border-sky-800">${escapeTemplateHtml(recurso)}</code>
        </div>
        <p class="m-0"><strong>Alteração:</strong> ${escapeTemplateHtml(alteracao)}</p>
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 283. {{Lista branca de spam}} / {{Spam whitelist}} / {{Exceção de spam}} / {{Whitelist request}}
  if (['lista branca de spam', 'spam whitelist', 'exceção de spam', 'excecao de spam', 'whitelist request'].includes(normalizedKey)) {
    const rawDominio = getParam(call, ['domínio', 'dominio', 'domain', 'url', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawDominio ? 'domínio' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista branca de spam', missingParams) : undefined;
    const dominio = rawDominio || 'exemplo.org';
    const motivo = rawMotivo || 'Uso legítimo como fonte verificável.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Lista branca de spam}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe domínio=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Lista branca de spam">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Exceção na Lista Branca de Spam (Spam-whitelist)</div>
          <code class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800">${escapeTemplateHtml(dominio)}</code>
        </div>
        <p class="m-0"><strong>Justificativa:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 284. {{Lista branca de títulos}} / {{Title whitelist}} / {{Exceção de título}}
  if (['lista branca de títulos', 'lista branca de titulos', 'title whitelist', 'exceção de título', 'excecao de titulo'].includes(normalizedKey)) {
    const rawPadrao = getParam(call, ['padrão', 'padrao', 'título', 'titulo', 'pattern', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawPadrao ? 'padrão' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista branca de títulos', missingParams) : undefined;
    const padrao = rawPadrao || 'Título autorizado';
    const motivo = rawMotivo || 'Falso positivo na lista negra de títulos.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Lista branca de títulos}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe padrão=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Lista branca de títulos">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Exceção na Lista Branca de Títulos</div>
          <code class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800">${escapeTemplateHtml(padrao)}</code>
        </div>
        <p class="m-0"><strong>Justificativa:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 285. {{Desbloqueio global}} / {{Global unblock}} / {{Steward unblock}}
  if (['desbloqueio global', 'global unblock', 'steward unblock'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const steward = getParam(call, ['steward', 'executor', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Desbloqueio global', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Revisão concluída favoravelmente.';
    const meta = [
      steward ? `Steward: ${escapeTemplateHtml(steward)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Desbloqueio global}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Desbloqueio global">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Revogação de Bloqueio Global / Destrancamento</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Fundamentação:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 286. {{Auditoria de CheckUser concluída}} / {{CU audit}} / {{Verificação negativa}} / {{CheckUser cleared}}
  if (['auditoria de checkuser concluída', 'auditoria de checkuser concluida', 'cu audit', 'verificação negativa', 'verificacao negativa', 'checkuser cleared'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawCaso = getParam(call, ['caso', 'case', 'inquérito', 'inquerito', '2'], '');
    const verificador = getParam(call, ['verificador', 'checkuser', 'cu', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawCaso ? 'caso' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Auditoria de CheckUser concluída', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const caso = rawCaso || 'Pedido de verificação';
    const meta = [
      `Caso: <span class="font-mono tabular-nums">${escapeTemplateHtml(caso)}</span>`,
      verificador ? `Verificador: ${escapeTemplateHtml(verificador)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Auditoria de CheckUser concluída}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e caso=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Auditoria de CheckUser concluída">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Auditoria CheckUser · Resultado Negativo (Sem vínculo irregular)</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 287. {{Concessão temporária de estatuto}} / {{Temp userright}} / {{Adminship temporário}} / {{Temporary flag}}
  if (['concessão temporária de estatuto', 'concessao temporaria de estatuto', 'temp userright', 'adminship temporário', 'adminship temporario', 'temporary flag'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawEstatuto = getParam(call, ['estatuto', 'flag', '2'], '');
    const rawValidade = getParam(call, ['validade', 'prazo', 'duration', '3'], '');
    const burocrata = getParam(call, ['burocrata', 'steward'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawEstatuto ? 'estatuto' : '', !rawValidade ? 'validade' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Concessão temporária de estatuto', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const estatuto = rawEstatuto || 'Administrador';
    const validade = rawValidade || '30 dias';
    const meta = [
      `Expiração automática: <span class="font-mono tabular-nums">${escapeTemplateHtml(validade)}</span>`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Concessão temporária de estatuto}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=..., estatuto=... e validade=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Concessão temporária de estatuto">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Concessão Temporária de Estatuto · ${escapeTemplateHtml(estatuto)}</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 288. {{Desbloqueio de e-mail}} / {{Email unblock}} / {{Restauro de e-mail}}
  if (['desbloqueio de e-mail', 'desbloqueio de e mail', 'desbloqueio de email', 'email unblock', 'restauro de e-mail', 'restauro de email'].includes(normalizedKey)) {
    const rawUsuario = getParam(call, ['usuário', 'usuario', 'user', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawUsuario ? 'usuário' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Desbloqueio de e-mail', missingParams) : undefined;
    const usuario = rawUsuario || 'Usuário';
    const motivo = rawMotivo || 'Recurso reativado após revisão administrativa.';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Desbloqueio de e-mail}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe usuário=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-1.5" data-template="Desbloqueio de e-mail">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Restabelecimento do Envio de E-mail</div>
          <a href="#/wiki/Usuário:${encodeURIComponent(usuario.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(usuario)}</a>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${meta ? `<div class="text-[11px] text-emerald-900/80 dark:text-emerald-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 289. {{Transferência de histórico administrativa}} / {{History split}} / {{Cisão de histórico}}
  if (['transferência de histórico administrativa', 'transferencia de historico administrativa', 'history split', 'cisão de histórico', 'cisao de historico'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'source', '1'], '');
    const rawDestino = getParam(call, ['destino', 'target', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'sysop', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawOrigem ? 'origem' : '', !rawDestino ? 'destino' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Transferência de histórico administrativa', missingParams) : undefined;
    const origem = rawOrigem || 'Página origem';
    const destino = rawDestino || 'Página destino';
    const meta = [
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Transferência de histórico administrativa}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe origem=... e destino=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Transferência de histórico administrativa">
        <div class="font-bold">Cisão / Transferência Seletiva de Histórico (CC BY-SA)</div>
        <p class="m-0"><a href="#/wiki/${encodeURIComponent(origem.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(origem)}</a> → <a href="#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}" class="wiki-link font-semibold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a></p>
        ${meta ? `<div class="text-[11px] text-sky-900/80 dark:text-sky-200/80">${meta}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 290. {{Bloqueio de faixa IPv6}} / {{IPv6 rangeblock}} / {{Bloqueio /64}}
  if (['bloqueio de faixa ipv6', 'ipv6 rangeblock', 'bloqueio /64'].includes(normalizedKey)) {
    const rawFaixa = getParam(call, ['faixa', 'cidr', 'prefixo', 'ip', '1'], '');
    const rawDuracao = getParam(call, ['duração', 'duracao', 'prazo', 'duration', '2'], '');
    const motivo = getParam(call, ['motivo', 'reason', '3'], 'Abuso contínuo na faixa IPv6.');
    const admin = getParam(call, ['administrador', 'admin', 'sysop'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawFaixa ? 'faixa' : '', !rawDuracao ? 'duração' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloqueio de faixa IPv6', missingParams) : undefined;
    const faixa = rawFaixa || '2001:db8::/64';
    const duracao = rawDuracao || '14 dias';
    const meta = [
      `Duração: <span class="font-mono tabular-nums">${escapeTemplateHtml(duracao)}</span>`,
      admin ? `Administrador: ${escapeTemplateHtml(admin)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Bloqueio de faixa IPv6}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe faixa=... e duração=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Bloqueio de faixa IPv6">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Bloqueio de Prefixo IPv6 (CIDR)</div>
          <code class="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-900 border border-rose-200 dark:border-rose-800">${escapeTemplateHtml(faixa)}</code>
        </div>
        <p class="m-0"><strong>Motivo:</strong> ${escapeTemplateHtml(motivo)}</p>
        <div class="text-[11px] text-rose-900/80 dark:text-rose-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 291. {{Homologação de candidatura burocrata}} / {{Bureaucrat certification}} / {{Encerramento de burocrata}}
  if (['homologação de candidatura burocrata', 'homologacao de candidatura burocrata', 'bureaucrat certification', 'encerramento de burocrata'].includes(normalizedKey)) {
    const rawCandidatura = getParam(call, ['candidatura', 'usuário', 'usuario', 'candidate', '1'], '');
    const rawResultado = getParam(call, ['resultado', 'decisão', 'decisao', 'status', '2'], '');
    const quorum = getParam(call, ['quórum', 'quorum', 'votos', '3'], 'Quórum atingido.');
    const burocrata = getParam(call, ['burocrata', 'bureaucrat'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawCandidatura ? 'candidatura' : '', !rawResultado ? 'resultado' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Homologação de candidatura burocrata', missingParams) : undefined;
    const candidatura = rawCandidatura || 'Candidatura';
    const resultado = rawResultado || 'Aprovada';
    const meta = [
      `Apuração: <span class="tabular-nums">${escapeTemplateHtml(quorum)}</span>`,
      burocrata ? `Burocrata: ${escapeTemplateHtml(burocrata)}` : '',
      data ? `<span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : '',
    ].filter(Boolean).join(' · ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Homologação de candidatura burocrata}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe candidatura=... e resultado=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Homologação de candidatura burocrata">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Homologação de Candidatura · ${escapeTemplateHtml(candidatura)}</div>
          <span class="font-semibold">Resultado: ${escapeTemplateHtml(resultado)}</span>
        </div>
        <div class="text-[11px] text-indigo-900/80 dark:text-indigo-200/80">${meta}</div>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 292. {{Falta de categorização}} / {{Sem categoria}} / {{Uncategorized}} / {{Categorizar}}
  if (['falta de categorização', 'falta de categorizacao', 'sem categoria', 'uncategorized', 'categorizar'].includes(normalizedKey)) {
    const tema = getParam(call, ['tema', 'assunto', 'area', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Falta de categorização">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">#</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Esta página ainda não possui categorias temáticas${dataNote}</strong>
          <span>Ajude a organizá-la adicionando ao menos uma categoria enciclopédica${tema ? ` (sugestão: <strong>${escapeTemplateHtml(tema)}</strong>)` : ''}.</span>
        </div>
      </div>`
    );
  }

  // 293. {{Tom ensaístico}} / {{Essay-like}} / {{Ensaio}} / {{Tom opinativo}}
  if (['tom ensaístico', 'tom ensaistico', 'essay-like', 'ensaio', 'tom opinativo'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Tom ensaístico">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">✍</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» apresenta` : 'Este artigo apresenta'} tom ensaístico ou opinativo${dataNote}</strong>
          <span>Reescreva os trechos interpretativos em linguagem enciclopédica neutra, objetiva e baseada em fontes verificáveis.</span>
        </div>
      </div>`
    );
  }

  // 294. {{Muito longo}} / {{Very long}} / {{Longo demais}} / {{Extenso demais}}
  if (['muito longo', 'very long', 'longo demais', 'extenso demais'].includes(normalizedKey)) {
    const tamanho = getParam(call, ['tamanho', 'size', 'extensão', 'extensao', '1'], '');
    const sugestao = getParam(call, ['sugestão', 'sugestao', 'motivo', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-violet-200 dark:border-violet-800/80 bg-violet-50/85 dark:bg-violet-950/35 p-4 text-xs text-violet-950 dark:text-violet-100 font-sans flex items-start gap-3" role="note" data-template="Muito longo">
        <span class="shrink-0 w-7 h-7 rounded-md border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-violet-900/40 flex items-center justify-center font-bold text-violet-700 dark:text-violet-300" aria-hidden="true">↕</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Artigo excessivamente extenso${tamanho ? ` (${escapeTemplateHtml(tamanho)})` : ''}${dataNote}</strong>
          <span>Considere sintetizar seções secundárias em estilo sumário${sugestao ? ` — ${escapeTemplateHtml(sugestao)}` : '.'}</span>
        </div>
      </div>`
    );
  }

  // 295. {{Enredo longo}} / {{Plot}} / {{Sinopse longa}} / {{Resumo de enredo}}
  if (['enredo longo', 'plot', 'sinopse longa', 'resumo de enredo'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Enredo longo">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">✂</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» contém` : 'O resumo de enredo está'} excessivamente detalhado${dataNote}</strong>
          <span>Condense a sinopse destacando apenas os arcos centrais, dando equilíbrio às seções de produção, análise e recepção.</span>
        </div>
      </div>`
    );
  }

  // 296. {{Aviso de ficção}} / {{In-universe}} / {{Universo ficcional}} / {{Ficção}}
  if (['aviso de ficção', 'aviso de ficcao', 'in-universe', 'universo ficcional', 'ficção', 'ficcao'].includes(normalizedKey)) {
    const obra = getParam(call, ['obra', 'universo', 'subject', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Aviso de ficção">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">✦</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Perspectiva do mundo real necessária${obra ? ` · ${escapeTemplateHtml(obra)}` : ''}${dataNote}</strong>
          <span>Descreva personagens, cenários e eventos fictícios indicando claramente autoria, contexto de publicação e relevância cultural fora da obra.</span>
        </div>
      </div>`
    );
  }

  // 297. {{Navegação por século}} / {{Century nav}} / {{Séculos}} / {{Cronologia secular}}
  if (['navegação por século', 'navegacao por seculo', 'century nav', 'séculos', 'seculos', 'cronologia secular'].includes(normalizedKey)) {
    const rawSeculo = getParam(call, ['século', 'seculo', 'century', '1'], '');
    const prefixo = getParam(call, ['prefixo', 'prefix', '2'], 'Século ');
    const missingParams = !rawSeculo ? ['século'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navegação por século', missingParams) : undefined;
    const parsedCentury = Number.parseInt(rawSeculo || '21', 10);
    const center = Number.isFinite(parsedCentury) && parsedCentury >= 1 && parsedCentury <= 40 ? parsedCentury : 21;
    const toRoman = (num: number): string => {
      const pairs: Array<[number, string]> = [[40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
      let rem = Math.max(1, Math.min(49, num));
      let out = '';
      for (const [val, sym] of pairs) {
        while (rem >= val) { out += sym; rem -= val; }
      }
      return out;
    };
    const items = [-2, -1, 0, 1, 2]
      .map(offset => center + offset)
      .filter(c => c >= 1 && c <= 40)
      .map(c => {
        const roman = toRoman(c);
        const target = `${prefixo}${roman}`.trim();
        if (c === center) {
          return `<span class="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold font-serif">${escapeTemplateHtml(roman)}</span>`;
        }
        return `<a href="#/wiki/${encodeURIComponent(target.replace(/\s+/g, '_'))}" class="wiki-link px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400 font-serif">${escapeTemplateHtml(roman)}</a>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Navegação por século}}: século', missingParams, 'missing_required_param', 'Informe século=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-centurynav not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans space-y-1.5" aria-label="Navegação por século" data-template="Navegação por século">
        <div class="flex flex-wrap items-center justify-center gap-1.5">${prefixo ? `<span class="text-slate-600 dark:text-slate-400 font-medium mr-1">${escapeTemplateHtml(prefixo.trim())}:</span>` : ''}${items}</div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 298. {{Mapa de rota}} / {{Routemap}} / {{BS-map}} / {{Trajeto}}
  if (['mapa de rota', 'routemap', 'bs-map', 'trajeto'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'linha', '1'], '');
    const origem = getParam(call, ['origem', 'início', 'inicio', '2'], '');
    const rawParadas = getParam(call, ['paradas', 'estações', 'estacoes', 'stops', '3'], '');
    const destino = getParam(call, ['destino', 'término', 'termino', '4'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawParadas ? 'paradas' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Mapa de rota', missingParams) : undefined;
    const titulo = rawTitulo || 'Traçado da linha';
    const stopsList = [
      origem ? { name: origem, endpoint: true } : null,
      ...(rawParadas || 'Parada A; Parada B')
        .split(/[;•|]/)
        .map(s => s.trim())
        .filter(Boolean)
        .map(name => ({ name, endpoint: false })),
      destino ? { name: destino, endpoint: true } : null,
    ].filter((x): x is { name: string; endpoint: boolean } => x !== null);
    const stopsHtml = stopsList
      .map(
        st => `<li class="flex items-center gap-2.5 py-1">
          <span class="w-2.5 h-2.5 rounded-full shrink-0 ${st.endpoint ? 'bg-blue-600 dark:bg-blue-400 ring-2 ring-blue-200 dark:ring-blue-900' : 'border border-blue-500 dark:border-blue-400 bg-white dark:bg-slate-900'}" aria-hidden="true"></span>
          <a href="#/wiki/${encodeURIComponent(st.name.replace(/\s+/g, '_'))}" class="wiki-link ${st.endpoint ? 'font-bold text-slate-900 dark:text-slate-100' : 'text-slate-700 dark:text-slate-300'} hover:text-blue-700 dark:hover:text-blue-400 hover:underline">${escapeTemplateHtml(st.name)}</a>
        </li>`
      )
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Mapa de rota}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e paradas=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-routemap not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs font-sans space-y-2 max-w-md" data-template="Mapa de rota">
        <div class="font-bold text-slate-900 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-800">${escapeTemplateHtml(titulo)}</div>
        <ul class="m-0 p-0 list-none space-y-0.5">${stopsHtml}</ul>
        ${missingWarnHtml}
      </aside>`
    );
  }

  // 299. {{Barra de predefinição}} / {{Navbar}} / {{Tnavbar}} / {{Links de predefinição}}
  if (['barra de predefinição', 'barra de predefinicao', 'navbar', 'tnavbar', 'links de predefinição', 'links de predefinicao'].includes(normalizedKey)) {
    const rawTarget = getParam(call, ['1', 'predefinição', 'predefinicao', 'template', 'nome'], '');
    const rotulo = getParam(call, ['rótulo', 'rotulo', 'label', '2'], '');
    if (!rawTarget) {
      const diagId = registerMissingRequired?.('Barra de predefinição', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Barra de predefinição}}: nome ausente', ['1'], 'missing_required_param', 'Use {{Barra de predefinição|Navbox}}', diagId, true);
      }
      return '';
    }
    const cleanTarget = rawTarget.replace(/^(?:Predefinição|Predef|Template):/i, '').trim() || rawTarget;
    const slug = encodeURIComponent(`Predefinição:${cleanTarget.replace(/\s+/g, '_')}`);
    const talkSlug = encodeURIComponent(`Predefinição_Discussão:${cleanTarget.replace(/\s+/g, '_')}`);
    return `<span class="wiki-template-navbar inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] font-mono text-slate-600 dark:text-slate-400" data-template="Barra de predefinição">${rotulo ? `<span class="font-sans mr-1 text-slate-700 dark:text-slate-300">${escapeTemplateHtml(rotulo)}:</span>` : ''}<a href="#/wiki/${slug}" title="Ver predefinição" class="text-blue-700 dark:text-blue-400 hover:underline">v</a><span>·</span><a href="#/wiki/${talkSlug}" title="Discussão da predefinição" class="text-blue-700 dark:text-blue-400 hover:underline">d</a><span>·</span><a href="#/edit/${slug}" title="Editar predefinição" class="text-blue-700 dark:text-blue-400 hover:underline">e</a></span>`;
  }

  // 300. {{Redirecionamento suave}} / {{Soft redirect}} / {{Redir suave}} / {{Categoria redirecionada}}
  if (['redirecionamento suave', 'soft redirect', 'redir suave', 'categoria redirecionada'].includes(normalizedKey)) {
    const rawDestino = getParam(call, ['destino', 'alvo', 'target', '1'], '');
    const motivo = getParam(call, ['motivo', 'nota', 'reason', '2'], '');
    const missingParams = !rawDestino ? ['destino'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Redirecionamento suave', missingParams) : undefined;
    const destino = rawDestino || 'Página Principal';
    const href = `#/wiki/${encodeURIComponent(destino.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Redirecionamento suave}}: destino', missingParams, 'missing_required_param', 'Informe destino=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-softredirect not-prose my-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans flex items-start gap-3" role="note" data-template="Redirecionamento suave">
        <span class="shrink-0 w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center font-bold text-blue-700 dark:text-blue-400" aria-hidden="true">↳</span>
        <div class="min-w-0 flex-1 space-y-1">
          <div>Esta página encaminha para: <a href="${href}" class="wiki-link font-bold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(destino)}</a></div>
          ${motivo ? `<p class="m-0 text-slate-600 dark:text-slate-400">${escapeTemplateHtml(motivo)}</p>` : ''}
          ${missingWarnHtml}
        </div>
      </div>`
    );
  }

  // 301. {{Infocaixa ilha}} / {{Info/Ilha}} / {{Infobox island}}
  if (['infocaixa ilha', 'info/ilha', 'infobox island'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa ilha', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Arquipélago', value: getParam(call, ['arquipélago', 'arquipelago', 'archipelago', 'região', 'regiao'], '') },
      { label: 'Área total', value: getParam(call, ['área', 'area'], '') },
      { label: 'População', value: getParam(call, ['população', 'populacao', 'population'], '') },
      { label: 'País / Território', value: getParam(call, ['país', 'pais', 'country'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa ilha}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa ilha',
      title: nome,
      subtitle: 'Geografia Insular',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 302. {{Infocaixa ponte}} / {{Info/Ponte}} / {{Infobox bridge}}
  if (['infocaixa ponte', 'info/ponte', 'infobox bridge'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa ponte', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Atravessa', value: getParam(call, ['atravessa', 'crosses', 'rio'], '') },
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'location', 'cidade'], '') },
      { label: 'Comprimento', value: getParam(call, ['comprimento', 'length', 'extensão', 'extensao'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'opened', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa ponte}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa ponte',
      title: nome,
      subtitle: 'Obra de Arte Viária',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 303. {{Infocaixa usina}} / {{Info/Usina}} / {{Infobox power station}} / {{Infocaixa central elétrica}}
  if (['infocaixa usina', 'info/usina', 'infobox power station', 'infocaixa central elétrica', 'infocaixa central eletrica'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa usina', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const tipo = getParam(call, ['tipo', 'fonte', 'type'], '');
    const rows = [
      { label: 'Tipo / Fonte', value: tipo },
      { label: 'Potência instalada', value: getParam(call, ['potência', 'potencia', 'capacity', 'capacidade'], '') },
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Operação desde', value: getParam(call, ['inauguração', 'inauguracao', 'commissioned', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa usina}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa usina',
      title: nome,
      subtitle: tipo || 'Central Geradora',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 304. {{Infocaixa telescópio}} / {{Info/Telescópio}} / {{Infobox telescope}}
  if (['infocaixa telescópio', 'infocaixa telescopio', 'info/telescópio', 'info/telescopio', 'infobox telescope'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa telescópio', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Tipo', value: getParam(call, ['tipo', 'style', 'espectro'], '') },
      { label: 'Abertura', value: getParam(call, ['abertura', 'diameter', 'diâmetro', 'diametro'], '') },
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'location', 'órbita', 'orbita'], '') },
      { label: 'Operação', value: getParam(call, ['operação', 'operacao', 'first_light', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa telescópio}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa telescópio',
      title: nome,
      subtitle: 'Instrumento Astronômico',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 305. {{Infocaixa revista}} / {{Info/Revista}} / {{Infobox journal}} / {{Infocaixa periódico científico}}
  if (['infocaixa revista', 'info/revista', 'infobox journal', 'infocaixa periódico científico', 'infocaixa periodico cientifico'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'nome', '1'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa revista', missingParams) : undefined;
    const titulo = rawTitulo || pageTitle;
    const rows = [
      { label: 'Disciplina', value: getParam(call, ['área', 'area', 'discipline', 'assunto'], '') },
      { label: 'Editora', value: getParam(call, ['editora', 'publisher'], '') },
      { label: 'Periodicidade', value: getParam(call, ['frequência', 'frequencia', 'frequency', 'periodicidade'], '') },
      { label: 'ISSN', value: getParam(call, ['issn', 'ISSN'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa revista}}: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa revista',
      title: titulo,
      subtitle: 'Periódico Especializado',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 306. {{Infocaixa teatro}} / {{Info/Teatro}} / {{Infobox theatre}} / {{Infobox venue}}
  if (['infocaixa teatro', 'info/teatro', 'infobox theatre', 'infobox venue'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa teatro', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['localização', 'localizacao', 'location', 'cidade'], '') },
      { label: 'Capacidade', value: getParam(call, ['capacidade', 'capacity', 'lugares'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'opened', 'ano'], '') },
      { label: 'Arquiteto(a)', value: getParam(call, ['arquiteto', 'architect'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa teatro}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa teatro',
      title: nome,
      subtitle: 'Espaço Cênico & Auditório',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 307. {{Ruby}} / {{Furigana}} / {{Anotação fonética}} / {{Rubi}}
  if (['ruby', 'furigana', 'anotação fonética', 'anotacao fonetica', 'rubi'].includes(normalizedKey)) {
    const base = getParam(call, ['1', 'texto', 'base'], '');
    const leitura = getParam(call, ['2', 'leitura', 'rt', 'furigana'], '');
    const missingParams = [!base ? '1' : '', !leitura ? '2' : ''].filter(Boolean);
    if (missingParams.length > 0) {
      const diagId = registerMissingRequired?.('Ruby', missingParams);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Ruby}}: informe texto base e leitura', missingParams, 'missing_required_param', 'Use {{Ruby|東京|とうきょう}}', diagId, true);
      }
      return escapeTemplateHtml(base);
    }
    return `<ruby class="wiki-template-ruby" data-template="Ruby">${escapeTemplateHtml(base)}<rp>(</rp><rt class="text-[10px] text-slate-600 dark:text-slate-400 font-normal">${escapeTemplateHtml(leitura)}</rt><rp>)</rp></ruby>`;
  }

  // 308. {{Amostra de cor}} / {{Color box}} / {{Color swatch}} / {{Cor}}
  if (['amostra de cor', 'color box', 'color swatch', 'cor'].includes(normalizedKey)) {
    const rawCor = getParam(call, ['1', 'cor', 'color', 'hex'], '');
    const rotulo = getParam(call, ['rótulo', 'rotulo', 'label', 'nome', '2'], '');
    if (!rawCor) {
      const diagId = registerMissingRequired?.('Amostra de cor', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Amostra de cor}}: cor ausente', ['1'], 'missing_required_param', 'Use {{Amostra de cor|#2563eb|Azul}}', diagId, true);
      }
      return '';
    }
    const cleanCor = /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/.test(rawCor.trim()) ? rawCor.trim() : '#64748b';
    return `<span class="wiki-template-swatch inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-sans text-slate-800 dark:text-slate-200" data-template="Amostra de cor"><span class="inline-block w-3 h-3 rounded-xs border border-black/15 dark:border-white/20 shrink-0" style="background-color:${escapeHtmlAttr(cleanCor)}" aria-hidden="true"></span><span>${escapeTemplateHtml(rotulo || cleanCor)}</span></span>`;
  }

  // 309. {{Fórmula química}} / {{Chem}} / {{Chem2}} / {{Química}}
  if (['fórmula química', 'formula quimica', 'chem', 'chem2', 'química', 'quimica'].includes(normalizedKey)) {
    const rawFormula = getParam(call, ['1', 'fórmula', 'formula', 'expr'], '');
    if (!rawFormula) {
      const diagId = registerMissingRequired?.('Fórmula química', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Fórmula química}}: fórmula ausente', ['1'], 'missing_required_param', 'Use {{Fórmula química|H2O}}', diagId, true);
      }
      return '';
    }
    const formatted = escapeTemplateHtml(rawFormula)
      .replace(/([A-Za-z)\]])(\d+)/g, '$1<sub>$2</sub>')
      .replace(/\^([0-9]*[+-])/g, '<sup>$1</sup>');
    return `<span class="wiki-template-chem font-sans text-slate-900 dark:text-slate-100 whitespace-nowrap" data-template="Fórmula química">${formatted}</span>`;
  }

  // 310. {{Botão}} / {{Button}} / {{UI button}} / {{Botão UI}}
  if (['botão', 'botao', 'button', 'ui button', 'botão ui', 'botao ui'].includes(normalizedKey)) {
    const label = getParam(call, ['1', 'rótulo', 'rotulo', 'texto', 'label'], '');
    const cor = getParam(call, ['cor', 'color', 'tipo', '2'], 'neutral').toLowerCase();
    if (!label) {
      const diagId = registerMissingRequired?.('Botão', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Botão}}: rótulo ausente', ['1'], 'missing_required_param', 'Use {{Botão|Salvar}}', diagId, true);
      }
      return '';
    }
    let btnCls = 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100';
    if (['blue', 'azul', 'primary'].includes(cor)) {
      btnCls = 'border-blue-600 dark:border-blue-500 bg-blue-600 text-white';
    } else if (['emerald', 'verde', 'success'].includes(cor)) {
      btnCls = 'border-emerald-600 dark:border-emerald-500 bg-emerald-600 text-white';
    } else if (['rose', 'vermelho', 'danger', 'red'].includes(cor)) {
      btnCls = 'border-rose-600 dark:border-rose-500 bg-rose-600 text-white';
    }
    return `<span class="wiki-template-button inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-sans font-semibold shadow-2xs ${btnCls}" data-template="Botão">${escapeTemplateHtml(label)}</span>`;
  }

  // 311. {{Verificar fonte}} / {{Verify source}} / {{Checar fonte}} / {{Verificação necessária}}
  if (['verificar fonte', 'verify source', 'checar fonte', 'verificação necessária', 'verificacao necessaria'].includes(normalizedKey)) {
    const motivo = getParam(call, ['motivo', 'nota', 'reason', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const tooltip = [motivo || 'Conferir correspondência fiel com a fonte citada.', data ? `(${data})` : ''].filter(Boolean).join(' ');
    return `<sup class="wiki-template-verify text-[10px] font-sans font-semibold text-amber-700 dark:text-amber-400" title="${escapeHtmlAttr(tooltip)}" data-template="Verificar fonte">[verificar fonte]</sup>`;
  }

  // 312. {{Arquivo web}} / {{Wayback}} / {{Webarchive}} / {{Arquivo da web}}
  if (['arquivo web', 'wayback', 'webarchive', 'arquivo da web'].includes(normalizedKey)) {
    const url = getParam(call, ['url', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const titulo = getParam(call, ['título', 'titulo', 'title', '3'], 'Arquivado');
    if (!url) {
      const diagId = registerMissingRequired?.('Arquivo web', ['url']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Arquivo web}}: url ausente', ['url'], 'missing_required_param', 'Use {{Arquivo web|url=https://web.archive.org/...}}', diagId, true);
      }
      return '';
    }
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const linkPart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeTemplateHtml(titulo)}</a>`
      : `<span class="text-slate-600 dark:text-slate-400">${escapeTemplateHtml(titulo)}</span>`;
    return `<span class="wiki-template-webarchive text-xs font-sans text-slate-600 dark:text-slate-400" data-template="Arquivo web">${linkPart}${data ? ` em <span class="font-mono tabular-nums">${escapeTemplateHtml(data)}</span>` : ''}</span>`;
  }

  // 313. {{Citar discurso}} / {{Cite speech}} / {{Citar palestra}}
  if (['citar discurso', 'cite speech', 'citar palestra'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawOrador = getParam(call, ['orador', 'autor', 'speaker', 'author', '2'], '');
    const evento = getParam(call, ['evento', 'ocasião', 'ocasiao', 'event'], '');
    const local = getParam(call, ['local', 'location'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawOrador ? 'orador' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar discurso', missingParams) : undefined;
    const titulo = rawTitulo || 'Discurso';
    const orador = rawOrador || 'Orador';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `«${escapeTemplateHtml(titulo)}»`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e orador=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(orador)}.`,
      titlePart + '.',
      evento ? `<em>${escapeTemplateHtml(evento)}</em>.` : '',
      local ? `${escapeTemplateHtml(local)},` : '',
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar discurso">${parts.join(' ')}</cite>`;
  }

  // 314. {{Citar entrevista}} / {{Cite interview}} / {{Entrevista}}
  if (['citar entrevista', 'cite interview', 'entrevista'].includes(normalizedKey)) {
    const rawEntrevistado = getParam(call, ['entrevistado', 'sujeito', 'subject', '1'], '');
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '2'], '');
    const entrevistador = getParam(call, ['entrevistador', 'interviewer'], '');
    const veiculo = getParam(call, ['veículo', 'veiculo', 'trabalho', 'work', 'publicação', 'publicacao'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawEntrevistado ? 'entrevistado' : '', !rawTitulo ? 'título' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar entrevista', missingParams) : undefined;
    const entrevistado = rawEntrevistado || 'Entrevistado';
    const titulo = rawTitulo || 'Entrevista';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `«${escapeTemplateHtml(titulo)}»`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe entrevistado=... e título=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(entrevistado)}.`,
      titlePart,
      entrevistador ? `(entrevistado por ${escapeTemplateHtml(entrevistador)}).` : '(entrevista).',
      veiculo ? `<em>${escapeTemplateHtml(veiculo)}</em>.` : '',
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar entrevista">${parts.join(' ')}</cite>`;
  }

  // 315. {{Bibcode}} / {{ADS}} / {{Astrophysics Data System}}
  if (['bibcode', 'ads', 'astrophysics data system'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'bibcode', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('Bibcode', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Bibcode}}: código ausente', ['1'], 'missing_required_param', 'Use {{Bibcode|2024ApJ...960...12A}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9.&]/g, '');
    const href = `https://ui.adsabs.harvard.edu/abs/${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-bibcode font-mono text-xs tabular-nums whitespace-nowrap" data-template="Bibcode">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}Bibcode <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 316. {{LCCN}} / {{Library of Congress}}
  if (['lccn', 'library of congress'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'lccn', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('LCCN', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{LCCN}}: código ausente', ['1'], 'missing_required_param', 'Use {{LCCN|n79021164}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9-]/g, '');
    const href = `https://lccn.loc.gov/${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-lccn font-mono text-xs tabular-nums whitespace-nowrap" data-template="LCCN">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}LCCN <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 317. {{Revisão por especialista}} / {{Expert needed}} / {{Especialista}} / {{Revisão técnica}}
  if (['revisão por especialista', 'revisao por especialista', 'expert needed', 'especialista', 'revisão técnica', 'revisao tecnica'].includes(normalizedKey)) {
    const area = getParam(call, ['área', 'area', 'assunto', 'subject', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-violet-200 dark:border-violet-800/80 bg-violet-50/85 dark:bg-violet-950/35 p-4 text-xs text-violet-950 dark:text-violet-100 font-sans flex items-start gap-3" role="note" data-template="Revisão por especialista">
        <span class="shrink-0 w-7 h-7 rounded-md border border-violet-200 dark:border-violet-800 bg-white/90 dark:bg-violet-900/40 flex items-center justify-center font-bold text-violet-700 dark:text-violet-300" aria-hidden="true">⚛</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Solicita-se revisão técnica especializada${area ? ` · ${escapeTemplateHtml(area)}` : ''}${dataNote}</strong>
          <span>${motivo ? escapeTemplateHtml(motivo) : 'Editores com formação ou domínio na área são convidados a conferir a precisão terminológica e conceitual.'}</span>
        </div>
      </div>`
    );
  }

  // 318. {{Contexto temporal}} / {{Time-context}} / {{Anacronismo}} / {{Cronologia confusa}}
  if (['contexto temporal', 'time-context', 'anacronismo', 'cronologia confusa'].includes(normalizedKey)) {
    const trecho = getParam(call, ['trecho', 'seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Contexto temporal">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">◷</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${trecho ? `Em «${escapeTemplateHtml(trecho)}», faltam` : 'Faltam'} referências temporais absolutas${dataNote}</strong>
          <span>Substitua expressões vagas como «atualmente» ou «recentemente» por anos ou períodos exatos verificáveis.</span>
        </div>
      </div>`
    );
  }

  // 319. {{Excesso de citações}} / {{Over-quotation}} / {{Muitas citações}} / {{Citação excessiva}}
  if (['excesso de citações', 'excesso de citacoes', 'over-quotation', 'muitas citações', 'muitas citacoes', 'citação excessiva', 'citacao excessiva'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Excesso de citações">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">“”</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» contém` : 'Este verbete contém'} excesso de citações literais${dataNote}</strong>
          <span>Resuma os trechos transcritos em paráfrase enciclopédica própria, mantendo as referências bibliográficas originais.</span>
        </div>
      </div>`
    );
  }

  // 320. {{Tradução incompleta}} / {{Incomplete translation}} / {{Falta traduzir}} / {{Trecho não traduzido}}
  if (['tradução incompleta', 'traducao incompleta', 'incomplete translation', 'falta traduzir', 'trecho não traduzido', 'trecho nao traduzido'].includes(normalizedKey)) {
    const idioma = getParam(call, ['idioma', 'lang', '1'], '');
    const secao = getParam(call, ['seção', 'secao', 'section', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Tradução incompleta">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">文</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Tradução em andamento ainda incompleta${idioma ? ` (do ${escapeTemplateHtml(idioma)})` : ''}${dataNote}</strong>
          <span>${secao ? `A seção «${escapeTemplateHtml(secao)}» ainda apresenta` : 'Ainda há'} trechos pendentes de tradução para o português.</span>
        </div>
      </div>`
    );
  }

  // 321. {{Sem notas de rodapé}} / {{No footnotes}} / {{Referências sem notas}} / {{Notas no texto}}
  if (['sem notas de rodapé', 'sem notas de rodape', 'no footnotes', 'referências sem notas', 'referencias sem notas', 'notas no texto'].includes(normalizedKey)) {
    const artigo = getParam(call, ['artigo', 'seção', 'secao', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Sem notas de rodapé">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">[1]</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Fontes listadas sem notas de rodapé em linha${artigo ? ` (${escapeTemplateHtml(artigo)})` : ''}${dataNote}</strong>
          <span>Vincule cada afirmação diretamente às fontes citadas usando chamadas <code>&lt;ref&gt;...&lt;/ref&gt;</code> ao longo do texto.</span>
        </div>
      </div>`
    );
  }

  // 322. {{Navegação por década}} / {{Decade nav}} / {{Décadas}} / {{Cronologia decenal}}
  if (['navegação por década', 'navegacao por decada', 'decade nav', 'décadas', 'decadas', 'cronologia decenal'].includes(normalizedKey)) {
    const rawDecada = getParam(call, ['década', 'decada', 'decade', '1'], '');
    const prefixo = getParam(call, ['prefixo', 'prefix', '2'], 'Década de ');
    const missingParams = !rawDecada ? ['década'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navegação por década', missingParams) : undefined;
    const parsed = Number.parseInt(rawDecada || '2020', 10);
    const center = Number.isFinite(parsed) ? Math.floor(parsed / 10) * 10 : 2020;
    const decades = [-20, -10, 0, 10, 20].map(off => center + off);
    const itemsHtml = decades
      .map(dec => {
        const target = `${prefixo}${dec}`.trim();
        if (dec === center) {
          return `<span class="px-2 py-0.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold font-mono tabular-nums">${escapeTemplateHtml(String(dec))}</span>`;
        }
        return `<a href="#/wiki/${encodeURIComponent(target.replace(/\s+/g, '_'))}" class="wiki-link px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400 font-mono tabular-nums">${escapeTemplateHtml(String(dec))}</a>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Navegação por década}}: década', missingParams, 'missing_required_param', 'Informe década=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-decadenav not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans space-y-1.5" aria-label="Navegação por década" data-template="Navegação por década">
        <div class="flex flex-wrap items-center justify-center gap-1.5">${prefixo ? `<span class="text-slate-600 dark:text-slate-400 font-medium mr-1">${escapeTemplateHtml(prefixo.trim())}:</span>` : ''}${itemsHtml}</div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 323. {{Artigo principal da categoria}} / {{Cat main}} / {{Category main}} / {{Categoria principal}}
  if (['artigo principal da categoria', 'cat main', 'category main', 'categoria principal'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', '1'], '');
    const titulo = getParam(call, ['título', 'titulo', '2'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Artigo principal da categoria', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo Principal';
    const label = titulo || artigo;
    const href = `#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Artigo principal da categoria}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans flex flex-wrap items-center gap-2" data-template="Artigo principal da categoria">
        <span>O artigo principal desta categoria é <a href="${href}" class="wiki-link font-bold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(label)}</a>.</span>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 324. {{Ver subpáginas}} / {{Subpages}} / {{Lista de subpáginas}} / {{PrefixIndex}}
  if (['ver subpáginas', 'ver subpaginas', 'subpages', 'lista de subpáginas', 'lista de subpaginas', 'prefixindex'].includes(normalizedKey)) {
    const rawRaiz = getParam(call, ['raiz', 'prefixo', '1'], '');
    const rawItens = getParam(call, ['itens', 'subpáginas', 'subpaginas', '2'], 'Arquivo; Discussão');
    const missingParams = !rawRaiz ? ['raiz'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Ver subpáginas', missingParams) : undefined;
    const raiz = rawRaiz || pageTitle;
    const listHtml = rawItens
      .split(/[;•|]/)
      .map(s => s.trim())
      .filter(Boolean)
      .map(sub => {
        const full = `${raiz}/${sub}`;
        return `<a href="#/wiki/${encodeURIComponent(full.replace(/\s+/g, '_'))}" class="wiki-link px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(sub)}</a>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Ver subpáginas}}: raiz', missingParams, 'missing_required_param', 'Informe raiz=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-subpages not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 p-3.5 text-xs font-sans space-y-2" aria-label="Subpáginas" data-template="Ver subpáginas">
        <div class="font-bold text-slate-900 dark:text-slate-100">Subpáginas de <span class="font-mono">${escapeTemplateHtml(raiz)}/</span></div>
        <div class="flex flex-wrap gap-1.5">${listHtml}</div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 325. {{Série de artigos}} / {{Part of a series}} / {{Parte da série}} / {{Série temática}}
  if (['série de artigos', 'serie de artigos', 'part of a series', 'parte da série', 'parte da serie', 'série temática', 'serie tematica'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'tema', '1'], '');
    const rawItens = getParam(call, ['itens', 'tópicos', 'topicos', 'artigos', '2'], '');
    const atual = getParam(call, ['atual', 'current', '3'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawItens ? 'itens' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Série de artigos', missingParams) : undefined;
    const titulo = rawTitulo || 'Série de Artigos';
    const itemsHtml = (rawItens || 'Parte 1; Parte 2')
      .split(/[;•|]/)
      .map(s => s.trim())
      .filter(Boolean)
      .map(item => {
        const isCurrent = atual && item.toLowerCase() === atual.trim().toLowerCase();
        if (isCurrent) {
          return `<li class="px-2.5 py-1 rounded bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 font-bold text-blue-900 dark:text-blue-200">${escapeTemplateHtml(item)}</li>`;
        }
        return `<li><a href="#/wiki/${encodeURIComponent(item.replace(/\s+/g, '_'))}" class="wiki-link block px-2.5 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(item)}</a></li>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Série de artigos}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e itens=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-series not-prose float-right clear-right ml-6 mb-4 w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-3.5 text-xs font-sans space-y-2" data-template="Série de artigos">
        <div class="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">Parte da série sobre</div>
        <div class="font-bold text-sm text-slate-900 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-800">${escapeTemplateHtml(titulo)}</div>
        <ul class="m-0 p-0 list-none space-y-1">${itemsHtml}</ul>
        ${missingWarnHtml}
      </aside>`
    );
  }

  // 326. {{Infocaixa aeroporto}} / {{Infobox airport}} / {{Info/Aeródromo}} / {{Ficha de aeroporto}}
  if (['infocaixa aeroporto', 'infobox airport', 'info/aeródromo', 'info/aerodromo', 'ficha de aeroporto'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa aeroporto', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'IATA', value: getParam(call, ['iata', 'IATA'], '') },
      { label: 'ICAO', value: getParam(call, ['icao', 'ICAO'], '') },
      { label: 'Cidade servida', value: getParam(call, ['cidade', 'localização', 'localizacao', 'city'], '') },
      { label: 'Pistas', value: getParam(call, ['pistas', 'runways'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'opened', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa aeroporto}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa aeroporto',
      title: nome,
      subtitle: 'Infraestrutura Aeroportuária',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 327. {{Infocaixa ferrovia}} / {{Info/Ferrovia}} / {{Infobox rail line}} / {{Infobox railway}}
  if (['infocaixa ferrovia', 'info/ferrovia', 'infobox rail line', 'infobox railway'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa ferrovia', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Extensão', value: getParam(call, ['extensão', 'extensao', 'length', 'km'], '') },
      { label: 'Bitola', value: getParam(call, ['bitola', 'gauge'], '') },
      { label: 'Estações', value: getParam(call, ['estações', 'estacoes', 'stations'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'opened', 'ano'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa ferrovia}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa ferrovia',
      title: nome,
      subtitle: 'Sistema Ferroviário',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 328. {{Infocaixa vulcão}} / {{Info/Vulcão}} / {{Infobox volcano}}
  if (['infocaixa vulcão', 'infocaixa vulcao', 'info/vulcão', 'info/vulcao', 'infobox volcano'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa vulcão', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Altitude', value: getParam(call, ['altitude', 'elevation', 'elevação', 'elevacao'], '') },
      { label: 'País / Região', value: getParam(call, ['país', 'pais', 'country', 'localização', 'localizacao'], '') },
      { label: 'Tipo', value: getParam(call, ['tipo', 'type'], '') },
      { label: 'Última erupção', value: getParam(call, ['última_erupção', 'ultima_erupcao', 'last_eruption'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa vulcão}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa vulcão',
      title: nome,
      subtitle: 'Formação Vulcânica',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 329. {{Infocaixa lago}} / {{Info/Lago}} / {{Infobox lake}}
  if (['infocaixa lago', 'info/lago', 'infobox lake'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa lago', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Área superficial', value: getParam(call, ['área', 'area'], '') },
      { label: 'Profundidade', value: getParam(call, ['profundidade', 'depth'], '') },
      { label: 'País(es)', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Afluentes', value: getParam(call, ['afluentes', 'inflow'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa lago}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa lago',
      title: nome,
      subtitle: 'Hidrografia Lacustre',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 330. {{Infocaixa satélite}} / {{Info/Satélite}} / {{Infobox satellite}}
  if (['infocaixa satélite', 'infocaixa satelite', 'info/satélite', 'info/satelite', 'infobox satellite'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa satélite', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Agência / Operador', value: getParam(call, ['agência', 'agencia', 'operator', 'agency'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'launch_date'], '') },
      { label: 'Órbita', value: getParam(call, ['órbita', 'orbita', 'orbit'], '') },
      { label: 'Duração', value: getParam(call, ['duração', 'duracao', 'duration', 'mission_duration'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa satélite}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa satélite',
      title: nome,
      subtitle: 'Missão Espacial',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 331. {{Infocaixa partido político}} / {{Info/Partido político}} / {{Infobox political party}}
  if (['infocaixa partido político', 'infocaixa partido politico', 'info/partido político', 'info/partido politico', 'infobox political party'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa partido político', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const sigla = getParam(call, ['sigla', 'abreviação', 'abreviacao', 'abbreviation'], '');
    const rows = [
      { label: 'Sigla', value: sigla },
      { label: 'Ideologia', value: getParam(call, ['ideologia', 'ideology'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded', 'ano'], '') },
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa partido político}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa partido político',
      title: nome,
      subtitle: sigla ? `Organização Partidária · ${sigla}` : 'Organização Partidária',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 332. {{Revelação oculta}} / {{Inline spoiler}} / {{Texto velado}} / {{Spoiler inline}}
  if (['revelação oculta', 'revelacao oculta', 'inline spoiler', 'texto velado', 'spoiler inline'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'conteúdo', 'conteudo'], '');
    const aviso = getParam(call, ['aviso', 'rótulo', 'rotulo', 'label', '2'], 'Spoiler');
    if (!texto) {
      const diagId = registerMissingRequired?.('Revelação oculta', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Revelação oculta}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Revelação oculta|Texto revelado ao clicar}}', diagId, true);
      }
      return '';
    }
    return `<details class="wiki-template-inlinespoiler inline-block align-baseline rounded border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-1.5 py-0.5 text-xs font-sans" data-template="Revelação oculta"><summary class="cursor-pointer font-semibold text-amber-800 dark:text-amber-300 select-none">${escapeTemplateHtml(aviso)}</summary><span class="ml-1 text-slate-800 dark:text-slate-200">${escapeTemplateHtml(texto)}</span></details>`;
  }

  // 333. {{Lista ordenada}} / {{Ordered list}} / {{Olist}} / {{Lista numerada}}
  if (['lista ordenada', 'ordered list', 'olist', 'lista numerada'].includes(normalizedKey)) {
    const rawItens = getParam(call, ['1', 'itens', 'items'], '');
    const rawInicio = getParam(call, ['início', 'inicio', 'start', '2'], '1');
    const missingParams = !rawItens ? ['1'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista ordenada', missingParams) : undefined;
    const startNum = Number.parseInt(rawInicio, 10);
    const safeStart = Number.isFinite(startNum) && startNum >= 0 ? startNum : 1;
    const items = (rawItens || 'Item 1; Item 2')
      .split(/[;•]/)
      .map(s => s.trim())
      .filter(Boolean);
    const itemsHtml = items.map(it => `<li>${escapeTemplateHtml(it)}</li>`).join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Lista ordenada}}: itens', missingParams, 'missing_required_param', 'Use {{Lista ordenada|Primeiro; Segundo}}', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-olist not-prose my-2 text-xs font-sans text-slate-800 dark:text-slate-200" data-template="Lista ordenada">
        <ol start="${safeStart}" class="m-0 pl-5 list-decimal space-y-0.5">${itemsHtml}</ol>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 334. {{Caixa de fórmula}} / {{Mathbox}} / {{Equation box}} / {{Equação destacada}}
  if (['caixa de fórmula', 'caixa de formula', 'mathbox', 'equation box', 'equação destacada', 'equacao destacada'].includes(normalizedKey)) {
    const rawEq = getParam(call, ['equação', 'equacao', 'equation', 'fórmula', 'formula', '1'], '');
    const rotulo = getParam(call, ['rótulo', 'rotulo', 'número', 'numero', 'label', '2'], '');
    const descricao = getParam(call, ['descrição', 'descricao', 'description', '3'], '');
    const missingParams = !rawEq ? ['equação'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Caixa de fórmula', missingParams) : undefined;
    const eq = rawEq || 'E = mc²';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Caixa de fórmula}}: equação', missingParams, 'missing_required_param', 'Informe equação=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<figure class="wiki-template wiki-template-mathbox not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-4 py-3 font-sans space-y-1.5" data-template="Caixa de fórmula">
        <div class="flex items-center justify-between gap-4">
          <div class="flex-1 text-center font-serif text-base text-slate-900 dark:text-slate-100">${escapeTemplateHtml(eq)}</div>
          ${rotulo ? `<span class="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">${escapeTemplateHtml(rotulo)}</span>` : ''}
        </div>
        ${descricao ? `<figcaption class="text-xs text-center text-slate-600 dark:text-slate-400">${escapeTemplateHtml(descricao)}</figcaption>` : ''}
        ${missingWarnHtml}
      </figure>`
    );
  }

  // 335. {{Citação em bloco}} / {{Blockquote}} / {{Citação recuada}}
  if (['citação em bloco', 'citacao em bloco', 'blockquote', 'citação recuada', 'citacao recuada'].includes(normalizedKey)) {
    const rawTexto = getParam(call, ['texto', 'quote', 'citação', 'citacao', '1'], '');
    const autor = getParam(call, ['autor', 'author', '2'], '');
    const obra = getParam(call, ['obra', 'fonte', 'source', '3'], '');
    const missingParams = !rawTexto ? ['texto'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citação em bloco', missingParams) : undefined;
    const texto = rawTexto || 'Trecho citado em bloco.';
    const attribution = [autor ? `<strong>${escapeTemplateHtml(autor)}</strong>` : '', obra ? `<em>${escapeTemplateHtml(obra)}</em>` : ''].filter(Boolean).join(', ');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Citação em bloco}}: texto', missingParams, 'missing_required_param', 'Informe texto=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<blockquote class="wiki-template wiki-template-blockquote not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 px-5 py-3.5 text-sm font-serif text-slate-800 dark:text-slate-200 space-y-2" data-template="Citação em bloco">
        <p class="m-0 italic leading-relaxed">“${escapeTemplateHtml(texto)}”</p>
        ${attribution ? `<footer class="text-xs font-sans text-slate-600 dark:text-slate-400">— ${attribution}</footer>` : ''}
        ${missingWarnHtml}
      </blockquote>`
    );
  }

  // 336. {{Bloco de código}} / {{Code block}} / {{Source}} / {{Código fonte}}
  if (['bloco de código', 'bloco de codigo', 'code block', 'source', 'código fonte', 'codigo fonte'].includes(normalizedKey)) {
    const rawCodigo = getParam(call, ['código', 'codigo', 'code', '1'], '');
    const linguagem = getParam(call, ['linguagem', 'lang', '2'], '');
    const missingParams = !rawCodigo ? ['código'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Bloco de código', missingParams) : undefined;
    const codigo = rawCodigo || '// código';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Bloco de código}}: código', missingParams, 'missing_required_param', 'Informe código=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-codeblock not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100 overflow-hidden text-xs font-mono" data-template="Bloco de código">
        ${linguagem ? `<div class="px-3 py-1 border-b border-slate-800 bg-slate-900 text-[11px] text-slate-400 font-sans uppercase tracking-wider">${escapeTemplateHtml(linguagem)}</div>` : ''}
        <pre class="m-0 p-3.5 overflow-x-auto leading-relaxed"><code>${escapeTemplateHtml(codigo)}</code></pre>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 337. {{Citar áudio}} / {{Cite audio}} / {{Citar gravação}} / {{Citar album}}
  if (['citar áudio', 'citar audio', 'cite audio', 'citar gravação', 'citar gravacao', 'citar album'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawAutor = getParam(call, ['autor', 'intérprete', 'interprete', 'artist', 'author', '2'], '');
    const gravadora = getParam(call, ['gravadora', 'selo', 'label'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawAutor ? 'autor' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar áudio', missingParams) : undefined;
    const titulo = rawTitulo || 'Gravação Sonora';
    const autor = rawAutor || 'Artista';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e autor=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(autor)}.`,
      titlePart,
      '[áudio].',
      gravadora ? `${escapeTemplateHtml(gravadora)},` : '',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar áudio">${parts.join(' ')}</cite>`;
  }

  // 338. {{Citar documento oficial}} / {{Cite document}} / {{Citar ata}} / {{Documento oficial}}
  if (['citar documento oficial', 'cite document', 'citar ata', 'documento oficial'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawOrgao = getParam(call, ['órgão', 'orgao', 'instituição', 'instituicao', 'emissor', '2'], '');
    const protocolo = getParam(call, ['protocolo', 'número', 'numero', 'id'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawOrgao ? 'órgão' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar documento oficial', missingParams) : undefined;
    const titulo = rawTitulo || 'Documento Oficial';
    const orgao = rawOrgao || 'Instituição';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `«${escapeTemplateHtml(titulo)}»`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e órgão=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(orgao)}.`,
      titlePart + '.',
      protocolo ? `Protocolo <span class="font-mono tabular-nums">${escapeTemplateHtml(protocolo)}</span>.` : '',
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar documento oficial">${parts.join(' ')}</cite>`;
  }

  // 339. {{Handle}} / {{HDL}}
  if (['handle', 'hdl'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'hdl', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('Handle', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Handle}}: código ausente', ['1'], 'missing_required_param', 'Use {{Handle|10183/12345}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9._/-]/g, '');
    const href = `https://hdl.handle.net/${(cleanCode || code).split('/').map(encodeURIComponent).join('/')}`;
    return `<span class="wiki-template-handle font-mono text-xs tabular-nums whitespace-nowrap" data-template="Handle">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}hdl:<a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 340. {{S2CID}} / {{Semantic Scholar}}
  if (['s2cid', 'semantic scholar'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 's2cid', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('S2CID', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{S2CID}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{S2CID|215416146}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^0-9]/g, '');
    const href = `https://api.semanticscholar.org/CorpusID:${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-s2cid font-mono text-xs tabular-nums whitespace-nowrap" data-template="S2CID">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}S2CID <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 341. {{SSRN}} / {{Social Science Research Network}}
  if (['ssrn', 'social science research network'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'ssrn', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('SSRN', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{SSRN}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{SSRN|4123456}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^0-9]/g, '');
    const href = `https://papers.ssrn.com/sol3/papers.cfm?abstract_id=${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-ssrn font-mono text-xs tabular-nums whitespace-nowrap" data-template="SSRN">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}SSRN <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 342. {{Peso indevido}} / {{Undue weight}} / {{Equilíbrio de fontes}} / {{Desequilíbrio}}
  if (['peso indevido', 'undue weight', 'equilíbrio de fontes', 'equilibrio de fontes', 'desequilíbrio', 'desequilibrio'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Peso indevido">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⚖</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» pode` : 'Este verbete pode'} conferir peso indevido a certas perspectivas${dataNote}</strong>
          <span>${motivo ? escapeTemplateHtml(motivo) : 'Rebalanceie a extensão dedicada a cada ponto de vista em proporção direta à sua representatividade nas fontes fiáveis.'}</span>
        </div>
      </div>`
    );
  }

  // 343. {{Falta de introdução}} / {{Lead missing}} / {{Sem introdução}} / {{Introdução ausente}}
  if (['falta de introdução', 'falta de introducao', 'lead missing', 'sem introdução', 'sem introducao', 'introdução ausente', 'introducao ausente'].includes(normalizedKey)) {
    const tema = getParam(call, ['tema', 'assunto', 'subject', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Falta de introdução">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">¶</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Falta uma seção introdutória clara${tema ? ` sobre «${escapeTemplateHtml(tema)}»` : ''}${dataNote}</strong>
          <span>Redija um ou mais parágrafos iniciais que definam o assunto e sintetizem os pontos principais do artigo.</span>
        </div>
      </div>`
    );
  }

  // 344. {{Texto em tópicos}} / {{Prose timeline}} / {{Formato de tópicos}} / {{Lista para prosa}}
  if (['texto em tópicos', 'texto em topicos', 'prose timeline', 'formato de tópicos', 'formato de topicos', 'lista para prosa'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Texto em tópicos">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">≡</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» está` : 'Este trecho está'} redigido em formato de tópicos${dataNote}</strong>
          <span>Converta a enumeração em prosa enciclopédica articulada sempre que o conteúdo exigir contextualização histórica ou conceitual.</span>
        </div>
      </div>`
    );
  }

  // 345. {{Evento futuro}} / {{Future}} / {{Obra futura}} / {{Projeto futuro}}
  if (['evento futuro', 'future', 'obra futura', 'projeto futuro'].includes(normalizedKey)) {
    const tipo = getParam(call, ['tipo', 'categoria', 'type', '1'], 'evento programado');
    const previsao = getParam(call, ['previsão', 'previsao', 'data_prevista', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans flex items-start gap-3" role="note" data-template="Evento futuro">
        <span class="shrink-0 w-7 h-7 rounded-md border border-sky-200 dark:border-sky-800 bg-white/90 dark:bg-sky-900/40 flex items-center justify-center font-bold text-sky-700 dark:text-sky-300" aria-hidden="true">◷</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Aviso de evento futuro · ${escapeTemplateHtml(tipo)}${previsao ? ` (previsto para ${escapeTemplateHtml(previsao)})` : ''}${dataNote}</strong>
          <span>As informações podem mudar rapidamente conforme o cronograma oficial e a publicação de fontes atualizadas.</span>
        </div>
      </div>`
    );
  }

  // 346. {{Revisão gramatical}} / {{Spelling}} / {{Grammar check}} / {{Ortografia e gramática}}
  if (['revisão gramatical', 'revisao gramatical', 'spelling', 'grammar check', 'ortografia e gramática', 'ortografia e gramatica'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const obs = getParam(call, ['observação', 'observacao', 'motivo', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Revisão gramatical">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">Aa</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Necessita revisão ortográfica e gramatical${secao ? ` em «${escapeTemplateHtml(secao)}»` : ''}${dataNote}</strong>
          <span>${obs ? escapeTemplateHtml(obs) : 'Corrija desvios de concordância, pontuação e ortografia mantendo a clareza enciclopédica.'}</span>
        </div>
      </div>`
    );
  }

  // 347. {{Navegação de portais}} / {{Portal bar}} / {{Barra de portais}} / {{Portais relacionados}}
  if (['navegação de portais', 'navegacao de portais', 'portal bar', 'barra de portais', 'portais relacionados'].includes(normalizedKey)) {
    const rawPortais = getParam(call, ['portais', 'itens', '1'], '');
    const missingParams = !rawPortais ? ['portais'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navegação de portais', missingParams) : undefined;
    const portais = (rawPortais || 'Enciclopédia')
      .split(/[;•|]/)
      .map(s => s.trim())
      .filter(Boolean);
    const linksHtml = portais
      .map(portal => {
        const target = `Portal:${portal.replace(/^Portal:/i, '').trim()}`;
        return `<a href="#/wiki/${encodeURIComponent(target.replace(/\s+/g, '_'))}" class="wiki-link px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 font-medium hover:underline">Portal ${escapeTemplateHtml(portal.replace(/^Portal:/i, '').trim())}</a>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Navegação de portais}}: portais', missingParams, 'missing_required_param', 'Informe portais=Ciência; Tecnologia', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-portalbar not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans space-y-1.5" aria-label="Barra de portais" data-template="Navegação de portais">
        <div class="flex flex-wrap items-center justify-center gap-2">${linksHtml}</div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 348. {{Ver categoria}} / {{Cat see also}} / {{Categoria relacionada}} / {{See cat}}
  if (['ver categoria', 'cat see also', 'categoria relacionada', 'see cat'].includes(normalizedKey)) {
    const rawCat = getParam(call, ['categoria', 'cat', '1'], '');
    const desc = getParam(call, ['descrição', 'descricao', 'description', '2'], '');
    const missingParams = !rawCat ? ['categoria'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Ver categoria', missingParams) : undefined;
    const cleanCat = (rawCat || 'Enciclopédia').replace(/^Categoria:/i, '').trim();
    const href = `#/wiki/${encodeURIComponent(`Categoria:${cleanCat}`.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Ver categoria}}: categoria', missingParams, 'missing_required_param', 'Informe categoria=...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans flex flex-wrap items-center gap-2" data-template="Ver categoria">
        <span>Veja também a categoria: <a href="${href}" class="wiki-link font-bold text-blue-700 dark:text-blue-400 hover:underline">Categoria:${escapeTemplateHtml(cleanCat)}</a>${desc ? ` — ${escapeTemplateHtml(desc)}` : '.'}</span>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 349. {{Sumário compacto}} / {{Compact contents}} / {{Navegação por seções}} / {{Subsections nav}}
  if (['sumário compacto', 'sumario compacto', 'compact contents', 'navegação por seções', 'navegacao por secoes', 'subsections nav'].includes(normalizedKey)) {
    const rawSecoes = getParam(call, ['seções', 'secoes', 'sections', 'itens', '1'], '');
    const titulo = getParam(call, ['título', 'titulo', 'title', '2'], 'Sumário');
    const missingParams = !rawSecoes ? ['seções'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Sumário compacto', missingParams) : undefined;
    const secoes = (rawSecoes || 'Introdução; Referências')
      .split(/[;•|]/)
      .map(s => s.trim())
      .filter(Boolean);
    const itemsHtml = secoes
      .map(sec => {
        const anchorId = encodeURIComponent(sec.replace(/\s+/g, '_'));
        return `<a href="#${anchorId}" class="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(sec)}</a>`;
      })
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Sumário compacto}}: seções', missingParams, 'missing_required_param', 'Informe seções=Introdução; História', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-compacttoc not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans space-y-1.5" aria-label="Sumário compacto" data-template="Sumário compacto">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="font-bold text-slate-900 dark:text-slate-100 mr-1">${escapeTemplateHtml(titulo)}:</span>
          ${itemsHtml}
        </div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 350. {{Âncora}} / {{Anchor}} / {{Âncora de seção}} / {{Marcador interno}}
  if (['âncora', 'ancora', 'anchor', 'âncora de seção', 'ancora de secao', 'marcador interno'].includes(normalizedKey)) {
    const rawId = getParam(call, ['1', 'id', 'nome'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!rawId) {
      const diagId = registerMissingRequired?.('Âncora', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Âncora}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{Âncora|identificador}}', diagId, true);
      }
      return '';
    }
    const cleanId = rawId.trim().replace(/\s+/g, '_').replace(/[^A-Za-z0-9_À-ÿ.-]/g, '') || 'ancora';
    if (titulo) {
      return `<span id="${escapeHtmlAttr(cleanId)}" class="wiki-template-anchor inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300" data-template="Âncora">#${escapeTemplateHtml(titulo)}</span>`;
    }
    return `<span id="${escapeHtmlAttr(cleanId)}" class="wiki-template-anchor sr-only" data-template="Âncora" aria-hidden="true">${escapeTemplateHtml(cleanId)}</span>`;
  }

  // 351. {{Infocaixa gênero musical}} / {{Info/Gênero musical}} / {{Infobox music genre}}
  if (['infocaixa gênero musical', 'infocaixa genero musical', 'info/gênero musical', 'info/genero musical', 'infobox music genre'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa gênero musical', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Origens estilísticas', value: getParam(call, ['origens', 'origem', 'stylistic_origins'], '') },
      { label: 'Contexto de origem', value: getParam(call, ['período', 'periodo', 'cultural_origins', 'ano'], '') },
      { label: 'Instrumentos típicos', value: getParam(call, ['instrumentos', 'instruments'], '') },
      { label: 'Subgêneros', value: getParam(call, ['subgêneros', 'subgeneros', 'subgenres'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa gênero musical}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa gênero musical',
      title: nome,
      subtitle: 'Gênero Musical',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 352. {{Infocaixa prato culinário}} / {{Info/Prato}} / {{Infobox food}} / {{Infocaixa gastronomia}}
  if (['infocaixa prato culinário', 'infocaixa prato culinario', 'info/prato', 'infobox food', 'infocaixa gastronomia'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa prato culinário', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Origem', value: getParam(call, ['origem', 'país', 'pais', 'country'], '') },
      { label: 'Tipo', value: getParam(call, ['tipo', 'course', 'type'], '') },
      { label: 'Ingredientes principais', value: getParam(call, ['ingredientes', 'main_ingredient'], '') },
      { label: 'Temperatura de serviço', value: getParam(call, ['temperatura', 'serving_temperature'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa prato culinário}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa prato culinário',
      title: nome,
      subtitle: 'Gastronomia e Culinária',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 353. {{Infocaixa constelação}} / {{Info/Constelação}} / {{Info/Constelacao}} / {{Infobox constellation}}
  if (['infocaixa constelação', 'infocaixa constelacao', 'info/constelação', 'info/constelacao', 'infobox constellation'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa constelação', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const abrev = getParam(call, ['abreviação', 'abreviacao', 'abbreviation'], '');
    const rows = [
      { label: 'Abreviação IAU', value: abrev },
      { label: 'Área celeste', value: getParam(call, ['área', 'area'], '') },
      { label: 'Estrela principal', value: getParam(call, ['estrela_principal', 'estrela', 'brightest_star'], '') },
      { label: 'Hemisfério', value: getParam(call, ['hemisfério', 'hemisferio', 'hemisphere'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa constelação}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa constelação',
      title: nome,
      subtitle: abrev ? `Constelação IAU · ${abrev}` : 'Constelação Astronômica',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 354. {{Infocaixa mineral}} / {{Info/Mineral}} / {{Infobox mineral}}
  if (['infocaixa mineral', 'info/mineral', 'infobox mineral'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa mineral', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Fórmula química', value: getParam(call, ['fórmula', 'formula'], '') },
      { label: 'Classe mineral', value: getParam(call, ['classe', 'category'], '') },
      { label: 'Dureza (Mohs)', value: getParam(call, ['dureza', 'mohs'], '') },
      { label: 'Cor típica', value: getParam(call, ['cor', 'color'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa mineral}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa mineral',
      title: nome,
      subtitle: 'Mineralogia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 355. {{Infocaixa unidade de medida}} / {{Info/Unidade}} / {{Infobox unit}}
  if (['infocaixa unidade de medida', 'info/unidade', 'infobox unit'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa unidade de medida', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const simbolo = getParam(call, ['símbolo', 'simbolo', 'symbol'], '');
    const rows = [
      { label: 'Símbolo', value: simbolo },
      { label: 'Grandeza física', value: getParam(call, ['grandeza', 'quantity'], '') },
      { label: 'Sistema', value: getParam(call, ['sistema', 'system'], '') },
      { label: 'Equivalência SI', value: getParam(call, ['equivalência', 'equivalencia', 'si'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa unidade de medida}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa unidade de medida',
      title: nome,
      subtitle: simbolo ? `Metrologia · ${simbolo}` : 'Unidade de Medida',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 356. {{Infocaixa fonte tipográfica}} / {{Info/Fonte tipográfica}} / {{Infobox typeface}} / {{Infocaixa tipografia}}
  if (['infocaixa fonte tipográfica', 'infocaixa fonte tipografica', 'info/fonte tipográfica', 'info/fonte tipografica', 'infobox typeface', 'infocaixa tipografia'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa fonte tipográfica', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classificação', value: getParam(call, ['classificação', 'classificacao', 'style', 'classification'], '') },
      { label: 'Designer', value: getParam(call, ['designer', 'criador', 'creator'], '') },
      { label: 'Ano de criação', value: getParam(call, ['ano', 'releasedate', 'year'], '') },
      { label: 'Fundidora', value: getParam(call, ['fundidora', 'foundry'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa fonte tipográfica}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa fonte tipográfica',
      title: nome,
      subtitle: 'Família Tipográfica',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 357. {{Árvore de diretórios}} / {{Dir tree}} / {{Dirtree}} / {{Estrutura de pastas}}
  if (['árvore de diretórios', 'arvore de diretorios', 'dir tree', 'dirtree', 'estrutura de pastas'].includes(normalizedKey)) {
    const rawRaiz = getParam(call, ['raiz', 'root', '1'], '');
    const rawItens = getParam(call, ['itens', 'caminhos', 'items', '2'], '');
    const missingParams = [!rawRaiz ? 'raiz' : '', !rawItens ? 'itens' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Árvore de diretórios', missingParams) : undefined;
    const raiz = rawRaiz || 'raiz/';
    const items = (rawItens || 'src/; README.md')
      .split(/[;•|]/)
      .map(s => s.trim())
      .filter(Boolean);
    const lines = [`${raiz}`].concat(
      items.map((item, idx) => `${idx === items.length - 1 ? '└──' : '├──'} ${item}`)
    );
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Árvore de diretórios}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe raiz=... e itens=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-dirtree not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80 p-3.5 text-xs font-mono text-slate-800 dark:text-slate-200 space-y-2" data-template="Árvore de diretórios">
        <pre class="m-0 overflow-x-auto leading-relaxed">${escapeTemplateHtml(lines.join('\n'))}</pre>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 358. {{Lista de definições}} / {{Glossary list}} / {{Termos e definições}} / {{Lista terminológica}}
  if (['lista de definições', 'lista de definicoes', 'glossary list', 'termos e definições', 'termos e definicoes', 'lista terminológica', 'lista terminologica'].includes(normalizedKey)) {
    const rawItens = getParam(call, ['itens', 'termos', 'items', '1'], '');
    const titulo = getParam(call, ['título', 'titulo', 'title', '2'], '');
    const missingParams = !rawItens ? ['itens'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista de definições', missingParams) : undefined;
    const entries = (rawItens || 'Termo: Definição')
      .split(/[;•]/)
      .map(s => s.trim())
      .filter(Boolean)
      .map(pair => {
        const sepIdx = pair.indexOf(':');
        if (sepIdx === -1) {
          return { term: pair, def: '' };
        }
        return {
          term: pair.slice(0, sepIdx).trim(),
          def: pair.slice(sepIdx + 1).trim(),
        };
      });
    const dlHtml = entries
      .map(
        entry =>
          `<div class="py-1.5 border-b last:border-b-0 border-slate-200/70 dark:border-slate-800"><dt class="font-bold text-slate-900 dark:text-slate-100">${escapeTemplateHtml(entry.term)}</dt>${entry.def ? `<dd class="m-0 mt-0.5 pl-3 text-slate-700 dark:text-slate-300">${escapeTemplateHtml(entry.def)}</dd>` : ''}</div>`
      )
      .join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Lista de definições}}: itens', missingParams, 'missing_required_param', 'Informe itens=Termo: Definição', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-glossary not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-4 py-3 text-xs font-sans space-y-2" data-template="Lista de definições">
        ${titulo ? `<div class="font-bold text-sm text-slate-900 dark:text-slate-100 pb-1 border-b border-slate-200 dark:border-slate-800">${escapeTemplateHtml(titulo)}</div>` : ''}
        <dl class="m-0">${dlHtml}</dl>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 359. {{Cartão de diálogo}} / {{Dialogue}} / {{Transcrição de diálogo}} / {{Interlocução}}
  if (['cartão de diálogo', 'cartao de dialogo', 'dialogue', 'transcrição de diálogo', 'transcricao de dialogo', 'interlocução', 'interlocucao'].includes(normalizedKey)) {
    const rawFalante = getParam(call, ['falante', 'speaker', 'autor', '1'], '');
    const rawFala = getParam(call, ['fala', 'texto', 'quote', '2'], '');
    const contexto = getParam(call, ['contexto', 'cena', 'context', '3'], '');
    const missingParams = [!rawFalante ? 'falante' : '', !rawFala ? 'fala' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Cartão de diálogo', missingParams) : undefined;
    const falante = rawFalante || 'Interlocutor';
    const fala = rawFala || 'Declaração.';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Cartão de diálogo}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe falante=... e fala=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-dialogue not-prose my-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/75 px-4 py-3 text-xs font-sans space-y-1" data-template="Cartão de diálogo">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-bold text-slate-900 dark:text-slate-100">${escapeTemplateHtml(falante)}</span>
          ${contexto ? `<span class="text-[11px] text-slate-500 dark:text-slate-400">${escapeTemplateHtml(contexto)}</span>` : ''}
        </div>
        <p class="m-0 text-slate-700 dark:text-slate-300 leading-relaxed">“${escapeTemplateHtml(fala)}”</p>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 360. {{Separador ponto}} / {{Middot}} / {{Bullet}} / {{Ponto separador}}
  if (['separador ponto', 'middot', 'bullet', 'ponto separador'].includes(normalizedKey)) {
    const estilo = getParam(call, ['estilo', 'style', '1'], 'dot').toLowerCase();
    const symbol = estilo === 'pipe' ? '|' : estilo === 'dash' ? '—' : '•';
    return `<span class="wiki-template-middot mx-1.5 text-slate-400 dark:text-slate-500 select-none" data-template="Separador ponto" aria-hidden="true">${symbol}</span>`;
  }

  // 361. {{Badge de status}} / {{Status badge}} / {{Selo de estado}} / {{Etiqueta de estado}}
  if (['badge de status', 'status badge', 'selo de estado', 'etiqueta de estado'].includes(normalizedKey)) {
    const label = getParam(call, ['1', 'texto', 'status', 'rótulo', 'rotulo'], '');
    const tom = getParam(call, ['tom', 'tone', 'cor', '2'], 'neutral').toLowerCase();
    if (!label) {
      const diagId = registerMissingRequired?.('Badge de status', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Badge de status}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Badge de status|Estável|tom=success}}', diagId, true);
      }
      return '';
    }
    const toneClasses =
      tom === 'success'
        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
        : tom === 'info'
          ? 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
          : tom === 'warning'
            ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
            : tom === 'danger'
              ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300'
              : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200';
    return `<span class="wiki-template-statusbadge inline-flex items-center px-1.5 py-0.5 rounded border text-[11px] font-sans font-semibold leading-none ${toneClasses}" data-template="Badge de status">${escapeTemplateHtml(label)}</span>`;
  }

  // 362. {{Citar boletim}} / {{Cite mailing list}} / {{Citar lista de discussão}} / {{Boletim técnico}}
  if (['citar boletim', 'cite mailing list', 'citar lista de discussão', 'citar lista de discussao', 'boletim técnico', 'boletim tecnico'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawAutor = getParam(call, ['autor', 'author', '2'], '');
    const lista = getParam(call, ['lista', 'mailing_list', 'boletim'], '');
    const data = getParam(call, ['data', 'ano', 'date', 'year'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawAutor ? 'autor' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar boletim', missingParams) : undefined;
    const titulo = rawTitulo || 'Comunicado Técnico';
    const autor = rawAutor || 'Autor';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">«${escapeTemplateHtml(titulo)}»</a>`
      : `«${escapeTemplateHtml(titulo)}»`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e autor=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(autor)}.`,
      titlePart + '.',
      lista ? `Lista <em>${escapeTemplateHtml(lista)}</em>.` : '',
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar boletim">${parts.join(' ')}</cite>`;
  }

  // 363. {{Citar conjunto de dados}} / {{Cite dataset}} / {{Citar dataset}} / {{Base de dados}}
  if (['citar conjunto de dados', 'cite dataset', 'citar dataset', 'base de dados'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawPublicador = getParam(call, ['publicador', 'instituição', 'instituicao', 'publisher', '2'], '');
    const versao = getParam(call, ['versão', 'versao', 'version'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawPublicador ? 'publicador' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar conjunto de dados', missingParams) : undefined;
    const titulo = rawTitulo || 'Conjunto de Dados';
    const publicador = rawPublicador || 'Instituição';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e publicador=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(publicador)}.`,
      titlePart,
      versao ? `(${escapeTemplateHtml(versao)}).` : '',
      '[conjunto de dados].',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar conjunto de dados">${parts.join(' ')}</cite>`;
  }

  // 364. {{JSTOR}} / {{Jstor}} / {{Identificador JSTOR}}
  if (['jstor', 'identificador jstor'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'jstor', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('JSTOR', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{JSTOR}}: código ausente', ['1'], 'missing_required_param', 'Use {{JSTOR|10.2307/409142}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9._/-]/g, '');
    const href = `https://www.jstor.org/stable/${(cleanCode || code).split('/').map(encodeURIComponent).join('/')}`;
    return `<span class="wiki-template-jstor font-mono text-xs tabular-nums whitespace-nowrap" data-template="JSTOR">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}JSTOR <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 365. {{Zbl}} / {{zbMATH}} / {{Zentralblatt MATH}}
  if (['zbl', 'zbmath', 'zentralblatt math'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'zbl', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('Zbl', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Zbl}}: código ausente', ['1'], 'missing_required_param', 'Use {{Zbl|1485.68001}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9.-]/g, '');
    const href = `https://zbmath.org/?q=an:${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-zbl font-mono text-xs tabular-nums whitespace-nowrap" data-template="Zbl">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}Zbl <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 366. {{VIAF}} / {{Viaf}} / {{Autoridade VIAF}}
  if (['viaf', 'autoridade viaf'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'viaf', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('VIAF', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{VIAF}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{VIAF|76318082}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^0-9]/g, '');
    const href = `https://viaf.org/viaf/${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-viaf font-mono text-xs tabular-nums whitespace-nowrap" data-template="VIAF">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}VIAF <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 367. {{Falta de relevância}} / {{Undue prominence}} / {{Sem relevância}} / {{Relevância duvidosa}}
  if (['falta de relevância', 'falta de relevancia', 'undue prominence', 'sem relevância', 'sem relevancia', 'relevância duvidosa', 'relevancia duvidosa'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Falta de relevância">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">!</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A relevância enciclopédica da seção «${escapeTemplateHtml(secao)}»` : 'A relevância enciclopédica deste trecho'} foi questionada${dataNote}</strong>
          <span>${motivo ? escapeTemplateHtml(motivo) : 'Avalie se os detalhes apresentados possuem cobertura significativa em fontes secundárias independentes.'}</span>
        </div>
      </div>`
    );
  }

  // 368. {{Estilo jornalístico}} / {{News release}} / {{Tom noticioso}} / {{Reportagem}}
  if (['estilo jornalístico', 'estilo jornalistico', 'news release', 'tom noticioso', 'reportagem'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Estilo jornalístico">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">✎</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» apresenta` : 'Este artigo apresenta'} estilo jornalístico ou de comunicado de imprensa${dataNote}</strong>
          <span>Reescreva o texto em tom enciclopédico neutro, evitando adjetivação promocional e expressões imediatistas.</span>
        </div>
      </div>`
    );
  }

  // 369. {{Fusão reversa}} / {{Merge from}} / {{Fundir de}} / {{Incorporar}}
  if (['fusão reversa', 'fusao reversa', 'merge from', 'fundir de', 'incorporar'].includes(normalizedKey)) {
    const rawOrigem = getParam(call, ['origem', 'de', 'from', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawOrigem ? ['origem'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Fusão reversa', missingParams) : undefined;
    const origem = rawOrigem || 'Artigo de Origem';
    const href = `#/wiki/${encodeURIComponent(origem.replace(/\s+/g, '_'))}`;
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Fusão reversa}}: origem', missingParams, 'missing_required_param', 'Informe origem=Título da Página', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" role="note" data-template="Fusão reversa">
        <div class="flex items-start gap-3">
          <span class="shrink-0 w-7 h-7 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white/90 dark:bg-indigo-900/40 flex items-center justify-center font-bold text-indigo-700 dark:text-indigo-300" aria-hidden="true">⇄</span>
          <div class="leading-relaxed">
            <strong class="block font-bold mb-0.5">Proposta de fusão a partir de <a href="${href}" class="wiki-link underline text-indigo-700 dark:text-indigo-300">${escapeTemplateHtml(origem)}</a>${dataNote}</strong>
            <span>${motivo ? escapeTemplateHtml(motivo) : 'Sugere-se incorporar o conteúdo compatível da página de origem neste verbete mediante consenso.'}</span>
          </div>
        </div>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 370. {{Links externos excessivos}} / {{External links}} / {{Excesso de links externos}} / {{Spam links}}
  if (['links externos excessivos', 'external links', 'excesso de links externos', 'spam links'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], 'Ligações externas');
    const data = getParam(call, ['data', 'date', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Links externos excessivos">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⛓</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Excesso de ligações externas em «${escapeTemplateHtml(secao)}»${dataNote}</strong>
          <span>Mantenha apenas URLs oficiais ou documentais indispensáveis e converta referências válidas em citações no corpo do texto.</span>
        </div>
      </div>`
    );
  }

  // 371. {{Reciclagem de texto}} / {{Cleanup rewrite}} / {{Reescrever}} / {{Reestruturação}}
  if (['reciclagem de texto', 'cleanup rewrite', 'reescrever', 'reestruturação', 'reestruturacao'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Reciclagem de texto">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">↻</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» requer` : 'Este verbete requer'} reciclagem e reestruturação completa${dataNote}</strong>
          <span>${motivo ? escapeTemplateHtml(motivo) : 'Reorganize os tópicos, elimine repetições e garanta encadeamento claro entre as seções.'}</span>
        </div>
      </div>`
    );
  }

  // 372. {{Navegação de capítulo}} / {{Chapter nav}} / {{Anterior e próximo}} / {{Prev-next}}
  if (['navegação de capítulo', 'navegacao de capitulo', 'chapter nav', 'anterior e próximo', 'anterior e proximo', 'prev-next'].includes(normalizedKey)) {
    const anterior = getParam(call, ['anterior', 'prev', 'previous', '1'], '');
    const rawAtual = getParam(call, ['atual', 'current', 'título', 'titulo', '2'], '');
    const proximo = getParam(call, ['próximo', 'proximo', 'next', '3'], '');
    const missingParams = !rawAtual ? ['atual'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Navegação de capítulo', missingParams) : undefined;
    const atual = rawAtual || pageTitle;
    const prevHtml = anterior
      ? `<a href="#/wiki/${encodeURIComponent(anterior.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">← ${escapeTemplateHtml(anterior)}</a>`
      : `<span class="text-slate-400 dark:text-slate-500">Início</span>`;
    const nextHtml = proximo
      ? `<a href="#/wiki/${encodeURIComponent(proximo.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline font-medium">${escapeTemplateHtml(proximo)} →</a>`
      : `<span class="text-slate-400 dark:text-slate-500">Fim</span>`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Navegação de capítulo}}: atual', missingParams, 'missing_required_param', 'Informe atual=Título do Capítulo', diagId, false)
        : '';
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-chapternav not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-4 py-2.5 text-xs font-sans space-y-1.5" aria-label="Navegação de capítulo" data-template="Navegação de capítulo">
        <div class="grid grid-cols-3 items-center gap-2">
          <div class="text-left truncate">${prevHtml}</div>
          <div class="text-center font-bold text-slate-900 dark:text-slate-100 truncate">${escapeTemplateHtml(atual)}</div>
          <div class="text-right truncate">${nextHtml}</div>
        </div>
        ${missingWarnHtml}
      </nav>`
    );
  }

  // 373. {{Página de discussão}} / {{Talk header link}} / {{Discussão relacionada}} / {{Ver discussão}}
  if (['página de discussão', 'pagina de discussao', 'talk header link', 'discussão relacionada', 'discussao relacionada', 'ver discussão', 'ver discussao'].includes(normalizedKey)) {
    const rawPagina = getParam(call, ['página', 'pagina', 'page', '1'], '');
    const assunto = getParam(call, ['assunto', 'tópico', 'topico', 'topic', '2'], '');
    const missingParams = !rawPagina ? ['página'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Página de discussão', missingParams) : undefined;
    const pagina = rawPagina || `Discussão:${pageTitle}`;
    const href = `#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Página de discussão}}: página', missingParams, 'missing_required_param', 'Informe página=Discussão:...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans flex flex-wrap items-center gap-2" data-template="Página de discussão">
        <span>Consulte a discussão relacionada em <a href="${href}" class="wiki-link font-bold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(pagina)}</a>${assunto ? ` — tema: <em>${escapeTemplateHtml(assunto)}</em>` : '.'}</span>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 374. {{Ver seção}} / {{See section}} / {{Seção principal}} / {{Detalhes na seção}}
  if (['ver seção', 'ver secao', 'see section', 'seção principal', 'secao principal', 'detalhes na seção', 'detalhes na secao'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', '1'], '');
    const rawSecao = getParam(call, ['seção', 'secao', 'section', '2'], '');
    const missingParams = [!rawArtigo ? 'artigo' : '', !rawSecao ? 'seção' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Ver seção', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo Relacionado';
    const secao = rawSecao || 'Seção';
    const target = `${artigo.replace(/\s+/g, '_')}#${secao.replace(/\s+/g, '_')}`;
    const href = `#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}#${encodeURIComponent(secao.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Ver seção}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe artigo=... e seção=...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans flex flex-wrap items-center gap-2" data-template="Ver seção" data-target="${escapeHtmlAttr(target)}">
        <span>Para mais detalhes, veja a seção <a href="${href}" class="wiki-link font-bold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(artigo)} § ${escapeTemplateHtml(secao)}</a>.</span>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 375. {{Índice alfabético numérico}} / {{Numeric ToC}} / {{Índice 0-9}} / {{Navegação alfanumérica}}
  if (['índice alfabético numérico', 'indice alfabetico numerico', 'numeric toc', 'índice 0-9', 'indice 0-9', 'navegação alfanumérica', 'navegacao alfanumerica'].includes(normalizedKey)) {
    const titulo = getParam(call, ['título', 'titulo', 'title', '1'], 'Índice 0–9 · A–Z');
    const prefixo = getParam(call, ['prefixo', 'prefix', '2'], '');
    const tokens = ['0–9', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
    const linksHtml = tokens
      .map(tok => {
        const cleanTok = tok === '0–9' ? '0-9' : tok;
        const anchor = prefixo ? `${prefixo}_${cleanTok}` : cleanTok;
        return `<a href="#${encodeURIComponent(anchor)}" class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-blue-400 font-mono text-[11px] hover:underline">${escapeTemplateHtml(tok)}</a>`;
      })
      .join('');
    return compactHtmlBlock(
      `<nav class="wiki-template wiki-template-alphanumtoc not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans space-y-1.5" aria-label="Índice alfabético numérico" data-template="Índice alfabético numérico">
        <div class="font-bold text-slate-900 dark:text-slate-100">${escapeTemplateHtml(titulo)}</div>
        <div class="flex flex-wrap items-center gap-1">${linksHtml}</div>
      </nav>`
    );
  }

  // 376. {{Infocaixa composto químico}} / {{Info/Composto químico}} / {{Chembox}} / {{Infobox chemical}}
  if (['infocaixa composto químico', 'infocaixa composto quimico', 'info/composto químico', 'info/composto quimico', 'chembox', 'infobox chemical'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa composto químico', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Fórmula molecular', value: getParam(call, ['fórmula', 'formula'], '') },
      { label: 'Massa molar', value: getParam(call, ['massa_molar', 'massa', 'molar_mass'], '') },
      { label: 'Número CAS', value: getParam(call, ['cas', 'cas_number'], '') },
      { label: 'Aparência', value: getParam(call, ['aparência', 'aparencia', 'appearance'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa composto químico}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa composto químico',
      title: nome,
      subtitle: 'Composto Químico',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 377. {{Infocaixa festival}} / {{Info/Festival}} / {{Infobox music festival}} / {{Infobox festival}}
  if (['infocaixa festival', 'info/festival', 'infobox music festival', 'infobox festival'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa festival', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localidade', value: getParam(call, ['local', 'cidade', 'location'], '') },
      { label: 'Período / Datas', value: getParam(call, ['datas', 'data', 'dates'], '') },
      { label: 'Área / Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa festival}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa festival',
      title: nome,
      subtitle: 'Festival Cultural',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 378. {{Infocaixa reserva natural}} / {{Info/Parque nacional}} / {{Info/Reserva natural}} / {{Infobox protected area}}
  if (['infocaixa reserva natural', 'info/parque nacional', 'info/reserva natural', 'infobox protected area'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa reserva natural', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Área total', value: getParam(call, ['área', 'area'], '') },
      { label: 'Bioma', value: getParam(call, ['bioma', 'biome'], '') },
      { label: 'Criação', value: getParam(call, ['criação', 'criacao', 'established'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa reserva natural}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa reserva natural',
      title: nome,
      subtitle: 'Área de Conservação',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 379. {{Infocaixa satélite artificial}} / {{Info/Satélite artificial}} / {{Info/Sonda espacial}} / {{Infobox spaceflight}}
  if (['infocaixa satélite artificial', 'infocaixa satelite artificial', 'info/satélite artificial', 'info/satelite artificial', 'info/sonda espacial', 'infobox spaceflight'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa satélite artificial', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Operador / Agência', value: getParam(call, ['operador', 'agência', 'agencia', 'operator'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'launch_date'], '') },
      { label: 'Regime orbital', value: getParam(call, ['órbita', 'orbita', 'orbit'], '') },
      { label: 'Missão', value: getParam(call, ['missão', 'missao', 'mission_type'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa satélite artificial}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa satélite artificial',
      title: nome,
      subtitle: 'Engenharia Aeroespacial',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 380. {{Infocaixa emissora}} / {{Info/Emissora}} / {{Info/Canal de TV}} / {{Infobox television station}}
  if (['infocaixa emissora', 'info/emissora', 'info/canal de tv', 'infobox television station'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa emissora', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'launched'], '') },
      { label: 'Sede', value: getParam(call, ['sede', 'cidade', 'city'], '') },
      { label: 'Slogan', value: getParam(call, ['slogan', 'lema'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa emissora}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa emissora',
      title: nome,
      subtitle: 'Radiodifusão e Mídia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 381. {{Infocaixa ordem religiosa}} / {{Info/Ordem religiosa}} / {{Infobox religious order}} / {{Info/Congregação}}
  if (['infocaixa ordem religiosa', 'info/ordem religiosa', 'infobox religious order', 'info/congregação', 'info/congregacao'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa ordem religiosa', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Fundador(a)', value: getParam(call, ['fundador', 'founder'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded'], '') },
      { label: 'Sede', value: getParam(call, ['sede', 'headquarters'], '') },
      { label: 'Lema / Carisma', value: getParam(call, ['carisma', 'lema', 'motto'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa ordem religiosa}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa ordem religiosa',
      title: nome,
      subtitle: 'Ordem / Congregação',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 392. {{Infocaixa monumento}} / {{Info/Monumento}} / {{Infobox monument}} / {{Infobox historic site}}
  if (['infocaixa monumento', 'info/monumento', 'infobox monument', 'infobox historic site'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa monumento', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['local', 'localização', 'localizacao', 'location'], '') },
      { label: 'Inauguração', value: getParam(call, ['inauguração', 'inauguracao', 'data', 'opened'], '') },
      { label: 'Arquiteto / Escultor', value: getParam(call, ['arquiteto', 'escultor', 'architect', 'designer'], '') },
      { label: 'Altura', value: getParam(call, ['altura', 'height'], '') },
      { label: 'Patrimônio', value: getParam(call, ['patrimônio', 'patrimonio', 'heritage'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa monumento}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa monumento',
      title: nome,
      subtitle: 'Monumento Histórico',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 393. {{Infocaixa estrela}} / {{Info/Estrela}} / {{Infobox star}}
  if (['infocaixa estrela', 'info/estrela', 'infobox star'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa estrela', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Constelação', value: getParam(call, ['constelação', 'constelacao', 'constellation'], '') },
      { label: 'Tipo espectral', value: getParam(call, ['tipo_espectral', 'espectro', 'spectral_type'], '') },
      { label: 'Magnitude aparente', value: getParam(call, ['magnitude', 'appmag_v'], '') },
      { label: 'Distância', value: getParam(call, ['distância', 'distancia', 'distance'], '') },
      { label: 'Massa', value: getParam(call, ['massa', 'mass'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa estrela}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa estrela',
      title: nome,
      subtitle: 'Astrofísica Estelar',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 394. {{Infocaixa galáxia}} / {{Info/Galáxia}} / {{Infobox galaxy}}
  if (['infocaixa galáxia', 'infocaixa galaxia', 'info/galáxia', 'info/galaxia', 'infobox galaxy'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa galáxia', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Tipo morfológico', value: getParam(call, ['tipo', 'type'], '') },
      { label: 'Constelação', value: getParam(call, ['constelação', 'constelacao', 'constellation'], '') },
      { label: 'Distância', value: getParam(call, ['distância', 'distancia', 'distance'], '') },
      { label: 'Diâmetro', value: getParam(call, ['diâmetro', 'diametro', 'size'], '') },
      { label: 'Descoberta', value: getParam(call, ['descoberta', 'discovery'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa galáxia}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa galáxia',
      title: nome,
      subtitle: 'Objeto Extragaláctico',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 395. {{Infocaixa medicamento}} / {{Info/Medicamento}} / {{Info/Fármaco}} / {{Drugbox}} / {{Infobox drug}}
  if (['infocaixa medicamento', 'info/medicamento', 'info/fármaco', 'info/farmaco', 'drugbox', 'infobox drug'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa medicamento', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classe terapêutica', value: getParam(call, ['classe', 'class'], '') },
      { label: 'Fórmula química', value: getParam(call, ['fórmula', 'formula'], '') },
      { label: 'Vias de administração', value: getParam(call, ['vias', 'via', 'routes_of_administration'], '') },
      { label: 'Meia-vida', value: getParam(call, ['meia_vida', 'elimination_half-life'], '') },
      { label: 'Código ATC', value: getParam(call, ['atccode', 'atc'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa medicamento}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa medicamento',
      title: nome,
      subtitle: 'Farmacologia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 396. {{Infocaixa órgão público}} / {{Info/Órgão público}} / {{Infobox government agency}}
  if (['infocaixa órgão público', 'infocaixa orgao publico', 'info/órgão público', 'info/orgao publico', 'infobox government agency', 'infocaixa agência governamental', 'infocaixa agencia governamental'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'agency_name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa órgão público', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Jurisdição', value: getParam(call, ['jurisdição', 'jurisdicao', 'jurisdiction'], '') },
      { label: 'Criação', value: getParam(call, ['criação', 'criacao', 'formed'], '') },
      { label: 'Sede', value: getParam(call, ['sede', 'headquarters'], '') },
      { label: 'Dirigente', value: getParam(call, ['dirigente', 'chief1_name'], '') },
      { label: 'Site oficial', value: getParam(call, ['site', 'website'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa órgão público}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa órgão público',
      title: nome,
      subtitle: 'Administração Pública',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 397. {{Infocaixa tratado}} / {{Info/Tratado}} / {{Infobox treaty}} / {{Infocaixa acordo}}
  if (['infocaixa tratado', 'info/tratado', 'info/acordo', 'infobox treaty', 'infocaixa acordo'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa tratado', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Assinatura', value: getParam(call, ['assinatura', 'date_signed'], '') },
      { label: 'Entrada em vigor', value: getParam(call, ['vigor', 'date_effective'], '') },
      { label: 'Local', value: getParam(call, ['local', 'location_signed'], '') },
      { label: 'Signatários', value: getParam(call, ['signatários', 'signatarios', 'signatories'], '') },
      { label: 'Idiomas', value: getParam(call, ['idioma', 'idiomas', 'languages'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa tratado}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa tratado',
      title: nome,
      subtitle: 'Direito Internacional',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 398. {{Infocaixa legislação}} / {{Info/Legislação}} / {{Info/Lei}} / {{Infobox legislation}}
  if (['infocaixa legislação', 'infocaixa legislacao', 'info/legislação', 'info/legislacao', 'info/lei', 'infobox legislation', 'infocaixa lei'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa legislação', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'País / Jurisdição', value: getParam(call, ['país', 'pais', 'legislature'], '') },
      { label: 'Número oficial', value: getParam(call, ['número', 'numero', 'citation'], '') },
      { label: 'Promulgação', value: getParam(call, ['aprovação', 'aprovacao', 'enacted'], '') },
      { label: 'Vigência', value: getParam(call, ['vigência', 'vigencia', 'status'], '') },
      { label: 'Ementa', value: getParam(call, ['ementa', 'summary'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa legislação}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa legislação',
      title: nome,
      subtitle: 'Legislação e Normas',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 399. {{Infocaixa site}} / {{Info/Site}} / {{Info/Website}} / {{Infobox website}} / {{Infocaixa rede social}}
  if (['infocaixa site', 'info/site', 'info/website', 'infobox website', 'infocaixa website', 'infocaixa rede social'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa site', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Endereço (URL)', value: getParam(call, ['url', 'site', 'website'], '') },
      { label: 'Tipo', value: getParam(call, ['tipo', 'type'], '') },
      { label: 'Proprietário', value: getParam(call, ['proprietário', 'proprietario', 'owner'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'launch_date'], '') },
      { label: 'Status', value: getParam(call, ['status', 'current_status'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa site}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa site',
      title: nome,
      subtitle: 'Serviço Web',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 400. {{Infocaixa sistema operacional}} / {{Info/Sistema operacional}} / {{Info/SO}} / {{Infobox OS}}
  if (['infocaixa sistema operacional', 'info/sistema operacional', 'info/so', 'infobox os', 'infocaixa so'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa sistema operacional', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Desenvolvedor', value: getParam(call, ['desenvolvedor', 'developer'], '') },
      { label: 'Núcleo (Kernel)', value: getParam(call, ['núcleo', 'nucleo', 'kernel_type'], '') },
      { label: 'Interface', value: getParam(call, ['interface', 'ui'], '') },
      { label: 'Versão atual', value: getParam(call, ['versão', 'versao', 'latest_release_version'], '') },
      { label: 'Licença', value: getParam(call, ['licença', 'licenca', 'license'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa sistema operacional}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa sistema operacional',
      title: nome,
      subtitle: 'Sistema Operacional',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 401. {{Infocaixa podcast}} / {{Info/Podcast}} / {{Infobox podcast}}
  if (['infocaixa podcast', 'info/podcast', 'infobox podcast'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa podcast', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Apresentador(es)', value: getParam(call, ['apresentador', 'host', 'anfitrião', 'anfitriao'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Idioma', value: getParam(call, ['idioma', 'language'], '') },
      { label: 'Estreia', value: getParam(call, ['início', 'inicio', 'began'], '') },
      { label: 'Episódios', value: getParam(call, ['episódios', 'episodios', 'num_episodes', 'episodes'], '') },
      { label: 'Distribuição', value: getParam(call, ['distribuição', 'distribuicao', 'provider'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa podcast}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa podcast',
      title: nome,
      subtitle: 'Podcast',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 402. {{Infocaixa peça teatral}} / {{Info/Peça teatral}} / {{Infobox play}} / {{Infocaixa ópera}}
  if (['infocaixa peça teatral', 'infocaixa peca teatral', 'info/peça teatral', 'info/peca teatral', 'infobox play', 'infocaixa ópera', 'infocaixa opera'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa peça teatral', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Dramaturgo / Autor', value: getParam(call, ['autor', 'writer', 'playwright'], '') },
      { label: 'Gênero', value: getParam(call, ['gênero', 'genero', 'genre'], '') },
      { label: 'Estreia', value: getParam(call, ['estreia', 'premiere'], '') },
      { label: 'Idioma original', value: getParam(call, ['idioma', 'language'], '') },
      { label: 'Personagens', value: getParam(call, ['personagens', 'characters'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa peça teatral}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa peça teatral',
      title: nome,
      subtitle: 'Artes Cênicas',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 403. {{Infocaixa sítio arqueológico}} / {{Info/Sítio arqueológico}} / {{Infobox archaeological site}}
  if (['infocaixa sítio arqueológico', 'infocaixa sitio arqueologico', 'info/sítio arqueológico', 'info/sitio arqueologico', 'infobox archaeological site'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa sítio arqueológico', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['local', 'localização', 'localizacao', 'location'], '') },
      { label: 'Cultura', value: getParam(call, ['cultura', 'cultures'], '') },
      { label: 'Período / Datação', value: getParam(call, ['período', 'periodo', 'periods'], '') },
      { label: 'Escavações', value: getParam(call, ['escavações', 'escavacoes', 'excavations'], '') },
      { label: 'Patrimônio', value: getParam(call, ['patrimônio', 'patrimonio', 'heritage'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa sítio arqueológico}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa sítio arqueológico',
      title: nome,
      subtitle: 'Arqueologia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 404. {{Infocaixa esporte}} / {{Info/Esporte}} / {{Info/Desporto}} / {{Infobox sport}}
  if (['infocaixa esporte', 'info/esporte', 'info/desporto', 'infobox sport', 'infocaixa desporto'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa esporte', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Categoria', value: getParam(call, ['categoria', 'category'], '') },
      { label: 'Federação', value: getParam(call, ['federação', 'federacao', 'union'], '') },
      { label: 'Origem', value: getParam(call, ['origem', 'origin'], '') },
      { label: 'Equipamento', value: getParam(call, ['equipamento', 'equipment'], '') },
      { label: 'Status olímpico', value: getParam(call, ['olímpico', 'olimpico', 'olympic'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa esporte}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa esporte',
      title: nome,
      subtitle: 'Modalidade Esportiva',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 405. {{Infocaixa farol}} / {{Info/Farol}} / {{Infobox lighthouse}}
  if (['infocaixa farol', 'info/farol', 'infobox lighthouse'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa farol', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['local', 'localização', 'localizacao', 'location'], '') },
      { label: 'Altura da torre', value: getParam(call, ['altura', 'height'], '') },
      { label: 'Alcance luminoso', value: getParam(call, ['alcance', 'range'], '') },
      { label: 'Construção', value: getParam(call, ['construção', 'construcao', 'yearbuilt'], '') },
      { label: 'Automatizado', value: getParam(call, ['automatizado', 'automated'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa farol}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa farol',
      title: nome,
      subtitle: 'Sinalização Náutica',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 406. {{Infocaixa castelo}} / {{Info/Castelo}} / {{Infobox castle}} / {{Infobox fortress}}
  if (['infocaixa castelo', 'info/castelo', 'infobox castle', 'infobox fortress', 'infocaixa fortaleza'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa castelo', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Localização', value: getParam(call, ['local', 'localização', 'localizacao', 'location'], '') },
      { label: 'Construção', value: getParam(call, ['construção', 'construcao', 'built'], '') },
      { label: 'Tipologia / Estilo', value: getParam(call, ['tipo', 'estilo', 'type'], '') },
      { label: 'Arquitetos', value: getParam(call, ['arquitetos', 'arquiteto', 'architect'], '') },
      { label: 'Estado', value: getParam(call, ['estado', 'condition'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa castelo}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa castelo',
      title: nome,
      subtitle: 'Arquitetura Militar',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 407. {{Infocaixa ecossistema}} / {{Info/Ecossistema}} / {{Info/Bioma}} / {{Infobox ecosystem}}
  if (['infocaixa ecossistema', 'info/ecossistema', 'info/bioma', 'infobox ecosystem', 'infocaixa bioma'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa ecossistema', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classificação', value: getParam(call, ['tipo', 'type'], '') },
      { label: 'Clima', value: getParam(call, ['clima', 'climate'], '') },
      { label: 'Distribuição', value: getParam(call, ['localização', 'localizacao', 'local', 'location'], '') },
      { label: 'Biodiversidade', value: getParam(call, ['biodiversidade', 'biodiversity'], '') },
      { label: 'Ameaças', value: getParam(call, ['ameaças', 'ameacas', 'threats'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa ecossistema}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa ecossistema',
      title: nome,
      subtitle: 'Ecologia e Bioma',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 382. {{Nota lateral}} / {{Sidenote}} / {{Margem}} / {{Observação lateral}}
  if (['nota lateral', 'sidenote', 'margem', 'observação lateral', 'observacao lateral'].includes(normalizedKey)) {
    const texto = getParam(call, ['1', 'texto', 'conteúdo', 'conteudo'], '');
    const titulo = getParam(call, ['título', 'titulo', 'title', '2'], 'Nota lateral');
    if (!texto) {
      const diagId = registerMissingRequired?.('Nota lateral', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Nota lateral}}: texto ausente', ['1'], 'missing_required_param', 'Use {{Nota lateral|título=Nota|Texto complementar.}}', diagId, true);
      }
      return '';
    }
    return compactHtmlBlock(
      `<aside class="wiki-template wiki-template-sidenote not-prose my-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 px-3.5 py-2.5 text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Nota lateral">
        <div class="font-bold text-slate-900 dark:text-slate-100 mb-0.5">${escapeTemplateHtml(titulo)}</div>
        <p class="m-0 leading-relaxed">${escapeTemplateHtml(texto)}</p>
      </aside>`
    );
  }

  // 383. {{Lista de prós e contras}} / {{Pros and cons}} / {{Prós e contras}} / {{Vantagens e desvantagens}}
  if (['lista de prós e contras', 'lista de pros e contras', 'pros and cons', 'prós e contras', 'pros e contras', 'vantagens e desvantagens'].includes(normalizedKey)) {
    const rawPros = getParam(call, ['prós', 'pros', 'vantagens', '1'], '');
    const rawContras = getParam(call, ['contras', 'cons', 'desvantagens', '2'], '');
    const titulo = getParam(call, ['título', 'titulo', 'title', '3'], 'Prós e Contras');
    const missingParams = [!rawPros ? 'prós' : '', !rawContras ? 'contras' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista de prós e contras', missingParams) : undefined;
    const pros = (rawPros || 'Vantagem').split(/[;•|]/).map(s => s.trim()).filter(Boolean);
    const contras = (rawContras || 'Limitação').split(/[;•|]/).map(s => s.trim()).filter(Boolean);
    const prosHtml = pros.map(p => `<li class="py-0.5">+ ${escapeTemplateHtml(p)}</li>`).join('');
    const contrasHtml = contras.map(c => `<li class="py-0.5">− ${escapeTemplateHtml(c)}</li>`).join('');
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Lista de prós e contras}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe prós=... e contras=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-proscons not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/75 overflow-hidden text-xs font-sans" data-template="Lista de prós e contras">
        <div class="px-3.5 py-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 font-bold text-slate-900 dark:text-slate-100">${escapeTemplateHtml(titulo)}</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-700">
          <div class="p-3 bg-emerald-50/40 dark:bg-emerald-950/20">
            <div class="font-bold text-emerald-800 dark:text-emerald-300 mb-1">Prós</div>
            <ul class="m-0 pl-0 list-none text-slate-700 dark:text-slate-300">${prosHtml}</ul>
          </div>
          <div class="p-3 bg-rose-50/40 dark:bg-rose-950/20">
            <div class="font-bold text-rose-800 dark:text-rose-300 mb-1">Contras</div>
            <ul class="m-0 pl-0 list-none text-slate-700 dark:text-slate-300">${contrasHtml}</ul>
          </div>
        </div>
        ${missingWarnHtml ? `<div class="px-3.5 py-2 border-t border-slate-200 dark:border-slate-700">${missingWarnHtml}</div>` : ''}
      </div>`
    );
  }

  // 384. {{Fala com tradução}} / {{Interlinear}} / {{Glosa}} / {{Texto bilíngue}}
  if (['fala com tradução', 'fala com traducao', 'interlinear', 'glosa', 'texto bilíngue', 'texto bilingue'].includes(normalizedKey)) {
    const rawOriginal = getParam(call, ['original', 'texto', 'source', '1'], '');
    const rawTraducao = getParam(call, ['tradução', 'traducao', 'translation', '2'], '');
    const idioma = getParam(call, ['idioma', 'lang', 'língua', 'lingua', '3'], '');
    const missingParams = [!rawOriginal ? 'original' : '', !rawTraducao ? 'tradução' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Fala com tradução', missingParams) : undefined;
    const original = rawOriginal || 'Texto original';
    const traducao = rawTraducao || 'Tradução';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Fala com tradução}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe original=... e tradução=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<figure class="wiki-template wiki-template-interlinear not-prose my-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/85 dark:bg-slate-900/75 px-4 py-3 text-xs font-sans space-y-1" data-template="Fala com tradução">
        ${idioma ? `<div class="text-[11px] uppercase tracking-wide font-semibold text-slate-500 dark:text-slate-400">${escapeTemplateHtml(idioma)}</div>` : ''}
        <div class="font-medium italic text-slate-900 dark:text-slate-100">«${escapeTemplateHtml(original)}»</div>
        <figcaption class="text-slate-700 dark:text-slate-300">“${escapeTemplateHtml(traducao)}”</figcaption>
        ${missingWarnHtml}
      </figure>`
    );
  }

  // 385. {{Atalho de teclado}} / {{Key combo}} / {{Combinação de teclas}} / {{Shortcut}}
  if (['atalho de teclado', 'key combo', 'combinação de teclas', 'combinacao de teclas', 'shortcut'].includes(normalizedKey)) {
    const keys = [
      getParam(call, ['1', 'tecla1', 'key1'], ''),
      getParam(call, ['2', 'tecla2', 'key2'], ''),
      getParam(call, ['3', 'tecla3', 'key3'], ''),
      getParam(call, ['4', 'tecla4', 'key4'], ''),
    ].filter(Boolean);
    if (keys.length === 0) {
      const diagId = registerMissingRequired?.('Atalho de teclado', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{Atalho de teclado}}: tecla ausente', ['1'], 'missing_required_param', 'Use {{Atalho de teclado|Ctrl|S}}', diagId, true);
      }
      return '';
    }
    const keysHtml = keys
      .map(
        k =>
          `<kbd class="inline-flex items-center px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-200 shadow-2xs">${escapeTemplateHtml(k)}</kbd>`
      )
      .join('<span class="mx-1 text-slate-400 dark:text-slate-500 font-mono text-[11px]">+</span>');
    return `<span class="wiki-template-keycombo inline-flex items-center whitespace-nowrap" data-template="Atalho de teclado">${keysHtml}</span>`;
  }

  // 386. {{Comparação lado a lado}} / {{Side by side}} / {{Comparativo}} / {{Antes e depois}}
  if (['comparação lado a lado', 'comparacao lado a lado', 'side by side', 'comparativo', 'antes e depois'].includes(normalizedKey)) {
    const leftTitle = getParam(call, ['esquerda_título', 'esquerda_titulo', 'left_title'], 'Coluna A');
    const rawLeft = getParam(call, ['esquerda', 'left', '1'], '');
    const rightTitle = getParam(call, ['direita_título', 'direita_titulo', 'right_title'], 'Coluna B');
    const rawRight = getParam(call, ['direita', 'right', '2'], '');
    const missingParams = [!rawLeft ? 'esquerda' : '', !rawRight ? 'direita' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Comparação lado a lado', missingParams) : undefined;
    const left = rawLeft || 'Conteúdo A';
    const right = rawRight || 'Conteúdo B';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Comparação lado a lado}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe esquerda=... e direita=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-sidebyside not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/75 overflow-hidden text-xs font-sans" data-template="Comparação lado a lado">
        <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-700">
          <div class="p-3.5">
            <div class="font-bold text-slate-900 dark:text-slate-100 mb-1">${escapeTemplateHtml(leftTitle)}</div>
            <p class="m-0 text-slate-700 dark:text-slate-300 leading-relaxed">${escapeTemplateHtml(left)}</p>
          </div>
          <div class="p-3.5">
            <div class="font-bold text-slate-900 dark:text-slate-100 mb-1">${escapeTemplateHtml(rightTitle)}</div>
            <p class="m-0 text-slate-700 dark:text-slate-300 leading-relaxed">${escapeTemplateHtml(right)}</p>
          </div>
        </div>
        ${missingWarnHtml ? `<div class="px-3.5 py-2 border-t border-slate-200 dark:border-slate-700">${missingWarnHtml}</div>` : ''}
      </div>`
    );
  }

  // 387. {{MR}} / {{MathSciNet}} / {{Mathematical Reviews}} / {{Identificador MR}}
  if (['mr', 'mathscinet', 'mathematical reviews', 'identificador mr'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'mr', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('MR', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{MR}}: código ausente', ['1'], 'missing_required_param', 'Use {{MR|1485001}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9]/g, '');
    const href = `https://mathscinet.ams.org/mathscinet-getitem?mr=${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-mr font-mono text-xs tabular-nums whitespace-nowrap" data-template="MR">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}MR <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 388. {{OL}} / {{Open Library}} / {{Identificador Open Library}}
  if (['ol', 'open library', 'identificador open library'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'ol', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('OL', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{OL}}: código ausente', ['1'], 'missing_required_param', 'Use {{OL|OL7353617M}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9]/g, '');
    const href = `https://openlibrary.org/books/${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-ol font-mono text-xs tabular-nums whitespace-nowrap" data-template="OL">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}OL <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 389. {{HAL}} / {{HAL-SHS}} / {{Arquivo HAL}} / {{Identificador HAL}}
  if (['hal', 'hal-shs', 'arquivo hal', 'identificador hal'].includes(normalizedKey)) {
    const code = getParam(call, ['1', 'hal', 'id'], '');
    const titulo = getParam(call, ['título', 'titulo', 'rótulo', 'rotulo', '2'], '');
    if (!code) {
      const diagId = registerMissingRequired?.('HAL', ['1']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml('{{HAL}}: identificador ausente', ['1'], 'missing_required_param', 'Use {{HAL|hal-01234567}}', diagId, true);
      }
      return '';
    }
    const cleanCode = code.replace(/[^A-Za-z0-9._-]/g, '');
    const href = `https://hal.science/${encodeURIComponent(cleanCode || code)}`;
    return `<span class="wiki-template-hal font-mono text-xs tabular-nums whitespace-nowrap" data-template="HAL">${titulo ? `${escapeTemplateHtml(titulo)} (` : ''}HAL <a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(cleanCode || code)}</a>${titulo ? ')' : ''}</span>`;
  }

  // 390. {{Citar norma técnica}} / {{Cite standard}} / {{Citar ABNT}} / {{Citar ISO}}
  if (['citar norma técnica', 'citar norma tecnica', 'cite standard', 'citar abnt', 'citar iso'].includes(normalizedKey)) {
    const rawCodigo = getParam(call, ['código', 'codigo', 'code', '1'], '');
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '2'], '');
    const orgao = getParam(call, ['órgão', 'orgao', 'organização', 'organizacao', 'publisher'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawCodigo ? 'código' : '', !rawTitulo ? 'título' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar norma técnica', missingParams) : undefined;
    const codigo = rawCodigo || 'NORMA';
    const titulo = rawTitulo || 'Norma Técnica';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe código=... e título=...', diagId, true)
        : '';
    const parts = [
      orgao ? `${escapeTemplateHtml(orgao)}.` : '',
      `<strong class="font-mono">${escapeTemplateHtml(codigo)}</strong>:`,
      titlePart + '.',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar norma técnica">${parts.join(' ')}</cite>`;
  }

  // 391. {{Citar tratado}} / {{Cite treaty}} / {{Citar acordo}} / {{Tratado internacional}}
  if (['citar tratado', 'cite treaty', 'citar acordo', 'tratado internacional'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const signatarios = getParam(call, ['signatários', 'signatarios', 'partes', 'parties', '2'], '');
    const local = getParam(call, ['local', 'place'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar tratado', missingParams) : undefined;
    const titulo = rawTitulo || 'Tratado Internacional';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium"><em>${escapeTemplateHtml(titulo)}</em></a>`
      : `<em>${escapeTemplateHtml(titulo)}</em>`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, true)
        : '';
    const parts = [
      titlePart + '.',
      signatarios ? `Signatários: ${escapeTemplateHtml(signatarios)}.` : '',
      local ? `${escapeTemplateHtml(local)},` : '',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar tratado">${parts.join(' ')}</cite>`;
  }

  // 408. {{Boas-vindas}} / {{Welcome}} / {{Bem-vindo}} / {{Saudações}}
  if (['boas-vindas', 'welcome', 'bem-vindo', 'saudações', 'saudacoes'].includes(normalizedKey)) {
    const usuario = getParam(call, ['usuário', 'usuario', 'user', 'nome', '1'], 'Colaborador');
    const assinante = getParam(call, ['assinante', 'anfitrião', 'anfitriao', 'by', '2'], '');
    const mensagem = getParam(call, ['mensagem', 'nota', 'message', '3'], '');
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/30 p-4 text-xs text-emerald-950 dark:text-emerald-100 font-sans space-y-2" data-template="Boas-vindas">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/80 dark:border-emerald-800/70">
          <div class="font-bold">Boas-vindas à NotMediaWiki, <a href="#/wiki/${encodeURIComponent(`Usuário:${usuario}`.replace(/\s+/g, '_'))}" class="wiki-link underline text-emerald-800 dark:text-emerald-300">${escapeTemplateHtml(usuario)}</a>!</div>
          <span class="font-semibold text-emerald-700 dark:text-emerald-300">Acolhimento Editorial</span>
        </div>
        <p class="m-0 leading-relaxed">Sua colaboração é muito bem-vinda. Consulte o <a href="#/wiki/Ajuda:Edição" class="wiki-link font-medium underline">Guia de Edição</a>, cite sempre fontes verificáveis e utilize a <a href="#/wiki/Wikipedia:Página_de_testes" class="wiki-link font-medium underline">Área de Testes</a> para ensaios de sintaxe.</p>
        ${mensagem ? `<p class="m-0 text-emerald-900 dark:text-emerald-200"><strong>Observação:</strong> ${escapeTemplateHtml(mensagem)}</p>` : ''}
        ${assinante ? `<div class="text-[11px] text-emerald-800/85 dark:text-emerald-300/85">Saudações de <a href="#/wiki/${encodeURIComponent(`Usuário:${assinante}`.replace(/\s+/g, '_'))}" class="wiki-link font-semibold hover:underline">${escapeTemplateHtml(assinante)}</a>.</div>` : ''}
      </section>`
    );
  }

  // 409. {{Aviso de vandalismo}} / {{Uw-vandalism1}} / {{Vandalismo aviso}} / {{Alerta de vandalismo}}
  if (['aviso de vandalismo', 'uw-vandalism1', 'vandalismo aviso', 'alerta de vandalismo'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], '1');
    const responsavel = getParam(call, ['responsável', 'responsavel', 'por', 'by'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de vandalismo', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo';
    const levelLabel = nivel === '4' ? 'Aviso final (Nível 4)' : nivel === '3' ? 'Advertência formal (Nível 3)' : nivel === '2' ? 'Alerta moderado (Nível 2)' : 'Orientação inicial (Nível 1)';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de vandalismo}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Aviso de vandalismo">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Aviso de Vandalismo · ${escapeTemplateHtml(levelLabel)}</div>
          ${data ? `<span class="font-mono tabular-nums text-[11px]">${escapeTemplateHtml(data)}</span>` : ''}
        </div>
        <p class="m-0 leading-relaxed">Sua edição recente em <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a> foi considerada improdutiva ou destrutiva e foi revertida. Reincidências podem resultar em bloqueio da conta.${responsavel ? ` — Aplicado por ${escapeTemplateHtml(responsavel)}.` : ''}</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 410. {{Aviso de spam}} / {{Uw-spam1}} / {{Alerta de spam}} / {{Autopromoção aviso}}
  if (['aviso de spam', 'uw-spam1', 'alerta de spam', 'autopromoção aviso', 'autopromocao aviso'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], '1');
    const dominio = getParam(call, ['domínio', 'dominio', 'link', 'domain', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de spam', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de spam}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Aviso de spam">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Notificação de Spam / Publicidade (Nível ${escapeTemplateHtml(nivel)})</div>
          ${data ? `<span class="font-mono tabular-nums text-[11px]">${escapeTemplateHtml(data)}</span>` : ''}
        </div>
        <p class="m-0 leading-relaxed">Conteúdo promocional ou ligação externa comercial em <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a>${dominio ? ` (domínio <code class="font-mono">${escapeTemplateHtml(dominio)}</code>)` : ''} não está em conformidade com as políticas enciclopédicas.</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 411. {{Aviso de cópia}} / {{Uw-copyright}} / {{Aviso VDA}} / {{Cópia indevida}}
  if (['aviso de cópia', 'aviso de copia', 'uw-copyright', 'aviso vda', 'cópia indevida', 'copia indevida'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], '');
    const fonte = getParam(call, ['fonte', 'origem', 'source', '2'], 'fonte externa protegida');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de cópia', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de cópia}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Aviso de cópia">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Aviso sobre Direitos Autorais (VDA)</div>
          ${data ? `<span class="font-mono tabular-nums text-[11px]">${escapeTemplateHtml(data)}</span>` : ''}
        </div>
        <p class="m-0 leading-relaxed">O material adicionado em <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a> aparenta reproduzir conteúdo de <strong>${escapeTemplateHtml(fonte)}</strong> sem licença livre compatível. Reescreva com palavras próprias e cite a fonte.</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 412. {{Aviso de teste}} / {{Uw-test1}} / {{Teste de edição}} / {{Aviso de testes}}
  if (['aviso de teste', 'uw-test1', 'teste de edição', 'teste de edicao', 'aviso de testes'].includes(normalizedKey)) {
    const artigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], 'um artigo');
    const usuario = getParam(call, ['usuário', 'usuario', 'user', '2'], '');
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-sky-200 dark:border-sky-800/80 bg-sky-50/85 dark:bg-sky-950/35 p-4 text-xs text-sky-950 dark:text-sky-100 font-sans space-y-1.5" data-template="Aviso de teste">
        <div class="font-bold pb-1 border-b border-sky-200/80 dark:border-sky-800/70">Orientação sobre Testes de Edição${usuario ? ` · ${escapeTemplateHtml(usuario)}` : ''}</div>
        <p class="m-0 leading-relaxed">Notamos que você realizou um teste em <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a>. Para experimentar formatação e predefinições à vontade sem afetar verbetes publicados, utilize a <a href="#/wiki/Wikipedia:Página_de_testes" class="wiki-link font-medium underline">Área de Testes</a>.</p>
      </section>`
    );
  }

  // 413. {{Aviso de conflito de interesses}} / {{Uw-coi}} / {{Aviso COI}} / {{Declaração COI}}
  if (['aviso de conflito de interesses', 'uw-coi', 'aviso coi', 'declaração coi', 'declaracao coi'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], '');
    const usuario = getParam(call, ['usuário', 'usuario', 'user', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de conflito de interesses', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de conflito de interesses}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Aviso de conflito de interesses">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Aviso de Conflito de Interesses (COI)${usuario ? ` · ${escapeTemplateHtml(usuario)}` : ''}</div>
          ${data ? `<span class="font-mono tabular-nums text-[11px]">${escapeTemplateHtml(data)}</span>` : ''}
        </div>
        <p class="m-0 leading-relaxed">Caso possua vínculo pessoal, profissional ou institucional com <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a>, declare-o na página de discussão e priorize sugestões com fontes independentes para preservar a neutralidade.</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 414. {{Parecer de desbloqueio}} / {{Unblock reviewed}} / {{Bloqueio revisado}} / {{Análise de desbloqueio}}
  if (['parecer de desbloqueio', 'unblock reviewed', 'bloqueio revisado', 'análise de desbloqueio', 'analise de desbloqueio'].includes(normalizedKey)) {
    const rawStatus = getParam(call, ['status', 'resultado', 'decisão', 'decisao', '1'], '');
    const rawMotivo = getParam(call, ['motivo', 'justificativa', 'reason', '2'], '');
    const admin = getParam(call, ['administrador', 'admin', 'revisor', '3'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawStatus ? 'status' : '', !rawMotivo ? 'motivo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Parecer de desbloqueio', missingParams) : undefined;
    const status = rawStatus || 'Em análise';
    const motivo = rawMotivo || 'Avaliação administrativa em andamento.';
    const isAccepted = /aceit|aprov|desbloque/i.test(status);
    const isRejected = /recus|negad|mantid/i.test(status);
    const toneClass = isAccepted
      ? 'border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/85 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100'
      : isRejected
      ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 text-rose-950 dark:text-rose-100'
      : 'border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Parecer de desbloqueio}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe status=... e motivo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border p-4 text-xs font-sans space-y-1.5 ${toneClass}" data-template="Parecer de desbloqueio">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-current/15">
          <div class="font-bold">Parecer de Solicitação de Desbloqueio</div>
          <span class="font-semibold">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Fundamentação:</strong> ${escapeTemplateHtml(motivo)}</p>
        ${(admin || data) ? `<div class="text-[11px] opacity-80">${admin ? `Administrador: ${escapeTemplateHtml(admin)}` : ''}${admin && data ? ' · ' : ''}${data ? escapeTemplateHtml(data) : ''}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 415. {{Aviso de remoção de conteúdo}} / {{Uw-delete1}} / {{Remoção injustificada}} / {{Aviso de esvaziamento}}
  if (['aviso de remoção de conteúdo', 'aviso de remocao de conteudo', 'uw-delete1', 'remoção injustificada', 'remocao injustificada', 'aviso de esvaziamento'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], '');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], '1');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Aviso de remoção de conteúdo', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Aviso de remoção de conteúdo}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans space-y-1.5" data-template="Aviso de remoção de conteúdo">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-200 dark:border-amber-800/70">
          <div class="font-bold">Alerta de Remoção de Conteúdo (Nível ${escapeTemplateHtml(nivel)})</div>
          ${data ? `<span class="font-mono tabular-nums text-[11px]">${escapeTemplateHtml(data)}</span>` : ''}
        </div>
        <p class="m-0 leading-relaxed">A remoção de trechos ou referências em <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a> foi feita sem justificativa no sumário de edição. Explique suas alterações na página de discussão antes de suprimir conteúdo válido.</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 416. {{Registro de consenso}} / {{Consensus reached}} / {{Consenso editorial}} / {{Deliberação de discussão}}
  if (['registro de consenso', 'consensus reached', 'consenso editorial', 'deliberação de discussão', 'deliberacao de discussao'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'tópico', 'topico', 'title', '1'], '');
    const rawDecisao = getParam(call, ['decisão', 'decisao', 'decision', 'resumo', '2'], '');
    const encerradoPor = getParam(call, ['encerrado_por', 'burocrata', 'moderador', 'by'], '');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = [!rawTitulo ? 'título' : '', !rawDecisao ? 'decisão' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Registro de consenso', missingParams) : undefined;
    const titulo = rawTitulo || 'Discussão Comunitária';
    const decisao = rawDecisao || 'Consenso registrado.';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Registro de consenso}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e decisão=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans space-y-1.5" data-template="Registro de consenso">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-indigo-200/80 dark:border-indigo-800/70">
          <div class="font-bold">Consenso Comunitário · ${escapeTemplateHtml(titulo)}</div>
          <span class="font-semibold text-indigo-700 dark:text-indigo-300">Encerrado</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Deliberação:</strong> ${escapeTemplateHtml(decisao)}</p>
        ${(encerradoPor || data) ? `<div class="text-[11px] opacity-80">${encerradoPor ? `Consolidado por ${escapeTemplateHtml(encerradoPor)}` : ''}${encerradoPor && data ? ' · ' : ''}${data ? escapeTemplateHtml(data) : ''}</div>` : ''}
        ${missingWarnHtml}
      </section>`
    );
  }

  // 417. {{Regra das 3 reversões}} / {{Uw-3rr-warn}} / {{Limite de reversões}} / {{Alerta 3RR}}
  if (['regra das 3 reversões', 'regra das 3 reversoes', 'uw-3rr-warn', 'limite de reversões', 'limite de reversoes', 'alerta 3rr'].includes(normalizedKey)) {
    const rawArtigo = getParam(call, ['artigo', 'página', 'pagina', 'page', '1'], '');
    const reversoes = getParam(call, ['reversões', 'reversoes', 'count', '2'], '3');
    const data = getParam(call, ['data', 'date'], '');
    const missingParams = !rawArtigo ? ['artigo'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Regra das 3 reversões', missingParams) : undefined;
    const artigo = rawArtigo || 'Artigo';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Regra das 3 reversões}}: artigo', missingParams, 'missing_required_param', 'Informe artigo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Regra das 3 reversões">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Advertência · Regra das 3 Reversões (3RR)</div>
          <span class="font-mono tabular-nums font-semibold">${escapeTemplateHtml(reversoes)} reversões</span>
        </div>
        <p class="m-0 leading-relaxed">A disputa de edições em <a href="#/wiki/${encodeURIComponent(artigo.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(artigo)}</a> atingiu o limite de reversões em 24 horas. Novas reversões sem consenso prévio na discussão podem acarretar suspensão preventiva.${data ? ` (${escapeTemplateHtml(data)})` : ''}</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 418. {{Aviso de ataque pessoal}} / {{Uw-npa1}} / {{Sem ataques pessoais}} / {{Aviso de civilidade}}
  if (['aviso de ataque pessoal', 'uw-npa1', 'sem ataques pessoais', 'aviso de civilidade'].includes(normalizedKey)) {
    const pagina = getParam(call, ['página', 'pagina', 'page', 'artigo', '1'], 'Página de discussão');
    const nivel = getParam(call, ['nível', 'nivel', 'level', '2'], '1');
    const data = getParam(call, ['data', 'date'], '');
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-admin not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans space-y-1.5" data-template="Aviso de ataque pessoal">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-rose-200 dark:border-rose-800/70">
          <div class="font-bold">Advertência de Civilidade · Sem Ataques Pessoais (Nível ${escapeTemplateHtml(nivel)})</div>
          ${data ? `<span class="font-mono tabular-nums text-[11px]">${escapeTemplateHtml(data)}</span>` : ''}
        </div>
        <p class="m-0 leading-relaxed">Comente sobre o conteúdo e nunca ataque colaboradores pessoalmente (ocorrência registrada em <a href="#/wiki/${encodeURIComponent(pagina.replace(/\s+/g, '_'))}" class="wiki-link font-semibold underline">${escapeTemplateHtml(pagina)}</a>).</p>
      </section>`
    );
  }

  // 419. {{Credencial de bot}} / {{Bot approval}} / {{Aprovação de robô}} / {{Escopo de bot}}
  if (['credencial de bot', 'bot approval', 'aprovação de robô', 'aprovacao de robo', 'escopo de bot'].includes(normalizedKey)) {
    const rawRobo = getParam(call, ['robô', 'robo', 'bot', 'nome', '1'], '');
    const rawOperador = getParam(call, ['operador', 'operator', 'mantenedor', '2'], '');
    const escopo = getParam(call, ['escopo', 'tarefa', 'scope', '3'], 'Manutenção automatizada');
    const status = getParam(call, ['status', 'estado', '4'], 'Ativo');
    const missingParams = [!rawRobo ? 'robô' : '', !rawOperador ? 'operador' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Credencial de bot', missingParams) : undefined;
    const robo = rawRobo || 'WikiBot';
    const operador = rawOperador || 'Operador';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Credencial de bot}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe robô=... e operador=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<section class="wiki-template wiki-template-bureaucrat not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/75 p-4 text-xs text-slate-800 dark:text-slate-200 font-sans space-y-1.5" data-template="Credencial de bot">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div class="font-bold text-slate-900 dark:text-slate-100">Credencial de Bot · <a href="#/wiki/${encodeURIComponent(`Usuário:${robo}`.replace(/\s+/g, '_'))}" class="wiki-link text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(robo)}</a></div>
          <span class="font-semibold text-emerald-700 dark:text-emerald-400">Status: ${escapeTemplateHtml(status)}</span>
        </div>
        <p class="m-0 leading-relaxed"><strong>Operador responsável:</strong> ${escapeTemplateHtml(operador)} · <strong>Escopo autorizado:</strong> ${escapeTemplateHtml(escopo)}</p>
        ${missingWarnHtml}
      </section>`
    );
  }

  // 420. {{Biografia sem fontes}} / {{BPV sem fontes}} / {{BLP unsourced}} / {{Pessoa viva sem fontes}}
  if (['biografia sem fontes', 'bpv sem fontes', 'blp unsourced', 'pessoa viva sem fontes'].includes(normalizedKey)) {
    const data = getParam(call, ['data', 'date', '1'], '');
    const nota = getParam(call, ['nota', 'motivo', 'note', '2'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/35 p-4 text-xs text-rose-950 dark:text-rose-100 font-sans flex items-start gap-3" role="note" data-template="Biografia sem fontes">
        <span class="shrink-0 w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-white/90 dark:bg-rose-900/40 flex items-center justify-center font-bold text-rose-700 dark:text-rose-300" aria-hidden="true">!</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">Biografia de pessoa viva sem fontes fiáveis${dataNote}</strong>
          <span>${nota ? escapeTemplateHtml(nota) : 'Afirmações sobre pessoas vivas devem estar respaldadas por fontes secundárias independentes; alegações não referenciadas devem ser removidas imediatamente.'}</span>
        </div>
      </div>`
    );
  }

  // 421. {{Seção desatualizada}} / {{Update section}} / {{Atualizar seção}} / {{Seção antiga}}
  if (['seção desatualizada', 'secao desatualizada', 'update section', 'atualizar seção', 'atualizar secao', 'seção antiga', 'secao antiga'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], 'esta seção');
    const motivo = getParam(call, ['motivo', 'nota', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Seção desatualizada">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">↻</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">A seção «${escapeTemplateHtml(secao)}» necessita atualização${dataNote}</strong>
          <span>${motivo ? escapeTemplateHtml(motivo) : 'Os eventos ou dados apresentados nesta seção podem estar defasados em relação a acontecimentos recentes.'}</span>
        </div>
      </div>`
    );
  }

  // 422. {{Seção parcial}} / {{POV-section}} / {{Parcialidade de seção}} / {{Neutralidade da seção}}
  if (['seção parcial', 'secao parcial', 'pov-section', 'parcialidade de seção', 'parcialidade de secao', 'neutralidade da seção', 'neutralidade da secao'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], 'esta seção');
    const motivo = getParam(call, ['motivo', 'reason', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-950 dark:text-amber-100 font-sans flex items-start gap-3" role="note" data-template="Seção parcial">
        <span class="shrink-0 w-7 h-7 rounded-md border border-amber-200 dark:border-amber-800 bg-white/90 dark:bg-amber-900/40 flex items-center justify-center font-bold text-amber-700 dark:text-amber-300" aria-hidden="true">⚖</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">A neutralidade da seção «${escapeTemplateHtml(secao)}» está em disputa${dataNote}</strong>
          <span>${motivo ? escapeTemplateHtml(motivo) : 'Considere equilibrar os pontos de vista com base em fontes confiáveis e debata alterações na página de discussão.'}</span>
        </div>
      </div>`
    );
  }

  // 423. {{Revisão de texto gerado por IA}} / {{AI-generated}} / {{Revisão IA}} / {{Texto sintético}}
  if (['revisão de texto gerado por ia', 'revisao de texto gerado por ia', 'ai-generated', 'revisão ia', 'revisao ia', 'texto sintético', 'texto sintetico'].includes(normalizedKey)) {
    const secao = getParam(call, ['seção', 'secao', 'section', '1'], '');
    const nota = getParam(call, ['nota', 'motivo', 'note', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const dataNote = data ? ` <span class="text-[11px] font-mono tabular-nums opacity-75">(${escapeTemplateHtml(data)})</span>` : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-ambox not-prose my-4 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/85 dark:bg-indigo-950/35 p-4 text-xs text-indigo-950 dark:text-indigo-100 font-sans flex items-start gap-3" role="note" data-template="Revisão de texto gerado por IA">
        <span class="shrink-0 w-7 h-7 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white/90 dark:bg-indigo-900/40 flex items-center justify-center font-bold text-indigo-700 dark:text-indigo-300" aria-hidden="true">✓</span>
        <div class="leading-relaxed">
          <strong class="block font-bold mb-0.5">${secao ? `A seção «${escapeTemplateHtml(secao)}» aguarda` : 'Este texto aguarda'} verificação editorial contra conteúdo sintético${dataNote}</strong>
          <span>${nota ? escapeTemplateHtml(nota) : 'Confirme se todas as referências, datas e citações bibliográficas existem de fato em fontes verificáveis.'}</span>
        </div>
      </div>`
    );
  }

  // 424. {{Nota de escopo}} / {{Scope note}} / {{Escopo do verbete}} / {{Contextualização de topo}}
  if (['nota de escopo', 'scope note', 'escopo do verbete', 'contextualização de topo', 'contextualizacao de topo'].includes(normalizedKey)) {
    const rawTexto = getParam(call, ['texto', 'descrição', 'descricao', '1'], '');
    const veja = getParam(call, ['veja', 'artigo', 'see', '2'], '');
    const missingParams = !rawTexto ? ['texto'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Nota de escopo', missingParams) : undefined;
    const texto = rawTexto || 'Este artigo aborda o tema em sua acepção enciclopédica principal.';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Nota de escopo}}: texto', missingParams, 'missing_required_param', 'Informe texto=...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans italic space-y-1" data-template="Nota de escopo">
        <div>${escapeTemplateHtml(texto)}${veja ? ` Veja também: <a href="#/wiki/${encodeURIComponent(veja.replace(/\s+/g, '_'))}" class="wiki-link not-italic font-bold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(veja)}</a>.` : ''}</div>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 425. {{Ir para o rodapé}} / {{Skip to bottom}} / {{Ir às referências}} / {{Salto para referências}}
  if (['ir para o rodapé', 'ir para o rodape', 'skip to bottom', 'ir às referências', 'ir as referencias', 'salto para referências', 'salto para referencias'].includes(normalizedKey)) {
    const rotulo = getParam(call, ['rótulo', 'rotulo', 'label', '1'], 'Ir para o rodapé e referências');
    const alvo = getParam(call, ['alvo', 'target', '2'], 'Referências');
    const safeAnchor = `#${encodeURIComponent(alvo.replace(/\s+/g, '_'))}`;
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-skiptobottom not-prose my-2 flex justify-end text-xs font-sans" data-template="Ir para o rodapé">
        <a href="${safeAnchor}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-blue-700 dark:text-blue-400 font-medium hover:underline">↓ ${escapeTemplateHtml(rotulo)}</a>
      </div>`
    );
  }

  // 426. {{Lista principal}} / {{Main list}} / {{Veja lista}} / {{Lista completa}}
  if (['lista principal', 'main list', 'veja lista', 'lista completa'].includes(normalizedKey)) {
    const rawLista = getParam(call, ['lista', 'artigo', 'página', 'pagina', '1'], '');
    const descricao = getParam(call, ['descrição', 'descricao', 'description', '2'], '');
    const missingParams = !rawLista ? ['lista'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Lista principal', missingParams) : undefined;
    const lista = rawLista || 'Lista completa';
    const href = `#/wiki/${encodeURIComponent(lista.replace(/\s+/g, '_'))}`;
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Lista principal}}: lista', missingParams, 'missing_required_param', 'Informe lista=...', diagId, true)
        : '';
    return compactHtmlBlock(
      `<div class="wiki-template wiki-template-hatnote not-prose my-2 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300 font-sans space-y-1" data-template="Lista principal">
        <div><em>Para a lista completa, consulte:</em> <a href="${href}" class="wiki-link font-bold text-blue-700 dark:text-blue-400 hover:underline">${escapeTemplateHtml(lista)}</a>${descricao ? ` — ${escapeTemplateHtml(descricao)}` : '.'}</div>
        ${missingWarnHtml}
      </div>`
    );
  }

  // 427. {{Caixa expansível}} / {{Expandable box}} / {{Mostrar/ocultar}} / {{Bloco recolhível}}
  if (['caixa expansível', 'caixa expansivel', 'expandable box', 'mostrar/ocultar', 'bloco recolhível', 'bloco recolhivel'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const rawConteudo = getParam(call, ['conteúdo', 'conteudo', 'content', 'texto', '2'], '');
    const aberto = /^(?:sim|yes|true|1)$/i.test(getParam(call, ['aberto', 'open'], ''));
    const missingParams = [!rawTitulo ? 'título' : '', !rawConteudo ? 'conteúdo' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Caixa expansível', missingParams) : undefined;
    const titulo = rawTitulo || 'Mostrar conteúdo oculto';
    const conteudo = rawConteudo || 'Conteúdo interno.';
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`Parâmetros ausentes em {{Caixa expansível}}: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe título=... e conteúdo=...', diagId, false)
        : '';
    return compactHtmlBlock(
      `<details${aberto ? ' open' : ''} class="wiki-template wiki-template-collapsible not-prose my-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/70 text-xs font-sans overflow-hidden" data-template="Caixa expansível">
        <summary class="px-3.5 py-2.5 font-bold text-slate-900 dark:text-slate-100 bg-slate-100/90 dark:bg-slate-800/80 cursor-pointer select-none hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors">${escapeTemplateHtml(titulo)}</summary>
        <div class="p-3.5 text-slate-700 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div>${escapeTemplateHtml(conteudo)}</div>
          ${missingWarnHtml}
        </div>
      </details>`
    );
  }

  // 428. {{Legenda de tabela}} / {{Table legend}} / {{Chave de cor}} / {{Legenda cromática}}
  if (['legenda de tabela', 'table legend', 'chave de cor', 'legenda cromática', 'legenda cromatica'].includes(normalizedKey)) {
    const rawCor = getParam(call, ['1', 'cor', 'color'], '');
    const rawRotulo = getParam(call, ['2', 'rótulo', 'rotulo', 'texto', 'label'], '');
    const missingParams = [!rawCor ? '1' : '', !rawRotulo ? '2' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Legenda de tabela', missingParams) : undefined;
    if (missingParams.length > 0 && highlightDiagnostics && (!rawCor || !rawRotulo)) {
      return buildMissingParamHtml(`{{Legenda de tabela}}: parâmetros ausentes (${missingParams.join(', ')})`, missingParams, 'missing_required_param', 'Use {{Legenda de tabela|#10b981|Concluído}}', diagId, true);
    }
    const candidateColor = (rawCor || '#2563eb').trim();
    const safeColor = /^(#[0-9a-fA-F]{3,6}|[a-zA-Z]{3,20})$/.test(candidateColor) ? candidateColor : '#2563eb';
    const rotulo = rawRotulo || 'Categoria';
    return `<span class="wiki-template-legend inline-flex items-center gap-1.5 text-xs font-sans text-slate-700 dark:text-slate-300 mr-3" data-template="Legenda de tabela"><span class="inline-block w-3.5 h-3.5 rounded-xs border border-slate-400/70 shrink-0" style="background-color:${escapeHtmlAttr(safeColor)}" aria-hidden="true"></span><span>${escapeTemplateHtml(rotulo)}</span></span>`;
  }

  // 429. {{Termo técnico}} / {{Tech term}} / {{Definição rápida}} / {{Glossário inline}}
  if (['termo técnico', 'termo tecnico', 'tech term', 'definição rápida', 'definicao rapida', 'glossário inline', 'glossario inline'].includes(normalizedKey)) {
    const rawTermo = getParam(call, ['termo', 'term', '1'], '');
    const rawDef = getParam(call, ['definição', 'definicao', 'definition', '2'], '');
    if (!rawTermo || !rawDef) {
      const missingParams = [!rawTermo ? 'termo' : '', !rawDef ? 'definição' : ''].filter(Boolean);
      const diagId = registerMissingRequired?.('Termo técnico', missingParams);
      if (highlightDiagnostics) {
        return buildMissingParamHtml(`{{Termo técnico}}: parâmetros ausentes (${missingParams.join(', ')})`, missingParams, 'missing_required_param', 'Use {{Termo técnico|termo=...|definição=...}}', diagId, true);
      }
      return escapeTemplateHtml(rawTermo || '');
    }
    return `<abbr title="${escapeHtmlAttr(rawDef)}" class="wiki-template-techterm underline decoration-dotted decoration-blue-600/70 dark:decoration-blue-400/70 cursor-help font-medium text-slate-900 dark:text-slate-100" data-template="Termo técnico">${escapeTemplateHtml(rawTermo)}</abbr>`;
  }

  // 430. {{Citar pre-print}} / {{Cite preprint}} / {{Referência pre-print}} / {{Artigo pré-publicação}}
  if (['citar pre-print', 'cite preprint', 'referência pre-print', 'referencia pre-print', 'artigo pré-publicação', 'artigo pre-publicacao'].includes(normalizedKey)) {
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', '1'], '');
    const autor = getParam(call, ['autor', 'author', 'autores', '2'], '');
    const servidor = getParam(call, ['servidor', 'repositório', 'repositorio', 'server', '3'], 'Preprint');
    const id = getParam(call, ['id', 'doi', 'código', 'codigo'], '');
    const ano = getParam(call, ['ano', 'data', 'year', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = !rawTitulo ? ['título'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar pre-print', missingParams) : undefined;
    const titulo = rawTitulo || 'Manuscrito em pré-publicação';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">“${escapeTemplateHtml(titulo)}”</a>`
      : `“${escapeTemplateHtml(titulo)}”`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('parâmetro ausente: título', missingParams, 'missing_required_param', 'Informe título=...', diagId, true)
        : '';
    const parts = [
      autor ? `${escapeTemplateHtml(autor)}.` : '',
      titlePart + '.',
      `<em>${escapeTemplateHtml(servidor)}</em>${id ? ` (<code class="font-mono">${escapeTemplateHtml(id)}</code>)` : ''}`,
      '<span class="text-amber-700 dark:text-amber-300">[pré-publicação sem revisão por pares]</span>.',
      ano ? `<span class="tabular-nums">${escapeTemplateHtml(ano)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar pre-print">${parts.join(' ')}</cite>`;
  }

  // 431. {{Citar publicação social}} / {{Cite social media}} / {{Citar postagem}} / {{Referência social}}
  if (['citar publicação social', 'citar publicacao social', 'cite social media', 'citar postagem', 'referência social', 'referencia social'].includes(normalizedKey)) {
    const rawAutor = getParam(call, ['autor', 'author', '1'], '');
    const conta = getParam(call, ['conta', 'handle', 'user', 'usuário', 'usuario'], '');
    const plataforma = getParam(call, ['plataforma', 'rede', 'platform'], 'Rede Social');
    const rawTitulo = getParam(call, ['título', 'titulo', 'title', 'texto', '2'], '');
    const data = getParam(call, ['data', 'date'], '');
    const url = getParam(call, ['url', 'link'], '');
    const missingParams = [!rawAutor ? 'autor' : '', !rawTitulo ? 'título' : ''].filter(Boolean);
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Citar publicação social', missingParams) : undefined;
    const autor = rawAutor || 'Autor';
    const titulo = rawTitulo || 'Publicação oficial';
    const safeHref = /^https?:\/\//i.test(url) ? escapeHtmlAttr(url) : '';
    const titlePart = safeHref
      ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-blue-700 dark:text-blue-400 hover:underline font-medium">“${escapeTemplateHtml(titulo)}”</a>`
      : `“${escapeTemplateHtml(titulo)}”`;
    const missingBadge =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml(`parâmetros ausentes: ${missingParams.join(', ')}`, missingParams, 'missing_required_param', 'Informe autor=... e título=...', diagId, true)
        : '';
    const parts = [
      `${escapeTemplateHtml(autor)}${conta ? ` (${escapeTemplateHtml(conta)})` : ''}.`,
      titlePart + '.',
      `<em>${escapeTemplateHtml(plataforma)}</em>.`,
      data ? `<span class="tabular-nums">${escapeTemplateHtml(data)}.</span>` : '',
      missingBadge,
    ].filter(Boolean);
    return `<cite class="wiki-template-citation not-italic text-xs font-sans text-slate-700 dark:text-slate-300" data-template="Citar publicação social">${parts.join(' ')}</cite>`;
  }

  // 432. {{Infocaixa política wiki}} / {{Info/Política}} / {{Infobox policy}} / {{Infocaixa diretriz}}
  if (['infocaixa política wiki', 'infocaixa politica wiki', 'info/política', 'info/politica', 'infobox policy', 'infocaixa diretriz'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa política wiki', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classificação', value: getParam(call, ['tipo', 'type'], 'Política oficial') },
      { label: 'Escopo', value: getParam(call, ['escopo', 'scope'], '') },
      { label: 'Status vigente', value: getParam(call, ['status', 'estado'], 'Em vigor') },
      { label: 'Atalho', value: getParam(call, ['atalho', 'shortcut'], '') },
      { label: 'Aprovação', value: getParam(call, ['aprovação', 'aprovacao', 'consenso'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa política wiki}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa política wiki',
      title: nome,
      subtitle: 'Governança e Política Wiki',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      headerBgClass: 'bg-indigo-50/70 dark:bg-indigo-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 433. {{Infocaixa grupo de usuários}} / {{Info/Grupo de usuários}} / {{Infobox user group}} / {{Infocaixa estatuto}}
  if (['infocaixa grupo de usuários', 'infocaixa grupo de usuarios', 'info/grupo de usuários', 'info/grupo de usuarios', 'infobox user group', 'infocaixa estatuto'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'grupo', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa grupo de usuários', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Abrangência', value: getParam(call, ['nível', 'nivel', 'level'], '') },
      { label: 'Concessão', value: getParam(call, ['concessão', 'concessao', 'granted_by'], '') },
      { label: 'Revogação', value: getParam(call, ['revogação', 'revogacao', 'revoked_by'], '') },
      { label: 'Permissões', value: getParam(call, ['permissões', 'permissoes', 'rights'], '') },
      { label: 'Pré-requisitos', value: getParam(call, ['requisitos', 'requirements'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa grupo de usuários}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa grupo de usuários',
      title: nome,
      subtitle: 'Estatuto e Permissões',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      headerBgClass: 'bg-slate-100/80 dark:bg-slate-800/70 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 434. {{Infocaixa caso de arbitragem}} / {{Info/Arbitragem}} / {{Infobox arbitration case}}
  if (['infocaixa caso de arbitragem', 'info/arbitragem', 'infobox arbitration case', 'info/caso arbitral'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa caso de arbitragem', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Código', value: getParam(call, ['código', 'codigo', 'code'], '') },
      { label: 'Partes', value: getParam(call, ['partes', 'parties'], '') },
      { label: 'Relator', value: getParam(call, ['relator', 'arbitrator'], '') },
      { label: 'Status', value: getParam(call, ['status', 'estado'], '') },
      { label: 'Sanções / Medidas', value: getParam(call, ['sanção', 'sancao', 'remedy'], '') },
      { label: 'Data', value: getParam(call, ['data', 'date'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa caso de arbitragem}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa caso de arbitragem',
      title: nome,
      subtitle: 'Comitê de Arbitragem',
      rows,
      headerBgClass: 'bg-amber-50/75 dark:bg-amber-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 435. {{Infocaixa processo de eliminação}} / {{Info/Eliminação}} / {{Infobox deletion}} / {{Info/PE}}
  if (['infocaixa processo de eliminação', 'infocaixa processo de eliminacao', 'info/eliminação', 'info/eliminacao', 'infobox deletion', 'info/pe'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'página', 'pagina', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa processo de eliminação', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Modalidade', value: getParam(call, ['modalidade', 'tipo'], '') },
      { label: 'Critério / Regra', value: getParam(call, ['regra', 'critério', 'criterio'], '') },
      { label: 'Proponente', value: getParam(call, ['proponente', 'nominator'], '') },
      { label: 'Prazo', value: getParam(call, ['prazo', 'duration'], '') },
      { label: 'Desfecho', value: getParam(call, ['desfecho', 'resultado', 'outcome'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa processo de eliminação}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa processo de eliminação',
      title: nome,
      subtitle: 'Processo de Eliminação',
      rows,
      headerBgClass: 'bg-rose-50/75 dark:bg-rose-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 436. {{Infocaixa proteção de página}} / {{Info/Proteção}} / {{Infobox page protection}}
  if (['infocaixa proteção de página', 'infocaixa protecao de pagina', 'info/proteção', 'info/protecao', 'infobox page protection', 'info/restrição', 'info/restricao'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'página', 'pagina', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa proteção de página', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Nível', value: getParam(call, ['nível', 'nivel', 'level'], '') },
      { label: 'Escopo', value: getParam(call, ['escopo', 'scope'], '') },
      { label: 'Justificativa', value: getParam(call, ['motivo', 'reason'], '') },
      { label: 'Validade', value: getParam(call, ['validade', 'prazo', 'expiry'], '') },
      { label: 'Administrador', value: getParam(call, ['administrador', 'admin'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa proteção de página}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa proteção de página',
      title: nome,
      subtitle: 'Registro de Proteção Editorial',
      rows,
      headerBgClass: 'bg-amber-50/75 dark:bg-amber-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 437. {{Infocaixa registro de bloqueio}} / {{Info/Bloqueio}} / {{Infobox block log}}
  if (['infocaixa registro de bloqueio', 'info/bloqueio', 'infobox block log', 'info/sanção de conta', 'info/sancao de conta'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'id', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa registro de bloqueio', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Conta / Alvo', value: getParam(call, ['alvo', 'usuário', 'usuario', 'target'], '') },
      { label: 'Duração', value: getParam(call, ['duração', 'duracao', 'duration'], '') },
      { label: 'Escopo', value: getParam(call, ['escopo', 'scope'], '') },
      { label: 'Motivo', value: getParam(call, ['motivo', 'reason'], '') },
      { label: 'Administrador', value: getParam(call, ['administrador', 'admin'], '') },
      { label: 'Data', value: getParam(call, ['data', 'date'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa registro de bloqueio}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa registro de bloqueio',
      title: nome,
      subtitle: 'Registro de Bloqueio Administrativo',
      rows,
      headerBgClass: 'bg-rose-50/75 dark:bg-rose-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 438. {{Infocaixa bot wiki}} / {{Info/Bot}} / {{Infobox Wikipedia bot}} / {{Infobox bot}}
  if (['infocaixa bot wiki', 'info/bot', 'infobox wikipedia bot', 'infobox bot'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'robô', 'robo', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa bot wiki', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Operador', value: getParam(call, ['operador', 'operator'], '') },
      { label: 'Linguagem / Stack', value: getParam(call, ['linguagem', 'framework', 'language'], '') },
      { label: 'Tarefa autorizada', value: getParam(call, ['tarefa', 'task'], '') },
      { label: 'Status', value: getParam(call, ['status', 'estado'], '') },
      { label: 'Aprovação', value: getParam(call, ['aprovação', 'aprovacao', 'approval'], '') },
      { label: 'Frequência', value: getParam(call, ['frequência', 'frequencia', 'frequency'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa bot wiki}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa bot wiki',
      title: nome,
      subtitle: 'Conta Automatizada (Bot)',
      rows,
      headerBgClass: 'bg-emerald-50/70 dark:bg-emerald-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 439. {{Infocaixa filtro de abuso}} / {{Info/Filtro de edições}} / {{Infobox abuse filter}}
  if (['infocaixa filtro de abuso', 'info/filtro de edições', 'info/filtro de edicoes', 'infobox abuse filter', 'info/filtro de abuso'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa filtro de abuso', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Identificador', value: getParam(call, ['número', 'numero', 'id'], '') },
      { label: 'Ação configurada', value: getParam(call, ['ação', 'acao', 'action'], '') },
      { label: 'Escopo', value: getParam(call, ['escopo', 'scope'], '') },
      { label: 'Mantenedor', value: getParam(call, ['mantenedor', 'maintainer', 'administrador'], '') },
      { label: 'Estado', value: getParam(call, ['status', 'estado'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa filtro de abuso}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa filtro de abuso',
      title: nome,
      subtitle: 'Regra de Filtro Anti-Abuso',
      rows,
      headerBgClass: 'bg-sky-50/75 dark:bg-sky-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 440. {{Infocaixa auditoria de checkuser}} / {{Info/CheckUser}} / {{Infobox checkuser}}
  if (['infocaixa auditoria de checkuser', 'info/checkuser', 'infobox checkuser', 'info/auditoria cu'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa auditoria de checkuser', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Caso', value: getParam(call, ['caso', 'case'], '') },
      { label: 'Contas avaliadas', value: getParam(call, ['contas', 'accounts'], '') },
      { label: 'Parecer técnico', value: getParam(call, ['parecer', 'resultado', 'result'], '') },
      { label: 'Verificador', value: getParam(call, ['verificador', 'checkuser'], '') },
      { label: 'Data', value: getParam(call, ['data', 'date'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa auditoria de checkuser}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa auditoria de checkuser',
      title: nome,
      subtitle: 'Auditoria Técnica CheckUser',
      rows,
      headerBgClass: 'bg-slate-100/80 dark:bg-slate-800/70 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 441. {{Infocaixa candidatura administrativa}} / {{Info/Candidatura}} / {{Infobox RfA}}
  if (['infocaixa candidatura administrativa', 'info/candidatura', 'infobox rfa', 'infocaixa eleição admin', 'infocaixa eleicao admin'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa candidatura administrativa', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Estatuto pleiteado', value: getParam(call, ['cargo', 'estatuto', 'role'], '') },
      { label: 'Candidato(a)', value: getParam(call, ['candidato', 'candidate', 'usuário', 'usuario'], '') },
      { label: 'Quórum / Placar', value: getParam(call, ['quórum', 'quorum', 'votes'], '') },
      { label: 'Resultado', value: getParam(call, ['resultado', 'status'], '') },
      { label: 'Burocrata', value: getParam(call, ['burocrata', 'bureaucrat'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa candidatura administrativa}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa candidatura administrativa',
      title: nome,
      subtitle: 'Candidatura a Estatuto',
      rows,
      headerBgClass: 'bg-indigo-50/70 dark:bg-indigo-950/30 rounded-t',
      missingParams,
      missingWarnHtml,
    });
  }

  // 442. {{Infocaixa artista visual}} / {{Info/Artista visual}} / {{Infobox artist}} / {{Infobox painter}}
  if (['infocaixa artista visual', 'info/artista visual', 'infobox artist', 'infobox painter', 'infocaixa pintor'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa artista visual', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Nascimento', value: getParam(call, ['nascimento', 'birth_date'], '') },
      { label: 'Nacionalidade', value: getParam(call, ['nacionalidade', 'nationality'], '') },
      { label: 'Movimento', value: getParam(call, ['movimento', 'movement'], '') },
      { label: 'Obras notáveis', value: getParam(call, ['obras', 'notable_works'], '') },
      { label: 'Influências', value: getParam(call, ['influências', 'influencias', 'influences'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa artista visual}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa artista visual',
      title: nome,
      subtitle: 'Artes Visuais',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 443. {{Infocaixa personagem}} / {{Info/Personagem}} / {{Infobox character}} / {{Infobox fictional character}}
  if (['infocaixa personagem', 'info/personagem', 'infobox character', 'infobox fictional character'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa personagem', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Obra / Franquia', value: getParam(call, ['obra', 'franquia', 'series'], '') },
      { label: 'Criador(es)', value: getParam(call, ['criador', 'creator', 'autor'], '') },
      { label: 'Primeira aparição', value: getParam(call, ['primeira_aparição', 'primeira_aparicao', 'first'], '') },
      { label: 'Intérprete / Voz', value: getParam(call, ['intérprete', 'interprete', 'portrayer'], '') },
      { label: 'Ocupação', value: getParam(call, ['ocupação', 'ocupacao', 'occupation'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa personagem}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa personagem',
      title: nome,
      subtitle: 'Personagem Fictício',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 444. {{Infocaixa divisão administrativa}} / {{Info/Estado}} / {{Info/Província}} / {{Infobox settlement}} / {{Infobox state}}
  if (['infocaixa divisão administrativa', 'infocaixa divisao administrativa', 'info/estado', 'info/província', 'info/provincia', 'infobox settlement', 'infobox state'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa divisão administrativa', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'País', value: getParam(call, ['país', 'pais', 'country'], '') },
      { label: 'Capital / Sede', value: getParam(call, ['capital', 'sede', 'seat'], '') },
      { label: 'Área total', value: getParam(call, ['área', 'area'], '') },
      { label: 'População', value: getParam(call, ['população', 'populacao', 'population'], '') },
      { label: 'Gentílico', value: getParam(call, ['gentílico', 'gentilico', 'demonym'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa divisão administrativa}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa divisão administrativa',
      title: nome,
      subtitle: 'Subdivisão Administrativa',
      imageSrc: getParam(call, ['imagem', 'image', 'bandeira'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 445. {{Infocaixa entidade civil}} / {{Info/Entidade civil}} / {{Infobox non-profit}} / {{Info/ONG}}
  if (['infocaixa entidade civil', 'info/entidade civil', 'infobox non-profit', 'info/ong', 'infocaixa ong'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa entidade civil', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Natureza jurídica', value: getParam(call, ['tipo', 'type'], '') },
      { label: 'Fundação', value: getParam(call, ['fundação', 'fundacao', 'founded'], '') },
      { label: 'Sede', value: getParam(call, ['sede', 'location'], '') },
      { label: 'Área de atuação', value: getParam(call, ['área_atuação', 'area_atuacao', 'focus'], '') },
      { label: 'Site oficial', value: getParam(call, ['website', 'site'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa entidade civil}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa entidade civil',
      title: nome,
      subtitle: 'Organização Sem Fins Lucrativos',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 446. {{Infocaixa obra de arte}} / {{Info/Obra de arte}} / {{Infobox artwork}} / {{Infobox painting}}
  if (['infocaixa obra de arte', 'info/obra de arte', 'infobox artwork', 'infobox painting', 'infocaixa pintura'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'título', 'titulo', 'title', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa obra de arte', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Artista', value: getParam(call, ['autor', 'artista', 'artist'], '') },
      { label: 'Ano', value: getParam(call, ['ano', 'year'], '') },
      { label: 'Técnica / Material', value: getParam(call, ['técnica', 'tecnica', 'medium'], '') },
      { label: 'Dimensões', value: getParam(call, ['dimensões', 'dimensoes', 'dimensions'], '') },
      { label: 'Acervo', value: getParam(call, ['acervo', 'museu', 'museum'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa obra de arte}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa obra de arte',
      title: nome,
      subtitle: 'Obra de Arte',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 447. {{Infocaixa instrumento musical}} / {{Info/Instrumento musical}} / {{Infobox musical instrument}}
  if (['infocaixa instrumento musical', 'info/instrumento musical', 'infobox musical instrument', 'infocaixa instrumento'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa instrumento musical', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classificação', value: getParam(call, ['classificação', 'classificacao', 'classification'], '') },
      { label: 'Extensão sonora', value: getParam(call, ['extensão', 'extensao', 'range'], '') },
      { label: 'Materiais', value: getParam(call, ['materiais', 'material'], '') },
      { label: 'Origem', value: getParam(call, ['origem', 'origin'], '') },
      { label: 'Intérpretes', value: getParam(call, ['músicos', 'musicos', 'musicians'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa instrumento musical}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa instrumento musical',
      title: nome,
      subtitle: 'Organologia e Música',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 448. {{Infocaixa hardware}} / {{Info/Hardware}} / {{Info/Computador}} / {{Infobox computer}} / {{Infobox hardware}}
  if (['infocaixa hardware', 'info/hardware', 'info/computador', 'infobox computer', 'infobox hardware'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'modelo', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa hardware', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Fabricante', value: getParam(call, ['fabricante', 'manufacturer'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'released'], '') },
      { label: 'Arquitetura', value: getParam(call, ['arquitetura', 'architecture'], '') },
      { label: 'Processador', value: getParam(call, ['processador', 'cpu'], '') },
      { label: 'Memória', value: getParam(call, ['memória', 'memoria', 'memory'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa hardware}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa hardware',
      title: nome,
      subtitle: 'Arquitetura de Hardware',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 449. {{Infocaixa protocolo}} / {{Info/Protocolo}} / {{Infobox network protocol}}
  if (['infocaixa protocolo', 'info/protocolo', 'infobox network protocol', 'info/protocolo de rede'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa protocolo', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Camada', value: getParam(call, ['camada', 'layer'], '') },
      { label: 'Transporte', value: getParam(call, ['transporte', 'transport'], '') },
      { label: 'Porta padrão', value: getParam(call, ['porta', 'port'], '') },
      { label: 'Especificação', value: getParam(call, ['especificação', 'especificacao', 'rfc'], '') },
      { label: 'Introdução', value: getParam(call, ['introdução', 'introducao', 'introduced'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa protocolo}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa protocolo',
      title: nome,
      subtitle: 'Protocolo de Comunicação',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 450. {{Infocaixa algoritmo}} / {{Info/Algoritmo}} / {{Infobox algorithm}} / {{Infocaixa estrutura de dados}}
  if (['infocaixa algoritmo', 'info/algoritmo', 'infobox algorithm', 'infocaixa estrutura de dados'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa algoritmo', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classe / Problema', value: getParam(call, ['categoria', 'classe', 'class'], '') },
      { label: 'Autoria', value: getParam(call, ['autor', 'author'], '') },
      { label: 'Pior caso', value: getParam(call, ['pior_caso', 'worst_case'], '') },
      { label: 'Caso médio', value: getParam(call, ['caso_médio', 'caso_medio', 'average_case'], '') },
      { label: 'Complexidade espacial', value: getParam(call, ['complexidade_espacial', 'space'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa algoritmo}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa algoritmo',
      title: nome,
      subtitle: 'Ciência da Computação',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 451. {{Infocaixa formato de arquivo}} / {{Info/Formato de arquivo}} / {{Infobox file format}} / {{Info/MIME}}
  if (['infocaixa formato de arquivo', 'info/formato de arquivo', 'infobox file format', 'info/mime'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa formato de arquivo', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Extensão', value: getParam(call, ['extensão', 'extensao', 'extension'], '') },
      { label: 'Tipo MIME', value: getParam(call, ['mime', 'media_type'], '') },
      { label: 'Desenvolvedor', value: getParam(call, ['desenvolvedor', 'developer'], '') },
      { label: 'Lançamento', value: getParam(call, ['lançamento', 'lancamento', 'released'], '') },
      { label: 'Especificação', value: getParam(call, ['padrão', 'padrao', 'standard'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa formato de arquivo}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa formato de arquivo',
      title: nome,
      subtitle: 'Formato Digital',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 452. {{Infocaixa religião}} / {{Info/Religião}} / {{Infobox religion}}
  if (['infocaixa religião', 'infocaixa religiao', 'info/religião', 'info/religiao', 'infobox religion'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa religião', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Classificação', value: getParam(call, ['classificação', 'classificacao', 'classification'], '') },
      { label: 'Fundador(es)', value: getParam(call, ['fundador', 'founder'], '') },
      { label: 'Textos / Escrituras', value: getParam(call, ['textos', 'scripture'], '') },
      { label: 'Origem', value: getParam(call, ['origem', 'origin'], '') },
      { label: 'Adeptos estimados', value: getParam(call, ['adeptos', 'followers'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa religião}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa religião',
      title: nome,
      subtitle: 'Tradição Religiosa',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 453. {{Infocaixa filósofo}} / {{Info/Filósofo}} / {{Infobox philosopher}}
  if (['infocaixa filósofo', 'infocaixa filosofo', 'info/filósofo', 'info/filosofo', 'infobox philosopher'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa filósofo', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Época', value: getParam(call, ['época', 'epoca', 'era'], '') },
      { label: 'Tradição', value: getParam(call, ['região', 'regiao', 'region'], '') },
      { label: 'Escola / Corrente', value: getParam(call, ['escola', 'school'], '') },
      { label: 'Interesses', value: getParam(call, ['interesses', 'interests'], '') },
      { label: 'Ideias notáveis', value: getParam(call, ['ideias', 'notable_ideas'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa filósofo}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa filósofo',
      title: nome,
      subtitle: 'Filosofia e Pensamento',
      imageSrc: getParam(call, ['imagem', 'image'], ''),
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 454. {{Infocaixa anatomia}} / {{Info/Anatomia}} / {{Infobox anatomy}} / {{Info/Órgão}}
  if (['infocaixa anatomia', 'info/anatomia', 'infobox anatomy', 'info/órgão', 'info/orgao'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa anatomia', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Sistema', value: getParam(call, ['sistema', 'system'], '') },
      { label: 'Vascularização', value: getParam(call, ['irrigação', 'irrigacao', 'artery'], '') },
      { label: 'Inervação', value: getParam(call, ['inervação', 'inervacao', 'nerve'], '') },
      { label: 'Drenagem', value: getParam(call, ['drenagem', 'vein'], '') },
      { label: 'Código TA98', value: getParam(call, ['ta98', 'code'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa anatomia}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa anatomia',
      title: nome,
      subtitle: 'Anatomia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 455. {{Infocaixa período geológico}} / {{Info/Período geológico}} / {{Info/Era geológica}} / {{Infobox geological period}}
  if (['infocaixa período geológico', 'infocaixa periodo geologico', 'info/período geológico', 'info/periodo geologico', 'info/era geológica', 'info/era geologica', 'infobox geological period'].includes(normalizedKey)) {
    const rawNome = getParam(call, ['nome', 'name', '1'], '');
    const missingParams = !rawNome ? ['nome'] : [];
    const diagId = missingParams.length > 0 ? registerMissingRequired?.('Infocaixa período geológico', missingParams) : undefined;
    const nome = rawNome || pageTitle;
    const rows = [
      { label: 'Divisão superior', value: getParam(call, ['era', 'éon', 'eon'], '') },
      { label: 'Intervalo (Ma)', value: getParam(call, ['duração', 'duracao', 'intervalo'], '') },
      { label: 'O₂ atmosférico', value: getParam(call, ['o2', 'oxigênio', 'oxigenio'], '') },
      { label: 'CO₂ atmosférico', value: getParam(call, ['co2'], '') },
      { label: 'Marcos principais', value: getParam(call, ['eventos', 'events'], '') },
    ].filter(r => r.value);
    const missingWarnHtml =
      missingParams.length > 0 && highlightDiagnostics
        ? buildMissingParamHtml('Parâmetro ausente em {{Infocaixa período geológico}}: nome', missingParams, 'missing_required_param', 'Informe nome=...', diagId, false)
        : '';
    return renderStructuredInfoboxCard({
      templateAttr: 'Infocaixa período geológico',
      title: nome,
      subtitle: 'Geocronologia',
      rows,
      missingParams,
      missingWarnHtml,
    });
  }

  // 456. {{YouTube}} / {{Vídeo YouTube}} / {{Video YouTube}} / {{YT}} / {{YouTube embed}}
  if (
    ['youtube', 'vídeo youtube', 'video youtube', 'yt', 'youtube embed'].includes(normalizedKey)
  ) {
    const rawUrl = getParam(call, ['url', 'link', 'id', 'video', 'vídeo', '1'], '').trim();
    const rawTitle = getParam(
      call,
      ['título', 'titulo', 'title', 'legenda', 'caption', '2'],
      ''
    ).trim();
    const rawStart = getParam(call, ['inicio', 'início', 'start', 't'], '').trim();
    const rawWidth = getParam(call, ['largura', 'width'], '100%').trim();
    const rawAlign = getParam(call, ['alinhamento', 'align'], 'centro')
      .trim()
      .toLowerCase();

    if (!rawUrl) {
      const diagId = registerMissingRequired?.('YouTube', ['url']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml(
          'Parâmetro ausente em {{YouTube}}: url',
          ['url'],
          'missing_required_param',
          'Informe a URL ou ID do vídeo do YouTube, ex.: {{YouTube|url=https://www.youtube.com/watch?v=...}}',
          diagId,
          true
        );
      }
      return `<div class="wiki-template wiki-template-youtube-error not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs font-sans text-amber-900 dark:text-amber-200" data-template="YouTube"><strong>Predefinição {{YouTube}}:</strong> informe uma URL ou ID de vídeo válido (ex.: <code>{{YouTube|url=https://www.youtube.com/watch?v=dQw4w9WgXcQ}}</code>).</div>`;
    }

    const info = extractYouTubeVideoInfo(rawUrl, rawStart);
    if (!info) {
      return `<div class="wiki-template wiki-template-youtube-error not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs font-sans text-rose-900 dark:text-rose-200" data-template="YouTube"><strong>URL do YouTube inválida:</strong> utilize um link oficial (<code>youtube.com</code> ou <code>youtu.be</code>) ou o ID de 11 caracteres do vídeo.</div>`;
    }

    const displayTitle = rawTitle || 'Vídeo do YouTube';
    const safeTitleAttr = escapeHtmlAttr(displayTitle);
    const safeTitleText = escapeTemplateHtml(displayTitle);
    const safeMaxWidth = sanitizeYouTubeWidth(rawWidth);

    let alignClass = 'mx-auto';
    if (['esquerda', 'left'].includes(rawAlign)) {
      alignClass = 'mr-auto';
    } else if (['direita', 'right'].includes(rawAlign)) {
      alignClass = 'ml-auto';
    }

    const startBadgeText =
      info.startSeconds > 0 ? ` a partir de ${formatYouTubeTimestamp(info.startSeconds)}` : '';
    const safeWatchUrl = escapeHtmlAttr(info.watchUrl);
    const safeThumbUrl = escapeHtmlAttr(info.thumbnailUrl);

    return `<figure class="wiki-template wiki-template-youtube not-prose my-5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-sans shadow-sm ${alignClass}" data-template="YouTube" data-youtube-id="${info.videoId}" data-youtube-start="${info.startSeconds}" data-youtube-title="${safeTitleAttr}" style="max-width:${safeMaxWidth};width:100%;"><div data-youtube-stage="true" class="relative w-full overflow-hidden bg-slate-950" style="aspect-ratio:16/9;"><div role="button" tabindex="0" data-youtube-trigger="true" aria-label="Reproduzir vídeo do YouTube: ${safeTitleAttr}" class="group relative block w-full h-full cursor-pointer select-none overflow-hidden bg-slate-950 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-500"><img src="${safeThumbUrl}" alt="${safeTitleAttr}" loading="lazy" class="w-full h-full object-cover opacity-90 transition-opacity duration-200 group-hover:opacity-100" /><div class="absolute inset-0 bg-slate-950/35 transition-colors duration-200 group-hover:bg-slate-950/20 flex flex-col items-center justify-center gap-2.5 p-4"><span aria-hidden="true" class="flex items-center justify-center w-16 h-12 rounded-xl bg-red-600 shadow-lg transition-transform duration-200 group-hover:scale-105 group-hover:bg-red-500"><span style="display:block;width:0;height:0;border-top:10px solid transparent;border-bottom:10px solid transparent;border-left:18px solid #ffffff;margin-left:4px;"></span></span><span class="px-3 py-1 rounded-md bg-slate-950/80 text-white text-xs font-medium text-center leading-snug max-w-xs">Clique para reproduzir${startBadgeText}</span></div></div></div><figcaption class="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"><span class="font-medium text-slate-900 dark:text-slate-100">${safeTitleText}</span><span class="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400"><span>Reprodução privada (LGPD)</span><a href="${safeWatchUrl}" target="_blank" rel="noopener noreferrer" data-youtube-external-link="true" class="font-medium text-blue-600 dark:text-blue-400 hover:underline">Abrir no YouTube</a></span></figcaption></figure>`;
  }

  // 457. {{Possível vandalismo}} / {{Possivel vandalismo}} / {{Possible vandalism}} / {{Vandalismo suspeito}}
  if (
    [
      'possível vandalismo',
      'possivel vandalismo',
      'possible vandalism',
      'vandalismo suspeito',
      'aviso possível vandalismo',
      'aviso possivel vandalismo',
    ].includes(normalizedKey)
  ) {
    const motivo = getParam(
      call,
      ['motivo', 'reason', 'detalhes', '1'],
      'Edição sinalizada automaticamente para revisão editorial.'
    ).trim();
    const autor = getParam(call, ['autor', 'usuário', 'usuario', 'user', '2'], '').trim();
    const data = getParam(call, ['data', 'date', '3'], '').trim();
    const protocolo = getParam(call, ['protocolo', 'protocol', 'id', '4'], '').trim();
    const gravidadeRaw = getParam(call, ['gravidade', 'severity', 'nível', 'nivel'], 'alta')
      .trim()
      .toLowerCase();
    const isCritical = gravidadeRaw === 'critica' || gravidadeRaw === 'crítica' || gravidadeRaw === 'critical';
    const boxClasses = isCritical
      ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/95 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100'
      : 'border-amber-300 dark:border-amber-700/80 bg-amber-50/95 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100';
    const metaParts = [
      autor ? `Autor: ${escapeTemplateHtml(autor)}` : '',
      data ? `Data: ${escapeTemplateHtml(data)}` : '',
      protocolo ? `Protocolo: ${escapeTemplateHtml(protocolo)}` : '',
      `Gravidade: ${escapeTemplateHtml(gravidadeRaw || 'alta')}`,
    ].filter(Boolean);

    return `<section class="wiki-template wiki-template-admin wiki-template-possible-vandalism not-prose my-4 rounded-lg border ${boxClasses} p-4 text-xs font-sans space-y-1.5" data-template="Possível vandalismo"${protocolo ? ` data-vandalism-protocol="${escapeHtmlAttr(protocolo)}"` : ''} role="note" aria-label="Aviso de possível vandalismo"><div class="font-bold text-sm">Possível vandalismo em revisão pela Central dos Administradores</div><p class="leading-relaxed">Esta versão foi publicada após o usuário optar por ignorar o alerta preventivo de possível vandalismo. <strong>Motivo sinalizado:</strong> ${escapeTemplateHtml(motivo)}</p>${metaParts.length > 0 ? `<div class="text-[11px] opacity-85 font-mono">${metaParts.join(' · ')}</div>` : ''}<p class="text-[11px] opacity-90">A Central dos Administradores foi notificada para avaliar o histórico e, se a edição for legítima, remover esta predefinição.</p></section>`;
  }

  // 458. {{ImagemJSON}} / {{Imagem JSON}} / {{PaintJSON}} / {{DesenhoJSON}} / {{JsonImage}}
  if (
    [
      'imagemjson',
      'imagem json',
      'paintjson',
      'paint json',
      'desenhojson',
      'desenho json',
      'jsonimage',
      'json image',
    ].includes(normalizedKey)
  ) {
    const rawId = getParam(call, ['id', 'asset', 'arquivo', '1'], '').trim();
    const rawTitle = getParam(
      call,
      ['título', 'titulo', 'title', 'legenda', 'caption', '2'],
      ''
    ).trim();
    const rawWidth = getParam(call, ['largura', 'width'], '100%').trim();
    const rawAlign = getParam(call, ['alinhamento', 'align'], 'centro')
      .trim()
      .toLowerCase();

    if (!rawId) {
      const diagId = registerMissingRequired?.('ImagemJSON', ['id']);
      if (highlightDiagnostics) {
        return buildMissingParamHtml(
          'Parâmetro ausente em {{ImagemJSON}}: id',
          ['id'],
          'missing_required_param',
          'Informe o ID salvo no Editor de Imagens JSON, ex.: {{ImagemJSON|id=pimg_exemplo|título=Diagrama}}',
          diagId,
          true
        );
      }
      return `<div class="wiki-template wiki-template-json-image-error not-prose my-4 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs font-sans text-amber-900 dark:text-amber-200" data-template="ImagemJSON"><strong>Predefinição {{ImagemJSON}}:</strong> informe o identificador da imagem salva no banco de dados (ex.: <code>{{ImagemJSON|id=pimg_exemplo|título=Ilustração}}</code>).</div>`;
    }

    const safeId = sanitizeJsonImageId(rawId);
    if (!safeId) {
      return `<div class="wiki-template wiki-template-json-image-error not-prose my-4 rounded-lg border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs font-sans text-rose-900 dark:text-rose-200" data-template="ImagemJSON"><strong>ID de imagem JSON inválido:</strong> utilize apenas letras, números, hífen ou sublinhado.</div>`;
    }

    const displayTitle = rawTitle || 'Imagem JSON';
    const safeTitleAttr = escapeHtmlAttr(displayTitle);
    const safeTitleText = escapeTemplateHtml(displayTitle);
    const safeMaxWidth = sanitizeJsonImageWidth(rawWidth);

    let alignClass = 'mx-auto';
    if (['esquerda', 'left'].includes(rawAlign)) {
      alignClass = 'mr-auto';
    } else if (['direita', 'right'].includes(rawAlign)) {
      alignClass = 'ml-auto';
    }

    return `<figure class="wiki-template wiki-template-json-image not-prose my-5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-sans shadow-sm ${alignClass}" data-template="ImagemJSON" data-json-image-id="${safeId}" data-json-image-title="${safeTitleAttr}" style="max-width:${safeMaxWidth};width:100%;"><div data-json-image-stage="true" class="w-full min-h-[120px] bg-white dark:bg-slate-950 flex items-center justify-center"><span class="px-4 py-6 text-xs text-slate-500 dark:text-slate-400">Carregando imagem JSON (${escapeTemplateHtml(safeId)})...</span></div><figcaption class="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"><span class="font-medium text-slate-900 dark:text-slate-100">${safeTitleText}</span><span data-json-image-meta="true" class="text-[11px] font-mono text-slate-500 dark:text-slate-400">wazzima-paint-json/v1 · ${escapeTemplateHtml(safeId)}</span></figcaption></figure>`;
  }

  return null;
}

/**
 * Expands MediaWiki templates (`{{...}}`) in Wikitext:
 * - Magic words (`{{PAGENAME}}`, `{{SITENAME}}`, `{{CURRENTYEAR}}`, ...)
 * - Built-in standard MediaWiki templates (`{{Aviso}}`, `{{Esboço}}`, `{{Infocaixa}}`, `{{Navbox}}`, `{{Carece de fontes}}`, ...)
 * - Custom community templates stored in Namespace 10 (`Predefinição:<Nome>` / `Template:<Nome>`)
 * - Cycle detection (`maxDepth = 5`) and MediaWiki redlinks for non-existent templates
 */
export function expandWikitextTemplates(
  rawWikitext: string,
  options: TemplateExpansionOptions = {},
  _depth = 0,
  _stack: Set<string> = new Set(),
  _diagCounter: { count: number } = { count: 0 }
): TemplateExpansionResult {
  const pageTitle = options.pageTitle || 'Artigo';
  const siteName = options.siteName || 'NotMediaWiki';
  const maxDepth = options.maxDepth ?? MAX_RECURSION_DEPTH;
  const highlightDiagnostics = options.highlightDiagnostics !== false;

  const usedTemplates = new Set<string>();
  const missingTemplates = new Set<string>();
  const errors: string[] = [];
  const diagnostics: TemplateDiagnostic[] = [];

  const pushDiagnostic = (
    item: Omit<TemplateDiagnostic, 'id'>
  ): string => {
    _diagCounter.count += 1;
    const id = `tpl-diag-${_diagCounter.count}`;
    diagnostics.push({ id, ...item });
    return id;
  };

  // Map custom Namespace 10 articles by normalized base title
  const customMap = new Map<string, Article>();
  if (options.customTemplates) {
    for (const art of options.customTemplates) {
      const parsedTitle = parseTitle(art.title || art.slug);
      if (art.namespace === 10 || parsedTitle.namespaceId === 10) {
        const key = normalizeTemplateKey(parsedTitle.baseTitle || art.title || art.slug);
        if (key) customMap.set(key, art);
      }
    }
  }

  // Apply include/noinclude directives if viewing or transcluding
  let source = applyIncludeDirectives(rawWikitext || '', !options.isTemplatePage);

  // Protect code blocks and <nowiki> so documentation examples of {{...}} are preserved verbatim
  const protectedBlocks: string[] = [];
  const protect = (pattern: RegExp) => {
    source = source.replace(pattern, match => {
      const idx = protectedBlocks.length;
      protectedBlocks.push(match);
      return `@@WIKI_PROTECTED_${idx}@@`;
    });
  };

  protect(/<nowiki>([\s\S]*?)<\/nowiki>/gi);
  protect(/<(?:syntaxhighlight|source)(?:\s+[^>]*)?>[\s\S]*?<\/(?:syntaxhighlight|source)>/gi);
  protect(/<pre(?:\s+[^>]*)?>[\s\S]*?<\/pre>/gi);
  protect(/```[\s\S]*?```/g);
  protect(/`[^`\n]+`/g);

  let result = '';
  let i = 0;

  while (i < source.length) {
    // Preserve wikitable syntax `{| ... |}` without triggering template or brace diagnostics
    if (source.startsWith('{|', i)) {
      result += '{|';
      i += 2;
      continue;
    }

    if (source.startsWith('|}', i)) {
      result += '|}';
      i += 2;
      continue;
    }

    // Handle top-level triple-brace parameters `{{{...}}}`
    if (source.startsWith('{{{', i)) {
      const stack: number[] = [3];
      let j = i + 3;

      while (j < source.length && stack.length > 0) {
        // Parameter placeholders {{{...}}} cannot cross blank paragraph breaks
        if (source.startsWith('\n\n', j) || source.startsWith('\r\n\r\n', j)) {
          break;
        }
        if (source[j] === '{') {
          let openCount = 0;
          while (source[j + openCount] === '{') openCount++;
          let rem = openCount;
          while (rem >= 2) {
            if (rem === 3 || (rem >= 5 && rem % 2 === 1)) {
              stack.push(3);
              rem -= 3;
            } else {
              stack.push(2);
              rem -= 2;
            }
          }
          j += openCount;
          continue;
        }
        if (source[j] === '}') {
          let closeCount = 0;
          while (source[j + closeCount] === '}') closeCount++;
          let consumed = 0;
          while (stack.length > 0 && closeCount - consumed >= stack[stack.length - 1]) {
            const top = stack.pop()!;
            consumed += top;
          }
          j += consumed > 0 ? consumed : closeCount;
          continue;
        }
        j++;
      }

      if (stack.length === 0) {
        const rawWhole = source.slice(i, j);
        const inner = source.slice(i + 3, j - 3);
        const parts = splitTopLevelPipes(inner);
        const rawKey = (parts[0] || '').trim() || 'parametro';

        if (!options.isTemplatePage && highlightDiagnostics) {
          const msg = `Chave de parâmetro "{{{${rawKey}}}}" sem valor definido neste contexto.`;
          const diagId = pushDiagnostic({
            type: 'unresolved_param',
            severity: 'warning',
            templateName: pageTitle,
            snippet: rawWhole,
            missingParams: [rawKey],
            message: msg,
          });
          if (!isInsideTagOrWikilink(result)) {
            result += buildMissingParamHtml(rawWhole, [rawKey], 'unresolved_param', msg, diagId, true);
          } else {
            result += rawWhole;
          }
        } else {
          result += rawWhole;
        }
        i = j;
        continue;
      }

      // Unclosed triple braces `{{{...`
      const lineEnd = source.indexOf('\n', i);
      const snippetEnd = lineEnd === -1 ? Math.min(source.length, i + 100) : Math.min(lineEnd, i + 100);
      const unclosedSnippet = source.slice(i, snippetEnd);
      const msg = `Chave de parâmetro "${unclosedSnippet}" não foi fechada com "}}}".`;
      errors.push(msg);
      const diagId = pushDiagnostic({
        type: 'unclosed_braces',
        severity: 'error',
        templateName: pageTitle,
        snippet: unclosedSnippet,
        message: msg,
      });
      result +=
        highlightDiagnostics && !isInsideTagOrWikilink(result)
          ? buildInvalidBraceHtml(unclosedSnippet, 'unclosed_braces', msg, diagId)
          : unclosedSnippet;
      i = snippetEnd;
      continue;
    }

    // Handle unmatched closing `}}}` or `}}` at top level (outside valid templates & wikitables)
    if (source.startsWith('}}', i)) {
      const len = source.startsWith('}}}', i) ? 3 : 2;
      const stray = source.slice(i, i + len);
      const msg = `Chaves de fechamento "${stray}" sem abertura "{{${len === 3 ? '{' : ''}" correspondente.`;
      errors.push(msg);
      const diagId = pushDiagnostic({
        type: 'unmatched_closing',
        severity: 'error',
        templateName: pageTitle,
        snippet: stray,
        message: msg,
      });
      result +=
        highlightDiagnostics && !isInsideTagOrWikilink(result)
          ? buildInvalidBraceHtml(stray, 'unmatched_closing', msg, diagId)
          : stray;
      i += len;
      continue;
    }

    if (source.startsWith('{{', i)) {
      // Find matching `}}` via brace stack
      const stack: number[] = [2];
      let j = i + 2;

      while (j < source.length && stack.length > 0) {
        if (source.startsWith('{|', j)) {
          j += 2;
          continue;
        }
        if (source.startsWith('|}', j)) {
          j += 2;
          continue;
        }
        if (source[j] === '{') {
          let openCount = 0;
          while (source[j + openCount] === '{') openCount++;
          let rem = openCount;
          while (rem >= 2) {
            if (rem === 3 || (rem >= 5 && rem % 2 === 1)) {
              stack.push(3);
              rem -= 3;
            } else {
              stack.push(2);
              rem -= 2;
            }
          }
          j += openCount;
          continue;
        }
        if (source[j] === '}') {
          let closeCount = 0;
          while (source[j + closeCount] === '}') closeCount++;
          let consumed = 0;
          while (stack.length > 0 && closeCount - consumed >= stack[stack.length - 1]) {
            const top = stack.pop()!;
            consumed += top;
          }
          j += consumed > 0 ? consumed : closeCount;
          continue;
        }
        j++;
      }

      if (stack.length === 0) {
        const rawWhole = source.slice(i, j);
        const rawInner = source.slice(i + 2, j - 2);
        const call = parseTemplateCallBody(rawInner);
        const rawCallName = call.name;

        // 0. Invalid / empty template name or forbidden title delimiters
        if (!rawCallName || /[#<>[\]{}\n]/.test(rawCallName)) {
          const msg = !rawCallName
            ? `Chave de pré-definição vazia ou sem nome: "${rawWhole}".`
            : `Nome de pré-definição inválido ("${rawCallName}") contém caracteres proibidos (#, <, >, [, ], {, }).`;
          errors.push(msg);
          const diagId = pushDiagnostic({
            type: 'invalid_name',
            severity: 'error',
            templateName: rawCallName || '(vazio)',
            snippet: rawWhole,
            message: msg,
          });
          result +=
            highlightDiagnostics && !isInsideTagOrWikilink(result)
              ? buildInvalidBraceHtml(rawWhole, 'invalid_name', msg, diagId)
              : rawWhole;
          i = j;
          continue;
        }

        // 1. Magic words
        const magicVal = resolveMagicWord(rawCallName, pageTitle, siteName);
        if (magicVal !== null) {
          result += magicVal;
          i = j;
          continue;
        }

        // 2. Preserve multiline {{Infobox <subtype>}} (or unregistered subtypes) for ClientParsoidService native Infobox handler
        if (/^infobox\s+/i.test(rawCallName) && (rawWhole.includes('\n') || !findBuiltinTemplate(rawCallName))) {
          result += rawWhole;
          i = j;
          continue;
        }

        // Recursively expand nested template calls inside argument values first
        const expandValue = (val: string): string => {
          if (!val || !val.includes('{{')) return val;
          if (_depth + 1 > maxDepth) return val;
          const nested = expandWikitextTemplates(
            val,
            { ...options, isTemplatePage: false },
            _depth + 1,
            _stack,
            _diagCounter
          );
          nested.usedTemplates.forEach(t => usedTemplates.add(t));
          nested.missingTemplates.forEach(t => missingTemplates.add(t));
          errors.push(...nested.errors);
          diagnostics.push(...nested.diagnostics);
          return nested.wikitext;
        };

        const expandedCall: ParsedTemplateCall = {
          ...call,
          positional: call.positional.map(expandValue),
          named: Object.fromEntries(Object.entries(call.named).map(([k, v]) => [k, expandValue(v)])),
          params: Object.fromEntries(Object.entries(call.params).map(([k, v]) => [k, expandValue(v)])),
        };

        const normKey = normalizeTemplateKey(rawCallName);
        usedTemplates.add(rawCallName.replace(/^(?:Predefinição|Predef|Template):/i, '').trim() || rawCallName);

        // 3. Check custom Namespace 10 Firestore template FIRST (allows wiki community overrides!)
        const customTemplate = customMap.get(normKey);
        if (customTemplate) {
          if (_depth >= maxDepth || _stack.has(normKey)) {
            const cycleMsg = `Ciclo ou profundidade máxima de predefinição detectada: Predefinição:${rawCallName}`;
            errors.push(cycleMsg);
            const diagId = pushDiagnostic({
              type: 'recursion_cycle',
              severity: 'error',
              templateName: rawCallName,
              snippet: rawWhole,
              message: cycleMsg,
            });
            result += `<span id="${escapeHtmlAttr(diagId)}" data-template-diagnostic-id="${escapeHtmlAttr(diagId)}" data-template-issue="recursion_cycle" class="wiki-template-error wiki-template-debug inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 underline decoration-wavy decoration-rose-500">${escapeHtmlAttr(cycleMsg)}</span>`;
            i = j;
            continue;
          }

          const nextStack = new Set(_stack);
          nextStack.add(normKey);

          const rawBody = applyIncludeDirectives(customTemplate.wikitext || '', true).trim();
          const substituted = substituteTemplateParameters(rawBody, expandedCall.params, {
            highlightUnresolved: highlightDiagnostics && !options.isTemplatePage,
            onUnresolvedParam: (paramName, rawPlaceholder) => {
              const msg = `Parâmetro "{{{${paramName}}}}" ausente na chamada de {{${rawCallName}}}.`;
              return pushDiagnostic({
                type: 'unresolved_param',
                severity: 'warning',
                templateName: rawCallName,
                snippet: rawPlaceholder,
                missingParams: [paramName],
                message: msg,
              });
            },
          });
          const expandedNested = expandWikitextTemplates(
            substituted,
            { ...options, isTemplatePage: false },
            _depth + 1,
            nextStack,
            _diagCounter
          );
          expandedNested.usedTemplates.forEach(t => usedTemplates.add(t));
          expandedNested.missingTemplates.forEach(t => missingTemplates.add(t));
          errors.push(...expandedNested.errors);
          diagnostics.push(...expandedNested.diagnostics);

          result += expandedNested.wikitext;
          i = j;
          continue;
        }

        // 4. Built-in MediaWiki standard templates (validate required params too)
        const builtinHtml = renderBuiltinTemplate(
          expandedCall,
          normKey,
          pageTitle,
          (templateLabel, missingParams) =>
            pushDiagnostic({
              type: 'missing_required_param',
              severity: 'warning',
              templateName: templateLabel,
              snippet: rawWhole,
              missingParams,
              message: `Pré-definição {{${templateLabel}}} sem parâmetro(s) obrigatório(s): ${missingParams.join(', ')}.`,
            }),
          highlightDiagnostics
        );
        if (builtinHtml !== null) {
          result += builtinHtml;
          i = j;
          continue;
        }

        // 5. Missing template -> MediaWiki authentic red link pointing to editor for Namespace 10
        const displayName = rawCallName.replace(/^:/, '').trim();
        const canonicalTarget = /^(?:predefinição|predef|template):/i.test(displayName)
          ? displayName.replace(/^(?:predefinição|predef|template):/i, 'Predefinição:')
          : `Predefinição:${displayName}`;
        missingTemplates.add(canonicalTarget);
        const missingMsg = `Pré-definição inexistente: ${canonicalTarget} (clique para criar no Namespace 10).`;
        const diagId = pushDiagnostic({
          type: 'missing_template',
          severity: 'error',
          templateName: canonicalTarget,
          snippet: rawWhole,
          message: missingMsg,
        });
        const editHref = `#/edit/${encodeURIComponent(canonicalTarget.replace(/\s+/g, '_'))}`;
        result += `<a id="${escapeHtmlAttr(diagId)}" data-template-diagnostic-id="${escapeHtmlAttr(diagId)}" data-template-issue="missing_template" href="${editHref}" class="wiki-redlink wiki-template-debug text-rose-700 dark:text-rose-400 underline decoration-dotted hover:text-rose-900 dark:hover:text-rose-300 font-medium bg-rose-50/75 dark:bg-rose-950/35 px-1 rounded border border-rose-200/80 dark:border-rose-800/70" title="${escapeDiagnosticText(missingMsg)}">${escapeDiagnosticText(canonicalTarget)}</a>`;
        i = j;
        continue;
      }

      // 6. Unclosed opening `{{...` (stack.length > 0)
      const lineEnd = source.indexOf('\n', i);
      const snippetEnd = lineEnd === -1 ? Math.min(source.length, i + 120) : Math.min(lineEnd, i + 120);
      const unclosedSnippet = source.slice(i, snippetEnd);
      const rawNameGuess = unclosedSnippet
        .slice(2)
        .split('|')[0]
        .trim();
      const msg = `Chave de pré-definição não fechada ("}}" ausente): ${unclosedSnippet}`;
      errors.push(msg);
      const diagId = pushDiagnostic({
        type: 'unclosed_braces',
        severity: 'error',
        templateName: rawNameGuess || '(sem fechamento)',
        snippet: unclosedSnippet,
        message: msg,
      });
      result +=
        highlightDiagnostics && !isInsideTagOrWikilink(result)
          ? buildInvalidBraceHtml(unclosedSnippet, 'unclosed_braces', msg, diagId)
          : unclosedSnippet;
      i = snippetEnd;
      continue;
    }

    result += source[i];
    i++;
  }

  // Restore protected <nowiki>, code, and <pre> blocks (stripping <nowiki> tags cleanly)
  result = result.replace(/@@WIKI_PROTECTED_(\d+)@@/g, (_, idxStr) => {
    const block = protectedBlocks[Number(idxStr)] ?? '';
    return block.replace(/^<nowiki>([\s\S]*?)<\/nowiki>$/i, '$1');
  });

  return {
    wikitext: result,
    usedTemplates: Array.from(usedTemplates),
    missingTemplates: Array.from(missingTemplates),
    errors,
    diagnostics,
  };
}

/**
 * Checks whether a built-in template matches a given name/alias.
 */
export function findBuiltinTemplate(name: string) {
  const norm = normalizeTemplateKey(name);
  return BUILTIN_MEDIAWIKI_TEMPLATES.find(
    tpl =>
      normalizeTemplateKey(tpl.name) === norm ||
      (tpl.aliases || []).some(a => normalizeTemplateKey(a) === norm)
  );
}

import { clientParsoid } from '../services/parsoid';

/**
 * Sanitiza HTML gerado para mensagens na página de discussão do usuário,
 * garantindo renderização segura de pré-definições ({{Aviso}}, {{Sem fontes}}, etc.)
 * sem permitir execução de scripts ou atributos perigosos.
 */
export function sanitizeTalkHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form|base)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form|base)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2')
    .replace(/(href|src)\s*=\s*(["'])\s*data:text\/html[^"']*\2/gi, '$1=$2#$2');
}

/**
 * Remove tags HTML brutas potencialmente perigosas antes do parsing de wikitexto.
 */
function stripUnsafeInputHtml(rawText: string): string {
  return (rawText || '')
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form|base)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form|base)\b[^>]*\/?>/gi, '')
    .replace(/<\s*\/?\s*(?:svg|math)\b[^>]*>/gi, '');
}

/**
 * Verifica se o texto da discussão contém sintaxe MediaWiki relevante
 * (pré-definições {{...}}, wikilinks [[...]] ou formatação '''...''').
 */
export function hasTalkWikiMarkup(text: string): boolean {
  if (!text) return false;
  return /\{\{[\s\S]+?\}\}|\[\[[\s\S]+?\]\]|'''[\s\S]+?'''/.test(text);
}

/**
 * Renderiza uma postagem da página de discussão expandindo pré-definições
 * MediaWiki ({{Aviso}}, {{Sem fontes}}, {{Mais fontes}}, {{Revisão}}, {{Wikificação}})
 * e links internos via Parsoid com sanitização de segurança.
 */
export function renderTalkPostToSafeHtml(text: string, pageTitle: string = 'Discussão_Usuário'): string {
  const safeInput = stripUnsafeInputHtml(text || '');
  const parsed = clientParsoid.parse(safeInput, pageTitle, {
    parsoidEnabled: true,
    templatesEnabled: true,
    citeEnabled: true,
    infoboxEnabled: true,
    syntaxEnabled: true,
  });
  return sanitizeTalkHtml(parsed.html || '');
}

/**
 * Sanitizador centralizado de HTML para conteúdo Wiki, painéis editoriais,
 * pré-visualizações e HTML administrativo antes da injeção segura no DOM.
 */

const DANGEROUS_PAIRED_TAGS =
  /<\s*(script|iframe|object|embed|applet|base|meta|link|style|form|noscript|svg|math|template|textarea|select|button)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi;

const DANGEROUS_STANDALONE_TAGS =
  /<\s*\/?\s*(script|iframe|object|embed|applet|base|meta|link|style|form|input|noscript|svg|math|template|textarea|select|button)\b[^>]*\/?>/gi;

const INLINE_EVENT_ATTRS =
  /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s>]+)/gi;

const SRCDOC_ATTR =
  /\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s>]+)/gi;

function decodeHtmlEntitiesLightweight(raw: string): string {
  return (raw || '')
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '');
}

function stripControlAndWhitespace(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f)) continue;
    out += value[i];
  }
  return out;
}

/**
 * Verifica se uma URL possui esquema seguro para hiperlinks/fontes de mídia.
 * Bloqueia javascript:, vbscript:, data:text/html, file: e variações ofuscadas.
 */
export function isSafeWikiHref(rawUrl: string, options?: { allowDataImage?: boolean }): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  // Links internos relativos ou fragmentos de âncora
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return true;
  }

  // Normaliza caracteres de controle, espaços e entidades HTML usados para ofuscar esquemas
  const normalized = stripControlAndWhitespace(decodeHtmlEntitiesLightweight(trimmed)).toLowerCase();

  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('file:') ||
    normalized.startsWith('blob:')
  ) {
    return false;
  }

  if (normalized.startsWith('data:')) {
    if (options?.allowDataImage && /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(normalized)) {
      return true;
    }
    return false;
  }

  // Aceita URLs protocol-relative //host, http(s):// ou mailto:
  if (
    normalized.startsWith('http://') ||
    normalized.startsWith('https://') ||
    normalized.startsWith('mailto:') ||
    normalized.startsWith('//')
  ) {
    return true;
  }

  // Caminhos relativos simples sem esquema
  return !/^[a-z0-9+.-]+:/i.test(normalized);
}

/**
 * Escapa caracteres especiais HTML para interpolação segura em texto ou atributos.
 */
export function escapeWikiHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeInlineStyleValue(styleValue: string): string {
  if (!styleValue) return '';
  if (
    /expression\s*\(|-moz-binding|behavior\s*:|@import|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i.test(
      stripControlAndWhitespace(decodeHtmlEntitiesLightweight(styleValue))
    )
  ) {
    return '';
  }
  return styleValue;
}

/**
 * Remove tags executáveis, manipuladores inline (on*), atributos srcdoc,
 * URLs com esquemas perigosos e estilos CSS maliciosos preservando HTML editorial legítimo
 * e entidades de texto previamente escapadas (como &lt;img src=x ...&gt;).
 */
export function sanitizeWikiHtml(rawHtml: string, options?: { allowDataImage?: boolean }): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let cleaned = rawHtml;
  // Executa duas passagens para neutralizar aninhamentos artificiais (ex.: <scr<script>ipt>)
  for (let pass = 0; pass < 2; pass++) {
    cleaned = cleaned
      .replace(DANGEROUS_PAIRED_TAGS, '')
      .replace(DANGEROUS_STANDALONE_TAGS, '');
  }

  // Sanitiza atributos APENAS dentro de tags HTML reais (<tag ...>), preservando texto escapado
  cleaned = cleaned.replace(/<([a-zA-Z][a-zA-Z0-9:-]*)(\s+[^>]*)>/g, (_fullTag, tagName: string, rawAttrs: string) => {
    let attrs = rawAttrs
      .replace(INLINE_EVENT_ATTRS, '')
      .replace(SRCDOC_ATTR, '');

    // Sanitiza URLs em atributos comuns (href, src, action, formaction, poster, cite, xlink:href)
    attrs = attrs.replace(
      /\b(href|src|action|formaction|poster|cite|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (_match, attrName: string, dqVal?: string, sqVal?: string, uqVal?: string) => {
        const rawVal = (dqVal ?? sqVal ?? uqVal ?? '').trim();
        const allowData = attrName.toLowerCase() === 'src' && Boolean(options?.allowDataImage);
        if (!isSafeWikiHref(rawVal, { allowDataImage: allowData })) {
          return `${attrName}="#"`;
        }
        return `${attrName}="${rawVal.replace(/"/g, '&quot;')}"`;
      }
    );

    // Neutraliza estilos inline inseguros
    attrs = attrs.replace(
      /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
      (_match, dqVal?: string, sqVal?: string) => {
        const rawStyle = dqVal ?? sqVal ?? '';
        const safeStyle = sanitizeInlineStyleValue(rawStyle);
        return safeStyle ? `style="${safeStyle.replace(/"/g, '&quot;')}"` : '';
      }
    );

    // Garante rel="noopener noreferrer" em links target="_blank"
    if (tagName.toLowerCase() === 'a' && /\btarget\s*=\s*["']?_blank["']?/i.test(attrs) && !/\brel\s*=/i.test(attrs)) {
      attrs = `${attrs} rel="noopener noreferrer"`;
    }

    return `<${tagName}${attrs}>`;
  });

  return cleaned;
}

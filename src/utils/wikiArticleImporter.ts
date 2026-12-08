import type { WikiExtension } from '../types.js';

export const EXCLUDED_WIKIPEDIA_DOMAINS: readonly string[] = [
  'wikipedia.org',
  'wikimedia.org',
  'wikidata.org',
  'wiktionary.org',
  'wikinews.org',
  'wikiquote.org',
  'wikisource.org',
  'wikibooks.org',
  'wikiversity.org',
  'wikivoyage.org',
];

export interface ExternalArticleSource {
  title: string;
  url: string;
  publisher?: string;
  publishedAt?: string;
}

export interface ArticleImportSection {
  heading: string;
  body: string;
}

export interface ExternalWikiConversionInput {
  title: string;
  slug?: string;
  summary: string;
  sections?: ArticleImportSection[];
  rawContent?: string;
  sources: ExternalArticleSource[];
  author?: string;
  publishedAt?: string;
  language?: string;
  topic?: string;
  categories?: string[];
  namespace?: number;
  estimatedPopularity?: string;
}

export interface ArticleDraftPayload {
  slug: string;
  title: string;
  namespace: number;
  summary: string;
  wikitext: string;
  categories: string[];
  sources: ExternalArticleSource[];
  comment: string;
  isProtected?: boolean;
}

export interface SiteConfigurationSnapshot {
  siteName: string;
  siteSubtitle?: string;
  defaultThemeName?: string;
  activeThemeName?: string;
  extensions: WikiExtension[];
  allowedDomains?: Array<{ domain: string; status: string; description?: string }>;
  geoIpBlockedCities?: string[];
  antiSpamEnabled?: boolean;
  antiSpamSensitivity?: string;
  chatbotBlockerEnabled?: boolean;
  chatbotBlockMode?: string;
  maintenanceEnabled?: boolean;
  footerNotice?: string;
}

/**
 * Checks whether a hostname or URL belongs to Wikipedia or sister Wikimedia wiki domains.
 * Explicitly enforces the user policy: "Exceto Wikipédia".
 */
export function isExcludedWikipediaHost(urlOrHost: string): boolean {
  const raw = (urlOrHost || '').trim().toLowerCase();
  if (!raw) return false;

  let hostname = raw;
  try {
    if (raw.includes('://')) {
      hostname = new URL(raw).hostname.toLowerCase();
    } else if (raw.includes('/')) {
      hostname = new URL(`https://${raw}`).hostname.toLowerCase();
    }
  } catch {
    hostname = raw.split('/')[0].split(':')[0].toLowerCase();
  }

  hostname = hostname.replace(/\.+$/, '');

  for (const blocked of EXCLUDED_WIKIPEDIA_DOMAINS) {
    if (hostname === blocked || hostname.endsWith(`.${blocked}`)) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether a source title/label appears to come directly from Wikipedia.
 */
export function isExcludedWikipediaTitle(title: string): boolean {
  const normalized = (title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return (
    /\bwikipedia\b/.test(normalized) ||
    /\bwikimedia\b/.test(normalized) ||
    /\bwiktionary\b/.test(normalized) ||
    /\bwikcionario\b/.test(normalized) ||
    /\bwikiquote\b/.test(normalized)
  );
}

/**
 * Filters a list of candidate sources to strictly remove Wikipedia / Wikimedia citations.
 */
export function filterNonWikipediaSources(
  sources: ExternalArticleSource[]
): ExternalArticleSource[] {
  const seen = new Set<string>();
  const filtered: ExternalArticleSource[] = [];

  for (const src of sources || []) {
    const cleanUrl = (src?.url || '').trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) continue;
    if (isExcludedWikipediaHost(cleanUrl)) continue;

    const cleanTitle = (src?.title || cleanUrl).trim();
    const cleanPublisher = (src?.publisher || '').trim();
    if (isExcludedWikipediaTitle(cleanPublisher)) continue;
    if (/[-–—|]\s*(wikipedia|wikipédia|wikimedia)\s*$/i.test(cleanTitle)) continue;

    const dedupeKey = cleanUrl.replace(/\/+$/, '').toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    let derivedPublisher = cleanPublisher;
    if (!derivedPublisher) {
      try {
        derivedPublisher = new URL(cleanUrl).hostname.replace(/^www\./, '');
      } catch {
        derivedPublisher = 'Fonte Externa';
      }
    }

    filtered.push({
      title: cleanTitle.slice(0, 240),
      url: cleanUrl,
      publisher: derivedPublisher.slice(0, 120),
      publishedAt: src.publishedAt?.trim() || undefined,
    });
  }

  return filtered;
}

/**
 * Produces a URL- and Firestore-safe Wiki slug (matches gateway slug rules).
 */
export function slugifyWikiTitle(rawTitle: string, namespacePrefix?: string): string {
  const cleanTitle = (rawTitle || 'Artigo_Importado')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s_.:/-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  const safeBase = cleanTitle || `Artigo_${Date.now().toString(36)}`;
  if (namespacePrefix && !safeBase.toLowerCase().startsWith(namespacePrefix.toLowerCase())) {
    return `${namespacePrefix}${safeBase}`.slice(0, 240);
  }
  return safeBase.slice(0, 240);
}

function escapeWikiTableCell(value: unknown): string {
  return String(value ?? '')
    .replace(/\|/g, '&#124;')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

function sanitizeWikitextExternalLinks(text: string): string {
  return (text || '')
    .replace(/\[https?:\/\/[^\s\]]*(wikipedia|wikimedia|wikidata|wiktionary|wikiquote|wikisource|wikibooks|wikinews|wikiversity|wikivoyage)\.org[^\]]*\]/gi, '[fonte externa removida]')
    .replace(/https?:\/\/[^\s<>]*(wikipedia|wikimedia|wikidata|wiktionary|wikiquote|wikisource|wikibooks|wikinews|wikiversity|wikivoyage)\.org[^\s<>]*/gi, '[domínio excluído]');
}

/**
 * Converts a single extension configuration into a complete, readable Wiki article.
 */
export function convertExtensionConfigToArticle(ext: WikiExtension): ArticleDraftPayload {
  const safeName = ext.name || ext.id;
  const displayName = ext.namePt || safeName;
  const slug = slugifyWikiTitle(`Configuracao_${safeName}`, 'Projeto:');
  const title = `Projeto:Configuração ${safeName}`;
  const categories = ['Configurações do Sistema', 'Extensões NotMediaWiki', `Categoria:${ext.category}`]
    .map(c => c.replace(/^Categoria:/i, ''))
    .filter(Boolean);

  const configRows = (ext.config || []).map(param => {
    return `|-
| <code>${escapeWikiTableCell(param.key)}</code> || ${escapeWikiTableCell(param.type)} || <code>${escapeWikiTableCell(JSON.stringify(param.value))}</code> || <code>${escapeWikiTableCell(JSON.stringify(param.defaultValue))}</code> || ${escapeWikiTableCell(param.description || '—')}`;
  });

  const hooksRows = (ext.hooks || []).map(hook => {
    return `|-
| <code>${escapeWikiTableCell(hook.name)}</code> || <code>${escapeWikiTableCell(hook.handler)}</code> || ${escapeWikiTableCell(hook.description || '—')}`;
  });

  const officialSource =
    ext.url && !isExcludedWikipediaHost(ext.url)
      ? `<ref name="ext-docs">[${ext.url} Documentação Oficial — ${displayName}]</ref>`
      : '';

  const wikitext = `{{Infobox software
| name = ${displayName}
| developer = ${ext.author || 'Equipe NotMediaWiki'}
| version = ${ext.version || '1.0.0'}
| status = ${ext.enabled ? 'Ativa no sistema' : 'Desativada'}
| category = ${ext.category}
| license = ${ext.license || 'MIT'}
| website = ${ext.url || 'https://wazzimagiygg.com'}
}}

'''${displayName}''' (identificador interno <code>${ext.id}</code>, módulo <code>${safeName}</code>) é uma extensão configurada no ecossistema [[MediaWiki|NotMediaWiki]]. Atualmente encontra-se '''${ext.enabled ? 'ativada' : 'desativada'}''' na versão '''${ext.version || '1.0.0'}'''.${officialSource}

${ext.description}

== Parâmetros de Configuração ==
${
  configRows.length > 0
    ? `{| class="wikitable"
! Chave !! Tipo !! Valor Atual !! Valor Padrão !! Descrição
${configRows.join('\n')}
|}`
    : 'Esta extensão não possui variáveis configuráveis personalizadas.'
}

== Hooks do Motor MediaWiki ==
${
  hooksRows.length > 0
    ? `{| class="wikitable"
! Hook !! Manipulador (Handler) !! Função
${hooksRows.join('\n')}
|}`
    : 'Nenhum hook explícito registrado no manifesto.'
}

== Manifesto JSON Exportado ==
<syntaxhighlight lang="json">
${JSON.stringify(
  {
    id: ext.id,
    name: ext.name,
    enabled: ext.enabled,
    version: ext.version,
    category: ext.category,
    config: (ext.config || []).reduce<Record<string, unknown>>((acc, item) => {
      acc[item.key] = item.value;
      return acc;
    }, {}),
    manifestJson: ext.manifestJson || {},
  },
  null,
  2
)}
</syntaxhighlight>

== Veja também ==
* [[Projeto:Configurações_do_Wiki-site]]
* [[MediaWiki]]
${officialSource ? '\n== Referências ==\n<references />\n' : ''}
[[Categoria:Configurações do Sistema]]
[[Categoria:Extensões NotMediaWiki]]`;

  return {
    slug,
    title,
    namespace: 4,
    summary: `Documentação Wiki convertida da configuração da extensão ${displayName} (${ext.enabled ? 'Ativa' : 'Inativa'}).`,
    wikitext,
    categories,
    sources: ext.url && !isExcludedWikipediaHost(ext.url) ? [{ title: displayName, url: ext.url }] : [],
    comment: `Conversão automática de configuração da extensão ${safeName} para artigo Wiki`,
    isProtected: false,
  };
}

/**
 * Converts the entire active Wiki-site configuration (site metadata, security policies,
 * allowed domains, and all active extensions) into a master Wiki configuration article.
 */
export function convertSiteConfigurationsToMasterArticle(
  snapshot: SiteConfigurationSnapshot
): ArticleDraftPayload {
  const generatedAt = new Date().toISOString();
  const activeCount = snapshot.extensions.filter(e => e.enabled).length;
  const inactiveCount = snapshot.extensions.length - activeCount;

  const extensionRows = snapshot.extensions.map(ext => {
    const paramSummary =
      ext.config && ext.config.length > 0
        ? ext.config.map(c => `${c.key}=${JSON.stringify(c.value)}`).join('; ')
        : 'Padrão';
    return `|-
| [[Projeto:Configuracao_${slugifyWikiTitle(ext.name)}|${escapeWikiTableCell(ext.namePt || ext.name)}]] || <code>${escapeWikiTableCell(ext.id)}</code> || ${ext.enabled ? "'''Ativa'''" : 'Inativa'} || ${escapeWikiTableCell(ext.version)} || ${escapeWikiTableCell(paramSummary)}`;
  });

  const domainRows = (snapshot.allowedDomains || []).map(d => {
    return `|-
| <code>${escapeWikiTableCell(d.domain)}</code> || ${escapeWikiTableCell(d.status)} || ${escapeWikiTableCell(d.description || '—')}`;
  });

  const wikitext = `{{Infobox software
| name = ${snapshot.siteName || 'NotMediaWiki | Projetos WazzimaGiygg'}
| developer = Ecossistema WazzimaGiygg
| architecture = Node.js / React + Cloud Firestore
| theme = ${snapshot.activeThemeName || snapshot.defaultThemeName || 'Vector Light'}
| extensions_active = ${activeCount} ativas / ${inactiveCount} inativas
| generated_at = ${generatedAt}
}}

Este artigo documenta em formato Wiki as '''configurações operacionais completas''' do Wiki-site '''${snapshot.siteName}'''${snapshot.siteSubtitle ? ` (${snapshot.siteSubtitle})` : ''}, convertidas automaticamente a partir dos parâmetros ativos do banco de dados e extensões.

== Identidade e Políticas Globais ==
{| class="wikitable"
! Parâmetro !! Valor Configurado
|-
| Nome do Wiki-site || '''${escapeWikiTableCell(snapshot.siteName)}'''
|-
| Subtítulo || ${escapeWikiTableCell(snapshot.siteSubtitle || 'Enciclopédia colaborativa WazzimaGiygg')}
|-
| Tema Padrão / Ativo || ${escapeWikiTableCell(snapshot.activeThemeName || snapshot.defaultThemeName || 'Vector Light')}
|-
| Modo de Manutenção || ${snapshot.maintenanceEnabled ? 'Ativo' : 'Desativado'}
|-
| Proteção Anti-Spam || ${snapshot.antiSpamEnabled !== false ? `Ativa (${escapeWikiTableCell(snapshot.antiSpamSensitivity || 'balanced')})` : 'Desativada'}
|-
| Bloqueio de Chatbots IA || ${snapshot.chatbotBlockerEnabled !== false ? `Ativo (${escapeWikiTableCell(snapshot.chatbotBlockMode || 'block_all_chatbots')})` : 'Desativado'}
|-
| Cidades Bloqueadas (GeoIP) || ${escapeWikiTableCell((snapshot.geoIpBlockedCities || ["Santa Bárbara d'Oeste"]).join(', '))}
|-
| Nota Institucional de Rodapé || ${escapeWikiTableCell(snapshot.footerNotice || "Este Wiki-site é um projeto do ecossitema WazzimaGiygg, wazzimagiygg.com. Don't play fool, Chronus!")}
|}

== Matriz de Extensões Instaladas (${snapshot.extensions.length}) ==
{| class="wikitable"
! Extensão !! ID !! Estado !! Versão !! Configurações Ativas
${extensionRows.join('\n')}
|}

${
  domainRows.length > 0
    ? `== Domínios Permitidos no Banco de Dados (${domainRows.length}) ==
{| class="wikitable"
! Domínio !! Status !! Descrição
${domainRows.join('\n')}
|}`
    : ''
}

== Diretriz de Fontes Externas ==
Por política editorial do projeto, importações de artigos externos e citações web utilizam fontes jornalísticas, científicas e técnicas verificáveis, com exclusão estrita de domínios da Wikipédia e projetos Wikimedia correlatos.

[[Categoria:Configurações do Sistema]]
[[Categoria:Governança NotMediaWiki]]`;

  return {
    slug: 'Projeto:Configuracoes_do_Wiki-site',
    title: 'Projeto:Configurações do Wiki-site',
    namespace: 4,
    summary: `Artigo consolidado com todas as configurações do Wiki-site (${snapshot.extensions.length} extensões e políticas de segurança).`,
    wikitext,
    categories: ['Configurações do Sistema', 'Governança NotMediaWiki'],
    sources: [],
    comment: 'Conversão das configurações atuais do Wiki-site para artigo enciclopédico no banco de dados',
    isProtected: false,
  };
}

/**
 * Converts an existing article's own configuration metadata (namespace, protection,
 * categories, slug, view count, and extracted template/semantic parameters) into
 * an indexed Wiki configuration sheet article for database archival.
 */
export function convertArticleMetadataConfigToArticle(article: {
  slug: string;
  title: string;
  namespace: number;
  summary?: string;
  categories?: string[];
  views?: number;
  isProtected?: boolean;
  latestRevisionId?: string;
  updatedAt?: string;
  wikitext?: string;
}): ArticleDraftPayload {
  const baseSlug = slugifyWikiTitle(article.slug.replace(/^Projeto:/i, ''));
  const targetSlug = slugifyWikiTitle(`Configuracao_Artigo_${baseSlug}`, 'Projeto:');
  const targetTitle = `Projeto:Configuração do Artigo — ${article.title}`;

  const infoboxMatches = Array.from(
    (article.wikitext || '').matchAll(/^\|\s*([a-zA-Z0-9_À-ÿ\s-]+?)\s*=\s*(.+)$/gm)
  ).slice(0, 20);

  const paramRows = infoboxMatches.map(
    m => `|-
| <code>${escapeWikiTableCell(m[1])}</code> || ${escapeWikiTableCell(m[2])}`
  );

  const wikitext = `{{Infocaixa configuração
| artigo_origem = [[${article.slug}|${article.title}]]
| namespace = ${article.namespace}
| protecao = ${article.isProtected ? 'Protegido' : 'Edição Aberta'}
| revisao_atual = ${article.latestRevisionId || 'inicial'}
| visualizacoes = ${article.views ?? 0}
}}

Ficha técnica de configuração e metadados convertida a partir do artigo '''[[${article.slug}|${article.title}]]''' para indexação estruturada no banco de dados.

== Metadados Registrados ==
{| class="wikitable"
! Propriedade !! Valor
|-
| Slug Canônico || <code>${escapeWikiTableCell(article.slug)}</code>
|-
| Título || ${escapeWikiTableCell(article.title)}
|-
| Namespace || ${article.namespace}
|-
| Resumo Editorial || ${escapeWikiTableCell(article.summary || 'Sem resumo registrado')}
|-
| Categorias || ${escapeWikiTableCell((article.categories || []).join(', ') || 'Nenhuma')}
|-
| Última Atualização || ${escapeWikiTableCell(article.updatedAt || new Date().toISOString())}
|}

${
  paramRows.length > 0
    ? `== Parâmetros Estruturados Extraídos ==
{| class="wikitable"
! Campo !! Valor
${paramRows.join('\n')}
|}`
    : ''
}

[[Categoria:Configurações de Artigos]]
[[Categoria:Configurações do Sistema]]`;

  return {
    slug: targetSlug,
    title: targetTitle,
    namespace: 4,
    summary: `Configuração e metadados convertidos do artigo "${article.title}".`,
    wikitext,
    categories: ['Configurações de Artigos', 'Configurações do Sistema'],
    sources: [],
    comment: `Conversão das configurações do artigo ${article.slug} em verbete Wiki`,
    isProtected: false,
  };
}

/**
 * Formats an external/internet article and its non-Wikipedia citations into clean MediaWiki wikitext.
 */
export function formatExternalArticleAsWikitext(
  input: ExternalWikiConversionInput
): ArticleDraftPayload {
  const cleanTitle = (input.title || 'Artigo Importado').trim();
  const safeSources = filterNonWikipediaSources(input.sources || []);

  if (input.sources && input.sources.length > 0 && safeSources.length === 0) {
    throw new Error(
      'Todas as fontes fornecidas pertencem à Wikipédia ou Wikimedia e foram rejeitadas pela política do importador.'
    );
  }

  const slug = slugifyWikiTitle(input.slug || cleanTitle);
  const categories = Array.from(
    new Set(
      [
        ...(input.categories || []),
        input.topic ? input.topic : 'Artigos Importados da Internet',
        'Fontes Verificadas',
      ]
        .map(c => c.replace(/^Categoria:/i, '').replace(/[\[\]]/g, '').trim())
        .filter(Boolean)
    )
  ).slice(0, 8);

  const primarySource = safeSources[0];
  const primaryRefMarkup = primarySource
    ? `<ref name="fonte-1">[${primarySource.url} ${primarySource.title}]${primarySource.publisher ? ` — ''${primarySource.publisher}''` : ''}${primarySource.publishedAt ? ` (${primarySource.publishedAt})` : ''}</ref>`
    : '';

  const extraRefs = safeSources
    .slice(1, 8)
    .map(
      (src, idx) =>
        `<ref name="fonte-${idx + 2}">[${src.url} ${src.title}]${src.publisher ? ` — ''${src.publisher}''` : ''}${src.publishedAt ? ` (${src.publishedAt})` : ''}</ref>`
    )
    .join('');

  const safeSummary = sanitizeWikitextExternalLinks(
    (input.summary || `${cleanTitle} é um tema de destaque em publicações digitais internacionais.`).trim()
  );

  // Build sections either from structured sections or by converting rawContent paragraphs/headings
  const sections: ArticleImportSection[] = [];
  if (input.sections && input.sections.length > 0) {
    for (const sec of input.sections) {
      const heading = sanitizeWikitextExternalLinks((sec.heading || '').trim());
      const body = sanitizeWikitextExternalLinks((sec.body || '').trim());
      if (heading && body) {
        sections.push({ heading, body });
      }
    }
  } else if (input.rawContent && input.rawContent.trim()) {
    const blocks = input.rawContent
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map(b => b.trim())
      .filter(Boolean);

    let currentHeading = 'Conteúdo Principal';
    let currentBody: string[] = [];

    for (const block of blocks) {
      const mdHeading = block.match(/^#{1,4}\s+(.+)$/);
      const wikiHeading = block.match(/^={2,4}\s*(.+?)\s*={2,4}$/);
      if (mdHeading || wikiHeading) {
        if (currentBody.length > 0) {
          sections.push({
            heading: currentHeading,
            body: sanitizeWikitextExternalLinks(currentBody.join('\n\n')),
          });
          currentBody = [];
        }
        currentHeading = (mdHeading?.[1] || wikiHeading?.[1] || 'Seção').trim();
      } else {
        // Convert markdown links [label](url) filtering out Wikipedia
        const converted = block.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_m, label, url) => {
          if (isExcludedWikipediaHost(url)) return label;
          return `[${url} ${label}]`;
        });
        currentBody.push(converted);
      }
    }

    if (currentBody.length > 0) {
      sections.push({
        heading: currentHeading,
        body: sanitizeWikitextExternalLinks(currentBody.join('\n\n')),
      });
    }
  }

  if (sections.length === 0) {
    sections.push({
      heading: 'Visão Geral',
      body: safeSummary,
    });
  }

  const sectionMarkup = sections
    .map((sec, idx) => {
      const refSuffix = idx === 0 && extraRefs ? ` ${extraRefs}` : '';
      return `== ${sec.heading} ==\n${sec.body}${refSuffix}`;
    })
    .join('\n\n');

  const sourceListItems = safeSources
    .map(
      src =>
        `* [${src.url} ${src.title}] — ''${src.publisher || 'Fonte externa'}''${src.publishedAt ? ` (${src.publishedAt})` : ''}`
    )
    .join('\n');

  const infoboxLines = [
    '{{Infobox artigo',
    `| título = ${cleanTitle}`,
    input.topic ? `| tema = ${input.topic}` : null,
    input.author ? `| autor = ${input.author}` : null,
    primarySource?.publisher ? `| fonte_principal = ${primarySource.publisher}` : null,
    primarySource?.url ? `| url_origem = ${primarySource.url}` : null,
    input.publishedAt ? `| publicação = ${input.publishedAt}` : null,
    input.language ? `| idioma = ${input.language}` : '| idioma = Português',
    input.estimatedPopularity ? `| destaque = ${input.estimatedPopularity}` : null,
    `}}`,
  ].filter(Boolean);

  const categoryLines = categories.map(cat => `[[Categoria:${cat}]]`).join('\n');

  const wikitext = `${infoboxLines.join('\n')}

'''${cleanTitle}''' — ${safeSummary}${primaryRefMarkup}

${sectionMarkup}

== Fontes e Referências ==
${safeSources.length > 0 ? '<references />\n\n=== Links de Origem Verificados (Sem Wikipédia) ===\n' + sourceListItems : 'Importado a partir de conteúdo textual fornecido manualmente.'}

${categoryLines}`;

  return {
    slug,
    title: cleanTitle,
    namespace: input.namespace ?? 0,
    summary: safeSummary.slice(0, 320),
    wikitext,
    categories,
    sources: safeSources,
    comment: primarySource
      ? `Importação Wiki de "${cleanTitle}" (fonte: ${primarySource.publisher || primarySource.url}; sem Wikipédia)`
      : `Importação Wiki de "${cleanTitle}"`,
    isProtected: false,
  };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripHtmlTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(strong|b)[^>]*>/gi, "'''")
      .replace(/<\/?(em|i)[^>]*>/gi, "''")
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/**
 * Extracts structured article fields and outbound citations from external HTML markup.
 * Used safely on server-fetched pages (excluding Wikipedia).
 */
export function extractWikiContentFromHtml(
  html: string,
  sourceUrl: string
): {
  title: string;
  summary: string;
  author?: string;
  publishedAt?: string;
  sections: ArticleImportSection[];
  sources: ExternalArticleSource[];
} {
  const cleanedHtml = (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

  const extractMeta = (pattern: RegExp): string | undefined => {
    const match = cleanedHtml.match(pattern);
    return match?.[1] ? decodeHtmlEntities(match[1]).trim() : undefined;
  };

  const ogTitle =
    extractMeta(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    extractMeta(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const titleTag = cleanedHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const h1Tag = cleanedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];

  const title = stripHtmlTags(ogTitle || h1Tag || titleTag || 'Artigo Externo Importado')
    .replace(/\s*[|\-–—]\s*[^|\-–—]{2,40}$/, '')
    .trim();

  const metaDescription =
    extractMeta(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    extractMeta(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
    extractMeta(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);

  const author =
    extractMeta(/<meta[^>]+name=["']author["'][^>]+content=["']([^"']+)["']/i) ||
    extractMeta(/<meta[^>]+property=["']article:author["'][^>]+content=["']([^"']+)["']/i);

  const publishedAt =
    extractMeta(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i) ||
    extractMeta(/<time[^>]+datetime=["']([^"']+)["']/i);

  // Extract body block elements cleanly (headings + paragraphs + list items)
  const bodyMatch =
    cleanedHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    cleanedHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/i) ||
    cleanedHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const targetFragment = bodyMatch?.[1] || cleanedHtml;

  const sections: ArticleImportSection[] = [];
  let activeHeading = 'Desenvolvimento e Análise';
  let activeParagraphs: string[] = [];

  const blockRegex = /<(h2|h3|p|li)[^>]*>([\s\S]*?)<\/\1>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = blockRegex.exec(targetFragment)) !== null) {
    const tag = blockMatch[1].toLowerCase();
    const text = stripHtmlTags(blockMatch[2]);
    if (!text || text.length < 4) continue;

    if (tag === 'h2' || tag === 'h3') {
      if (activeParagraphs.length > 0) {
        sections.push({
          heading: activeHeading,
          body: activeParagraphs.join('\n\n'),
        });
        activeParagraphs = [];
      }
      activeHeading = text.slice(0, 120);
    } else if (tag === 'li') {
      if (text.length >= 12) {
        activeParagraphs.push(`* ${text}`);
      }
    } else if (text.length >= 35) {
      activeParagraphs.push(text);
    }

    if (sections.length >= 10) break;
  }

  if (activeParagraphs.length > 0 && sections.length < 10) {
    sections.push({
      heading: activeHeading,
      body: activeParagraphs.join('\n\n'),
    });
  }

  // Extract additional reference links from fragment, strictly filtering out Wikipedia
  const extraLinks: ExternalArticleSource[] = [
    {
      title,
      url: sourceUrl,
      publishedAt,
    },
  ];

  const anchorRegex = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = anchorRegex.exec(targetFragment)) !== null && extraLinks.length < 10) {
    const href = linkMatch[1].trim();
    const label = stripHtmlTags(linkMatch[2]);
    if (
      href &&
      label.length >= 4 &&
      !isExcludedWikipediaHost(href) &&
      href !== sourceUrl
    ) {
      extraLinks.push({
        title: label.slice(0, 140),
        url: href,
      });
    }
  }

  const filteredSources = filterNonWikipediaSources(extraLinks);
  const firstParagraph = sections[0]?.body?.split('\n')[0] || '';
  const summary = (metaDescription || firstParagraph || title).slice(0, 420);

  return {
    title: title || 'Artigo Importado',
    summary,
    author,
    publishedAt,
    sections,
    sources: filteredSources,
  };
}

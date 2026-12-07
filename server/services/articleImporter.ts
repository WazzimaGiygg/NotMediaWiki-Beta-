import dns from 'node:dns/promises';
import net from 'node:net';
import { getGeminiClient } from './geminiClient';
import {
  ArticleDraftPayload,
  ExternalArticleSource,
  extractWikiContentFromHtml,
  filterNonWikipediaSources,
  formatExternalArticleAsWikitext,
  isExcludedWikipediaHost,
  isExcludedWikipediaTitle,
  slugifyWikiTitle,
} from '../../src/utils/wikiArticleImporter';

const MAX_EXTERNAL_HTML_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECT_HOPS = 3;

export class ArticleImportError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = 'IMPORT_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = (rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const mappedIpv4Match = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mappedIpv4Match) {
    return isPrivateOrReservedIp(mappedIpv4Match[1]);
  }

  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (Loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-local / Cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }

  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export async function assertSafePublicNonWikipediaUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL((rawUrl || '').trim());
  } catch {
    throw new ArticleImportError('URL externa inválida.', 400, 'INVALID_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ArticleImportError(
      'Apenas protocolos http:// ou https:// são permitidos na importação.',
      400,
      'UNSUPPORTED_PROTOCOL'
    );
  }

  if (parsed.username || parsed.password) {
    throw new ArticleImportError(
      'URLs contendo credenciais embutidas não são permitidas.',
      400,
      'CREDENTIALS_NOT_ALLOWED'
    );
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new ArticleImportError('Host da URL não identificado.', 400, 'MISSING_HOST');
  }

  if (isExcludedWikipediaHost(host)) {
    throw new ArticleImportError(
      'URLs da Wikipédia e projetos Wikimedia são excluídas por política do importador.',
      400,
      'WIKIPEDIA_EXCLUDED'
    );
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new ArticleImportError(
      'Endereços locais ou internos de rede são bloqueados por proteção SSRF.',
      403,
      'SSRF_BLOCKED'
    );
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new ArticleImportError(
        'Endereços IP privados, de loopback ou reservados são bloqueados por proteção SSRF.',
        403,
        'SSRF_BLOCKED'
      );
    }
    return parsed;
  }

  // Resolve DNS records to guard against DNS rebinding to internal/metadata IPs
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      throw new ArticleImportError('Não foi possível resolver o domínio informado.', 400, 'DNS_RESOLUTION_FAILED');
    }
    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw new ArticleImportError(
          'O domínio informado aponta para um endereço de rede privado ou reservado.',
          403,
          'SSRF_BLOCKED'
        );
      }
    }
  } catch (err) {
    if (err instanceof ArticleImportError) throw err;
    throw new ArticleImportError(
      'Falha ao validar resolução DNS do domínio externo.',
      400,
      'DNS_LOOKUP_ERROR'
    );
  }

  return parsed;
}

export async function importExternalUrlToWiki(params: {
  url: string;
  customTitle?: string;
  topic?: string;
  categories?: string[];
  fetchImpl?: typeof fetch;
}): Promise<{
  article: ArticleDraftPayload;
  resolvedUrl: string;
}> {
  const fetcher = params.fetchImpl || fetch;
  let currentUrl = (await assertSafePublicNonWikipediaUrl(params.url)).toString();
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    response = await fetcher(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'NotMediaWiki-ArticleImporter/1.0 (+https://wazzimagiygg.com)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new ArticleImportError('Redirecionamento HTTP sem destino válido.', 502, 'INVALID_REDIRECT');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafePublicNonWikipediaUrl(nextUrl)).toString();
      continue;
    }

    break;
  }

  if (!response || !response.ok) {
    throw new ArticleImportError(
      `Falha ao baixar artigo externo (HTTP ${response?.status || 502}).`,
      502,
      'UPSTREAM_FETCH_FAILED'
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (
    contentType &&
    !contentType.includes('text/html') &&
    !contentType.includes('application/xhtml+xml') &&
    !contentType.includes('text/plain')
  ) {
    throw new ArticleImportError(
      'O endereço informado não retornou conteúdo HTML ou textual importável.',
      415,
      'UNSUPPORTED_MEDIA_TYPE'
    );
  }

  const rawBody = await response.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_EXTERNAL_HTML_BYTES) {
    throw new ArticleImportError(
      'O documento externo excede o limite de tamanho de 1,5 MB.',
      413,
      'PAYLOAD_TOO_LARGE'
    );
  }

  const isPlainText = contentType.includes('text/plain');
  if (isPlainText) {
    const title = (params.customTitle || new URL(currentUrl).hostname.replace(/^www\./, '')).trim();
    const article = formatExternalArticleAsWikitext({
      title,
      summary: rawBody.slice(0, 320).trim(),
      rawContent: rawBody,
      sources: [{ title, url: currentUrl }],
      topic: params.topic,
      categories: params.categories,
    });
    return { article, resolvedUrl: currentUrl };
  }

  const extracted = extractWikiContentFromHtml(rawBody, currentUrl);
  const article = formatExternalArticleAsWikitext({
    title: params.customTitle?.trim() || extracted.title,
    summary: extracted.summary,
    author: extracted.author,
    publishedAt: extracted.publishedAt,
    sections: extracted.sections,
    sources: extracted.sources,
    topic: params.topic,
    categories: params.categories,
  });

  return { article, resolvedUrl: currentUrl };
}

interface RawGeminiTrendingItem {
  title?: string;
  topic?: string;
  summary?: string;
  estimatedPopularity?: string;
  publishedAt?: string;
  language?: string;
  categories?: string[];
  sections?: Array<{ heading?: string; body?: string }>;
  sourceIndices?: number[];
  sources?: Array<{ title?: string; url?: string; publisher?: string; publishedAt?: string }>;
}

function parseJsonArrayFromModelText(rawText: string): RawGeminiTrendingItem[] {
  const cleaned = (rawText || '').trim();
  if (!cleaned) return [];

  const fencedMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() || cleaned;

  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket <= firstBracket) {
    return [];
  }

  try {
    const parsed = JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function discoverTrendingInternetArticlesForWiki(params: {
  topic?: string;
  query?: string;
  language?: 'pt' | 'en' | 'es';
  limit?: number;
  aiClient?: ReturnType<typeof getGeminiClient>;
}): Promise<{
  items: ArticleDraftPayload[];
  groundingSources: ExternalArticleSource[];
  searchQueries: string[];
}> {
  const ai = params.aiClient !== undefined ? params.aiClient : getGeminiClient();
  if (!ai) {
    throw new ArticleImportError(
      'Serviço de descoberta dos artigos mais lidos da internet indisponível no momento (GEMINI_API_KEY não configurada no servidor). Utilize a importação direta por URL externa (exceto Wikipédia) ou a conversão de texto/configurações.',
      503,
      'GEMINI_UNAVAILABLE'
    );
  }

  const limit = Math.min(Math.max(params.limit || 5, 1), 8);
  const languageLabel =
    params.language === 'en' ? 'inglês' : params.language === 'es' ? 'espanhol' : 'português';
  const focusTopic = (params.query || params.topic || 'Geral').trim();

  const prompt = `Pesquise na web e identifique ${limit} artigos, reportagens ou publicações entre os mais lidos e comentados atualmente na internet sobre o tema "${focusTopic}".

REGRAS ESTRITAS:
1. PROIBIDO usar, citar, resumir ou incluir URLs da Wikipédia (wikipedia.org), Wikimedia, Wikidata, Wikiquote, Wikivoyage, Wiktionary ou qualquer projeto Wikimedia.
2. Utilize exclusivamente fontes jornalísticas, revistas científicas, portais de tecnologia, instituições de pesquisa e imprensa reconhecida (ex.: Nature, BBC, Reuters, MIT Technology Review, Agência Brasil, Folha, Estadão, G1, Ars Technica, UNESCO, IEEE).
3. Redija o conteúdo enciclopédico em ${languageLabel}, em tom neutro e informativo.
4. Responda EXCLUSIVAMENTE com um array JSON válido contendo exatamente ${limit} objetos com a estrutura:
[
  {
    "title": "Título enciclopédico claro",
    "topic": "${focusTopic}",
    "summary": "Resumo objetivo de 2 a 3 frases sobre o tema e por que está entre os mais lidos.",
    "estimatedPopularity": "Alta leitura / Tendência global",
    "publishedAt": "2026",
    "categories": ["Categoria 1", "Categoria 2"],
    "sections": [
      { "heading": "Contexto e Repercussão", "body": "Explicação detalhada e factual com base nas fontes." },
      { "heading": "Impacto e Dados Principais", "body": "Principais pontos, dados e conclusões das publicações." }
    ]
  }
]`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });

  const groundingMetadata = response.candidates?.[0]?.groundingMetadata as any;
  const rawChunks: any[] = Array.isArray(groundingMetadata?.groundingChunks)
    ? groundingMetadata.groundingChunks
    : [];

  const candidateSources: ExternalArticleSource[] = [];
  for (const chunk of rawChunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && uri.trim()) {
      candidateSources.push({
        title: typeof title === 'string' && title.trim() ? title.trim() : uri.trim(),
        url: uri.trim(),
      });
    }
  }

  const parsedItems = parseJsonArrayFromModelText(response.text || '');
  for (const item of parsedItems) {
    for (const s of item.sources || []) {
      if (s?.url) {
        candidateSources.push({
          title: s.title || item.title || s.url,
          url: s.url,
          publisher: s.publisher,
          publishedAt: s.publishedAt,
        });
      }
    }
  }

  const verifiedNonWikipediaSources = filterNonWikipediaSources(candidateSources);

  const searchQueries: string[] = Array.isArray(groundingMetadata?.webSearchQueries)
    ? groundingMetadata.webSearchQueries.filter((q: unknown) => typeof q === 'string')
    : [];

  const convertedItems: ArticleDraftPayload[] = [];
  for (let idx = 0; idx < parsedItems.length; idx++) {
    const raw = parsedItems[idx];
    const cleanTitle = (raw.title || '').trim();
    if (!cleanTitle || isExcludedWikipediaTitle(cleanTitle)) continue;

    // Pair grounding chunks matching topic/title keywords or distribute verified sources cleanly
    const titleTokens = cleanTitle
      .toLowerCase()
      .split(/\s+/)
      .filter(t => t.length >= 4);

    const matchedSources = verifiedNonWikipediaSources.filter(src => {
      const hay = `${src.title} ${src.url} ${src.publisher || ''}`.toLowerCase();
      return titleTokens.some(tok => hay.includes(tok));
    });

    const explicitItemSources = filterNonWikipediaSources(
      (raw.sources || [])
        .filter((s): s is { title?: string; url: string; publisher?: string; publishedAt?: string } => Boolean(s?.url))
        .map(s => ({
          title: s.title || cleanTitle,
          url: s.url,
          publisher: s.publisher,
          publishedAt: s.publishedAt,
        }))
    );

    const itemSources =
      explicitItemSources.length > 0
        ? explicitItemSources
        : matchedSources.length > 0
          ? matchedSources.slice(0, 4)
          : verifiedNonWikipediaSources.length > 0
            ? [
                verifiedNonWikipediaSources[idx % verifiedNonWikipediaSources.length],
                ...verifiedNonWikipediaSources.slice(0, 2),
              ]
            : [];

    const validSections = (raw.sections || [])
      .filter(sec => sec?.heading && sec?.body)
      .map(sec => ({
        heading: String(sec.heading).trim(),
        body: String(sec.body).trim(),
      }));

    try {
      const wikiDraft = formatExternalArticleAsWikitext({
        title: cleanTitle,
        slug: slugifyWikiTitle(cleanTitle),
        summary: (raw.summary || '').trim() || `${cleanTitle} — destaque em portais externos.`,
        sections: validSections,
        sources: filterNonWikipediaSources(itemSources),
        publishedAt: raw.publishedAt,
        estimatedPopularity: raw.estimatedPopularity || 'Mais lidos da internet',
        topic: raw.topic || focusTopic,
        language: languageLabel,
        categories: Array.isArray(raw.categories) ? raw.categories : [focusTopic],
      });
      convertedItems.push(wikiDraft);
    } catch {
      // Skip items whose sources were exclusively Wikipedia
    }
  }

  return {
    items: convertedItems,
    groundingSources: verifiedNonWikipediaSources,
    searchQueries,
  };
}

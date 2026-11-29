/**
 * Helpers for building and parsing direct article edit diff links across the wiki.
 * Supports:
 * - `#/history/<slug>?diff=<revNewId>&old=<revOldId>`
 * - `#/diff/<slug>/<revNewId>[/<revOldId>]`
 * - `Especial:Diff/<slug>/<revNewId>[/<revOldId>]` / `Special:Diff/...`
 */

export interface ParsedDiffTarget {
  slug: string;
  diffRevId?: string;
  oldRevId?: string;
}

export function buildArticleDiffHash(slug: string, diffRevId?: string, oldRevId?: string): string {
  const encodedSlug = encodeURIComponent((slug || '').trim());
  if (!diffRevId) {
    return `#/history/${encodedSlug}`;
  }
  const params = new URLSearchParams();
  params.set('diff', diffRevId);
  if (oldRevId) {
    params.set('old', oldRevId);
  }
  return `#/history/${encodedSlug}?${params.toString()}`;
}

export function parseArticleDiffHash(rawHash: string): ParsedDiffTarget | null {
  const hash = (rawHash || '').trim();

  if (hash.startsWith('#/history/')) {
    const rest = hash.slice('#/history/'.length);
    const qIdx = rest.indexOf('?');
    const slugPart = qIdx === -1 ? rest : rest.slice(0, qIdx);
    const queryPart = qIdx === -1 ? '' : rest.slice(qIdx + 1);
    const slug = decodeURIComponent(slugPart);
    if (!slug) return null;
    if (!queryPart) return { slug };
    const params = new URLSearchParams(queryPart);
    const diffRevId = params.get('diff') || params.get('rev') || undefined;
    const oldRevId = params.get('old') || params.get('oldid') || undefined;
    return { slug, diffRevId, oldRevId };
  }

  if (hash.startsWith('#/diff/')) {
    const rest = hash.slice('#/diff/'.length);
    const qIdx = rest.indexOf('?');
    const pathPart = qIdx === -1 ? rest : rest.slice(0, qIdx);
    const queryPart = qIdx === -1 ? '' : rest.slice(qIdx + 1);
    const segments = pathPart.split('/').map(s => decodeURIComponent(s)).filter(Boolean);
    if (segments.length === 0) return null;
    const params = queryPart ? new URLSearchParams(queryPart) : null;
    if (segments.length === 1) {
      return {
        slug: segments[0],
        diffRevId: params?.get('diff') || undefined,
        oldRevId: params?.get('old') || undefined,
      };
    }
    if (segments.length === 2) {
      return {
        slug: segments[0],
        diffRevId: segments[1],
        oldRevId: params?.get('old') || undefined,
      };
    }
    return {
      slug: segments.slice(0, -2).join('/'),
      diffRevId: segments[segments.length - 2],
      oldRevId: segments[segments.length - 1],
    };
  }

  return null;
}

export function parseSpecialDiffTarget(
  specialTarget: string,
  fallbackSlug?: string
): ParsedDiffTarget | null {
  const match = (specialTarget || '').trim().match(/^(?:Especial|Special):Diff\/(.+)$/i);
  if (!match) return null;
  const segments = match[1].split('/').map(s => decodeURIComponent(s).trim()).filter(Boolean);
  if (segments.length === 0) return null;

  if (segments.length >= 3) {
    return {
      slug: segments.slice(0, -2).join('/'),
      diffRevId: segments[segments.length - 2],
      oldRevId: segments[segments.length - 1],
    };
  }

  if (segments.length === 2) {
    return {
      slug: segments[0],
      diffRevId: segments[1],
    };
  }

  if (fallbackSlug) {
    return {
      slug: fallbackSlug,
      diffRevId: segments[0],
    };
  }

  return {
    slug: segments[0],
  };
}

export interface DiffLookupCandidate {
  kind: 'diffLink' | 'revId';
  slug?: string;
  hasExplicitSlug?: boolean;
  diffRevId: string;
  oldRevId?: string;
}

const VALID_REV_TOKEN_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{1,127}$/;

function unwrapWikiBrackets(raw: string): string {
  let cleaned = (raw || '').trim();
  if (cleaned.startsWith('[[') && cleaned.endsWith(']]')) {
    cleaned = cleaned.slice(2, -2).trim();
    const pipeIdx = cleaned.indexOf('|');
    if (pipeIdx !== -1) {
      cleaned = cleaned.slice(0, pipeIdx).trim();
    }
  }
  return cleaned;
}

function extractHashCandidate(input: string): string | null {
  if (input.startsWith('#/history/') || input.startsWith('#/diff/')) {
    return input;
  }
  if (input.startsWith('/history/') || input.startsWith('/diff/')) {
    return `#${input}`;
  }
  if (/^https?:\/\//i.test(input)) {
    try {
      const url = new URL(input);
      if (url.hash && (url.hash.startsWith('#/history/') || url.hash.startsWith('#/diff/'))) {
        return url.hash;
      }
      if (url.pathname.includes('/history/') || url.pathname.includes('/diff/')) {
        const idx = url.pathname.search(/\/(?:history|diff)\//);
        if (idx !== -1) {
          return `#${url.pathname.slice(idx)}${url.search}`;
        }
      }
      const diffParam = url.searchParams.get('diff') || url.searchParams.get('rev');
      const oldParam = url.searchParams.get('old') || url.searchParams.get('oldid');
      if (diffParam) {
        return `?diff=${encodeURIComponent(diffParam)}${oldParam ? `&old=${encodeURIComponent(oldParam)}` : ''}`;
      }
    } catch {
      const hashIdx = input.indexOf('#/');
      if (hashIdx !== -1) {
        return input.slice(hashIdx);
      }
    }
  }
  return null;
}

/**
 * Returns true if a general search bar input looks like a revision ID or diff reference
 * rather than a plain encyclopedia keyword search.
 */
export function looksLikeDiffOrRevisionInput(rawInput: string): boolean {
  const cleaned = unwrapWikiBrackets(rawInput);
  if (!cleaned) return false;
  if (
    cleaned.startsWith('#/history/') ||
    cleaned.startsWith('#/diff/') ||
    cleaned.startsWith('/history/') ||
    cleaned.startsWith('/diff/')
  ) {
    return true;
  }
  if (/^(?:Especial|Special):Diff\//i.test(cleaned)) {
    return true;
  }
  if (/^https?:\/\/.+(?:#\/(?:history|diff)\/|[?&](?:diff|oldid|rev)=)/i.test(cleaned)) {
    return true;
  }
  if (/^(?:\??(?:diff|rev|revis[aã]o|oldid)\s*[:=]\s*)[A-Za-z0-9._-]+/i.test(cleaned)) {
    return true;
  }
  if (/^rev[-_][A-Za-z0-9._-]+$/i.test(cleaned)) {
    return true;
  }
  return false;
}

/**
 * Parses a raw user input (revision ID, hash route, full URL, query syntax, or Especial:Diff link)
 * into a structured DiffLookupCandidate.
 */
export function parseDiffLookupInput(
  rawInput: string,
  fallbackSlug?: string,
  options?: { allowBareToken?: boolean }
): DiffLookupCandidate | null {
  const cleaned = unwrapWikiBrackets(rawInput);
  if (!cleaned) return null;

  // 1. URL / Hash extraction
  const hashOrQuery = extractHashCandidate(cleaned);
  if (hashOrQuery) {
    if (hashOrQuery.startsWith('?')) {
      const params = new URLSearchParams(hashOrQuery.slice(1));
      const diffRevId = (params.get('diff') || params.get('rev') || params.get('oldid') || '').trim();
      const oldRevId = (params.get('old') || params.get('oldid') || '').trim() || undefined;
      if (diffRevId && VALID_REV_TOKEN_REGEX.test(diffRevId)) {
        return {
          kind: 'revId',
          diffRevId,
          oldRevId: oldRevId && oldRevId !== diffRevId && VALID_REV_TOKEN_REGEX.test(oldRevId) ? oldRevId : undefined,
        };
      }
      return null;
    }

    const parsedHash = parseArticleDiffHash(hashOrQuery);
    if (parsedHash?.diffRevId && VALID_REV_TOKEN_REGEX.test(parsedHash.diffRevId)) {
      return {
        kind: 'diffLink',
        slug: parsedHash.slug,
        hasExplicitSlug: true,
        diffRevId: parsedHash.diffRevId,
        oldRevId:
          parsedHash.oldRevId && VALID_REV_TOKEN_REGEX.test(parsedHash.oldRevId)
            ? parsedHash.oldRevId
            : undefined,
      };
    }
    return null;
  }

  // 2. Especial:Diff/... or Special:Diff/...
  if (/^(?:Especial|Special):Diff\//i.test(cleaned)) {
    const match = cleaned.match(/^(?:Especial|Special):Diff\/(.+)$/i);
    if (!match) return null;
    const segments = match[1].split('/').map(s => decodeURIComponent(s).trim()).filter(Boolean);
    if (segments.length === 1) {
      const candidateId = segments[0];
      if (!VALID_REV_TOKEN_REGEX.test(candidateId)) return null;
      return {
        kind: 'diffLink',
        slug: fallbackSlug,
        hasExplicitSlug: false,
        diffRevId: candidateId,
      };
    }
    if (segments.length === 2) {
      const [slug, diffRevId] = segments;
      if (!VALID_REV_TOKEN_REGEX.test(diffRevId)) return null;
      return {
        kind: 'diffLink',
        slug,
        hasExplicitSlug: true,
        diffRevId,
      };
    }
    if (segments.length >= 3) {
      const slug = segments.slice(0, -2).join('/');
      const diffRevId = segments[segments.length - 2];
      const oldRevId = segments[segments.length - 1];
      if (!VALID_REV_TOKEN_REGEX.test(diffRevId)) return null;
      return {
        kind: 'diffLink',
        slug,
        hasExplicitSlug: true,
        diffRevId,
        oldRevId: VALID_REV_TOKEN_REGEX.test(oldRevId) ? oldRevId : undefined,
      };
    }
    return null;
  }

  // 3. Query string or prefixed form: ?diff=rev-2&old=rev-1 | diff:rev-2 | rev:rev-2 | oldid=rev-1
  if (/^(?:\??(?:diff|rev|revis[aã]o|oldid)\s*[:=])/i.test(cleaned)) {
    const normalizedQuery = cleaned
      .replace(/^\?/, '')
      .replace(/^(?:revis[aã]o|rev)\s*[:=]\s*/i, 'diff=')
      .replace(/^(?:diff)\s*[:=]\s*/i, 'diff=')
      .replace(/^(?:oldid)\s*[:=]\s*/i, 'oldid=');

    if (normalizedQuery.includes('=') && !normalizedQuery.includes(' ')) {
      const params = new URLSearchParams(normalizedQuery);
      const diffParam = (params.get('diff') || '').trim();
      const oldParam = (params.get('old') || params.get('oldid') || '').trim();
      const targetRevId = diffParam || oldParam;
      if (targetRevId && VALID_REV_TOKEN_REGEX.test(targetRevId)) {
        return {
          kind: 'revId',
          diffRevId: targetRevId,
          oldRevId:
            diffParam && oldParam && oldParam !== diffParam && VALID_REV_TOKEN_REGEX.test(oldParam)
              ? oldParam
              : undefined,
        };
      }
      return null;
    }

    const prefixMatch = cleaned.match(/^(?:diff|rev|revis[aã]o|oldid)\s*[:=]\s*([^\s&#/?]+)$/i);
    if (prefixMatch && VALID_REV_TOKEN_REGEX.test(prefixMatch[1])) {
      return {
        kind: 'revId',
        diffRevId: prefixMatch[1],
      };
    }
    return null;
  }

  // 4. Bare revision ID token (always allowed for rev-... prefixes; optional for arbitrary tokens)
  const isRevPrefixed = /^rev[-_][A-Za-z0-9._-]+$/i.test(cleaned);
  if (isRevPrefixed || (options?.allowBareToken && VALID_REV_TOKEN_REGEX.test(cleaned))) {
    return {
      kind: 'revId',
      diffRevId: cleaned,
    };
  }

  return null;
}

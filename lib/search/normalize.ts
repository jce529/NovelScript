/** Single source of truth for search term / tag normalization (UI-SPEC 12, mirrors DB 0058 rules). */

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 50;
export const TAG_MAX_LENGTH = 20;
export const SEARCH_TABS = ['all', 'works', 'tags', 'authors'] as const;
export type SearchTab = (typeof SEARCH_TABS)[number];

// JS \s covers Unicode spaces incl. U+3000, NBSP and U+FEFF; U+200B is added to match SQL 0058.
const WHITESPACE_RUN = /[\s\u200B]+/gu;
const TAG_PATTERN = /^[0-9a-z_가-힣ㄱ-ㅎㅏ-ㅣ]{1,20}$/u;

export function normalizeSearchTerm(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let term = raw.trim().replace(WHITESPACE_RUN, ' ');
  if (term.startsWith('#')) term = term.slice(1).trim();
  const chars = Array.from(term);
  if (chars.length > SEARCH_MAX_LENGTH) term = chars.slice(0, SEARCH_MAX_LENGTH).join('').trim();
  return term;
}

export function isSearchableTerm(term: string): boolean {
  return Array.from(term).length >= SEARCH_MIN_LENGTH;
}

/** Returns the normalized tag, or null when it breaks the tag rules. */
export function normalizeTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // Same steps as SQL search_normalize_tag = lower(search_normalize_term(x)), so '# tag' -> 'tag'.
  const tag = normalizeSearchTerm(raw).toLowerCase();
  return TAG_PATTERN.test(tag) ? tag : null;
}

export type ParsedSearchParams =
  | { mode: 'tag'; tag: string | null; page: 1 }
  | { mode: 'query'; status: 'ok' | 'too_short' | 'empty'; q: string; tab: SearchTab; page: number };

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseSearchParams(params: RawParams): ParsedSearchParams {
  const rawTag = first(params.tag);
  if (rawTag !== undefined) return { mode: 'tag', tag: normalizeTag(rawTag), page: 1 };

  const q = normalizeSearchTerm(first(params.q));
  const status = q === '' ? 'empty' : isSearchableTerm(q) ? 'ok' : 'too_short';
  const rawTab = first(params.tab);
  const tab = (SEARCH_TABS as readonly string[]).includes(rawTab ?? '') ? (rawTab as SearchTab) : 'all';
  let page = 1;
  if (tab === 'works') {
    const rawPage = first(params.page);
    if (rawPage !== undefined && /^\d{1,6}$/.test(rawPage)) {
      const n = Number(rawPage);
      if (n >= 1) page = n;
    }
  }
  return { mode: 'query', status, q, tab, page };
}

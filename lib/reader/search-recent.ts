/**
 * Client-safe search entry logic (SEARCH-01, SEARCH-02): recent-search list maintenance,
 * submit planning and the execute → save → navigate order. No React, no server imports.
 */
import { isSearchableTerm, normalizeSearchTerm } from '@/lib/search/normalize';

export const RECENT_SEARCHES_KEY = 'ns.recent-searches';
export const RECENT_SEARCHES_LIMIT = 10;
/** Same-document change signal so multiple SearchEntry instances stay in sync. */
export const RECENT_SEARCHES_EVENT = 'ns:recent-searches';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

const sameTerm = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Newest first, normalized, case-insensitive dedupe, capped at 10. Invalid terms are ignored. */
export function addRecentSearch(list: readonly string[], rawTerm: unknown): string[] {
  const term = normalizeSearchTerm(rawTerm);
  if (!isSearchableTerm(term)) return [...list];
  return [term, ...list.filter((t) => !sameTerm(t, term))].slice(0, RECENT_SEARCHES_LIMIT);
}

export function removeRecentSearch(list: readonly string[], rawTerm: unknown): string[] {
  const term = normalizeSearchTerm(rawTerm);
  return list.filter((t) => !sameTerm(t, term));
}

export function clearRecentSearches(): string[] {
  return [];
}

/** Parses a stored value; anything malformed yields an empty (or cleaned) list. */
export function parseRecentSearches(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: string[] = [];
  for (const item of data) {
    if (typeof item !== 'string') continue;
    const term = normalizeSearchTerm(item);
    if (!isSearchableTerm(term) || out.some((t) => sameTerm(t, term))) continue;
    out.push(term);
    if (out.length >= RECENT_SEARCHES_LIMIT) break;
  }
  return out;
}

/** Storage failures (private mode, disabled storage) silently read as an empty list. */
export function readRecentSearches(storage: ReadableStorage | null | undefined): string[] {
  if (!storage) return [];
  try {
    return parseRecentSearches(storage.getItem(RECENT_SEARCHES_KEY));
  } catch {
    return [];
  }
}

export function writeRecentSearches(
  storage: WritableStorage | null | undefined,
  list: readonly string[],
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, RECENT_SEARCHES_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

/**
 * After removing the item at `removedIndex`, which remaining index should take focus:
 * the next item (now at the same index), else the previous one, else null (= input).
 */
export function focusIndexAfterRemoval(remainingLength: number, removedIndex: number): number | null {
  if (remainingLength <= 0) return null;
  return Math.min(Math.max(removedIndex, 0), remainingLength - 1);
}

export function buildSearchUrl(term: string): string {
  return `/search?q=${encodeURIComponent(term)}`;
}

export type SearchSubmitPlan =
  | { kind: 'empty' }
  | { kind: 'too_short'; term: string; url: string }
  | { kind: 'ok'; term: string };

export function planSearchSubmit(raw: unknown): SearchSubmitPlan {
  const term = normalizeSearchTerm(raw);
  if (term === '') return { kind: 'empty' };
  if (!isSearchableTerm(term)) return { kind: 'too_short', term, url: buildSearchUrl(term) };
  return { kind: 'ok', term };
}

type ExecuteResult = { ok: true; term: string; url: string } | { ok: false; reason: 'empty' | 'too_short' };

export interface RunSearchDeps {
  /** The single logging entry point (executeSearchAction). */
  execute: (term: string) => Promise<ExecuteResult>;
  save: (term: string) => void;
  navigate: (url: string) => void;
}

export type RunSearchOutcome = 'empty' | 'too_short' | 'navigated';

/**
 * Form submit / chip selection. Empty input does nothing (caller keeps focus + panel);
 * 1-character input goes to the guidance state without logging; valid input runs the
 * action once, then saves the recent term, then navigates. Action failure never blocks.
 */
export async function runSearch(raw: unknown, deps: RunSearchDeps): Promise<RunSearchOutcome> {
  const plan = planSearchSubmit(raw);
  if (plan.kind === 'empty') return 'empty';
  if (plan.kind === 'too_short') {
    deps.navigate(plan.url);
    return 'too_short';
  }
  let url = buildSearchUrl(plan.term);
  let term = plan.term;
  try {
    const result = await deps.execute(plan.term);
    if (result.ok) {
      url = result.url;
      term = result.term;
    }
  } catch {
    // Best-effort logging: fall through with the locally built URL.
  }
  deps.save(term);
  deps.navigate(url);
  return 'navigated';
}

function normalizePath(pathname: string | null | undefined): string {
  return (pathname ?? '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

/** Header input value derived from the URL: `/search?q=` fills it; tag filters and other routes clear it. */
export function getSearchInputSyncValue(
  pathname: string | null | undefined,
  searchParams: Pick<URLSearchParams, 'get'> | null | undefined,
): string {
  if (normalizePath(pathname) !== '/search' || !searchParams) return '';
  if (searchParams.get('tag') !== null) return '';
  return normalizeSearchTerm(searchParams.get('q') ?? '');
}

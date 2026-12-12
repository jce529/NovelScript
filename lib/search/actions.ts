'use server';

import { createClient } from '@/lib/supabase/server';
import { isSearchableTerm, normalizeSearchTerm } from './normalize';

export type ExecuteSearchResult =
  | { ok: true; term: string; url: string }
  | { ok: false; reason: 'empty' | 'too_short' };

/**
 * The only path that records a search (form submit, recent chip, suggestion chip).
 * Page loaders never log, so tab changes, reloads and "more" paging are not counted.
 * Logging is best-effort: any failure still returns the search URL. Neither the raw input
 * nor user identity is logged or sent as anything but the normalized term.
 */
export async function executeSearchAction(rawTerm: unknown): Promise<ExecuteSearchResult> {
  const term = normalizeSearchTerm(rawTerm);
  if (term === '') return { ok: false, reason: 'empty' };
  if (!isSearchableTerm(term)) return { ok: false, reason: 'too_short' };

  try {
    const supabase = await createClient();
    await supabase.rpc('record_search_query', { p_term: term });
  } catch {
    // Intentionally swallowed: logging must never block navigation.
  }
  return { ok: true, term, url: `/search?q=${encodeURIComponent(term)}` };
}

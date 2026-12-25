'use server';

import { countMarks } from '@/lib/activity/count-marks';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { isSearchableTerm, normalizeSearchTerm } from './normalize';

export type ExecuteSearchResult =
  | { ok: true; term: string; url: string }
  | { ok: false; reason: 'empty' | 'too_short' };

/**
 * The only path that records a search (form submit, recent chip, suggestion chip).
 * Page loaders never log, so tab changes, reloads and "more" paging are not counted.
 * Logging is best-effort: any failure still returns the search URL. The raw input is never logged.
 * A-07: one person counts once per term per 7 days. The RPC (0075) is service_role only and gets
 * the normalized term plus HMAC identifiers, never the IP, browser string or user id.
 */
export async function executeSearchAction(rawTerm: unknown): Promise<ExecuteSearchResult> {
  const term = normalizeSearchTerm(rawTerm);
  if (term === '') return { ok: false, reason: 'empty' };
  if (!isSearchableTerm(term)) return { ok: false, reason: 'too_short' };

  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const marks = await countMarks(data?.claims.sub ?? null);
    await createAdminClient().rpc('record_search_query', {
      p_term: term, p_visitor: marks.visitor, p_network: marks.network,
    });
  } catch {
    // Intentionally swallowed: logging must never block navigation.
  }
  return { ok: true, term, url: `/search?q=${encodeURIComponent(term)}` };
}

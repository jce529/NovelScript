import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * 31-02/31-03 (T-31-06·T-31-08): every economy / earnings GET re-checks the session and the writer role on
 * its own (route handlers are not covered by app/studio/layout.tsx). The owner id always comes from
 * auth.getUser(), never from the request. Failures carry no detail.
 */
export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: NO_STORE });
}

export async function requireWriter(supabase: SupabaseClient): Promise<{ userId: string } | { response: Response }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: jsonError('authentication_required', 401) };
  const { data: profile, error } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (error) return { response: jsonError('unavailable', 503) };
  if (profile?.role !== 'writer') return { response: jsonError('forbidden', 403) };
  return { userId: user.id };
}

/** Rejects unknown query keys / repeated keys so only whitelisted parameters reach the loaders. */
export function onlyParams(url: URL, allowed: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key) || seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

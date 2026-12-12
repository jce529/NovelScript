'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { withAdminAction } from '@/lib/admin/auth';
import {
  isValidSlots,
  mapFeaturedRows,
  normalizeHiddenTerm,
  normalizeOperationTerm,
  validateFeaturedTerm,
  type FeaturedTermProblem,
} from '@/lib/admin/search-operations';
import type { AdminResult } from '@/lib/admin/types';

/**
 * 검색어 운영 Server Actions (SEARCH-02, D-04/D-05). Each export is a public POST endpoint:
 * withAdminAction re-reads the session and current admin_users membership before any input
 * is looked at, then exactly one 0058 RPC runs. The RPCs re-check admin, slot range,
 * duplicates and ordering atomically; raw DB messages never leave the server.
 *
 * Failure shape: `validation_failed` + fieldErrors.slots|term|direction|hidden
 * (`range` | FeaturedTermProblem | `invalid`), `stale_target` when the term vanished
 * (another administrator), `not_found` when denied, `unavailable` otherwise.
 */

type Failure = { ok: false; error: 'validation_failed'; fieldErrors: Record<string, string> };
const invalid = (field: string, problem: string): Failure => ({
  ok: false,
  error: 'validation_failed',
  fieldErrors: { [field]: problem },
});

const RPC_ERRORS: [string, (field: string) => AdminResult<never>][] = [
  ['admin_required', () => ({ ok: false, error: 'not_found' })],
  ['invalid_slots', () => invalid('slots', 'range')],
  ['duplicate_term', () => invalid('term', 'duplicate' satisfies FeaturedTermProblem)],
  ['too_many_terms', () => invalid('term', 'limit' satisfies FeaturedTermProblem)],
  ['invalid_term', () => invalid('term', 'length' satisfies FeaturedTermProblem)],
  ['invalid_direction', () => invalid('direction', 'invalid')],
  ['term_not_found', () => ({ ok: false, error: 'stale_target' })],
];

async function callRpc<T>(
  admin: SupabaseClient,
  fn: string,
  args: Record<string, unknown>,
  map: (data: unknown) => T | null,
): Promise<AdminResult<T>> {
  try {
    const { data, error } = await admin.rpc(fn, args);
    if (error) {
      const message = (error as { message?: string }).message ?? '';
      for (const [needle, toResult] of RPC_ERRORS) if (message.includes(needle)) return toResult(fn);
      return { ok: false, error: 'unavailable' };
    }
    const mapped = map(data);
    return mapped === null ? { ok: false, error: 'unavailable' } : { ok: true, data: mapped };
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

function done<T>(result: AdminResult<T>): AdminResult<T> {
  if (result.ok) revalidatePath('/admin/search');
  return result;
}

const toTerms = (data: unknown) => {
  const terms = mapFeaturedRows(data);
  return terms ? { terms } : null;
};

/** `비율 저장`: featured k of 5 (popular gets 5 - k). Saved only on the button. */
export async function saveSearchFeaturedSlotsAction(
  slots: number,
): Promise<AdminResult<{ featuredSlots: number }>> {
  return done(
    await withAdminAction(async ({ admin }) => {
      if (!isValidSlots(slots)) return invalid('slots', 'range');
      return callRpc(admin, 'save_search_featured_slots', { p_slots: slots }, (data) =>
        isValidSlots(data) ? { featuredSlots: data } : null,
      );
    }),
  );
}

/** Adds a featured term at the end; returns the full ordered list. */
export async function addSearchFeaturedTermAction(term: string): Promise<AdminResult<{ terms: string[] }>> {
  return done(
    await withAdminAction(async ({ admin }) => {
      const checked = validateFeaturedTerm(term);
      if (!checked.ok) return invalid('term', checked.problem);
      return callRpc(admin, 'add_search_featured_term', { p_term: checked.term }, toTerms);
    }),
  );
}

/** Swaps a featured term with its neighbour inside one DB transaction. */
export async function moveSearchFeaturedTermAction(
  term: string,
  direction: 'up' | 'down',
): Promise<AdminResult<{ terms: string[] }>> {
  return done(
    await withAdminAction(async ({ admin }) => {
      if (direction !== 'up' && direction !== 'down') return invalid('direction', 'invalid');
      const normalized = typeof term === 'string' ? normalizeOperationTerm(term) : '';
      if (!normalized) return invalid('term', 'length');
      return callRpc(
        admin,
        'move_search_featured_term',
        { p_term: normalized, p_direction: direction },
        toTerms,
      );
    }),
  );
}

/** Deletes a featured term (no confirmation, can be re-added any time). */
export async function deleteSearchFeaturedTermAction(term: string): Promise<AdminResult<{ terms: string[] }>> {
  return done(
    await withAdminAction(async ({ admin }) => {
      const normalized = typeof term === 'string' ? normalizeOperationTerm(term) : '';
      if (!normalized) return invalid('term', 'length');
      return callRpc(admin, 'delete_search_featured_term', { p_term: normalized }, toTerms);
    }),
  );
}

/** D-05 `추천에서 숨기기` / `숨김 해제`: hidden terms leave the popular list immediately. */
export async function setSearchTermHiddenAction(
  term: string,
  hidden: boolean,
): Promise<AdminResult<{ term: string; hidden: boolean }>> {
  return done(
    await withAdminAction(async ({ admin }) => {
      if (typeof hidden !== 'boolean') return invalid('hidden', 'invalid');
      const normalized = normalizeHiddenTerm(term);
      if (!normalized) return invalid('term', 'length');
      return callRpc(admin, 'set_search_term_hidden', { p_term: normalized, p_hidden: hidden }, (data) =>
        typeof data === 'boolean' ? { term: normalized, hidden: data } : null,
      );
    }),
  );
}

'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { checkWriteAccess, writeDenial, type WriteDenialCode } from '@/lib/auth/write-access';
import { getWork } from '@/lib/works/actions';
import { normalizeTag } from '@/lib/search/normalize';

const WORK_TAGS_MAX = 10;

export type ReplaceWorkTagsErrorCode =
  | WriteDenialCode
  | 'unauthenticated'
  | 'invalid_input'
  | 'invalid_tag'
  | 'too_many_tags'
  | 'forbidden'
  | 'save_failed';

export type ReplaceWorkTagsResult =
  | { ok: true; tags: string[] }
  | { ok: false; code: ReplaceWorkTagsErrorCode; error: string };

const SAVE_ERROR_MESSAGE = '태그를 저장하지 못했어요. 다시 시도해 주세요.';

/** Normalizes, de-duplicates (order kept). Returns an error code when any entry breaks the rules. */
function prepareWorkTags(
  raw: unknown,
): { ok: true; tags: string[] } | { ok: false; code: 'invalid_input' | 'invalid_tag' | 'too_many_tags' } {
  if (!Array.isArray(raw)) return { ok: false, code: 'invalid_input' };
  const tags: string[] = [];
  for (const item of raw) {
    const tag = normalizeTag(item);
    if (tag === null) return { ok: false, code: 'invalid_tag' };
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > WORK_TAGS_MAX) return { ok: false, code: 'too_many_tags' };
  return { ok: true, tags };
}

function revalidateTagPaths(workId: string): void {
  for (const path of [`/studio/${workId}/settings`, `/studio/${workId}`, `/works/${workId}`, '/search']) {
    try {
      revalidatePath(path);
    } catch {
      // Revalidation failures do not undo the committed tag replacement.
    }
  }
}

/** Domain helper: owner check + validation + atomic replace via `replace_work_tags` RPC (27-01). */
export async function replaceWorkTags(
  supabase: SupabaseClient,
  input: { ownerId: string; workId: string; tags: unknown },
): Promise<ReplaceWorkTagsResult> {
  const workId = typeof input.workId === 'string' ? input.workId.trim() : '';
  const ownerId = typeof input.ownerId === 'string' ? input.ownerId.trim() : '';
  if (!ownerId) return { ok: false, code: 'unauthenticated', error: SAVE_ERROR_MESSAGE };
  if (!workId) return { ok: false, code: 'invalid_input', error: SAVE_ERROR_MESSAGE };

  const prepared = prepareWorkTags(input.tags);
  if (!prepared.ok) return { ok: false, code: prepared.code, error: SAVE_ERROR_MESSAGE };

  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);

  const ownedWork = await getWork(supabase, { ownerId, workId });
  if (!ownedWork || (ownedWork.owner_id && ownedWork.owner_id !== ownerId)) {
    return { ok: false, code: 'forbidden', error: SAVE_ERROR_MESSAGE };
  }

  let data: unknown;
  try {
    const response = await supabase.rpc('replace_work_tags', {
      p_work_id: workId,
      p_tags: prepared.tags,
    });
    if (response.error) return { ok: false, code: 'save_failed', error: SAVE_ERROR_MESSAGE };
    data = response.data;
  } catch {
    return { ok: false, code: 'save_failed', error: SAVE_ERROR_MESSAGE };
  }

  const saved = Array.isArray(data) ? data.filter((t): t is string => typeof t === 'string') : prepared.tags;
  revalidateTagPaths(workId);
  return { ok: true, tags: saved };
}

/** Server Action. Never trusts a client ownerId; always uses the server session user. */
export async function updateWorkTagsAction(
  workId: string,
  tags: unknown,
): Promise<ReplaceWorkTagsResult> {
  let supabase: SupabaseClient;
  let sessionUserId: string | undefined;
  try {
    supabase = (await createClient()) as unknown as SupabaseClient;
    const { data, error } = await supabase.auth.getUser();
    sessionUserId = error ? undefined : data?.user?.id;
  } catch {
    return { ok: false, code: 'save_failed', error: SAVE_ERROR_MESSAGE };
  }
  if (!sessionUserId) return { ok: false, code: 'unauthenticated', error: SAVE_ERROR_MESSAGE };
  return replaceWorkTags(supabase, { ownerId: sessionUserId, workId, tags });
}

'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/uuid';
import {
  deleteChapter, deleteWork, getWorkDeleteSummary, restoreChapter, restoreWork, type TrashResult,
} from '@/lib/works/trash';
import type { WorkDeleteSummary } from '@/lib/works/trash-view';
import { revalidateWorkSurfaces } from '@/lib/works/revalidate';

async function asWriter(
  workId: string, id: string, run: (supabase: SupabaseClient, ownerId: string) => Promise<TrashResult>,
): Promise<TrashResult> {
  if (!isUuid(workId) || !isUuid(id)) return { ok: false, error: '요청을 처리하지 못했어요.' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: '로그인이 필요해요.' };
  const result = await run(supabase, user.id);
  if (result.ok) revalidateWorkSurfaces(workId);
  return result;
}

export async function deleteWorkAction(workId: string) {
  return asWriter(workId, workId, (supabase, ownerId) => deleteWork(supabase, { ownerId, workId }));
}

export async function restoreWorkAction(workId: string) {
  return asWriter(workId, workId, (supabase, ownerId) => restoreWork(supabase, { ownerId, workId }));
}

export async function deleteChapterAction(workId: string, chapterId: string) {
  return asWriter(workId, chapterId, (supabase, ownerId) => deleteChapter(supabase, { ownerId, chapterId }));
}

export async function restoreChapterAction(workId: string, chapterId: string) {
  return asWriter(workId, chapterId, (supabase, ownerId) => restoreChapter(supabase, { ownerId, chapterId }));
}

/** 본인 작품만 답한다(0082). 확인하지 못하면 null. */
export async function getWorkDeleteSummaryAction(workId: string): Promise<WorkDeleteSummary | null> {
  if (!isUuid(workId)) return null;
  try {
    return await getWorkDeleteSummary(await createClient(), workId);
  } catch {
    return null;
  }
}

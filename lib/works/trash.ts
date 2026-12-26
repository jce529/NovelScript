import type { SupabaseClient } from '@supabase/supabase-js';
import { checkWriteAccess, writeDenial, type WriteDenialCode } from '@/lib/auth/write-access';
import { dbFailure, logDbError, type DbErrorLike } from '@/lib/errors/db-failure';
import type { TrashItem, WorkDeleteSummary } from './trash-view';

/** A-16 작품·회차 삭제와 휴지통. 소유 확인·30일 제한·비공개 복귀는 0082의 함수가 한 트랜잭션에서 한다. */
export type TrashResult = { ok: true } | { ok: false; error: string; code?: WriteDenialCode };

const ERRORS: [string, string][] = [
  ['world_branch_has_children', '이 작품에서 갈라져 나온 작품이 있어서 삭제할 수 없어요. 갈라진 작품을 먼저 삭제해 주세요.'],
  ['trash_expired', '30일이 지나서 되살릴 수 없어요.'],
  ['trash_parent_deleted', '이 작품이 갈라져 나온 작품도 휴지통에 있어요. 그 작품을 먼저 되살려 주세요.'],
  ['trash_not_found', '휴지통에서 찾을 수 없어요. 새로고침한 뒤 다시 확인해 주세요.'],
  ['work_not_found', '작품을 찾을 수 없어요.'],
  ['chapter_not_found', '회차를 찾을 수 없어요.'],
];
const DELETE_FAILED = '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.';
const RESTORE_FAILED = '되살리지 못했어요. 잠시 후 다시 시도해 주세요.';

function errorMessage(error: DbErrorLike, fallback: string): string {
  return ERRORS.find(([code]) => error.message?.includes(code))?.[1] ?? fallback;
}

async function run(
  supabase: SupabaseClient, ownerId: string, fn: string, args: Record<string, string>, fallback: string,
): Promise<TrashResult> {
  const access = await checkWriteAccess(supabase, ownerId);
  if (!access.ok) return writeDenial(access);
  const { error } = await supabase.rpc(fn, args);
  return error ? dbFailure(`works/${fn}`, error, errorMessage(error, fallback)) : { ok: true };
}

type WorkInput = { ownerId: string; workId: string };
type ChapterInput = { ownerId: string; chapterId: string };

export const deleteWork = (supabase: SupabaseClient, { ownerId, workId }: WorkInput) =>
  run(supabase, ownerId, 'delete_work', { p_work_id: workId }, DELETE_FAILED);
export const restoreWork = (supabase: SupabaseClient, { ownerId, workId }: WorkInput) =>
  run(supabase, ownerId, 'restore_work', { p_work_id: workId }, RESTORE_FAILED);
export const deleteChapter = (supabase: SupabaseClient, { ownerId, chapterId }: ChapterInput) =>
  run(supabase, ownerId, 'delete_chapter', { p_chapter_id: chapterId }, DELETE_FAILED);
export const restoreChapter = (supabase: SupabaseClient, { ownerId, chapterId }: ChapterInput) =>
  run(supabase, ownerId, 'restore_chapter', { p_chapter_id: chapterId }, RESTORE_FAILED);

/** 확인하지 못하면 null. 화면은 0명으로 단정하지 않고 일반 문구를 보여 준다. */
export async function getWorkDeleteSummary(supabase: SupabaseClient, workId: string): Promise<WorkDeleteSummary | null> {
  const { data, error } = await supabase.rpc('work_delete_summary', { p_work_id: workId });
  if (error) logDbError('works/delete-summary', error);
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return null;
  return { chapterCount: row.chapter_count, holderCount: row.holder_count, hasChildBranches: row.has_child_branches === true };
}

interface TrashRow {
  kind: 'work' | 'chapter'; work_id: string; chapter_id: string | null; work_title: string;
  chapter_title: string | null; chapter_count: number | null; deleted_at: string; days_left: number;
}

export async function listTrash(supabase: SupabaseClient): Promise<TrashItem[]> {
  const { data, error } = await supabase.rpc('list_trash');
  if (error) {
    logDbError('works/list-trash', error);
    throw new Error('trash_unavailable');
  }
  return ((data ?? []) as TrashRow[]).map((row) => ({
    kind: row.kind, workId: row.work_id, chapterId: row.chapter_id, workTitle: row.work_title,
    chapterTitle: row.chapter_title, chapterCount: row.chapter_count ?? 0, deletedAt: row.deleted_at, daysLeft: row.days_left,
  }));
}

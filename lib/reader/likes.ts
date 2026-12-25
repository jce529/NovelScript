import type { SupabaseClient } from '@supabase/supabase-js';
import type { ToggleDenial } from '../auth/write-access';
import { toggleRow } from './toggle';

/** D-08: toggleable, login-gated. Atomic via DB RPC (BUG-02). */
export async function toggleLike(
  supabase: SupabaseClient,
  { workId, userId }: { workId: string; userId: string }
): Promise<{ liked?: boolean; denied?: ToggleDenial; error?: string }> {
  const { state, denied, error } = await toggleRow(supabase, 'work_likes', { workId, userId }, '좋아요를 반영하지 못했어요.');
  return { ...(state === undefined ? {} : { liked: state }), ...(denied ? { denied } : {}), ...(error ? { error } : {}) };
}

export async function getLikeState(
  supabase: SupabaseClient,
  { workId, userId }: { workId: string; userId: string }
): Promise<boolean> {
  const { data } = await supabase
    .from('work_likes').select('work_id').eq('work_id', workId).eq('user_id', userId).maybeSingle();
  return Boolean(data);
}

export async function getLikeCount(
  supabase: SupabaseClient,
  { workId }: { workId: string }
): Promise<number> {
  const { counts } = await fetchLikeCounts(supabase, [workId]);
  return counts.get(workId) ?? 0;
}

/**
 * 0076 (A-08): work_likes 행은 본인 것만 읽을 수 있어, 공개 개수는 집계 RPC로만 가져온다.
 * 한 번에 최대 500개 작품. 좋아요가 없는 작품은 결과에 없다.
 */
export async function fetchLikeCounts(
  supabase: SupabaseClient,
  workIds: string[]
): Promise<{ counts: Map<string, number>; error?: string }> {
  const { data, error } = await supabase.rpc('get_work_like_counts', { p_work_ids: workIds });
  if (error) return { counts: new Map(), error: error.message };
  const rows = (data ?? []) as { work_id: string; like_count: number | string }[];
  return { counts: new Map(rows.map((row) => [row.work_id, Number(row.like_count)])) };
}

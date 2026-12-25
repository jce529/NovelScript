import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getAuthorProfile, getAuthorStats } from '@/lib/author/queries';

/** 레이아웃과 제목이 같은 요청 안에서 한 번만 조회하도록 묶는다. */
export const loadPublicProfile = cache(async (authorId: string) => getAuthorProfile(await createClient(), authorId));

/**
 * 공개할 작가 페이지가 없는 것이 확실할 때만 true다(잘못된 ID, 없는 작가, 공개 작품 0개).
 * 조회에 실패하면 false를 돌려줘서 화면이 "다시 시도" 안내를 보여 주게 한다.
 */
export async function isAuthorMissing(authorId: string): Promise<boolean> {
  const [profile, stats] = await Promise.all([
    loadPublicProfile(authorId),
    createClient().then((supabase) => getAuthorStats(supabase, authorId)),
  ]);
  if (!profile.ok) return profile.code === 'not_found';
  return stats.ok ? stats.stats.workCount === 0 : stats.code === 'not_found';
}

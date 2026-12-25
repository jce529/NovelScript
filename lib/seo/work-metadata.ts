import type { Metadata } from 'next';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getPublicWork, type PublicWork } from '@/lib/works/actions';
import { isUuid } from '@/lib/uuid';
import { publicPageMetadata, toDescription } from './site';

/** 비공개·삭제·블라인드·없는 작품은 모두 같은 값이라 어느 쪽인지 알 수 없다. */
const HIDDEN: Metadata = { title: '작품', robots: { index: false, follow: false } };
/** 조회 장애. 멀쩡한 작품이 검색에서 빠지지 않게 noindex를 붙이지 않는다. */
const UNKNOWN: Metadata = { title: '작품' };

async function loadVisibleWork(supabase: SupabaseClient, workId: string): Promise<PublicWork | null> {
  const work = await getPublicWork(supabase, { workId });
  return work && !work.blinded ? work : null;
}

/** `supabase`는 반드시 createPublicClient()여야 한다. */
export async function buildWorkMetadata(supabase: SupabaseClient, workId: string): Promise<Metadata> {
  if (!isUuid(workId)) return HIDDEN;
  try {
    const work = await loadVisibleWork(supabase, workId);
    if (!work) return HIDDEN;
    return publicPageMetadata({
      path: `/works/${workId}`,
      title: work.title,
      description: toDescription(work.synopsis, `NovelScript에서 ‘${work.title}’ 작품을 읽어 보세요.`),
    });
  } catch {
    return UNKNOWN;
  }
}

/** 설명에는 작품 소개만 쓴다. 무료 회차라도 본문은 조회하지 않아 유료 본문이 섞일 길이 없다. */
export async function buildChapterMetadata(
  supabase: SupabaseClient,
  { workId, chapterId }: { workId: string; chapterId: string },
): Promise<Metadata> {
  if (!isUuid(workId) || !isUuid(chapterId)) return HIDDEN;
  try {
    const [work, { data: chapter, error }] = await Promise.all([
      loadVisibleWork(supabase, workId),
      supabase
        .from('chapters')
        .select('title, admin_blinded')
        .eq('id', chapterId)
        .eq('work_id', workId)
        .eq('is_published', true)
        .is('deleted_at', null)
        .maybeSingle(),
    ]);
    if (error) return UNKNOWN;
    if (!work || !chapter || chapter.admin_blinded) return HIDDEN;
    return publicPageMetadata({
      path: `/works/${workId}/chapters/${chapterId}`,
      title: `${chapter.title} - ${work.title}`,
      description: toDescription(work.synopsis, `NovelScript에서 ‘${work.title}’ 작품을 읽어 보세요.`),
      openGraph: { type: 'article' },
    });
  } catch {
    return UNKNOWN;
  }
}

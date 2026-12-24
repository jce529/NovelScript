import type { SupabaseClient } from '@supabase/supabase-js';

/** 06 BUG-02: 작가가 발행을 취소하거나 삭제했지만 로그인한 독자가 소장해 계속 볼 수 있는 회차(0072).
 * 메타데이터만 담는다. DB가 세션으로 소장권을 확인하므로 비로그인·비구매자는 항상 빈 목록이다. */
export interface RetainedChapter {
  workId: string;
  workTitle: string;
  coverImageUrl: string | null;
  /** 작품 자체가 독자에게 공개되지 않는다(발행 회차 없음 또는 작품 삭제). */
  workHidden: boolean;
  workBlinded: boolean;
  chapterId: string;
  title: string;
  orderIndex: number;
  priceTier: number | null;
  viewCount: number;
  /** 관리자 블라인드(작품 또는 회차). 소장권보다 우선해 본문을 볼 수 없다. */
  blinded: boolean;
  blindReason: string | null;
}

interface RetainedRow {
  work_id: string;
  work_title: string;
  cover_image_url: string | null;
  work_hidden: boolean;
  work_blinded: boolean;
  chapter_id: string;
  title: string;
  order_index: number;
  price_tier: number | null;
  view_count: number;
  blinded: boolean;
  blind_reason: string | null;
}

export async function listRetainedChapters(
  supabase: SupabaseClient,
  { workId, chapterId }: { workId?: string; chapterId?: string } = {},
): Promise<RetainedChapter[]> {
  const { data, error } = await supabase.rpc('list_retained_chapters', {
    p_work_id: workId ?? null, p_chapter_id: chapterId ?? null,
  });
  if (error) {
    // 0072가 아직 적용되지 않은 DB에서는 이전 동작(비공개 소장 회차 없음)을 유지한다.
    if (error.code === 'PGRST202') return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as RetainedRow[]).map((row) => ({
    workId: row.work_id, workTitle: row.work_title, coverImageUrl: row.cover_image_url ?? null,
    workHidden: row.work_hidden === true, workBlinded: row.work_blinded === true,
    chapterId: row.chapter_id, title: row.title, orderIndex: row.order_index,
    priceTier: row.price_tier, viewCount: Number(row.view_count ?? 0),
    blinded: row.blinded === true, blindReason: row.blinded === true ? row.blind_reason ?? null : null,
  }));
}

export const RETAINED_CHAPTER_NOTICE = '작가가 공개를 중단한 회차예요. 소장한 독자만 볼 수 있고, 댓글은 이용할 수 없어요.';
export const RETAINED_WORK_TITLE = '작가가 공개를 중단한 작품이에요';
export const RETAINED_WORK_NOTE = '소장한 회차는 계속 볼 수 있어요.';

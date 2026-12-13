import type { SupabaseClient } from '@supabase/supabase-js';
import { LIBRARY_PAGE_SIZE, normalizeLibraryPage } from './library-favorites';

/** D-05·D-06·D-08: 내서재 이어 읽기 탭 조회. 숨김(hidden_at)은 페이지 제한 전에 제외한다. */
export interface LibraryReadingItem {
  workId: string;
  title: string;
  coverImageUrl: string | null;
  chapterId: string;
  /** 마지막으로 읽은 회차 순번(order_index + 1). 재번호화하지 않는다. */
  chapterNumber: number;
  /** 블라인드·미발행을 제외한 공개 회차 수. unavailable이면 표시하지 않는다. */
  totalChapters: number | null;
  /** 0~100. unavailable이면 null(진도 바 숨김). */
  progressPercent: number | null;
  /** 마지막 회차까지 읽음(진도 100%). */
  completed: boolean;
  /** 마지막 읽은 회차가 블라인드·비공개 → `볼 수 없음`. */
  unavailable: boolean;
  /** 읽을 수 있을 때만 `/works/{workId}/chapters/{chapterId}`, 아니면 null. */
  readHref: string | null;
  updatedAt: string;
}

export interface LibraryReadingPage {
  items: LibraryReadingItem[];
  total: number;
  page: number;
  hasMore: boolean;
}

interface ProgressRow {
  work_id: string;
  chapter_id: string;
  updated_at: string;
  works: { title: string; cover_image_url: string | null } | null;
}
interface ChapterRow { id: string; work_id: string; order_index: number }

export async function listLibraryReading(
  supabase: SupabaseClient,
  { userId, page }: { userId: string; page?: string | number | null }
): Promise<LibraryReadingPage> {
  const pageNo = normalizeLibraryPage(page);
  const end = pageNo * LIBRARY_PAGE_SIZE;

  const { data, error, count } = await supabase
    .from('reading_progress')
    .select('work_id, chapter_id, updated_at, works!inner(title, cover_image_url, admin_blinded, deleted_at)', { count: 'exact' })
    .eq('user_id', userId)
    .is('hidden_at', null)
    .eq('works.admin_blinded', false)
    .is('works.deleted_at', null)
    .order('updated_at', { ascending: false })
    .order('work_id', { ascending: true })
    .limit(end);
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as ProgressRow[];
  const total = count ?? rows.length;
  if (rows.length === 0) return { items: [], total, page: pageNo, hasMore: false };

  const workIds = [...new Set(rows.map((r) => r.work_id))];
  const chapterIds = [...new Set(rows.map((r) => r.chapter_id))];

  const [publicRes, readRes] = await Promise.all([
    supabase
      .from('chapters')
      .select('id, work_id, order_index')
      .in('work_id', workIds)
      .eq('is_published', true)
      .eq('admin_blinded', false)
      .is('deleted_at', null),
    // 마지막 읽은 회차는 비공개·블라인드일 수 있어 순번만 따로 조회한다.
    supabase.from('chapters').select('id, work_id, order_index').in('id', chapterIds),
  ]);
  if (publicRes.error) throw new Error(publicRes.error.message);
  if (readRes.error) throw new Error(readRes.error.message);

  const publicIds = new Set<string>();
  const publicCount = new Map<string, number>();
  for (const c of (publicRes.data ?? []) as ChapterRow[]) {
    publicIds.add(c.id);
    publicCount.set(c.work_id, (publicCount.get(c.work_id) ?? 0) + 1);
  }
  const readOrder = new Map<string, number>();
  for (const c of (readRes.data ?? []) as ChapterRow[]) readOrder.set(c.id, c.order_index);

  const items: LibraryReadingItem[] = rows.map((row) => {
    const chapterNumber = (readOrder.get(row.chapter_id) ?? 0) + 1;
    const readable = publicIds.has(row.chapter_id);
    const totalChapters = publicCount.get(row.work_id) ?? 0;
    const percent = readable && totalChapters > 0
      ? Math.max(0, Math.min(100, Math.round((chapterNumber / totalChapters) * 100)))
      : null;
    return {
      workId: row.work_id,
      title: row.works?.title ?? '',
      coverImageUrl: row.works?.cover_image_url ?? null,
      chapterId: row.chapter_id,
      chapterNumber,
      totalChapters: readable ? totalChapters : null,
      progressPercent: percent,
      completed: percent === 100,
      unavailable: !readable,
      readHref: readable ? `/works/${row.work_id}/chapters/${row.chapter_id}` : null,
      updatedAt: row.updated_at,
    };
  });

  return { items, total, page: pageNo, hasMore: total > end };
}

/** D-06: X 숨기기 / 실행 취소. 진도·완독 기록은 건드리지 않는다(0061 RPC). 행이 없으면 false. */
export async function setLibraryReadingHidden(
  supabase: SupabaseClient,
  { workId, hidden }: { workId: string; hidden: boolean }
): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_reading_progress_hidden', {
    p_work_id: workId,
    p_hidden: hidden,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

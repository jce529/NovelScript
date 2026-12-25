import type { SupabaseClient } from '@supabase/supabase-js';

/** D-08: 한 번에 24개, 더보기 누적 페이지. */
export const LIBRARY_PAGE_SIZE = 24;

export type FavoriteSort = 'updated' | 'added' | 'title';

/** D-04: 알 수 없는 값은 기본값(최근 업데이트순)으로 정규화한다. */
export function normalizeFavoriteSort(value: string | null | undefined): FavoriteSort {
  return value === 'added' || value === 'title' || value === 'updated' ? value : 'updated';
}

export function normalizeLibraryPage(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : Number.parseInt(value ?? '', 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export interface LibraryFavoriteItem {
  workId: string;
  title: string;
  coverImageUrl: string | null;
  genre?: string | null;
  addedAt: string;
  /** 독자에게 보이는(공개·블라인드 아님) 회차 수. */
  publicChapterCount: number;
  /** 마지막 공개 회차 시각. 공개 회차가 없으면 null. */
  lastPublishedAt: string | null;
  /** D-03: 호출측이 계산해 행 UI에는 boolean만 넘긴다. */
  newChapter: boolean;
  hasProgress: boolean;
  /** 이어 읽기(마지막 읽은 공개 회차) 또는 첫 공개 회차 URL. 공개 회차가 없으면 작품 상세. */
  readHref: string;
}

export interface LibraryFavoritesPage {
  items: LibraryFavoriteItem[];
  total: number;
  page: number;
  hasMore: boolean;
}

interface BookmarkRow { work_id: string; created_at: string }
interface WorkRow { id: string; title: string; cover_image_url: string | null; genre?: string | null }
interface ChapterRow { id: string; work_id: string; order_index: number; published_at: string | null }
interface ProgressRow { work_id: string; chapter_id: string }

function ts(value: string | null): number {
  return value ? new Date(value).getTime() : Number.NEGATIVE_INFINITY;
}

export async function listLibraryFavorites(
  supabase: SupabaseClient,
  { userId, sort, page }: { userId: string; sort?: string | null; page?: string | number | null }
): Promise<LibraryFavoritesPage> {
  const sortKey = normalizeFavoriteSort(sort);
  const pageNo = normalizeLibraryPage(page);

  const { data: bookmarkData, error: bookmarkError } = await supabase
    .from('work_bookmarks').select('work_id, created_at').eq('user_id', userId);
  if (bookmarkError) throw new Error(bookmarkError.message);
  const bookmarks = (bookmarkData ?? []) as BookmarkRow[];
  if (bookmarks.length === 0) return { items: [], total: 0, page: pageNo, hasMore: false };
  const workIds = bookmarks.map((b) => b.work_id);

  const [worksRes, chaptersRes, progressRes] = await Promise.all([
    supabase.from('works').select('id, title, cover_image_url, genre')
      .in('id', workIds).eq('admin_blinded', false).is('deleted_at', null),
    supabase.from('chapters').select('id, work_id, order_index, published_at')
      .in('work_id', workIds).eq('is_published', true).eq('admin_blinded', false).is('deleted_at', null),
    supabase.from('reading_progress').select('work_id, chapter_id').eq('user_id', userId).in('work_id', workIds),
  ]);
  for (const res of [worksRes, chaptersRes, progressRes]) if (res.error) throw new Error(res.error.message);

  const works = new Map(((worksRes.data ?? []) as WorkRow[]).map((w) => [w.id, w]));
  const chaptersByWork = new Map<string, ChapterRow[]>();
  for (const c of (chaptersRes.data ?? []) as ChapterRow[]) {
    const list = chaptersByWork.get(c.work_id) ?? [];
    list.push(c);
    chaptersByWork.set(c.work_id, list);
  }
  const progressByWork = new Map(((progressRes.data ?? []) as ProgressRow[]).map((p) => [p.work_id, p.chapter_id]));

  // 마지막 읽은 회차는 비공개·블라인드일 수 있어 순번만 따로 조회한다(D-03 비교용).
  const progressChapterIds = [...progressByWork.values()];
  const readOrder = new Map<string, number>();
  if (progressChapterIds.length > 0) {
    const { data, error } = await supabase.from('chapters').select('id, order_index').in('id', progressChapterIds);
    if (error) throw new Error(error.message);
    for (const c of (data ?? []) as { id: string; order_index: number }[]) readOrder.set(c.id, c.order_index);
  }

  const all: LibraryFavoriteItem[] = [];
  for (const b of bookmarks) {
    const work = works.get(b.work_id);
    if (!work) continue;
    const chapters = [...(chaptersByWork.get(b.work_id) ?? [])].sort((x, y) => x.order_index - y.order_index);
    const progressChapterId = progressByWork.get(b.work_id);
    const lastReadOrder = progressChapterId !== undefined ? readOrder.get(progressChapterId) : undefined;
    const hasProgress = lastReadOrder !== undefined;

    const newChapter = hasProgress
      ? chapters.some((c) => c.order_index > (lastReadOrder as number))
      : chapters.some((c) => c.published_at !== null && ts(c.published_at) > ts(b.created_at));

    const published = chapters.map((c) => c.published_at).filter((v): v is string => v !== null);
    const lastPublishedAt = published.length
      ? published.reduce((a, c) => (ts(c) > ts(a) ? c : a))
      : null;

    const resume = progressChapterId ? chapters.find((c) => c.id === progressChapterId) : undefined;
    const target = resume ?? chapters[0];
    all.push({
      workId: work.id,
      title: work.title,
      coverImageUrl: work.cover_image_url ?? null,
      genre: work.genre ?? null,
      addedAt: b.created_at,
      publicChapterCount: chapters.length,
      lastPublishedAt,
      newChapter,
      hasProgress,
      readHref: target ? `/works/${work.id}/chapters/${target.id}` : `/works/${work.id}`,
    });
  }

  all.sort((a, b) => {
    if (sortKey === 'title') {
      const c = a.title.localeCompare(b.title, 'ko');
      return c !== 0 ? c : a.workId.localeCompare(b.workId);
    }
    if (sortKey === 'added') {
      return ts(b.addedAt) - ts(a.addedAt) || a.workId.localeCompare(b.workId);
    }
    // updated: 공개 회차 없는 작품은 뒤로, 그 안에서는 추가 시각 최신순 → id.
    const au = a.lastPublishedAt === null ? 1 : 0;
    const bu = b.lastPublishedAt === null ? 1 : 0;
    if (au !== bu) return au - bu;
    if (a.lastPublishedAt !== null && b.lastPublishedAt !== null) {
      const d = ts(b.lastPublishedAt) - ts(a.lastPublishedAt);
      if (d !== 0) return d;
    }
    return ts(b.addedAt) - ts(a.addedAt) || a.workId.localeCompare(b.workId);
  });

  const end = pageNo * LIBRARY_PAGE_SIZE;
  return { items: all.slice(0, end), total: all.length, page: pageNo, hasMore: all.length > end };
}

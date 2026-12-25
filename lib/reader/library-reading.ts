import type { SupabaseClient } from '@supabase/supabase-js';
import { checkWriteAccess, isWriteAccessDbError, WRITE_FORBIDDEN_MESSAGE, type ToggleDenial } from '../auth/write-access';
import { LIBRARY_PAGE_SIZE, normalizeLibraryPage } from './library-favorites';
import { listRetainedChapters } from './retained-chapters';

/** D-05·D-06·D-08: 내서재 이어 읽기 탭 조회. 숨김(hidden_at)은 페이지 제한 전에 제외한다. */
export interface LibraryReadingItem {
  workId: string;
  title: string;
  coverImageUrl: string | null;
  genre?: string | null;
  chapterId: string;
  /** 마지막으로 읽은 회차 순번(order_index + 1). 재번호화하지 않는다.
   * RLS로 순번을 알 수 없으면 null(unavailable=true) — UI는 번호를 표시하지 않는다. */
  chapterNumber: number | null;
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
  works: { title: string; cover_image_url: string | null; genre?: string | null } | null;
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
    .select('work_id, chapter_id, updated_at, works!inner(title, cover_image_url, genre, admin_blinded, deleted_at)', { count: 'exact' })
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

  const [publicRes, readRes, retained] = await Promise.all([
    supabase
      .from('chapters')
      .select('id, work_id, order_index')
      .in('work_id', workIds)
      .eq('is_published', true)
      .eq('admin_blinded', false)
      .is('deleted_at', null),
    // 마지막 읽은 회차는 비공개·블라인드일 수 있어 순번만 따로 조회한다.
    supabase.from('chapters').select('id, work_id, order_index').in('id', chapterIds),
    listRetainedChapters(supabase),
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

  // 06 BUG-02: 공개가 중단됐어도 소장한 회차는 이어 읽을 수 있다. 독자가 볼 수 있는 회차이므로
  // 총 회차 수에도 넣는다(빼면 중간 회차가 완독으로 계산된다).
  const retainedIds = new Set<string>();
  for (const r of retained) {
    if (r.blinded || publicIds.has(r.chapterId)) continue;
    retainedIds.add(r.chapterId);
    publicCount.set(r.workId, (publicCount.get(r.workId) ?? 0) + 1);
    readOrder.set(r.chapterId, r.orderIndex);
  }

  const items: LibraryReadingItem[] = rows.map((row) => {
    const order = readOrder.get(row.chapter_id);
    const chapterNumber = order === undefined ? null : order + 1;
    const readable = (publicIds.has(row.chapter_id) || retainedIds.has(row.chapter_id)) && chapterNumber !== null;
    const totalChapters = publicCount.get(row.work_id) ?? 0;
    const percent = readable && chapterNumber !== null && totalChapters > 0
      ? Math.max(0, Math.min(100, Math.round((chapterNumber / totalChapters) * 100)))
      : null;
    return {
      workId: row.work_id,
      title: row.works?.title ?? '',
      coverImageUrl: row.works?.cover_image_url ?? null,
      genre: row.works?.genre ?? null,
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

export interface SetLibraryReadingHiddenResult {
  /** RPC가 행을 찾아 갱신했는지. 실패·거부 시 undefined. */
  updated?: boolean;
  /** 정지 계정 등 쓰기 거부. DB 메시지는 노출하지 않는다. */
  denied?: ToggleDenial;
  error?: string;
}

const HIDE_FAILURE_MESSAGE = '숨김 설정을 변경하지 못했어요.';

/** D-06: X 숨기기 / 실행 취소. 진도·완독 기록은 건드리지 않는다(0061 RPC). 정지 계정은 denied로 돌려준다. */
export async function setLibraryReadingHidden(
  supabase: SupabaseClient,
  { workId, userId, hidden }: { workId: string; userId: string; hidden: boolean }
): Promise<SetLibraryReadingHiddenResult> {
  const access = await checkWriteAccess(supabase, userId);
  if (!access.ok) return { denied: { error: access.error, code: access.code } };
  try {
    const { data, error } = await supabase.rpc('set_reading_progress_hidden', {
      p_work_id: workId,
      p_hidden: hidden,
    });
    if (error) {
      if (isWriteAccessDbError(error.message)) {
        return { denied: { error: WRITE_FORBIDDEN_MESSAGE, code: 'write_forbidden' } };
      }
      return { error: HIDE_FAILURE_MESSAGE };
    }
    return { updated: data === true };
  } catch {
    return { error: HIDE_FAILURE_MESSAGE };
  }
}

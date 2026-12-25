import type { SupabaseClient } from '@supabase/supabase-js';
import { LIBRARY_PAGE_SIZE, normalizeLibraryPage } from './library-favorites';

/** D-01·D-02: 내서재 알림 구독 탭의 두 섹션(작품 알림·작가 알림). notify=false 항목도 목록에 남는다. */

export const UNKNOWN_AUTHOR_NAME = '알 수 없는 작가';

export interface LibraryWorkSubscriptionItem {
  workId: string;
  title: string;
  coverImageUrl: string | null;
  genre?: string | null;
  /** work_subscriptions.notify. 작품 상세 버튼과 같은 값. */
  notify: boolean;
  completed: boolean;
  publicChapterCount: number;
  lastPublishedAt: string | null;
  subscribedAt: string;
}

export interface LibraryAuthorSubscriptionItem {
  authorId: string;
  penName: string;
  notify: boolean;
  subscribedAt: string;
  /** `구독한 날 YYYY.MM.DD` (Phase 28 DTO에 작품 수·구독자 수가 없어 확정된 메타). */
  metaLabel: string;
  /** 공개 프로필이 있을 때만 작가 페이지 링크를 건다. */
  linkable: boolean;
}

export interface LibrarySubscriptionSection<T> {
  items: T[];
  total: number;
  page: number;
  hasMore: boolean;
}

export interface LibrarySubscriptions {
  works: LibrarySubscriptionSection<LibraryWorkSubscriptionItem>;
  /** 작가 섹션 조회 실패 시 null. 작품 섹션은 영향받지 않는다. */
  authors: LibrarySubscriptionSection<LibraryAuthorSubscriptionItem> | null;
  authorsError: string | null;
}

interface SubRow { work_id: string; notify: boolean; created_at: string }
interface WorkRow { id: string; title: string; cover_image_url: string | null; genre?: string | null; serial_status: string | null }
interface ChapterRow { work_id: string; published_at: string | null }

function ts(value: string | null): number {
  return value ? new Date(value).getTime() : Number.NEGATIVE_INFINITY;
}

/** `구독한 날 YYYY.MM.DD` (한국 시간 기준). */
export function formatSubscribedDate(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 9 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `구독한 날 ${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`;
}

function section<T>(all: T[], page: number): LibrarySubscriptionSection<T> {
  const end = page * LIBRARY_PAGE_SIZE;
  return { items: all.slice(0, end), total: all.length, page, hasMore: all.length > end };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTHORS_AUTH_REQUIRED = '로그인 후 이용해 주세요.';
const AUTHORS_UNAVAILABLE = '구독 설정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';

type AuthorListResult = { ok: true; items: LibraryAuthorSubscriptionItem[] } | { ok: false; error: string };

/**
 * list_my_author_subscriptions를 정확히 한 번 호출해(Phase 28 listMyAuthorSubscriptions와 같은 검증·실패 문구)
 * 작가 섹션 항목과 링크 가능 여부(원본 penName !== null)를 함께 만든다.
 * penName=null(삭제·탈퇴·비공개)만 `알 수 없는 작가`·링크 없음이고, 유효한 penName은 절대 덮어쓰지 않는다.
 */
async function listAuthorSubscriptionItems(supabase: SupabaseClient): Promise<AuthorListResult> {
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user?.id) return { ok: false, error: AUTHORS_AUTH_REQUIRED };
    const { data, error } = await supabase.rpc('list_my_author_subscriptions');
    if (error || !Array.isArray(data)) return { ok: false, error: AUTHORS_UNAVAILABLE };
    const items: LibraryAuthorSubscriptionItem[] = [];
    for (const value of data) {
      if (!value || typeof value !== 'object') return { ok: false, error: AUTHORS_UNAVAILABLE };
      const row = value as Record<string, unknown>;
      if (typeof row.authorId !== 'string' || !UUID.test(row.authorId) ||
        !(row.penName === null || typeof row.penName === 'string') ||
        typeof row.notify !== 'boolean' || typeof row.subscribedAt !== 'string') {
        return { ok: false, error: AUTHORS_UNAVAILABLE };
      }
      const trimmed = row.penName?.trim() ?? '';
      items.push({
        authorId: row.authorId,
        penName: trimmed || UNKNOWN_AUTHOR_NAME,
        notify: row.notify,
        subscribedAt: row.subscribedAt,
        metaLabel: formatSubscribedDate(row.subscribedAt),
        linkable: trimmed.length > 0,
      });
    }
    return { ok: true, items };
  } catch { return { ok: false, error: AUTHORS_UNAVAILABLE }; }
}

async function listWorkSubscriptions(supabase: SupabaseClient, userId: string): Promise<LibraryWorkSubscriptionItem[]> {
  const { data: subData, error: subError } = await supabase
    .from('work_subscriptions').select('work_id, notify, created_at').eq('user_id', userId);
  if (subError) throw new Error(subError.message);
  const subs = (subData ?? []) as SubRow[];
  if (subs.length === 0) return [];
  const workIds = subs.map((s) => s.work_id);

  const [worksRes, chaptersRes] = await Promise.all([
    supabase.from('works').select('id, title, cover_image_url, genre, serial_status')
      .in('id', workIds).eq('admin_blinded', false).is('deleted_at', null),
    supabase.from('chapters').select('work_id, published_at')
      .in('work_id', workIds).eq('is_published', true).eq('admin_blinded', false).is('deleted_at', null),
  ]);
  for (const res of [worksRes, chaptersRes]) if (res.error) throw new Error(res.error.message);

  const works = new Map(((worksRes.data ?? []) as WorkRow[]).map((w) => [w.id, w]));
  const stats = new Map<string, { count: number; last: string | null }>();
  for (const c of (chaptersRes.data ?? []) as ChapterRow[]) {
    const s = stats.get(c.work_id) ?? { count: 0, last: null };
    s.count += 1;
    if (c.published_at !== null && ts(c.published_at) > ts(s.last)) s.last = c.published_at;
    stats.set(c.work_id, s);
  }

  const all: LibraryWorkSubscriptionItem[] = [];
  for (const s of subs) {
    const work = works.get(s.work_id);
    if (!work) continue;
    const st = stats.get(s.work_id);
    all.push({
      workId: work.id,
      title: work.title,
      coverImageUrl: work.cover_image_url ?? null,
      genre: work.genre ?? null,
      notify: s.notify === true,
      completed: work.serial_status === 'completed',
      publicChapterCount: st?.count ?? 0,
      lastPublishedAt: st?.last ?? null,
      subscribedAt: s.created_at,
    });
  }
  all.sort((a, b) => ts(b.subscribedAt) - ts(a.subscribedAt) || a.workId.localeCompare(b.workId));
  return all;
}

export async function listLibrarySubscriptions(
  supabase: SupabaseClient,
  { userId, workPage, authorPage }: {
    userId: string;
    workPage?: string | number | null;
    authorPage?: string | number | null;
  }
): Promise<LibrarySubscriptions> {
  const workPageNo = normalizeLibraryPage(workPage);
  const authorPageNo = normalizeLibraryPage(authorPage);

  const [workAll, authorRes] = await Promise.all([
    listWorkSubscriptions(supabase, userId),
    listAuthorSubscriptionItems(supabase),
  ]);
  const works = section(workAll, workPageNo);

  if (!authorRes.ok) return { works, authors: null, authorsError: authorRes.error };

  const authorAll = authorRes.items;
  return { works, authors: section(authorAll, authorPageNo), authorsError: null };
}

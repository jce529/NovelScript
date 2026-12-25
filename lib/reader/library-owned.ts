import type { SupabaseClient } from '@supabase/supabase-js';
import { LIBRARY_PAGE_SIZE, normalizeLibraryPage } from './library-favorites';
import { listRetainedChapters } from './retained-chapters';

/** D-07: 계산은 4상태, UI 필터는 all|owned 만. 대여중·만료는 Phase 33이 노출한다. */
export type EntitlementState = 'none' | 'owned' | 'rented' | 'expired';
export type OwnedFilter = 'all' | 'owned';

export function normalizeOwnedFilter(value: string | null | undefined): OwnedFilter {
  return value === 'owned' ? 'owned' : 'all';
}

export interface EntitlementLike {
  starts_at?: string | null;
  expires_at: string | null;
  revoked_at?: string | null;
}

/** 소유권 없음(또는 취소·미시작)=none, expires_at 없음=owned, 미래=rented, 지남=expired. */
export function classifyEntitlement(ent: EntitlementLike | null | undefined, now: Date = new Date()): EntitlementState {
  if (!ent || ent.revoked_at) return 'none';
  const t = now.getTime();
  if (ent.starts_at && new Date(ent.starts_at).getTime() > t) return 'none';
  if (ent.expires_at === null || ent.expires_at === undefined) return 'owned';
  return new Date(ent.expires_at).getTime() > t ? 'rented' : 'expired';
}

export interface LibraryOwnedItem {
  workId: string;
  title: string;
  coverImageUrl: string | null;
  genre?: string | null;
  /** 작품 단위 대표 상태(owned > rented > expired). */
  state: EntitlementState;
  /** 현재 소장(owned) 회차 수. 대여·만료·취소는 섞지 않는다. */
  ownedChapterCount: number;
  publicChapterCount: number;
  /** 소장했지만 작가가 공개를 중단한 회차 수(06 BUG-02). ownedChapterCount에 포함된다. */
  hiddenChapterCount: number;
  /** 작품 자체가 더 이상 공개되지 않는다. */
  workHidden: boolean;
  /** 최근 소장한 회차 시각. */
  lastOwnedAt: string;
  readHref: string;
}

export interface LibraryOwnedPage {
  items: LibraryOwnedItem[];
  total: number;
  page: number;
  hasMore: boolean;
}

interface EntRow {
  work_id: string;
  chapter_id: string | null;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}
interface WorkRow { id: string; title: string; cover_image_url: string | null; genre?: string | null }
interface ChapterRow { id: string; work_id: string; order_index: number }

const RANK: Record<EntitlementState, number> = { none: 0, expired: 1, rented: 2, owned: 3 };

export async function listLibraryOwned(
  supabase: SupabaseClient,
  { userId, own, page, now = new Date() }: { userId: string; own?: string | null; page?: string | number | null; now?: Date }
): Promise<LibraryOwnedPage> {
  const filter = normalizeOwnedFilter(own);
  const pageNo = normalizeLibraryPage(page);

  const { data: entData, error: entError } = await supabase
    .from('entitlements')
    .select('work_id, chapter_id, starts_at, expires_at, revoked_at, created_at')
    .eq('user_id', userId)
    .is('revoked_at', null);
  if (entError) throw new Error(entError.message);
  const ents = ((entData ?? []) as EntRow[]).filter((e) => classifyEntitlement(e, now) !== 'none');
  if (ents.length === 0) return { items: [], total: 0, page: pageNo, hasMore: false };
  const workIds = [...new Set(ents.map((e) => e.work_id))];

  const [worksRes, chaptersRes, progressRes, retained] = await Promise.all([
    supabase.from('works').select('id, title, cover_image_url, genre')
      .in('id', workIds).eq('admin_blinded', false).is('deleted_at', null),
    supabase.from('chapters').select('id, work_id, order_index')
      .in('work_id', workIds).eq('is_published', true).eq('admin_blinded', false).is('deleted_at', null),
    supabase.from('reading_progress').select('work_id, chapter_id').eq('user_id', userId).in('work_id', workIds),
    listRetainedChapters(supabase),
  ]);
  for (const res of [worksRes, chaptersRes, progressRes]) if (res.error) throw new Error(res.error.message);

  const works = new Map(((worksRes.data ?? []) as WorkRow[]).map((w) => [w.id, w]));
  const chaptersByWork = new Map<string, ChapterRow[]>();
  for (const c of (chaptersRes.data ?? []) as ChapterRow[]) {
    const list = chaptersByWork.get(c.work_id) ?? [];
    list.push(c);
    chaptersByWork.set(c.work_id, list);
  }
  // 공개가 중단된 소장 회차를 합친다. 블라인드된 회차는 볼 수 없으므로 넣지 않는다.
  const hiddenIds = new Set<string>();
  const hiddenWorks = new Set<string>();
  for (const r of retained) {
    if (r.blinded) continue;
    hiddenIds.add(r.chapterId);
    if (r.workHidden) hiddenWorks.add(r.workId);
    if (!works.has(r.workId)) works.set(r.workId, { id: r.workId, title: r.workTitle, cover_image_url: r.coverImageUrl });
    const list = chaptersByWork.get(r.workId) ?? [];
    if (!list.some((c) => c.id === r.chapterId)) list.push({ id: r.chapterId, work_id: r.workId, order_index: r.orderIndex });
    chaptersByWork.set(r.workId, list);
  }
  const progressByWork = new Map(
    ((progressRes.data ?? []) as { work_id: string; chapter_id: string }[]).map((p) => [p.work_id, p.chapter_id])
  );

  const items: LibraryOwnedItem[] = [];
  for (const workId of workIds) {
    const work = works.get(workId);
    if (!work) continue;
    const chapters = [...(chaptersByWork.get(workId) ?? [])].sort((a, b) => a.order_index - b.order_index);
    const visible = new Set(chapters.map((c) => c.id));
    const workEnts = ents.filter((e) => e.work_id === workId);

    let state: EntitlementState = 'none';
    const ownedIds = new Set<string>();
    let lastOwnedAt: string | null = null;
    for (const e of workEnts) {
      // 개별 회차 소유권은 그 회차를 독자가 볼 수 있을 때만 센다(블라인드 제외).
      if (e.chapter_id !== null && !visible.has(e.chapter_id)) continue;
      const s = classifyEntitlement(e, now);
      if (RANK[s] > RANK[state]) state = s;
      if (s !== 'owned') continue;
      // chapter_id null = 작품 전체 소유권: 볼 수 있는 회차 전부를 덮는다.
      if (e.chapter_id === null) chapters.forEach((c) => ownedIds.add(c.id));
      else ownedIds.add(e.chapter_id);
      if (lastOwnedAt === null || new Date(e.created_at).getTime() > new Date(lastOwnedAt).getTime()) lastOwnedAt = e.created_at;
    }
    if (state === 'none') continue;
    if (filter === 'owned' && ownedIds.size === 0) continue;
    const newest = lastOwnedAt ?? workEnts
      .filter((e) => e.chapter_id === null || visible.has(e.chapter_id))
      .map((e) => e.created_at)
      .reduce<string>((a, c) => (a === '' || new Date(c).getTime() > new Date(a).getTime() ? c : a), '');

    const ownedChapters = chapters.filter((c) => ownedIds.has(c.id));
    const lastRead = progressByWork.get(workId);
    const target = ownedChapters.find((c) => c.id === lastRead) ?? ownedChapters[0];
    items.push({
      workId,
      title: work.title,
      coverImageUrl: work.cover_image_url ?? null,
      genre: work.genre ?? null,
      state,
      ownedChapterCount: ownedIds.size,
      publicChapterCount: chapters.filter((c) => !hiddenIds.has(c.id)).length,
      hiddenChapterCount: ownedChapters.filter((c) => hiddenIds.has(c.id)).length,
      workHidden: hiddenWorks.has(workId),
      lastOwnedAt: newest,
      readHref: target ? `/works/${workId}/chapters/${target.id}` : `/works/${workId}`,
    });
  }

  items.sort((a, b) =>
    new Date(b.lastOwnedAt).getTime() - new Date(a.lastOwnedAt).getTime() || a.workId.localeCompare(b.workId));
  const end = pageNo * LIBRARY_PAGE_SIZE;
  return { items: items.slice(0, end), total: items.length, page: pageNo, hasMore: items.length > end };
}

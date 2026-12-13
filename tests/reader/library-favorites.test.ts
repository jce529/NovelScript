import { describe, it, expect } from 'vitest';
import { listLibraryFavorites, normalizeFavoriteSort } from '../../lib/reader/library-favorites';

type Row = Record<string, unknown>;
function fakeSupabase(tables: Record<string, Row[]>) {
  return {
    from(name: string) {
      let rows = [...(tables[name] ?? [])];
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return q; },
        in: (c: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[c])); return q; },
        is: (c: string, v: unknown) => { rows = rows.filter((r) => (r[c] ?? null) === v); return q; },
        then: (res: (v: unknown) => unknown) => res({ data: rows, error: null }),
      };
      return q;
    },
  } as never;
}

const U = 'u1';
const work = (id: string, title: string, extra: Row = {}) =>
  ({ id, title, cover_image_url: null, admin_blinded: false, deleted_at: null, ...extra });
const ch = (id: string, work_id: string, order_index: number, published_at: string | null, extra: Row = {}) =>
  ({ id, work_id, order_index, published_at, is_published: true, admin_blinded: false, deleted_at: null, ...extra });
const bm = (work_id: string, created_at: string) => ({ user_id: U, work_id, created_at });

const base = {
  work_bookmarks: [bm('a', '2026-01-03T00:00:00Z'), bm('b', '2026-01-01T00:00:00Z'), bm('c', '2026-01-02T00:00:00Z')],
  works: [work('a', '다람쥐'), work('b', '가마우지'), work('c', '나비')],
  chapters: [
    ch('a1', 'a', 0, '2026-01-04T00:00:00Z'),
    ch('b1', 'b', 0, '2026-01-10T00:00:00Z'),
    ch('c1', 'c', 0, '2026-01-05T00:00:00Z'),
  ],
  reading_progress: [] as Row[],
};
const ids = (r: { items: { workId: string }[] }) => r.items.map((i) => i.workId);

describe('listLibraryFavorites sort (D-04)', () => {
  it('normalizes unknown sort to updated', () => {
    expect(normalizeFavoriteSort('x')).toBe('updated');
    expect(normalizeFavoriteSort('title')).toBe('title');
  });
  it('updated: 마지막 공개 회차 시각 최신순', async () => {
    expect(ids(await listLibraryFavorites(fakeSupabase(base), { userId: U }))).toEqual(['b', 'c', 'a']);
  });
  it('added: 선호작 추가 시각 최신순', async () => {
    expect(ids(await listLibraryFavorites(fakeSupabase(base), { userId: U, sort: 'added' }))).toEqual(['a', 'c', 'b']);
  });
  it('title: 제목순, 동률은 id', async () => {
    const t = { ...base, works: [work('a', '같은'), work('b', '같은'), work('c', '가')] };
    expect(ids(await listLibraryFavorites(fakeSupabase(t), { userId: U, sort: 'title' }))).toEqual(['c', 'a', 'b']);
  });
  it('공개 회차 없는 작품은 updated에서 뒤로', async () => {
    const t = { ...base, chapters: [ch('a1', 'a', 0, '2026-01-04T00:00:00Z'), ch('b1', 'b', 0, '2026-01-10T00:00:00Z', { is_published: false })] };
    expect(ids(await listLibraryFavorites(fakeSupabase(t), { userId: U }))).toEqual(['a', 'c', 'b']);
  });
});

describe('newChapter (D-03)', () => {
  it('읽은 작품: 마지막 읽은 순번 뒤 공개 회차가 있으면 true', async () => {
    const t = {
      ...base,
      chapters: [ch('a1', 'a', 0, '2025-01-01T00:00:00Z'), ch('a2', 'a', 1, '2025-01-02T00:00:00Z')],
      reading_progress: [{ user_id: U, work_id: 'a', chapter_id: 'a1' }],
    };
    const r = await listLibraryFavorites(fakeSupabase(t), { userId: U, sort: 'added' });
    expect(r.items.find((i) => i.workId === 'a')?.newChapter).toBe(true);
    expect(r.items.find((i) => i.workId === 'a')?.readHref).toBe('/works/a/chapters/a1');
  });
  it('읽은 작품: 끝까지 읽었으면 false(추가 시각 이후 회차여도 무관)', async () => {
    const t = { ...base, reading_progress: [{ user_id: U, work_id: 'a', chapter_id: 'a1' }] };
    const r = await listLibraryFavorites(fakeSupabase(t), { userId: U });
    expect(r.items.find((i) => i.workId === 'a')?.newChapter).toBe(false);
  });
  it('안 읽은 작품: 추가 시각 이후 공개 회차만 true, 이전이면 false', async () => {
    const r = await listLibraryFavorites(fakeSupabase(base), { userId: U });
    const by = Object.fromEntries(r.items.map((i) => [i.workId, i]));
    expect(by.a.newChapter).toBe(true); // 01-04 > 추가 01-03
    expect(by.b.newChapter).toBe(true); // 01-10 > 01-01
    const t = { ...base, chapters: [ch('a1', 'a', 0, '2026-01-02T00:00:00Z')] };
    const r2 = await listLibraryFavorites(fakeSupabase(t), { userId: U });
    expect(r2.items.find((i) => i.workId === 'a')?.newChapter).toBe(false);
    expect(r2.items.find((i) => i.workId === 'a')?.hasProgress).toBe(false);
    expect(r2.items.find((i) => i.workId === 'a')?.readHref).toBe('/works/a/chapters/a1');
  });
  it('블라인드·비공개·삭제 회차는 새 회차로 세지 않는다', async () => {
    const t = {
      ...base,
      chapters: [
        ch('a1', 'a', 0, '2026-02-01T00:00:00Z', { admin_blinded: true }),
        ch('a2', 'a', 1, '2026-02-01T00:00:00Z', { is_published: false }),
        ch('a3', 'a', 2, '2026-02-01T00:00:00Z', { deleted_at: 'x' }),
      ],
    };
    const r = await listLibraryFavorites(fakeSupabase(t), { userId: U });
    const a = r.items.find((i) => i.workId === 'a');
    expect(a?.newChapter).toBe(false);
    expect(a?.publicChapterCount).toBe(0);
    expect(a?.readHref).toBe('/works/a');
  });
  it('블라인드·삭제 작품은 목록에서 제외', async () => {
    const t = { ...base, works: [work('a', 'A', { admin_blinded: true }), work('b', 'B'), work('c', 'C', { deleted_at: 'x' })] };
    expect(ids(await listLibraryFavorites(fakeSupabase(t), { userId: U }))).toEqual(['b']);
  });
});

describe('페이지 (D-08)', () => {
  it('24개 누적, hasMore', async () => {
    const n = 30;
    const t = {
      work_bookmarks: Array.from({ length: n }, (_, i) => bm('w' + i, new Date(2026, 0, 1, 0, i).toISOString())),
      works: Array.from({ length: n }, (_, i) => work('w' + i, 't' + i)),
      chapters: [] as Row[],
      reading_progress: [] as Row[],
    };
    const p1 = await listLibraryFavorites(fakeSupabase(t), { userId: U, sort: 'added' });
    expect(p1.items).toHaveLength(24);
    expect(p1.hasMore).toBe(true);
    expect(p1.total).toBe(30);
    const p2 = await listLibraryFavorites(fakeSupabase(t), { userId: U, sort: 'added', page: '2' });
    expect(p2.items).toHaveLength(30);
    expect(p2.hasMore).toBe(false);
    expect((await listLibraryFavorites(fakeSupabase(t), { userId: U, page: 'abc' })).page).toBe(1);
  });
});

describe('newChapter 리뷰 수정', () => {
  it('읽은 작품: 다음 회차가 블라인드·비공개면 배지 없음', async () => {
    const t = {
      ...base,
      chapters: [
        ch('a1', 'a', 0, '2025-01-01T00:00:00Z'),
        ch('a2', 'a', 1, '2025-01-02T00:00:00Z', { admin_blinded: true }),
        ch('a3', 'a', 2, '2025-01-03T00:00:00Z', { is_published: false }),
      ],
      reading_progress: [{ user_id: U, work_id: 'a', chapter_id: 'a1' }],
    };
    const r = await listLibraryFavorites(fakeSupabase(t), { userId: U, sort: 'added' });
    const a = r.items.find((i) => i.workId === 'a')!;
    expect(a.newChapter).toBe(false);
    expect(a.hasProgress).toBe(true);
  });
  it('마지막 읽은 회차 자체가 블라인드여도 순번 폴백으로 비교, 이어읽기는 첫 공개 회차', async () => {
    const t = {
      ...base,
      chapters: [
        ch('a1', 'a', 0, '2025-01-01T00:00:00Z'),
        ch('a2', 'a', 1, '2025-01-02T00:00:00Z', { admin_blinded: true }),
        ch('a3', 'a', 2, '2025-01-03T00:00:00Z'),
      ],
      reading_progress: [{ user_id: U, work_id: 'a', chapter_id: 'a2' }],
    };
    const r = await listLibraryFavorites(fakeSupabase(t), { userId: U, sort: 'added' });
    const a = r.items.find((i) => i.workId === 'a')!;
    expect(a.hasProgress).toBe(true);
    expect(a.newChapter).toBe(true);
    expect(a.readHref).toBe('/works/a/chapters/a1');
    const t2 = { ...t, chapters: t.chapters.filter((c) => c.id !== 'a3') };
    const r2 = await listLibraryFavorites(fakeSupabase(t2), { userId: U, sort: 'added' });
    expect(r2.items.find((i) => i.workId === 'a')!.newChapter).toBe(false);
  });
});

describe('updated 정렬 동일 시각 리뷰 수정', () => {
  it('표기만 다르고 같은 시각이면 추가 시각 → id 순으로 이어진다', async () => {
    const t = {
      work_bookmarks: [bm('a', '2026-01-01T00:00:00Z'), bm('b', '2026-01-02T00:00:00Z')],
      works: [work('a', 'A'), work('b', 'B')],
      chapters: [ch('a1', 'a', 0, '2026-01-10T09:00:00+09:00'), ch('b1', 'b', 0, '2026-01-10T00:00:00Z')],
      reading_progress: [] as Row[],
    };
    expect(ids(await listLibraryFavorites(fakeSupabase(t), { userId: U }))).toEqual(['b', 'a']);
  });
});

import { describe, it, expect } from 'vitest';
import { classifyEntitlement, listLibraryOwned, normalizeOwnedFilter } from '../../lib/reader/library-owned';

type Row = Record<string, unknown>;
function fakeSupabase(tables: Record<string, Row[]>, retained: Row[] = []) {
  return {
    rpc: async () => ({ data: retained, error: null }),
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
const NOW = new Date('2026-06-01T00:00:00Z');
const work = (id: string, title = id) => ({ id, title, cover_image_url: null, admin_blinded: false, deleted_at: null });
const ch = (id: string, work_id: string, order_index: number, extra: Row = {}) =>
  ({ id, work_id, order_index, is_published: true, admin_blinded: false, deleted_at: null, ...extra });
const ent = (work_id: string, chapter_id: string | null, created_at: string, extra: Row = {}) =>
  ({ user_id: U, work_id, chapter_id, starts_at: '2026-01-01T00:00:00Z', expires_at: null, revoked_at: null, created_at, ...extra });

describe('classifyEntitlement (D-07)', () => {
  it('none/owned/rented/expired', () => {
    expect(classifyEntitlement(null, NOW)).toBe('none');
    expect(classifyEntitlement({ expires_at: null }, NOW)).toBe('owned');
    expect(classifyEntitlement({ expires_at: '2026-07-01T00:00:00Z' }, NOW)).toBe('rented');
    expect(classifyEntitlement({ expires_at: '2026-05-01T00:00:00Z' }, NOW)).toBe('expired');
  });
  it('취소·미시작은 none', () => {
    expect(classifyEntitlement({ expires_at: null, revoked_at: '2026-02-01T00:00:00Z' }, NOW)).toBe('none');
    expect(classifyEntitlement({ expires_at: null, starts_at: '2026-09-01T00:00:00Z' }, NOW)).toBe('none');
  });
  it('필터는 all|owned 만', () => {
    expect(normalizeOwnedFilter('rented')).toBe('all');
    expect(normalizeOwnedFilter('owned')).toBe('owned');
  });
});

const tables = (over: Record<string, Row[]> = {}) => ({
  entitlements: [
    ent('a', 'a1', '2026-02-01T00:00:00Z'),
    ent('a', 'a2', '2026-03-01T00:00:00Z'),
    ent('b', 'b1', '2026-04-01T00:00:00Z', { expires_at: '2026-07-01T00:00:00Z' }),
    ent('c', 'c1', '2026-05-01T00:00:00Z', { expires_at: '2026-05-10T00:00:00Z' }),
    ent('d', 'd1', '2026-05-20T00:00:00Z', { revoked_at: '2026-05-21T00:00:00Z' }),
  ],
  works: ['a', 'b', 'c', 'd'].map((id) => work(id)),
  chapters: [ch('a1', 'a', 0), ch('a2', 'a', 1), ch('a3', 'a', 2), ch('b1', 'b', 0), ch('c1', 'c', 0), ch('d1', 'd', 0)],
  reading_progress: [] as Row[],
  ...over,
});
const ids = (r: { items: { workId: string }[] }) => r.items.map((i) => i.workId);

describe('listLibraryOwned', () => {
  it('작품별 1행, 취소 제외, 최근 소장순', async () => {
    const r = await listLibraryOwned(fakeSupabase(tables()), { userId: U, now: NOW });
    expect(ids(r)).toEqual(['c', 'b', 'a']);
    const a = r.items.find((i) => i.workId === 'a')!;
    expect(a.state).toBe('owned');
    expect(a.ownedChapterCount).toBe(2);
    expect(a.lastOwnedAt).toBe('2026-03-01T00:00:00Z');
    expect(r.items.find((i) => i.workId === 'b')!.state).toBe('rented');
    expect(r.items.find((i) => i.workId === 'c')!.state).toBe('expired');
  });
  it('own=owned: 현재 소장 회차 있는 작품만, 대여·만료는 소장 수에 안 섞임', async () => {
    const r = await listLibraryOwned(fakeSupabase(tables()), { userId: U, own: 'owned', now: NOW });
    expect(ids(r)).toEqual(['a']);
    expect(r.total).toBe(1);
  });
  it('읽기: 마지막 읽은 소장 회차, 없으면 가장 앞 소장 회차', async () => {
    const r1 = await listLibraryOwned(fakeSupabase(tables()), { userId: U, own: 'owned', now: NOW });
    expect(r1.items[0].readHref).toBe('/works/a/chapters/a1');
    const r2 = await listLibraryOwned(
      fakeSupabase(tables({ reading_progress: [{ user_id: U, work_id: 'a', chapter_id: 'a2' }] })),
      { userId: U, own: 'owned', now: NOW }
    );
    expect(r2.items[0].readHref).toBe('/works/a/chapters/a2');
    // 소장하지 않은 회차(a3)를 마지막으로 읽었어도 소장 회차로만 이동
    const r3 = await listLibraryOwned(
      fakeSupabase(tables({ reading_progress: [{ user_id: U, work_id: 'a', chapter_id: 'a3' }] })),
      { userId: U, own: 'owned', now: NOW }
    );
    expect(r3.items[0].readHref).toBe('/works/a/chapters/a1');
  });
  it('블라인드 소장 회차는 읽기 대상에서 제외', async () => {
    const t = tables({ chapters: [ch('a1', 'a', 0, { admin_blinded: true }), ch('a2', 'a', 1)] });
    const r = await listLibraryOwned(fakeSupabase(t), { userId: U, own: 'owned', now: NOW });
    expect(r.items[0].readHref).toBe('/works/a/chapters/a2');
    expect(r.items[0].ownedChapterCount).toBe(1);
  });
  it('24개 누적 페이지', async () => {
    const n = 30;
    const t = {
      entitlements: Array.from({ length: n }, (_, i) => ent('w' + i, null, new Date(2026, 1, 1, 0, i).toISOString())),
      works: Array.from({ length: n }, (_, i) => work('w' + i)),
      chapters: [] as Row[],
      reading_progress: [] as Row[],
    };
    const p1 = await listLibraryOwned(fakeSupabase(t), { userId: U, now: NOW });
    expect(p1.items).toHaveLength(24);
    expect(p1.hasMore).toBe(true);
    expect((await listLibraryOwned(fakeSupabase(t), { userId: U, page: 2, now: NOW })).items).toHaveLength(30);
  });
});

describe('listLibraryOwned 리뷰 수정', () => {
  it('chapter_id null(작품 전체 소유권): 공개 회차만 센다(블라인드·비공개 제외)', async () => {
    const t = {
      entitlements: [ent('a', null, '2026-02-01T00:00:00Z')],
      works: [work('a')],
      chapters: [
        ch('a1', 'a', 0), ch('a2', 'a', 1),
        ch('a3', 'a', 2, { admin_blinded: true }),
        ch('a4', 'a', 3, { is_published: false }),
      ],
      reading_progress: [] as Row[],
    };
    const r = await listLibraryOwned(fakeSupabase(t), { userId: U, now: NOW });
    expect(r.items[0].ownedChapterCount).toBe(2);
    expect(r.items[0].publicChapterCount).toBe(2);
  });
  it('보이지 않는 회차의 개별 소유권은 owned 상태·lastOwnedAt·소장 수에 반영되지 않는다', async () => {
    const t = {
      entitlements: [
        ent('a', 'a1', '2026-02-01T00:00:00Z'),
        ent('a', 'a3', '2026-05-01T00:00:00Z'),
        ent('b', 'b1', '2026-05-02T00:00:00Z'),
      ],
      works: [work('a'), work('b')],
      chapters: [ch('a1', 'a', 0), ch('a3', 'a', 1, { admin_blinded: true }), ch('b1', 'b', 0, { is_published: false })],
      reading_progress: [] as Row[],
    };
    const r = await listLibraryOwned(fakeSupabase(t), { userId: U, now: NOW });
    expect(ids(r)).toEqual(['a']);
    expect(r.items[0].ownedChapterCount).toBe(1);
    expect(r.items[0].lastOwnedAt).toBe('2026-02-01T00:00:00Z');
    const o = await listLibraryOwned(fakeSupabase(t), { userId: U, own: 'owned', now: NOW });
    expect(ids(o)).toEqual(['a']);
  });
  it('한 작품에 owned+rented+expired 혼재: 대표 상태 owned, 소장 수는 owned만', async () => {
    const t = {
      entitlements: [
        ent('a', 'a1', '2026-02-01T00:00:00Z'),
        ent('a', 'a2', '2026-04-01T00:00:00Z', { expires_at: '2026-07-01T00:00:00Z' }),
        ent('a', 'a3', '2026-05-01T00:00:00Z', { expires_at: '2026-05-10T00:00:00Z' }),
      ],
      works: [work('a')],
      chapters: [ch('a1', 'a', 0), ch('a2', 'a', 1), ch('a3', 'a', 2)],
      reading_progress: [] as Row[],
    };
    const r = await listLibraryOwned(fakeSupabase(t), { userId: U, now: NOW });
    expect(r.items[0].state).toBe('owned');
    expect(r.items[0].ownedChapterCount).toBe(1);
    expect(r.items[0].lastOwnedAt).toBe('2026-02-01T00:00:00Z');
  });
  it('rented+expired 혼재: 대표 상태 rented, 소장 수 0, 최신 created_at은 시각 비교', async () => {
    const t = {
      entitlements: [
        ent('a', 'a1', '2026-05-01T00:00:00+09:00', { expires_at: '2026-07-01T00:00:00Z' }),
        ent('a', 'a2', '2026-04-30T20:00:00Z', { expires_at: '2026-05-10T00:00:00Z' }),
      ],
      works: [work('a')],
      chapters: [ch('a1', 'a', 0), ch('a2', 'a', 1)],
      reading_progress: [] as Row[],
    };
    const r = await listLibraryOwned(fakeSupabase(t), { userId: U, now: NOW });
    expect(r.items[0].state).toBe('rented');
    expect(r.items[0].ownedChapterCount).toBe(0);
    // 04-30T20:00Z 가 05-01T00:00+09(=04-30T15:00Z) 보다 늦다. 문자열 정렬이면 반대.
    expect(r.items[0].lastOwnedAt).toBe('2026-04-30T20:00:00Z');
  });
});

describe('공개가 중단된 소장 회차 (06 BUG-02)', () => {
  const kept = (work_id: string, chapter_id: string, order_index: number, extra: Row = {}) => ({
    work_id, work_title: `${work_id} 제목`, cover_image_url: null, work_hidden: false, work_blinded: false,
    chapter_id, title: chapter_id, order_index, price_tier: 30, view_count: 0, blinded: false, blind_reason: null, ...extra,
  });

  it('발행 취소된 회차를 소장 수와 읽기 대상에 넣고, 공개 화수에는 넣지 않는다', async () => {
    const t = tables({ chapters: [ch('a2', 'a', 1), ch('a3', 'a', 2)] });
    const r = await listLibraryOwned(fakeSupabase(t, [kept('a', 'a1', 0)]), { userId: U, own: 'owned', now: NOW });
    expect(r.items[0]).toMatchObject({
      workId: 'a', ownedChapterCount: 2, publicChapterCount: 2, hiddenChapterCount: 1, workHidden: false,
      readHref: '/works/a/chapters/a1',
    });
  });
  it('작품째 비공개여도 소장함에 남는다', async () => {
    const t = tables({ entitlements: [ent('z', 'z1', '2026-02-01T00:00:00Z')], works: [], chapters: [] });
    const r = await listLibraryOwned(fakeSupabase(t, [kept('z', 'z1', 0, { work_hidden: true })]), { userId: U, now: NOW });
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ title: 'z 제목', workHidden: true, ownedChapterCount: 1, publicChapterCount: 0 });
  });
  it('블라인드된 비공개 회차는 넣지 않는다', async () => {
    const t = tables({ entitlements: [ent('z', 'z1', '2026-02-01T00:00:00Z')], works: [], chapters: [] });
    const r = await listLibraryOwned(fakeSupabase(t, [kept('z', 'z1', 0, { work_hidden: true, blinded: true })]), { userId: U, now: NOW });
    expect(r.items).toEqual([]);
  });
});

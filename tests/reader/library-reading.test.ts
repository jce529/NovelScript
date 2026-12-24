import { describe, it, expect } from 'vitest';
import { listLibraryReading, setLibraryReadingHidden } from '../../lib/reader/library-reading';

type Row = Record<string, unknown>;

function get(row: Row, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Row | null | undefined)?.[k], row);
}

function fakeSupabase(tables: Record<string, Row[]>, rpcImpl?: (fn: string, args: Row) => unknown) {
  const calls: { table: string; limit?: number }[] = [];
  return {
    calls,
    from(name: string) {
      let rows = [...(tables[name] ?? [])];
      const call: { table: string; limit?: number } = { table: name };
      calls.push(call);
      let wantCount = false;
      const orders: { c: string; asc: boolean }[] = [];
      const q: Record<string, unknown> = {
        select: (_c?: string, opts?: { count?: string }) => { wantCount = opts?.count === 'exact'; return q; },
        eq: (c: string, v: unknown) => { rows = rows.filter((r) => get(r, c) === v); return q; },
        in: (c: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(get(r, c))); return q; },
        is: (c: string, v: unknown) => { rows = rows.filter((r) => (get(r, c) ?? null) === v); return q; },
        order: (c: string, o: { ascending: boolean }) => { orders.push({ c, asc: o.ascending }); return q; },
        limit: (n: number) => { call.limit = n; return q; },
        then: (res: (v: unknown) => unknown) => {
          rows = [...rows].sort((a, b) => {
            for (const { c, asc } of orders) {
              const x = String(get(a, c)); const y = String(get(b, c));
              if (x !== y) return asc ? x.localeCompare(y) : y.localeCompare(x);
            }
            return 0;
          });
          const total = rows.length;
          const out = call.limit !== undefined ? rows.slice(0, call.limit) : rows;
          return res({ data: out, error: null, count: wantCount ? total : null });
        },
      };
      return q;
    },
    rpc: async (fn: string, args: Row) => ({ data: rpcImpl ? rpcImpl(fn, args) : null, error: null }),
  };
}

const U = 'u1';
const work = (id: string, title: string, extra: Row = {}) =>
  ({ id, title, cover_image_url: null, admin_blinded: false, deleted_at: null, ...extra });
const ch = (id: string, work_id: string, order_index: number, extra: Row = {}) =>
  ({ id, work_id, order_index, is_published: true, admin_blinded: false, deleted_at: null, ...extra });
const rp = (work_id: string, chapter_id: string, updated_at: string, extra: Row = {}) => ({
  user_id: U, work_id, chapter_id, updated_at, hidden_at: null,
  works: undefined as unknown, ...extra,
});

/** reading_progress 행에 works 임베드를 붙인다(works!inner 모사). */
function withWorks(progress: Row[], works: Row[]): Row[] {
  return progress.map((p) => ({ ...p, works: works.find((w) => w.id === p.work_id) }));
}

function build(progress: Row[], works: Row[], chapters: Row[]) {
  return fakeSupabase({ reading_progress: withWorks(progress, works), chapters });
}

describe('listLibraryReading (D-05·D-06·D-08)', () => {
  it('최근 읽은 순, 동률은 work_id 순', async () => {
    const works = [work('a', 'A'), work('b', 'B'), work('c', 'C')];
    const chapters = [ch('a1', 'a', 0), ch('b1', 'b', 0), ch('c1', 'c', 0)];
    const progress = [
      rp('c', 'c1', '2026-01-01T00:00:00Z'),
      rp('b', 'b1', '2026-01-03T00:00:00Z'),
      rp('a', 'a1', '2026-01-03T00:00:00Z'),
    ];
    const r = await listLibraryReading(build(progress, works, chapters) as never, { userId: U });
    expect(r.items.map((i) => i.workId)).toEqual(['a', 'b', 'c']);
  });

  it('진도 = 마지막 읽은 회차 순번 / 공개 회차 수, 클램프되고 이어 읽기 URL을 준다', async () => {
    const works = [work('a', 'A')];
    const chapters = [ch('a1', 'a', 0), ch('a2', 'a', 1), ch('a3', 'a', 2), ch('a4', 'a', 3)];
    const r = await listLibraryReading(
      build([rp('a', 'a2', '2026-01-01T00:00:00Z')], works, chapters) as never,
      { userId: U }
    );
    expect(r.items[0]).toMatchObject({
      chapterNumber: 2, totalChapters: 4, progressPercent: 50, completed: false, unavailable: false,
      readHref: '/works/a/chapters/a2',
    });
  });

  it('완독: 마지막 회차까지 읽으면 100%', async () => {
    const works = [work('a', 'A')];
    const chapters = [ch('a1', 'a', 0), ch('a2', 'a', 1)];
    const r = await listLibraryReading(
      build([rp('a', 'a2', '2026-01-01T00:00:00Z')], works, chapters) as never,
      { userId: U }
    );
    expect(r.items[0]).toMatchObject({ progressPercent: 100, completed: true });
  });

  it('블라인드·미발행 회차는 총 회차에서 빠지지만 순번은 재번호화하지 않는다', async () => {
    const works = [work('a', 'A')];
    const chapters = [
      ch('a1', 'a', 0),
      ch('a2', 'a', 1, { admin_blinded: true }),
      ch('a3', 'a', 2, { is_published: false }),
      ch('a4', 'a', 3),
    ];
    const r = await listLibraryReading(
      build([rp('a', 'a4', '2026-01-01T00:00:00Z')], works, chapters) as never,
      { userId: U }
    );
    expect(r.items[0]).toMatchObject({ chapterNumber: 4, totalChapters: 2, progressPercent: 100 });
  });

  it('마지막 회차가 블라인드면 볼 수 없음: 진도·총 회차·URL 없음, 회차 번호는 유지', async () => {
    const works = [work('a', 'A')];
    const chapters = [ch('a1', 'a', 0), ch('a2', 'a', 1, { admin_blinded: true })];
    const r = await listLibraryReading(
      build([rp('a', 'a2', '2026-01-01T00:00:00Z')], works, chapters) as never,
      { userId: U }
    );
    expect(r.items[0]).toMatchObject({
      unavailable: true, chapterNumber: 2, totalChapters: null, progressPercent: null,
      completed: false, readHref: null,
    });
  });

  it('마지막 회차가 비공개여도 볼 수 없음', async () => {
    const works = [work('a', 'A')];
    const chapters = [ch('a1', 'a', 0), ch('a2', 'a', 1, { is_published: false })];
    const r = await listLibraryReading(
      build([rp('a', 'a2', '2026-01-01T00:00:00Z')], works, chapters) as never,
      { userId: U }
    );
    expect(r.items[0]).toMatchObject({ unavailable: true, readHref: null, progressPercent: null });
  });

  it('숨김 행과 블라인드·삭제 작품은 제외하고 total에도 넣지 않는다', async () => {
    const works = [work('a', 'A'), work('b', 'B', { admin_blinded: true }), work('c', 'C', { deleted_at: 'x' }), work('d', 'D')];
    const chapters = [ch('a1', 'a', 0), ch('b1', 'b', 0), ch('c1', 'c', 0), ch('d1', 'd', 0)];
    const progress = [
      rp('a', 'a1', '2026-01-01T00:00:00Z', { hidden_at: '2026-01-02T00:00:00Z' }),
      rp('b', 'b1', '2026-01-01T00:00:00Z'),
      rp('c', 'c1', '2026-01-01T00:00:00Z'),
      rp('d', 'd1', '2026-01-01T00:00:00Z'),
    ];
    const r = await listLibraryReading(build(progress, works, chapters) as never, { userId: U });
    expect(r.items.map((i) => i.workId)).toEqual(['d']);
    expect(r.total).toBe(1);
  });

  it('페이지 경계: page=3이면 최대 72행 누적, hasMore 판정', async () => {
    const n = 80;
    const works = Array.from({ length: n }, (_, i) => work(`w${String(i).padStart(3, '0')}`, `T${i}`));
    const chapters = works.map((w) => ch(`c-${w.id}`, w.id as string, 0));
    const progress = works.map((w, i) =>
      rp(w.id as string, `c-${w.id}`, new Date(Date.UTC(2026, 0, 1, 0, 0, n - i)).toISOString()));
    const supa = build(progress, works, chapters);

    const p1 = await listLibraryReading(supa as never, { userId: U, page: 1 });
    expect(p1.items).toHaveLength(24);
    expect(p1.hasMore).toBe(true);

    const p3 = await listLibraryReading(supa as never, { userId: U, page: '3' });
    expect(p3.items).toHaveLength(72);
    expect(p3.total).toBe(80);
    expect(p3.hasMore).toBe(true);

    const p4 = await listLibraryReading(supa as never, { userId: U, page: 4 });
    expect(p4.items).toHaveLength(80);
    expect(p4.hasMore).toBe(false);
  });

  it('잘못된 page 값은 1로 정규화한다', async () => {
    const r = await listLibraryReading(build([], [], []) as never, { userId: U, page: 'abc' });
    expect(r).toEqual({ items: [], total: 0, page: 1, hasMore: false });
  });
});

describe('listLibraryReading: 순번을 알 수 없는 회차', () => {
  it('RLS로 마지막 읽은 회차가 보이지 않으면 chapterNumber=null, unavailable=true (1화로 표시하지 않음)', async () => {
    const works = [work('a', 'A')];
    const chapters = [ch('a1', 'a', 0)];
    const r = await listLibraryReading(
      build([rp('a', 'ghost', '2026-01-01T00:00:00Z')], works, chapters) as never,
      { userId: U }
    );
    expect(r.items[0]).toMatchObject({
      chapterNumber: null, unavailable: true, readHref: null, progressPercent: null, totalChapters: null,
    });
  });
});

describe('setLibraryReadingHidden', () => {
  const UID = '11111111-1111-4111-8111-111111111111';
  const okAccess = { can_write: true, reason: 'ok' };

  it('RPC set_reading_progress_hidden을 호출하고 행 존재 여부를 돌려준다', async () => {
    const seen: { fn: string; args: Row }[] = [];
    const supa = fakeSupabase({}, (fn, args) => {
      seen.push({ fn, args });
      return fn === 'get_write_access' ? okAccess : true;
    });
    await expect(setLibraryReadingHidden(supa as never, { workId: 'w1', userId: UID, hidden: true }))
      .resolves.toEqual({ updated: true });
    expect(seen.find((c) => c.fn === 'set_reading_progress_hidden')).toEqual(
      { fn: 'set_reading_progress_hidden', args: { p_work_id: 'w1', p_hidden: true } });
  });

  it('행이 없으면 updated=false', async () => {
    const supa = fakeSupabase({}, (fn) => (fn === 'get_write_access' ? okAccess : false));
    await expect(setLibraryReadingHidden(supa as never, { workId: 'w1', userId: UID, hidden: false }))
      .resolves.toEqual({ updated: false });
  });

  it('정지 계정은 사전 점검에서 denied로 돌려주고 숨김 RPC를 호출하지 않는다', async () => {
    const seen: string[] = [];
    const supa = fakeSupabase({}, (fn) => {
      seen.push(fn);
      return { can_write: false, reason: 'permanent_suspension' };
    });
    const res = await setLibraryReadingHidden(supa as never, { workId: 'w1', userId: UID, hidden: true });
    expect(res.denied?.code).toBe('write_suspended');
    expect(res.updated).toBeUndefined();
    expect(seen).not.toContain('set_reading_progress_hidden');
  });

  it('DB write_access_denied 예외는 원문 메시지 없이 denied로 변환한다', async () => {
    const supa = {
      rpc: async (fn: string) => fn === 'get_write_access'
        ? { data: okAccess, error: null }
        : { data: null, error: { message: 'write_access_denied: secret detail' } },
    };
    const res = await setLibraryReadingHidden(supa as never, { workId: 'w1', userId: UID, hidden: true });
    expect(res.denied?.code).toBe('write_forbidden');
    expect(JSON.stringify(res)).not.toContain('secret detail');
  });

  it('그 밖의 DB 오류는 안전한 일반 메시지로 돌려준다', async () => {
    const supa = {
      rpc: async (fn: string) => fn === 'get_write_access'
        ? { data: okAccess, error: null }
        : { data: null, error: { message: 'relation x exploded' } },
    };
    const res = await setLibraryReadingHidden(supa as never, { workId: 'w1', userId: UID, hidden: true });
    expect(res.error).toBeTruthy();
    expect(JSON.stringify(res)).not.toContain('exploded');
  });
});

describe('공개가 중단된 소장 회차 (06 BUG-02)', () => {
  const kept = (extra: Row = {}) => ({
    work_id: 'a', work_title: 'A', cover_image_url: null, work_hidden: false, work_blinded: false, chapter_id: 'a2',
    title: '둘째', order_index: 1, price_tier: 30, view_count: 0, blinded: false, blind_reason: null, ...extra,
  });
  const load = (retained: Row[]) => {
    const progress = withWorks([rp('a', 'a2', '2026-01-01T00:00:00Z')], [work('a', 'A')]);
    const chapters = [ch('a1', 'a', 0), ch('a3', 'a', 2)];
    return listLibraryReading(
      fakeSupabase({ reading_progress: progress, chapters }, (fn) => (fn === 'list_retained_chapters' ? retained : null)) as never,
      { userId: U });
  };

  it('이어 읽을 수 있고 중간 회차를 완독으로 세지 않는다', async () => {
    expect((await load([kept()])).items[0]).toMatchObject({
      unavailable: false, chapterNumber: 2, totalChapters: 3, progressPercent: 67, completed: false,
      readHref: '/works/a/chapters/a2',
    });
  });
  it('소장하지 않았거나 블라인드면 볼 수 없음', async () => {
    for (const retained of [[], [kept({ blinded: true })]]) {
      expect((await load(retained)).items[0]).toMatchObject({ unavailable: true, readHref: null });
    }
  });
});

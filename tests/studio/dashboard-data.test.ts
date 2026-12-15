import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

import {
  loadAuthorDashboard,
  loadDashboardSelection,
  loadDashboardWorks,
  resolveSelectedChapter,
  resolveSelectedWork,
  type DashboardWork,
} from '@/lib/studio/dashboard-data';

// ---------------------------------------------------------------------------
// Fake Supabase client (no network). Records every query/RPC so tests can assert
// that only owner-scoped ids reach the RPCs and that chapter body text is never selected.
// ---------------------------------------------------------------------------

type QueryCall = {
  table: string;
  select: string;
  eq: [string, unknown][];
  is: [string, unknown][];
  in: [string, unknown[]][];
  order: [string, { ascending?: boolean } | undefined][];
  ranges: [number, number][];
};
type RpcCall = { fn: string; args: Record<string, unknown> };
type Res = { data: unknown; error: { message: string; code?: string } | null };

type WorkRow = {
  id: string;
  owner_id: string;
  title: string;
  cover_image_url: string | null;
  serial_status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};
type ChapterRow = {
  id: string;
  work_id: string;
  order_index: number;
  is_published: boolean;
  deleted_at: string | null;
  admin_blinded: boolean;
  price_tier: number | null;
  view_count: number;
  published_at: string | null;
  updated_at: string;
};

type FakeOptions = {
  works?: WorkRow[] | 'error';
  chapters?: ChapterRow[] | 'error';
  rpc?: (fn: string, args: Record<string, unknown>) => Res | Promise<Res>;
};

function fakeClient(opts: FakeOptions) {
  const queries: QueryCall[] = [];
  const rpcs: RpcCall[] = [];
  let inFlight = 0;
  let maxInFlight = 0;

  const client = {
    from(table: string) {
      const call: QueryCall = { table, select: '', eq: [], is: [], in: [], order: [], ranges: [] };
      queries.push(call);
      const run = (): Res => {
        const source = table === 'works' ? opts.works : opts.chapters;
        if (source === 'error') return { data: null, error: { message: 'boom' } };
        let rows = [...((source ?? []) as Record<string, unknown>[])];
        for (const [c, v] of call.eq) rows = rows.filter((r) => r[c] === v);
        for (const [c, v] of call.is) rows = rows.filter((r) => r[c] === v);
        for (const [c, vs] of call.in) rows = rows.filter((r) => vs.includes(r[c]));
        const range = call.ranges.at(-1);
        if (range) rows = rows.slice(range[0], range[1] + 1);
        return { data: rows, error: null };
      };
      const builder: Record<string, unknown> = {
        select: (s: string) => ((call.select = s), builder),
        eq: (c: string, v: unknown) => (call.eq.push([c, v]), builder),
        is: (c: string, v: unknown) => (call.is.push([c, v]), builder),
        in: (c: string, v: unknown[]) => (call.in.push([c, v]), builder),
        order: (c: string, o?: { ascending?: boolean }) => (call.order.push([c, o]), builder),
        range: (a: number, b: number) => (call.ranges.push([a, b]), builder),
        then: (resolve: (r: Res) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      };
      return builder;
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      rpcs.push({ fn, args });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((r) => setTimeout(r, 1));
        return opts.rpc ? await opts.rpc(fn, args) : { data: null, error: null };
      } finally {
        inFlight -= 1;
      }
    },
  };
  return {
    client: client as unknown as SupabaseClient,
    queries,
    rpcs,
    get maxInFlight() {
      return maxInFlight;
    },
  };
}

const ME = 'user-me';
const OTHER = 'user-other';

const work = (id: string, updatedAt: string, over: Partial<WorkRow> = {}): WorkRow => ({
  id,
  owner_id: ME,
  title: `작품 ${id}`,
  cover_image_url: null,
  serial_status: 'ongoing',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: updatedAt,
  deleted_at: null,
  ...over,
});

const chapter = (id: string, workId: string, orderIndex: number, over: Partial<ChapterRow> = {}): ChapterRow => ({
  id,
  work_id: workId,
  order_index: orderIndex,
  is_published: true,
  deleted_at: null,
  admin_blinded: false,
  price_tier: null,
  view_count: 10,
  published_at: '2026-02-01T00:00:00Z',
  updated_at: '2026-02-01T00:00:00Z',
  ...over,
});

const summary = (workId: string, over: Record<string, unknown> = {}) => ({
  workId,
  reachedReaders: 10,
  completionRate: 0.5,
  retentionRate: 0.25,
  sampleSufficient: true,
  ...over,
});

const metric = (chapterId: string, orderIndex: number, over: Record<string, unknown> = {}) => ({
  chapterId,
  orderIndex,
  reached: 4,
  completed: 2,
  completionRate: 0.5,
  nextOpened: 1,
  retentionRate: 0.5,
  ...over,
});

const dropoff = (chapterId: string) => ({
  chapterId,
  bucketCount: 20,
  buckets: [2, ...Array(19).fill(0)],
  reached: 4,
  completed: 2,
});

const ok = (data: unknown): Res => ({ data, error: null });
const fail = (message = 'rpc failed', code?: string): Res => ({ data: null, error: { message, code } });

/** Default RPC responder for a well-formed owner dataset. */
function defaultRpc(chaptersByWork: Record<string, ChapterRow[]>) {
  return (fn: string, args: Record<string, unknown>): Res => {
    if (fn === 'work_reading_metrics') return ok(summary(String(args.p_work_id)));
    if (fn === 'work_chapter_metrics') {
      const rows = chaptersByWork[String(args.p_work_id)] ?? [];
      return ok(rows.map((c) => metric(c.id, c.order_index)));
    }
    if (fn === 'author_work_bookmark_count') return ok(7);
    if (fn === 'chapter_dropoff') return ok(dropoff(String(args.p_chapter_id)));
    return fail('unknown rpc');
  };
}

// ---------------------------------------------------------------------------
// Task 1: works + chapters + card metrics
// ---------------------------------------------------------------------------

describe('loadDashboardWorks', () => {
  it('작품 0개면 ok + 빈 배열이고 RPC를 부르지 않는다', async () => {
    const fake = fakeClient({ works: [], chapters: [] });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    expect(result).toEqual({ status: 'ok', works: [] });
    expect(fake.rpcs).toHaveLength(0);
    expect(fake.queries.filter((q) => q.table === 'chapters')).toHaveLength(0);
  });

  it('owner_id·deleted_at 필터로 본인 작품만 조회하고 타인 행이 섞여도 버린다', async () => {
    const fake = fakeClient({
      works: [work('w1', '2026-03-01T00:00:00Z'), work('wx', '2026-03-05T00:00:00Z', { owner_id: OTHER })],
      chapters: [chapter('c1', 'w1', 1)],
      rpc: defaultRpc({}),
    });
    // Simulate RLS/filters leaking a foreign row: bypass eq filter by asking for the other owner's rows too.
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    const worksQuery = fake.queries.find((q) => q.table === 'works')!;
    expect(worksQuery.eq).toContainEqual(['owner_id', ME]);
    expect(worksQuery.is).toContainEqual(['deleted_at', null]);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.works.map((w) => w.id)).toEqual(['w1']);
    expect(fake.rpcs.every((r) => r.args.p_work_id !== 'wx')).toBe(true);
  });

  it('JS 단계에서도 owner_id가 다른 행은 제거한다(방어적 이중 검사)', async () => {
    const leaky = fakeClient({
      works: [work('w1', '2026-03-01T00:00:00Z'), work('wx', '2026-03-05T00:00:00Z', { owner_id: OTHER })],
      chapters: [],
      rpc: defaultRpc({}),
    });
    // Remove the eq filter effect by overriding `from` to ignore eq on works.
    const originalFrom = (leaky.client as unknown as { from: (t: string) => Record<string, unknown> }).from;
    (leaky.client as unknown as { from: (t: string) => unknown }).from = (t: string) => {
      const b = originalFrom(t);
      if (t === 'works') b.eq = () => b;
      return b;
    };
    const result = await loadDashboardWorks(leaky.client, { userId: ME });
    expect(result.status === 'ok' && result.works.map((w) => w.id)).toEqual(['w1']);
    expect(leaky.rpcs.map((r) => r.args.p_work_id)).toEqual(['w1']);
  });

  it('임시저장(공개 회차 0개) 작품도 남고, 최근 업데이트 내림차순으로 정렬한다', async () => {
    const fake = fakeClient({
      works: [
        work('old', '2026-01-10T00:00:00Z'),
        work('draft', '2026-03-10T00:00:00Z'),
        work('mid', '2026-02-10T00:00:00Z'),
      ],
      chapters: [
        chapter('d1', 'draft', 1, { is_published: false, published_at: null }),
        chapter('o1', 'old', 1),
        // chapter activity newer than the work row pushes `mid` to the top
        chapter('m1', 'mid', 1, { updated_at: '2026-04-01T00:00:00Z' }),
      ],
      rpc: defaultRpc({}),
    });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.works.map((w) => w.id)).toEqual(['mid', 'draft', 'old']);
    const draft = result.works.find((w) => w.id === 'draft')!;
    expect(draft.liveChapterCount).toBe(0);
    expect(draft.latestLiveChapter).toBeNull();
    expect(draft.chapters).toHaveLength(1);
    expect(draft.lastActivityAt).toBe('2026-03-10T00:00:00Z');
  });

  it('전체 회차(비공개·삭제·블라인드 포함)를 order_index,id 순으로 싣고 공개 회차 번호를 매긴다', async () => {
    const fake = fakeClient({
      works: [work('w1', '2026-03-01T00:00:00Z')],
      chapters: [
        chapter('c4', 'w1', 4, { price_tier: 30, published_at: '2026-02-20T00:00:00Z' }),
        chapter('c2', 'w1', 2, { deleted_at: '2026-02-02T00:00:00Z' }),
        chapter('c1', 'w1', 1),
        chapter('c3', 'w1', 3, { admin_blinded: true }),
        chapter('c5', 'w1', 5, { is_published: false, published_at: null }),
        chapter('c0b', 'w1', 0),
        chapter('c0a', 'w1', 0),
      ],
      rpc: defaultRpc({}),
    });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    if (result.status !== 'ok') throw new Error('expected ok');
    const w = result.works[0];
    expect(w.chapters.map((c) => c.id)).toEqual(['c0a', 'c0b', 'c1', 'c2', 'c3', 'c4', 'c5']);
    expect(w.chapters.find((c) => c.id === 'c2')).toMatchObject({ deleted: true, published: true });
    expect(w.chapters.find((c) => c.id === 'c3')).toMatchObject({ adminBlinded: true });
    expect(w.chapters.find((c) => c.id === 'c4')).toMatchObject({ priceTier: 30, viewCount: 10 });
    expect(w.liveChapterCount).toBe(4);
    expect(w.latestLiveChapter).toEqual({ id: 'c4', number: 4, publishedAt: '2026-02-20T00:00:00Z' });
  });

  it('회차 조회는 본문(content)을 select하지 않고 소유 작품 id로만 묶는다', async () => {
    const fake = fakeClient({
      works: [work('w1', '2026-03-01T00:00:00Z'), work('w2', '2026-03-02T00:00:00Z')],
      chapters: [chapter('c1', 'w1', 1)],
      rpc: defaultRpc({}),
    });
    await loadDashboardWorks(fake.client, { userId: ME });
    const chapterQueries = fake.queries.filter((q) => q.table === 'chapters');
    expect(chapterQueries.length).toBeGreaterThan(0);
    for (const q of chapterQueries) {
      expect(q.select).not.toMatch(/content|\*/);
      expect(q.in[0][0]).toBe('work_id');
      expect([...q.in[0][1]].sort()).toEqual(['w1', 'w2']);
    }
  });

  it('회차가 한 페이지(1000행)를 넘으면 range로 이어 읽는다', async () => {
    const many = Array.from({ length: 1205 }, (_, i) => chapter(`c${String(i).padStart(4, '0')}`, 'w1', i));
    const fake = fakeClient({ works: [work('w1', '2026-03-01T00:00:00Z')], chapters: many, rpc: defaultRpc({}) });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.works[0].chapters).toHaveLength(1205);
    expect(fake.queries.filter((q) => q.table === 'chapters').length).toBe(2);
  });

  it('카드 지표는 work_reading_metrics 파서 결과를 싣고, 작품별 실패는 그 카드만 error다', async () => {
    const fake = fakeClient({
      works: [
        work('ok', '2026-03-04T00:00:00Z'),
        work('rpcfail', '2026-03-03T00:00:00Z'),
        work('bad', '2026-03-02T00:00:00Z'),
        work('none', '2026-03-01T00:00:00Z'),
      ],
      chapters: [],
      rpc: (fn, args) => {
        const id = String(args.p_work_id);
        if (id === 'rpcfail') return fail();
        if (id === 'bad') return ok({ workId: id, reachedReaders: -1 });
        if (id === 'none') return ok(null);
        return ok(summary(id, { sampleSufficient: false, completionRate: null, retentionRate: null, reachedReaders: 3 }));
      },
    });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    if (result.status !== 'ok') throw new Error('expected ok');
    const byId = Object.fromEntries(result.works.map((w) => [w.id, w.cardMetrics]));
    expect(byId.ok).toEqual({
      status: 'ok',
      summary: { workId: 'ok', reachedReaders: 3, completionRate: null, retentionRate: null, sampleSufficient: false },
    });
    expect(byId.rpcfail).toEqual({ status: 'error' });
    expect(byId.bad).toEqual({ status: 'error' });
    expect(byId.none).toEqual({ status: 'ok', summary: null });
  });

  it('응답 workId가 요청 작품과 다르면 카드 지표 오류로 본다', async () => {
    const fake = fakeClient({
      works: [work('w1', '2026-03-01T00:00:00Z')],
      chapters: [],
      rpc: () => ok(summary('someone-else')),
    });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    expect(result.status === 'ok' && result.works[0].cardMetrics).toEqual({ status: 'error' });
  });

  it('카드 지표 RPC는 동시 호출 수를 제한한다', async () => {
    const works = Array.from({ length: 12 }, (_, i) => work(`w${i}`, `2026-03-${String(i + 1).padStart(2, '0')}T00:00:00Z`));
    const fake = fakeClient({ works, chapters: [], rpc: defaultRpc({}) });
    await loadDashboardWorks(fake.client, { userId: ME });
    expect(fake.rpcs.filter((r) => r.fn === 'work_reading_metrics')).toHaveLength(12);
    expect(fake.maxInFlight).toBeLessThanOrEqual(4);
  });

  it('작품 목록 조회 실패는 status error(목록 실패)로 구분한다', async () => {
    const fake = fakeClient({ works: 'error', chapters: [] });
    expect(await loadDashboardWorks(fake.client, { userId: ME })).toEqual({ status: 'error' });
    expect(fake.rpcs).toHaveLength(0);
  });

  it('회차 조회 실패도 목록 실패다(칩·번호를 틀리게 보여주지 않는다)', async () => {
    const fake = fakeClient({ works: [work('w1', '2026-03-01T00:00:00Z')], chapters: 'error' });
    expect(await loadDashboardWorks(fake.client, { userId: ME })).toEqual({ status: 'error' });
  });

  it('client가 throw해도 목록 실패로 감싼다', async () => {
    const client = {
      from() {
        throw new Error('network down');
      },
    } as unknown as SupabaseClient;
    expect(await loadDashboardWorks(client, { userId: ME })).toEqual({ status: 'error' });
  });

  it('알 수 없는 serial_status는 ongoing으로, completed는 그대로 둔다', async () => {
    const fake = fakeClient({
      works: [
        work('a', '2026-03-02T00:00:00Z', { serial_status: 'completed', cover_image_url: 'https://x/c.png' }),
        work('b', '2026-03-01T00:00:00Z', { serial_status: 'weird' }),
      ],
      chapters: [],
      rpc: defaultRpc({}),
    });
    const result = await loadDashboardWorks(fake.client, { userId: ME });
    if (result.status !== 'ok') throw new Error('expected ok');
    expect(result.works[0]).toMatchObject({ id: 'a', serialStatus: 'completed', coverImageUrl: 'https://x/c.png', title: '작품 a' });
    expect(result.works[1].serialStatus).toBe('ongoing');
  });
});

// ---------------------------------------------------------------------------
// Task 2: selection + owner KPI/dropoff RPCs
// ---------------------------------------------------------------------------

function dashboardWork(id: string, chapters: Partial<DashboardWork['chapters'][number]>[]): DashboardWork {
  const full = chapters.map((c, i) => ({
    id: `${id}-c${i}`,
    orderIndex: i,
    published: true,
    deleted: false,
    adminBlinded: false,
    priceTier: null,
    viewCount: 0,
    publishedAt: '2026-02-01T00:00:00Z',
    updatedAt: '2026-02-01T00:00:00Z',
    ...c,
  }));
  return {
    id,
    title: id,
    coverImageUrl: null,
    serialStatus: 'ongoing',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    lastActivityAt: '2026-01-01T00:00:00Z',
    chapters: full,
    liveChapterCount: full.filter((c) => c.published && !c.deleted && !c.adminBlinded).length,
    latestLiveChapter: null,
    cardMetrics: { status: 'ok', summary: null },
  };
}

describe('resolveSelectedWork / resolveSelectedChapter', () => {
  const a = dashboardWork('wa', [{}, {}, { published: false }]);
  const b = dashboardWork('wb', [{}]);
  const empty = dashboardWork('we', []);

  it('목록에 있는 work 매개변수만 받고 없거나 타인 id면 첫(최근 업데이트) 작품으로 대체한다', () => {
    expect(resolveSelectedWork([a, b], 'wb')?.id).toBe('wb');
    expect(resolveSelectedWork([a, b], 'foreign-uuid')?.id).toBe('wa');
    expect(resolveSelectedWork([a, b], undefined)?.id).toBe('wa');
    expect(resolveSelectedWork([a, b], ['wb', 'wa'])?.id).toBe('wb');
    expect(resolveSelectedWork([a, b], 'WB')?.id).toBe('wb');
    expect(resolveSelectedWork([], 'wa')).toBeNull();
  });

  it('chapter 매개변수는 선택 작품의 공개 회차일 때만 받고, 아니면 마지막 공개 회차', () => {
    expect(resolveSelectedChapter(a, 'wa-c0')).toMatchObject({ id: 'wa-c0', number: 1 });
    expect(resolveSelectedChapter(a, 'wa-c2')).toMatchObject({ id: 'wa-c1', number: 2 }); // unpublished
    expect(resolveSelectedChapter(a, 'wb-c0')).toMatchObject({ id: 'wa-c1' }); // other work's chapter
    expect(resolveSelectedChapter(a, null)).toMatchObject({ id: 'wa-c1' });
    expect(resolveSelectedChapter(empty, 'x')).toBeNull();
  });
});

describe('loadDashboardSelection', () => {
  const w1 = dashboardWork('w1', [{}, {}, { deleted: true }, {}]);
  const w2 = dashboardWork('w2', [{}]);
  const draft = dashboardWork('wd', [{ published: false }]);

  const rpcFor = (over: Partial<Record<string, (args: Record<string, unknown>) => Res>> = {}) =>
    (fn: string, args: Record<string, unknown>): Res => {
      const custom = over[fn];
      if (custom) return custom(args);
      if (fn === 'work_chapter_metrics') {
        const workId = String(args.p_work_id);
        const source = [w1, w2, draft].find((w) => w.id === workId)!;
        return ok(source.chapters.filter((c) => c.published && !c.deleted).map((c) => metric(c.id, c.orderIndex)));
      }
      if (fn === 'author_work_bookmark_count') return ok(7);
      if (fn === 'chapter_dropoff') return ok(dropoff(String(args.p_chapter_id)));
      return fail();
    };

  it('작품이 없으면 null이고 RPC를 부르지 않는다', async () => {
    const fake = fakeClient({ rpc: rpcFor() });
    expect(await loadDashboardSelection(fake.client, { works: [], workParam: 'x', chapterParam: 'y' })).toBeNull();
    expect(fake.rpcs).toHaveLength(0);
  });

  it('선택 작품의 work_chapter_metrics·bookmark·선택 회차 dropoff만 호출한다', async () => {
    const fake = fakeClient({ rpc: rpcFor() });
    const sel = await loadDashboardSelection(fake.client, { works: [w1, w2], workParam: 'w2', chapterParam: null });
    expect(sel?.work.id).toBe('w2');
    expect(sel?.chapter).toMatchObject({ id: 'w2-c0', number: 1 });
    expect(fake.rpcs.map((r) => [r.fn, r.args]).sort()).toEqual(
      [
        ['author_work_bookmark_count', { p_work_id: 'w2' }],
        ['chapter_dropoff', { p_chapter_id: 'w2-c0' }],
        ['work_chapter_metrics', { p_work_id: 'w2' }],
      ].sort()
    );
    expect(sel?.stats).toEqual({ status: 'ok', chapterMetrics: [metric('w2-c0', 0)] });
    expect(sel?.bookmarks).toEqual({ status: 'ok', count: 7 });
    expect(sel?.dropoff).toEqual({ status: 'ok', chapterId: 'w2-c0', dropoff: dropoff('w2-c0') });
  });

  it('타인/없는 work·chapter id는 RPC 인자로 절대 쓰이지 않는다', async () => {
    const fake = fakeClient({ rpc: rpcFor() });
    const sel = await loadDashboardSelection(fake.client, {
      works: [w1, w2],
      workParam: 'foreign-work',
      chapterParam: 'foreign-chapter',
    });
    expect(sel?.work.id).toBe('w1');
    expect(sel?.chapter).toMatchObject({ id: 'w1-c3', number: 3 }); // last live (c2 deleted)
    const argValues = fake.rpcs.flatMap((r) => Object.values(r.args));
    expect(argValues).not.toContain('foreign-work');
    expect(argValues).not.toContain('foreign-chapter');
  });

  it('다른 작품의 회차 id를 chapter로 넣어도 선택 작품의 마지막 공개 회차로 대체한다', async () => {
    const fake = fakeClient({ rpc: rpcFor() });
    const sel = await loadDashboardSelection(fake.client, { works: [w1, w2], workParam: 'w1', chapterParam: 'w2-c0' });
    expect(sel?.chapter?.id).toBe('w1-c3');
    expect(fake.rpcs.find((r) => r.fn === 'chapter_dropoff')?.args).toEqual({ p_chapter_id: 'w1-c3' });
  });

  it('회차 전환: 유효한 chapter 매개변수면 그 회차 dropoff를 부른다', async () => {
    const fake = fakeClient({ rpc: rpcFor() });
    const sel = await loadDashboardSelection(fake.client, { works: [w1], workParam: 'w1', chapterParam: 'w1-c0' });
    expect(sel?.chapter).toMatchObject({ id: 'w1-c0', number: 1 });
    expect(sel?.dropoff).toMatchObject({ status: 'ok', chapterId: 'w1-c0' });
  });

  it('공개 회차가 없는 작품은 chapter·dropoff가 null이고 dropoff RPC를 부르지 않는다', async () => {
    const fake = fakeClient({ rpc: rpcFor() });
    const sel = await loadDashboardSelection(fake.client, { works: [draft], workParam: 'wd', chapterParam: 'wd-c0' });
    expect(sel?.chapter).toBeNull();
    expect(sel?.dropoff).toBeNull();
    expect(fake.rpcs.some((r) => r.fn === 'chapter_dropoff')).toBe(false);
    expect(sel?.stats).toEqual({ status: 'ok', chapterMetrics: [] });
  });

  it('dropoff 실패는 dropoff만 error이고 통계·선호작은 남는다', async () => {
    const fake = fakeClient({ rpc: rpcFor({ chapter_dropoff: () => fail() }) });
    const sel = await loadDashboardSelection(fake.client, { works: [w1], workParam: 'w1', chapterParam: null });
    expect(sel?.dropoff).toEqual({ status: 'error', chapterId: 'w1-c3' });
    expect(sel?.stats.status).toBe('ok');
    expect(sel?.bookmarks).toEqual({ status: 'ok', count: 7 });
  });

  it('dropoff DTO 불변식 위반(버킷 합 불일치·다른 회차 id)은 dropoff 오류다', async () => {
    const badSum = fakeClient({
      rpc: rpcFor({ chapter_dropoff: (args) => ok({ ...dropoff(String(args.p_chapter_id)), buckets: Array(20).fill(1) }) }),
    });
    expect((await loadDashboardSelection(badSum.client, { works: [w1], workParam: 'w1', chapterParam: null }))?.dropoff)
      .toEqual({ status: 'error', chapterId: 'w1-c3' });

    const wrongId = fakeClient({ rpc: rpcFor({ chapter_dropoff: () => ok(dropoff('w2-c0')) }) });
    expect((await loadDashboardSelection(wrongId.client, { works: [w1], workParam: 'w1', chapterParam: null }))?.dropoff)
      .toEqual({ status: 'error', chapterId: 'w1-c3' });
  });

  it('work_chapter_metrics 실패·파서 위반·타 작품 회차 포함은 통계 오류이고 선호작·dropoff는 남는다', async () => {
    const cases: Array<(args: Record<string, unknown>) => Res> = [
      () => fail('forbidden', '42501'),
      () => ok([{ chapterId: 'w1-c0', orderIndex: 0, reached: 1, completed: 5 }]),
      () => ok('not-an-array'),
      () => ok([metric('w2-c0', 0)]),
    ];
    for (const handler of cases) {
      const fake = fakeClient({ rpc: rpcFor({ work_chapter_metrics: handler }) });
      const sel = await loadDashboardSelection(fake.client, { works: [w1, w2], workParam: 'w1', chapterParam: null });
      expect(sel?.stats).toEqual({ status: 'error' });
      expect(sel?.bookmarks.status).toBe('ok');
      expect(sel?.dropoff?.status).toBe('ok');
    }
  });

  it('선호작 RPC 실패·잘못된 값은 bookmarks만 error다', async () => {
    const cases: Array<(args: Record<string, unknown>) => Res> = [
      () => fail('forbidden', '42501'),
      () => ok(-1),
      () => ok(1.5),
      () => ok('abc'),
      () => ok(null),
    ];
    for (const handler of cases) {
      const fake = fakeClient({ rpc: rpcFor({ author_work_bookmark_count: handler }) });
      const sel = await loadDashboardSelection(fake.client, { works: [w1], workParam: 'w1', chapterParam: null });
      expect(sel?.bookmarks).toEqual({ status: 'error' });
      expect(sel?.stats.status).toBe('ok');
    }
  });

  it('bigint가 문자열로 와도 안전 정수면 받는다', async () => {
    const fake = fakeClient({ rpc: rpcFor({ author_work_bookmark_count: () => ok('42') }) });
    const sel = await loadDashboardSelection(fake.client, { works: [w1], workParam: 'w1', chapterParam: null });
    expect(sel?.bookmarks).toEqual({ status: 'ok', count: 42 });
  });

  it('rpc가 throw해도 해당 영역만 error다', async () => {
    const fake = fakeClient({
      rpc: (fn, args) => {
        if (fn === 'work_chapter_metrics') throw new Error('network');
        return rpcFor()(fn, args);
      },
    });
    const sel = await loadDashboardSelection(fake.client, { works: [w1], workParam: 'w1', chapterParam: null });
    expect(sel?.stats).toEqual({ status: 'error' });
    expect(sel?.bookmarks.status).toBe('ok');
  });
});

describe('loadAuthorDashboard', () => {
  it('작품 목록 → 선택 로드를 한 DTO로 묶는다', async () => {
    const chapters = [chapter('c1', 'w1', 1), chapter('c2', 'w1', 2)];
    const fake = fakeClient({
      works: [work('w1', '2026-03-01T00:00:00Z'), work('w0', '2026-02-01T00:00:00Z')],
      chapters,
      rpc: defaultRpc({ w1: chapters }),
    });
    const data = await loadAuthorDashboard(fake.client, { userId: ME, workParam: undefined, chapterParam: undefined });
    expect(data.works.status).toBe('ok');
    expect(data.selection?.work.id).toBe('w1');
    expect(data.selection?.chapter).toMatchObject({ id: 'c2', number: 2 });
    expect(data.selection?.bookmarks).toEqual({ status: 'ok', count: 7 });
  });

  it('목록 실패면 selection null이고 소유자 RPC를 부르지 않는다', async () => {
    const fake = fakeClient({ works: 'error', rpc: defaultRpc({}) });
    const data = await loadAuthorDashboard(fake.client, { userId: ME, workParam: 'w1', chapterParam: 'c1' });
    expect(data).toEqual({ works: { status: 'error' }, selection: null });
    expect(fake.rpcs).toHaveLength(0);
  });

  it('작품 0개면 works ok+빈 배열, selection null', async () => {
    const fake = fakeClient({ works: [], chapters: [] });
    expect(await loadAuthorDashboard(fake.client, { userId: ME })).toEqual({
      works: { status: 'ok', works: [] },
      selection: null,
    });
  });
});

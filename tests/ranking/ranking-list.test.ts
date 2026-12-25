import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listRankingSnapshot, type RankingListParams } from '@/lib/discovery/ranking-list';

type Row = Record<string, unknown>;

interface FakeDb {
  runs: Row[];
  entries: Row[];
  runError?: string;
  entryError?: string;
  penNames?: Record<string, string>;
  nameError?: string;
}

interface Call {
  table: string;
  select?: string;
  eq: [string, unknown][];
  in: [string, readonly unknown[]][];
  is: [string, unknown][];
  order: [string, boolean][];
  range?: [number, number];
  limit?: number;
}

function makeFake(db: FakeDb) {
  const calls: Call[] = [];
  const client = {
    rpc(fn: string, args: { p_owner_ids: string[] }) {
      calls.push({ table: `rpc:${fn}`, eq: [['p_owner_ids', args.p_owner_ids]], in: [], is: [], order: [] });
      if (db.nameError) return Promise.resolve({ data: null, error: { message: db.nameError } });
      const names = db.penNames ?? {};
      return Promise.resolve({
        data: args.p_owner_ids.filter((id) => id in names).map((id) => ({ owner_id: id, pen_name: names[id] })),
        error: null,
      });
    },
    from(table: string) {
      const call: Call = { table, eq: [], in: [], is: [], order: [] };
      calls.push(call);
      const builder = {
        select(columns: string) {
          call.select = columns;
          return builder;
        },
        eq(col: string, val: unknown) {
          call.eq.push([col, val]);
          return builder;
        },
        in(col: string, val: readonly unknown[]) {
          call.in.push([col, val]);
          return builder;
        },
        is(col: string, val: unknown) {
          call.is.push([col, val]);
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          call.order.push([col, opts?.ascending !== false]);
          return builder;
        },
        limit(n: number) {
          call.limit = n;
          return builder;
        },
        range(a: number, b: number) {
          call.range = [a, b];
          return builder;
        },
        then(resolve: (v: unknown) => unknown) {
          return Promise.resolve(execute(call)).then(resolve);
        },
      };
      return builder;
    },
  };

  function execute(call: Call) {
    if (call.table === 'ranking_snapshot_runs') {
      if (db.runError) return { data: null, error: { message: db.runError } };
      const kind = call.eq.find(([c]) => c === 'period_kind')?.[1];
      const rows = db.runs
        .filter((r) => r.period_kind === kind)
        .sort((a, b) => String(b.period_start).localeCompare(String(a.period_start)));
      return { data: rows.slice(0, call.limit ?? rows.length), error: null };
    }
    if (db.entryError) return { data: null, error: { message: db.entryError }, count: null };
    let rows = db.entries.filter((e) =>
      call.eq
        .filter(([c]) => !c.startsWith('works.'))
        .every(([c, v]) => e[c] === v)
    );
    rows = rows.filter((e) => call.in.every(([c, values]) => values.includes(e[c])));
    // 태그 조인(works.tagN.tag)은 작품에 달린 태그 목록에서 찾는다.
    const tagEq = call.eq.filter(([c]) => /^works\.tag\d+\.tag$/.test(c)).map(([, v]) => v);
    rows = rows.filter((e) => {
      const w = e.works as Row;
      return tagEq.every((tag) => ((w.tags as unknown[]) ?? []).includes(tag)) && call.is.every(([c, v]) => w[c.replace('works.', '')] === v) &&
        call.eq.filter(([c]) => c.startsWith('works.') && !/^works\.tag\d/.test(c)).every(([c, v]) => w[c.replace('works.', '')] === v);
    });
    const count = rows.length;
    rows = [...rows].sort((a, b) => {
      for (const [col, asc] of call.order) {
        const x = a[col] as number | string;
        const y = b[col] as number | string;
        if (x === y) continue;
        const cmp = x > y ? 1 : -1;
        return asc ? cmp : -cmp;
      }
      return 0;
    });
    if (call.range) rows = rows.slice(call.range[0], call.range[1] + 1);
    return { data: rows, error: null, count };
  }

  return { client: client as unknown as SupabaseClient, calls };
}

const RUN_OLD = { id: 'run-old', period_kind: 'weekly', period_start: '2026-11-02T00:00:00Z', period_end: '2026-11-09T00:00:00Z', generated_at: 'g1' };
const RUN_NEW = { id: 'run-new', period_kind: 'weekly', period_start: '2026-11-09T00:00:00Z', period_end: '2026-11-16T00:00:00Z', generated_at: 'g2' };

function entry(i: number, over: Row = {}, workOver: Row = {}): Row {
  return {
    run_id: 'run-new',
    work_id: `w${String(i).padStart(3, '0')}`,
    reached_readers: 10,
    completion_rate: 0.5,
    retention_rate: 0.5,
    overall_score: 1 - i / 1000,
    genre: '판타지',
    serial_status: 'ongoing',
    is_rookie: false,
    published_chapter_count: 12,
    works: { title: `작품${i}`, cover_image_url: null, deleted_at: null, admin_blinded: false, is_branch_draft: false, owner_id: 'owner-1', ...workOver },
    ...over,
  };
}

const base: RankingListParams = { sub: 'weekly', genres: [], tags: [], sort: 'overall', period: 'weekly', status: 'all', page: 1 };

describe('listRankingSnapshot', () => {
  it('run이 없으면 snapshot-missing', async () => {
    const { client } = makeFake({ runs: [], entries: [] });
    const r = await listRankingSnapshot(client, base);
    expect(r.emptyKind).toBe('snapshot-missing');
    expect(r.items).toEqual([]);
    expect(r.run).toBeNull();
  });

  it('run은 있고 0건이면 empty', async () => {
    const { client } = makeFake({ runs: [RUN_NEW], entries: [] });
    const r = await listRankingSnapshot(client, base);
    expect(r.emptyKind).toBe('empty');
    expect(r.run?.generatedAt).toBe('g2');
  });

  it('최신 run만 읽는다', async () => {
    const { client, calls } = makeFake({
      runs: [RUN_OLD, RUN_NEW],
      entries: [entry(1), entry(2, { run_id: 'run-old' })],
    });
    const r = await listRankingSnapshot(client, base);
    expect(calls[1].eq).toContainEqual(['run_id', 'run-new']);
    expect(r.items.map((i) => i.workId)).toEqual(['w001']);
    expect(r.run?.periodStart).toBe('2026-11-09T00:00:00Z');
  });

  it('공개 필터를 항상 건다', async () => {
    const { client, calls } = makeFake({
      runs: [RUN_NEW],
      entries: [entry(1), entry(2, {}, { deleted_at: 'x' }), entry(3, {}, { admin_blinded: true }), entry(4, {}, { is_branch_draft: true })],
    });
    const r = await listRankingSnapshot(client, base);
    expect(r.items.map((i) => i.workId)).toEqual(['w001']);
    expect(calls[1].is).toContainEqual(['works.deleted_at', null]);
    expect(calls[1].eq).toContainEqual(['works.admin_blinded', false]);
    expect(calls[1].eq).toContainEqual(['works.is_branch_draft', false]);
  });

  it('장르·루키·완결·연재 필터를 적용한다', async () => {
    const entries = [
      entry(1, { genre: '무협', is_rookie: true, serial_status: 'completed' }),
      entry(2, { genre: '무협', is_rookie: false, serial_status: 'ongoing' }),
      entry(3, { genre: '판타지', is_rookie: true, serial_status: 'ongoing' }),
    ];
    const { client } = makeFake({ runs: [RUN_NEW], entries });
    const ids = async (p: Partial<RankingListParams>) =>
      (await listRankingSnapshot(client, { ...base, ...p })).items.map((i) => i.workId);
    expect(await ids({ genres: ['무협'] })).toEqual(['w001', 'w002']);
    expect(await ids({ genres: ['무협', '판타지'] })).toEqual(['w001', 'w002', 'w003']);
    expect(await ids({ genres: ['공포'] })).toEqual([]);
    expect(await ids({ sub: 'rookie' })).toEqual(['w001', 'w003']);
    expect(await ids({ sub: 'completed', status: 'completed' })).toEqual(['w001']);
    expect(await ids({ status: 'ongoing' })).toEqual(['w002', 'w003']);
    expect(await ids({ sub: 'completed', status: 'ongoing' })).toEqual(['w001']);
  });

  it('태그는 모두 달린 작품만 남기고, 거른 목록의 순위를 1부터 다시 매긴다', async () => {
    const entries = [
      entry(1, {}, { tags: ['성장'] }),
      entry(2, { genre: '무협' }, { tags: ['회귀', '성장'] }),
      entry(3, {}, { tags: ['회귀', '성장', '복수'] }),
      entry(4, {}, { tags: ['회귀', '성장'], admin_blinded: true }),
    ];
    const { client, calls } = makeFake({ runs: [RUN_NEW], entries });
    const both = await listRankingSnapshot(client, { ...base, tags: ['회귀', '성장'] });
    expect(both.items.map((i) => [i.rank, i.workId])).toEqual([[1, 'w002'], [2, 'w003']]);
    expect(both.total).toBe(2);
    expect(calls[1].select).toContain('tag0:work_tags!inner(tag), tag1:work_tags!inner(tag)');
    expect(calls[1].eq).toEqual(expect.arrayContaining([['works.tag0.tag', '회귀'], ['works.tag1.tag', '성장']]));

    const withGenre = await listRankingSnapshot(client, { ...base, genres: ['무협'], tags: ['회귀'] });
    expect(withGenre.items.map((i) => [i.rank, i.workId])).toEqual([[1, 'w002']]);

    const plain = makeFake({ runs: [RUN_NEW], entries });
    await listRankingSnapshot(plain.client, base);
    expect(plain.calls[1].select).not.toContain('work_tags');
  });

  it('선택 정렬 열 -> reached_readers -> work_id 순으로 정렬하고 순위를 1부터 매긴다', async () => {
    const entries = [
      entry(1, { completion_rate: 0.9, reached_readers: 5 }),
      entry(2, { completion_rate: 0.9, reached_readers: 20 }),
      entry(3, { completion_rate: 0.9, reached_readers: 20 }),
      entry(4, { completion_rate: 0.95, reached_readers: 6 }),
    ];
    const { client, calls } = makeFake({ runs: [RUN_NEW], entries });
    const r = await listRankingSnapshot(client, { ...base, sort: 'completion' });
    expect(calls[1].order).toEqual([['completion_rate', false], ['reached_readers', false], ['work_id', true]]);
    expect(r.items.map((i) => [i.rank, i.workId])).toEqual([[1, 'w004'], [2, 'w002'], [3, 'w003'], [4, 'w001']]);
    expect(r.items[0].completionPercent).toBe(95);
  });

  it('24개씩 누적하고 100위에서 멈춘다', async () => {
    const entries = Array.from({ length: 130 }, (_, i) => entry(i + 1));
    const { client, calls } = makeFake({ runs: [RUN_NEW], entries });

    const p1 = await listRankingSnapshot(client, base);
    expect(p1.items).toHaveLength(24);
    expect(p1.total).toBe(100);
    expect(p1.hasMore).toBe(true);

    const p2 = await listRankingSnapshot(client, { ...base, page: 2 });
    expect(p2.items).toHaveLength(48);
    expect(p2.items[0].rank).toBe(1);

    const p5 = await listRankingSnapshot(client, { ...base, page: 5 });
    expect(p5.items).toHaveLength(100);
    expect(p5.items[99].rank).toBe(100);
    expect(p5.hasMore).toBe(false);
    expect(calls.filter((c) => c.table === 'ranking_snapshot_entries').at(-1)?.range).toEqual([0, 99]);

    const p9 = await listRankingSnapshot(client, { ...base, page: 9 });
    expect(p9.items).toHaveLength(100);
    expect(p9.page).toBe(5);
    expect(p9.items.some((i) => i.workId === 'w101')).toBe(false);
  });

  it('100개 미만이면 마지막 페이지로 보정한다', async () => {
    const { client } = makeFake({ runs: [RUN_NEW], entries: Array.from({ length: 30 }, (_, i) => entry(i + 1)) });
    const r = await listRankingSnapshot(client, { ...base, page: 5 });
    expect(r.page).toBe(2);
    expect(r.items).toHaveLength(30);
    expect(r.hasMore).toBe(false);
  });

  it('필명은 공개 필명 RPC로 한 번에 받고, 없으면 작가로 대체하며 DB 오류는 던진다', async () => {
    const named = makeFake({
      runs: [RUN_NEW],
      entries: [entry(1, {}, { owner_id: 'a' }), entry(2, {}, { owner_id: 'b' }), entry(3, {}, { owner_id: 'a' })],
      penNames: { a: '가람' },
    });
    const r = await listRankingSnapshot(named.client, base);
    expect(r.items.map((i) => i.authorName)).toEqual(['가람', '작가', '가람']);
    const rpcCalls = named.calls.filter((c) => c.table === 'rpc:ranking_public_pen_names');
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].eq[0][1]).toEqual(['a', 'b']);

    const { client } = makeFake({ runs: [RUN_NEW], entries: [entry(1)], penNames: { 'owner-1': ' ' } });
    expect((await listRankingSnapshot(client, base)).items[0].authorName).toBe('작가');
    await expect(
      listRankingSnapshot(makeFake({ runs: [RUN_NEW], entries: [entry(1)], nameError: 'names' }).client, base)
    ).rejects.toThrow('names');

    await expect(listRankingSnapshot(makeFake({ runs: [], entries: [], runError: 'boom' }).client, base)).rejects.toThrow('boom');
    await expect(
      listRankingSnapshot(makeFake({ runs: [RUN_NEW], entries: [], entryError: 'bad' }).client, base)
    ).rejects.toThrow('bad');
  });

  it('hall은 DB를 호출하지 않는다', async () => {
    const { client, calls } = makeFake({ runs: [RUN_NEW], entries: [] });
    const r = await listRankingSnapshot(client, { ...base, sub: 'hall' });
    expect(r.items).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});

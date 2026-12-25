import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listFeed } from '@/lib/discovery/actions';
import {
  WORK_AUTHOR_NAME_BATCH_SIZE,
  WORK_LIKE_QUERY_BATCH_SIZE,
  listWorkSeries,
} from '@/lib/discovery/work-list';
import { getLikeCount } from '@/lib/reader/likes';

// Phase 21 BUG-01: 작가 필명은 profiles 임베드가 아니라 owner_id + ranking_public_pen_names RPC로 채운다.

type Row = Record<string, unknown>;

function publishedChapter(order: number) {
  return {
    order_index: order,
    is_published: true,
    deleted_at: null,
    published_at: `2026-11-0${order}T00:00:00.000Z`,
    price_tier: 0,
    view_count: 10,
  };
}

function makeWork(idx: number, ownerId: string): Row {
  return {
    id: `w${String(idx).padStart(4, '0')}`,
    title: `작품${idx}`,
    cover_image_url: null,
    genre: '판타지',
    serial_status: 'ongoing',
    owner_id: ownerId,
    chapters: [publishedChapter(1), publishedChapter(2)],
  };
}

function makeClient(opts: {
  works: Row[];
  penNames?: Record<string, string>;
  nameError?: { message: string } | null;
  likes?: Record<string, number>;
  likeError?: { message: string } | null;
}) {
  const likeCalls: string[][] = [];
  const selects: string[] = [];
  const rpcCalls: { name: string; args: { p_owner_ids: string[] } }[] = [];

  const worksBuilder = () => {
    let from = 0;
    let to = Number.MAX_SAFE_INTEGER;
    const builder = {
      select(cols: string) {
        selects.push(cols);
        return builder;
      },
      is: () => builder,
      eq: () => builder,
      order: () => builder,
      range(a: number, b: number) {
        from = a;
        to = b;
        return builder;
      },
      then(resolve: (v: unknown) => unknown) {
        return Promise.resolve({ data: opts.works.slice(from, to + 1), error: null }).then(resolve);
      },
    };
    return builder;
  };

  const client = {
    from(table: string) {
      if (table === 'works') return worksBuilder();
      throw new Error(`unexpected table ${table}`);
    },
    async rpc(name: string, args: { p_owner_ids: string[]; p_work_ids?: string[] }) {
      if (name === 'get_work_like_counts') {
        likeCalls.push(args.p_work_ids!);
        if (opts.likeError) return { data: null, error: opts.likeError };
        const data = args.p_work_ids!.filter((id) => opts.likes?.[id])
          .map((id) => ({ work_id: id, like_count: opts.likes![id] }));
        return { data, error: null };
      }
      rpcCalls.push({ name, args });
      if (opts.nameError) return { data: null, error: opts.nameError };
      const data = args.p_owner_ids
        .filter((id) => opts.penNames?.[id])
        .map((id) => ({ owner_id: id, pen_name: opts.penNames![id] }));
      return { data, error: null };
    },
  };

  return { client: client as unknown as SupabaseClient, selects, rpcCalls, likeCalls };
}

describe('listWorkSeries author pen names (Phase 21 BUG-01)', () => {
  it('selects owner_id without a profiles embed and fills pen names from the public RPC', async () => {
    const { client, selects, rpcCalls } = makeClient({
      works: [makeWork(1, 'a1'), makeWork(2, 'a2'), makeWork(3, 'a1')],
      penNames: { a1: '첫작가' },
    });

    const result = await listWorkSeries(client, {});

    expect(selects[0]).toContain('owner_id');
    expect(selects[0]).not.toContain('profiles(');
    expect(rpcCalls).toHaveLength(1);
    expect(rpcCalls[0].name).toBe('ranking_public_pen_names');
    expect(rpcCalls[0].args.p_owner_ids.sort()).toEqual(['a1', 'a2']);

    const byId = new Map(result.items.map((item) => [item.id, item.authorName]));
    expect(byId.get('w0001')).toBe('첫작가');
    expect(byId.get('w0003')).toBe('첫작가');
    expect(byId.get('w0002')).toBe('작가');
  });

  it('chunks distinct owner ids by the RPC input cap', async () => {
    const works = Array.from({ length: WORK_AUTHOR_NAME_BATCH_SIZE + 5 }, (_, idx) =>
      makeWork(idx + 1, `owner-${idx + 1}`)
    );
    const { client, rpcCalls } = makeClient({ works });

    await listWorkSeries(client, {});

    expect(rpcCalls.map((call) => call.args.p_owner_ids.length)).toEqual([
      WORK_AUTHOR_NAME_BATCH_SIZE,
      5,
    ]);
  });

  it('throws when the pen-name RPC fails so the page shows its error state', async () => {
    const { client } = makeClient({
      works: [makeWork(1, 'a1')],
      nameError: { message: 'rpc failed' },
    });

    await expect(listWorkSeries(client, {})).rejects.toThrow('rpc failed');
  });

  it('skips the RPC when there are no works', async () => {
    const { client, rpcCalls } = makeClient({ works: [] });

    const result = await listWorkSeries(client, {});

    expect(result.items).toEqual([]);
    expect(rpcCalls).toHaveLength(0);
  });
});

// A-08 (0076): 좋아요 행은 본인만 읽으므로 개수는 get_work_like_counts RPC로만 가져온다.
describe('like counts come from the aggregate RPC (A-08)', () => {
  const works = Array.from({ length: WORK_LIKE_QUERY_BATCH_SIZE + 5 }, (_, idx) => makeWork(idx + 1, 'a1'));

  it('listWorkSeries keeps one query per 150 works and sorts popular by the returned counts', async () => {
    const { client, likeCalls } = makeClient({ works, likes: { w0002: 1500, w0154: 3 } });

    const result = await listWorkSeries(client, { sort: 'popular' });

    expect(likeCalls.map((ids) => ids.length)).toEqual([WORK_LIKE_QUERY_BATCH_SIZE, 5]);
    expect(result.items[0]).toMatchObject({ id: 'w0002', likeCount: 1500 });
  });

  it('listFeed uses the same counts and batching', async () => {
    const { client, likeCalls } = makeClient({ works, likes: { w0002: 1500, w0154: 3 } });

    const rows = await listFeed(client, { sortMode: 'popular', sortBasis: 'likes' });

    expect(likeCalls.map((ids) => ids.length)).toEqual([150, 5]);
    expect(rows.slice(0, 3).map((row) => row.likeCount)).toEqual([1500, 3, 0]);
  });

  it('both lists fail loudly instead of showing 0 when the RPC errors', async () => {
    const { client } = makeClient({ works, likeError: { message: 'like rpc failed' } });

    await expect(listWorkSeries(client, {})).rejects.toThrow('like rpc failed');
    await expect(listFeed(client, { sortMode: 'latest' })).rejects.toThrow('like rpc failed');
  });

  it('getLikeCount reads one work and answers 0 when it has no likes', async () => {
    const { client } = makeClient({ works: [], likes: { w0001: 7 } });

    expect(await getLikeCount(client, { workId: 'w0001' })).toBe(7);
    expect(await getLikeCount(client, { workId: 'w0002' })).toBe(0);
  });
});

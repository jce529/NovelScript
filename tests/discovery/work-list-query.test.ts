import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  WORK_AUTHOR_NAME_BATCH_SIZE,
  listWorkSeries,
} from '@/lib/discovery/work-list';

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
}) {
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

  const likesBuilder = () => {
    const builder = {
      select: () => builder,
      in: () => builder,
      then(resolve: (v: unknown) => unknown) {
        return Promise.resolve({ data: [], error: null }).then(resolve);
      },
    };
    return builder;
  };

  const client = {
    from(table: string) {
      if (table === 'works') return worksBuilder();
      if (table === 'work_likes') return likesBuilder();
      throw new Error(`unexpected table ${table}`);
    },
    async rpc(name: string, args: { p_owner_ids: string[] }) {
      rpcCalls.push({ name, args });
      if (opts.nameError) return { data: null, error: opts.nameError };
      const data = args.p_owner_ids
        .filter((id) => opts.penNames?.[id])
        .map((id) => ({ owner_id: id, pen_name: opts.penNames![id] }));
      return { data, error: null };
    },
  };

  return { client: client as unknown as SupabaseClient, selects, rpcCalls };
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

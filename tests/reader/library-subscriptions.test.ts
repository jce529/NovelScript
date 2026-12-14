import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSubscribedDate, listLibrarySubscriptions } from '../../lib/reader/library-subscriptions';

const UID = '11111111-1111-4111-8111-111111111111';
const aid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`;

interface Fixture {
  subs?: { work_id: string; notify: boolean; created_at: string }[];
  works?: { id: string; title: string; cover_image_url: string | null; serial_status: string }[];
  chapters?: { work_id: string; published_at: string | null }[];
  authors?: unknown[] | 'error';
  subsError?: boolean;
}

interface FilterCall { table: string; method: string; args: unknown[] }

function makeClient(f: Fixture) {
  const filters: FilterCall[] = [];
  const rpc = vi.fn(async (name: string) => {
    if (name !== 'list_my_author_subscriptions') return { data: null, error: { message: 'unexpected' } };
    if (f.authors === 'error') return { data: null, error: { message: 'boom' } };
    return { data: f.authors ?? [], error: null };
  });
  const from = vi.fn((table: string) => {
    const result = table === 'work_subscriptions'
      ? { data: f.subs ?? [], error: f.subsError ? { message: 'db down' } : null }
      : table === 'works' ? { data: f.works ?? [], error: null }
        : { data: f.chapters ?? [], error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'is']) {
      chain[m] = vi.fn((...args: unknown[]) => { filters.push({ table, method: m, args }); return chain; });
    }
    chain.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return chain;
  });
  const auth = { getUser: vi.fn(async () => ({ data: { user: { id: UID } }, error: null })) };
  return { client: { rpc, from, auth } as unknown as SupabaseClient, rpc, filters };
}

const authorRow = (n: number, penName: string | null, notify = true, day = 10) => ({
  authorId: aid(n), penName, notify, subscribedAt: `2026-12-${String(day).padStart(2, '0')}T03:00:00Z`,
});

describe('listLibrarySubscriptions (22-04, LIB-04)', () => {
  it('keeps notify=false work and author rows in the lists', async () => {
    const { client } = makeClient({
      subs: [
        { work_id: 'w1', notify: false, created_at: '2026-12-01T00:00:00Z' },
        { work_id: 'w2', notify: true, created_at: '2026-12-02T00:00:00Z' },
      ],
      works: [
        { id: 'w1', title: '꺼진 작품', cover_image_url: null, serial_status: 'ongoing' },
        { id: 'w2', title: '켜진 작품', cover_image_url: 'c.png', serial_status: 'completed' },
      ],
      chapters: [{ work_id: 'w1', published_at: '2026-11-30T00:00:00Z' }, { work_id: 'w1', published_at: '2026-12-03T00:00:00Z' }],
      authors: [authorRow(1, '꺼진 작가', false), authorRow(2, '켜진 작가', true)],
    });
    const res = await listLibrarySubscriptions(client, { userId: UID });
    expect(res.works.items.map((w) => [w.workId, w.notify])).toEqual([['w2', true], ['w1', false]]);
    const w1 = res.works.items.find((w) => w.workId === 'w1')!;
    expect(w1.publicChapterCount).toBe(2);
    expect(w1.lastPublishedAt).toBe('2026-12-03T00:00:00Z');
    expect(res.works.items.find((w) => w.workId === 'w2')!.completed).toBe(true);
    expect(res.authors!.items.map((a) => [a.penName, a.notify])).toEqual([['꺼진 작가', false], ['켜진 작가', true]]);
    expect(res.authors!.items.every((a) => a.linkable)).toBe(true);
  });

  it('skips works that are blinded or deleted (not returned by the works query)', async () => {
    const { client } = makeClient({
      subs: [{ work_id: 'gone', notify: true, created_at: '2026-12-01T00:00:00Z' }],
      works: [],
    });
    expect((await listLibrarySubscriptions(client, { userId: UID })).works.total).toBe(0);
  });

  it('pages work and author sections independently, 24 per page cumulative', async () => {
    const subs = Array.from({ length: 30 }, (_, i) => ({
      work_id: `w${i}`, notify: true, created_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    }));
    const works = subs.map((s) => ({ id: s.work_id, title: s.work_id, cover_image_url: null, serial_status: 'ongoing' }));
    const authors = Array.from({ length: 50 }, (_, i) => authorRow(i + 1, `작가${i}`));
    const { client } = makeClient({ subs, works, authors });

    const first = await listLibrarySubscriptions(client, { userId: UID });
    expect(first.works.items).toHaveLength(24);
    expect(first.works.hasMore).toBe(true);
    expect(first.authors!.items).toHaveLength(24);

    const second = await listLibrarySubscriptions(client, { userId: UID, workPage: '2', authorPage: 1 });
    expect(second.works.items).toHaveLength(30);
    expect(second.works.hasMore).toBe(false);
    expect(second.authors!.items).toHaveLength(24);

    const third = await listLibrarySubscriptions(client, { userId: UID, workPage: 'bad', authorPage: '3' });
    expect(third.works.page).toBe(1);
    expect(third.authors!.items).toHaveLength(50);
    expect(third.authors!.hasMore).toBe(false);
  });

  it('shows 알 수 없는 작가 without a link when penName is null, using a single RPC call', async () => {
    const { client, rpc } = makeClient({
      authors: [authorRow(1, null, false), authorRow(2, '공개 작가'), authorRow(3, null)],
    });
    const res = await listLibrarySubscriptions(client, { userId: UID });
    const items = res.authors!.items;
    expect(items[0]).toMatchObject({ penName: '알 수 없는 작가', linkable: false, notify: false });
    expect(items[1]).toMatchObject({ penName: '공개 작가', linkable: true });
    expect(items[2].linkable).toBe(false);
    expect(rpc.mock.calls.filter(([n]) => n === 'list_my_author_subscriptions')).toHaveLength(1);
  });

  it('formats the author meta as 구독한 날 YYYY.MM.DD in KST', async () => {
    expect(formatSubscribedDate('2026-12-10T16:00:00Z')).toBe('구독한 날 2026.12.11');
    const { client } = makeClient({ authors: [authorRow(1, '작가', true, 9)] });
    const res = await listLibrarySubscriptions(client, { userId: UID });
    expect(res.authors!.items[0].metaLabel).toBe('구독한 날 2026.12.09');
  });

  it('returns the works section with authors=null and a safe error when the author list fails', async () => {
    const { client } = makeClient({
      subs: [{ work_id: 'w1', notify: true, created_at: '2026-12-01T00:00:00Z' }],
      works: [{ id: 'w1', title: '작품', cover_image_url: null, serial_status: 'ongoing' }],
      authors: 'error',
    });
    const res = await listLibrarySubscriptions(client, { userId: UID });
    expect(res.works.items).toHaveLength(1);
    expect(res.authors).toBeNull();
    expect(res.authorsError).toBe('구독 설정을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  });

  it('keeps valid pen names even if a second RPC call would fail (only one call is made)', async () => {
    let call = 0;
    const base = makeClient({ authors: [authorRow(1, '작가')] });
    const rpc = vi.fn(async () => {
      call += 1;
      return call === 1 ? { data: [authorRow(1, '작가')], error: null } : { data: null, error: { message: 'x' } };
    });
    const client = { ...(base.client as unknown as object), rpc } as unknown as SupabaseClient;
    const res = await listLibrarySubscriptions(client, { userId: UID });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(res.authors!.items[0]).toMatchObject({ penName: '작가', linkable: true });
  });

  it('records the visibility filters used for works and chapters', async () => {
    const { client, filters } = makeClient({
      subs: [{ work_id: 'w1', notify: true, created_at: '2026-12-01T00:00:00Z' }],
      works: [{ id: 'w1', title: '작품', cover_image_url: null, serial_status: 'ongoing' }],
    });
    await listLibrarySubscriptions(client, { userId: UID });
    const f = (table: string, method: string) => filters.filter((c) => c.table === table && c.method === method).map((c) => c.args);
    expect(f('work_subscriptions', 'eq')).toContainEqual(['user_id', UID]);
    expect(f('works', 'in')).toContainEqual(['id', ['w1']]);
    expect(f('works', 'eq')).toContainEqual(['admin_blinded', false]);
    expect(f('works', 'is')).toContainEqual(['deleted_at', null]);
    expect(f('chapters', 'in')).toContainEqual(['work_id', ['w1']]);
    expect(f('chapters', 'eq')).toEqual(expect.arrayContaining([['is_published', true], ['admin_blinded', false]]));
    expect(f('chapters', 'is')).toContainEqual(['deleted_at', null]);
  });

  it('throws when the work subscription query fails', async () => {
    const { client } = makeClient({ subsError: true });
    await expect(listLibrarySubscriptions(client, { userId: UID })).rejects.toThrow('db down');
  });
});

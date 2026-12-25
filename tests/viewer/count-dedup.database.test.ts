import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, anonClient, createTestUser, deleteTestUserStrict, pgPool, signedInClient } from '../helpers/db';

/**
 * A-07 (0075): one person counts once per chapter per 24 hours and once per search term per 7 days,
 * only the app server may record, and concurrent calls cannot slip past either rule.
 * Runs against the live schema because concurrency needs committed rows; every row it writes is
 * keyed by this run's random ids and removed in afterAll.
 */
const token = () => randomBytes(32).toString('hex');
const stored = (kind: 'visitor' | 'network', value: string, target: string) =>
  createHash('sha256').update(`${kind}|${value}|${target}`).digest('hex');

describe('0075 view and search count dedup', () => {
  const admin = adminClient();
  // Letters only: a run of digits can look like a phone number, which search_safe_term refuses.
  const run = randomUUID().replace(/[\d-]/g, (c) => (c === '-' ? '' : String.fromCharCode(103 + Number(c)))).slice(0, 12);
  let sql: ReturnType<typeof pgPool>;
  let owner: { id: string; email?: string };
  let reader: { id: string; email?: string };
  let workId: string;
  let readerClient: SupabaseClient;
  let order = 0;
  const terms: string[] = [];

  async function newChapter(published = true): Promise<string> {
    const { data, error } = await admin.from('chapters')
      .insert({ work_id: workId, title: 'A-07', order_index: ++order }).select('id').single();
    if (error) throw error;
    if (published) await sql`update public.chapters set is_published = true where id = ${data.id}`;
    return data.id;
  }
  function newTerm(label: string): string {
    const term = `a07 ${label} ${run}`;
    terms.push(term);
    return term;
  }
  const view = async (chapterId: string, visitor: string, network: string | null, userId: string | null = null) => {
    const { data, error } = await admin.rpc('increment_chapter_view', {
      p_chapter_id: chapterId, p_user_id: userId, p_visitor: visitor, p_network: network,
    });
    if (error) throw error;
    return data as boolean;
  };
  const search = async (term: string, visitor: string, network: string | null) => {
    const { data, error } = await admin.rpc('record_search_query', { p_term: term, p_visitor: visitor, p_network: network });
    if (error) throw error;
    return data as boolean;
  };
  const views = async (chapterId: string) =>
    (await sql`select view_count from public.chapters where id = ${chapterId}`)[0].view_count as number;
  const searches = async (term: string) =>
    (await sql`select count(*)::int as n from public.search_queries where term = ${term}`)[0].n as number;

  beforeAll(async () => {
    sql = pgPool(2);
    [owner, reader] = await Promise.all([createTestUser(), createTestUser()]);
    readerClient = await signedInClient(reader);
    // Inserted directly: create_work would also seed locked KB nodes that cannot be deleted again.
    [{ id: workId }] = await sql`insert into public.works (owner_id, title) values (${owner.id}, ${`A-07 ${run}`}) returning id`;
  });

  afterAll(async () => {
    try {
      // Every mark of this run was stored under a target created here.
      for (const { visitor, target } of used) {
        await sql`delete from public.count_dedup_marks where visitor_hash = ${stored('visitor', visitor, target)}`;
      }
      if (terms.length) await sql`delete from public.search_queries where term in ${sql(terms)}`;
      if (workId) {
        await sql`delete from public.chapters where work_id = ${workId}`;
        await sql`delete from public.works where id = ${workId}`;
      }
    } finally {
      await sql.end();
    }
    for (const user of [owner, reader]) if (user) await deleteTestUserStrict(user.id);
  });

  /** Marks to clean up: visitor value and target of each call that may have stored one. */
  const used: { visitor: string; target: string }[] = [];
  const visitorFor = (...on: string[]) => {
    const visitor = token();
    for (const target of on) used.push({ visitor, target });
    return visitor;
  };

  it('refuses direct calls with the public key, guest or signed in, old and new signatures', async () => {
    const chapterId = await newChapter();
    const term = newTerm('direct');
    for (const client of [anonClient(), readerClient]) {
      for (const [name, args] of [
        ['increment_chapter_view', { p_chapter_id: chapterId }],
        ['increment_chapter_view', { p_chapter_id: chapterId, p_user_id: null, p_visitor: token(), p_network: token() }],
        ['record_search_query', { p_term: term }],
        ['record_search_query', { p_term: term, p_visitor: token(), p_network: token() }],
        ['claim_count_mark', { p_target: 'x', p_visitor: token(), p_network: null, p_window: '1 hour' }],
      ] as const) {
        const { error } = await client.rpc(name, args);
        expect(error, name).not.toBeNull();
      }
      expect((await client.from('count_dedup_marks').select('visitor_hash')).error?.code).toBe('42501');
    }
    expect(await views(chapterId)).toBe(0);
    expect(await searches(term)).toBe(0);
  });

  it('grants execute to service_role only, and nobody may call the helper or touch the table', async () => {
    const fns = await sql`select p.oid::regprocedure::text as sig,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service
      from pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.proname in ('increment_chapter_view', 'record_search_query', 'claim_count_mark') order by 1`;
    expect(fns.map((fn) => [fn.sig, fn.anon, fn.auth, fn.service])).toEqual([
      ['claim_count_mark(text,text,text,interval)', false, false, false],
      ['increment_chapter_view(uuid,uuid,text,text)', false, false, true],
      ['record_search_query(text,text,text)', false, false, true],
    ]);
    const [table] = await sql`select has_table_privilege('anon', 'public.count_dedup_marks', 'SELECT') as anon,
      has_table_privilege('authenticated', 'public.count_dedup_marks', 'SELECT') as auth,
      has_table_privilege('service_role', 'public.count_dedup_marks', 'SELECT') as service`;
    expect(table).toEqual({ anon: false, auth: false, service: false });
  });

  it('counts a guest once per chapter, and again on another chapter or after the window', async () => {
    const [first, second] = [await newChapter(), await newChapter()];
    const visitor = visitorFor(`view:${first}`, `view:${second}`);
    const network = token();
    expect(await view(first, visitor, network)).toBe(true);
    expect(await view(first, visitor, network)).toBe(false);
    // A different spelling of the same id is the same chapter.
    expect(await view(first.toUpperCase(), visitor, network)).toBe(false);
    expect(await view(`{${first.replaceAll('-', '')}}`, visitor, network)).toBe(false);
    expect(await view(second, visitor, network)).toBe(true);
    expect([await views(first), await views(second)]).toEqual([1, 1]);

    const mark = stored('visitor', visitor, `view:${first}`);
    const [row] = await sql`select network_hash, extract(epoch from expires_at - now())::int as left
      from public.count_dedup_marks where visitor_hash = ${mark}`;
    expect(row.network_hash).toBe(stored('network', network, `view:${first}`));
    expect(row.left).toBeGreaterThan(86_400 - 600);
    expect(row.left).toBeLessThanOrEqual(86_400);

    await sql`update public.count_dedup_marks set expires_at = now() - interval '1 second' where visitor_hash = ${mark}`;
    expect(await view(first, visitor, network)).toBe(true);
    expect(await views(first)).toBe(2);
  });

  it('counts a signed-in reader once, never the author, and never an unpublished chapter', async () => {
    const [chapterId, draft] = [await newChapter(), await newChapter(false)];
    const target = `view:${chapterId}`;
    const mine = visitorFor(target);
    expect(await view(chapterId, mine, null, reader.id)).toBe(true);
    expect(await view(chapterId, mine, null, reader.id)).toBe(false);
    const author = visitorFor(target);
    expect(await view(chapterId, author, null, owner.id)).toBe(false);
    expect(await view(draft, visitorFor(`view:${draft}`), token())).toBe(false);
    expect([await views(chapterId), await views(draft)]).toEqual([1, 0]);
    // A refused view leaves no mark behind.
    expect(await sql`select 1 from public.count_dedup_marks where visitor_hash = ${stored('visitor', author, target)}`).toHaveLength(0);
  });

  it('caps one network at 5 guests per chapter while other networks still count', async () => {
    const chapterId = await newChapter();
    const network = token();
    const results: boolean[] = [];
    for (let i = 0; i < 7; i += 1) results.push(await view(chapterId, visitorFor(`view:${chapterId}`), network));
    expect(results).toEqual([true, true, true, true, true, false, false]);
    expect(await view(chapterId, visitorFor(`view:${chapterId}`), token())).toBe(true);
    expect(await views(chapterId)).toBe(6);
  });

  it('holds both rules under concurrent calls', async () => {
    const [same, many] = [await newChapter(), await newChapter()];
    const visitor = visitorFor(`view:${same}`);
    const network = token();
    const repeated = await Promise.all(Array.from({ length: 10 }, () => view(same, visitor, network)));
    expect(repeated.filter(Boolean)).toHaveLength(1);
    const visitors = Array.from({ length: 12 }, () => visitorFor(`view:${many}`));
    const crowd = await Promise.all(visitors.map((v) => view(many, v, network)));
    expect(crowd.filter(Boolean)).toHaveLength(5);
    // Separate networks do not lose updates to each other.
    const separate = await Promise.all(Array.from({ length: 8 }, () => view(many, visitorFor(`view:${many}`), token())));
    expect(separate.every(Boolean)).toBe(true);
    expect([await views(same), await views(many)]).toEqual([1, 13]);
  });

  it('records a term once per person for 7 days, so three searches by one person never make it popular', async () => {
    const term = newTerm('solo');
    const visitor = visitorFor(`search:${term}`);
    const network = token();
    const results = await Promise.all(Array.from({ length: 6 }, () => search(term, visitor, network)));
    expect(results.filter(Boolean)).toHaveLength(1);
    // Case, spaces and '#' normalize to the same term.
    expect(await search(`#${term.toUpperCase()}  `, visitor, network)).toBe(false);
    const [mark] = await sql`select extract(epoch from expires_at - now())::int as left
      from public.count_dedup_marks where visitor_hash = ${stored('visitor', visitor, `search:${term}`)}`;
    expect(mark.left).toBeGreaterThan(7 * 86_400 - 600);
    expect(mark.left).toBeLessThanOrEqual(7 * 86_400);
    const popular = async () => (await sql`select search_count::int as n from public.list_popular_search_terms(20) where term = ${term}`);
    expect(await popular()).toHaveLength(0);
    expect(await searches(term)).toBe(1);

    for (let i = 0; i < 6; i += 1) await search(term, visitorFor(`search:${term}`), network);
    expect(await searches(term)).toBe(5);
    expect(await search('me@test.com', token(), token())).toBe(false);
  });

  it('removes expired marks as new ones arrive and rejects malformed identifiers', async () => {
    const chapterId = await newChapter();
    const expired = createHash('sha256').update(`expired-${run}`).digest('hex');
    await sql`insert into public.count_dedup_marks(visitor_hash, expires_at) values (${expired}, now() - interval '400 days')`;
    expect(await view(chapterId, visitorFor(`view:${chapterId}`), token())).toBe(true);
    expect(await sql`select 1 from public.count_dedup_marks where visitor_hash = ${expired}`).toHaveLength(0);
    for (const [visitor, network] of [['203.0.113.7', token()], [token(), '203.0.113.7']]) {
      await expect(view(chapterId, visitor, network)).rejects.toMatchObject({ code: '22023' });
    }
    expect(await views(chapterId)).toBe(1);
  });
});

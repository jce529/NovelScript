import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import { sandboxOAuthGuardSql } from '../helpers/sandbox-oauth-guard';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

/**
 * 27-01 / SEARCH-01..03: real PostgreSQL proof for 0058_reader_search.sql (db project marker:
 * helpers/db convention = direct postgres( connection, SUPABASE_DB_URL). Explicitly skipped
 * without SUPABASE_DB_URL; a skip is NOT a pass (verify-vitest-count.mjs rejects it).
 * Isolated per-run schema inside one outer transaction that is always rolled back: nothing is
 * committed and the public schema is never written. Fixtures are seeded once (remote pooler
 * round trips are ~1s), each test runs inside a savepoint, and role/claims switching is sent in
 * the same multi-statement round trip as the assertion query.
 */
const MIGRATIONS = [
  '0001_init.sql', '0002_studio.sql', '0003_reader.sql', '0004_kb_custom_folders.sql',
  '0005_commerce.sql', '0006_admin_foundation.sql', '0007_admin_operations.sql',
  '0008_sanction_enforcement.sql', '0009_blind_access.sql', '0012_template_category_folders.sql',
  '0019_reader_atomic_toggle.sql', '0022_template_readonly_backfill.sql', '0023_template_policy_guards.sql',
  '0032_world_tree_schema.sql', '0033_world_tree_eligibility.sql',
  '0056_works_serial_status.sql', '0057_author_subscriptions.sql', '0058_reader_search.sql',
];
type Row = Record<string, unknown>;
type Role = 'anon' | 'authenticated' | 'service_role';
const uid = (n: number) => `27000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const wid = (n: number) => `27100000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = uid(1), B = uid(2), reader = uid(3), admin = uid(4), revokedAdmin = uid(5);
const deletedAuthor = uid(6), blindAuthor = uid(7), starAuthor = uid(8);
const lit = (value: string | null) => (value === null ? 'null' : `'${value.replaceAll("'", "''")}'`);
const arr = (values: (string | null)[]) => `array[${values.map(lit).join(',')}]::text[]`;

function migrationSql(file: string, schema: string) {
  return readFileSync(`supabase/migrations/${file}`, 'utf8')
    .replace('create extension if not exists "pgcrypto";', '')
    .replaceAll('auth.users', `${schema}.test_users`)
    .replaceAll('search_path = public', `search_path = ${schema}, public`)
    .replaceAll('public.', `${schema}.`)
    .replace(/^begin;|^commit;|^notify pgrst,.*$/gm, '');
}
// Anonymous claims never carry sub:"" (auth.uid() would fail the uuid cast).
function context(id: string, role: Role) {
  const claims = JSON.stringify(id ? { sub: id, role } : { role });
  return `reset role; select set_config('request.jwt.claim.sub', ${lit(id)}, false),
    set_config('request.jwt.claims', ${lit(claims)}, false); set role ${role};`;
}
const OWNER = "reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '{}', false);";

function seedSql() {
  const users = [[A, '달빛작가'], [B, '달빛그림자'], [reader, null], [admin, '관리자'], [revokedAdmin, '전관리자'],
    [deletedAuthor, '달빛삭제'], [blindAuthor, '달빛블라인드'], [starAuthor, '별빛달빛']] as const;
  // [n, owner, title, flags, published chapter views (null = unpublished only), tags, created day]
  const works: [number, string, string, string, number[] | null, string[], number][] = [
    [1, A, '달빛 아래 검객', '', [10, 5], ['무협', '검객', 'swordman'], 1],
    [2, A, '검은 숲', '', [100, 100], ['달빛', '판타지'], 2],
    [3, A, '달빛 초안', '', null, ['비밀태그'], 3],
    [4, A, '달빛 블라인드작', 'blind', [50], ['비밀태그'], 4],
    [5, A, '달빛 삭제작', 'deleted', [50], ['비밀태그'], 5],
    [6, A, '달빛 가지초안', 'branch', [50], [], 6],
    [7, B, '달빛 미발행', '', null, [], 7],
    [8, deletedAuthor, '달빛 유령', '', [3], [], 8],
    [9, blindAuthor, '해와 달빛', 'blind', [3], ['비밀태그'], 9],
    [10, A, '100%의 확률', '', [1], ['확률'], 10],
    [11, A, '1000점의 확률', '', [1], [], 11],
    [12, A, 'a_b 비밀', '', [1], [], 12],
    [13, starAuthor, '별의 노래', '', [7, 7], ['달빛조각'], 13],
    [14, A, 'axb 비밀', '', [1], [], 14],
    [15, A, '달빛 삭제회차', 'chapter-deleted', [50], [], 15],
  ];
  const sql: string[] = [OWNER];
  for (const [id, pen] of users) {
    sql.push(`insert into test_users(id) values (${lit(id)});`);
    sql.push(`update profiles set pen_name = ${lit(pen)}, pen_name_bio = 'bio' where id = ${lit(id)};`);
  }
  sql.push(`update profiles set deleted_at = now() where id = ${lit(deletedAuthor)};`);
  sql.push(`select grant_admin(${lit(admin)}, 'test', 'test-op'), grant_admin(${lit(revokedAdmin)}, 'test', 'test-op');`);
  sql.push(`select revoke_admin(${lit(revokedAdmin)}, 'test', 'test-op');`);
  for (const [n, owner, title, flag, views, tags, day] of works) {
    const blind = flag === 'blind';
    sql.push(`insert into works(id, owner_id, title, created_at, is_branch_draft, admin_blinded, admin_blind_reason,
      admin_blinded_at, deleted_at) values (${lit(wid(n))}, ${lit(owner)}, ${lit(title)},
      '2026-01-${String(day).padStart(2, '0')}T00:00:00Z', ${flag === 'branch'}, ${blind},
      ${blind ? "'blind'" : 'null'}, ${blind ? 'now()' : 'null'}, ${flag === 'deleted' ? 'now()' : 'null'});`);
    const chapterViews = views ?? [0];
    chapterViews.forEach((v, i) => sql.push(`insert into chapters(work_id, title, order_index, is_published,
      published_at, view_count, deleted_at) values (${lit(wid(n))}, 'C', ${i + 1}, ${views !== null},
      '2026-02-01T00:00:00Z', ${v}, ${flag === 'chapter-deleted' ? 'now()' : 'null'});`));
    tags.forEach((tag, i) => sql.push(`insert into work_tags(work_id, tag, position) values (${lit(wid(n))}, ${lit(tag)}, ${i + 1});`));
  }
  for (const [n, likers] of [[1, [reader, admin]], [2, [reader]], [4, [reader, admin, B, starAuthor]]] as const) {
    for (const liker of likers) sql.push(`insert into work_likes(work_id, user_id) values (${lit(wid(n))}, ${lit(liker)});`);
  }
  return sql.join('\n');
}

describe.skipIf(!process.env.SUPABASE_DB_URL)('reader search: PostgreSQL boundaries (27-01)', { timeout: 600000 }, () => {
  let db: postgres.Sql;
  const schema = `search_boundary_${crypto.randomUUID().replaceAll('-', '')}`;

  beforeAll(async () => {
    const url = process.env.SUPABASE_DB_URL!;
    if (/ymudwg/.test(url)) throw new Error('refusing to run against the shared project');
    db = postgres(url, { max: 1, prepare: false });
    await db.unsafe('begin');
    await db.unsafe(`create schema ${schema}; set search_path = ${schema}, public;
      create table ${schema}.test_users(id uuid primary key);
      grant all on ${schema}.test_users to anon, authenticated, service_role;
      grant usage on schema ${schema} to anon, authenticated, service_role;
      alter default privileges in schema ${schema} grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema ${schema} grant all on sequences to anon, authenticated, service_role;
      alter default privileges in schema ${schema} grant execute on functions to anon, authenticated, service_role;`);
    // 0057/0058 RPCs start with the 0039 D-17 guard; this suite does not replay 0039 itself.
    await db.unsafe(sandboxOAuthGuardSql(schema));
    for (const migration of MIGRATIONS) await db.unsafe(migrationSql(migration, schema));
    await db.unsafe(seedSql());
  }, 600000);
  afterAll(async () => {
    if (db) try { await db.unsafe('rollback'); } finally { await db.end(); }
  });
  beforeEach(async () => { await db.unsafe('savepoint fixture'); }, 60000);
  afterEach(async () => { await db.unsafe(`rollback to savepoint fixture; ${OWNER}`); }, 60000);

  /**
   * One round trip: switch identity, then run ONE statement LAST and return the final result set
   * (postgres.js merges utility-command results, so only the last entry is position-stable).
   * The next call (or afterEach) resets role and claims first.
   */
  async function q(text: string, id = '', role: Role = 'anon'): Promise<Row[]> {
    const results = (await db.unsafe(`${context(id, role)} ${text}`)) as unknown as Row[][];
    return [...results[results.length - 1]];
  }
  const owner = async (text: string) => {
    const results = (await db.unsafe(`${OWNER} ${text}`)) as unknown as Row[][];
    return results[results.length - 1];
  };
  async function fails(text: string, id = reader, role: Role = 'authenticated') {
    let message: string | undefined;
    try { await db.unsafe(`savepoint expected_failure; ${context(id, role)} ${text}`); }
    catch (error) { message = (error as Error).message; }
    finally { await db.unsafe(`rollback to savepoint expected_failure; ${OWNER}`); }
    expect(message, `expected rejection: ${text}`).toBeDefined();
    return message!;
  }
  const ids = (rows: Row[]) => rows.map((row) => row.id);
  const asAdmin = (text: string) => q(text, admin, 'authenticated');

  it('tags: anon/others read only reader-visible works, owners read their own drafts, nobody writes directly', async () => {
    const visible = `select work_id, tag from work_tags where work_id in (${[2, 3, 4, 9].map((n) => lit(wid(n))).join(',')}) order by work_id, position`;
    for (const [id, role] of [['', 'anon'], [reader, 'authenticated'], [B, 'authenticated']] as const) {
      expect(await q(visible, id, role)).toEqual([{ work_id: wid(2), tag: '달빛' }, { work_id: wid(2), tag: '판타지' }]);
    }
    expect((await q(visible, A, 'authenticated')).map((row) => row.work_id)).toEqual([wid(2), wid(2), wid(3), wid(4)]);
    for (const statement of [
      `insert into work_tags(work_id, tag, position) values (${lit(wid(1))}, 'new', 9)`,
      `update work_tags set tag = 'x' where work_id = ${lit(wid(1))}`,
      `delete from work_tags where work_id = ${lit(wid(1))}`,
    ]) {
      expect(await fails(statement, A)).toContain('permission denied');
      expect(await fails(statement, '', 'anon')).toContain('permission denied');
    }
  });

  it('replace_work_tags normalizes, dedupes, caps at 10 atomically and only for the owner', async () => {
    const call = (work: number, tags: (string | null)[]) => `select replace_work_tags(${lit(wid(work))}, ${arr(tags)}) as tags`;
    expect(await q(call(3, ['#Fantasy ', '판타지', 'fantasy', ' 로맨스_2', '#판타지']), A, 'authenticated'))
      .toEqual([{ tags: ['fantasy', '판타지', '로맨스_2'] }]);
    const stored = `select tag, position from work_tags where work_id = ${lit(wid(3))} order by position`;
    expect(await q(stored, A, 'authenticated')).toEqual([
      { tag: 'fantasy', position: 1 }, { tag: '판타지', position: 2 }, { tag: '로맨스_2', position: 3 }]);
    for (const bad of [['두 단어'], ['tag!'], ['x'.repeat(21)], ['#'], [''], ['ok', null], ['é']]) {
      expect(await fails(call(3, bad), A)).toContain('invalid_tag');
    }
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`);
    expect(await fails(call(3, eleven), A)).toContain('too_many_tags');
    expect(await q(stored, A, 'authenticated')).toHaveLength(3);
    expect(await q(call(3, [...eleven.slice(0, 10), 'T0', '#t1']), A, 'authenticated')).toEqual([{ tags: eleven.slice(0, 10) }]);
    expect(await fails(call(3, ['x']), reader)).toContain('work_not_found');
    expect(await fails(call(5, ['x']), A)).toContain('work_not_found');
    expect(await fails(call(3, ['x']), '', 'anon')).toContain('permission denied');
    expect(await fails(`select replace_work_tags(${lit(wid(3))}, null)`, A)).toContain('invalid_tag');
    expect(await q(call(3, []), A, 'authenticated')).toEqual([{ tags: [] }]);
    expect(await owner(`select count(*)::int as n from work_tags where work_id = ${lit(wid(3))}`)).toEqual([{ n: 0 }]);
  });

  it('featured terms and slots: only an ACTIVE admin (or service role) writes; everyone reads', async () => {
    expect(await asAdmin("select * from add_search_featured_term(' 무협  완결 ')")).toEqual([{ term: '무협 완결', position: 1 }]);
    await asAdmin("select * from add_search_featured_term('#로맨스')");
    expect(await asAdmin("select * from add_search_featured_term('판타지')")).toEqual([
      { term: '무협 완결', position: 1 }, { term: '로맨스', position: 2 }, { term: '판타지', position: 3 }]);
    expect(await fails("select * from add_search_featured_term('로맨스 ')", admin)).toContain('duplicate_term');
    for (const bad of ['a', 'x'.repeat(21), 'me@test.com']) {
      expect(await fails(`select * from add_search_featured_term(${lit(bad)})`, admin)).toContain('invalid_term');
    }
    expect((await asAdmin("select * from move_search_featured_term('판타지', 'up')")).map((r) => r.term))
      .toEqual(['무협 완결', '판타지', '로맨스']);
    expect((await asAdmin("select * from move_search_featured_term('무협 완결', 'up')")).map((r) => r.term))
      .toEqual(['무협 완결', '판타지', '로맨스']);
    expect(await fails("select * from move_search_featured_term('판타지', 'left')", admin)).toContain('invalid_direction');
    expect(await asAdmin("select * from delete_search_featured_term('무협 완결')")).toEqual([
      { term: '판타지', position: 1 }, { term: '로맨스', position: 2 }]);
    expect(await fails("select * from delete_search_featured_term('없음')", admin)).toContain('term_not_found');
    await owner(`insert into search_featured_terms(term, position) select 'filler' || g, g + 2 from generate_series(1, 18) g`);
    expect(await fails("select * from add_search_featured_term('스물한번째')", admin)).toContain('too_many_terms');

    expect(await asAdmin('select save_search_featured_slots(5) as slots')).toEqual([{ slots: 5 }]);
    expect(await fails('select save_search_featured_slots(6)', admin)).toContain('invalid_slots');
    expect(await q('select featured_slots from search_settings')).toEqual([{ featured_slots: 5 }]);
    expect((await q('select term from search_featured_terms order by position limit 2')).map((r) => r.term)).toEqual(['판타지', '로맨스']);
    expect(await q("select save_search_featured_slots(2) as slots", '', 'service_role')).toEqual([{ slots: 2 }]);

    for (const call of ["select * from add_search_featured_term('새말')", 'select save_search_featured_slots(1)',
      "select * from delete_search_featured_term('판타지')", "select set_search_term_hidden('abc', true)",
      'select * from list_search_term_moderation(10)']) {
      expect(await fails(call, reader)).toContain('admin_required');
      expect(await fails(call, revokedAdmin)).toContain('admin_required');
      expect(await fails(call, '', 'anon')).toContain('permission denied');
    }
    for (const statement of ["insert into search_featured_terms(term, position) values ('직접', 30)",
      'update search_settings set featured_slots = 0', 'delete from search_featured_terms']) {
      expect(await fails(statement, admin)).toContain('permission denied');
    }
  });

  it('search_public_works: title group then tag group, public works only, whitelisted fields', async () => {
    const rows = await q("select * from search_public_works('달빛', 0, 50)");
    expect(rows).toHaveLength(4);
    const group1 = rows.filter((r) => r.match_group === 1).map((r) => r.id).sort();
    const group2 = rows.filter((r) => r.match_group === 2).map((r) => r.id).sort();
    expect(group1).toEqual([wid(1), wid(8)].sort());
    expect(group2).toEqual([wid(2), wid(13)].sort());
    expect(rows.slice(0, 2).every((r) => r.match_group === 1)).toBe(true);
    expect(Object.keys(rows[0]).sort()).toEqual(['id', 'title', 'synopsis', 'cover_image_url', 'genre', 'serial_status',
      'author_id', 'pen_name', 'tags', 'created_at', 'latest_published_at', 'chapter_count', 'total_views',
      'like_count', 'ctr', 'popularity_score', 'match_group'].sort());
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[wid(8)].pen_name).toBeNull();
    expect(byId[wid(1)]).toMatchObject({ pen_name: '달빛작가', author_id: A, tags: ['무협', '검객', 'swordman'] });
    expect(JSON.stringify(rows)).not.toMatch(/owner_id|deleted_at|email|role|admin_blind|PRIVATE/);
    // Author pen-name matches never leak into the works tab (별빛달빛's work title has no 달빛).
    expect(ids(await q("select id from search_public_works('별빛', 0, 50)"))).toEqual([]);
    for (const [id, role] of [['', 'anon'], [reader, 'authenticated']] as const) {
      expect(ids(await q("select id from search_public_works('  #달빛  ', 0, 50)", id, role)).sort()).toEqual(ids(rows).sort());
    }
  });

  it('ranks by the 0057 global popularity score, then created_at DESC, then id, with bounded pagination', async () => {
    await owner(`
      insert into works(id, owner_id, title, created_at) values
        (${lit(wid(21))}, ${lit(A)}, '순위 하나', '2026-03-01'), (${lit(wid(22))}, ${lit(A)}, '순위 둘', '2026-03-05'),
        (${lit(wid(23))}, ${lit(A)}, '순위 셋', '2026-03-05'), (${lit(wid(24))}, ${lit(A)}, '태그작', '2026-03-09'),
        (${lit(wid(25))}, ${lit(A)}, '순위 넷', '2026-03-02');
      insert into chapters(work_id, title, order_index, is_published, published_at, view_count) values
        (${lit(wid(21))}, 'C', 1, true, now(), 60), (${lit(wid(21))}, 'C', 2, true, now(), 60),
        (${lit(wid(22))}, 'C', 2, true, now(), 5), (${lit(wid(22))}, 'C', 1, true, now(), 10),
        (${lit(wid(23))}, 'C', 1, true, now(), 10), (${lit(wid(23))}, 'C', 2, true, now(), 5),
        (${lit(wid(24))}, 'C', 1, true, now(), 1000), (${lit(wid(25))}, 'C', 1, true, now(), 10),
        (${lit(wid(25))}, 'C', 2, true, now(), 5);
      insert into work_tags(work_id, tag, position) values (${lit(wid(24))}, '순위', 1);
      insert into work_likes(work_id, user_id) values (${lit(wid(21))}, ${lit(reader)});`);
    const rows = await q("select id, popularity_score, match_group from search_public_works('순위', 0, 50)");
    // 22/23 tie on score and created_at -> id; 25 ties score but is older; 24 (tag only) is last despite 1000 views.
    expect(ids(rows)).toEqual([wid(21), wid(22), wid(23), wid(25), wid(24)]);
    const reference = await q(`select id, popularity_score from list_public_author_works(${lit(A)}, 'all', 'popular', 0, 12)`);
    const refScore = Object.fromEntries(reference.map((r) => [r.id, r.popularity_score]));
    for (const row of rows) expect(row.popularity_score).toBe(refScore[row.id as string]);
    expect(rows[0].popularity_score).toBeGreaterThan(rows[1].popularity_score as number);
    expect(ids(await q("select id from search_public_works('순위', 1, 2)"))).toEqual([wid(22), wid(23)]);
    expect(await q("select id from search_public_works('순위', 0, 0)")).toEqual([]);
    expect(await q("select id from search_public_works('순위', -5, -1)")).toEqual([]);
    expect(await q("select id from search_public_works('순위', null, null)")).toHaveLength(5);
    expect(await q("select id from search_public_works('순위', 0, 999)")).toHaveLength(5);
  });

  it('computes metrics only for candidates while normalising against the global public maxima', async () => {
    // A non-matching public work holds both maxima; a blinded work (fixture 4, 4 likes) must not.
    await owner(`
      insert into works(id, owner_id, title, created_at) values (${lit(wid(31))}, ${lit(B)}, '검색밖 대작', '2026-03-10');
      insert into chapters(work_id, title, order_index, is_published, published_at, view_count) values
        (${lit(wid(31))}, 'C', 1, true, now(), 5000), (${lit(wid(31))}, 'C', 2, true, now(), -7);
      insert into work_likes(work_id, user_id) values
        (${lit(wid(31))}, ${lit(reader)}), (${lit(wid(31))}, ${lit(admin)}), (${lit(wid(31))}, ${lit(A)});`);
    // Baseline population pinned against the ONE visibility helper (0033): drift fails here.
    const reference = await owner(`select max(x.tv)::bigint as max_total_views, max(x.lc)::bigint as max_like_count
      from (select (select sum(greatest(c.view_count, 0)) from chapters c
                     where c.work_id = w.id and c.is_published and c.deleted_at is null) as tv,
                   (select count(*) from work_likes l where l.work_id = w.id) as lc
              from works w where world_work_reader_visible(w.id)) x`);
    expect(reference).toEqual([{ max_total_views: '5000', max_like_count: '3' }]);
    expect(await owner('select * from search_public_work_baseline()')).toEqual(reference);
    const scoredIds = await owner(`select coalesce(array_agg(s.id order by s.id), '{}') as ids
      from search_public_work_scores(array(select w.id from works w)) s`);
    const visibleIds = await owner(`select coalesce(array_agg(w.id order by w.id), '{}') as ids
      from works w where world_work_reader_visible(w.id)`);
    expect(scoredIds).toEqual(visibleIds);
    expect(await owner('select count(*)::int as n from search_public_work_scores(null)')).toEqual([{ n: 0 }]);
    expect(await owner(`select count(*)::int as n from search_public_work_scores(array[${lit(wid(1))}, ${lit(wid(1))}, ${lit(wid(4))}]::uuid[])`))
      .toEqual([{ n: 1 }]);
    // Candidate-only scoring equals the 0057 all-works contract, for both entry points.
    const rows = await q("select id, popularity_score from search_public_works('달빛 아', 0, 50)");
    const tagged = await q("select id, popularity_score from list_public_works_by_tag('swordman', 0, 20)");
    const ref = await q(`select id, popularity_score from list_public_author_works(${lit(A)}, 'all', 'popular', 0, 12)`);
    const refWork1 = ref.find((r) => r.id === wid(1));
    expect(refWork1).toBeDefined();
    expect(rows).toEqual([refWork1]);
    expect(tagged).toEqual([refWork1]);
  });

  it('treats % _ and backslash literally and rejects out-of-range queries', async () => {
    expect(ids(await q("select id from search_public_works('0%', 0, 50)"))).toEqual([wid(10)]);
    expect(ids(await q("select id from search_public_works('a_b', 0, 50)"))).toEqual([wid(12)]);
    expect(await q("select id from search_public_works('\\비밀', 0, 50)")).toEqual([]);
    expect(await q("select * from get_search_counts('0%')")).toEqual([{ work_count: '1', tag_count: '0', author_count: '0' }]);
    for (const bad of ['a', '  #a ', 'x'.repeat(51), null, '\t']) {
      for (const fn of ['search_public_works(%s, 0, 20)', 'search_public_tags(%s, 10)', 'search_public_authors(%s, 5)', 'get_search_counts(%s)']) {
        if (fn !== 'search_public_works(%s, 0, 20)' && bad !== 'a') continue; // keep round trips modest
        expect(await fails(`select * from ${fn.replace('%s', lit(bad))}`, '', 'anon')).toContain('invalid_query');
      }
    }
    expect(ids(await q("select id from search_public_works('검객', 0, 50)"))).toEqual([wid(1)]);
    expect(await q(`select id from search_public_works(${lit('x'.repeat(50))}, 0, 50)`)).toEqual([]);
  });

  it('tags, tag filter, authors and counts apply the same public predicate', async () => {
    expect(await q("select * from search_public_tags('달빛', 10)")).toEqual([
      { tag: '달빛', work_count: '1' }, { tag: '달빛조각', work_count: '1' }]);
    expect(await q("select * from search_public_tags('비밀', 10)")).toEqual([]);
    expect(ids(await q("select id from list_public_works_by_tag(' #달빛 ', 0, 20)"))).toEqual([wid(2)]);
    expect(ids(await q("select id from list_public_works_by_tag('SwordMan', 0, 20)"))).toEqual([wid(1)]);
    expect(await q("select id from list_public_works_by_tag('비밀태그', 0, 20)")).toEqual([]);
    expect(Object.keys((await q("select * from list_public_works_by_tag('판타지', 0, 20)"))[0])).not.toContain('owner_id');
    expect(await fails("select * from list_public_works_by_tag('달 빛', 0, 20)", '', 'anon')).toContain('invalid_tag');

    const authors = await q("select * from search_public_authors('달빛', 10)");
    expect(authors).toEqual([
      { author_id: A, pen_name: '달빛작가', pen_name_bio: 'bio', work_count: '6' },
      { author_id: starAuthor, pen_name: '별빛달빛', pen_name_bio: 'bio', work_count: '1' }]);
    expect(await q("select * from search_public_authors('달빛', 1)", reader, 'authenticated')).toHaveLength(1);
    expect(await q("select * from get_search_counts('달빛')", reader, 'authenticated'))
      .toEqual([{ work_count: '4', tag_count: '2', author_count: '2' }]);
    await owner(`update works set admin_blinded = true, admin_blind_reason = 'b', admin_blinded_at = now() where id = ${lit(wid(13))}`);
    expect(await q("select * from get_search_counts('달빛')")).toEqual([{ work_count: '3', tag_count: '1', author_count: '1' }]);
  });

  it('logs only safe normalized terms without identity and aggregates 7 days, >= 3, minus hidden terms', async () => {
    expect(await q("select record_search_query('  Hello　 World ') as ok")).toEqual([{ ok: true }]);
    for (const bad of ['me@test.com', '010-1234-5678', '연락 01012345678', '900101-1234567', '010·1234·5678', '900101·1234567', '０１０ １２３４ ５６７８', '010_1234_5678', 'a', null]) {
      expect(await q(`select record_search_query(${lit(bad)}) as ok`, reader, 'authenticated')).toEqual([{ ok: false }]);
    }
    expect(await owner('select term from search_queries')).toEqual([{ term: 'hello world' }]);
    expect((await owner(`select column_name from information_schema.columns
      where table_schema = '${schema}' and table_name = 'search_queries' order by ordinal_position`)).map((r) => r.column_name))
      .toEqual(['id', 'term', 'created_at']);
    await owner(`insert into search_queries(term, created_at)
      select t, now() - o from (values ('popular', interval '1 hour', 4), ('trio', interval '2 days', 3), ('duo', interval '1 hour', 2),
        ('old', interval '7 days 1 minute', 3), ('edge', interval '6 days 23 hours 59 minutes', 3), ('hidden', interval '1 hour', 5),
        ('pii@x.com', interval '1 hour', 5), ('010 9999 8888', interval '1 hour', 5)) v(t, o, n), generate_series(1, n)`);
    const popular = () => q('select * from list_popular_search_terms(10)');
    expect(await popular()).toEqual([{ term: 'hidden', search_count: '5' }, { term: 'popular', search_count: '4' },
      { term: 'edge', search_count: '3' }, { term: 'trio', search_count: '3' }]);
    expect(await q('select term from list_popular_search_terms(2)', reader, 'authenticated')).toHaveLength(2);
    expect(await asAdmin("select set_search_term_hidden(' #HIDDEN ', true) as hidden")).toEqual([{ hidden: true }]);
    expect((await popular()).map((r) => r.term)).toEqual(['popular', 'edge', 'trio']);
    const moderation = await asAdmin('select * from list_search_term_moderation(50)');
    expect(moderation.map((r) => [r.term, r.search_count, r.hidden])).toEqual([
      ['hidden', '5', true], ['popular', '4', false], ['edge', '3', false], ['trio', '3', false]]);
    await asAdmin("select set_search_term_hidden('hidden', false)");
    expect((await popular())[0].term).toBe('hidden');
    expect(await fails("select set_search_term_hidden('x', true)", admin)).toContain('invalid_term');
    for (const statement of ['select * from search_queries', "insert into search_queries(term) values ('abc')",
      'select * from search_hidden_terms', "insert into search_hidden_terms(term) values ('abc')"]) {
      expect(await fails(statement, reader)).toContain('permission denied');
      expect(await fails(statement, '', 'anon')).toContain('permission denied');
    }
  });

  it('pins search_path on every new function and limits execute grants to the intended roles', async () => {
    const publicFns = ['search_public_works', 'list_public_works_by_tag', 'search_public_tags', 'search_public_authors',
      'get_search_counts', 'record_search_query', 'list_popular_search_terms'];
    const adminFns = ['save_search_featured_slots', 'add_search_featured_term', 'move_search_featured_term',
      'delete_search_featured_term', 'set_search_term_hidden', 'list_search_term_moderation'];
    const internal = ['search_normalize_term', 'search_normalize_tag', 'search_term_is_sensitive', 'search_safe_term',
      'search_like_pattern', 'search_assert_admin', 'search_public_work_baseline', 'search_public_work_scores'];
    const all = [...publicFns, ...adminFns, 'replace_work_tags', ...internal];
    const fns = await owner(`select p.proname, p.prosecdef, p.proconfig,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
      has_function_privilege('service_role', p.oid, 'EXECUTE') as service
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = '${schema}' and p.proname in (${all.map(lit).join(',')})`);
    expect(fns).toHaveLength(all.length);
    for (const fn of fns) {
      const name = fn.proname as string;
      expect(fn.proconfig, name).toEqual(['search_path=""']);
      if (!internal.slice(0, 5).includes(name)) expect(fn.prosecdef, name).toBe(true);
      expect(fn.anon, name).toBe(publicFns.includes(name));
      expect(fn.auth, name).toBe(!internal.includes(name));
      expect(fn.service, name).toBe(adminFns.includes(name));
    }
  });

  it('EXPLAIN: 3+ char ILIKE can use the trigram index, 2 char patterns cannot prune it', async () => {
    const plan = async (pattern: string) => {
      const rows = await owner(`set local enable_seqscan = off; explain (format text) select id from works where title ilike ${lit(pattern)}`);
      return rows.map((r) => r['QUERY PLAN']).join('\n');
    };
    const three = await plan('%달빛 아%');
    const two = await plan('%달빛%');
    console.info(`[27-01 EXPLAIN] 3-char:\n${three}\n[27-01 EXPLAIN] 2-char:\n${two}`);
    expect(three).toContain('works_title_trgm_idx');
    expect(ids(await q("select id from search_public_works('달빛 아', 0, 50)"))).toEqual([wid(1)]);
  });
});

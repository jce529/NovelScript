import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, ID, scenario, type Tx, type Who } from '../helpers/author-reader-scenario';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/** A-16·A-17: 0080(연령 등급), 0081(표지), 0082(삭제와 휴지통). 모든 시나리오는 롤백된다. */
const COVER = `https://db.example/storage/v1/object/public/work-covers/${ID.work}/${ID.fresh}.png`;
const REPORT = '76000000-0000-4000-8000-000000000020';
const ORDER = '76000000-0000-4000-8000-000000000021';
const ITEM = '76000000-0000-4000-8000-000000000022';

describe.skipIf(!disposableRef() || !process.env.SUPABASE_DB_URL)('covers, trash and age rating (real DB)', () => {
  let sql: ReturnType<typeof postgres>;
  beforeAll(async () => {
    assertDisposableRef();
    sql = postgres(process.env.SUPABASE_DB_URL!, { max: 1, prepare: false });
    const [r] = await sql`select to_regprocedure('public.restore_work(uuid)') is not null as ok`;
    if (!r.ok) throw new Error('0082_work_trash.sql is not applied to the disposable DB');
  });
  afterAll(async () => { await sql?.end(); });

  const run = (tx: Tx, who: Who, query: string) => as(tx, who, (sp) => sp.unsafe(query));
  const refused = (tx: Tx, who: Who, query: string, message: string | RegExp) =>
    expect(run(tx, who, query), `${who}: ${query}`).rejects.toThrow(message);
  const makeWriter = (tx: Tx) => tx.unsafe(`update profiles set role = 'writer', pen_name = '시험필명760' where id = '${ID.author}'`);
  const own = (tx: Tx) => tx.unsafe(`
    update chapters set price_tier = 30 where id = '${ID.live}';
    insert into orders (id, user_id, status, total_amount, idempotency_key, paid_at) values ('${ORDER}', '${ID.fan}', 'PAID', 30, gen_random_uuid(), now());
    insert into order_items (id, order_id, work_id, chapter_id, price) values ('${ITEM}', '${ORDER}', '${ID.work}', '${ID.live}', 30);
    insert into entitlements (user_id, work_id, chapter_id, entitlement_type, source_type, source_id, order_item_id)
      values ('${ID.fan}', '${ID.work}', '${ID.live}', 'PERMANENT', 'ORDER_ITEM', '${ITEM}', '${ITEM}')`);
  const body = async (tx: Tx, who: Who) =>
    (await run(tx, who, `select read_chapter_content('${ID.live}') as body`))[0].body as string | null;
  const visible = async (tx: Tx, who: Who) =>
    (await run(tx, who, `select id from chapters where id = '${ID.live}'`)).length + (await run(tx, who, `select id from works where id = '${ID.work}'`)).length;

  describe('age rating', () => {
    const publish = `update chapters set is_published = true where id = '${ID.draft}'`;

    it('asks for a rating on the next publish and keeps published chapters public', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      await tx`update works set age_rating = null where id = ${ID.work}`; // 0080 이전에 만든 작품
      expect(await visible(tx, 'anon')).toBe(2);
      await refused(tx, 'author', publish, 'age_rating_required');
      await run(tx, 'author', `update chapters set title = '고친 제목' where id = '${ID.live}'`);
      await run(tx, 'author', `update works set age_rating = '15' where id = '${ID.work}'`);
      await run(tx, 'author', publish);
      await refused(tx, 'author', `update works set age_rating = null where id = '${ID.work}'`, /age_rating/);
      await refused(tx, 'author', `update works set age_rating = '19' where id = '${ID.work}'`, /age_rating/);
      expect((await run(tx, 'anon', `select age_rating from works where id = '${ID.work}'`))[0].age_rating).toBe('15');
    }));
  });

  describe('covers', () => {
    it('only the server can set a cover, and only for the owner', () => scenario(sql, async (tx) => {
      const set = (owner: string, url: string | null) =>
        `select set_work_cover('${owner}', '${ID.work}', ${url ? `'${url}'` : 'null'}) as previous`;
      await refused(tx, 'author', `update works set cover_image_url = 'https://x/a.png' where id = '${ID.work}'`, /permission denied/);
      for (const who of ['author', 'anon', 'oauth'] as const) await refused(tx, who, set(ID.author, COVER), /permission denied/);
      await refused(tx, 'service', set(ID.other, COVER), 'work_not_found');
      await expect(run(tx, 'service', set(ID.author, 'https://evil.example/a.png'))).rejects.toThrow();
      await expect(run(tx, 'service', set(ID.author, COVER.replace(ID.work, ID.quiet)))).rejects.toThrow();
      expect((await run(tx, 'service', set(ID.author, COVER)))[0].previous).toBeNull();
      expect((await run(tx, 'service', set(ID.author, null)))[0].previous).toBe(COVER);
    }));

    it('no browser role can write to the bucket', () => scenario(sql, async (tx) => {
      const [bucket] = await tx`select public, file_size_limit::int as max, allowed_mime_types as types from storage.buckets where id = 'work-covers'`;
      expect(bucket).toEqual({ public: true, max: 5242880, types: ['image/jpeg', 'image/png', 'image/webp'] });
      for (const who of ['author', 'other', 'anon', 'oauth'] as const) {
        await refused(tx, who, `insert into storage.objects (bucket_id, name) values ('work-covers', '${ID.work}/${ID.fresh}.png')`, /row-level security|permission denied/);
      }
    }));

    it('an admin takes a reported cover down while the work stays public', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      await tx.unsafe(`insert into admin_users (user_id, granted_by_label, grant_reason) values ('${ID.other}', 'test', 'test'); update works set cover_image_url = '${COVER}' where id = '${ID.work}'`);
      await refused(tx, 'fan', `insert into reports (reporter_id, work_id, chapter_id, reason_category) values ('${ID.fan}', '${ID.work}', '${ID.live}', '부적절한 표지')`, /check constraint/);
      await run(tx, 'fan', `insert into reports (id, reporter_id, work_id, reason_category) values ('${REPORT}', '${ID.fan}', '${ID.work}', '부적절한 표지')`);
      const [{ d }] = await run(tx, 'service', `select get_report_group_detail('${REPORT}') as d`);
      expect(d.cover_image_url).toBe(COVER);
      const moderate = (reason: string) => `select moderate_report_group('${ID.other}', gen_random_uuid(), '${ID.work}', null,
        array['${REPORT}']::uuid[], '${d.target_version}', 'remove_cover', '확인함', ${reason}, null) as id`;
      await refused(tx, 'author', moderate(`'이유'`), /permission denied/);
      await expect(run(tx, 'service', moderate('null'))).rejects.toThrow();
      const [{ id }] = await run(tx, 'service', moderate(`'표지에 맞지 않는 그림이 있어요'`));
      const [work] = await tx`select cover_image_url, cover_removed_reason, admin_blinded from works where id = ${ID.work}`;
      expect(work).toEqual({ cover_image_url: null, cover_removed_reason: '표지에 맞지 않는 그림이 있어요', admin_blinded: false });
      const [action] = await tx`select action_type, metadata->>'removed_cover_url' as url from admin_actions where id = ${id}`;
      expect(action).toEqual({ action_type: 'work_cover_remove', url: COVER });
      expect(await visible(tx, 'anon')).toBe(2);
    }));
  });

  describe('trash', () => {
    const CALLS = [`delete_work('${ID.work}')`, `delete_chapter('${ID.live}')`, `restore_work('${ID.work}')`, `restore_chapter('${ID.live}')`,
      `work_delete_summary('${ID.work}')`, 'list_trash()'];

    it('refuses everyone but the owner', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      for (const call of CALLS) {
        for (const who of ['anon', 'oauth'] as const) await refused(tx, who, `select * from ${call}`, /permission denied|browser session required/);
      }
      await tx.unsafe(`update profiles set role = 'writer', pen_name = '시험필명761' where id = '${ID.other}'`);
      for (const call of CALLS.slice(0, 4)) await refused(tx, 'other', `select * from ${call}`, /not_found/);
      for (const call of CALLS.slice(4)) expect(await run(tx, 'other', `select * from ${call}`), call).toHaveLength(0);
      await refused(tx, 'author', `update works set deleted_at = now() where id = '${ID.work}'`, /permission denied/);
      await refused(tx, 'author', `update chapters set deleted_at = null where id = '${ID.live}'`, /permission denied/);
    }));

    it('a deleted work disappears at once, the holder keeps reading, and restore comes back private', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      await own(tx);
      expect((await run(tx, 'author', `select * from work_delete_summary('${ID.work}')`))[0])
        .toMatchObject({ chapter_count: 2, published_count: 1, holder_count: 1, has_child_branches: false });
      await run(tx, 'author', `select delete_work('${ID.work}')`);
      for (const who of ['anon', 'other'] as const) {
        expect(await visible(tx, who), who).toBe(0);
        expect(await body(tx, who), who).toBeNull();
      }
      expect(await body(tx, 'fan')).toBe('본문');
      const trash = await run(tx, 'author', 'select * from list_trash()');
      expect(trash).toHaveLength(1);
      expect(trash[0]).toMatchObject({ kind: 'work', work_id: ID.work, chapter_count: 2, days_left: 30 });

      await run(tx, 'author', `select restore_work('${ID.work}')`);
      const rows = await tx`select is_published, deleted_at from chapters where work_id = ${ID.work}`;
      expect(rows.every((r) => !r.is_published && r.deleted_at === null)).toBe(true);
      expect(await visible(tx, 'anon')).toBe(0);
      expect(await body(tx, 'fan')).toBe('본문');
      const [{ published_at }] = await tx`select published_at from chapters where id = ${ID.live}`;
      expect((published_at as Date).toISOString()).toBe('2026-01-02T03:04:05.000Z');
    }));

    it('a deleted chapter comes back as a draft; the holder reads it all along', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      await own(tx);
      await run(tx, 'author', `select delete_chapter('${ID.live}')`);
      expect(await body(tx, 'anon')).toBeNull();
      expect(await body(tx, 'fan')).toBe('본문');
      await refused(tx, 'author', `select delete_chapter('${ID.live}')`, 'chapter_not_found');
      await run(tx, 'author', `select restore_chapter('${ID.live}')`);
      const [row] = await tx`select is_published, deleted_at from chapters where id = ${ID.live}`;
      expect(row).toEqual({ is_published: false, deleted_at: null });
    }));

    it('stops restoring after 30 days and keeps the owned chapter readable', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      await own(tx);
      await run(tx, 'author', `select delete_work('${ID.work}')`);
      await tx`update works set deleted_at = now() - interval '29 days 1 hour' where id = ${ID.work}`;
      expect((await run(tx, 'author', 'select * from list_trash()'))[0].days_left).toBe(1);
      await tx`update works set deleted_at = now() - interval '30 days 1 minute' where id = ${ID.work}`;
      expect(await run(tx, 'author', 'select * from list_trash()')).toHaveLength(0);
      await refused(tx, 'author', `select restore_work('${ID.work}')`, 'trash_expired');
      expect(await body(tx, 'fan')).toBe('본문');
    }));

    it('leaves another work\'s timeline dense and refuses a work with child branches', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      const [{ r }] = await run(tx, 'author', `select ensure_world_tree('${ID.work}') as r`);
      const [era] = await tx`select id from world_eras where branch_id = ${r.branch_id}`;
      await tx`insert into works (id, owner_id, title) values (${ID.fresh}, ${ID.author}, '셋째')`;
      await tx`insert into world_era_placements (branch_id, era_id, work_id, order_index, concurrent_with_prev)
        values (${r.branch_id}, ${era.id}, ${ID.quiet}, 1, false), (${r.branch_id}, ${era.id}, ${ID.fresh}, 2, true)`;
      await run(tx, 'author', `select delete_work('${ID.quiet}')`);
      await tx`set constraints all immediate`;
      const left = await tx`select work_id, order_index from world_era_placements where branch_id = ${r.branch_id} and deleted_at is null order by order_index`;
      expect(left.map((p) => [p.work_id, p.order_index])).toEqual([[ID.work, 0], [ID.fresh, 1]]);

      await run(tx, 'author', `select restore_work('${ID.quiet}')`);
      await tx`insert into world_branches (root_work_id, work_id, owner_id, parent_branch_id, kind, status, fork_era_id, depth, confirmed_at)
        values (${ID.work}, ${ID.quiet}, ${ID.author}, ${r.branch_id}, 'expand', 'confirmed', ${era.id}, 1, now())`;
      expect((await run(tx, 'author', `select has_child_branches from work_delete_summary('${ID.work}')`))[0].has_child_branches).toBe(true);
      await refused(tx, 'author', `select delete_work('${ID.work}')`, 'world_branch_has_children');
    }));

    it('reordering still works while a chapter is in the trash', () => scenario(sql, async (tx) => {
      await makeWriter(tx);
      await tx`insert into chapters (id, work_id, title, content, order_index) values (${ID.fresh}, ${ID.work}, '3화', '', 2)`;
      await run(tx, 'author', `select delete_chapter('${ID.draft}')`);
      await run(tx, 'author', `select reorder_chapters('${ID.work}', array['${ID.fresh}', '${ID.live}']::uuid[])`);
      await run(tx, 'author', `select restore_chapter('${ID.draft}')`);
      const rows = await tx`select id, order_index from chapters where work_id = ${ID.work} order by order_index`;
      expect(rows.slice(0, 2).map((r) => r.id)).toEqual([ID.fresh, ID.live]);
      expect(new Set(rows.map((r) => r.order_index)).size).toBe(3);
    }));
  });
});

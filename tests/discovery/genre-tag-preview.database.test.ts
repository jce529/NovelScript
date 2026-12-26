import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyTagFilters, listPopularTags, tagEmbeds } from '@/lib/discovery/tag-filter';
import { listRankingSnapshot } from '@/lib/discovery/ranking-list';
import { listWorkSeries } from '@/lib/discovery/work-list';
import { getFirstChapterPreview } from '@/lib/reader/first-chapter-preview';
import { DEFAULT_RANKING_PARAMS } from '@/lib/reader/ranking';
import { GENRES } from '@/lib/works/genres';
import { ID, as, scenario as runScenario, type Tx } from '../helpers/author-reader-scenario';
import { anonClient, createTestUser, deleteTestUserStrict, pgPool, signedInClient } from '../helpers/db';
import { assertDisposableRef, disposableRef } from '../helpers/disposable-ref';

/** 0083·0084·0085와 장르·태그 거르기. 일회용 DB에서만 돈다. */
const ready = Boolean(disposableRef() && process.env.SUPABASE_DB_URL);

describe.skipIf(!ready)('장르·태그·첫 화 미리보기 (real DB, 0083~0085)', () => {
  const sql = ready ? pgPool(2) : (null as never);
  const scenario = (probe: (tx: Tx) => Promise<void>) => runScenario(sql, probe);
  beforeAll(() => { assertDisposableRef(); });
  afterAll(async () => { await sql?.end(); });

  describe('0083 장르', () => {
    it('13개와 빈 값만 받는다', () => scenario(async (tx) => {
      for (const genre of [...GENRES, null]) await tx`update works set genre = ${genre} where id = ${ID.work}`;
      await expect(tx.savepoint((sp) => sp`update works set genre = '없는장르' where id = ${ID.work}`))
        .rejects.toMatchObject({ code: '23514' });
    }));
  });

  describe('0084 많이 쓰는 태그', () => {
    const popular = (sp: Tx) => sp`select tag, work_count::int as n from list_popular_public_tags(50)`
      .then((rows) => rows.map((r) => ({ ...r })));

    it('공개 작품의 태그만 세고, 조건이 world_work_reader_visible과 같다', () => scenario(async (tx) => {
      // 다른 작품의 태그에 밀려 순위 밖으로 나가지 않게 이 거래 안에서만 비운다.
      await tx`delete from work_tags`;
      await tx`insert into work_tags (work_id, tag, position) values (${ID.work}, 'zz공개', 1), (${ID.quiet}, 'zz비밀', 1)`;
      const check = async (expected: string[]) => {
        expect((await as(tx, 'anon', popular)).map((r) => r.tag)).toEqual(expected);
        const visible = await tx`select tag from work_tags where world_work_reader_visible(work_id) order by tag`;
        expect(visible.map((r) => r.tag)).toEqual(expected);
      };
      await check(['zz공개']);
      expect(await as(tx, 'author', popular)).toEqual([{ tag: 'zz공개', n: 1 }]);
      for (const hide of [
        "update works set admin_blinded = true, admin_blind_reason = 'r', admin_blinded_at = now()",
        'update works set deleted_at = now()', 'update works set is_branch_draft = true',
        'update chapters set is_published = false', 'update chapters set deleted_at = now()',
      ]) {
        const key = hide.includes('chapters') ? 'work_id' : 'id';
        await tx.savepoint(async (sp) => {
          await sp.unsafe(`${hide} where ${key} = '${ID.work}'`);
          expect(await as(sp, 'anon', popular), hide).toEqual([]);
          expect(await sp`select 1 from work_tags where world_work_reader_visible(work_id)`, hide).toHaveLength(0);
          throw new Error('undo');
        }).catch((e: Error) => { if (e.message !== 'undo') throw e; });
      }
      await expect(as(tx, 'oauth', popular)).rejects.toMatchObject({ code: '42501' });
    }));
  });

  describe('0085 첫 화 미리보기', () => {
    const preview = (sp: Tx) => sp`select * from get_first_chapter_preview(${ID.work})`.then((rows) => rows.map((r) => ({ ...r })));

    it('무료 공개 첫 화의 앞 600자만 주고 조회수·읽기 진도를 바꾸지 않는다', () => scenario(async (tx) => {
      const body = `\n\n　${'가'.repeat(700)}비밀`;
      await tx`update chapters set content = ${body}, view_count = 7 where id = ${ID.live}`;
      for (const who of ['anon', 'fan', 'author'] as const) {
        const [row] = await as(tx, who, preview);
        expect(row, who).toEqual({ chapter_id: ID.live, title: '1화', order_index: 0, excerpt: '가'.repeat(600), truncated: true });
      }
      const [after] = await tx`select view_count, (select count(*)::int from reading_progress where work_id = ${ID.work}) as progress
        from chapters where id = ${ID.live}`;
      expect({ ...after }).toEqual({ view_count: 7, progress: 0 });
      await expect(as(tx, 'oauth', preview)).rejects.toMatchObject({ code: '42501' });
    }));

    it('유료·비공개·블라인드·삭제이면 작가와 소장한 독자에게도 주지 않고, 다음 회차로 넘어가지 않는다', () => scenario(async (tx) => {
      await tx`update chapters set is_published = true, published_at = now(), content = '둘째 회차 본문' where id = ${ID.draft}`;
      await tx`insert into entitlements (user_id, work_id, entitlement_type, source_type, source_id)
        values (${ID.fan}, ${ID.work}, 'PERMANENT', 'PROMOTION', 'genre-tag-preview')`;
      const cases: [string, unknown][] = [
        [`update chapters set price_tier = 10 where id = '${ID.live}'`, []],
        [`update chapters set is_published = false where id = '${ID.live}'`, []],
        [`update chapters set admin_blinded = true, admin_blind_reason = 'r', admin_blinded_at = now() where id = '${ID.live}'`, []],
        [`update chapters set content = ' ' where id = '${ID.live}'`, []],
        [`update works set admin_blinded = true, admin_blind_reason = 'r', admin_blinded_at = now() where id = '${ID.work}'`, []],
        [`update works set deleted_at = now() where id = '${ID.work}'`, []],
        [`update works set is_branch_draft = true where id = '${ID.work}'`, []],
        // 지운 회차는 첫 화가 아니다. 남은 회차 중 맨 앞을 첫 화로 본다.
        [`update chapters set deleted_at = now() where id = '${ID.live}'`, ['둘째 회차 본문']],
      ];
      for (const [change, expected] of cases) {
        await tx.savepoint(async (sp) => {
          await sp.unsafe(change);
          for (const who of ['anon', 'fan', 'author'] as const) {
            expect((await as(sp, who, preview)).map((r) => r.excerpt), `${who}: ${change}`).toEqual(expected);
          }
          throw new Error('undo');
        }).catch((e: Error) => { if (e.message !== 'undo') throw e; });
      }
    }));
  });

  it('새 함수는 search_path를 비우고 anon·authenticated만 부를 수 있다', async () => {
    const rows = await sql`select p.proname, p.prosecdef, p.proconfig,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
        has_function_privilege('service_role', p.oid, 'EXECUTE') as service
      from pg_proc p where p.pronamespace = 'public'::regnamespace
        and p.proname in ('list_popular_public_tags', 'get_first_chapter_preview') order by 1`;
    expect(rows.map((r) => ({ ...r }))).toEqual(['get_first_chapter_preview', 'list_popular_public_tags'].map((proname) => ({
      proname, prosecdef: true, proconfig: ['search_path=""'], anon: true, auth: true, service: false,
    })));
  });

  describe('앱 조회 (PostgREST)', () => {
    const run = randomUUID();
    const [tagA, tagB] = ['a', 'b'].map((p) => `${p}${run.replaceAll('-', '').slice(0, 12)}`);
    const ids: Record<string, string> = {};
    let ownerId = '';
    let owner: SupabaseClient;

    // [이름, 장르, 태그, 상태]
    const WORKS = [
      ['both', '대체역사', [tagA, tagB], ''], ['onlyA', '무협', [tagA], ''], ['bothSf', 'SF', [tagA, tagB], ''],
      ['draft', '대체역사', [tagA, tagB], 'draft'], ['blind', '대체역사', [tagA, tagB], 'blind'],
      ['deleted', '대체역사', [tagA, tagB], 'deleted'],
    ] as const;

    beforeAll(async () => {
      const user = await createTestUser();
      ownerId = user.id;
      await sql.begin(async (tx) => {
        await tx`insert into ranking_snapshot_runs (id, period_kind, period_start, period_end)
          values (${run}, 'weekly', '1999-01-04'::timestamptz + (random() * 86400 || ' seconds')::interval, '1999-01-11')`;
        for (const [i, [name, genre, tags, state]] of WORKS.entries()) {
          const id = randomUUID();
          ids[name] = id;
          await tx`insert into works (id, owner_id, title, genre, admin_blinded, admin_blind_reason, admin_blinded_at, deleted_at)
            values (${id}, ${ownerId}, ${name}, ${genre}, ${state === 'blind'}, ${state === 'blind' ? 'r' : null},
              ${state === 'blind' ? new Date() : null}, ${state === 'deleted' ? new Date() : null})`;
          await tx`insert into chapters (work_id, title, content, order_index, is_published)
            values (${id}, '1화', ${`${name} 본문.`}, 0, ${state !== 'draft'})`;
          for (const [n, tag] of tags.entries()) await tx`insert into work_tags (work_id, tag, position) values (${id}, ${tag}, ${n + 1})`;
          await tx`insert into ranking_snapshot_entries (run_id, work_id, reached_readers, completion_rate, retention_rate,
            overall_score, genre, serial_status) values (${run}, ${id}, 10, 0.5, 0.5, ${1 - i / 10}, ${genre}, 'ongoing')`;
        }
      });
      owner = await signedInClient(user);
    }, 120000);

    afterAll(async () => {
      await sql`delete from ranking_snapshot_runs where id = ${run}`;
      if (!ownerId) return;
      await sql`delete from chapters where work_id in (select id from works where owner_id = ${ownerId})`;
      await sql`delete from works where owner_id = ${ownerId}`;
      await deleteTestUserStrict(ownerId);
    }, 120000);

    /** 진짜 최신 집계를 건드리지 않도록 이 테스트가 만든 집계만 최신으로 보이게 한다. */
    const withRun = (client: SupabaseClient) => new Proxy(client, {
      get(target, key) {
        if (key !== 'from') return Reflect.get(target, key).bind?.(target) ?? Reflect.get(target, key);
        return (table: string) => {
          const query = target.from(table);
          if (table !== 'ranking_snapshot_runs') return query;
          return { select: (columns: string) => ({ eq: () => ({ order: () => ({ limit: () => query.select(columns).eq('id', run) }) }) }) };
        };
      },
    });

    it('연재 목록: 태그는 모두, 장르는 하나라도, 둘 다 고르면 둘 다 맞아야 나온다', async () => {
      const titles = async (client: SupabaseClient, params: Parameters<typeof listWorkSeries>[1]) =>
        (await listWorkSeries(client, params)).items.map((w) => w.title).sort();
      for (const client of [anonClient(), owner]) {
        expect(await titles(client, { tags: [tagA] })).toEqual(['both', 'bothSf', 'onlyA']);
        expect(await titles(client, { tags: [tagA, tagB] })).toEqual(['both', 'bothSf']);
        expect(await titles(client, { genres: ['SF', '무협'], tags: [tagA] })).toEqual(['bothSf', 'onlyA']);
        expect(await titles(client, { genres: ['공포'], tags: [tagA] })).toEqual([]);
      }
    });

    it('랭킹: 같은 규칙으로 거르고 1위부터 다시 매기며 숨긴 작품은 작가에게도 나오지 않는다', async () => {
      const ranks = async (client: SupabaseClient, over: object) =>
        (await listRankingSnapshot(withRun(client), { ...DEFAULT_RANKING_PARAMS, ...over })).items
          .map((i) => [i.rank, i.title]);
      expect(await ranks(anonClient(), {})).toEqual([[1, 'both'], [2, 'onlyA'], [3, 'bothSf']]);
      expect(await ranks(anonClient(), { tags: [tagA, tagB] })).toEqual([[1, 'both'], [2, 'bothSf']]);
      expect(await ranks(anonClient(), { genres: ['SF', '무협'], tags: [tagA] })).toEqual([[1, 'onlyA'], [2, 'bothSf']]);
    });

    it('비공개·블라인드·삭제 작품은 태그 표를 직접 읽어도 나오지 않는다', async () => {
      const { data, error } = await applyTagFilters(
        anonClient().from('works').select(`id${tagEmbeds([tagA, tagB])}`) as never as { eq(c: string, v: string): never }, [tagA, tagB],
      ) as unknown as { data: { id: string }[]; error: unknown };
      expect(error).toBeNull();
      expect(data.map((w) => w.id).sort()).toEqual([ids.both, ids.bothSf].sort());
      const direct = await anonClient().from('work_tags').select('work_id').eq('tag', tagB);
      expect(direct.data!.map((r) => r.work_id).sort()).toEqual([ids.both, ids.bothSf].sort());
    });

    it('미리보기와 많이 쓰는 태그를 앱 함수로 읽는다', async () => {
      expect(await getFirstChapterPreview(anonClient(), ids.both)).toMatchObject({ number: 1, paragraphs: ['both 본문.'], truncated: false });
      for (const name of ['draft', 'blind', 'deleted']) {
        for (const client of [anonClient(), owner]) expect(await getFirstChapterPreview(client, ids[name]), name).toBeNull();
      }
      expect((await listPopularTags(anonClient(), 50)).length).toBeGreaterThan(0);
    });
  });
});

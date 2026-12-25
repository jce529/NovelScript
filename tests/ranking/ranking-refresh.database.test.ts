import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TransactionSql } from 'postgres';
import { createTestUser, deleteTestUserStrict, pgPool } from '../helpers/db';
import { assertDisposableRef } from '../helpers/disposable-ref';

/**
 * Real-DB regression suite for 0062_reader_ranking.sql (23-01, RANK-02 / RANK-03 / RANK-04).
 *
 * RESERVED FOR THE 23-05 DB GATE: 0024, 0032, 0052, 0053, 0054, 0056 and 0062 must be applied to a
 * DISPOSABLE project first (0051 is not required, U-03). Run explicitly with process env only
 * (never the shared .env.local):
 *
 *   RANKING_DB_TEST=1 SUPABASE_DB_URL=... NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *   (MCP_DISPOSABLE_PROJECT_REF or TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF in the env file) node node_modules/vitest/vitest.mjs run tests/ranking/ranking-refresh.database.test.ts
 *
 * Guards: opt-in flag, SUPABASE_DB_URL required, a URL containing the shared project ref is refused
 * immediately, and assertDisposableRef() must pass before any query. Every fixture row and every
 * refresh runs inside a transaction that is rolled back, because ranking_refresh_* prunes old runs.
 * Only the auth users created in beforeAll outlive a test and are deleted in afterAll.
 */

const OPT_IN = process.env.RANKING_DB_TEST === '1';
const SHARED_REF = 'ymudwg';

if (OPT_IN) {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error('RANKING_DB_TEST=1 requires SUPABASE_DB_URL (disposable project)');
  if (url.toLowerCase().includes(SHARED_REF)) throw new Error('Refusing to run the ranking DB suite on the shared Supabase project');
}

if (!OPT_IN) {
  describe('reader ranking snapshot (real DB, 0062)', () => {
    it.todo('reserved for the 23-05 DB gate: apply 0052/0053/0054/0056/0062 to a disposable DB, then run with RANKING_DB_TEST=1');
  });
}

/** Monday 2031-03-10 00:00 KST: the scheduler moment used throughout. */
const P_NOW = '2031-03-10T00:00:00+09:00';
const WEEK_START = '2031-03-03T00:00:00+09:00';
const WEEK_END = '2031-03-10T00:00:00+09:00';
const MONTH_START = '2031-02-01T00:00:00+09:00';
const MONTH_END = '2031-03-01T00:00:00+09:00';
const EPOCH = '1970-01-01T00:00:00Z';
const OLD_PUBLISH = '2030-01-01T00:00:00+09:00';

const iso = (value: string | Date) => new Date(value).toISOString();

/** Same formula and constants as ranking_config() (0.5 / 0.5 / 50), rounded to 6 decimals. */
function referenceOverallScore(n: number, completion: number, retention: number) {
  const raw = (0.5 * completion + 0.5 * retention) * Math.min(1, Math.log(1 + n) / Math.log(1 + 50));
  return Math.round(raw * 1e6) / 1e6;
}

class Rollback extends Error {}

type TestUser = { id: string };

describe.runIf(OPT_IN)('reader ranking snapshot (real DB, 0062)', () => {
  const sql = pgPool(2);
  const users: TestUser[] = [];
  let author: TestUser;
  let unverified: TestUser;
  let deletedProfile: TestUser;
  let readers: TestUser[]; // r0..r5, verified

  /** Runs fn in a transaction that is always rolled back; returns fn's value. */
  async function inRollback<T>(fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
    let result: T | undefined;
    try {
      await sql.begin(async (tx) => {
        result = await fn(tx);
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) throw error;
    }
    return result as T;
  }

  /** SQLSTATE raised by fn inside its own transaction, or null if it succeeded (always rolled back). */
  async function sqlState(fn: (tx: TransactionSql) => Promise<unknown>): Promise<string | null> {
    try {
      await sql.begin(async (tx) => {
        await fn(tx);
        throw new Rollback();
      });
    } catch (error) {
      if (error instanceof Rollback) return null;
      return (error as { code?: string }).code ?? 'unknown';
    }
    return null;
  }

  async function makeWork(tx: TransactionSql, title: string, opts: { owner?: string; serialStatus?: 'ongoing' | 'completed'; genre?: string } = {}) {
    const id = crypto.randomUUID();
    await tx`
      insert into works (id, owner_id, title, genre, serial_status)
      values (${id}, ${opts.owner ?? author.id}, ${title}, ${opts.genre ?? '판타지'}, ${opts.serialStatus ?? 'ongoing'})
    `;
    return id;
  }

  async function makeChapters(
    tx: TransactionSql,
    workId: string,
    count: number,
    opts: { publishedAt?: string; contents?: string[] } = {},
  ) {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = crypto.randomUUID();
      await tx`
        insert into chapters (id, work_id, title, content, order_index, is_published, published_at)
        values (${id}, ${workId}, ${'회차 ' + (i + 1)}, ${opts.contents?.[i] ?? '본문 테스트'}, ${i}, true,
                ${opts.publishedAt ?? OLD_PUBLISH}::timestamptz)
      `;
      ids.push(id);
    }
    return ids;
  }

  async function read(
    tx: TransactionSql,
    userId: string,
    workId: string,
    chapterId: string,
    openedAt: string,
    completedAt: string | null = null,
  ) {
    const done = completedAt !== null;
    await tx`
      insert into chapter_reading_state (
        user_id, chapter_id, work_id, session_id, opened_at, last_seen_at, scroll_ratio, max_scroll_ratio,
        active_ms, session_active_ms, last_sequence, end_visible_ms, completed_at
      ) values (
        ${userId}, ${chapterId}, ${workId}, ${crypto.randomUUID()}, ${openedAt}::timestamptz, ${openedAt}::timestamptz,
        ${done ? 1 : 0.4}, ${done ? 1 : 0.4}, ${done ? 130_000 : 10_000}, ${done ? 130_000 : 10_000}, 1,
        ${done ? 1500 : 0}, ${completedAt}::timestamptz
      )
    `;
  }

  /** n verified readers complete ch1 and open ch2 inside the weekly window. */
  async function seedWeeklyReaders(tx: TransactionSql, workId: string, ch: string[], n: number) {
    for (const reader of readers.slice(0, n)) {
      await read(tx, reader.id, workId, ch[0], '2031-03-04T10:00:00+09:00', '2031-03-04T10:10:00+09:00');
      await read(tx, reader.id, workId, ch[1], '2031-03-05T10:00:00+09:00');
    }
  }

  async function metrics(tx: TransactionSql, from: string, to: string, workId: string) {
    const rows = await tx`
      select reached_readers, total_reached::integer as total_reached, total_completed::integer as total_completed,
             pair_completed::integer as pair_completed, pair_next_opened::integer as pair_next_opened,
             completion_rate, retention_rate
        from public.ranking_compute_metrics((${from}::text)::timestamptz, (${to}::text)::timestamptz)
       where work_id = ${workId}
    `;
    return rows[0];
  }

  async function entry(tx: TransactionSql, kind: string, periodStart: string, workId: string) {
    const rows = await tx`
      select e.*, r.id as run_id
        from public.ranking_snapshot_entries e
        join public.ranking_snapshot_runs r on r.id = e.run_id
       where r.period_kind = ${kind} and r.period_start = ${periodStart}::timestamptz and e.work_id = ${workId}
    `;
    return rows[0];
  }

  /**
   * Work A (weekly window [03-03, 03-10) KST), chapters c1..c3:
   *   r0: c1 open+done 03-04, c2 open+done 03-05, c3 open 03-06
   *   r1: c1 open+done 03-04, c2 opened 04-01 (after every window: counts only as "next opened")
   *   r2: c1 opened 03-02 23:59:59 (before), done exactly 03-03 00:00 (start, inside)
   *   r3: c1 opened 03-09 23:59:59 (last second, inside), not done
   *   r4: c1 open+done 03-01/03-02 (before), c2 opened 03-05 (inside)
   *   r5: c1 opened exactly 03-10 00:00 (end, outside weekly and all)
   *   owner / unverified / deleted profile: c1 open+done 03-04 (never counted)
   */
  async function seedWorkA(tx: TransactionSql) {
    const workId = await makeWork(tx, 'ranking fixture A');
    const [c1, c2, c3] = await makeChapters(tx, workId, 3);
    const [r0, r1, r2, r3, r4, r5] = readers.map((r) => r.id);
    await read(tx, r0, workId, c1, '2031-03-04T10:00:00+09:00', '2031-03-04T10:10:00+09:00');
    await read(tx, r0, workId, c2, '2031-03-05T10:00:00+09:00', '2031-03-05T10:10:00+09:00');
    await read(tx, r0, workId, c3, '2031-03-06T10:00:00+09:00');
    await read(tx, r1, workId, c1, '2031-03-04T11:00:00+09:00', '2031-03-04T11:10:00+09:00');
    await read(tx, r1, workId, c2, '2031-04-01T10:00:00+09:00');
    await read(tx, r2, workId, c1, '2031-03-02T23:59:59+09:00', '2031-03-03T00:00:00+09:00');
    await read(tx, r3, workId, c1, '2031-03-09T23:59:59+09:00');
    await read(tx, r4, workId, c1, '2031-03-01T10:00:00+09:00', '2031-03-02T10:00:00+09:00');
    await read(tx, r4, workId, c2, '2031-03-05T12:00:00+09:00');
    await read(tx, r5, workId, c1, '2031-03-10T00:00:00+09:00');
    for (const excluded of [author.id, unverified.id, deletedProfile.id]) {
      await read(tx, excluded, workId, c1, '2031-03-04T10:00:00+09:00', '2031-03-04T10:10:00+09:00');
    }
    return workId;
  }

  beforeAll(async () => {
    assertDisposableRef();
    const missing = ['SUPABASE_DB_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
      .filter((name) => !process.env[name]);
    if (missing.length) throw new Error(`RANKING_DB_TEST=1 but missing env: ${missing.join(', ')}`);

    const [{ applied }] = await sql`
      select to_regprocedure('public.ranking_refresh_all(timestamptz)') is not null
         and to_regprocedure('public.ranking_refresh_snapshot(text,timestamptz)') is not null
         and to_regprocedure('public.ranking_compute_metrics(timestamptz,timestamptz)') is not null
         and to_regprocedure('public.work_reading_metrics(uuid)') is not null
         and to_regclass('public.ranking_snapshot_entries') is not null as applied
    `;
    if (!applied) throw new Error('0054 and 0062 must be applied to this disposable database');

    const created = await Promise.all(Array.from({ length: 9 }, () => createTestUser()));
    users.push(...created);
    [author, unverified, deletedProfile, ...readers] = created;
    const verifiedIds = [author.id, deletedProfile.id, ...readers.map((r) => r.id)];
    await sql`update auth.users set phone_confirmed_at = now() where id = any(${verifiedIds}::uuid[])`;
    await sql`update profiles set deleted_at = now() where id = ${deletedProfile.id}`;
  }, 120_000);

  afterAll(async () => {
    try {
      // Every fixture row was rolled back; only the auth users remain.
      for (const u of users) await deleteTestUserStrict(u.id);
    } finally {
      await sql.end();
    }
  });

  it('builds KST Monday windows for weekly, monthly and all (D-07)', async () => {
    const runs = await inRollback(async (tx) => {
      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      return tx`
        select period_kind, period_start, period_end from public.ranking_snapshot_runs
         where (period_kind = 'weekly' and period_start = ${WEEK_START}::timestamptz)
            or (period_kind = 'monthly' and period_start = ${MONTH_START}::timestamptz)
            or (period_kind = 'all' and period_end = ${WEEK_END}::timestamptz)
         order by period_kind
      `;
    });
    expect(runs.map((r) => [r.period_kind, iso(r.period_start), iso(r.period_end)])).toEqual([
      ['all', iso(EPOCH), iso(WEEK_END)],
      ['monthly', iso(MONTH_START), iso(MONTH_END)],
      ['weekly', iso(WEEK_START), iso(WEEK_END)],
    ]);

    const windowOf = (kind: string, now: string) => inRollback(async (tx) => {
      await tx`select public.ranking_refresh_snapshot(${kind}, ${now}::timestamptz)`;
      const [run] = await tx`
        select period_start, period_end from public.ranking_snapshot_runs
         where period_kind = ${kind} order by generated_at desc, period_start desc limit 1
      `;
      return [iso(run.period_start), iso(run.period_end)];
    });
    // Same instant written in UTC.
    expect(await windowOf('weekly', '2031-03-09T15:00:00Z')).toEqual([iso(WEEK_START), iso(WEEK_END)]);
    // Sunday 23:59 KST still belongs to the previous Monday boundary.
    expect(await windowOf('weekly', '2031-03-09T14:59:00Z'))
      .toEqual([iso('2031-02-24T00:00:00+09:00'), iso(WEEK_START)]);
    expect(await windowOf('monthly', '2031-03-01T00:00:00+09:00')).toEqual([iso(MONTH_START), iso(MONTH_END)]);
    expect(await windowOf('monthly', '2031-02-28T23:59:00+09:00'))
      .toEqual([iso('2031-01-01T00:00:00+09:00'), iso(MONTH_START)]);
  });

  it('counts opened/completed records inside the half-open window and next-chapter opens at any time (D-09)', async () => {
    await inRollback(async (tx) => {
      const workA = await seedWorkA(tx);
      // c1: reached r0 r1 r2 r3 (4), done r0 r1 r2 (3), next r0 r1 (2)
      // c2: reached r0 r4 (2), done r0 (1), next r0 (1); c3: reached r0 (1)
      const weeklyMetrics = await metrics(tx, WEEK_START, WEEK_END, workA);
      expect(weeklyMetrics).toMatchObject({
        reached_readers: 5, total_reached: 7, total_completed: 4, pair_completed: 4, pair_next_opened: 3,
      });
      expect(weeklyMetrics.completion_rate).toBeCloseTo(4 / 7, 12);
      expect(weeklyMetrics.retention_rate).toBeCloseTo(3 / 4, 12);
      // all: [-infinity, 03-10): r4's earlier records join, r1's April c2 open and r5 stay out.
      expect(await metrics(tx, '-infinity', WEEK_END, workA)).toMatchObject({
        reached_readers: 5, total_reached: 8, total_completed: 5, pair_completed: 5, pair_next_opened: 4,
      });
      // February has no records for A.
      expect(await metrics(tx, MONTH_START, MONTH_END, workA)).toMatchObject({ reached_readers: 0, total_reached: 0 });

      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      const weekly = await entry(tx, 'weekly', WEEK_START, workA);
      expect(weekly).toMatchObject({
        reached_readers: 5, retention_rate: 0.75, genre: '판타지',
        serial_status: 'ongoing', is_rookie: false, published_chapter_count: 3,
      });
      expect(weekly.completion_rate).toBeCloseTo(4 / 7, 12);
      expect(weekly.overall_score).toBeCloseTo(referenceOverallScore(5, 4 / 7, 0.75), 5);
      expect(await entry(tx, 'monthly', MONTH_START, workA)).toBeUndefined();
      const all = await entry(tx, 'all', EPOCH, workA);
      expect(all.completion_rate).toBeCloseTo(5 / 8, 12);
      expect(all.retention_rate).toBeCloseTo(4 / 5, 12);
    });
  });

  it('puts February-only reading into the monthly snapshot and not the weekly one', async () => {
    await inRollback(async (tx) => {
      const workB = await makeWork(tx, 'ranking fixture B');
      const [c1, c2] = await makeChapters(tx, workB, 2);
      for (const [i, reader] of readers.slice(0, 5).entries()) {
        await read(tx, reader.id, workB, c1, '2031-02-28T23:00:00+09:00', '2031-02-28T23:59:00+09:00');
        if (i < 3) await read(tx, reader.id, workB, c2, '2031-03-01T00:00:00+09:00');
      }
      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      expect(await entry(tx, 'monthly', MONTH_START, workB)).toMatchObject({
        reached_readers: 5, completion_rate: 1,
      });
      expect((await entry(tx, 'monthly', MONTH_START, workB)).retention_rate).toBeCloseTo(3 / 5, 12);
      expect(await entry(tx, 'weekly', WEEK_START, workB)).toBeUndefined();
    });
  });

  it('matches work_reading_metrics on an unbounded window (0054 parity)', async () => {
    await inRollback(async (tx) => {
      const workA = await seedWorkA(tx);
      const [{ dto }] = await tx`select public.work_reading_metrics(${workA}) as dto`;
      const m = await metrics(tx, '-infinity', 'infinity', workA);
      expect(dto.sampleSufficient).toBe(true);
      expect(m.reached_readers).toBe(dto.reachedReaders);
      expect(m.reached_readers).toBe(6);
      expect(m.completion_rate).toBeCloseTo(dto.completionRate, 12);
      expect(m.retention_rate).toBeCloseTo(dto.retentionRate, 12);
    });
  });

  it('excludes owners, unverified and deleted profiles, 4-reader samples and works without a retention pair (D-04 / D-05 / U-01)', async () => {
    await inRollback(async (tx) => {
      const four = await makeWork(tx, 'ranking 4 readers');
      await seedWeeklyReaders(tx, four, await makeChapters(tx, four, 2), 4);
      const five = await makeWork(tx, 'ranking 5 readers');
      await seedWeeklyReaders(tx, five, await makeChapters(tx, five, 2), 5);

      // 4 verified readers + owner + unverified + deleted profile: still 4.
      const padded = await makeWork(tx, 'ranking padded sample');
      const paddedCh = await makeChapters(tx, padded, 2);
      await seedWeeklyReaders(tx, padded, paddedCh, 4);
      for (const excluded of [author.id, unverified.id, deletedProfile.id]) {
        await read(tx, excluded, padded, paddedCh[0], '2031-03-04T10:00:00+09:00', '2031-03-04T10:10:00+09:00');
        await read(tx, excluded, padded, paddedCh[1], '2031-03-05T10:00:00+09:00');
      }

      // One chapter only: 5 readers, completion 100%, retention null (U-01).
      const single = await makeWork(tx, 'ranking single chapter');
      const [only] = await makeChapters(tx, single, 1);
      for (const reader of readers.slice(0, 5)) {
        await read(tx, reader.id, single, only, '2031-03-04T10:00:00+09:00', '2031-03-04T10:10:00+09:00');
      }

      expect(await metrics(tx, WEEK_START, WEEK_END, padded)).toMatchObject({
        reached_readers: 4, completion_rate: null, retention_rate: null,
      });
      expect(await metrics(tx, WEEK_START, WEEK_END, single)).toMatchObject({
        reached_readers: 5, completion_rate: 1, retention_rate: null,
      });

      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      expect(await entry(tx, 'weekly', WEEK_START, four)).toBeUndefined();
      expect(await entry(tx, 'weekly', WEEK_START, padded)).toBeUndefined();
      expect(await entry(tx, 'weekly', WEEK_START, single)).toBeUndefined();
      const ranked = await entry(tx, 'weekly', WEEK_START, five);
      expect(ranked).toMatchObject({ reached_readers: 5, completion_rate: 0.5, retention_rate: 1 });
      expect(ranked.overall_score).toBeCloseTo(referenceOverallScore(5, 0.5, 1), 5);
    });
  });

  it('flags rookies by 10 chapters or 50k chars within 90 days and keeps serial_status (D-11 / D-13)', async () => {
    await inRollback(async (tx) => {
      const recent = '2030-12-10T00:00:01+09:00'; // p_now - 90 days + 1s
      const boundary = '2030-12-10T00:00:00+09:00'; // exactly 90 days: not a rookie
      // char_count is generated from content without whitespace, so 'a' * n counts exactly n.
      const cases = [
        { title: 'rookie 10ch', chapters: 10, publishedAt: recent, contents: undefined, rookie: true, status: 'completed' as const },
        { title: 'rookie 9ch', chapters: 9, publishedAt: recent, contents: undefined, rookie: false, status: 'ongoing' as const },
        { title: 'rookie 50k', chapters: 2, publishedAt: recent, contents: ['a'.repeat(25_000), 'a'.repeat(25_000)], rookie: true, status: 'ongoing' as const },
        { title: 'rookie 49999', chapters: 2, publishedAt: recent, contents: ['a'.repeat(25_000), 'a'.repeat(24_999)], rookie: false, status: 'ongoing' as const },
        { title: 'rookie 90d edge', chapters: 10, publishedAt: boundary, contents: undefined, rookie: false, status: 'ongoing' as const },
      ];
      const ids: string[] = [];
      for (const c of cases) {
        const id = await makeWork(tx, c.title, { serialStatus: c.status });
        const ch = await makeChapters(tx, id, c.chapters, { publishedAt: c.publishedAt, contents: c.contents });
        await seedWeeklyReaders(tx, id, ch, 5);
        ids.push(id);
      }
      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      for (const [i, c] of cases.entries()) {
        const row = await entry(tx, 'weekly', WEEK_START, ids[i]);
        expect(row, c.title).toMatchObject({ is_rookie: c.rookie, serial_status: c.status, published_chapter_count: c.chapters });
      }
    });
  });

  it('counts the rookie 90 days from the first publication ever, hidden chapters included (0078)', async () => {
    await inRollback(async (tx) => {
      const recent = '2031-02-01T00:00:00+09:00';
      const cases = [
        { title: 'unpublished old chapter', hide: 'is_published = false', at: OLD_PUBLISH, rookie: false },
        { title: 'deleted old chapter', hide: 'deleted_at = now()', at: OLD_PUBLISH, rookie: false },
        { title: 'hidden recent chapter', hide: 'is_published = false', at: recent, rookie: true },
        { title: 'never published draft', hide: 'is_published = false, published_at = null', at: OLD_PUBLISH, rookie: true },
      ];
      const ids: string[] = [];
      for (const c of cases) {
        const id = await makeWork(tx, c.title);
        const ch = await makeChapters(tx, id, 11, { publishedAt: recent });
        await tx.unsafe(`update chapters set published_at = '${c.at}' where id = '${ch[10]}'`);
        await tx.unsafe(`update chapters set ${c.hide} where id = '${ch[10]}'`);
        await seedWeeklyReaders(tx, id, ch, 5);
        ids.push(id);
      }
      await tx`select public.ranking_refresh_snapshot('weekly', ${P_NOW}::timestamptz)`;
      for (const [i, c] of cases.entries()) {
        // The hidden chapter never counts towards the 10-chapter minimum or the shown chapter count.
        expect(await entry(tx, 'weekly', WEEK_START, ids[i]), c.title)
          .toMatchObject({ is_rookie: c.rookie, published_chapter_count: 10 });
      }
    });
  });

  it('replaces the same run on re-run, keeps 8 weekly / 6 monthly runs and rolls back all kinds on failure', async () => {
    await inRollback(async (tx) => {
      const workA = await seedWorkA(tx);
      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      const first = await entry(tx, 'weekly', WEEK_START, workA);
      await tx`update public.ranking_snapshot_entries set overall_score = -1 where run_id = ${first.run_id} and work_id = ${workA}`;
      const ghost = await makeWork(tx, 'ranking ghost');
      await tx`
        insert into public.ranking_snapshot_entries (run_id, work_id, reached_readers, completion_rate, retention_rate, overall_score, serial_status)
        values (${first.run_id}, ${ghost}, 99, 1, 1, 1, 'ongoing')
      `;
      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      const second = await entry(tx, 'weekly', WEEK_START, workA);
      expect(second.run_id).toBe(first.run_id);
      expect(second.overall_score).toBe(first.overall_score);
      expect(await entry(tx, 'weekly', WEEK_START, ghost)).toBeUndefined();
      const [{ n }] = await tx`
        select count(*)::integer as n from public.ranking_snapshot_runs
         where period_kind = 'weekly' and period_start = ${WEEK_START}::timestamptz
      `;
      expect(n).toBe(1);
      const [{ entry_count, actual }] = await tx`
        select r.entry_count, (select count(*)::integer from public.ranking_snapshot_entries e where e.run_id = r.id) as actual
          from public.ranking_snapshot_runs r where r.id = ${first.run_id}
      `;
      expect(entry_count).toBe(actual);
    });

    await inRollback(async (tx) => {
      for (let k = 0; k < 10; k++) {
        await tx`select public.ranking_refresh_snapshot('weekly', ${P_NOW}::timestamptz + make_interval(days => ${7 * k}))`;
      }
      const weekly = await tx`select period_start from public.ranking_snapshot_runs where period_kind = 'weekly' order by period_start`;
      expect(weekly).toHaveLength(8);
      expect(iso(weekly[0].period_start)).toBe(iso('2031-03-17T00:00:00+09:00'));

      for (let k = 0; k < 8; k++) {
        await tx`select public.ranking_refresh_snapshot('monthly', ${P_NOW}::timestamptz + make_interval(months => ${k}))`;
      }
      const monthly = await tx`select period_start from public.ranking_snapshot_runs where period_kind = 'monthly' order by period_start`;
      expect(monthly).toHaveLength(6);
      expect(iso(monthly[0].period_start)).toBe(iso('2031-04-01T00:00:00+09:00'));
    });

    await inRollback(async (tx) => {
      await tx`
        create function public.ranking_test_fail_all() returns trigger language plpgsql as $$
        begin raise exception 'injected all failure'; end; $$
      `;
      await tx`
        create trigger ranking_test_fail_all before insert on public.ranking_snapshot_runs
        for each row when (new.period_kind = 'all') execute function public.ranking_test_fail_all()
      `;
      await expect(tx.savepoint((sp) => sp`select public.ranking_refresh_all(${P_NOW}::timestamptz)`))
        .rejects.toThrow(/injected all failure/);
      const [{ n }] = await tx`
        select count(*)::integer as n from public.ranking_snapshot_runs
         where (period_kind = 'weekly' and period_start = ${WEEK_START}::timestamptz)
            or (period_kind = 'monthly' and period_start = ${MONTH_START}::timestamptz)
      `;
      expect(n).toBe(0);
    });
  }, 180_000);

  it('refuses EXECUTE and writes for API roles with 42501 (T-23-01)', async () => {
    for (const role of ['authenticated', 'anon']) {
      for (const call of [
        (tx: TransactionSql) => tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`,
        (tx: TransactionSql) => tx`select public.ranking_refresh_snapshot('weekly', ${P_NOW}::timestamptz)`,
        (tx: TransactionSql) => tx`select * from public.ranking_compute_metrics('-infinity', 'infinity')`,
        (tx: TransactionSql) => tx`select * from public.ranking_config()`,
        (tx: TransactionSql) => tx`insert into public.ranking_snapshot_runs (period_kind, period_start, period_end) values ('weekly', now(), now() + interval '1 day')`,
      ]) {
        const state = await sqlState(async (tx) => {
          await tx.unsafe(`set local role ${role}`);
          await call(tx);
        });
        expect(state, role).toBe('42501');
      }
    }
  });

  it('shows snapshot rows to browsers and anon but 0 rows to OAuth bearers (T-23-02)', async () => {
    const counts = await inRollback(async (tx) => {
      await seedWorkA(tx);
      await tx`select public.ranking_refresh_all(${P_NOW}::timestamptz)`;
      const visible = async (claims: Record<string, string> | null, role: 'authenticated' | 'anon') => {
        await tx`select set_config('request.jwt.claims', ${claims ? JSON.stringify(claims) : ''}, true)`;
        await tx.unsafe(`set local role ${role}`);
        const [row] = await tx`
          select (select count(*)::integer from public.ranking_snapshot_runs) as runs,
                 (select count(*)::integer from public.ranking_snapshot_entries) as entries
        `;
        await tx`reset role`;
        return row;
      };
      const sub = readers[0].id;
      return {
        oauth: await visible({ sub, role: 'authenticated', client_id: 'ranking-test-client' }, 'authenticated'),
        browser: await visible({ sub, role: 'authenticated' }, 'authenticated'),
        anon: await visible(null, 'anon'),
      };
    });
    expect(counts.oauth).toEqual({ runs: 0, entries: 0 });
    expect(counts.browser.runs).toBeGreaterThan(0);
    expect(counts.browser.entries).toBeGreaterThan(0);
    expect(counts.anon.runs).toBeGreaterThan(0);
    expect(counts.anon.entries).toBeGreaterThan(0);
  });
});

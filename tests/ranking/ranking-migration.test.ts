import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Static contract for 0062_reader_ranking.sql (23-01, RANK-02 / RANK-03 / RANK-04).
 * Unit project: reads the migration text only, never touches a database.
 * The real-DB behavior (KST windows, 0054 parity, refresh idempotency, 42501) lives in
 * tests/ranking/ranking-refresh.database.test.ts behind RANKING_DB_TEST=1.
 */
const MIGRATIONS_DIR = path.join(process.cwd(), 'supabase', 'migrations');
const FILE = '0062_reader_ranking.sql';
const RAW = readFileSync(path.join(MIGRATIONS_DIR, FILE), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
/** Comments removed, function bodies kept. */
const SQL = RAW.replace(/--[^\n]*/g, '');
const LOWER = SQL.toLowerCase();

const TABLES = ['ranking_snapshot_runs', 'ranking_snapshot_entries'] as const;
const FUNCTIONS = {
  ranking_config: '',
  ranking_compute_metrics: 'timestamptz, timestamptz',
  ranking_refresh_snapshot: 'text, timestamptz',
  ranking_refresh_all: 'timestamptz',
} as const;

/** Header + attributes (text between `create function name(` and the opening dollar quote, plus the trailer). */
function functionDef(name: string) {
  const head = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\(`, 'i').exec(SQL);
  if (!head) throw new Error(`${name} is not defined`);
  const rest = SQL.slice(head.index);
  const open = rest.match(/\$(\w*)\$/);
  if (!open || open.index === undefined) throw new Error(`${name} has no dollar-quoted body`);
  const bodyStart = open.index + open[0].length;
  const bodyEnd = rest.indexOf(open[0], bodyStart);
  const trailerEnd = rest.indexOf(';', bodyEnd + open[0].length);
  return {
    attrs: `${rest.slice(0, bodyStart)} ${rest.slice(bodyEnd, trailerEnd)}`.toLowerCase(),
    body: rest.slice(bodyStart, bodyEnd),
  };
}

/** Pure reference of the 0062 overall score (RESEARCH §3), fed with the constants parsed from SQL. */
function referenceOverallScore(
  cfg: { wc: number; wr: number; ref: number },
  n: number, completion: number, retention: number,
) {
  const raw = (cfg.wc * completion + cfg.wr * retention) * Math.min(1, Math.log(1 + n) / Math.log(1 + cfg.ref));
  return Math.round(raw * 1e6) / 1e6;
}

describe('0062 reader ranking migration (static)', () => {
  it('is the only 0062 migration and wraps itself in one transaction', () => {
    const same = readdirSync(MIGRATIONS_DIR).filter((f) => f.startsWith('0062_'));
    expect(same).toEqual([FILE]);
    expect(SQL.trim().startsWith('begin;')).toBe(true);
    expect(SQL.trim().endsWith('commit;')).toBe(true);
  });

  it('never touches the scheduler extension and does not depend on 0051', () => {
    expect(SQL).not.toMatch(/\bcron\./i);
    expect(SQL).not.toMatch(/create\s+extension/i);
    expect(SQL).not.toMatch(/pg_cron/i);
    expect(SQL).not.toMatch(/0051|enforce_verified_for_paid_chapter/i);
  });

  it('has exactly one SECURITY DEFINER function: the guarded public pen-name lookup (23-05 review)', () => {
    const definers = [...new Set([...SQL.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]))]
      .filter((name) => /security\s+definer/.test(functionDef(name).attrs));
    expect(definers).toEqual(['ranking_public_pen_names']);
    expect(SQL).toMatch(/where public\.mcp_reject_oauth_caller\(\)\s+and p\.id = any \(p_owner_ids\[1:100\]\)/);
    expect(SQL).toMatch(/revoke all on function public\.ranking_public_pen_names\(uuid\[\]\) from public, anon, authenticated, service_role;/);
    expect(SQL).toMatch(/grant execute on function public\.ranking_public_pen_names\(uuid\[\]\) to anon, authenticated;/);
  });

  it('defines both snapshot tables with the RESEARCH §1 shape', () => {
    expect(SQL).toMatch(/create table if not exists public\.ranking_snapshot_runs \(/);
    expect(SQL).toMatch(/period_kind\s+text not null check \(period_kind in \('weekly', 'monthly', 'all'\)\)/);
    expect(SQL).toMatch(/unique \(period_kind, period_start\)/);
    expect(SQL).toMatch(/create table if not exists public\.ranking_snapshot_entries \(/);
    expect(SQL).toMatch(/run_id\s+uuid not null references public\.ranking_snapshot_runs\(id\) on delete cascade/);
    expect(SQL).toMatch(/work_id\s+uuid not null references public\.works\(id\) on delete cascade/);
    for (const column of ['reached_readers', 'completion_rate', 'retention_rate', 'overall_score', 'genre',
      'serial_status', 'is_rookie', 'published_chapter_count']) {
      expect(SQL, column).toMatch(new RegExp(`\\n\\s+${column}\\s+`));
    }
    expect(SQL).toMatch(/primary key \(run_id, work_id\)/);
    expect(SQL).toMatch(/on public\.ranking_snapshot_entries \(run_id, genre\)/);
  });

  it('opens public SELECT only and blocks OAuth bearers with the 0039 restrictive policy', () => {
    for (const table of TABLES) {
      expect(SQL, table).toMatch(new RegExp(`alter table public\\.${table} enable row level security;`));
      expect(SQL, table).toMatch(new RegExp(
        `create\\s+policy\\s+oauth_browser_only\\s+on\\s+public\\.${table}\\s+as\\s+restrictive\\s+for\\s+all\\s+to\\s+authenticated`
        + `\\s+using\\s*\\(\\s*\\(\\s*select\\s+auth\\.jwt\\(\\)\\s*->>\\s*'client_id'\\s*\\)\\s+is\\s+null\\s*\\)`
        + `\\s+with\\s+check\\s*\\(\\s*\\(\\s*select\\s+auth\\.jwt\\(\\)\\s*->>\\s*'client_id'\\s*\\)\\s+is\\s+null\\s*\\)`));
    }
    expect(SQL).toMatch(/create policy ranking_runs_public_read on public\.ranking_snapshot_runs\s+for select to anon, authenticated using \(true\)/);
    // 23-05 review: entries re-check the current public state of the work (deleted / branch draft / blinded)
    // inline on the works PK, without a per-row helper function (0050 BUG-02 timeout).
    const entriesPolicy = SQL.match(/create policy ranking_entries_public_read on public\.ranking_snapshot_entries[\s\S]*?\);\s*\n/)?.[0] ?? '';
    expect(entriesPolicy).toMatch(/for select to anon, authenticated using \(\s*exists \(/);
    for (const cond of [/w\.id = ranking_snapshot_entries\.work_id/, /w\.deleted_at is null/, /not w\.is_branch_draft/, /not w\.admin_blinded/]) {
      expect(entriesPolicy).toMatch(cond);
    }
    expect(entriesPolicy).not.toMatch(/world_work_reader_visible/);
    expect(SQL).toMatch(/revoke all on table public\.ranking_snapshot_runs, public\.ranking_snapshot_entries\s+from public, anon, authenticated, service_role;/);
    expect(SQL).toMatch(/grant select on table public\.ranking_snapshot_runs, public\.ranking_snapshot_entries\s+to anon, authenticated;/);
    // Browsers never get write privileges on the snapshot.
    const grants = [...LOWER.matchAll(/grant\s+([^;]*?)\s+on\s+table\s+([^;]*?)\s+to\s+([^;]*);/g)];
    for (const [, privileges, , roles] of grants) {
      if (/\b(anon|authenticated|public)\b/.test(roles)) expect(privileges.trim()).toBe('select');
    }
  });

  it('keeps every ranking_* function INVOKER with an empty search_path and EXECUTE revoked from all API roles', () => {
    for (const [name, args] of Object.entries(FUNCTIONS)) {
      const { attrs } = functionDef(name);
      expect(attrs, name).not.toMatch(/security\s+definer/);
      expect(attrs, name).toMatch(/set search_path = ''/);
      expect(SQL, name).toMatch(new RegExp(
        `revoke all on function public\\.${name}\\(${args}\\)\\s+from public, anon, authenticated, service_role;`));
    }
    for (const name of ['ranking_compute_metrics', 'ranking_refresh_snapshot', 'ranking_refresh_all']) {
      expect(functionDef(name).attrs, name).toMatch(/security invoker/);
    }
    expect([...LOWER.matchAll(/grant\s+execute\s+on\s+function\s+public\.(\w+)/g)].map((m) => m[1])).toEqual(['ranking_public_pen_names']);
  });

  it('ranking_config() is the single source of the D-02 / D-11 / D-15 constants', () => {
    const { body, attrs } = functionDef('ranking_config');
    expect(attrs).toMatch(/language sql stable/);
    for (const out of ['weight_completion numeric', 'weight_retention numeric', 'reach_reference integer',
      'rookie_min_chapters integer', 'rookie_min_chars integer', 'rookie_max_age_days integer',
      'max_rank integer', 'keep_weekly_runs integer', 'keep_monthly_runs integer']) {
      expect(attrs, out).toContain(`out ${out}`);
    }
    const values = [...body.matchAll(/([\d.]+)::(?:numeric|integer)/g)].map((m) => Number(m[1]));
    expect(values).toEqual([0.5, 0.5, 50, 10, 50000, 90, 100, 8, 6]);
  });

  it('ranking_compute_metrics follows the 0054 definitions with a half-open window (D-01 / D-05 / D-09 / U-03)', () => {
    const { body, attrs } = functionDef('ranking_compute_metrics');
    expect(attrs).toMatch(/language sql stable security invoker/);
    // Same live-work / live-chapter / adjacent-pair rules as 0054 and listWorkSeries.
    expect(body).toMatch(/w\.deleted_at is null[\s\S]*not coalesce\(w\.admin_blinded, false\)[\s\S]*not coalesce\(w\.is_branch_draft, false\)/);
    expect(body).toMatch(/partition by c\.work_id order by c\.order_index, c\.id/);
    expect(body).toMatch(/case when coalesce\(o\.next_live, false\) then o\.next_id else null end/);
    // Valid readers: owner, unverified (0052 helper, once per distinct candidate) and deleted profiles excluded.
    expect(body).toMatch(/verified as materialized/);
    expect(body).toMatch(/select distinct s\.user_id/);
    expect(body).toMatch(/public\.user_is_verified\(cu\.user_id\)/);
    expect(body).toMatch(/p\.deleted_at is null/);
    expect(body).toMatch(/s\.user_id <> lw\.owner_id/);
    // D-09: reached if opened or completed in [p_from, p_to); completed only in the window;
    // the next chapter row comes from the unwindowed valid_state.
    expect(body).toMatch(/vs\.opened_at >= p_from and vs\.opened_at < p_to/);
    expect(body).toMatch(/vs\.completed_at >= p_from and vs\.completed_at < p_to/);
    expect(body).toMatch(/left join valid_state nx on nx\.user_id = wd\.user_id and nx\.chapter_id = lc\.valid_next/);
    // Left-join NULL rows are never counted.
    expect(body).not.toMatch(/count\(\*\)/);
    expect(body).toMatch(/count\(wd\.user_id\) filter \(where wd\.done_in\)/);
    // Weighted rates and the sample threshold from 0053.
    expect(body).toMatch(/public\.reading_completion_config\(\)/);
    expect(body).toMatch(/t\.reached_readers >= cfg\.min_sample_readers and t\.total_reached > 0/);
    expect(body).toMatch(/t\.reached_readers >= cfg\.min_sample_readers and t\.pair_completed > 0/);
  });

  it('ranking_refresh_snapshot builds KST Monday windows, excludes null rates and prunes old runs (D-04 / D-07 / D-11 / D-13 / U-01)', () => {
    const { body, attrs } = functionDef('ranking_refresh_snapshot');
    expect(attrs).toMatch(/language plpgsql volatile security invoker/);
    expect(attrs).toMatch(/p_now timestamptz default now\(\)/);
    expect(body).toMatch(/pg_catalog\.pg_advisory_xact_lock\(pg_catalog\.hashtext\('ranking_refresh'\)\)/);
    expect(body).toMatch(/v_kst := p_now at time zone 'Asia\/Seoul'/);
    expect(body).toMatch(/v_week := pg_catalog\.date_trunc\('week', v_kst\)/);
    expect(body).toMatch(/v_start := \(v_week - interval '7 days'\) at time zone 'Asia\/Seoul'/);
    expect(body).toMatch(/\(pg_catalog\.date_trunc\('month', v_kst\) - interval '1 month'\) at time zone 'Asia\/Seoul'/);
    expect(body).toMatch(/v_start := 'epoch'::timestamptz/);
    expect(body).toMatch(/v_calc_from := '-infinity'::timestamptz/);
    expect(body).toMatch(/on conflict \(period_kind, period_start\) do update/);
    expect(body).toMatch(/delete from public\.ranking_snapshot_entries e where e\.run_id = v_run/);
    expect(body).toMatch(/from public\.ranking_compute_metrics\(v_calc_from, v_end\) m/);
    expect(body).toMatch(/where m\.completion_rate is not null\s+and m\.retention_rate is not null/);
    // Overall score: one SQL expression, 6 decimals.
    expect(body).toMatch(/round\(\s*\(\s*\(v_cfg\.weight_completion \*[\s\S]*v_cfg\.weight_retention \*[\s\S]*least\(1::numeric, ln\(1 \+ m\.reached_readers::numeric\) \/ ln\(1 \+ v_cfg\.reach_reference::numeric\)\)[\s\S]*,\s*6\s*\)::double precision/);
    // Rookie: 10 chapters OR 50k chars AND first publication within 90 days of p_now. Completed: serial_status.
    expect(body).toMatch(/ws\.live_chapters >= v_cfg\.rookie_min_chapters or ws\.live_chars >= v_cfg\.rookie_min_chars/);
    expect(body).toMatch(/ws\.first_published_at > p_now - pg_catalog\.make_interval\(days => v_cfg\.rookie_max_age_days\)/);
    expect(body).toMatch(/w\.serial_status/);
    expect(body).toMatch(/v_keep := v_cfg\.keep_weekly_runs/);
    expect(body).toMatch(/v_keep := v_cfg\.keep_monthly_runs/);
    expect(body).toMatch(/limit v_keep/);
    // Failures propagate so a scheduler run is marked failed (no swallowing).
    expect(body).not.toMatch(/exception\s+when/i);
  });

  it('ranking_refresh_all refreshes weekly, monthly and all inside the caller transaction', () => {
    const { body } = functionDef('ranking_refresh_all');
    expect(body).toMatch(/pg_advisory_xact_lock/);
    const order = ['weekly', 'monthly', 'all'].map((kind) => body.indexOf(`public.ranking_refresh_snapshot('${kind}', p_now)`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(body).not.toMatch(/exception\s+when/i);
    expect(body).not.toMatch(/\bcommit\b/i);
  });

  it('the score constants keep few-reader perfect works below well-read good works (D-02)', () => {
    const values = [...functionDef('ranking_config').body.matchAll(/([\d.]+)::(?:numeric|integer)/g)].map((m) => Number(m[1]));
    const cfg = { wc: values[0], wr: values[1], ref: values[2] };
    expect(referenceOverallScore(cfg, 5, 1, 1)).toBe(0.455707);
    expect(referenceOverallScore(cfg, 50, 1, 1)).toBe(1);
    expect(referenceOverallScore(cfg, 500, 0.4, 0.6)).toBe(0.5);
    expect(referenceOverallScore(cfg, 5, 1, 1)).toBeLessThan(referenceOverallScore(cfg, 30, 0.7, 0.6));
  });
});

describe('0078 rookie first publication', () => {
  const read = (file: string) => readFileSync(`supabase/migrations/${file}`, 'utf8').replace(/\r\n/g, '\n');
  const body = (sql: string) => {
    const from = sql.indexOf('create or replace function public.ranking_refresh_snapshot(');
    return sql.slice(from, sql.indexOf('\n$$;', from));
  };
  const cte = /with work_shape as \([\s\S]*?group by c\.work_id\n  \)/;

  it('changes only the work_shape CTE of the 0062 function and keeps it closed to API roles', () => {
    const next = read('0078_rookie_first_publish_all_chapters.sql');
    expect(body(next).replace(cte, '')).toBe(body(read('0062_reader_ranking.sql')).replace(cte, ''));
    expect(body(next)).toMatch(/count\(\*\) filter \(where c\.is_live\)/);
    expect(body(next)).toMatch(/min\(c\.published_at\) as first_published_at/);
    expect(next).toMatch(/revoke all on function public\.ranking_refresh_snapshot\(text, timestamptz\)\s+from public, anon, authenticated, service_role;/);
  });
});

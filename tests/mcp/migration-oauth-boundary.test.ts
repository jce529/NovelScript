import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Static D-17 regression guard (unit project, runs in CI without a database).
 *
 * 0039 closed every public table to MCP OAuth bearers (restrictive `oauth_browser_only`) and put
 * `public.mcp_reject_oauth_caller()` in front of every API-callable SECURITY DEFINER RPC, but only
 * for objects that existed when it ran. 0051..0058 then added tables and definer RPCs without
 * either, and only the disposable-DB catalog test (read-boundary.database.test.ts) noticed.
 * This test reads every migration after 0039 and fails when:
 *   - a new public table has no `oauth_browser_only` policy in the same or a later migration, or
 *   - a SECURITY DEFINER function definition does not call mcp_reject_oauth_caller() (plpgsql: as
 *     the first statement of the top-level block), unless it is classified in DEFINER_EXCEPTIONS.
 *     'private' exceptions must also end up with EXECUTE revoked from public, anon and
 *     authenticated and never re-granted to them.
 * Classify a new object here AND in read-boundary.database.test.ts (EXPOSED_DEFINER_RPCS /
 * EXPECTED_PUBLIC_TABLES).
 */
const MIGRATIONS_DIR = path.join(process.cwd(), 'supabase', 'migrations');
/** 0039 is the sweep itself; everything after it must carry the boundary on its own. */
const FIRST_CHECKED = 40;
/** The four MCP read tables get mcp_oauth_* policies instead (0039 section 2). */
const MCP_READ_TABLES = new Set(['works', 'chapters', 'kb_nodes', 'work_ai_instructions']);

/** `onlyIn`: the exception covers that migration file only; any other definition must be guarded. */
type Exception = { kind: 'private' | 'mcp-guard' | 'keep' | 'pre-0039' | 'superseded'; why: string; onlyIn?: string };
/** Definer functions after 0039 that intentionally do not call mcp_reject_oauth_caller(). */
const DEFINER_EXCEPTIONS: Record<string, Exception> = {
  // MCP bearer entry points: a live grant (+ owner) is re-checked inside the body.
  mcp_propose_chapter_draft: { kind: 'mcp-guard', why: '0041/0044 bearer-only proposal RPC' },
  mcp_propose_kb_edit: { kind: 'mcp-guard', why: '0041/0044 bearer-only proposal RPC' },
  mcp_propose_kb_create: { kind: 'mcp-guard', why: '0041 bearer-only proposal RPC' },
  mcp_whoami: { kind: 'mcp-guard', why: '0045 (Phase 14 branch) bearer identity RPC' },
  // Public-read policy helper with the same answer as anon (read-boundary 'keep').
  world_work_base_visible: { kind: 'keep', why: '0050 chapters_public_read policy helper' },
  world_work_public_meta_visible: { kind: 'keep', why: '0050 rewrite of the 0039 keep helper' },
  // Applied before 0039 by design; 0039 section 4b injects the guard into it.
  soft_delete_kb_node: { kind: 'pre-0039', why: '0040 restore, guarded by 0039', onlyIn: '0040_restore_soft_delete_kb_node_guard.sql' },
  // Phase 11 BUG-04: 0067 (already on the shared DB, service_role only) shipped unguarded; 0068 redefines both with the guard.
  acquire_byok_generation_lock: { kind: 'superseded', why: '0067 service_role-only lease, guarded by 0068', onlyIn: '0067_byok_generation_locks.sql' },
  release_byok_generation_lock: { kind: 'superseded', why: '0067 service_role-only lease, guarded by 0068', onlyIn: '0067_byok_generation_locks.sql' },
  // Called only from other definer bodies or triggers; nobody may EXECUTE them.
  user_is_verified: { kind: 'private', why: '0051/0052 helper of complete_chapter and the paid gate' },
  enforce_verified_for_paid_chapter: { kind: 'private', why: '0051 trigger function' },
  moderation_target_version: { kind: 'private', why: '0081 redefinition of the 0007 helper of the guarded admin RPCs' },
  enforce_age_rating_for_publish: { kind: 'private', why: '0080 trigger function' },
  chapter_retained: { kind: 'private', why: '0072 helper of can_view and the retained-chapter RPCs' },
  search_assert_admin: { kind: 'private', why: '0058 helper of the guarded admin RPCs' },
  search_public_work_baseline: { kind: 'private', why: '0058 helper of the guarded search RPCs' },
  search_public_work_scores: { kind: 'private', why: '0058 helper of the guarded search RPCs' },
  // 0059 redefines the 0001 auth.users trigger (nickname retry); EXECUTE is revoked from every API role.
  handle_new_user: { kind: 'private', why: '0059 trigger function on auth.users (was read-boundary keep)' },
};

type Migration = { file: string; num: number; text: string; bare: string };
type FunctionDef = { file: string; name: string; language: string; secdef: boolean; body: string };

function loadMigrations(): Migration[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d{4}_.*\.sql$/.test(file))
    .sort()
    .map((file) => {
      const text = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
      return { file, num: Number(file.slice(0, 4)), text, bare: stripNoise(text) };
    });
}

/** Removes comments and dollar-quoted bodies so statements can be split on ';'. */
function stripNoise(sql: string): string {
  return sql
    .replace(/(\$\w*\$)[\s\S]*?\1/g, "''")
    .replace(/--[^\n]*/g, '');
}

function functionDefs(m: Migration): FunctionDef[] {
  const defs: FunctionDef[] = [];
  const head = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\(/gi;
  for (let match = head.exec(m.text); match; match = head.exec(m.text)) {
    const open = m.text.slice(match.index).match(/\$(\w*)\$/);
    if (!open || open.index === undefined) throw new Error(`${m.file}: ${match[1]} has no dollar-quoted body`);
    const bodyStart = match.index + open.index + open[0].length;
    const bodyEnd = m.text.indexOf(open[0], bodyStart);
    const trailerEnd = m.text.indexOf(';', bodyEnd + open[0].length);
    const attrs = `${m.text.slice(match.index, bodyStart)} ${m.text.slice(bodyEnd, trailerEnd)}`.toLowerCase();
    defs.push({
      file: m.file,
      name: match[1].toLowerCase(),
      language: attrs.match(/language\s+(\w+)/)?.[1] ?? 'unknown',
      secdef: /security\s+definer/.test(attrs),
      body: m.text.slice(bodyStart, bodyEnd),
    });
    head.lastIndex = bodyEnd;
  }
  return defs;
}

/** plpgsql: the guard is the first statement after the top-level `begin` (declarations may precede). */
function guardProblem(def: FunctionDef): string | null {
  if (!def.body.includes('public.mcp_reject_oauth_caller()')) return 'no mcp_reject_oauth_caller()';
  if (def.language !== 'plpgsql') return null;
  const lines = def.body.split('\n');
  const first = lines.findIndex((line) => /\bbegin\b/i.test(line));
  if (lines[first]?.trim().toLowerCase() !== 'begin') return 'first begin line is not the top-level block';
  // Declaration initializers run before the guard: one that calls public.* can raise first (0058
  // get_search_counts answered OAuth with invalid_query instead of 42501).
  if (/:=[^;]*\bpublic\./i.test(lines.slice(0, first).join('\n'))) return 'declare initializer calls public.* before the guard';
  if (!/^perform public\.mcp_reject_oauth_caller\(\);/.test(lines[first + 1]?.trim() ?? '')) {
    return 'guard is not the first statement';
  }
  return null;
}

const ROLE_LIST = /\b(public|anon|authenticated)\b/g;

/** Final EXECUTE exposure of a function name to public/anon/authenticated, replaying grants in order. */
function exposedRoles(migrations: Migration[], name: string, fromNum: number): Set<string> {
  const roles = new Set(['public']); // CREATE FUNCTION grants EXECUTE to PUBLIC until revoked.
  const named = new RegExp(`\\bfunction[\\s\\S]*?\\b(?:public\\.)?${name}\\s*\\(`, 'i');
  for (const m of migrations.filter((x) => x.num >= fromNum)) {
    for (const statement of m.bare.split(';')) {
      const s = statement.trim().toLowerCase();
      if (!named.test(s)) continue;
      if (/^revoke\b[\s\S]*\bon\s+function\b/.test(s)) {
        for (const role of s.slice(s.lastIndexOf(' from ')).match(ROLE_LIST) ?? []) roles.delete(role);
      } else if (/^grant\s+execute\b/.test(s)) {
        for (const role of s.slice(s.lastIndexOf(' to ')).match(ROLE_LIST) ?? []) roles.add(role);
      }
    }
  }
  return roles;
}

describe('D-17 OAuth boundary in migrations after 0039 (static)', () => {
  const migrations = loadMigrations();
  const checked = migrations.filter((m) => m.num >= FIRST_CHECKED);

  it('finds the migrations it is meant to guard', () => {
    expect(checked.map((m) => m.file)).toEqual(expect.arrayContaining([
      '0057_author_subscriptions.sql', '0058_reader_search.sql',
    ]));
  });

  it('every new public table gets the restrictive oauth_browser_only policy', () => {
    const missing: string[] = [];
    for (const [i, m] of checked.entries()) {
      const create = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?\s*\(/gi;
      for (let match = create.exec(m.bare); match; match = create.exec(m.bare)) {
        const table = match[1].toLowerCase();
        if (MCP_READ_TABLES.has(table)) continue;
        const policy = new RegExp(
          `create\\s+policy\\s+oauth_browser_only\\s+on\\s+(?:public\\.)?${table}\\s+as\\s+restrictive\\s+for\\s+all\\s+to\\s+authenticated`
          + `\\s+using\\s*\\(\\s*\\(\\s*select\\s+auth\\.jwt\\(\\)\\s*->>\\s*'client_id'\\s*\\)\\s+is\\s+null\\s*\\)`
          + `\\s+with\\s+check\\s*\\(\\s*\\(\\s*select\\s+auth\\.jwt\\(\\)\\s*->>\\s*'client_id'\\s*\\)\\s+is\\s+null\\s*\\)`, 'i');
        if (!checked.slice(i).some((later) => policy.test(later.text))) missing.push(`${m.file}: ${table}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every SECURITY DEFINER function starts with mcp_reject_oauth_caller() or is a classified exception', () => {
    const problems: string[] = [];
    for (const def of checked.flatMap(functionDefs)) {
      const exception = DEFINER_EXCEPTIONS[def.name];
      if (!def.secdef || (exception && (!exception.onlyIn || exception.onlyIn === def.file))) continue;
      const problem = guardProblem(def);
      if (problem) problems.push(`${def.file}: ${def.name} (${problem})`);
    }
    expect(problems).toEqual([]);
  });

  it("'private' exceptions end with no EXECUTE for public, anon or authenticated", () => {
    const leaks: string[] = [];
    const defs = checked.flatMap((m) => functionDefs(m).map((def) => ({ ...def, num: m.num })));
    for (const [name, exception] of Object.entries(DEFINER_EXCEPTIONS)) {
      if (exception.kind !== 'private') continue;
      const first = defs.find((def) => def.name === name);
      if (!first) continue; // e.g. defined only on another branch
      const roles = exposedRoles(migrations, name, first.num);
      if (roles.size) leaks.push(`${name}: ${[...roles].join(', ')}`);
    }
    expect(leaks).toEqual([]);
  });

  it('the static checks catch the 0051..0058 regression shape', () => {
    const fake: Migration = {
      file: '9999_fake.sql', num: 9999,
      text: [
        'create table public.fake_rows (id uuid primary key);',
        'create or replace function public.fake_rpc() returns int',
        "language plpgsql security definer set search_path = '' as $$",
        'begin',
        '  return 1;',
        'end;',
        '$$;',
      ].join('\n'),
      bare: '',
    };
    fake.bare = stripNoise(fake.text);
    const [def] = functionDefs(fake);
    expect(def).toMatchObject({ name: 'fake_rpc', language: 'plpgsql', secdef: true });
    expect(guardProblem(def)).toBe('no mcp_reject_oauth_caller()');
    expect(guardProblem({ ...def, body: def.body.replace('  return 1;', '  return 1;\n  perform public.mcp_reject_oauth_caller();') }))
      .toBe('guard is not the first statement');
    const early = def.body.replace('begin', "declare v text := public.search_like_pattern(null);\nbegin\n  perform public.mcp_reject_oauth_caller();");
    expect(guardProblem({ ...def, body: early })).toBe('declare initializer calls public.* before the guard');
    expect(exposedRoles([fake], 'fake_rpc', 9999)).toEqual(new Set(['public']));
  });
});

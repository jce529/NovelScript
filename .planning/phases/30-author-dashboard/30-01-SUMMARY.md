---
phase: 30-author-dashboard
plan: 01
subsystem: database
tags: [supabase, rpc, security-definer, mcp-boundary, bookmarks]
requires: []
provides:
  - "public.author_work_bookmark_count(uuid) -> bigint (owner-only, browser session only)"
affects: [30-author-dashboard dashboard data loader]
tech-stack:
  added: []
  patterns: ["plpgsql SECURITY DEFINER with mcp_reject_oauth_caller() first statement, uniform 42501 rejection"]
key-files:
  created:
    - supabase/migrations/0064_author_bookmark_count.sql
    - tests/studio/author-bookmark-count.database.test.ts
  modified:
    - tests/mcp/read-boundary.database.test.ts
decisions:
  - "Missing, deleted, foreign-owned and null work ids all raise the same 'forbidden' 42501 so the RPC never reveals whether a work exists"
  - "search_path = '' with fully qualified public.* references"
requirements: [HUB-02]
metrics:
  duration: "~25m"
  completed: 2026-12-15
---

# Phase 30 Plan 01: Author bookmark count RPC Summary

Owner-only `author_work_bookmark_count(p_work_id uuid) returns bigint` (migration 0064) lets an author read the bookmark count of one of their own works while the OAuth guard, uniform 42501 rejection, and authenticated-only EXECUTE keep readers' identities and other authors' numbers out of reach.

## What was built

- **0064_author_bookmark_count.sql**: plpgsql SECURITY DEFINER, `set search_path = ''`, first statement `perform public.mcp_reject_oauth_caller();`. Then `auth.uid()` must own a non-deleted `works` row with that id; otherwise `raise exception 'forbidden' using errcode = '42501'` (same path for unknown / deleted / foreign / null). Returns only `count(*)` from `work_bookmarks`. `revoke all ... from public, anon, authenticated, service_role; grant execute ... to authenticated`. No new tables, no credit RPC.
- **read-boundary.database.test.ts**: `'author_work_bookmark_count(uuid)': 'block'` added to `EXPOSED_DEFINER_RPCS`.
- **author-bookmark-count.database.test.ts** (db project, `describe.skipIf(!SUPABASE_DB_URL...)`): authors A (2 works: 3 and 0 bookmarks) and B (1 work: 2 bookmarks) with three readers. Checks exact counts, a bigint scalar with no reader identifiers, the same 42501 for a foreign work, an unknown id and a reader with no works, rejection of a null id, OAuth `client_id` JWT returning 42501 'browser session required', and anon/PUBLIC with no EXECUTE (plus secdef and a fixed search_path). `assertDisposableRef` refuses the shared ref. Probes run as `set local role` and are always rolled back.

## Commits

| Task | Commit | Message |
|------|--------|---------|
| 1 (RED) | 9055431 | test(30-01): add failing owner-boundary test for author bookmark count |
| 2 (GREEN) | 7d92733 | feat(30-01): add owner-only author_work_bookmark_count RPC (0064) |

## Verification

- Static: `tests/mcp/migration-oauth-boundary.test.ts` 5/5 passed.
- RED: before 0064, the new suite failed in beforeAll ("0064 ... is not applied").
- Disposable DB (`check-disposable-migrations.mjs` OK, shared ref refused) with **0064 applied only**. No other migrations were applied, and the prerequisites were already there.
- `read-boundary.database.test.ts` + `author-bookmark-count.database.test.ts`: **26/26 passed** (6 new + 20 read-boundary).

## Deviations from Plan

**1. [Rule 3 - Blocking] Disposable ref source for the DB suites**
- `.env.disposable` has no `MCP_DISPOSABLE_PROJECT_REF`, so with the plain `node --env-file=... vitest` command `read-boundary.database.test.ts` skips itself entirely (its `ready` flag needs that var).
- The new suite does not require that var. It derives the ref from `MCP_DISPOSABLE_PROJECT_REF`, then `TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF`, then the API host, and still calls `assertDisposableRef` (it cross-checks the API and DB URLs and refuses `ymudwg`).
- To actually run read-boundary, I used a scratch wrapper. It sets `MCP_DISPOSABLE_PROJECT_REF` from `TEMPLATE_MIGRATION_DISPOSABLE_PROJECT_REF`, refuses the shared prefix, and spawns vitest. The wrapper is not committed. Suggestion: add `MCP_DISPOSABLE_PROJECT_REF` to `.env.disposable`.

**2. [Rule 1 - Bug] Test probe transaction handling**
- My first `callAs` caught the error inside `sql.begin`. postgres.js still rejected the transaction, so expected 42501s surfaced as test failures. I rewrote it to capture the error outside `begin` and to force a rollback with a sentinel on success. This is included in commit 7d92733.

## Threat model coverage

- T-30-01: owner check before any data access, count-only return, cross-owner/unknown/reader cases tested.
- T-30-02: guard is the first statement (static test), authenticated-only grant, catalog `block`, OAuth claim test.

## Known Stubs

None.

## Self-Check: PASSED

- FOUND: supabase/migrations/0064_author_bookmark_count.sql
- FOUND: tests/studio/author-bookmark-count.database.test.ts
- FOUND: 9055431, 7d92733

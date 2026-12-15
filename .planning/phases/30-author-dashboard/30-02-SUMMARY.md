---
phase: 30-author-dashboard
plan: 02
subsystem: economy
tags: [economy, ledger, wallet, server-only, rls]
requires: []
provides:
  - lib/economy/summary.ts getEconomySummary / economyPeriodRange / EconomySummary / EconomyPeriod
affects: [31-author-economy-settlement]
tech-stack:
  added: []
  patterns: [BigInt sum, explicit range pagination, per-field null on error]
key-files:
  created: [lib/economy/summary.ts, tests/economy/summary.test.ts]
  modified: []
requirements: [HUB-03]
metrics:
  completed: 2026-12-15
---

# Phase 30 Plan 02: Economy summary Summary

Server-only `getEconomySummary` (RLS session client) returning wallet balance (via `getAiWalletStatus`) and net CONTENT_SALE author credit for a KST period, with field-independent null on error.

## Exports

```ts
export type EconomyPeriod = 'this_month' | '7d' | '30d' | 'all';
export type EconomySummary = { balance: number | null; authorCreditThisPeriod: number | null };
export function economyPeriodRange(period: EconomyPeriod, now?: Date): { startUtc: string; endUtc: string };
export async function getEconomySummary(supabase: SupabaseClient, input: { userId: string; period: EconomyPeriod; now?: Date }): Promise<EconomySummary>;
```

Ranges: this_month = `kstMonthUtcRange(now).startUtc`..now; 7d/30d = KST midnight today minus 6/29 days..now; all = epoch..now.

## Deviations from Plan

None - plan executed as written. Test file was committed first (RED), then implementation (GREEN).

## Verification

`vitest run tests/economy/summary.test.ts`: 14 passed. `tsc --noEmit`: no errors in the plan's files.

## Self-Check: PASSED

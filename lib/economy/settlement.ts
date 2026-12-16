import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { economyPeriodRange } from '@/lib/economy/summary';

/**
 * 31-01 (HUB-06): wrapper for the 0065 `author_settlement_breakdown` definer RPC.
 *
 * Uses the caller's session client only (no admin client). The RPC scopes everything to auth.uid(),
 * so the response is the caller's own CONTENT_SALE ledger split into chapters / KST days, a chapter-less
 * `환불 차감` group for negative rows and an unattributed residual. Every response is validated here; a
 * malformed or failed response is `{ ok: false }`, never zeros, so screens can show an error state.
 * The DTO carries no buyer id, order id or individual timestamp (only `YYYY-MM-DD` KST day keys).
 */

export type SettlementChapter = {
  workId: string;
  workTitle: string;
  chapterId: string | null;
  /** order_index + 1 (`{n}화`), null when the chapter row is gone. */
  chapterNumber: number | null;
  chapterTitle: string | null;
  /** Latest settled price snapshot (order_items.price) in tokens. */
  price: number;
  count: number;
  credit: number;
};

export type SettlementDayChapter = {
  day: string;
  workId: string;
  workTitle: string;
  chapterId: string | null;
  chapterNumber: number | null;
  chapterTitle: string | null;
  count: number;
  paidTokens: number;
  credit: number;
};

export type SettlementDay = { day: string; credit: number };

export type SettlementBreakdown = {
  rateBps: number;
  /** Unfiltered: net CONTENT_SALE ledger sum (can be negative). Work filter: that work's attributed credit. */
  totalCredit: number;
  permanentCount: number;
  permanentCredit: number;
  /** Sum of negative CONTENT_SALE rows (<= 0). Always 0 with a work filter. */
  refundCredit: number;
  /** Ledger credit not matched to an order item (normally 0). Always 0 with a work filter. */
  unattributedCredit: number;
  distinctBuyers: number;
  /** Ascending KST days, sum == totalCredit. */
  days: SettlementDay[];
  chapters: SettlementChapter[];
  dayChapters: SettlementDayChapter[];
  unattributedDays: SettlementDay[];
  refundDays: SettlementDay[];
};

export type SettlementResult =
  | { ok: true; data: SettlementBreakdown }
  | { ok: false; reason: 'forbidden' | 'error' };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class InvalidResponse extends Error {}

function int(value: unknown): number {
  const n = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new InvalidResponse();
  return n;
}
function nonNegative(value: unknown): number {
  const n = int(value);
  if (n < 0) throw new InvalidResponse();
  return n;
}
function day(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) throw new InvalidResponse();
  return value;
}
function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new InvalidResponse();
  return value;
}
function optionalUuid(value: unknown): string | null {
  return value === null || value === undefined ? null : uuid(value);
}
function text(value: unknown): string {
  if (typeof value !== 'string') throw new InvalidResponse();
  return value;
}
function optionalText(value: unknown): string | null {
  return value === null || value === undefined ? null : text(value);
}
function optionalInt(value: unknown): number | null {
  return value === null || value === undefined ? null : int(value);
}
function list<T>(value: unknown, map: (row: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(value)) throw new InvalidResponse();
  return value.map((row) => {
    if (!row || typeof row !== 'object') throw new InvalidResponse();
    return map(row as Record<string, unknown>);
  });
}
const dayRow = (row: Record<string, unknown>): SettlementDay => ({ day: day(row.day), credit: int(row.credit) });

/** Validates the 0065 jsonb payload. Throws InvalidResponse on any shape or sum mismatch. */
export function parseSettlementBreakdown(raw: unknown): SettlementBreakdown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new InvalidResponse();
  const r = raw as Record<string, unknown>;
  const data: SettlementBreakdown = {
    rateBps: int(r.rateBps),
    totalCredit: int(r.totalCredit),
    permanentCount: nonNegative(r.permanentCount),
    permanentCredit: int(r.permanentCredit),
    refundCredit: int(r.refundCredit),
    unattributedCredit: int(r.unattributedCredit),
    distinctBuyers: nonNegative(r.distinctBuyers),
    days: list(r.days, dayRow),
    chapters: list(r.chapters, (row) => ({
      workId: uuid(row.workId),
      workTitle: text(row.workTitle),
      chapterId: optionalUuid(row.chapterId),
      chapterNumber: optionalInt(row.chapterNumber),
      chapterTitle: optionalText(row.chapterTitle),
      price: nonNegative(row.price),
      count: nonNegative(row.count),
      credit: int(row.credit),
    })),
    dayChapters: list(r.dayChapters, (row) => ({
      day: day(row.day),
      workId: uuid(row.workId),
      workTitle: text(row.workTitle),
      chapterId: optionalUuid(row.chapterId),
      chapterNumber: optionalInt(row.chapterNumber),
      chapterTitle: optionalText(row.chapterTitle),
      count: nonNegative(row.count),
      paidTokens: nonNegative(row.paidTokens),
      credit: int(row.credit),
    })),
    unattributedDays: list(r.unattributedDays, dayRow),
    refundDays: list(r.refundDays, dayRow),
  };
  if (data.rateBps < 0 || data.rateBps > 10000 || data.refundCredit > 0) throw new InvalidResponse();
  const sum = (rows: { credit: number }[]) => rows.reduce((total, row) => total + row.credit, 0);
  // The RPC's own identities; a mismatch means the payload is not trustworthy.
  if (sum(data.days) !== data.totalCredit) throw new InvalidResponse();
  if (sum(data.chapters) + data.unattributedCredit + data.refundCredit !== data.totalCredit) throw new InvalidResponse();
  if (sum(data.chapters) !== data.permanentCredit) throw new InvalidResponse();
  if (sum(data.refundDays) !== data.refundCredit || sum(data.unattributedDays) !== data.unattributedCredit) {
    throw new InvalidResponse();
  }
  return data;
}

/**
 * Reads the caller's settlement breakdown for [startUtc, endUtc). `workId` must already be one of the
 * caller's works (earnings.ts checks it); the RPC rejects anything else with 42501 -> `forbidden`.
 */
export async function getSettlementBreakdown(
  supabase: SupabaseClient,
  input: { startUtc: string; endUtc: string; workId?: string | null },
): Promise<SettlementResult> {
  // At exactly KST 00:00 on the 1st, `this_month` is an empty window (start == end) that the RPC rejects as an
  // invalid range. Query a 1 ms window instead: it holds no rows, but still returns the DB rate and empty groups.
  const startMs = Date.parse(input.startUtc);
  const endMs = Date.parse(input.endUtc);
  const endUtc = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs
    ? new Date(startMs + 1).toISOString()
    : input.endUtc;
  try {
    const { data, error } = await supabase.rpc('author_settlement_breakdown', {
      p_start_at: input.startUtc,
      p_end_at: endUtc,
      p_work_id: input.workId ?? null,
    });
    if (error) return { ok: false, reason: error.code === '42501' ? 'forbidden' : 'error' };
    return { ok: true, data: parseSettlementBreakdown(data) };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** Cumulative range ([1970-01-01, now)) — the same bounds getEconomySummary uses for `period: 'all'`. */
export function cumulativeSettlementRange(now: Date = new Date()): { startUtc: string; endUtc: string } {
  return economyPeriodRange('all', now);
}

/** `작가 {n}% · 플랫폼 {m}%` numbers from the DB rate (basis points), never hard-coded. */
export function rateSplit(rateBps: number): { authorPercent: number; platformPercent: number } {
  const authorPercent = Math.round(rateBps / 100);
  return { authorPercent, platformPercent: 100 - authorPercent };
}

import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { CsvCell } from '@/lib/economy/csv';
import type { SettlementBreakdown, SettlementDay } from '@/lib/economy/settlement';

/**
 * 31-03 (HUB-06): 정산·수익 view model built from the 0065 breakdown.
 *
 * Pure functions (work filter check, chapter rows, credit history groups, cursor, CSV cells) plus one loader
 * for the caller's own works. Nothing here carries a buyer id, order id or individual timestamp: chapter rows
 * and KST day groups only. Rental is not built yet (D-06): rental price stays `—` and rental count 0.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const REFUND_LABEL = '환불 차감';
export const UNATTRIBUTED_LABEL = '내역 없음';
export const CREDIT_HISTORY_PAGE_SIZE = 50;

export type OwnWork = { id: string; title: string; free: boolean };

export type EarningsChapterRow = {
  key: string;
  kind: 'chapter' | 'unattributed' | 'refund';
  work: string;
  /** `{n}화`, `회차 정보 없음`, or `—` for the refund / unattributed rows. */
  chapter: string;
  /** Settled price snapshot in tokens; null on the refund / unattributed rows. */
  price: number | null;
  permanentCount: number;
  rentalCount: 0;
  credit: number;
};

export type EarningsCreditRow = {
  key: string;
  kind: 'chapter' | 'unattributed' | 'refund';
  day: string;
  label: string;
  /** Sum of settled prices of the group; null on the refund / unattributed rows. */
  paidTokens: number | null;
  credit: number;
};

/** `{n}화` (order_index + 1) or a placeholder when the chapter row is gone. */
export function chapterLabel(chapterNumber: number | null): string {
  return chapterNumber === null ? '회차 정보 없음' : `${chapterNumber}화`;
}

/** The caller's live works (title order) with a `free` flag (no paid chapter). Null on a read failure. */
export async function loadOwnWorks(supabase: SupabaseClient, userId: string): Promise<OwnWork[] | null> {
  try {
    const { data, error } = await supabase
      .from('works')
      .select('id, title, owner_id')
      .eq('owner_id', userId)
      .is('deleted_at', null)
      .order('title', { ascending: true });
    if (error) return null;
    const works = ((data ?? []) as { id: string; title: string | null; owner_id: string }[]).filter(
      (row) => row.owner_id === userId,
    );
    if (works.length === 0) return [];
    const paid = new Set<string>();
    for (let i = 0; i < works.length; i += 200) {
      const ids = works.slice(i, i + 200).map((w) => w.id);
      const { data: chapters, error: chapterError } = await supabase
        .from('chapters')
        .select('work_id')
        .in('work_id', ids)
        .not('price_tier', 'is', null)
        .limit(1000);
      if (chapterError) return null;
      for (const row of (chapters ?? []) as { work_id: string }[]) paid.add(row.work_id);
    }
    return works.map((w) => ({ id: w.id, title: w.title?.trim() || '제목 없음', free: !paid.has(w.id) }));
  } catch {
    return null;
  }
}

/**
 * `?work=` check: absent -> no filter; a UUID that is one of the caller's works -> that work; anything else
 * (malformed, someone else's, deleted) -> rejected. The RPC re-checks ownership (42501).
 */
export function resolveWorkFilter(
  raw: string | string[] | undefined | null,
  works: readonly OwnWork[],
): { ok: true; workId: string | null } | { ok: false } {
  if (raw === undefined || raw === null || raw === '') return { ok: true, workId: null };
  if (typeof raw !== 'string' || !UUID.test(raw)) return { ok: false };
  const id = raw.toLowerCase();
  const work = works.find((w) => w.id.toLowerCase() === id);
  return work ? { ok: true, workId: work.id } : { ok: false };
}

/**
 * Chapter table rows: chapters with sales, credit desc then work title / chapter number. Without a work filter a
 * non-zero unattributed residual and a negative refund total get their own rows, so the rows always sum to
 * `totalCredit`. With a work filter only that work's chapters appear (the RPC returns 0 refund / residual).
 */
export function buildChapterRows(breakdown: SettlementBreakdown, options: { filtered: boolean }): EarningsChapterRow[] {
  const chapters = breakdown.chapters
    .filter((c) => c.count > 0 || c.credit !== 0)
    .slice()
    .sort(
      (a, b) =>
        b.credit - a.credit ||
        a.workTitle.localeCompare(b.workTitle, 'ko') ||
        (a.chapterNumber ?? Number.MAX_SAFE_INTEGER) - (b.chapterNumber ?? Number.MAX_SAFE_INTEGER) ||
        (a.chapterId ?? '').localeCompare(b.chapterId ?? ''),
    );
  const rows: EarningsChapterRow[] = chapters.map((c) => ({
    key: `chapter:${c.workId}:${c.chapterId ?? 'none'}`,
    kind: 'chapter',
    work: c.workTitle,
    chapter: chapterLabel(c.chapterNumber),
    price: c.price,
    permanentCount: c.count,
    rentalCount: 0,
    credit: c.credit,
  }));
  if (!options.filtered) {
    if (breakdown.unattributedCredit !== 0) {
      rows.push({
        key: 'unattributed',
        kind: 'unattributed',
        work: `작가 크레딧 · ${UNATTRIBUTED_LABEL}`,
        chapter: '—',
        price: null,
        permanentCount: 0,
        rentalCount: 0,
        credit: breakdown.unattributedCredit,
      });
    }
    if (breakdown.refundCredit < 0) {
      rows.push({
        key: 'refund',
        kind: 'refund',
        work: REFUND_LABEL,
        chapter: '—',
        price: null,
        permanentCount: 0,
        rentalCount: 0,
        credit: breakdown.refundCredit,
      });
    }
  }
  return rows;
}

export function chapterRowsTotal(rows: readonly EarningsChapterRow[]): number {
  return rows.reduce((sum, row) => sum + row.credit, 0);
}

/** CSV cells in EARNINGS_CSV_HEADER order. Rental price is an empty cell, rental count 0. */
export function chapterCsvCells(row: EarningsChapterRow): CsvCell[] {
  return [row.work, row.chapter, row.price ?? '—', '', row.permanentCount, row.rentalCount, row.credit];
}

const RANK = { chapter: 0, unattributed: 1, refund: 2 } as const;

type HistoryOrder = { day: string; rank: number; sub: string };

function orderOf(row: EarningsCreditRow): HistoryOrder {
  const [day, rank, sub] = row.key.split('|');
  return { day, rank: Number(rank), sub: sub ?? '' };
}

/** Day desc, then chapter groups → unattributed → refund, then a stable sub key. */
function compareOrder(a: HistoryOrder, b: HistoryOrder): number {
  if (a.day !== b.day) return a.day < b.day ? 1 : -1;
  if (a.rank !== b.rank) return a.rank - b.rank;
  return a.sub < b.sub ? -1 : a.sub > b.sub ? 1 : 0;
}

/**
 * 크레딧 내역: KST day × chapter groups (`{n}화 소장 {k}건`), plus day groups for the unattributed residual and the
 * refund deductions when unfiltered. Keys are `{day}|{rank}|{sub}` and double as the cursor order.
 */
export function buildCreditHistory(breakdown: SettlementBreakdown, options: { filtered: boolean }): EarningsCreditRow[] {
  const rows: EarningsCreditRow[] = breakdown.dayChapters.map((g) => {
    const chapter = `${chapterLabel(g.chapterNumber)} 소장 ${g.count}건`;
    return {
      key: `${g.day}|${RANK.chapter}|${g.workId}:${g.chapterId ?? 'none'}`,
      kind: 'chapter',
      day: g.day,
      label: options.filtered ? chapter : `${g.workTitle} ${chapter}`,
      paidTokens: g.paidTokens,
      credit: g.credit,
    };
  });
  if (!options.filtered) {
    const days = (list: SettlementDay[], kind: 'unattributed' | 'refund', label: string) =>
      list
        .filter((d) => d.credit !== 0)
        .map<EarningsCreditRow>((d) => ({ key: `${d.day}|${RANK[kind]}|`, kind, day: d.day, label, paidTokens: null, credit: d.credit }));
    rows.push(...days(breakdown.unattributedDays, 'unattributed', `작가 크레딧 · ${UNATTRIBUTED_LABEL} (일별 합계)`));
    rows.push(...days(breakdown.refundDays, 'refund', `${REFUND_LABEL} (일별 합계)`));
  }
  return rows.sort((a, b) => compareOrder(orderOf(a), orderOf(b)));
}

const CURSOR_KEY = /^\d{4}-\d{2}-\d{2}\|[012]\|([0-9a-f-]{36}:([0-9a-f-]{36}|none))?$/;

export function encodeCreditCursor(key: string): string {
  return Buffer.from(JSON.stringify({ k: key }), 'utf8').toString('base64url');
}

export function decodeCreditCursor(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 200 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length !== 1) return null;
    const key = (parsed as { k?: unknown }).k;
    return typeof key === 'string' && CURSOR_KEY.test(key) ? key : null;
  } catch {
    return null;
  }
}

/** Rows strictly after `cursor` (or from the start), `size` of them, and the next cursor when more remain. */
export function pageCreditHistory(
  rows: readonly EarningsCreditRow[],
  cursor: string | null,
  size: number = CREDIT_HISTORY_PAGE_SIZE,
): { rows: EarningsCreditRow[]; nextCursor: string | null } {
  const after = cursor === null
    ? rows
    : rows.filter((row) => {
        const [day, rank, sub] = cursor.split('|');
        return compareOrder(orderOf(row), { day, rank: Number(rank), sub: sub ?? '' }) > 0;
      });
  const page = after.slice(0, size);
  const last = page[page.length - 1];
  return { rows: page, nextCursor: after.length > size && last ? encodeCreditCursor(last.key) : null };
}

/** Daily credit for every KST day of the period (missing days 0), in day order. */
export function fillCreditDays(days: readonly SettlementDay[], dayKeys: readonly string[]): SettlementDay[] {
  const byDay = new Map(days.map((d) => [d.day, d.credit]));
  return dayKeys.map((day) => ({ day, credit: byDay.get(day) ?? 0 }));
}

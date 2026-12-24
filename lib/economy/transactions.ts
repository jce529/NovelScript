import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AI_GENERATION_REFERENCE_TYPE } from '@/lib/ai/paid-generation';
import { TOPUP_REFERENCE_TYPE, TOPUP_REFUND_REFERENCE_TYPE } from '@/lib/payments/tiers';
import {
  CONTENT_ORDER_REFERENCE_TYPE,
  CONTENT_REFUND_REFERENCE_TYPE,
  CONTENT_SALE_REFERENCE_TYPE,
  SPEND_REFERENCE_TYPES,
} from '@/lib/economy/summary';
import { getSettlementBreakdown, type SettlementBreakdown } from '@/lib/economy/settlement';
import { formatKstDateTime } from '@/lib/economy/csv';
import { kstDayStartUtc } from '@/lib/economy/period';
import {
  loadChapterNumbers,
  loadOrderItems,
  loadUsageByKeys,
  loadWorkTitles,
  modelDisplayName,
} from '@/lib/economy/ledger-context';

/**
 * 31-02 (HUB-05, D-10·D-15·D-16): the economy transaction list.
 *
 * Two sources merged into one list ordered by (bucket time desc, stable key desc) with one exclusive cursor:
 *  - the caller's own ledger rows, **never** CONTENT_SALE (per-order sale rows would expose purchase times);
 *  - author credit as 0065 groups only: KST day × chapter (`credit:{day}:{work}:{chapter}`), the
 *    chapter-less `환불 차감` day group (`credit-refund:{day}`) and unattributed residuals
 *    (`credit-unattributed:{day}`). Their bucket time is KST 00:00 of the day (UTC), balance `—`.
 * Every page applies the same cursor to both sources, so pages never repeat or skip a row.
 */

import {
  TRANSACTION_PAGE_SIZE,
  type TransactionFilter,
  type TransactionRow,
} from '@/lib/economy/transactions-shared';

export {
  TRANSACTION_FILTERS,
  TRANSACTION_FILTER_LABEL,
  TRANSACTION_PAGE_SIZE,
  parseTransactionFilter,
  type TransactionCategory,
  type TransactionFilter,
  type TransactionKind,
  type TransactionRow,
} from '@/lib/economy/transactions-shared';

export type TransactionCursor = { t: string; k: string };

export type TransactionPage =
  | { ok: true; rows: TransactionRow[]; nextCursor: string | null }
  | { ok: false };

/** Internal sortable item: `t` is a normalized UTC timestamp with 6 fraction digits. */
export type SortItem = { t: string; k: string; row: TransactionRow };

const TS = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]00(?::?00)?)$/;

/** `2026-12-14T03:00:00.123+00:00` -> `2026-12-14T03:00:00.123000Z` (lexically sortable, microsecond exact). */
export function normalizeTimestamp(raw: string): string {
  const m = TS.exec(raw.trim());
  if (m) return `${m[1]}T${m[2]}.${(m[3] ?? '').padEnd(6, '0')}Z`;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw new RangeError('invalid timestamp');
  return `${date.toISOString().slice(0, 23)}000Z`;
}

export function compareItemsDesc(a: { t: string; k: string }, b: { t: string; k: string }): number {
  if (a.t !== b.t) return a.t < b.t ? 1 : -1;
  if (a.k !== b.k) return a.k < b.k ? 1 : -1;
  return 0;
}

/** true when `item` comes strictly after `cursor` in (t desc, k desc) order. */
export function isAfterCursor(item: { t: string; k: string }, cursor: TransactionCursor | null): boolean {
  return cursor === null || compareItemsDesc(item, cursor) > 0;
}

export function ledgerKey(id: string): string {
  return `ledger:${id.padStart(20, '0')}`;
}

const CURSOR_T = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const CURSOR_K = /^(ledger:\d{20}|credit:\d{4}-\d{2}-\d{2}:[0-9a-f-]{36}:([0-9a-f-]{36}|none)|credit-refund:\d{4}-\d{2}-\d{2}|credit-unattributed:\d{4}-\d{2}-\d{2})$/;

export function encodeCursor(cursor: TransactionCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

/** Strict decode; anything else is null (the route answers 400). */
export function decodeCursor(value: string | null | undefined): TransactionCursor | null {
  if (!value || value.length > 300) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const { t, k } = parsed as Record<string, unknown>;
    if (typeof t !== 'string' || typeof k !== 'string' || !CURSOR_T.test(t) || !CURSOR_K.test(k)) return null;
    return { t, k };
  } catch {
    return null;
  }
}

function chapterText(number: number | null): string {
  return number === null ? '' : ` ${number}화`;
}

/** 0065 groups -> sortable credit items (dayChapters + refundDays + unattributedDays). Pure. */
export function creditBucketItems(breakdown: SettlementBreakdown): SortItem[] {
  const items: SortItem[] = [];
  for (const g of breakdown.dayChapters) {
    items.push({
      t: normalizeTimestamp(kstDayStartUtc(g.day)),
      k: `credit:${g.day}:${g.workId}:${g.chapterId ?? 'none'}`,
      row: {
        key: `credit:${g.day}:${g.workId}:${g.chapterId ?? 'none'}`,
        kind: 'credit',
        category: '작가 크레딧',
        at: `${g.day} 00:00`,
        label: `작가 크레딧 · ${g.workTitle}${chapterText(g.chapterNumber)} ${g.count}건 (일별 합계)`,
        work: g.workTitle,
        model: null,
        delta: g.credit,
        balanceAfter: null,
      },
    });
  }
  for (const g of breakdown.refundDays) {
    items.push({
      t: normalizeTimestamp(kstDayStartUtc(g.day)),
      k: `credit-refund:${g.day}`,
      row: {
        key: `credit-refund:${g.day}`,
        kind: 'refund',
        category: '작가 크레딧',
        at: `${g.day} 00:00`,
        label: '환불 차감 (일별 합계)',
        work: null,
        model: null,
        delta: g.credit,
        balanceAfter: null,
      },
    });
  }
  for (const g of breakdown.unattributedDays) {
    items.push({
      t: normalizeTimestamp(kstDayStartUtc(g.day)),
      k: `credit-unattributed:${g.day}`,
      row: {
        key: `credit-unattributed:${g.day}`,
        kind: g.credit < 0 ? 'refund' : 'credit',
        category: '작가 크레딧',
        at: `${g.day} 00:00`,
        label: '작가 크레딧 · 내역 없음 (일별 합계)',
        work: null,
        model: null,
        delta: g.credit,
        balanceAfter: null,
      },
    });
  }
  return items;
}

/** Merges two cursor-filtered sources into one page of `size` + the next cursor. Pure. */
export function mergePage(
  ledgerItems: SortItem[],
  creditItems: SortItem[],
  cursor: TransactionCursor | null,
  size: number,
): { rows: TransactionRow[]; nextCursor: string | null } {
  const merged = [...ledgerItems, ...creditItems]
    .filter((item) => isAfterCursor(item, cursor))
    .sort(compareItemsDesc);
  const page = merged.slice(0, size);
  const last = page[page.length - 1];
  return {
    rows: page.map((item) => item.row),
    nextCursor: merged.length > size && last ? encodeCursor({ t: last.t, k: last.k }) : null,
  };
}

type RawLedgerRow = {
  id: string;
  delta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string | null;
  createdAt: string;
};

function safeInt(value: unknown): number {
  const n = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new Error('invalid number');
  return n;
}

function quoted(value: string): string {
  return `"${value}"`;
}

/** One page (limit + 1) of the caller's non-sale ledger rows after the cursor. */
async function readLedgerPage(
  supabase: SupabaseClient,
  input: { userId: string; filter: Exclude<TransactionFilter, 'credit'>; startUtc: string; endUtc: string; cursor: TransactionCursor | null; limit: number },
): Promise<RawLedgerRow[]> {
  let query = supabase
    .from('ledger_entries')
    .select('id, delta, balance_after, reference_type, reference_id, created_at')
    .eq('wallet_id', input.userId)
    .neq('reference_type', CONTENT_SALE_REFERENCE_TYPE)
    .gte('created_at', input.startUtc)
    .lt('created_at', input.endUtc);
  if (input.filter === 'spend') query = query.in('reference_type', [...SPEND_REFERENCE_TYPES]).lt('delta', 0);
  if (input.filter === 'topup') query = query.eq('reference_type', TOPUP_REFERENCE_TYPE);
  const cursor = input.cursor;
  if (cursor) {
    if (cursor.k.startsWith('ledger:')) {
      const id = String(Number(cursor.k.slice('ledger:'.length)));
      query = query.or(`created_at.lt.${quoted(cursor.t)},and(created_at.eq.${quoted(cursor.t)},id.lt.${id})`);
    } else {
      // Credit keys sort below every `ledger:` key at the same instant, so all ledger rows at t are already out.
      query = query.lt('created_at', cursor.t);
    }
  }
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(input.limit);
  if (error || !Array.isArray(data)) throw new Error('ledger');
  return (data as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    delta: safeInt(row.delta),
    balanceAfter: safeInt(row.balance_after),
    referenceType: String(row.reference_type),
    referenceId: typeof row.reference_id === 'string' ? row.reference_id : null,
    createdAt: String(row.created_at),
  }));
}

/** Labels / work / model for a page of ledger rows (only the rows on the page are looked up). */
async function describeLedgerRows(supabase: SupabaseClient, userId: string, rows: RawLedgerRow[]): Promise<SortItem[]> {
  const aiKeys = rows.filter((r) => r.referenceType === AI_GENERATION_REFERENCE_TYPE && r.referenceId).map((r) => r.referenceId!);
  const orderIds = rows.filter((r) => r.referenceType === CONTENT_ORDER_REFERENCE_TYPE && r.referenceId).map((r) => r.referenceId!);
  const [usage, orderItems] = await Promise.all([
    loadUsageByKeys(supabase, userId, aiKeys),
    loadOrderItems(supabase, orderIds),
  ]);
  const items = [...orderItems.values()].flat();
  const [titles, chapters] = await Promise.all([
    loadWorkTitles(supabase, [
      ...[...usage.values()].map((u) => u.workId).filter((id): id is string => Boolean(id)),
      ...items.map((i) => i.workId),
    ]),
    loadChapterNumbers(supabase, items.map((i) => i.chapterId).filter((id): id is string => Boolean(id))),
  ]);

  return rows.map((r) => {
    const base = {
      key: ledgerKey(r.id),
      at: formatKstDateTime(r.createdAt),
      delta: r.delta,
      balanceAfter: r.balanceAfter,
    };
    let row: TransactionRow;
    if (r.referenceType === AI_GENERATION_REFERENCE_TYPE) {
      const link = r.referenceId ? usage.get(r.referenceId) : undefined;
      row = {
        ...base,
        kind: r.delta < 0 ? 'spend' : 'other',
        category: r.delta < 0 ? '소모' : '기타',
        label: 'AI 대화',
        work: link?.workId ? titles.get(link.workId) ?? null : null,
        model: link ? modelDisplayName(link.provider, link.model) : null,
      };
    } else if (r.referenceType === CONTENT_ORDER_REFERENCE_TYPE) {
      const list = r.referenceId ? orderItems.get(r.referenceId) ?? [] : [];
      const first = list[0];
      const title = first ? titles.get(first.workId) ?? null : null;
      const chapter = first?.chapterId ? chapters.get(first.chapterId) ?? null : null;
      const what = title ? ` · ${title}${chapterText(chapter)}${list.length > 1 ? ` 외 ${list.length - 1}건` : ''}` : '';
      row = {
        ...base,
        kind: r.delta < 0 ? 'spend' : 'other',
        category: r.delta < 0 ? '소모' : '기타',
        label: `회차 구매${what}`,
        work: title,
        model: null,
      };
    } else if (r.referenceType === TOPUP_REFERENCE_TYPE) {
      row = { ...base, kind: 'topup', category: '충전', label: '토큰 충전', work: null, model: null };
    } else if (r.referenceType === CONTENT_REFUND_REFERENCE_TYPE) {
      row = { ...base, kind: 'other', category: '기타', label: '회차 환불', work: null, model: null };
    } else if (r.referenceType === TOPUP_REFUND_REFERENCE_TYPE) {
      row = { ...base, kind: 'other', category: '기타', label: '충전 취소 · 토큰 회수', work: null, model: null };
    } else {
      row = { ...base, kind: 'other', category: '기타', label: '기타', work: null, model: null };
    }
    return { t: normalizeTimestamp(r.createdAt), k: row.key, row };
  });
}

/**
 * One page of the merged list for the caller. `range` is the screen period (or the cumulative range for the
 * `전체 내역` CSV). The settlement groups are read once per call through the 0065 wrapper (unfiltered).
 */
export async function loadTransactionPage(
  supabase: SupabaseClient,
  input: {
    userId: string;
    filter: TransactionFilter;
    range: { startUtc: string; endUtc: string };
    cursor: TransactionCursor | null;
    pageSize?: number;
    /** Reuse an already-read breakdown (CSV loops). */
    settlement?: SettlementBreakdown;
  },
): Promise<TransactionPage> {
  const size = input.pageSize ?? TRANSACTION_PAGE_SIZE;
  try {
    let creditItems: SortItem[] = [];
    if (input.filter === 'all' || input.filter === 'credit') {
      let settlement = input.settlement;
      if (!settlement) {
        const result = await getSettlementBreakdown(supabase, { startUtc: input.range.startUtc, endUtc: input.range.endUtc });
        if (!result.ok) return { ok: false };
        settlement = result.data;
      }
      creditItems = creditBucketItems(settlement);
    }
    let ledgerItems: SortItem[] = [];
    if (input.filter !== 'credit') {
      const raw = await readLedgerPage(supabase, {
        userId: input.userId,
        filter: input.filter,
        startUtc: input.range.startUtc,
        endUtc: input.range.endUtc,
        cursor: input.cursor,
        limit: size + 1,
      });
      ledgerItems = await describeLedgerRows(supabase, input.userId, raw);
    }
    return { ok: true, ...mergePage(ledgerItems, creditItems, input.cursor, size) };
  } catch {
    return { ok: false };
  }
}

/** Whether the wallet has any ledger row at all (`아직 거래가 없어요` vs `이 기간에는 거래가 없어요`). */
export async function hasAnyLedgerRow(supabase: SupabaseClient, userId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('ledger_entries').select('id').eq('wallet_id', userId).limit(1);
  if (error || !Array.isArray(data)) return null;
  return data.length > 0;
}

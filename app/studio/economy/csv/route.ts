import { createClient } from '@/lib/supabase/server';
import { jsonError, onlyParams, requireWriter } from '@/lib/economy/route-auth';
import { ECONOMY_CSV_HEADER, csvResponseHeaders, kstFileDate, toCsv, type CsvCell } from '@/lib/economy/csv';
import { parsePeriodParam } from '@/lib/economy/period';
import { viewPeriodRange } from '@/lib/economy/period-range';
import { cumulativeSettlementRange, getSettlementBreakdown } from '@/lib/economy/settlement';
import {
  decodeCursor,
  loadTransactionPage,
  parseTransactionFilter,
  type TransactionRow,
} from '@/lib/economy/transactions';

/**
 * 31-02 (D-16·D-18, T-31-04·T-31-05): economy CSV.
 * GET ?period=7d|month|30d&type=…&scope=period|all
 *  - scope=period: the screen period with the current type filter (`지금 기간`).
 *  - scope=all: every own transaction from the first one with the current type filter (`전체 내역`).
 * Reads go through the same merged, cursor-paginated list as the screen (no single 1000-row cap) in
 * 1000-row batches up to a hard ceiling. Columns: 일시,종류,내역,작품,모델,증감,잔액 (lib/economy/csv.ts).
 * Credit rows are KST day groups (`… (일별 합계)`, `YYYY-MM-DD 00:00`), never per-order sale rows.
 */
const BATCH = 1000;
const MAX_ROWS = 100_000;

function toCells(row: TransactionRow): CsvCell[] {
  return [row.at, row.category, row.label, row.work ?? '—', row.model ?? '—', row.delta, row.balanceAfter ?? '—'];
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!onlyParams(url, ['period', 'type', 'scope'])) return jsonError('invalid_input', 400);
  const rawPeriod = url.searchParams.get('period');
  const rawType = url.searchParams.get('type');
  const scope = url.searchParams.get('scope') ?? 'period';
  if (rawPeriod !== null && !['7d', 'month', '30d'].includes(rawPeriod)) return jsonError('invalid_input', 400);
  if (rawType !== null && !['all', 'spend', 'topup', 'credit'].includes(rawType)) return jsonError('invalid_input', 400);
  if (scope !== 'period' && scope !== 'all') return jsonError('invalid_input', 400);

  const supabase = await createClient();
  const auth = await requireWriter(supabase);
  if ('response' in auth) return auth.response;

  const now = new Date();
  const filter = parseTransactionFilter(rawType);
  const range = scope === 'all' ? cumulativeSettlementRange(now) : viewPeriodRange(parsePeriodParam(rawPeriod), now);

  // Credit groups are read once for the whole range and reused by every batch.
  let settlement;
  if (filter === 'all' || filter === 'credit') {
    const result = await getSettlementBreakdown(supabase, range);
    if (!result.ok) return jsonError('unavailable', 503);
    settlement = result.data;
  }

  const rows: CsvCell[][] = [];
  let cursor = null;
  for (;;) {
    const page = await loadTransactionPage(supabase, { userId: auth.userId, filter, range, cursor, pageSize: BATCH, settlement });
    if (!page.ok) return jsonError('unavailable', 503);
    rows.push(...page.rows.map(toCells));
    if (rows.length > MAX_ROWS) return jsonError('too_large', 413);
    if (!page.nextCursor) break;
    cursor = decodeCursor(page.nextCursor);
    if (!cursor) return jsonError('unavailable', 503);
  }

  const filename = `economy-${scope === 'all' ? '전체' : '지금기간'}-${kstFileDate(now)}.csv`;
  return new Response(toCsv(ECONOMY_CSV_HEADER, rows), { headers: csvResponseHeaders(filename) });
}

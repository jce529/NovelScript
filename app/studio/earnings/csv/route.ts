import { createClient } from '@/lib/supabase/server';
import { jsonError, onlyParams, requireWriter } from '@/lib/economy/route-auth';
import { EARNINGS_CSV_HEADER, csvResponseHeaders, kstFileDate, toCsv } from '@/lib/economy/csv';
import { parsePeriodParam } from '@/lib/economy/period';
import { viewPeriodRange } from '@/lib/economy/period-range';
import { getSettlementBreakdown } from '@/lib/economy/settlement';
import { buildChapterRows, chapterCsvCells, loadOwnWorks, resolveWorkFilter } from '@/lib/economy/earnings';

/**
 * 31-03 (D-17, T-31-07·T-31-09): earnings CSV — the 회차별 수익 table for the selected period / work.
 * GET ?period=7d|month|30d&work=<own work UUID>
 * Columns 작품,회차,소장가,대여가,소장 건수,대여 건수,작가 크레딧 (rental price empty, rental count 0). Without a
 * work filter a negative refund total is its own `환불 차감` row, so the rows sum to the period credit.
 * No buyer / order / time columns. File `earnings-{KST YYYYMMDD}.csv`, BOM, attachment, no-store.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!onlyParams(url, ['period', 'work'])) return jsonError('invalid_input', 400);
  const rawPeriod = url.searchParams.get('period');
  if (rawPeriod !== null && !['7d', 'month', '30d'].includes(rawPeriod)) return jsonError('invalid_input', 400);

  const supabase = await createClient();
  const auth = await requireWriter(supabase);
  if ('response' in auth) return auth.response;

  const rawWork = url.searchParams.get('work');
  let workId: string | null = null;
  if (rawWork !== null && rawWork !== '') {
    const works = await loadOwnWorks(supabase, auth.userId);
    if (works === null) return jsonError('unavailable', 503);
    const filter = resolveWorkFilter(rawWork, works);
    if (!filter.ok) return jsonError('forbidden', 403);
    workId = filter.workId;
  }

  const now = new Date();
  const settlement = await getSettlementBreakdown(supabase, { ...viewPeriodRange(parsePeriodParam(rawPeriod), now), workId });
  if (!settlement.ok) return settlement.reason === 'forbidden' ? jsonError('forbidden', 403) : jsonError('unavailable', 503);

  const rows = buildChapterRows(settlement.data, { filtered: workId !== null }).map(chapterCsvCells);
  return new Response(toCsv(EARNINGS_CSV_HEADER, rows), { headers: csvResponseHeaders(`earnings-${kstFileDate(now)}.csv`) });
}

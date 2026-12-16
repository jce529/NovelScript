import { createClient } from '@/lib/supabase/server';
import { NO_STORE, jsonError, onlyParams, requireWriter } from '@/lib/economy/route-auth';
import { parsePeriodParam } from '@/lib/economy/period';
import { viewPeriodRange } from '@/lib/economy/period-range';
import { getSettlementBreakdown } from '@/lib/economy/settlement';
import {
  CREDIT_HISTORY_PAGE_SIZE,
  buildCreditHistory,
  decodeCreditCursor,
  loadOwnWorks,
  pageCreditHistory,
  resolveWorkFilter,
} from '@/lib/economy/earnings';

/**
 * 31-03 (HUB-06, T-31-07·T-31-08): `더보기` for the earnings credit history.
 * GET ?period=7d|month|30d&work=<own work UUID>&cursor=… -> { rows, nextCursor } (50 rows).
 * Session + writer re-checked per request; the work must be one of the caller's (0065 re-checks too).
 * Rows are KST day × chapter groups and refund / residual day groups only: no buyer id, order id or time.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!onlyParams(url, ['period', 'work', 'cursor'])) return jsonError('invalid_input', 400);
  const rawPeriod = url.searchParams.get('period');
  if (rawPeriod !== null && !['7d', 'month', '30d'].includes(rawPeriod)) return jsonError('invalid_input', 400);
  const cursor = decodeCreditCursor(url.searchParams.get('cursor'));
  if (!cursor) return jsonError('invalid_input', 400);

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

  const settlement = await getSettlementBreakdown(supabase, { ...viewPeriodRange(parsePeriodParam(rawPeriod)), workId });
  if (!settlement.ok) return settlement.reason === 'forbidden' ? jsonError('forbidden', 403) : jsonError('unavailable', 503);
  const page = pageCreditHistory(
    buildCreditHistory(settlement.data, { filtered: workId !== null }),
    cursor,
    CREDIT_HISTORY_PAGE_SIZE,
  );
  return Response.json({ rows: page.rows, nextCursor: page.nextCursor }, { headers: NO_STORE });
}

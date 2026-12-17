import { createClient } from '@/lib/supabase/server';
import { NO_STORE, jsonError, onlyParams, requireWriter } from '@/lib/economy/route-auth';
import { parsePeriodParam } from '@/lib/economy/period';
import { viewPeriodRange } from '@/lib/economy/period-range';
import { decodeCursor, loadTransactionPage, parseTransactionFilter } from '@/lib/economy/transactions';

/**
 * 31-02 (HUB-05, T-31-04): `더보기` for the economy transaction list.
 * GET ?period=7d|month|30d&type=all|spend|topup|credit&cursor=… -> { rows, nextCursor } (50 rows).
 * Session + writer re-checked per request; owner = auth.getUser(). CONTENT_SALE ledger rows are never sent;
 * author credit arrives only as 0065 KST day groups. No DB error detail in the body.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!onlyParams(url, ['period', 'type', 'cursor'])) return jsonError('invalid_input', 400);
  const rawPeriod = url.searchParams.get('period');
  const rawType = url.searchParams.get('type');
  if (rawPeriod !== null && !['7d', 'month', '30d'].includes(rawPeriod)) return jsonError('invalid_input', 400);
  if (rawType !== null && !['all', 'spend', 'topup', 'credit'].includes(rawType)) return jsonError('invalid_input', 400);
  const cursor = decodeCursor(url.searchParams.get('cursor'));
  if (!cursor) return jsonError('invalid_input', 400);

  const supabase = await createClient();
  const auth = await requireWriter(supabase);
  if ('response' in auth) return auth.response;

  const period = parsePeriodParam(rawPeriod);
  const page = await loadTransactionPage(supabase, {
    userId: auth.userId,
    filter: parseTransactionFilter(rawType),
    range: viewPeriodRange(period),
    cursor,
  });
  if (!page.ok) return jsonError('unavailable', 503);
  return Response.json({ rows: page.rows, nextCursor: page.nextCursor }, { headers: NO_STORE });
}

import { notFound, redirect } from 'next/navigation';

import { EarningsView, type EarningsViewProps } from '@/components/studio/earnings/earnings-view';
import { getEconomySummary } from '@/lib/economy/summary';
import { cumulativeSettlementRange, getSettlementBreakdown } from '@/lib/economy/settlement';
import {
  buildChapterRows,
  buildCreditHistory,
  fillCreditDays,
  loadOwnWorks,
  pageCreditHistory,
  resolveWorkFilter,
} from '@/lib/economy/earnings';
import { parsePeriodParam } from '@/lib/economy/period';
import { kstDaysInPeriod, viewPeriodRange } from '@/lib/economy/period-range';
import { createClient } from '@/lib/supabase/server';

/**
 * 31-03 (HUB-06): 정산·수익. Login / writer checks are app/studio/layout.tsx's; a missing session still
 * redirects here. Session (RLS) client only, one `now` for every read.
 * URL: ?period=7d|month|30d (default 30d), ?work=<own work UUID> (anything else -> 404).
 *
 * Unfiltered KPIs (`{기간} 작가 크레딧`, `누적 크레딧`) come from getEconomySummary — the same net CONTENT_SALE
 * sum the dashboard and the economy screen show (refunds included, can be negative). With a work filter they
 * come from the 0065 breakdown for that work (attributed chapters only; refunds cannot be attributed).
 * 소장 결제 / 결제한 독자 수 / chapters / daily groups are always the 0065 breakdown. No buyer data leaves here.
 */
export default async function StudioEarningsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const params = await searchParams;
  const period = parsePeriodParam(params.period);
  const now = new Date();

  const works = await loadOwnWorks(supabase, user.id);
  const hasWorkParam = params.work !== undefined && params.work !== '';
  if (hasWorkParam && works === null) throw new Error('works_unavailable');
  const filter = resolveWorkFilter(params.work, works ?? []);
  if (!filter.ok) notFound();
  const workId = filter.workId;
  const filtered = workId !== null;

  const range = viewPeriodRange(period, now);
  const [periodSummary, allSummary, settlement, cumulative] = await Promise.all([
    filtered ? null : getEconomySummary(supabase, { userId: user.id, period, now }),
    filtered ? null : getEconomySummary(supabase, { userId: user.id, period: 'all', now }),
    getSettlementBreakdown(supabase, { ...range, workId }),
    filtered ? getSettlementBreakdown(supabase, { ...cumulativeSettlementRange(now), workId }) : null,
  ]);
  if (!settlement.ok && settlement.reason === 'forbidden') notFound();

  const data = settlement.ok ? settlement.data : null;
  const periodCredit = filtered ? (data ? data.totalCredit : null) : (periodSummary?.authorCreditThisPeriod ?? null);
  const cumulativeCredit = filtered
    ? (cumulative?.ok ? cumulative.data.totalCredit : null)
    : (allSummary?.authorCreditThisPeriod ?? null);

  const chapterRows = data ? buildChapterRows(data, { filtered }) : null;
  const history = data ? pageCreditHistory(buildCreditHistory(data, { filtered }), null) : null;

  let empty: EarningsViewProps['empty'] = 'none';
  if (chapterRows && chapterRows.length === 0 && history && history.rows.length === 0) {
    const cumulativeHasSales = filtered
      ? (cumulative?.ok ? cumulative.data.permanentCount > 0 || cumulative.data.totalCredit !== 0 : true)
      : cumulativeCredit !== 0;
    empty = cumulativeHasSales ? 'period' : 'all';
  }

  return (
    <EarningsView
      period={period}
      workId={workId}
      works={works}
      rateBps={data ? data.rateBps : null}
      kpi={{
        periodCredit,
        permanentCount: data ? data.permanentCount : null,
        permanentCredit: data ? data.permanentCredit : null,
        cumulativeCredit,
        distinctBuyers: data ? data.distinctBuyers : null,
      }}
      days={data ? fillCreditDays(data.days, kstDaysInPeriod(period, now)) : null}
      chapterRows={chapterRows}
      history={history}
      empty={empty}
    />
  );
}

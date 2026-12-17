import { redirect } from 'next/navigation';

import { EconomyView } from '@/components/studio/economy/economy-view';
import { getEconomySummary } from '@/lib/economy/summary';
import { parsePeriodParam } from '@/lib/economy/period';
import { kstDaysInPeriod, viewPeriodRange } from '@/lib/economy/period-range';
import { loadSpendBreakdown } from '@/lib/economy/spend-breakdown';
import { hasAnyLedgerRow, loadTransactionPage, parseTransactionFilter } from '@/lib/economy/transactions';
import { createClient } from '@/lib/supabase/server';

/**
 * 31-02 (HUB-04·05): 경제 관리 상세. Login / writer checks are app/studio/layout.tsx's (non-writers go to
 * `/write/start`); a missing session still redirects here. Session (RLS) client only, one `now` for every
 * read so KPIs, chart, breakdown and the first transaction page share the same KST period.
 * URL: ?period=7d|month|30d (default 30d), ?type=all|spend|topup|credit.
 */
export default async function StudioEconomyPage({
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
  const filter = parseTransactionFilter(params.type);
  const now = new Date();

  const [summary, breakdown, transactions, hasAnyLedger] = await Promise.all([
    getEconomySummary(supabase, { userId: user.id, period, now }),
    loadSpendBreakdown(supabase, { userId: user.id, period, now }),
    loadTransactionPage(supabase, { userId: user.id, filter, range: viewPeriodRange(period, now), cursor: null }),
    hasAnyLedgerRow(supabase, user.id),
  ]);

  return (
    <EconomyView
      period={period}
      filter={filter}
      summary={summary}
      dayCount={kstDaysInPeriod(period, now).length}
      breakdown={breakdown}
      transactions={transactions}
      hasAnyLedger={hasAnyLedger}
    />
  );
}

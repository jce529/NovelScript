'use client';

/**
 * 31-02 (HUB-04·05): 경제 관리 상세 `/studio/economy` — UI-SPEC "경제 관리 상세" order:
 * breadcrumb → header (period segment + `내역 내려받기`) → 5 KPIs → 일별 토큰 소모 → 작품별·모델별 소모 → 거래 내역.
 *
 * All numbers arrive from the server page (session client only). KPIs are getEconomySummary fields as-is
 * (per-field null = card error). The `작가 크레딧` KPI links to the earnings screen through the shared route
 * constant (`DASHBOARD_ROUTES.earnings`) with the current `?period=`.
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Inbox, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Breadcrumb,
  CARD,
  CSV_ERROR_TOAST,
  CardError,
  EmptyState,
  FOCUS_RING,
  KpiCard,
  LiveAnnouncement,
  NUM,
  PendingSpinner,
  PrimaryLinkButton,
  Segment,
  SectionCard,
  downloadCsv,
  formatNumber,
  formatSigned,
  formatSpend,
  useParamNavigation,
} from '@/components/studio/economy-ui';
import { DailyBars, type DailyBarsSeries } from '@/components/studio/economy/daily-bars';
import { cn } from '@/lib/utils';
import type { EconomySummary } from '@/lib/economy/summary';
import {
  VIEW_PERIODS,
  hrefWithPeriod,
  periodLabel,
  periodQueryValue,
  periodSegmentLabel,
  type ViewPeriod,
} from '@/lib/economy/period';
import { DASHBOARD_ROUTES, resolveDashboardLink } from '@/lib/studio/dashboard-routes';
import type { ModelSpendRow, SpendBreakdown, WorkSpendRow } from '@/lib/economy/spend-breakdown';
import {
  TRANSACTION_FILTERS,
  TRANSACTION_FILTER_LABEL,
  type TransactionFilter,
  type TransactionRow,
} from '@/lib/economy/transactions-shared';

/** Chart series (D-05): the ids / labels mirror SPEND_SERIES; colors per UI-SPEC. */
const SERIES: readonly DailyBarsSeries[] = [
  { id: 'ai', label: 'AI 코워커 대화', colorClass: 'bg-primary', chipClass: 'bg-primary' },
  { id: 'order', label: '회차 구매', colorClass: 'bg-amber-600 dark:bg-amber-400', chipClass: 'bg-amber-600 dark:bg-amber-400' },
];

export type EconomyTransactions = { ok: true; rows: TransactionRow[]; nextCursor: string | null } | { ok: false };

export type EconomyViewProps = {
  period: ViewPeriod;
  filter: TransactionFilter;
  summary: EconomySummary;
  /** Days in the period so far (today included) for `하루 평균 소모`. */
  dayCount: number;
  breakdown: SpendBreakdown | null;
  transactions: EconomyTransactions;
  hasAnyLedger: boolean | null;
};

export function EconomyView(props: EconomyViewProps) {
  const { period, filter, summary, dayCount, breakdown } = props;
  const { pending, go, refresh } = useParamNavigation();
  const label = periodLabel(period);
  const earnings = resolveDashboardLink(DASHBOARD_ROUTES.earnings);
  const earningsHref = earnings.kind === 'link' ? hrefWithPeriod(earnings.href, period) : null;
  const average = summary.spendThisPeriod === null ? null : Math.round(summary.spendThisPeriod / Math.max(dayCount, 1));

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-6 px-4 py-6 md:px-6">
      <Breadcrumb current="경제 관리 상세" />
      <LiveAnnouncement message={`${label} 기준으로 갱신됐어요`} />

      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl leading-[1.2] font-semibold">경제 관리 상세</h1>
          <p className="mt-1 text-xs text-muted-foreground">토큰이 어디에 얼마나 쓰였는지 기간·종류·작품별로 확인해요.</p>
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <PendingSpinner pending={pending} />
          <Segment
            label="기간"
            options={VIEW_PERIODS.map((p) => ({ value: p, label: periodSegmentLabel(p) }))}
            value={period}
            onChange={(next) => go({ period: periodQueryValue(next) })}
            className="w-full md:w-auto"
          />
          <CsvMenu period={period} filter={filter} />
        </div>
      </div>

      <div className={cn('flex flex-col gap-6', pending && 'opacity-60')} aria-busy={pending}>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <KpiCard label="현재 잔액" value={summary.balance === null ? null : formatNumber(summary.balance)} description="지금 지갑에 있는 토큰" />
          <KpiCard
            label={`${label} 소모`}
            value={summary.spendThisPeriod === null ? null : formatSpend(summary.spendThisPeriod)}
            description="AI 코워커 대화·회차 구매"
          />
          <KpiCard
            label={`${label} 충전`}
            value={summary.topUpThisPeriod === null ? null : formatSigned(summary.topUpThisPeriod, true)}
            description="토큰 충전으로 받은 토큰"
          />
          <KpiCard
            label={`${label} 작가 크레딧`}
            value={summary.authorCreditThisPeriod === null ? null : formatSigned(summary.authorCreditThisPeriod, true)}
            description={earningsHref ? '정산·수익에서 자세히' : '판매 크레딧 합계(환불 차감 반영)'}
            href={earningsHref}
            trailing={earningsHref ? <ChevronRight aria-hidden="true" className="size-4 shrink-0" /> : null}
          />
          <KpiCard
            label="하루 평균 소모"
            value={average === null ? null : formatNumber(average)}
            description={`${label} 소모 ÷ ${formatNumber(dayCount)}일`}
          />
        </div>

        <SectionCard title="일별 토큰 소모">
          {breakdown ? (
            <DailyBars
              key={period}
              series={SERIES}
              days={breakdown.daily.map((d) => ({ day: d.day, values: { ai: d.ai, order: d.order } }))}
            />
          ) : (
            <CardError name="일별 토큰 소모" onRetry={refresh} pending={pending} />
          )}
        </SectionCard>

        <div className="grid gap-4 md:grid-cols-2">
          <SectionCard title="작품별 소모">
            {breakdown ? <WorkTable rows={breakdown.byWork} total={breakdown.total} /> : <CardError name="작품별 소모" onRetry={refresh} pending={pending} />}
          </SectionCard>
          <SectionCard title="모델별 소모">
            {breakdown ? <ModelTable rows={breakdown.byModel} total={breakdown.total} /> : <CardError name="모델별 소모" onRetry={refresh} pending={pending} />}
          </SectionCard>
        </div>

        <TransactionsCard
          key={`${period}:${filter}`}
          period={period}
          filter={filter}
          initial={props.transactions}
          hasAnyLedger={props.hasAnyLedger}
          onFilter={(next) => go({ type: next === 'all' ? null : next })}
          onPeriod30={() => go({ period: '30d' })}
          onRetry={refresh}
          pending={pending}
        />
      </div>
    </main>
  );
}

function CsvMenu({ period, filter }: { period: ViewPeriod; filter: TransactionFilter }) {
  const [busy, setBusy] = useState(false);
  const download = async (scope: 'period' | 'all') => {
    setBusy(true);
    const params = new URLSearchParams({ period: periodQueryValue(period), scope });
    if (filter !== 'all') params.set('type', filter);
    const ok = await downloadCsv(`/studio/economy/csv?${params.toString()}`);
    setBusy(false);
    if (!ok) toast(CSV_ERROR_TOAST);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={busy}
        className={buttonVariants({ variant: 'outline', className: 'h-auto min-h-11 w-full gap-2 px-4 font-semibold md:min-h-9 md:w-auto' })}
      >
        {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : <Download aria-hidden="true" className="size-4" />}
        내역 내려받기
        <ChevronDown aria-hidden="true" className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuItem className="min-h-11" onClick={() => void download('period')}>
          {`지금 기간 (${periodLabel(period)}, ${TRANSACTION_FILTER_LABEL[filter]})`}
        </DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" onClick={() => void download('all')}>
          전체 내역
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Share({ amount, total }: { amount: number; total: number }) {
  const pct = total > 0 ? Math.round((amount / total) * 100) : 0;
  return (
    <div className="flex items-center justify-end gap-2">
      <span aria-hidden="true" className="hidden h-2 w-16 overflow-hidden rounded-full bg-muted md:block">
        <span className="block h-full bg-primary" style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">{pct}%</span>
    </div>
  );
}

function WorkTable({ rows, total }: { rows: WorkSpendRow[]; total: number }) {
  if (total === 0) return <EmptyState icon={Inbox} title="이 기간에 소모한 토큰이 없어요" />;
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">작품별 소모, 선택한 기간</caption>
      <thead className="text-xs font-semibold text-muted-foreground">
        <tr className="border-b">
          <th scope="col" className="py-2 text-left">작품</th>
          <th scope="col" className={cn('py-2', NUM)}>소모</th>
          <th scope="col" className={cn('py-2', NUM)}>비중</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-b last:border-b-0">
            <td className={cn('py-2 pr-2 [overflow-wrap:anywhere]', row.kind !== 'work' && 'text-muted-foreground')}>{row.label}</td>
            <td className={cn('py-2', NUM)}>{formatSpend(row.amount)}</td>
            <td className="py-2"><Share amount={row.amount} total={total} /></td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t font-semibold">
          <th scope="row" className="py-2 text-left">합계</th>
          <td className={cn('py-2', NUM)}>{formatSpend(total)}</td>
          <td className={cn('py-2', NUM)}>100%</td>
        </tr>
      </tfoot>
    </table>
  );
}

const MODEL_BADGE: Record<ModelSpendRow['kind'], { text: string; variant: 'secondary' | 'outline' } | null> = {
  service: { text: '서비스', variant: 'secondary' },
  byok: { text: '내 키', variant: 'outline' },
  order: { text: '구매', variant: 'secondary' },
  unknown: null,
};

function ModelTable({ rows, total }: { rows: ModelSpendRow[]; total: number }) {
  if (rows.length === 0) return <EmptyState icon={Inbox} title="이 기간에 소모한 토큰이 없어요" />;
  return (
    <>
      <table className="w-full text-sm">
        <caption className="sr-only">모델별 소모, 선택한 기간</caption>
        <thead className="text-xs font-semibold text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left">모델</th>
            <th scope="col" className={cn('py-2', NUM)}>호출</th>
            <th scope="col" className={cn('py-2', NUM)}>토큰</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const badge = MODEL_BADGE[row.kind];
            return (
              <tr key={row.key} className="border-b last:border-b-0">
                <td className="py-2 pr-2">
                  <span className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2">
                    <span className={cn('[overflow-wrap:anywhere]', row.kind === 'unknown' && 'text-muted-foreground')}>{row.label}</span>
                    {badge ? <Badge variant={badge.variant}>{badge.text}</Badge> : null}
                  </span>
                </td>
                <td className={cn('py-2', NUM)}>{row.calls === null ? '—' : formatNumber(row.calls)}</td>
                <td className={cn('py-2', NUM)}>{row.amount === null ? '차감 없음' : formatSpend(row.amount)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t font-semibold">
            <th scope="row" className="py-2 text-left">합계</th>
            <td className={cn('py-2', NUM)}>—</td>
            <td className={cn('py-2', NUM)}>{formatSpend(total)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-3 text-xs text-muted-foreground">내 키 모델은 지갑 토큰이 차감되지 않아 소모 합계에 넣지 않고 호출 수만 보여줘요.</p>
    </>
  );
}

function Delta({ row }: { row: TransactionRow }) {
  const negative = row.delta < 0;
  return (
    <span
      className={cn(
        'tabular-nums',
        negative ? 'font-normal text-foreground/80' : 'font-semibold',
        row.kind === 'refund' && 'text-destructive',
      )}
    >
      {formatSigned(row.delta)}
    </span>
  );
}

function TransactionsCard({
  period,
  filter,
  initial,
  hasAnyLedger,
  onFilter,
  onPeriod30,
  onRetry,
  pending,
}: {
  period: ViewPeriod;
  filter: TransactionFilter;
  initial: EconomyTransactions;
  hasAnyLedger: boolean | null;
  onFilter: (filter: TransactionFilter) => void;
  onPeriod30: () => void;
  onRetry: () => void;
  pending: boolean;
}) {
  const [rows, setRows] = useState<TransactionRow[]>(initial.ok ? initial.rows : []);
  const [cursor, setCursor] = useState<string | null>(initial.ok ? initial.nextCursor : null);
  const [loading, setLoading] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const focusKey = useRef<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLElement | null>());

  useEffect(() => {
    if (!focusKey.current) return;
    rowRefs.current.get(focusKey.current)?.focus();
    focusKey.current = null;
  }, [rows]);

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    setMoreFailed(false);
    try {
      const params = new URLSearchParams({ period: periodQueryValue(period), cursor });
      if (filter !== 'all') params.set('type', filter);
      const response = await fetch(`/studio/economy/transactions?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('failed');
      const body = (await response.json()) as { rows: TransactionRow[]; nextCursor: string | null };
      const first = body.rows[0];
      if (first) focusKey.current = first.key;
      setRows((prev) => [...prev, ...body.rows]);
      setCursor(body.nextCursor);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const filters = (
    <>
      <Segment
        label="거래 종류"
        options={TRANSACTION_FILTERS.map((f) => ({ value: f, label: TRANSACTION_FILTER_LABEL[f] }))}
        value={filter}
        onChange={onFilter}
        className="hidden md:grid"
      />
      <div className="w-full md:hidden">
        <Select value={filter} onValueChange={(value) => onFilter(value as TransactionFilter)} items={TRANSACTION_FILTERS.map((f) => ({ value: f, label: TRANSACTION_FILTER_LABEL[f] }))}>
          <SelectTrigger aria-label="거래 종류" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {TRANSACTION_FILTERS.map((f) => (
              <SelectItem key={f} value={f} className="min-h-11">{TRANSACTION_FILTER_LABEL[f]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );

  let body;
  if (!initial.ok) {
    body = <CardError name="거래 내역" onRetry={onRetry} pending={pending} />;
  } else if (rows.length === 0) {
    if (hasAnyLedger === false) {
      body = (
        <EmptyState
          icon={Inbox}
          title="아직 거래가 없어요"
          body="토큰을 충전하거나 AI 코워커를 쓰면 여기에 기록돼요."
          action={<PrimaryLinkButton href="/studio">스튜디오로 가기</PrimaryLinkButton>}
        />
      );
    } else {
      body = (
        <EmptyState
          icon={Inbox}
          title="이 기간에는 거래가 없어요"
          body="기간을 넓혀 보거나 필터를 바꿔 보세요."
          action={
            period !== '30d' ? (
              <Button className="h-auto min-h-11 px-4 font-semibold" onClick={onPeriod30}>30일로 보기</Button>
            ) : filter !== 'all' ? (
              <Button className="h-auto min-h-11 px-4 font-semibold" onClick={() => onFilter('all')}>필터 초기화</Button>
            ) : null
          }
        />
      );
    }
  } else {
    body = (
      <>
        <table className="hidden w-full text-sm md:table">
          <caption className="sr-only">거래 내역, 선택한 기간</caption>
          <thead className="text-xs font-semibold text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pr-2 text-left">일시</th>
              <th scope="col" className="py-2 pr-2 text-left">내역</th>
              <th scope="col" className="py-2 pr-2 text-left">작품</th>
              <th scope="col" className="py-2 pr-2 text-left">모델</th>
              <th scope="col" className={cn('py-2 pr-2', NUM)}>증감</th>
              <th scope="col" className={cn('py-2', NUM)}>잔액</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                ref={(el) => { rowRefs.current.set(row.key, el); }}
                tabIndex={-1}
                className={cn('border-b last:border-b-0', FOCUS_RING)}
              >
                <td className="py-2 pr-2 whitespace-nowrap tabular-nums text-muted-foreground">{row.at}</td>
                <td className="py-2 pr-2 [overflow-wrap:anywhere]">{row.label}</td>
                <td className="py-2 pr-2 [overflow-wrap:anywhere]">{row.work ?? '—'}</td>
                <td className="py-2 pr-2">{row.model ?? '—'}</td>
                <td className={cn('py-2 pr-2', NUM)}><Delta row={row} /></td>
                <td className={cn('py-2', NUM)}>{row.balanceAfter === null ? '—' : formatNumber(row.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="flex flex-col md:hidden" aria-label="거래 내역, 선택한 기간">
          {rows.map((row) => (
            <li
              key={row.key}
              ref={(el) => { if (!rowRefs.current.get(row.key)?.offsetParent) rowRefs.current.set(row.key, el); }}
              tabIndex={-1}
              className={cn('border-b py-3 last:border-b-0', FOCUS_RING)}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-sm font-semibold [overflow-wrap:anywhere]">{row.label}</span>
                <span className="text-sm font-semibold"><Delta row={row} /></span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {[row.at, row.work, row.model].filter(Boolean).join(' · ')}
              </p>
              <p className="mt-1 text-right text-xs text-muted-foreground tabular-nums">
                잔액 {row.balanceAfter === null ? '—' : formatNumber(row.balanceAfter)}
              </p>
            </li>
          ))}
        </ul>
        {cursor ? (
          <div className="mt-4 flex flex-col items-center gap-2">
            <Button
              variant="outline"
              className="h-auto min-h-11 w-full gap-2 px-4 font-semibold md:w-auto"
              onClick={() => void loadMore()}
              disabled={loading || pending}
              aria-label={moreFailed ? '거래 내역 다시 시도' : '거래 내역 다음 50개 불러오기'}
            >
              {loading ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : null}
              {moreFailed ? '다시 시도' : '더보기'}
            </Button>
            {moreFailed ? <p role="alert" className="text-xs text-destructive">내역을 더 불러오지 못했어요. 다시 시도해 주세요.</p> : null}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <section className={cn(CARD, 'min-w-0 p-4 md:p-6')} aria-label="거래 내역">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h2 className="text-base font-semibold">거래 내역</h2>
        {filters}
      </div>
      <div className="mt-4">{body}</div>
      <p className="mt-4 text-xs text-muted-foreground">선택한 기간의 거래를 보여줘요. 더 오래된 내역은 CSV로 내려받아 확인해요.</p>
    </section>
  );
}

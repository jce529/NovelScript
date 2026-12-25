'use client';

/**
 * 31-03 (HUB-06): 정산·수익 `/studio/earnings` — UI-SPEC "정산·수익" order:
 * breadcrumb → header (title, `경제 관리 상세 ›`, period segment, 작품 select, `CSV 내려받기`) → 잠정 배너 +
 * 비활성 `현금 환전` → 5 KPIs → 일별 크레딧 → 회차별 수익 → 크레딧 내역.
 *
 * Everything shown is aggregate: chapter rows and KST day groups from 0065. No buyer, order or time data is
 * passed in, so none can reach the DOM. Rental is not built (D-06): rental KPI 0, rental price `—`, count 0.
 * The ratio in the banner comes from the DB (`settlement_author_rate_bps()` via 0065), never a constant.
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Download, Info, LoaderCircle, Wallet } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
  useParamNavigation,
} from '@/components/studio/economy-ui';
import { EarningsBars, type EarningsBarDay } from '@/components/studio/earnings/earnings-bars';
import { cn } from '@/lib/utils';
import {
  VIEW_PERIODS,
  formatKstDayShort,
  hrefWithPeriod,
  periodLabel,
  periodQueryValue,
  periodSegmentLabel,
  type ViewPeriod,
} from '@/lib/economy/period';
import { DASHBOARD_ROUTES, resolveDashboardLink } from '@/lib/studio/dashboard-routes';
import type { EarningsChapterRow, EarningsCreditRow, OwnWork } from '@/lib/economy/earnings';

const ALL_WORKS = 'all';

export type EarningsViewProps = {
  period: ViewPeriod;
  workId: string | null;
  /** Own works for the select; null when the list failed to load. */
  works: OwnWork[] | null;
  /** 0065 rate in basis points; null when the breakdown failed. */
  rateBps: number | null;
  kpi: {
    periodCredit: number | null;
    permanentCount: number | null;
    permanentCredit: number | null;
    cumulativeCredit: number | null;
    distinctBuyers: number | null;
  };
  days: EarningsBarDay[] | null;
  chapterRows: EarningsChapterRow[] | null;
  history: { rows: EarningsCreditRow[]; nextCursor: string | null } | null;
  empty: 'none' | 'period' | 'all';
};

export function EarningsView(props: EarningsViewProps) {
  const { period, workId, works, kpi } = props;
  const { pending, go, refresh } = useParamNavigation();
  const label = periodLabel(period);
  const economy = resolveDashboardLink(DASHBOARD_ROUTES.economy);
  const economyHref = economy.kind === 'link' ? hrefWithPeriod(economy.href, period) : null;
  const filtered = workId !== null;

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-6 px-4 py-6 md:px-6">
      <Breadcrumb current="정산·수익" />
      <LiveAnnouncement message={`${label} 기준으로 갱신됐어요`} />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl leading-[1.2] font-semibold">정산·수익</h1>
          <p className="mt-1 text-xs text-muted-foreground">독자가 유료 회차를 소장할 때 쌓이는 작가 크레딧이에요.</p>
          {economyHref ? (
            <Link
              href={economyHref}
              className={cn('mt-2 inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-primary underline-offset-4 hover:underline md:min-h-0', FOCUS_RING)}
            >
              경제 관리 상세
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          ) : null}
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
          <WorkSelect works={works} workId={workId} onChange={(next) => go({ work: next })} />
          <CsvButton period={period} workId={workId} />
        </div>
      </div>

      <RateBanner rateBps={props.rateBps} />

      <div className={cn('flex flex-col gap-6', pending && 'opacity-60')} aria-busy={pending}>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
          <KpiCard
            label={`${label} 작가 크레딧`}
            value={kpi.periodCredit === null ? null : formatSigned(kpi.periodCredit, true)}
            description={filtered ? '이 작품 회차 합계 · 환불 차감은 전체 작품에서 반영' : '판매 크레딧 합계(환불 차감 반영)'}
          />
          <KpiCard
            label="소장 결제"
            value={kpi.permanentCount === null || kpi.permanentCredit === null ? null : `${formatNumber(kpi.permanentCount)}건`}
            unit={kpi.permanentCredit === null ? null : `${formatSigned(kpi.permanentCredit, true)} 토큰`}
            description="소장 결제 건수 · 쌓인 크레딧"
          />
          <KpiCard
            label="대여 결제"
            value="0"
            unit={null}
            description="대여는 준비 중"
            badge={<Badge variant="secondary">준비 중</Badge>}
          />
          <KpiCard
            label="누적 크레딧"
            value={kpi.cumulativeCredit === null ? null : formatSigned(kpi.cumulativeCredit, true)}
            description="지갑에 반영됨"
          />
          <KpiCard
            label="결제한 독자 수"
            value={kpi.distinctBuyers === null ? null : formatNumber(kpi.distinctBuyers)}
            unit="명"
            description={filtered ? '선택한 기간·작품의 서로 다른 독자' : '선택한 기간의 서로 다른 독자'}
          />
        </div>

        <SectionCard title="일별 크레딧">
          {props.days ? <EarningsBars key={`${period}:${workId ?? ''}`} days={props.days} /> : <CardError name="일별 크레딧" onRetry={refresh} pending={pending} />}
        </SectionCard>

        {props.empty !== 'none' ? (
          <section className={cn(CARD, 'min-w-0 p-4 md:p-6')} aria-label="회차별 수익">
            {props.empty === 'all' ? (
              <EmptyState
                icon={Wallet}
                title="아직 쌓인 크레딧이 없어요"
                body="유료 회차를 발행하고 독자가 소장하면 여기에 쌓여요."
                action={<PrimaryLinkButton href="/studio">회차 발행 설정 보기</PrimaryLinkButton>}
              />
            ) : (
              <EmptyState
                icon={Wallet}
                title="이 기간에는 쌓인 크레딧이 없어요"
                body="기간을 넓혀 보거나 작품 필터를 바꿔 보세요."
                action={
                  period !== '30d' ? (
                    <Button className="h-auto min-h-11 px-4 font-semibold" onClick={() => go({ period: '30d' })}>30일로 보기</Button>
                  ) : filtered ? (
                    <Button className="h-auto min-h-11 px-4 font-semibold" onClick={() => go({ work: null })}>필터 초기화</Button>
                  ) : null
                }
              />
            )}
          </section>
        ) : (
          <>
            <SectionCard title="회차별 수익">
              {props.chapterRows ? (
                <ChapterTable rows={props.chapterRows} total={kpi.periodCredit} />
              ) : (
                <CardError name="회차별 수익" onRetry={refresh} pending={pending} />
              )}
              <p className="mt-3 text-xs text-muted-foreground">대여 크레딧 처리 규칙은 대여 기능과 함께 정해져요.</p>
            </SectionCard>
            <CreditHistoryCard
              key={`${period}:${workId ?? ''}`}
              period={period}
              workId={workId}
              initial={props.history}
              onRetry={refresh}
              pending={pending}
            />
          </>
        )}
      </div>
    </main>
  );
}

function WorkSelect({ works, workId, onChange }: { works: OwnWork[] | null; workId: string | null; onChange: (workId: string | null) => void }) {
  const items = [
    { value: ALL_WORKS, label: '전체 작품' },
    ...(works ?? []).map((w) => ({ value: w.id, label: w.free ? `${w.title} (무료)` : w.title })),
  ];
  return (
    <div className="w-full md:w-56">
      <Select
        value={workId ?? ALL_WORKS}
        onValueChange={(value) => onChange(value === ALL_WORKS || value === null ? null : String(value))}
        items={items}
        disabled={works === null}
      >
        <SelectTrigger aria-label="작품" className="min-h-11 w-full md:min-h-9"><SelectValue /></SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} className="min-h-11">{item.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CsvButton({ period, workId }: { period: ViewPeriod; workId: string | null }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    const params = new URLSearchParams({ period: periodQueryValue(period) });
    if (workId) params.set('work', workId);
    const ok = await downloadCsv(`/studio/earnings/csv?${params.toString()}`);
    setBusy(false);
    if (!ok) toast(CSV_ERROR_TOAST);
  };
  return (
    <Button
      variant="outline"
      className="h-auto min-h-11 w-full gap-2 px-4 font-semibold md:min-h-9 md:w-auto"
      onClick={() => void download()}
      disabled={busy}
    >
      {busy ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : <Download aria-hidden="true" className="size-4" />}
      CSV 내려받기
    </Button>
  );
}

function RateBanner({ rateBps }: { rateBps: number | null }) {
  const split = rateBps === null ? null : { author: Math.round(rateBps / 100), platform: 100 - Math.round(rateBps / 100) };
  return (
    <div
      role="note"
      className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 md:flex-row md:items-center md:justify-between dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <p className="flex items-start gap-2">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          {split ? <span className="inline-block">{`작가 ${split.author}% · 플랫폼 ${split.platform}%는 잠정 비율이에요.`}&nbsp;</span> : null}
          <span className="inline-block">크레딧은 토큰으로 지갑에 쌓이고 AI 사용·회차 구매에 쓸 수 있어요.&nbsp;</span>
          <span className="inline-block">현금 환전은 아직 지원하지 않아요.</span>
        </span>
      </p>
      <span title="현금 환전은 아직 지원하지 않아요" className="flex w-full items-center gap-2 md:w-auto">
        <Button
          variant="outline"
          disabled
          aria-disabled="true"
          aria-describedby="cash-out-reason"
          className="h-auto min-h-11 flex-1 gap-2 px-4 font-semibold md:min-h-9 md:flex-none"
        >
          현금 환전
          <Badge variant="secondary">준비 중</Badge>
        </Button>
        <span id="cash-out-reason" className="sr-only">현금 환전은 아직 지원하지 않아요</span>
      </span>
    </div>
  );
}

function Credit({ value }: { value: number }) {
  return <span className={cn('font-semibold tabular-nums', value < 0 && 'text-destructive')}>{formatSigned(value)}</span>;
}

function ChapterTable({ rows, total }: { rows: EarningsChapterRow[]; total: number | null }) {
  const sum = rows.reduce((s, r) => s + r.credit, 0);
  const shownTotal = total ?? sum;
  const price = (row: EarningsChapterRow) => (row.price === null ? '—' : `${formatNumber(row.price)}토큰`);
  return (
    <>
      <table className="hidden w-full text-sm md:table">
        <caption className="sr-only">회차별 수익, 선택한 기간</caption>
        <thead className="text-xs font-semibold text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 pr-2 text-left">회차</th>
            <th scope="col" className="py-2 pr-2 text-left">작품</th>
            <th scope="col" className={cn('py-2 pr-2', NUM)}>소장가</th>
            <th scope="col" className={cn('py-2 pr-2', NUM)}>대여가</th>
            <th scope="col" className={cn('py-2 pr-2', NUM)}>소장</th>
            <th scope="col" className={cn('py-2 pr-2', NUM)}>대여</th>
            <th scope="col" className={cn('py-2', NUM)}>작가 크레딧</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b">
              <td className="py-2 pr-2">{row.chapter}</td>
              <td className={cn('py-2 pr-2 [overflow-wrap:anywhere]', row.kind === 'refund' && 'text-destructive')}>{row.work}</td>
              <td className={cn('py-2 pr-2', NUM)}>{price(row)}</td>
              <td className={cn('py-2 pr-2', NUM)}>—</td>
              <td className={cn('py-2 pr-2', NUM)}>{formatNumber(row.permanentCount)}</td>
              <td className={cn('py-2 pr-2', NUM)}>{row.rentalCount}</td>
              <td className={cn('py-2', NUM)}><Credit value={row.credit} /></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <th scope="row" className="py-2 pr-2 text-left" colSpan={6}>합계</th>
            <td className={cn('py-2', NUM)}><Credit value={shownTotal} /></td>
          </tr>
        </tfoot>
      </table>
      <ul className="flex flex-col md:hidden" aria-label="회차별 수익, 선택한 기간">
        {rows.map((row) => (
          <li key={row.key} className="border-b py-3">
            <div className="flex items-start justify-between gap-3">
              <span className={cn('text-sm font-semibold', row.kind === 'refund' && 'text-destructive')}>
                {row.kind === 'chapter' ? row.chapter : row.work}
              </span>
              <span className="text-sm"><Credit value={row.credit} /></span>
            </div>
            {row.kind === 'chapter' ? (
              <>
                <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.work}</p>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {`소장가 ${price(row)} · 소장 ${formatNumber(row.permanentCount)}건 · 대여 0건 · 대여가 —`}
                </p>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between text-sm font-semibold md:hidden">
        <span>합계</span>
        <Credit value={shownTotal} />
      </p>
    </>
  );
}

function CreditHistoryCard({
  period,
  workId,
  initial,
  onRetry,
  pending,
}: {
  period: ViewPeriod;
  workId: string | null;
  initial: { rows: EarningsCreditRow[]; nextCursor: string | null } | null;
  onRetry: () => void;
  pending: boolean;
}) {
  const [rows, setRows] = useState<EarningsCreditRow[]>(initial?.rows ?? []);
  const [cursor, setCursor] = useState<string | null>(initial?.nextCursor ?? null);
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
      if (workId) params.set('work', workId);
      const response = await fetch(`/studio/earnings/credits?${params.toString()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('failed');
      const body = (await response.json()) as { rows: EarningsCreditRow[]; nextCursor: string | null };
      if (body.rows[0]) focusKey.current = body.rows[0].key;
      setRows((prev) => [...prev, ...body.rows]);
      setCursor(body.nextCursor);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const paid = (row: EarningsCreditRow) => (row.paidTokens === null ? '—' : formatNumber(row.paidTokens));

  let body;
  if (!initial) {
    body = <CardError name="크레딧 내역" onRetry={onRetry} pending={pending} />;
  } else {
    body = (
      <>
        <table className="hidden w-full text-sm md:table">
          <caption className="sr-only">크레딧 내역, 날짜·회차별 묶음</caption>
          <thead className="text-xs font-semibold text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 pr-2 text-left">날짜</th>
              <th scope="col" className="py-2 pr-2 text-left">내역</th>
              <th scope="col" className={cn('py-2 pr-2', NUM)}>결제 토큰</th>
              <th scope="col" className={cn('py-2', NUM)}>크레딧</th>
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
                <td className="py-2 pr-2 whitespace-nowrap tabular-nums text-muted-foreground">{formatKstDayShort(row.day)}</td>
                <td className={cn('py-2 pr-2 [overflow-wrap:anywhere]', row.kind === 'refund' && 'text-destructive')}>{row.label}</td>
                <td className={cn('py-2 pr-2', NUM)}>{paid(row)}</td>
                <td className={cn('py-2', NUM)}><Credit value={row.credit} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="flex flex-col md:hidden" aria-label="크레딧 내역, 날짜·회차별 묶음">
          {rows.map((row) => (
            <li
              key={row.key}
              ref={(el) => { if (!rowRefs.current.get(row.key)?.offsetParent) rowRefs.current.set(row.key, el); }}
              tabIndex={-1}
              className={cn('border-b py-3 last:border-b-0', FOCUS_RING)}
            >
              <div className="flex items-start justify-between gap-3">
                <span className={cn('text-sm font-semibold [overflow-wrap:anywhere]', row.kind === 'refund' && 'text-destructive')}>
                  {`${formatKstDayShort(row.day)} · ${row.label}`}
                </span>
                <span className="text-sm"><Credit value={row.credit} /></span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">{`결제 토큰 ${paid(row)}`}</p>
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
              aria-label={moreFailed ? '크레딧 내역 다시 시도' : '크레딧 내역 다음 50개 불러오기'}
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
    <section className={cn(CARD, 'min-w-0 p-4 md:p-6')} aria-label="크레딧 내역">
      <h2 className="text-base font-semibold">크레딧 내역</h2>
      <div className="mt-4">{body}</div>
      <p className="mt-4 text-xs text-muted-foreground">
        독자 닉네임은 보여주지 않고 건수로만 알려요. 환불된 결제는 크레딧에서 차감되고 내역에 환불 차감으로 표시돼요.
      </p>
      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        <Info aria-hidden="true" className="size-3.5 shrink-0" />
        정산 도입 전 판매는 크레딧에 포함되지 않아요.
      </p>
    </section>
  );
}

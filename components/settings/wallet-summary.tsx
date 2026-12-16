import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { DASHBOARD_ROUTES, resolveDashboardLink, type DashboardRouteEntry } from '@/lib/studio/dashboard-routes';
import { cn } from '@/lib/utils';
import { WalletTopupButton } from './wallet-topup-button';

export type WalletRole = 'reader' | 'writer';
export type WalletOrderStatus = 'done' | 'failed';

export interface WalletOrder {
  orderId: string;
  tokenAmount: number;
  amountKrw: number;
  /** ISO timestamp of the credit or failure. */
  at: string;
  status: WalletOrderStatus;
}

export interface WalletSummaryProps {
  role: WalletRole;
  /** Each field is null when its own read failed (never shown as 0). */
  balance: number | null;
  spendThisMonth: number | null;
  authorCreditTotal: number | null;
  /** null = the payment list failed to load. */
  orders: WalletOrder[] | null;
  /** Overridable for tests; defaults to the shared 30/31 route table. */
  routes?: { economy: DashboardRouteEntry; earnings: DashboardRouteEntry };
}

const num = (n: number) => n.toLocaleString('ko-KR');
const linkClass = cn(buttonVariants({ variant: 'outline' }), 'h-11 min-w-11 px-4');

export function formatWalletDate(iso: string): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('month')}/${get('day')} ${get('hour') === '24' ? '00' : get('hour')}:${get('minute')}`;
}

const STATUS_LABEL: Record<WalletOrderStatus, string> = { done: '완료', failed: '실패 · 청구 안 됨' };

function Stat({ label, value, note, id }: { label: string; value: number | null; note?: string; id: string }) {
  return (
    <div data-wallet-stat={id} className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">
        {value === null ? (
          <span role="alert" className="text-sm font-normal text-destructive">
            불러오지 못했어요.
          </span>
        ) : (
          <>
            {num(value)} <span className="text-sm font-normal text-muted-foreground">토큰</span>
          </>
        )}
      </dd>
      {note ? <p className="mt-1 text-sm text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/**
 * 32-05 (D-09): wallet cards. 31 detail links (economy/earnings) come only from the shared
 * dashboard-routes table and are removed from the DOM entirely when disabled (no span, no 준비 중).
 */
export function WalletSummary({ role, balance, spendThisMonth, authorCreditTotal, orders, routes }: WalletSummaryProps) {
  const isWriter = role === 'writer';
  const economy = resolveDashboardLink((routes ?? DASHBOARD_ROUTES).economy);
  const earnings = resolveDashboardLink((routes ?? DASHBOARD_ROUTES).earnings);

  return (
    <>
      <section aria-labelledby="wallet-heading" className="rounded-xl border bg-card p-4 md:p-6">
        <h2 id="wallet-heading" className="text-lg font-semibold">
          내 지갑
        </h2>
        <dl className={cn('mt-4 grid grid-cols-1 gap-4', isWriter ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
          <Stat id="balance" label="잔액" value={balance} />
          {isWriter ? (
            <Stat id="author-credit" label="누적 작가 크레딧" value={authorCreditTotal} note="잔액에 포함돼요." />
          ) : null}
          <Stat id="spend" label="이번 달 소모" value={spendThisMonth} />
        </dl>
        <div data-wallet-links className="mt-4 flex flex-wrap gap-2">
          <WalletTopupButton />
          {economy.kind === 'link' ? (
            <a data-wallet-link="economy" href={economy.href} className={linkClass}>
              토큰 소모 상세
            </a>
          ) : null}
          {isWriter && earnings.kind === 'link' ? (
            <a data-wallet-link="earnings" href={earnings.href} className={linkClass}>
              정산·수익
            </a>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="orders-heading" className="rounded-xl border bg-card p-4 md:p-6">
        <h2 id="orders-heading" className="text-lg font-semibold">
          최근 결제
        </h2>
        {orders === null ? (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-2">
            <p className="text-sm">지갑 정보를 불러오지 못했어요.</p>
            <a href="/settings/wallet" className={linkClass}>
              다시 시도
            </a>
          </div>
        ) : orders.length === 0 ? (
          <div className="mt-4 flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">아직 결제 내역이 없어요.</p>
            <WalletTopupButton variant="outline" />
          </div>
        ) : (
          <ul className="mt-4 divide-y">
            {orders.slice(0, 3).map((o) => (
              <li key={o.orderId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">토큰 충전 {num(o.tokenAmount)}개</p>
                  <p className="text-sm text-muted-foreground">{formatWalletDate(o.at)} · 토스페이먼츠</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium tabular-nums">{num(o.amountKrw)}원</span>
                  <Badge variant={o.status === 'done' ? 'secondary' : 'outline'}>{STATUS_LABEL[o.status]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 border-t pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled className={cn(linkClass, 'cursor-not-allowed')}>
              구독 · 결제 내역 보기
            </button>
            <Badge variant="secondary">준비 중</Badge>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">영수증 확인과 환불 요청은 준비 중이에요.</p>
        </div>
      </section>
    </>
  );
}

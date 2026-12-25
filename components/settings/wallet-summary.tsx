import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { DASHBOARD_ROUTES, resolveDashboardLink, type DashboardRouteEntry } from '@/lib/studio/dashboard-routes';
import { cn } from '@/lib/utils';
import { formatWalletDate } from '@/lib/payments/format';
import { RefundRequestButton } from './refund-request-button';
import { WalletTopupButton } from './wallet-topup-button';
import { BUTTON_ROW } from '@/components/ui/button-row';

export { formatWalletDate };

export type WalletRole = 'reader' | 'writer';
export type WalletOrderStatus = 'done' | 'failed' | 'refund_requested' | 'partial_canceled' | 'canceled';

export interface WalletOrder {
  orderId: string;
  tokenAmount: number;
  amountKrw: number;
  /** ISO timestamp of the credit or failure. */
  at: string;
  status: WalletOrderStatus;
  /** Canceled in Toss so far, and the tokens taken back for it. */
  canceledKrw?: number;
  reclaimedTokens?: number;
  /** Set when a refund can be requested now. */
  refund?: 'full' | 'review' | null;
  rejectedNote?: string | null;
}

export interface WalletContentRefund {
  id: string;
  title: string;
  tokens: number;
  at: string;
}

export interface WalletSummaryProps {
  role: WalletRole;
  /** Each field is null when its own read failed (never shown as 0). */
  balance: number | null;
  spendThisMonth: number | null;
  authorCreditTotal: number | null;
  /** null = the payment list failed to load. */
  orders: WalletOrder[] | null;
  /** Refunded chapters; the card is absent when empty. null = failed to load. */
  contentRefunds?: WalletContentRefund[] | null;
  /** Overridable for tests; defaults to the shared 30/31 route table. */
  routes?: { economy: DashboardRouteEntry; earnings: DashboardRouteEntry };
}

const num = (n: number) => n.toLocaleString('ko-KR');
const linkClass = cn(buttonVariants({ variant: 'outline' }), 'h-11 min-w-11 px-4');

const RECENT_COUNT = 3;
const STATUS_LABEL: Record<WalletOrderStatus, string> = {
  done: '완료',
  failed: '실패 · 청구 안 됨',
  refund_requested: '환불 검토 중',
  partial_canceled: '부분 취소',
  canceled: '취소됨',
};

/** 금액·상태·환불 버튼이 결제 건마다 같은 열에 오도록 칸 너비를 고정한다. 좁은 화면의 버튼 칸은 위 지갑 버튼 한 칸과 같다. */
function OrderRow({ order: o }: { order: WalletOrder }) {
  return (
    <li className="grid grid-cols-3 items-center gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_6rem_8rem_7.5rem]">
      <div className="col-span-3 min-w-0 sm:col-span-1">
        <p className="text-sm font-medium">토큰 충전 {num(o.tokenAmount)}개</p>
        <p className="text-sm text-muted-foreground">{formatWalletDate(o.at)} · 토스페이먼츠</p>
        {o.canceledKrw ? (
          <p className="text-sm text-muted-foreground">
            {num(o.canceledKrw)}원 취소 · {num(o.reclaimedTokens ?? 0)}토큰 회수
          </p>
        ) : null}
        {o.rejectedNote ? (
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">환불 거절: {o.rejectedNote}</p>
        ) : null}
      </div>
      <div className="col-span-2 flex flex-wrap items-center gap-2 sm:contents">
        <span className="text-sm font-medium tabular-nums sm:text-right">{num(o.amountKrw)}원</span>
        <Badge variant={o.status === 'done' ? 'secondary' : 'outline'} className="sm:justify-self-center">{STATUS_LABEL[o.status]}</Badge>
      </div>
      {o.refund ? (
        <RefundRequestButton
          orderId={o.orderId}
          tokenAmount={o.tokenAmount - (o.reclaimedTokens ?? 0)}
          amountKrw={o.amountKrw - (o.canceledKrw ?? 0)}
          kind={o.refund}
        />
      ) : null}
    </li>
  );
}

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
export function WalletSummary({ role, balance, spendThisMonth, authorCreditTotal, orders, contentRefunds = [], routes }: WalletSummaryProps) {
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
        <div data-wallet-links className={cn(BUTTON_ROW, 'mt-4 w-full sm:w-fit')}>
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
          <>
            <ul className="mt-4 divide-y">
              {orders.slice(0, RECENT_COUNT).map((o) => (
                <OrderRow key={o.orderId} order={o} />
              ))}
            </ul>
            {orders.length > RECENT_COUNT ? (
              <details className="border-t">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">이전 결제 보기</summary>
                <ul className="divide-y">
                  {orders.slice(RECENT_COUNT).map((o) => (
                    <OrderRow key={o.orderId} order={o} />
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        )}
        <div className="mt-4 border-t pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled className={cn(linkClass, 'cursor-not-allowed')}>
              구독 · 결제 내역 보기
            </button>
            <Badge variant="secondary">준비 중</Badge>
          </div>
          <h3 className="mt-4 text-sm font-medium">환불 안내</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            결제 후 7일 안에 충전한 토큰을 쓰지 않았다면 전액 환불해 드려요. 7일이 지났거나 일부를 썼다면 요청을 확인한 뒤
            알려 드려요. 토큰은 먼저 충전한 것부터 쓴 것으로 계산해요. 환불하면 취소 금액만큼 토큰이 회수돼요.
          </p>
        </div>
      </section>

      {contentRefunds === null || contentRefunds.length > 0 ? (
        <section aria-labelledby="content-refunds-heading" className="rounded-xl border bg-card p-4 md:p-6">
          <h2 id="content-refunds-heading" className="text-lg font-semibold">
            회차 환불
          </h2>
          {contentRefunds === null ? (
            <p role="alert" className="mt-4 text-sm">
              환불 내역을 불러오지 못했어요.
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                운영 정책으로 볼 수 없게 된 회차는 낸 토큰을 돌려드려요. 다시 공개되면 새로 구매해야 읽을 수 있어요.
              </p>
              <ul className="mt-4 divide-y">
                {contentRefunds.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">{r.title}</p>
                      <p className="text-sm text-muted-foreground">{formatWalletDate(r.at)}</p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">+{num(r.tokens)} 토큰</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : null}
    </>
  );
}

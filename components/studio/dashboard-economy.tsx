'use client';

/**
 * 30-07 (HUB-03, D-03/D-04/D-14/D-15): 작가 대시보드 오른쪽 열 — `경제 관리` 카드와 `이번 달 작가 크레딧` 카드.
 *
 *  - 값은 30-02 `getEconomySummary(supabase, { userId, period: 'this_month' })` 결과 그대로다. 계정 단위이므로
 *    작품 선택·작품 0개·목록 오류와 무관하게 같은 합계를 보인다. 잔액/크레딧은 필드별로 오류(null)를 표시한다.
 *  - `토큰 충전`은 기존 `TokenTopupProvider`의 `openTopup({ source: 'header' })` — 헤더와 같은 모달·흐름이다.
 *    충전이 반영되면 흐름 훅이 `router.refresh()`를 불러 서버 페이지가 잔액을 다시 읽는다(헤더 알약과 같은 지갑).
 *    모달은 닫힐 때 직전 포커스(이 버튼)로 돌아간다. 클릭으로 포커스를 주지 않는 브라우저를 위해 열기 전에 포커스를 맞춘다.
 *  - Phase 31/32 목적지는 `lib/studio/dashboard-routes.ts`(유일한 정의)에서만 가져온다. 비활성이면 앵커 없이
 *    `aria-disabled` span + `준비 중` 칩(탭 정지점 아님, T-30-11).
 */

import { useRef } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { Button, buttonVariants } from '@/components/ui/button';
import { useTokenTopup } from '@/components/payment/token-topup-provider';
import { cn } from '@/lib/utils';
import type { EconomySummary } from '@/lib/economy/summary';
import {
  DASHBOARD_ROUTES,
  resolveByokLink,
  resolveDashboardLink,
  type DashboardRouteEntry,
  type DashboardRouteKey,
  type ResolvedDashboardLink,
} from '@/lib/studio/dashboard-routes';

const DASH = '—';
const MINUS = '−';

export function formatTokenValue(n: number): string {
  return `${n.toLocaleString('ko-KR')} 토큰`;
}

/** 순 크레딧: 양수·0은 `+{n} 토큰`, 음수(환불 초과)는 `−{n} 토큰`(U+2212). */
export function formatCreditValue(n: number): string {
  if (n < 0) return `${MINUS}${Math.abs(n).toLocaleString('ko-KR')} 토큰`;
  return `+${n.toLocaleString('ko-KR')} 토큰`;
}

const PENDING_CHIP =
  'inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground';

const TEXT_LINK =
  'inline-flex min-h-11 items-center gap-0.5 rounded-sm text-sm font-semibold text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-8';

export type DashboardRouteLinkProps = {
  entry: DashboardRouteEntry;
  label: string;
};

/** 텍스트 링크(`상세 보기 ›` 류). 비활성이면 링크 대신 `aria-disabled` span + `준비 중`. */
export function DashboardRouteLink({ entry, label }: DashboardRouteLinkProps) {
  const link = resolveDashboardLink(entry);
  if (link.kind === 'link') {
    return (
      <Link href={link.href} className={TEXT_LINK}>
        {label}
        <ChevronRight aria-hidden="true" className="size-4" />
      </Link>
    );
  }
  return (
    <span aria-disabled="true" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted-foreground md:min-h-8">
      {label}
      <span className={PENDING_CHIP}>준비 중</span>
    </span>
  );
}

/**
 * 전체 폭 아웃라인 버튼 형태의 BYOK 목적지. `resolveByokLink`가 항상 활성 링크를 준다
 * (`writerAi` 켜짐 → 허브, 꺼짐 → 기존 `/studio/settings/ai-providers`).
 */
function ByokRouteButton({ entry, label }: DashboardRouteLinkProps) {
  const link: ResolvedDashboardLink = resolveByokLink(entry);
  const base = 'h-auto min-h-11 w-full px-4 font-semibold md:min-h-10';
  if (link.kind === 'link') {
    return (
      <Link href={link.href} className={buttonVariants({ variant: 'outline', className: base })}>
        {label}
      </Link>
    );
  }
  return (
    <span
      aria-disabled="true"
      className={cn(
        'inline-flex w-full flex-wrap items-center justify-center gap-2 rounded-lg border border-border bg-muted px-4 text-sm font-semibold text-muted-foreground',
        'min-h-11 md:min-h-10'
      )}
    >
      {label}
      <span className={PENDING_CHIP}>준비 중</span>
    </span>
  );
}

function ValueCell({ value, label, error }: { value: string; label: string; error: string | null }) {
  return (
    <div className="flex flex-col rounded-lg border bg-muted/50 p-3">
      <span className="text-[22px] leading-[1.2] font-semibold">{value}</span>
      <span className="mt-1 text-xs text-foreground/70">{error ?? label}</span>
    </div>
  );
}

export type DashboardEconomyProps = {
  summary: EconomySummary;
  /** 테스트·미리보기용. 기본은 공유 상수 `DASHBOARD_ROUTES`. */
  routes?: { readonly [K in DashboardRouteKey]: DashboardRouteEntry };
};

export function DashboardEconomy({ summary, routes = DASHBOARD_ROUTES }: DashboardEconomyProps) {
  const { openTopup } = useTokenTopup();
  const topupRef = useRef<HTMLButtonElement>(null);
  const { balance, authorCreditThisPeriod: credit } = summary;

  return (
    <aside aria-label="경제 관리와 크레딧" className="flex flex-col gap-4">
      <section aria-labelledby="dashboard-economy-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="dashboard-economy-heading" className="text-base leading-[1.2] font-semibold">
            경제 관리
          </h2>
          <DashboardRouteLink entry={routes.economy} label="상세 보기" />
        </div>

        <ValueCell
          value={balance === null ? DASH : formatTokenValue(balance)}
          label="노벨 토큰 잔액 · 독자·작가 공용 지갑"
          error={balance === null ? '잔액을 확인하지 못했어요' : null}
        />

        <div className="flex flex-col gap-2">
          <Button
            ref={topupRef}
            type="button"
            className="min-h-11 w-full px-4 font-semibold md:min-h-10"
            onClick={() => {
              topupRef.current?.focus();
              openTopup({ source: 'header' });
            }}
          >
            토큰 충전
          </Button>
          <ByokRouteButton entry={routes.writerAi} label="외부 API 키(BYOK) 등록·관리" />
          <Button
            type="button"
            variant="secondary"
            disabled
            className="min-h-11 w-full bg-muted px-4 font-semibold text-muted-foreground md:min-h-10"
          >
            현금 환전 (준비 중)
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          현금 환전은 현재 범위 밖이에요. 유료 회차 수익은 아래 크레딧으로 쌓여요.
        </p>
      </section>

      <section aria-labelledby="dashboard-credit-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
        <h2 id="dashboard-credit-heading" className="text-base leading-[1.2] font-semibold">
          이번 달 작가 크레딧
        </h2>
        <ValueCell
          value={credit === null ? DASH : formatCreditValue(credit)}
          label="유료 회차 소장·대여 (작가 90% 잠정)"
          error={credit === null ? '크레딧을 확인하지 못했어요' : null}
        />
        <div>
          <DashboardRouteLink entry={routes.earnings} label="정산·수익 내역 보기" />
        </div>
      </section>
    </aside>
  );
}

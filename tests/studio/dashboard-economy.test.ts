import { describe, expect, it, vi } from 'vitest';

const openTopup = vi.fn();
vi.mock('@/components/payment/token-topup-provider', () => ({
  useTokenTopup: () => ({ openTopup }),
}));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  DashboardEconomy,
  DashboardRouteLink,
  formatCreditValue,
} from '@/components/studio/dashboard-economy';
import { DASHBOARD_ROUTES } from '@/lib/studio/dashboard-routes';

type Routes = typeof DASHBOARD_ROUTES;

const allDisabled: Routes = {
  economy: { ...DASHBOARD_ROUTES.economy, enabled: false },
  earnings: { ...DASHBOARD_ROUTES.earnings, enabled: false },
  writerAi: { ...DASHBOARD_ROUTES.writerAi, enabled: false },
};
const allEnabled: Routes = {
  economy: { ...DASHBOARD_ROUTES.economy, enabled: true },
  earnings: { ...DASHBOARD_ROUTES.earnings, enabled: true },
  writerAi: { ...DASHBOARD_ROUTES.writerAi, enabled: true },
};

function render(summary: { balance: number | null; authorCreditThisPeriod: number | null }, routes: Routes = allDisabled) {
  // 31 added spend / top-up to EconomySummary; the dashboard card does not read them.
  return renderToStaticMarkup(createElement(DashboardEconomy, { summary: { spendThisPeriod: null, topUpThisPeriod: null, ...summary }, routes }));
}

describe('formatCreditValue', () => {
  it('uses + for positive and zero, U+2212 minus for negative, with ko-KR grouping', () => {
    expect(formatCreditValue(1234)).toBe('+1,234 토큰');
    expect(formatCreditValue(0)).toBe('+0 토큰');
    expect(formatCreditValue(-56)).toBe('−56 토큰');
    expect(formatCreditValue(-1500)).toBe('−1,500 토큰');
  });
});

describe('DashboardEconomy', () => {
  it('renders balance, credit sign and the aside landmark', () => {
    const html = render({ balance: 12345, authorCreditThisPeriod: 900 });
    expect(html).toContain('aria-label="경제 관리와 크레딧"');
    expect(html).toContain('경제 관리');
    expect(html).toContain('12,345 토큰');
    expect(html).toContain('노벨 토큰 잔액 · 독자·작가 공용 지갑');
    expect(html).toContain('이번 달 작가 크레딧');
    expect(html).toContain('+900 토큰');
    expect(html).toContain('유료 회차 소장·대여 (작가 90% 잠정)');
  });

  it('shows +0 for zero and −n for negative net credit', () => {
    expect(render({ balance: 0, authorCreditThisPeriod: 0 })).toContain('+0 토큰');
    const neg = render({ balance: 0, authorCreditThisPeriod: -30 });
    expect(neg).toContain('−30 토큰');
    expect(neg).not.toContain('+-30');
  });

  it('isolates the balance error from the credit value', () => {
    const html = render({ balance: null, authorCreditThisPeriod: 40 });
    expect(html).toContain('잔액을 확인하지 못했어요');
    expect(html).not.toContain('노벨 토큰 잔액 · 독자·작가 공용 지갑');
    expect(html).toContain('+40 토큰');
    expect(html).not.toContain('크레딧을 확인하지 못했어요');
    // top-up stays usable even when the balance failed
    expect(html).toMatch(/<button[^>]*>[^<]*토큰 충전/);
  });

  it('isolates the credit error from the balance value', () => {
    const html = render({ balance: 77, authorCreditThisPeriod: null });
    expect(html).toContain('크레딧을 확인하지 못했어요');
    expect(html).not.toContain('유료 회차 소장·대여 (작가 90% 잠정)');
    expect(html).toContain('77 토큰');
    expect(html).not.toContain('잔액을 확인하지 못했어요');
  });

  it('renders disabled destinations as aria-disabled spans with 준비 중; BYOK falls back to the existing key page', () => {
    const html = render({ balance: 1, authorCreditThisPeriod: 1 }, allDisabled);
    const anchors = html.match(/<a[\s>][^>]*>/g) ?? [];
    expect(anchors).toHaveLength(1);
    expect(anchors[0]).toContain('href="/studio/settings/ai-providers"');
    expect(html).not.toContain('/studio/economy');
    expect(html).not.toContain('/studio/earnings');
    expect(html).not.toContain('/settings/writer/ai');
    expect(html).toContain('외부 API 키(BYOK) 등록·관리');
    const disabledSpans = html.match(/<span[^>]*aria-disabled="true"/g) ?? [];
    expect(disabledSpans.length).toBe(2);
    expect(html.match(/준비 중/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).not.toMatch(/aria-disabled="true"[^>]*tabindex="0"/);
  });

  it('renders enabled destinations as links to the shared route hrefs', () => {
    const html = render({ balance: 1, authorCreditThisPeriod: 1 }, allEnabled);
    expect(html).toContain('href="/studio/economy"');
    expect(html).toContain('href="/studio/earnings"');
    expect(html).toContain('href="/settings/writer/ai"');
    expect(html).not.toContain('/studio/settings/ai-providers');
    expect(html).not.toContain('aria-disabled="true"');
    expect(html).toContain('상세 보기');
    expect(html).toContain('정산·수익 내역 보기');
    expect(html).toContain('외부 API 키(BYOK) 등록·관리');
  });

  it('keeps cash exchange disabled with the guidance copy', () => {
    const html = render({ balance: 1, authorCreditThisPeriod: 1 });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>현금 환전 \(준비 중\)/);
    expect(html).toContain('현금 환전은 현재 범위 밖이에요. 유료 회차 수익은 아래 크레딧으로 쌓여요.');
  });
});

describe('DashboardRouteLink', () => {
  it('link vs disabled span for the same entry', () => {
    const on = renderToStaticMarkup(
      createElement(DashboardRouteLink, { entry: { href: '/studio/economy', enabled: true }, label: '상세 보기' })
    );
    expect(on).toContain('href="/studio/economy"');
    expect(on).toContain('상세 보기');
    const off = renderToStaticMarkup(
      createElement(DashboardRouteLink, { entry: { href: '/studio/economy', enabled: false }, label: '상세 보기' })
    );
    expect(off).not.toMatch(/<a[\s>]/);
    expect(off).toContain('aria-disabled="true"');
    expect(off).toContain('준비 중');
  });
});

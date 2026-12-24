import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/settings/refund-request-button', () => ({
  RefundRequestButton: ({ kind, tokenAmount, amountKrw }: { kind: string; tokenAmount: number; amountKrw: number }) =>
    `REFUND_${kind}_${tokenAmount}_${amountKrw}`,
}));
vi.mock('@/components/settings/wallet-topup-button', () => ({
  WalletTopupButton: () => 'TOPUP_BUTTON',
}));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WalletSummary, formatWalletDate, type WalletSummaryProps } from '../../components/settings/wallet-summary';

const ON = { economy: { href: '/studio/economy', enabled: true }, earnings: { href: '/studio/earnings', enabled: true } };
const OFF = { economy: { href: '/studio/economy', enabled: false }, earnings: { href: '/studio/earnings', enabled: false } };

const base: WalletSummaryProps = {
  role: 'writer',
  balance: 1200,
  spendThisMonth: 300,
  authorCreditTotal: 4500,
  orders: [],
  routes: ON,
};
const render = (p: Partial<WalletSummaryProps> = {}) => renderToStaticMarkup(createElement(WalletSummary, { ...base, ...p }));
/** The first card's link row, i.e. the two 31 links' area. */
const linkArea = (html: string) => /<div data-wallet-links[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';


describe('wallet roles and numbers', () => {
  it('writer sees 3 stats; reader sees 2 and no author credit', () => {
    const w = render();
    expect(w).toContain('1,200');
    expect(w).toContain('4,500');
    expect(w).toContain('300');
    expect(w).toContain('누적 작가 크레딧');
    expect(w).toContain('잔액에 포함돼요.');
    const r = render({ role: 'reader' });
    expect(r).not.toContain('누적 작가 크레딧');
    expect(r).not.toContain('4,500');
    expect(r).not.toContain('정산·수익');
    expect(r).toContain('이번 달 소모');
  });

  it('a null field shows a per-field error and never 0', () => {
    const html = render({ balance: null });
    expect(html).toContain('불러오지 못했어요.');
    expect(html).toMatch(/data-wallet-stat="balance"[^>]*>[\s\S]*?불러오지 못했어요\./);
    expect(html).toContain('4,500');
    const spend = render({ spendThisMonth: null, authorCreditTotal: null });
    expect(spend.match(/불러오지 못했어요\./g)).toHaveLength(2);
    expect(spend).not.toMatch(/>\s*0\s*<span/);
  });

  it('zero is a real value when the read succeeded', () => {
    expect(render({ spendThisMonth: 0 })).toMatch(/0 <span[^>]*>토큰/);
  });
});

describe('31 link gating', () => {
  it('enabled: both links exist (writer), only economy for reader', () => {
    const w = linkArea(render());
    expect(w).toContain('href="/studio/economy"');
    expect(w).toContain('href="/studio/earnings"');
    const r = linkArea(render({ role: 'reader' }));
    expect(r).toContain('href="/studio/economy"');
    expect(r).not.toContain('/studio/earnings');
  });

  it('disabled: nothing at all in the link area', () => {
    const area = linkArea(render({ routes: OFF }));
    expect(area).not.toContain('<a');
    expect(area).not.toContain('aria-disabled');
    expect(area).not.toContain('준비 중');
    expect(area).not.toContain('소모 상세');
    expect(area).not.toContain('정산');
    expect(area).toContain('TOPUP_BUTTON');
  });
});

describe('recent payments', () => {
  it('empty state', () => {
    const html = render({ orders: [] });
    expect(html).toContain('아직 결제 내역이 없어요.');
  });

  it('3 recent rows, older ones folded, with status badges, amount and date', () => {
    const orders = [1, 2, 3, 4].map((i) => ({
      orderId: `o${i}`,
      tokenAmount: 100 * i,
      amountKrw: 1000 * i,
      at: '2026-12-10T05:07:00Z',
      status: i === 2 ? ('failed' as const) : ('done' as const),
    }));
    const html = render({ orders });
    const [recent, older] = html.split('<details');
    expect(recent.match(/토큰 충전 \d+개/g)).toHaveLength(3);
    expect(older).toContain('토큰 충전 400개');
    expect(html).toContain('실패 · 청구 안 됨');
    expect(html).toContain('완료');
    expect(html).toContain('1,000원');
    expect(html).toContain('12/10 14:07 · 토스페이먼츠');
  });

  it('load error shows a retry', () => {
    const html = render({ orders: null });
    expect(html).toContain('지갑 정보를 불러오지 못했어요.');
    expect(html).toContain('다시 시도');
  });

  it('34 button is truly disabled with 준비 중, even when 31 links are off', () => {
    const html = render({ routes: OFF });
    expect(html).toMatch(/<button[^>]*disabled[^>]*>구독 · 결제 내역 보기/);
    expect(html).toContain('준비 중');
    expect(html).toContain('환불 안내');
    expect(html).not.toContain('환불 요청은 준비 중');
  });

  it('shows the cancel, the pending request, the rejection note and the request button per order', () => {
    const row = { tokenAmount: 550, amountKrw: 5000, at: '2026-12-10T05:07:00Z' };
    const partial = render({ orders: [{ ...row, orderId: 'a', status: 'partial_canceled', canceledKrw: 2000, reclaimedTokens: 220, refund: 'review' }] });
    expect(partial).toContain('2,000원 취소 · 220토큰 회수');
    expect(partial).toContain('부분 취소');
    expect(partial).toContain('REFUND_review_330_3000');
    const pending = render({ orders: [{ ...row, orderId: 'b', status: 'refund_requested', refund: null }] });
    expect(pending).toContain('환불 검토 중');
    expect(pending).not.toContain('REFUND_');
    const rejected = render({ orders: [{ ...row, orderId: 'c', status: 'done', refund: 'review', rejectedNote: '모두 사용했어요.' }] });
    expect(rejected).toContain('환불 거절: 모두 사용했어요.');
  });

  it('formats KST MM/DD HH:mm', () => {
    expect(formatWalletDate('2026-12-10T15:00:00Z')).toBe('12/11 00:00');
  });
});

describe('refunded chapters', () => {
  it('card is absent when empty and lists the returned tokens otherwise', () => {
    expect(render()).not.toContain('회차 환불');
    const html = render({ contentRefunds: [{ id: 'r1', title: '달빛 연대기 · 12화 폭풍 전야', tokens: 3, at: '2026-12-24T11:10:00Z' }] });
    expect(html).toContain('달빛 연대기 · 12화 폭풍 전야');
    expect(html).toContain('+3 토큰');
    expect(html).toContain('12/24 20:10');
  });

  it('a load failure is shown, not hidden', () => {
    expect(render({ contentRefunds: null })).toContain('환불 내역을 불러오지 못했어요.');
  });
});

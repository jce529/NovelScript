import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  BYOK_NO_DEBIT_LABEL,
  ORDER_MODEL_LABEL,
  SPEND_SERIES,
  UNASSIGNED_WORK_LABEL,
  UNKNOWN_LABEL,
  buildSpendBreakdown,
  type SpendLedgerRow,
} from '@/lib/economy/spend-breakdown';
import type { OrderItemLink, UsageLink } from '@/lib/economy/ledger-context';

const W1 = '11111111-1111-4111-8111-111111111111';
const W2 = '22222222-2222-4222-8222-222222222222';
const O1 = '33333333-3333-4333-8333-333333333333';
const O2 = '44444444-4444-4444-8444-444444444444';

let seq = 0;
function row(delta: number, referenceType: string, referenceId: string | null, createdAt = '2026-12-14T03:00:00Z'): SpendLedgerRow {
  seq += 1;
  return { id: String(seq), delta, referenceType, referenceId, createdAt };
}

function usage(key: string, model: string, workId: string | null, keySource: 'service' | 'byok' = 'service'): [string, UsageLink] {
  return [key, { idempotencyKey: key, keySource, provider: model.startsWith('gpt') ? 'openai' : 'gemini', model, workId }];
}

function build() {
  const rows = [
    row(-10, 'ai_generation', 'k1'), // gemini, W1
    row(-20, 'ai_generation', 'k2'), // gpt, W2
    row(-5, 'ai_generation', 'k3'), // gemini, no work -> 작품 미지정
    row(-7, 'ai_generation', 'missing'), // no ai_usage row -> 기타(내역 없음)
    row(-3, 'ai_generation', null), // pre-0018 row without key -> 기타
    row(-40, 'CONTENT_ORDER', O1, '2026-12-14T15:00:00Z'), // two items: W1 30 + W2 10, KST 12/15
    row(-30, 'CONTENT_ORDER', O2), // items unreadable -> 기타 for work
  ];
  return buildSpendBreakdown({
    rows,
    usage: new Map([
      usage('k1', 'gemini-3.5-flash', W1),
      usage('k2', 'gpt-4o-mini', W2),
      usage('k3', 'gemini-3.5-flash', null),
    ]),
    orderItems: new Map<string, OrderItemLink[]>([
      [O1, [{ orderId: O1, workId: W1, chapterId: null, price: 30 }, { orderId: O1, workId: W2, chapterId: null, price: 10 }]],
    ]),
    workTitles: new Map([[W1, '달빛'], [W2, '별빛']]),
    byok: [
      { provider: 'anthropic', model: 'claude-sonnet-5' },
      { provider: 'anthropic', model: 'claude-sonnet-5' },
      { provider: 'openai', model: 'gpt-4o-mini' },
    ],
    days: ['2026-12-13', '2026-12-14', '2026-12-15'],
  });
}

const sum = (values: (number | null)[]) => values.reduce<number>((t, v) => t + (v ?? 0), 0);

describe('buildSpendBreakdown', () => {
  it('per-work and per-model totals equal the KPI spend exactly (D-08)', () => {
    const b = build();
    expect(b.total).toBe(115);
    expect(sum(b.byWork.map((r) => r.amount))).toBe(b.total);
    expect(sum(b.byModel.filter((r) => r.kind !== 'byok').map((r) => r.amount))).toBe(b.total);
    expect(sum(b.daily.map((d) => d.ai + d.order))).toBe(b.total);
    expect(b.seriesTotals).toEqual({ ai: 45, order: 70 });
  });

  it('splits works, keeps 작품 미지정 and 기타(내역 없음) separate', () => {
    const b = build();
    expect(b.byWork).toEqual([
      { key: `work:${W1}`, label: '달빛', kind: 'work', amount: 40 },
      { key: `work:${W2}`, label: '별빛', kind: 'work', amount: 30 },
      { key: 'unassigned', label: UNASSIGNED_WORK_LABEL, kind: 'unassigned', amount: 5 },
      { key: 'unknown', label: UNKNOWN_LABEL, kind: 'unknown', amount: 40 },
    ]);
  });

  it('lists service models with calls, then 기타, 회차 구매 (모델 없음), then BYOK calls only', () => {
    const b = build();
    expect(b.byModel).toEqual([
      { key: 'service:openai:gpt-4o-mini', label: 'GPT-4o mini', kind: 'service', calls: 1, amount: 20 },
      { key: 'service:gemini:gemini-3.5-flash', label: 'Gemini 3.5 Flash', kind: 'service', calls: 2, amount: 15 },
      { key: 'unknown', label: UNKNOWN_LABEL, kind: 'unknown', calls: null, amount: 10 },
      { key: 'order', label: ORDER_MODEL_LABEL, kind: 'order', calls: null, amount: 70 },
      { key: 'byok:anthropic:claude-sonnet-5', label: 'Claude Sonnet 5', kind: 'byok', calls: 2, amount: null },
      { key: 'byok:openai:gpt-4o-mini', label: 'GPT-4o mini', kind: 'byok', calls: 1, amount: null },
    ]);
    expect(BYOK_NO_DEBIT_LABEL).toBe('차감 없음');
  });

  it('buckets days in KST and fills every day of the period', () => {
    const b = build();
    expect(b.daily).toEqual([
      { day: '2026-12-13', ai: 0, order: 0 },
      { day: '2026-12-14', ai: 45, order: 30 },
      { day: '2026-12-15', ai: 0, order: 40 },
    ]);
  });

  it('a BYOK-linked ledger row (should not exist) is treated as 기타, never as a BYOK amount', () => {
    const b = buildSpendBreakdown({
      rows: [row(-9, 'ai_generation', 'b1')],
      usage: new Map([usage('b1', 'gpt-4o-mini', W1, 'byok')]),
      orderItems: new Map(),
      workTitles: new Map(),
      byok: [],
      days: ['2026-12-14'],
    });
    expect(b.byModel).toEqual([{ key: 'unknown', label: UNKNOWN_LABEL, kind: 'unknown', calls: null, amount: 9 }]);
  });

  it('ignores positive rows and non-spend types; hides zero 기타 rows', () => {
    const b = buildSpendBreakdown({
      rows: [row(5, 'ai_generation', 'k1'), row(-9, 'admin_adjust', null), row(100, 'toss_topup', null)],
      usage: new Map(),
      orderItems: new Map(),
      workTitles: new Map(),
      byok: [],
      days: ['2026-12-14'],
    });
    expect(b.total).toBe(0);
    expect(b.byWork).toEqual([]);
    expect(b.byModel).toEqual([]);
  });

  it('spend series are exactly AI 코워커 대화 and 회차 구매 (no image generation)', () => {
    expect(SPEND_SERIES.map((s) => s.label)).toEqual(['AI 코워커 대화', '회차 구매']);
    expect(JSON.stringify(SPEND_SERIES)).not.toMatch(/이미지|image/i);
  });
});

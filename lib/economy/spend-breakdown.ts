import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AI_GENERATION_REFERENCE_TYPE } from '@/lib/ai/paid-generation';
import { CONTENT_ORDER_REFERENCE_TYPE, SPEND_REFERENCE_TYPES } from '@/lib/economy/summary';
import { kstDayKey, type ViewPeriod } from '@/lib/economy/period';
import { kstDaysInPeriod, viewPeriodRange } from '@/lib/economy/period-range';
import {
  loadOrderItems,
  loadUsageByKeys,
  loadWorkTitles,
  modelDisplayName,
  type OrderItemLink,
  type UsageLink,
} from '@/lib/economy/ledger-context';

/**
 * 31-02 (HUB-04·05, D-05·D-08): where the wallet spend went — per KST day, per work, per model.
 *
 * Amounts always come from the ledger (negative ai_generation / CONTENT_ORDER rows, the same filter as
 * getEconomySummary.spendThisPeriod). ai_usage only attributes an AI row to a model / work through
 * idempotency_key = reference_id; rows without a matching service usage row land in `기타(내역 없음)`, so
 * the per-work and per-model totals are always exactly the KPI spend. BYOK calls have no ledger rows and are
 * listed by call count only (`차감 없음`), outside the total.
 */

/** Spend series of the daily chart and legend (D-05). Add image generation here when that feature exists. */
export const SPEND_SERIES = [
  { id: 'ai', referenceType: AI_GENERATION_REFERENCE_TYPE, label: 'AI 코워커 대화' },
  { id: 'order', referenceType: CONTENT_ORDER_REFERENCE_TYPE, label: '회차 구매' },
] as const;
export type SpendSeriesId = (typeof SPEND_SERIES)[number]['id'];

export const UNKNOWN_LABEL = '기타(내역 없음)';
export const UNASSIGNED_WORK_LABEL = '작품 미지정';
export const ORDER_MODEL_LABEL = '회차 구매 (모델 없음)';
export const BYOK_NO_DEBIT_LABEL = '차감 없음';
export const MISSING_WORK_LABEL = '작품 정보 없음';

export type SpendLedgerRow = {
  id: string;
  delta: number;
  referenceType: string;
  referenceId: string | null;
  createdAt: string;
};

export type ByokUsageRow = { provider: string; model: string };

export type SpendDay = { day: string } & Record<SpendSeriesId, number>;

export type WorkSpendRow = { key: string; label: string; kind: 'work' | 'unassigned' | 'unknown'; amount: number };

export type ModelSpendRow = {
  key: string;
  label: string;
  kind: 'service' | 'unknown' | 'order' | 'byok';
  /** null = `—` (기타·회차 구매). */
  calls: number | null;
  /** null = `차감 없음` (BYOK). */
  amount: number | null;
};

export type SpendBreakdown = {
  total: number;
  seriesTotals: Record<SpendSeriesId, number>;
  daily: SpendDay[];
  byWork: WorkSpendRow[];
  byModel: ModelSpendRow[];
};

export type SpendBreakdownInput = {
  rows: SpendLedgerRow[];
  usage: Map<string, UsageLink>;
  orderItems: Map<string, OrderItemLink[]>;
  workTitles: Map<string, string>;
  byok: ByokUsageRow[];
  days: string[];
};

function add<K>(map: Map<K, number>, key: K, amount: number) {
  map.set(key, (map.get(key) ?? 0) + amount);
}

/** Pure aggregation; sum(byWork) == sum(non-BYOK byModel) == total == sum(daily). */
export function buildSpendBreakdown(input: SpendBreakdownInput): SpendBreakdown {
  const daily = new Map<string, SpendDay>(input.days.map((day) => [day, { day, ai: 0, order: 0 }]));
  const seriesTotals: Record<SpendSeriesId, number> = { ai: 0, order: 0 };
  const byWork = new Map<string, number>();
  let unassigned = 0;
  let unknownWork = 0;
  const serviceAmount = new Map<string, number>();
  const serviceCalls = new Map<string, number>();
  const serviceLabel = new Map<string, string>();
  let unknownModel = 0;
  let orderModel = 0;
  let total = 0;

  for (const row of input.rows) {
    if (!(row.delta < 0)) continue;
    const series = SPEND_SERIES.find((s) => s.referenceType === row.referenceType);
    if (!series) continue;
    const amount = -row.delta;
    total += amount;
    seriesTotals[series.id] += amount;
    const day = kstDayKey(row.createdAt);
    const bucket = daily.get(day) ?? { day, ai: 0, order: 0 };
    bucket[series.id] += amount;
    daily.set(day, bucket);

    if (series.id === 'ai') {
      const link = row.referenceId ? input.usage.get(row.referenceId) : undefined;
      if (link && link.keySource === 'service') {
        const key = `service:${link.provider}:${link.model}`;
        add(serviceAmount, key, amount);
        add(serviceCalls, key, 1);
        serviceLabel.set(key, modelDisplayName(link.provider, link.model));
        if (link.workId) add(byWork, link.workId, amount);
        else unassigned += amount;
      } else {
        unknownModel += amount;
        unknownWork += amount;
      }
      continue;
    }

    orderModel += amount;
    const items = row.referenceId ? input.orderItems.get(row.referenceId) ?? [] : [];
    let allocated = 0;
    for (const item of items) {
      const share = Math.min(item.price, amount - allocated);
      if (share <= 0) break;
      add(byWork, item.workId, share);
      allocated += share;
    }
    unknownWork += amount - allocated;
  }

  const works: WorkSpendRow[] = [...byWork.entries()]
    .map(([id, amount]) => ({ key: `work:${id}`, label: input.workTitles.get(id) ?? MISSING_WORK_LABEL, kind: 'work' as const, amount }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, 'ko'));
  if (unassigned > 0) works.push({ key: 'unassigned', label: UNASSIGNED_WORK_LABEL, kind: 'unassigned', amount: unassigned });
  if (unknownWork > 0) works.push({ key: 'unknown', label: UNKNOWN_LABEL, kind: 'unknown', amount: unknownWork });

  const models: ModelSpendRow[] = [...serviceAmount.entries()]
    .map(([key, amount]) => ({ key, label: serviceLabel.get(key)!, kind: 'service' as const, calls: serviceCalls.get(key) ?? 0, amount }))
    .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0) || a.label.localeCompare(b.label, 'ko'));
  if (unknownModel > 0) models.push({ key: 'unknown', label: UNKNOWN_LABEL, kind: 'unknown', calls: null, amount: unknownModel });
  if (orderModel > 0) models.push({ key: 'order', label: ORDER_MODEL_LABEL, kind: 'order', calls: null, amount: orderModel });

  const byokCalls = new Map<string, number>();
  const byokLabel = new Map<string, string>();
  for (const usage of input.byok) {
    const key = `byok:${usage.provider}:${usage.model}`;
    add(byokCalls, key, 1);
    byokLabel.set(key, modelDisplayName(usage.provider, usage.model));
  }
  models.push(
    ...[...byokCalls.entries()]
      .map(([key, calls]) => ({ key, label: byokLabel.get(key)!, kind: 'byok' as const, calls, amount: null }))
      .sort((a, b) => b.calls - a.calls || a.label.localeCompare(b.label, 'ko')),
  );

  return {
    total,
    seriesTotals,
    daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byWork: works,
    byModel: models,
  };
}

const PAGE = 1000;

function parseDelta(value: unknown): number {
  const n = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new Error('invalid delta');
  return n;
}

async function readSpendRows(supabase: SupabaseClient, userId: string, startUtc: string, endUtc: string) {
  const rows: SpendLedgerRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('ledger_entries')
      .select('id, delta, reference_type, reference_id, created_at')
      .eq('wallet_id', userId)
      .in('reference_type', [...SPEND_REFERENCE_TYPES])
      .lt('delta', 0)
      .gte('created_at', startUtc)
      .lt('created_at', endUtc)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error || !Array.isArray(data)) throw new Error('ledger');
    for (const row of data as Record<string, unknown>[]) {
      rows.push({
        id: String(row.id),
        delta: parseDelta(row.delta),
        referenceType: String(row.reference_type),
        referenceId: typeof row.reference_id === 'string' ? row.reference_id : null,
        createdAt: String(row.created_at),
      });
    }
    if (data.length < PAGE) return rows;
  }
}

async function readByokUsage(supabase: SupabaseClient, userId: string, startUtc: string, endUtc: string) {
  const rows: ByokUsageRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('ai_usage')
      .select('id, provider, model')
      .eq('owner_id', userId)
      .eq('key_source', 'byok')
      .gte('created_at', startUtc)
      .lt('created_at', endUtc)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error || !Array.isArray(data)) throw new Error('byok');
    for (const row of data as Record<string, unknown>[]) rows.push({ provider: String(row.provider), model: String(row.model) });
    if (data.length < PAGE) return rows;
  }
}

/** Reads and aggregates the caller's spend for a screen period. `null` on any read failure (card error). */
export async function loadSpendBreakdown(
  supabase: SupabaseClient,
  input: { userId: string; period: ViewPeriod; now?: Date },
): Promise<SpendBreakdown | null> {
  const now = input.now ?? new Date();
  const { startUtc, endUtc } = viewPeriodRange(input.period, now);
  try {
    const [rows, byok] = await Promise.all([
      readSpendRows(supabase, input.userId, startUtc, endUtc),
      readByokUsage(supabase, input.userId, startUtc, endUtc),
    ]);
    const aiKeys = rows.filter((r) => r.referenceType === AI_GENERATION_REFERENCE_TYPE && r.referenceId).map((r) => r.referenceId!);
    const orderIds = rows.filter((r) => r.referenceType === CONTENT_ORDER_REFERENCE_TYPE && r.referenceId).map((r) => r.referenceId!);
    const [usage, orderItems] = await Promise.all([
      loadUsageByKeys(supabase, input.userId, aiKeys),
      loadOrderItems(supabase, orderIds),
    ]);
    const workIds = [
      ...[...usage.values()].map((u) => u.workId).filter((id): id is string => Boolean(id)),
      ...[...orderItems.values()].flat().map((i) => i.workId),
    ];
    const workTitles = await loadWorkTitles(supabase, workIds);
    return buildSpendBreakdown({ rows, usage, orderItems, workTitles, byok, days: kstDaysInPeriod(input.period, now) });
  } catch {
    return null;
  }
}

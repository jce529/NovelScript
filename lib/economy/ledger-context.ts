import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PROVIDER_MODELS } from '@/lib/ai/providers/catalog';

/**
 * 31-02: lookups that attach work / chapter / model context to the caller's own ledger rows.
 * Session (RLS) client only: ai_usage_select_own, order_items_read_own (buyer), works/chapters public or own.
 * A lookup that fails throws LedgerContextError so callers can show a card error instead of wrong numbers.
 */

export class LedgerContextError extends Error {}

const CHUNK = 200;

export type UsageLink = {
  idempotencyKey: string;
  keySource: 'service' | 'byok';
  provider: string;
  model: string;
  workId: string | null;
};

export type OrderItemLink = {
  orderId: string;
  workId: string;
  chapterId: string | null;
  price: number;
};

export type WorkInfo = { id: string; title: string };
export type ChapterInfo = { id: string; number: number };

function chunks<T>(values: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += CHUNK) out.push(values.slice(i, i + CHUNK));
  return out;
}

function safeInt(value: unknown): number {
  const n = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new LedgerContextError('invalid number');
  return n;
}

/** Display name from the catalog, raw id for unknown models. */
export function modelDisplayName(provider: string, model: string): string {
  const list = (PROVIDER_MODELS as Record<string, { id: string; displayName: string }[]>)[provider] ?? [];
  return list.find((entry) => entry.id === model)?.displayName ?? model;
}

/** ai_usage rows of the caller keyed by idempotency key (= ai_generation ledger reference_id). */
export async function loadUsageByKeys(
  supabase: SupabaseClient,
  userId: string,
  keys: string[],
): Promise<Map<string, UsageLink>> {
  const map = new Map<string, UsageLink>();
  for (const part of chunks([...new Set(keys)])) {
    const { data, error } = await supabase
      .from('ai_usage')
      .select('idempotency_key, key_source, provider, model, work_id')
      .eq('owner_id', userId)
      .in('idempotency_key', part);
    if (error || !Array.isArray(data)) throw new LedgerContextError('ai_usage');
    for (const row of data as Record<string, unknown>[]) {
      map.set(String(row.idempotency_key), {
        idempotencyKey: String(row.idempotency_key),
        keySource: row.key_source === 'byok' ? 'byok' : 'service',
        provider: String(row.provider),
        model: String(row.model),
        workId: typeof row.work_id === 'string' ? row.work_id : null,
      });
    }
  }
  return map;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Items of the caller's own orders (CONTENT_ORDER ledger reference_id = order id). */
export async function loadOrderItems(
  supabase: SupabaseClient,
  orderIds: string[],
): Promise<Map<string, OrderItemLink[]>> {
  const map = new Map<string, OrderItemLink[]>();
  const ids = [...new Set(orderIds.filter((id) => UUID.test(id)))];
  for (const part of chunks(ids)) {
    const { data, error } = await supabase
      .from('order_items')
      .select('order_id, work_id, chapter_id, price')
      .in('order_id', part);
    if (error || !Array.isArray(data)) throw new LedgerContextError('order_items');
    for (const row of data as Record<string, unknown>[]) {
      const item: OrderItemLink = {
        orderId: String(row.order_id),
        workId: String(row.work_id),
        chapterId: typeof row.chapter_id === 'string' ? row.chapter_id : null,
        price: safeInt(row.price),
      };
      const list = map.get(item.orderId) ?? [];
      list.push(item);
      map.set(item.orderId, list);
    }
  }
  return map;
}

/** Titles of readable works. Missing ids are simply absent (unreadable or deleted). */
export async function loadWorkTitles(supabase: SupabaseClient, workIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const part of chunks([...new Set(workIds)])) {
    const { data, error } = await supabase.from('works').select('id, title').in('id', part);
    if (error || !Array.isArray(data)) throw new LedgerContextError('works');
    for (const row of data as Record<string, unknown>[]) map.set(String(row.id), String(row.title));
  }
  return map;
}

/** `{n}화` numbers (order_index + 1) of readable chapters. */
export async function loadChapterNumbers(supabase: SupabaseClient, chapterIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const part of chunks([...new Set(chapterIds)])) {
    const { data, error } = await supabase.from('chapters').select('id, order_index').in('id', part);
    if (error || !Array.isArray(data)) throw new LedgerContextError('chapters');
    for (const row of data as Record<string, unknown>[]) map.set(String(row.id), safeInt(row.order_index) + 1);
  }
  return map;
}

import 'server-only';

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { settleTopupOrder } from '@/lib/payments/settle';

// Toss PAYMENT_STATUS_CHANGED webhook (PAY-03, second half; cancels added by BUG-02).
// The event carries no signature, so the body is an untrusted lookup hint: only
// data.orderId is read. lib/payments/settle.ts re-queries Toss, then the DB credits the
// stored order snapshot once or reclaims tokens for the canceled amount.
//
// Response contract: 200 for handled or permanently invalid events (Toss stops
// retrying), 500 for transient DB/network failures (Toss retries).

const EVENT_TYPE = 'PAYMENT_STATUS_CHANGED';
const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{6,64}$/;

function ack() {
  return new NextResponse(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

function retry() {
  return new NextResponse(null, { status: 500, headers: { 'Cache-Control': 'no-store' } });
}

function readOrderId(raw: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const event = parsed as { eventType?: unknown; data?: unknown };
  if (event.eventType !== EVENT_TYPE) return null;
  if (!event.data || typeof event.data !== 'object') return null;
  const orderId = (event.data as { orderId?: unknown }).orderId;
  if (typeof orderId !== 'string' || !ORDER_ID_PATTERN.test(orderId)) return null;
  return orderId;
}

export async function POST(request: Request) {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return ack();
  }

  const orderId = readOrderId(raw);
  if (!orderId) return ack();

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    console.error('[payments/toss/webhook]', { reason: 'admin_client_unavailable', orderId });
    return retry();
  }
  const result = await settleTopupOrder(admin, orderId);
  return result.kind === 'retry' ? retry() : ack();
}

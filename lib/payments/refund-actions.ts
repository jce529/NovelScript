'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { REFUND_REASON_MAX } from './refund-policy';

const inputSchema = z.object({
  orderId: z.string().regex(/^[A-Za-z0-9_-]{6,64}$/),
  reason: z.string().max(REFUND_REASON_MAX),
});

export type RefundRequestResult = { ok: true } | { ok: false; error: string };

/**
 * Records a refund request for the caller's own top-up. It never calls Toss or moves tokens: an
 * operator cancels in Toss and settle_topup_order reclaims. Suspended users may still ask.
 */
export async function requestTopupRefundAction(input: { orderId: string; reason: string }): Promise<RefundRequestResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: '입력한 내용을 확인해 주세요.' };

  const session = await createClient();
  const { data: { user }, error: authError } = await session.auth.getUser();
  if (authError || !user) return { ok: false, error: '로그인이 필요해요.' };

  const { error } = await createAdminClient().rpc('request_topup_refund', {
    p_user_id: user.id,
    p_order_id: parsed.data.orderId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    if (error.message.includes('refund_not_available') || error.message.includes('topup_order_not_found')) {
      return { ok: false, error: '환불을 요청할 수 없는 결제예요.' };
    }
    console.error('[payments/refund] request failed', { orderId: parsed.data.orderId });
    return { ok: false, error: '요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
  revalidatePath('/settings/wallet');
  return { ok: true };
}

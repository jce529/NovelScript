'use server';

import { revalidatePath } from 'next/cache';
import { checkTossCancel, rejectRefundRequest } from '@/lib/admin/refunds';
import type { AdminResult } from '@/lib/admin/types';

// Public HTTP endpoints: each lib/admin command re-authorizes before it validates or writes.

export async function rejectRefundRequestAction(input: { requestId: string; note: string }): Promise<AdminResult<null>> {
  const result = await rejectRefundRequest({ requestId: input?.requestId, note: input?.note });
  if (result.ok) revalidatePath('/admin/refunds');
  return result;
}

export async function checkTossCancelAction(input: { orderId: string }): Promise<AdminResult<{ canceledAmountKrw: number }>> {
  const result = await checkTossCancel({ orderId: input?.orderId });
  if (result.ok) revalidatePath('/admin/refunds');
  return result;
}

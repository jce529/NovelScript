'use server';

import { revalidatePath } from 'next/cache';
import { refundBlindedChapter, type BlindedRefundResult } from '@/lib/admin/blinded-refunds';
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

export async function refundBlindedChapterAction(input: { chapterId: string }): Promise<AdminResult<BlindedRefundResult>> {
  const result = await refundBlindedChapter({ chapterId: input?.chapterId });
  // A failed later batch may follow committed ones, so the list is always refreshed.
  revalidatePath('/admin/refunds');
  return result;
}

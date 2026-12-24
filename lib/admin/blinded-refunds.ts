import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { withAdminAction, type AdminAuthDeps } from '@/lib/admin/auth';
import type { AdminResult } from '@/lib/admin/types';

/** Refunds for purchased chapters an administrator blinded (BUG-03, 0074). */

export type BlindedRefundGroup = {
  chapterId: string;
  workTitle: string;
  chapterTitle: string | null;
  chapterNumber: number;
  blindScope: 'work' | 'chapter';
  blindReason: string | null;
  buyers: number;
  tokens: number;
  authorCredit: number;
};

/** Caller must pass the client returned by requireAdminPage. Throws on a load failure. */
export async function loadBlindedRefundGroups(admin: SupabaseClient): Promise<BlindedRefundGroup[]> {
  const { data, error } = await admin.rpc('list_blinded_refund_groups');
  if (error || !Array.isArray(data)) throw new Error('admin_blinded_refunds_unavailable');
  return (data as Record<string, unknown>[]).map((r) => ({
    chapterId: String(r.chapter_id),
    workTitle: String(r.work_title),
    chapterTitle: typeof r.chapter_title === 'string' ? r.chapter_title : null,
    chapterNumber: Number(r.chapter_number),
    blindScope: r.blind_scope === 'work' ? 'work' : 'chapter',
    blindReason: typeof r.blind_reason === 'string' ? r.blind_reason : null,
    buyers: Number(r.buyers),
    tokens: Number(r.tokens),
    authorCredit: Number(r.author_credit),
  }));
}

export type BlindedRefundResult = { refunded: number; tokens: number; authorShortfall: number; remaining: number };

const schema = z.object({ chapterId: z.uuid() });
/** 200 buyers per transaction; the rest stays in the list for another click. */
const MAX_BATCHES = 10;

export function refundBlindedChapter(input: unknown, deps?: AdminAuthDeps): Promise<AdminResult<BlindedRefundResult>> {
  return withAdminAction<BlindedRefundResult>(async ({ actor, admin }) => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false, error: 'validation_failed' };
    const total: BlindedRefundResult = { refunded: 0, tokens: 0, authorShortfall: 0, remaining: 0 };
    for (let i = 0; i < MAX_BATCHES; i += 1) {
      const { data, error } = await admin.rpc('refund_blinded_chapter', {
        p_admin_id: actor.userId,
        p_chapter_id: parsed.data.chapterId,
      });
      if (error) {
        if (error.message.includes('chapter_not_blinded')) return { ok: false, error: 'stale_target' };
        console.error('[admin/refunds] blinded refund failed', { chapterId: parsed.data.chapterId, refundedBefore: total.refunded });
        return { ok: false, error: 'unavailable' };
      }
      const batch = data as BlindedRefundResult;
      total.refunded += Number(batch.refunded);
      total.tokens += Number(batch.tokens);
      total.authorShortfall += Number(batch.authorShortfall);
      total.remaining = Number(batch.remaining);
      if (total.remaining === 0 || Number(batch.refunded) === 0) break;
    }
    return { ok: true, data: total };
  }, deps);
}

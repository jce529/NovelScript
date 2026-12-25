import type { SupabaseClient } from '@supabase/supabase-js';
import { countMarks } from '../activity/count-marks';
import { checkWriteAccess } from '../auth/write-access';
import { createAdminClient } from '../supabase/admin';

/** A-07 (replaces D-09's "every open counts"): one person counts once per chapter per 24 hours.
 * The RPC (0075) is service_role only, so the public API key cannot raise the number; anonymous
 * readers still count because reading itself is not login-gated in v1.
 * D-07: when a signed-in `userId` is supplied and that user may not write, the increment is
 * skipped silently (the RPC also skips it for suspended accounts), never failing the read.
 * `userId` must come from the verified session, never from the client. */
export async function incrementChapterView(
  supabase: SupabaseClient,
  { chapterId, userId }: { chapterId: string; userId?: string | null }
): Promise<void> {
  if (userId) {
    const access = await checkWriteAccess(supabase, userId);
    if (!access.ok) return;
  }
  const marks = await countMarks(userId ?? null);
  const { error } = await createAdminClient().rpc('increment_chapter_view', {
    p_chapter_id: chapterId, p_user_id: userId ?? null, p_visitor: marks.visitor, p_network: marks.network,
  });
  if (error) throw new Error(error.message);
}

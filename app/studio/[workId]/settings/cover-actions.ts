'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/uuid';
import { resetWorkCover, uploadWorkCover, type CoverResult } from '@/lib/works/cover';
import { COVER_ERRORS, COVER_MAX_BYTES } from '@/lib/works/cover-rules';
import { revalidateWorkSurfaces } from '@/lib/works/revalidate';

const LOGIN_REQUIRED = { ok: false as const, error: '로그인이 필요해요.' };

export async function uploadWorkCoverAction(formData: FormData): Promise<CoverResult> {
  const workId = formData.get('workId');
  const file = formData.get('cover');
  if (typeof workId !== 'string' || !isUuid(workId) || !(file instanceof File)) return { ok: false, error: COVER_ERRORS.failed };
  if (file.size > COVER_MAX_BYTES) return { ok: false, error: COVER_ERRORS.size };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return LOGIN_REQUIRED;
  const result = await uploadWorkCover(supabase, createAdminClient(), {
    ownerId: user.id, workId, bytes: new Uint8Array(await file.arrayBuffer()),
  });
  if (result.ok) revalidateWorkSurfaces(workId);
  return result;
}

export async function resetWorkCoverAction(workId: string): Promise<CoverResult> {
  if (!isUuid(workId)) return { ok: false, error: COVER_ERRORS.failed };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return LOGIN_REQUIRED;
  const result = await resetWorkCover(supabase, createAdminClient(), { ownerId: user.id, workId });
  if (result.ok) revalidateWorkSurfaces(workId);
  return result;
}

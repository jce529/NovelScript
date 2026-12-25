'use server';

import { createClient } from '@/lib/supabase/server';
import { setWorkAgeRating, type SetWorkAgeRatingResult } from '@/lib/works/actions';
import { revalidateWorkSurfaces } from '@/lib/works/revalidate';

export async function setWorkAgeRatingAction(workId: string, ageRating: string): Promise<SetWorkAgeRatingResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: '로그인이 필요해요.' };
  const result = await setWorkAgeRating(supabase, { ownerId: user.id, workId, ageRating });
  if (result.ok) revalidateWorkSurfaces(workId);
  return result;
}

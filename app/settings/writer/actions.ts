'use server';

import { revalidatePath } from 'next/cache';
import { getWriterSettingsViewer } from '@/lib/settings/viewer';
import {
  PROFILE_COPY,
  mapProfileSaveError,
  validateBio,
  validatePenName,
  type ProfileErrorField,
} from '@/lib/settings/writer-profile';

export interface SaveWriterProfileInput {
  penName: string;
  bio: string;
}

export type SaveWriterProfileResult =
  | { ok: true; penName: string; bio: string; penNameSetAt: string | null }
  | { ok: false; field: ProfileErrorField; error: string };

/**
 * 32-04 (D-06·D-07): saves the signed-in writer's pen name and bio. Only the session user id is
 * used. The pen name is sent only when it actually changes, so a bio-only save never touches the
 * 14-day clock; `pen_name_set_at` is never written here (0066 trigger owns it).
 */
export async function saveWriterProfileAction(input: SaveWriterProfileInput): Promise<SaveWriterProfileResult> {
  const { supabase, user } = await getWriterSettingsViewer();

  const penName = String(input?.penName ?? '').trim();
  const bio = String(input?.bio ?? '').trim();

  const bioError = validateBio(bio);
  if (bioError) return { ok: false, field: 'bio', error: bioError };

  const { data: current, error: readError } = await supabase
    .from('profiles')
    .select('pen_name, pen_name_bio')
    .eq('id', user.id)
    .maybeSingle();
  if (readError || !current) return { ok: false, field: null, error: PROFILE_COPY.saveFailure };

  const nameChanged = penName !== (current.pen_name ?? '');
  if (nameChanged) {
    const nameError = validatePenName(penName);
    if (nameError) return { ok: false, field: 'penName', error: nameError };
  }

  const patch: Record<string, string | null> = { pen_name_bio: bio || null };
  if (nameChanged) patch.pen_name = penName;

  const { data: saved, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('id', user.id)
    .select('pen_name, pen_name_bio, pen_name_set_at')
    .maybeSingle();

  if (error) {
    const mapped = mapProfileSaveError(error);
    return { ok: false, field: mapped.field, error: mapped.message };
  }
  if (!saved) return { ok: false, field: null, error: PROFILE_COPY.saveFailure };

  revalidatePath('/settings/writer');
  return {
    ok: true,
    penName: saved.pen_name ?? '',
    bio: saved.pen_name_bio ?? '',
    penNameSetAt: saved.pen_name_set_at ?? null,
  };
}

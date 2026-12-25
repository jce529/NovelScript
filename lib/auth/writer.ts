import type { SupabaseClient } from '@supabase/supabase-js';
import { dbFailure } from '../errors/db-failure';
import { checkWriteAccess, type WriteDenialCode } from './write-access';

export interface UpgradeToWriterInput {
  userId: string;
  penName: string;
  bio?: string;
}

export type UpgradeErrorCode = WriteDenialCode | 'pen_name_length' | 'pen_name_taken' | 'already_writer' | 'failed';

export interface UpgradeResult {
  ok: boolean;
  error?: string;
  code?: UpgradeErrorCode;
}

/** D-04/D-05: first-time writer conversion. `pen_name_set_at` is not sent: since 0066 the
 * profiles trigger records it (DB now()) and authenticated has no UPDATE grant on it (32-04). Pen name uniqueness is enforced by the
 * DB's `profiles_pen_name_unique` index (case-insensitive, Postgres error 23505) —
 * that constraint is the actual race-condition-proof guarantee, not this function's
 * own filter, which only prevents a friendly-error round trip on the common case. */
export async function upgradeToWriter(
  supabase: SupabaseClient,
  { userId, penName, bio }: UpgradeToWriterInput
): Promise<UpgradeResult> {
  const access = await checkWriteAccess(supabase, userId);
  if (!access.ok) return { ok: false, error: access.error, code: access.code };

  const trimmed = penName.trim();
  if (trimmed.length < 2 || trimmed.length > 20) {
    return { ok: false, code: 'pen_name_length', error: '필명은 2자 이상 20자 이하로 입력해주세요.' };
  }

  const { error, data } = await supabase
    .from('profiles')
    .update({
      role: 'writer',
      pen_name: trimmed,
      pen_name_bio: bio?.trim() || null,
    })
    .eq('id', userId)
    .eq('role', 'reader')
    .select('id')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      return { ok: false, code: 'pen_name_taken', error: '이미 사용 중인 필명입니다.' };
    }
    if (error.message.includes('pen_name_invalid_length')) {
      return { ok: false, code: 'pen_name_length', error: '필명은 2자 이상 20자 이하로 입력해주세요.' };
    }
    return { code: 'failed', ...dbFailure('writer/upgrade', error, '작가로 전환하지 못했어요. 잠시 후 다시 시도해 주세요.') };
  }

  if (!data) {
    return { ok: false, code: 'already_writer', error: '이미 작가로 전환된 계정입니다.' };
  }

  return { ok: true };
}

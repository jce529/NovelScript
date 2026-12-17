'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { softDeleteAccount } from '@/lib/auth/account';
import { isDeleteConfirmation } from '@/lib/settings/account-info';

export type DeleteAccountResult = { ok: boolean; message?: string };

const FAILURE_MESSAGE = '탈퇴를 끝내지 못했어요. 잠시 뒤 다시 시도해 주세요.';
const CONFIRMATION_MESSAGE = '확인 문구가 맞지 않아요. 탈퇴를 입력해 주세요.';

/** 탈퇴가 모두 끝나면 `ok: true`를 돌려주고, 이동은 클라이언트가 맡는다. 중간에 실패하면
 * 세션을 유지한 채 오류를 돌려주므로 같은 버튼으로 이어서 다시 시도할 수 있다.
 * 32-03 (D-10): 세션 확인 뒤 확인 문구(`탈퇴`)를 서버에서 다시 검사하고, 맞지 않으면
 * softDeleteAccount를 부르지 않는다. 삭제 정책(소프트 삭제·연재 중 작품 허용)은 그대로다. */
export async function deleteAccountAction(confirmation: string): Promise<DeleteAccountResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: true };

  if (!isDeleteConfirmation(confirmation)) return { ok: false, message: CONFIRMATION_MESSAGE };

  try {
    await softDeleteAccount(createAdminClient(), user.id);
  } catch {
    return { ok: false, message: FAILURE_MESSAGE };
  }
  await supabase.auth.signOut().catch(() => {});
  return { ok: true };
}

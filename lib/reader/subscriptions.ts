import type { SupabaseClient } from '@supabase/supabase-js';
import {
  checkWriteAccess, isWriteAccessDbError, WRITE_FORBIDDEN_MESSAGE,
  type ToggleDenial,
} from '../auth/write-access';

const FAILURE_MESSAGE = '알림 설정을 변경하지 못했어요.';

async function readNotify(
  supabase: SupabaseClient,
  { workId, userId }: { workId: string; userId: string }
): Promise<boolean | undefined> {
  const { data, error } = await supabase
    .from('work_subscriptions').select('notify').eq('work_id', workId).eq('user_id', userId).maybeSingle();
  if (error) return undefined;
  return data ? data.notify === true : false;
}

/** READ-07/D-18 + Phase 22 D-02: 알림 on/off 토글. 행은 지우지 않고 `notify`만 반전한다
 * (0061 `toggle_work_subscriptions`: 없으면 insert notify=true, 있으면 notify 반전, BUG-02 원자성 유지).
 * `subscribed`는 이제 "알림 켜짐(notify)" 의미다. 좋아요·선호작(toggleRow)과 분리돼 있다. */
export async function toggleSubscription(
  supabase: SupabaseClient,
  { workId, userId }: { workId: string; userId: string }
): Promise<{ subscribed?: boolean; denied?: ToggleDenial; error?: string }> {
  // D-07: 정지 계정은 어느 방향으로도 바꿀 수 없다.
  const access = await checkWriteAccess(supabase, userId);
  if (!access.ok) {
    const state = await readNotify(supabase, { workId, userId });
    return {
      denied: { error: access.error, code: access.code },
      ...(state === undefined ? {} : { subscribed: state }),
    };
  }
  try {
    const { data, error } = await supabase.rpc('toggle_work_subscriptions', { p_work_id: workId });
    if (error) {
      if (isWriteAccessDbError(error.message)) {
        return { denied: { error: WRITE_FORBIDDEN_MESSAGE, code: 'write_forbidden' } };
      }
      return { error: FAILURE_MESSAGE };
    }
    if (typeof data !== 'boolean') return { error: FAILURE_MESSAGE };
    return { subscribed: data };
  } catch {
    return { error: FAILURE_MESSAGE };
  }
}

/** 행 존재가 아니라 `notify` 값을 반환한다(꺼진 행은 false). */
export async function getSubscriptionState(
  supabase: SupabaseClient,
  { workId, userId }: { workId: string; userId: string }
): Promise<boolean> {
  return (await readNotify(supabase, { workId, userId })) === true;
}

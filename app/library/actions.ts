'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { setLibraryReadingHidden } from '@/lib/reader/library-reading';
import { toggleSubscription } from '@/lib/reader/subscriptions';
import { toggleAuthorSubscription } from '@/lib/author/subscriptions';

export interface LibraryHideResult {
  ok: boolean;
  error?: string;
}

const HIDE_ERROR = '숨기지 못했어요. 다시 시도해 주세요.';
const SHOW_ERROR = '다시 넣지 못했어요. 다시 시도해 주세요.';

/** D-06: 이어 읽기 X(숨기기)와 실행 취소(해제). 로그인·쓰기 권한을 확인한 뒤 0061 RPC를 호출한다. */
export async function setReadingHiddenAction(workId: string, hidden: boolean): Promise<LibraryHideResult> {
  const failure = hidden ? HIDE_ERROR : SHOW_ERROR;
  if (typeof workId !== 'string' || workId.length === 0 || typeof hidden !== 'boolean') {
    return { ok: false, error: failure };
  }
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: '로그인이 필요해요.' };
    const result = await setLibraryReadingHidden(supabase, { workId, userId: user.id, hidden });
    if (result.denied) return { ok: false, error: result.denied.error };
    if (result.error || result.updated !== true) return { ok: false, error: failure };
    return { ok: true };
  } catch {
    return { ok: false, error: failure };
  }
}

/** 알림 스위치 서버 액션 결과. inline=true면 행 아래 role="alert"(정지 계정), false면 토스트로 알린다. */
export type LibraryNotifyResult =
  | { ok: true; notify: boolean }
  | { ok: false; error: string; inline: boolean };

const NOTIFY_FAILURE = '알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.';
const AUTHOR_SUSPENDED_MESSAGE =
  '계정이 정지되어 알림 구독을 바꿀 수 없어요. 문의가 필요하면 고객센터를 이용해 주세요';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** D-02: 작품 새 회차 알림 토글. 행은 지우지 않고 notify만 반전한다(0061 RPC). */
export async function toggleLibraryWorkNotifyAction(workId: string): Promise<LibraryNotifyResult> {
  if (typeof workId !== 'string' || workId.length === 0) return { ok: false, error: NOTIFY_FAILURE, inline: false };
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: '로그인이 필요해요.', inline: false };
    const result = await toggleSubscription(supabase, { workId, userId: user.id });
    if (result.denied) return { ok: false, error: result.denied.error, inline: true };
    if (result.error || result.subscribed === undefined) return { ok: false, error: NOTIFY_FAILURE, inline: false };
    try {
      revalidatePath(`/works/${workId}`);
    } catch { /* 클라이언트는 반환값으로 이미 갱신된다. */ }
    return { ok: true, notify: result.subscribed };
  } catch {
    return { ok: false, error: NOTIFY_FAILURE, inline: false };
  }
}

/** D-01: 작가 알림 토글. Phase 28 toggleAuthorSubscription을 그대로 재사용하고 쓰기 권한 결과를 보존한다. */
export async function toggleLibraryAuthorNotifyAction(authorId: string): Promise<LibraryNotifyResult> {
  if (typeof authorId !== 'string' || !UUID.test(authorId)) return { ok: false, error: NOTIFY_FAILURE, inline: false };
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: '로그인이 필요해요.', inline: false };
    const result = await toggleAuthorSubscription(supabase, authorId);
    if (!result.ok) {
      if (result.code === 'write_suspended' || result.code === 'write_forbidden') {
        return { ok: false, error: AUTHOR_SUSPENDED_MESSAGE, inline: true };
      }
      return { ok: false, error: NOTIFY_FAILURE, inline: false };
    }
    try {
      revalidatePath(`/author/${authorId}`);
    } catch { /* 클라이언트는 반환값으로 이미 갱신된다. */ }
    return { ok: true, notify: result.notify };
  } catch {
    return { ok: false, error: NOTIFY_FAILURE, inline: false };
  }
}

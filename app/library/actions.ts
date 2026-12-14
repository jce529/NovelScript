'use server';

import { createClient } from '@/lib/supabase/server';
import { setLibraryReadingHidden } from '@/lib/reader/library-reading';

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
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: '로그인이 필요해요.' };
  const result = await setLibraryReadingHidden(supabase, { workId, userId: user.id, hidden });
  if (result.denied) return { ok: false, error: result.denied.error };
  if (result.error || result.updated !== true) return { ok: false, error: failure };
  return { ok: true };
}

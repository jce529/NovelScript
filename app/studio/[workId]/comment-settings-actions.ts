'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { setWorkCommentsEnabled, type SetWorkCommentsEnabledResult } from '@/lib/works/actions';

const SAVE_ERROR = '댓글 허용 설정을 저장하지 못했어요. 다시 시도해 주세요.';

/**
 * 29-07 (CMT-06 / D-14): 작품별 댓글 허용 스위치 서버 액션.
 * ownerId는 클라이언트 입력을 믿지 않고 항상 서버 세션에서 읽는다. 소유권은 이 액션(owner_id 조건)과
 * DB 정책(works_owner_all / works_write_access_update)이 이중으로 확인한다.
 * 반환값은 변경 뒤 DB의 실제 값이라 오래된 낙관 상태를 바로잡는다.
 */
export async function setWorkCommentsEnabledAction(
  workId: string,
  enabled: boolean,
): Promise<SetWorkCommentsEnabledResult> {
  if (typeof workId !== 'string' || !workId.trim() || typeof enabled !== 'boolean') {
    return { ok: false, code: 'invalid_input', error: SAVE_ERROR };
  }

  let supabase: SupabaseClient;
  let sessionUserId: string | undefined;
  try {
    supabase = (await createClient()) as unknown as SupabaseClient;
    const { data, error } = await supabase.auth.getUser();
    sessionUserId = error ? undefined : data?.user?.id;
  } catch {
    return { ok: false, code: 'update_failed', error: SAVE_ERROR };
  }
  if (!sessionUserId) return { ok: false, code: 'unauthenticated', error: SAVE_ERROR };

  const result = await setWorkCommentsEnabled(supabase, {
    ownerId: sessionUserId,
    workId: workId.trim(),
    enabled,
  });

  if (result.ok) {
    const id = workId.trim();
    const revalidate = (path: string, type?: 'page' | 'layout') => {
      try {
        if (type) revalidatePath(path, type);
        else revalidatePath(path);
      } catch {
        // 이미 커밋된 저장은 재검증 오류로 되돌리지 않는다.
      }
    };
    revalidate(`/studio/${id}/settings`);
    revalidate(`/studio/${id}`);
    // 동적 세그먼트 패턴은 type이 필수다(Next revalidatePath 문서). 회차 뷰어는 작품별 패턴으로 무효화한다.
    revalidate('/works/[workId]/chapters/[chapterId]', 'page');
  }
  return result;
}

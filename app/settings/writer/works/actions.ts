'use server';

import { revalidatePath } from 'next/cache';
import { getWriterSettingsViewer } from '@/lib/settings/viewer';

export type SaveWorkDefaultsResult =
  | { ok: true; commentsEnabled: boolean }
  | { ok: false; code: 'invalid_input' | 'update_failed' };

/**
 * 32-06 (D-11): 새 작품 기본값 저장. 현재 항목은 댓글 허용 하나뿐이다.
 * 대상 사용자는 항상 서버 세션에서 읽고, 작가 가드는 허브 공유 가드(getWriterSettingsViewer)를 쓴다.
 * profiles.default_comments_enabled 컬럼만 갱신하며 기존 works.comments_enabled는 건드리지 않는다.
 * 반환값은 변경 뒤 DB의 실제 값이다.
 */
export async function saveDefaultCommentsEnabledAction(enabled: boolean): Promise<SaveWorkDefaultsResult> {
  if (typeof enabled !== 'boolean') return { ok: false, code: 'invalid_input' };

  const { supabase, user } = await getWriterSettingsViewer();
  try {
    const { data, error } = await supabase
      .from('profiles')
      .update({ default_comments_enabled: enabled })
      .eq('id', user.id)
      .select('default_comments_enabled')
      .maybeSingle();
    if (error || !data || typeof data.default_comments_enabled !== 'boolean') {
      return { ok: false, code: 'update_failed' };
    }
    revalidatePath('/settings/writer/works');
    return { ok: true, commentsEnabled: data.default_comments_enabled };
  } catch {
    return { ok: false, code: 'update_failed' };
  }
}

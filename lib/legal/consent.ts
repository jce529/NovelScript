import type { SupabaseClient } from '@supabase/supabase-js';
import { consentPath, isConsentExempt } from '@/lib/legal/routes';

/**
 * 동의 기록에 남기는 문서 버전. 문서 내용을 바꾸면 이 값도 바꾼다.
 * 값이 바뀌면 모든 회원에게 동의 화면이 한 번 더 나온다.
 */
export const TERMS_VERSION = 'draft-2026-12-25';
export const PRIVACY_VERSION = 'draft-2026-12-24';

/**
 * 현재 버전에 동의한 기록이 없으면 true. 조회하지 못하면(0073 미적용, 일시 장애) false를 돌려준다.
 * 기록 장애로 모든 회원의 이용이 막히지 않게 하려는 것이며, 다음 접속 때 다시 확인한다.
 */
export async function needsConsent(supabase: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('terms_consents')
      .select('id')
      .eq('user_id', userId)
      .eq('terms_version', TERMS_VERSION)
      .eq('privacy_version', PRIVACY_VERSION)
      .limit(1);
    return !error && Array.isArray(data) && data.length === 0;
  } catch {
    return false;
  }
}

/** 로그인 직후 이동할 곳. 비밀번호 재설정처럼 로그인 절차가 남은 경로는 막지 않는다. */
export async function pathAfterLogin(supabase: SupabaseClient, userId: string, next: string): Promise<string> {
  if (isConsentExempt(next)) return next;
  return (await needsConsent(supabase, userId)) ? consentPath(next) : next;
}

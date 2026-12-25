import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * 로그인 정보를 싣지 않는 조회 전용 연결. 메타데이터와 사이트맵은 이것만 쓴다.
 * 쿠키를 쓰는 연결은 작가 본인의 비공개 작품까지 읽으므로 제목이 밖으로 나갈 수 있다.
 * `revalidate`(초)를 주면 같은 조회 결과를 그동안 다시 쓴다.
 */
export function createPublicClient(options: { revalidate?: number } = {}): SupabaseClient {
  const { revalidate } = options;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(revalidate === undefined ? {} : {
      global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, next: { revalidate } }) },
    }),
  });
}

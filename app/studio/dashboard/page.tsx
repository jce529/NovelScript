import { redirect } from 'next/navigation';

import { DashboardBoard } from '@/components/studio/dashboard-board';
import { getEconomySummary } from '@/lib/economy/summary';
import { loadDashboardSelection, loadDashboardWorks } from '@/lib/studio/dashboard-data';
import { resolveDashboardSelection } from '@/lib/studio/dashboard-selection';
import { createClient } from '@/lib/supabase/server';

/**
 * 30-07 (HUB-01..03): 작가 대시보드. 로그인·writer 검사는 `app/studio/layout.tsx`가 한다(비writer는
 * `/write/start`). 여기서도 세션 사용자가 없으면 로그인으로 보낸다.
 *
 * 세션(RLS) 클라이언트만 쓴다. 작품 목록(30-04)과 경제 요약(30-02)을 병렬로 읽고, URL `work`/`chapter`는
 * owner-scoped 목록 안에서만 해석한 뒤(T-30-10) 그 id로만 선택 작품 지표를 읽는다.
 */
export default async function StudioDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const [params, worksResult, economy] = await Promise.all([
    searchParams,
    loadDashboardWorks(supabase, { userId: user.id }),
    getEconomySummary(supabase, { userId: user.id, period: 'this_month' }),
  ]);

  const resolved = resolveDashboardSelection({
    worksResult,
    workParam: params.work,
    chapterParam: params.chapter,
  });

  const selection =
    resolved.work && worksResult.status === 'ok'
      ? await loadDashboardSelection(supabase, {
          works: worksResult.works,
          workParam: resolved.work.id,
          chapterParam: resolved.chapter?.id ?? null,
        })
      : null;

  return <DashboardBoard works={worksResult} selection={selection} economy={economy} />;
}

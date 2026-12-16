import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { WorkDefaults } from '@/components/settings/work-defaults';
import { getWriterSettingsViewer } from '@/lib/settings/viewer';

const WORKS_LIMIT = 50;

/** works.serial_status 실제 값('ongoing' | 'completed', 0056)만 매핑한다. 없는 상태는 만들지 않는다. */
const SERIAL_STATUS_LABEL: Record<string, string> = {
  ongoing: '연재 중',
  completed: '완결',
};

interface WorkRow {
  id: string;
  title: string | null;
  serial_status: string | null;
}

/**
 * 32-06 (HUB-09): 작품 기본값 + 내 작품 목록. 작가 가드는 writer 레이아웃(32-02)이 맡고,
 * 여기서는 같은 요청 캐시의 viewer만 읽는다. 셸이 SiteHeader·main·h1을 렌더하므로 h2 카드부터 시작한다.
 */
export default async function WriterWorksSettingsPage() {
  const { supabase, user } = await getWriterSettingsViewer();

  const [profileRes, worksRes] = await Promise.all([
    supabase.from('profiles').select('default_comments_enabled').eq('id', user.id).maybeSingle(),
    supabase
      .from('works')
      .select('id, title, serial_status')
      .eq('owner_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .limit(WORKS_LIMIT + 1),
  ]);

  const defaultEnabled = profileRes.data?.default_comments_enabled !== false;
  const worksFailed = Boolean(worksRes.error);
  const allWorks = (worksRes.data ?? []) as WorkRow[];
  const works = allWorks.slice(0, WORKS_LIMIT);
  const hasMore = allWorks.length > WORKS_LIMIT;

  return (
    <div className="space-y-6">
      <WorkDefaults initialEnabled={defaultEnabled} />

      <section aria-labelledby="my-works-title" id="works" className="rounded-xl border bg-card p-4">
        <h2 id="my-works-title" tabIndex={-1} className="text-base font-semibold leading-[1.2]">
          내 작품
        </h2>

        {worksFailed ? (
          <div role="alert" className="mt-3 space-y-3">
            <p className="text-sm leading-[1.5]">작품 목록을 불러오지 못했어요.</p>
            <Link href="/settings/writer/works" className={`${buttonVariants({ variant: 'outline' })} h-11`}>
              다시 시도
            </Link>
          </div>
        ) : works.length === 0 ? (
          <div className="mt-3 space-y-3">
            <p className="text-base font-semibold leading-[1.5]">아직 작품이 없어요.</p>
            <p className="text-sm leading-[1.5] text-muted-foreground">첫 작품을 만들면 여기에 모여요.</p>
            <Link href="/studio/works/new" className={`${buttonVariants({ variant: 'default' })} h-11`}>
              새 작품 만들기
            </Link>
          </div>
        ) : (
          <>
            <ul className="mt-3 divide-y">
              {works.map((work) => {
                const title = work.title?.trim() || '제목 없음';
                const status = work.serial_status ? SERIAL_STATUS_LABEL[work.serial_status] : undefined;
                return (
                  <li
                    key={work.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="min-w-0 truncate text-base font-semibold leading-[1.5]">{title}</span>
                      {status && (
                        <Badge variant="secondary" className="shrink-0">
                          {status}
                        </Badge>
                      )}
                    </div>
                    <Link
                      href={`/studio/${work.id}/settings`}
                      aria-label={`${title} 작품 설정`}
                      className={`${buttonVariants({ variant: 'outline' })} h-11 w-full shrink-0 sm:w-auto`}
                    >
                      작품 설정
                    </Link>
                  </li>
                );
              })}
            </ul>
            {hasMore && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-sm leading-[1.5] text-muted-foreground">전체 작품은 스튜디오에서 볼 수 있어요.</p>
                <Link href="/studio" className={`${buttonVariants({ variant: 'outline' })} h-11`}>
                  스튜디오로 이동
                </Link>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

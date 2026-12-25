import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { listRankingSnapshot, type RankingListResult } from '@/lib/discovery/ranking-list';
import { formatWorkPriceLabel, listWorkSeries, WORK_LIST_SORT_DESCRIPTIONS } from '@/lib/discovery/work-list';
import { listRecentlyRead } from '@/lib/reader/progress';
import { HorizontalSlider } from '@/components/reader/horizontal-slider';
import { RankBadge } from '@/components/reader/rank-badge';
import { RankingEmpty } from '@/components/reader/ranking-empty';
import { RecentlyReadSection } from '@/components/reader/recently-read-section';
import { SeriesCard } from '@/components/reader/series-card';
import { Separator } from '@/components/ui/separator';
import { SiteHeader } from '@/components/layout/site-header';
import { DEFAULT_RANKING_PARAMS, RANKING_SORT_DESCRIPTIONS } from '@/lib/reader/ranking';
import { publicPageMetadata } from '@/lib/seo/site';

export const metadata: Metadata = publicPageMetadata({ path: '/' });

/** 카드가 바로 보이는 첫 줄만 표지를 먼저 불러온다. */
const FIRST_ROW_PRIORITY_COUNT = 6;

const MORE_LINK_CLASS =
  'inline-flex min-h-11 min-w-11 items-center justify-center text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // /ranking 기본 화면과 같은 스냅샷을 읽는다. 순위를 못 읽어도 홈의 다른 구역은 그린다(null = 오류).
  const [ranking, recentlyRead] = await Promise.all([
    listRankingSnapshot(supabase, DEFAULT_RANKING_PARAMS).catch((): RankingListResult | null => null),
    user ? listRecentlyRead(supabase, { userId: user.id, limit: 10 }) : Promise.resolve([]),
  ]);
  // 순위가 비었을 때만 인기 작품으로 대신한다(2026-12-25 사용자 결정). 이것도 없거나 못 읽으면 순위 없음 안내를 그린다.
  const popular = ranking?.items.length === 0
    ? await listWorkSeries(supabase, { kind: 'all', sub: 'popular' }).then((r) => r.items, () => [])
    : [];
  const showPopular = popular.length > 0;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 py-8">
        <RecentlyReadSection loggedIn={Boolean(user)} items={recentlyRead} />
        <Separator className="mt-8" />
        <section id="weekly-ranking" className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">{showPopular ? '인기 작품' : '주간 랭킹'}</h2>
              {showPopular ? (
                <div className="flex gap-3">
                  <Link href="/series/free?sub=popular" aria-label="무료 인기 작품 더보기" className={MORE_LINK_CLASS}>무료 더보기 ›</Link>
                  <Link href="/series/paid?sub=popular" aria-label="유료 인기 작품 더보기" className={MORE_LINK_CLASS}>유료 더보기 ›</Link>
                </div>
              ) : (
                <Link href="/ranking" aria-label="주간 랭킹 더보기" className={MORE_LINK_CLASS}>더보기 ›</Link>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {showPopular ? WORK_LIST_SORT_DESCRIPTIONS.popular : `${RANKING_SORT_DESCRIPTIONS.overall} 매주 월요일 갱신돼요.`}
            </p>
          </div>

          {ranking === null ? (
            <RankingEmpty variant="error" retryHref="/" />
          ) : showPopular ? (
            <HorizontalSlider label="인기 작품 목록">
              {popular.map((item, index) => (
                <div key={item.id} className="w-40 shrink-0 snap-start sm:w-44">
                  <SeriesCard work={item} priceLabel={formatWorkPriceLabel(item)} priority={index < FIRST_ROW_PRIORITY_COUNT} />
                </div>
              ))}
            </HorizontalSlider>
          ) : ranking.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-secondary px-4 py-8 text-center">
              <RankingEmpty variant="snapshot-missing" />
            </div>
          ) : (
            <HorizontalSlider label="주간 랭킹 목록">
              {ranking.items.map((item, index) => (
                <div key={item.workId} className="w-40 shrink-0 snap-start sm:w-44">
                  <SeriesCard
                    work={{ ...item, id: item.workId }}
                    overlay={<RankBadge rank={item.rank} />}
                    footer={<p className="text-xs text-muted-foreground">{`완독률 ${item.completionPercent}% · 연독률 ${item.retentionPercent}%`}</p>}
                    priority={index < FIRST_ROW_PRIORITY_COUNT}
                  />
                </div>
              ))}
            </HorizontalSlider>
          )}
        </section>

        <section id="rookie-quota" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">루키 쿼터존</h2>
            <Link href="/ranking?sub=rookie" aria-label="루키 쿼터존 더보기" className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">더보기 ›</Link>
          </div>
          <div className="rounded-lg border border-dashed border-border bg-secondary p-6 text-center text-sm text-muted-foreground">
            루키 쿼터존은 준비 중이에요. 곧 새로운 작가들의 작품을 소개할게요.
          </div>
        </section>

        <section id="hall-of-fame" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">명예의 전당</h2>
            <Link href="/ranking?sub=hall" aria-label="명예의 전당 더보기" className="inline-flex min-h-11 min-w-11 items-center justify-center text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">더보기 ›</Link>
          </div>
          <div className="rounded-lg border border-dashed border-border bg-secondary p-6 text-center text-sm text-muted-foreground">
            명예의 전당은 준비 중이에요. 독자 리뷰가 쌓이면 이곳에서 만나볼 수 있어요.
          </div>
        </section>
      </main>
    </>
  );
}

import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/site-header';
import { RankingPage } from '@/components/reader/ranking-page';
import { listRankingSnapshot, type RankingListResult } from '@/lib/discovery/ranking-list';
import { listPopularTags } from '@/lib/discovery/tag-filter';
import { normalizeRankingSearchParams } from '@/lib/reader/ranking';
import { publicPageMetadata } from '@/lib/seo/site';
import { createClient } from '@/lib/supabase/server';

export const metadata: Metadata = publicPageMetadata({
  path: '/ranking',
  title: '랭킹',
  description: '독자가 끝까지, 이어서 읽은 웹소설을 순위로 만나 보세요.',
});

export interface RankingRouteProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function RankingRoute({ searchParams }: RankingRouteProps) {
  // T-23-10: 화이트리스트 정규화 후에만 조회에 사용한다.
  const params = normalizeRankingSearchParams(await searchParams);

  let headerNode: ReactNode = null;
  try {
    headerNode = await SiteHeader();
  } catch {
    headerNode = null;
  }

  let result: RankingListResult | null = null;
  let popularTags: string[] = [];
  let loadError = false;
  if (params.sub !== 'hall') {
    try {
      const supabase = await createClient();
      const popularTagsPromise = listPopularTags(supabase);
      try {
        result = await listRankingSnapshot(supabase, params);
      } finally {
        popularTags = await popularTagsPromise;
      }
    } catch {
      loadError = true;
    }
  }

  return (
    <>
      {headerNode}
      <RankingPage params={params} result={result} popularTags={popularTags} loadError={loadError} />
    </>
  );
}

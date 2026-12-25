import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { createPublicClient } from '@/lib/seo/public-client';
import { getSiteUrl } from '@/lib/seo/site';
import { loadSitemapEntries } from '@/lib/seo/sitemap-data';

/** 조회 결과를 1시간 다시 쓴다. 그 사이 비공개가 된 작품은 주소만 남고 열면 404다. */
const REVALIDATE_SECONDS = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 빌드 중에 DB를 읽지 않는다. DB 장애가 빌드 실패나 빈 사이트맵으로 굳지 않는다.
  await connection();
  const base = getSiteUrl()?.origin ?? 'http://localhost:3000';
  return loadSitemapEntries(createPublicClient({ revalidate: REVALIDATE_SECONDS }), base);
}

import type { Metadata } from 'next';
import {
  SERIES_PAGE_COPY,
  SeriesListContent,
  type SeriesRawSearchParams,
} from '@/app/series/series-list-content';
import { publicPageMetadata } from '@/lib/seo/site';

export const metadata: Metadata = publicPageMetadata({
  path: '/series/free',
  ...SERIES_PAGE_COPY.free,
});

export interface FreeSeriesPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function FreeSeriesPage({
  searchParams,
}: FreeSeriesPageProps) {
  const resolvedSearchParams: SeriesRawSearchParams = await searchParams;
  return SeriesListContent({
    kind: 'free',
    searchParams: resolvedSearchParams,
  });
}

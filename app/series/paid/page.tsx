import type { Metadata } from 'next';
import {
  SERIES_PAGE_COPY,
  SeriesListContent,
  type SeriesRawSearchParams,
} from '@/app/series/series-list-content';
import { publicPageMetadata } from '@/lib/seo/site';

export const metadata: Metadata = publicPageMetadata({
  path: '/series/paid',
  ...SERIES_PAGE_COPY.paid,
});

export interface PaidSeriesPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function PaidSeriesPage({
  searchParams,
}: PaidSeriesPageProps) {
  const resolvedSearchParams: SeriesRawSearchParams = await searchParams;
  return SeriesListContent({
    kind: 'paid',
    searchParams: resolvedSearchParams,
  });
}

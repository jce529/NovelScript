import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { SiteHeader } from '@/components/layout/site-header';
import { SearchResultsView } from '@/components/reader/search-results';
import { parseSearchParams } from '@/lib/search/normalize';
import { loadSearchData } from '@/lib/search/presentation';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const parsed = parseSearchParams(await searchParams);
  if (parsed.mode === 'tag') return { title: parsed.tag ? `#${parsed.tag} 태그 작품 - NovelScript` : '검색 - NovelScript' };
  return { title: parsed.status === 'ok' ? `“${parsed.q}” 검색 결과 - NovelScript` : '검색 - NovelScript' };
}

/**
 * Read-only: this loader never records a search. Logging happens only when the header/page
 * form is submitted (see lib/search/actions), so tab switches and reloads add no rows.
 */
export default async function SearchPage({ searchParams }: Props) {
  const raw = await searchParams;
  const parsed = parseSearchParams(raw);
  const data = await loadSearchData(await createClient(), parsed, raw);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
        <SearchResultsView data={data} />
      </main>
    </>
  );
}

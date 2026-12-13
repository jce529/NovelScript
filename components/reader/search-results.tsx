'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { SearchEntry } from '@/components/reader/search-entry';
import { SearchAuthorRow, SearchTagChip, SearchWorkRow } from '@/components/reader/search-result-rows';
import {
  RANKING_HREF,
  buildSearchHref,
  formatTabCount,
  loadMoreAnnouncement,
  moreHref,
  tabCounts,
  tabLabel,
  type SearchPageData,
} from '@/lib/search/presentation';
import { SEARCH_TABS, type SearchTab } from '@/lib/search/normalize';
import type { SearchCounts, SearchWork } from '@/lib/search/queries';

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const BTN = `inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-medium ${FOCUS_RING}`;
const BTN_PRIMARY = `${BTN} bg-primary text-primary-foreground hover:bg-primary/90`;
const BTN_SECONDARY = `${BTN} border border-border bg-secondary text-foreground hover:bg-muted`;

/** Focuses the first visible search input (desktop header or the mobile page row). */
function focusVisibleSearchInput() {
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="search"]'));
  inputs.find((el) => el.offsetParent !== null)?.focus();
}

function MobileSearchRow({ autoFocus }: { autoFocus?: boolean }) {
  return (
    <div className="md:hidden">
      <SearchEntry panelMode="popover" autoFocus={autoFocus} />
    </div>
  );
}

export function SearchErrorCard({ onRetry, pending }: { onRetry: () => void; pending?: boolean }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-border bg-secondary p-8 text-center">
      <h2 className="text-lg font-semibold">검색 결과를 불러오지 못했어요</h2>
      <p className="text-sm text-muted-foreground">잠시 후 다시 시도해 주세요.</p>
      <button type="button" onClick={onRetry} disabled={pending} className={BTN_PRIMARY}>
        {pending ? '불러오는 중…' : '다시 시도'}
      </button>
    </div>
  );
}

function RefreshErrorCard() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <SearchErrorCard pending={pending} onRetry={() => start(() => router.refresh())} />;
}

function NoResultsCard({ q }: { q: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-border bg-secondary p-8 text-center">
      <Search aria-hidden className="size-8 text-muted-foreground" />
      <h2 className="text-lg font-semibold">“{q}” 검색 결과가 없어요</h2>
      <p className="text-sm">철자를 확인하거나 다른 검색어로 찾아 보세요.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href={RANKING_HREF} className={BTN_PRIMARY}>랭킹 보러 가기</Link>
        <Link href="/search" className={BTN_SECONDARY}>검색어 지우기</Link>
      </div>
    </div>
  );
}

function TabNav({ q, tab, counts }: { q: string; tab: SearchTab; counts: SearchCounts }) {
  const totals = tabCounts(counts);
  return (
    <nav aria-label="검색 결과 구분" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex w-max gap-2">
        {SEARCH_TABS.map((t) => (
          <li key={t}>
            <Link
              href={buildSearchHref({ q, tab: t })}
              scroll={false}
              aria-current={t === tab ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${FOCUS_RING} ${
                t === tab
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-secondary text-foreground hover:bg-muted'
              }`}
            >
              {tabLabel(t, totals[t])}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function SeeMore({ href, label }: { href: string; label: string }) {
  return <Link href={href} className={`${BTN_SECONDARY} self-start`}>{label}</Link>;
}

/** Works list with the cumulative "더보기" button, focus hand-off and aria-live announcement. */
function WorksList({
  works, term, hasMore, nextHref, total,
}: { works: SearchWork[]; term: string; hasMore: boolean; nextHref: string; total: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [announce, setAnnounce] = useState('');
  const pendingFocus = useRef<number | null>(null);

  useEffect(() => {
    const from = pendingFocus.current;
    if (from === null || works.length <= from) return;
    pendingFocus.current = null;
    document.querySelector<HTMLElement>(`[data-work-row-index="${from}"]`)?.focus();
    setAnnounce(loadMoreAnnouncement(works.length - from));
  }, [works.length]);

  const remaining = Math.max(total - works.length, 0);
  return (
    <>
      <ul className="flex flex-col gap-2">
        {works.map((w, i) => <SearchWorkRow key={w.id} work={w} term={term} index={i} />)}
      </ul>
      <div aria-live="polite" className="sr-only">{announce}</div>
      {hasMore && (
        <button
          type="button"
          disabled={pending}
          aria-label={remaining > 0 ? `더보기, 남은 작품 ${formatTabCount(remaining)}개` : '더보기'}
          onClick={() => {
            pendingFocus.current = works.length;
            start(() => router.push(nextHref, { scroll: false }));
          }}
          className={`${BTN_SECONDARY} mx-auto`}
        >
          {pending ? '불러오는 중…' : '더보기'}
        </button>
      )}
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold">{children}</h2>;
}

function Heading({ title, countLine }: { title: string; countLine: string | null }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-lg font-semibold">{title}</h1>
      {countLine && <p aria-live="polite" className="text-xs text-muted-foreground">{countLine}</p>}
    </div>
  );
}

function ShortQuery({ q }: { q: string }) {
  useEffect(() => { focusVisibleSearchInput(); }, [q]);
  return (
    <>
      <MobileSearchRow />
      <p role="status" className="text-sm">검색어는 2글자 이상 입력해 주세요.</p>
    </>
  );
}

export function SearchResultsView({ data }: { data: SearchPageData }) {
  switch (data.kind) {
    case 'empty':
      return (
        <section aria-label="검색어 입력" className="flex flex-col gap-4">
          <SearchEntry panelMode="inline" autoFocus initialSuggestions={data.suggestions} inputClassName="md:hidden" />
        </section>
      );
    case 'too_short':
      return <ShortQuery q={data.q} />;
    case 'invalid_tag':
      return (
        <div className="flex flex-col items-start gap-3">
          <Heading title="태그 작품" countLine={null} />
          <p className="text-sm">사용할 수 없는 태그예요.</p>
          <Link href="/search" className={BTN_SECONDARY}>검색으로 돌아가기</Link>
        </div>
      );
    case 'error':
      return (
        <>
          {data.q !== null && <MobileSearchRow />}
          <RefreshErrorCard />
        </>
      );
    case 'tag':
      return (
        <div className="flex flex-col gap-4">
          <MobileSearchRow />
          <Heading title={`#${data.tag} 태그 작품`} countLine={`작품 ${data.works.length}개${data.hasMore ? ' 이상' : ''}`} />
          {data.works.length === 0 ? (
            <p className="text-sm">이 태그가 붙은 공개 작품이 아직 없어요.</p>
          ) : (
            <WorksList
              key={`tag-${data.tag}`}
              works={data.works} term="" hasMore={data.hasMore}
              nextHref={moreHref({ mode: 'tag', tag: data.tag, page: data.page })}
              total={data.works.length + (data.hasMore ? 1 : 0)}
            />
          )}
        </div>
      );
    case 'no_results':
    case 'tab_empty':
    case 'results': {
      const { q, tab, counts } = data;
      const line = `작품 ${formatTabCount(counts.works)}개 · 태그 ${formatTabCount(counts.tags)}개 · 작가 ${formatTabCount(counts.authors)}명`;
      return (
        <div className="flex flex-col gap-4">
          <MobileSearchRow />
          <Heading title={`“${q}” 검색 결과`} countLine={line} />
          <TabNav q={q} tab={tab} counts={counts} />
          {data.kind === 'no_results' && <NoResultsCard q={q} />}
          {data.kind === 'tab_empty' && (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm">이 탭에는 일치하는 결과가 없어요.</p>
              <Link href={buildSearchHref({ q })} className={BTN_SECONDARY}>전체 결과 보기</Link>
            </div>
          )}
          {data.kind === 'results' && <ResultsBody data={data} />}
        </div>
      );
    }
  }
}

function ResultsBody({ data }: { data: Extract<SearchPageData, { kind: 'results' }> }) {
  const { q, tab, counts, works, tags, authors } = data;
  const all = tab === 'all';
  return (
    <div className="flex flex-col gap-6">
      {works.length > 0 && (
        <section aria-label="작품 결과" className="flex flex-col gap-3">
          {all && <SectionTitle>작품</SectionTitle>}
          <WorksList
            key={`works-${q}-${tab}`}
            works={works} term={q} total={counts.works}
            hasMore={!all && data.hasMoreWorks}
            nextHref={moreHref({ mode: 'query', q, page: data.page })}
          />
          {all && counts.works > works.length && (
            <SeeMore href={buildSearchHref({ q, tab: 'works' })} label="작품 결과 더 보기" />
          )}
        </section>
      )}
      {tags.length > 0 && (
        <section aria-label="태그 결과" className="flex flex-col gap-3">
          {all && <SectionTitle>태그</SectionTitle>}
          <ul className="flex flex-wrap gap-2">
            {tags.map((t) => <SearchTagChip key={t.tag} tag={t} term={q} />)}
          </ul>
          {all && counts.tags > tags.length && (
            <SeeMore href={buildSearchHref({ q, tab: 'tags' })} label="태그 결과 더 보기" />
          )}
        </section>
      )}
      {authors.length > 0 && (
        <section aria-label="작가 결과" className="flex flex-col gap-3">
          {all && <SectionTitle>작가</SectionTitle>}
          <ul className="flex flex-col gap-2">
            {authors.map((a) => <SearchAuthorRow key={a.authorId} author={a} term={q} />)}
          </ul>
          {all && counts.authors > authors.length && (
            <SeeMore href={buildSearchHref({ q, tab: 'authors' })} label="작가 결과 더 보기" />
          )}
        </section>
      )}
    </div>
  );
}

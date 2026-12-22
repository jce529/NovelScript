import type { ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { SiteHeader } from '@/components/layout/site-header';
import { LibraryEmptyState, LibraryErrorCard } from '@/components/reader/library-row';
import { LibraryReadingList } from '@/components/reader/library-reading-list';
import { LibraryFavoritesList, LibrarySortChips } from '@/components/reader/library-favorites-list';
import { LibrarySubscriptionKindChips, LibrarySubscriptionsList } from '@/components/reader/library-subscriptions-list';
import { normalizeSubscriptionKind } from '@/lib/reader/library-subscriptions-href';
import { LibraryOwnedFilterChips, LibraryOwnedList } from '@/components/reader/library-owned-list';
import { buildOwnedLoadMoreHref } from '@/lib/reader/library-owned-href';
import { listLibraryReading, type LibraryReadingPage } from '@/lib/reader/library-reading';
import {
  listLibraryFavorites,
  normalizeFavoriteSort,
  normalizeLibraryPage,
  type FavoriteSort,
  type LibraryFavoritesPage,
} from '@/lib/reader/library-favorites';
import { listLibrarySubscriptions, type LibrarySubscriptions } from '@/lib/reader/library-subscriptions';
import { listLibraryOwned, normalizeOwnedFilter, type LibraryOwnedPage } from '@/lib/reader/library-owned';

export type LibraryRawSearchParams = Record<string, string | string[] | undefined>;
export type LibraryTab = 'reading' | 'favorites' | 'subscriptions' | 'owned';

export interface LibraryTabCopy {
  path: string;
  title: string;
  description: string;
  notice: string;
}

/** UI-SPEC 6절 카피. */
export const LIBRARY_TAB_COPY: Readonly<Record<LibraryTab, LibraryTabCopy>> = {
  reading: {
    path: '/library',
    title: '이어 읽기',
    description: '최근에 읽은 작품을 마지막으로 읽은 위치부터 이어서 볼 수 있어요.',
    notice:
      '최근에 읽은 순서예요. 기록을 삭제해도 읽은 진도와 완독 기록은 유지돼요. 숨겨진 회차는 목록에 볼 수 없음으로만 표시돼요.',
  },
  favorites: {
    path: '/library/favorites',
    title: '선호작',
    description: '하트를 누른 작품이에요. 새 회차가 올라온 작품에는 표시가 붙어요.',
    notice: '새 회차가 올라온 작품에는 표시가 붙어요.',
  },
  subscriptions: {
    path: '/library/subscriptions',
    title: '알림 구독',
    description: '새 회차 알림을 받는 작품과 작가예요. 각각 켜고 끌 수 있어요.',
    notice: '',
  },
  owned: {
    path: '/library/owned',
    title: '소장함',
    description: '소장한 유료 회차를 작품별로 모아 볼 수 있어요.',
    notice: '소장한 회차는 기간 제한 없이 언제든 다시 볼 수 있어요.',
  },
};

function pickFirst(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** 비로그인 `로그인하기`: 현재 내서재 경로와 쿼리를 `?next=`로 보존한다(D-09). */
export function buildLibraryLoginHref(path: string, raw: LibraryRawSearchParams | null | undefined): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (Array.isArray(value)) for (const v of value) params.append(key, v);
    else if (value !== undefined) params.append(key, value);
  }
  const qs = params.toString();
  return `/login?next=${encodeURIComponent(qs ? `${path}?${qs}` : path)}`;
}

/** 더보기 href: 누적 page를 URL에 둔다. 기본 정렬은 생략한다. */
export function buildLibraryLoadMoreHref(tab: LibraryTab, page: number, sort?: FavoriteSort): string {
  const params = new URLSearchParams();
  if (tab === 'favorites' && sort && sort !== 'updated') params.set('sort', sort);
  params.set('page', String(page));
  return `${LIBRARY_TAB_COPY[tab].path}?${params.toString()}`;
}

/** 내서재 공통 페이지 구성(제목 블록 → 컨트롤 줄 → 안내 → 본문). 후속 탭도 재사용한다. */
export function LibraryShell({
  tab,
  controls,
  notice = true,
  children,
}: {
  tab: LibraryTab;
  controls?: ReactNode;
  notice?: boolean;
  children: ReactNode;
}) {
  const copy = LIBRARY_TAB_COPY[tab];
  return (
    <main
      data-slot="library-page"
      data-tab={tab}
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-4 px-4 pt-6 pb-16"
    >
      <header className="flex flex-col gap-1" data-slot="library-header">
        <h1 className="text-lg leading-[1.2] font-semibold text-foreground">{copy.title}</h1>
        <p className="text-sm leading-[1.5] font-normal text-muted-foreground">{copy.description}</p>
      </header>
      {controls}
      {notice ? (
        <p className="text-xs leading-[1.5] font-normal text-muted-foreground" data-slot="library-notice">
          {copy.notice}
        </p>
      ) : null}
      {children}
    </main>
  );
}

/** 서버 렌더 시각(상대 시각 계산용). 렌더 함수 밖에서 호출해 순수성 규칙을 지킨다. */
function currentTimeMs(): number {
  return Date.now();
}

export interface LibraryContentProps {
  tab: LibraryTab;
  searchParams?: LibraryRawSearchParams | Promise<LibraryRawSearchParams>;
  supabase?: SupabaseClient;
  now?: Date | string | number;
}

export async function LibraryContent({ tab, searchParams, supabase: injected, now }: LibraryContentProps) {
  const raw = searchParams ? await searchParams : {};
  const nowMs = now === undefined ? currentTimeMs() : new Date(now).getTime();
  const sort = normalizeFavoriteSort(pickFirst(raw.sort));
  const own = normalizeOwnedFilter(pickFirst(raw.own));
  const kind = normalizeSubscriptionKind(pickFirst(raw.kind));

  let headerNode: ReactNode = null;
  try {
    headerNode = await SiteHeader();
  } catch {
    headerNode = null;
  }

  let userId: string | null = null;
  let loadError = false;
  let reading: LibraryReadingPage | null = null;
  let favorites: LibraryFavoritesPage | null = null;
  let subscriptions: LibrarySubscriptions | null = null;
  let owned: LibraryOwnedPage | null = null;

  try {
    const supabase = injected ?? (await createClient());
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
    if (userId) {
      const page = normalizeLibraryPage(pickFirst(raw.page));
      if (tab === 'reading') reading = await listLibraryReading(supabase, { userId, page });
      else if (tab === 'favorites') favorites = await listLibraryFavorites(supabase, { userId, sort, page });
      else if (tab === 'subscriptions') {
        subscriptions = await listLibrarySubscriptions(supabase, {
          userId,
          workPage: pickFirst(raw.workPage),
          authorPage: pickFirst(raw.authorPage),
        });
      } else owned = await listLibraryOwned(supabase, { userId, own, page, now: new Date(nowMs) });
    }
  } catch {
    loadError = true;
  }

  // 비로그인: 헤더·서브 행은 그대로, 본문만 안내(컨트롤·정렬 칩 숨김, 자동 이동 없음).
  if (!loadError && !userId) {
    return (
      <>
        {headerNode}
        <LibraryShell tab={tab} notice={false}>
          <LibraryEmptyState
            icon="book"
            title="로그인하면 내서재를 쓸 수 있어요"
            description="읽던 작품, 선호작, 소장한 회차를 한곳에서 볼 수 있어요."
            primary={{ label: '로그인하기', href: buildLibraryLoginHref(LIBRARY_TAB_COPY[tab].path, raw) }}
            secondary={{ label: '둘러보기만 할게요', href: '/series/free' }}
          />
        </LibraryShell>
      </>
    );
  }

  const controls =
    tab === 'favorites' && userId ? (
      <LibrarySortChips sort={sort} />
    ) : tab === 'owned' && userId ? (
      <LibraryOwnedFilterChips own={own} />
    ) : tab === 'subscriptions' && subscriptions ? (
      <LibrarySubscriptionKindChips
        kind={kind}
        counts={{ work: subscriptions.works.total, author: subscriptions.authors?.total ?? null }}
      />
    ) : null;

  let body: ReactNode;
  if (loadError) {
    body = <LibraryErrorCard />;
  } else if (tab === 'reading' && reading) {
    body = (
      <LibraryReadingList
        items={reading.items}
        total={reading.total}
        loadMoreHref={reading.hasMore ? buildLibraryLoadMoreHref('reading', reading.page + 1) : null}
        nowMs={nowMs}
      />
    );
  } else if (tab === 'subscriptions' && subscriptions) {
    body = (
      <LibrarySubscriptionsList
        kind={kind}
        works={subscriptions.works}
        authors={subscriptions.authors}
        authorsError={subscriptions.authorsError}
        nowMs={nowMs}
      />
    );
  } else if (tab === 'owned' && owned) {
    body = (
      <LibraryOwnedList
        items={owned.items}
        total={owned.total}
        own={own}
        loadMoreHref={owned.hasMore ? buildOwnedLoadMoreHref(own, owned.page + 1) : null}
      />
    );
  } else if (favorites) {
    body = (
      <LibraryFavoritesList
        items={favorites.items}
        total={favorites.total}
        loadMoreHref={favorites.hasMore ? buildLibraryLoadMoreHref('favorites', favorites.page + 1, sort) : null}
        nowMs={nowMs}
      />
    );
  } else {
    body = <LibraryErrorCard />;
  }

  return (
    <>
      {headerNode}
      <LibraryShell tab={tab} controls={controls} notice={tab !== 'subscriptions'}>
        {body}
      </LibraryShell>
    </>
  );
}

'use client';

import { useRef, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { FavoriteSort, LibraryFavoriteItem } from '@/lib/reader/library-favorites';
import {
  LibraryEmptyState,
  LibraryMoreButton,
  LibraryRow,
  formatRelativeTime,
  useLibraryLoadMore,
} from '@/components/reader/library-row';

export const FAVORITE_SORT_OPTIONS: ReadonlyArray<{ value: FavoriteSort; label: string }> = [
  { value: 'updated', label: '최근 업데이트순' },
  { value: 'added', label: '최근 추가순' },
  { value: 'title', label: '제목순' },
];

const FAVORITES_PATH = '/library/favorites';

/** 기본 정렬(updated)은 URL에서 생략하고 page는 항상 제거한다. */
export function buildFavoritesSortHref(sort: FavoriteSort): string {
  return sort === 'updated' ? FAVORITES_PATH : `${FAVORITES_PATH}?sort=${sort}`;
}

/** 선호작 메타 `{M}화 · {상대 업데이트}`. */
export function buildFavoriteMeta(item: Pick<LibraryFavoriteItem, 'publicChapterCount' | 'lastPublishedAt'>, nowMs: number): string {
  const parts = [`${item.publicChapterCount}화`];
  const rel = formatRelativeTime(item.lastPublishedAt, nowMs);
  if (rel) parts.push(rel === '어제' || rel === '방금' ? `${rel} 업데이트` : rel);
  return parts.join(' · ');
}

export function LibrarySortChips({ sort }: { sort: FavoriteSort }) {
  const router = useRouter();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function select(value: FavoriteSort) {
    if (value === sort) return;
    router.push(buildFavoritesSortHref(value), { scroll: false });
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = FAVORITE_SORT_OPTIONS.length;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    select(FAVORITE_SORT_OPTIONS[next].value);
  }

  return (
    <div role="group" aria-label="정렬" className="flex flex-wrap gap-2" data-slot="library-sort-chips">
      {FAVORITE_SORT_OPTIONS.map((option, index) => {
        const selected = option.value === sort;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            aria-pressed={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => select(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-xs leading-[1.5] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              selected
                ? 'border-foreground bg-foreground text-background'
                : 'border-border bg-secondary text-muted-foreground hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface LibraryFavoritesListProps {
  items: LibraryFavoriteItem[];
  total: number;
  loadMoreHref: string | null;
  nowMs: number;
}

export function LibraryFavoritesList({ items, total, loadMoreHref, nowMs }: LibraryFavoritesListProps) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const { isLoadingMore, appendedCount, loadMore } = useLibraryLoadMore({
    itemIds: items.map((i) => i.workId),
    loadMoreHref,
    listRef,
  });

  return (
    <div className="flex flex-col gap-4" data-slot="library-favorites-list">
      <div aria-live="polite" className="sr-only" data-slot="library-count">{`작품 ${total}개`}</div>
      {appendedCount > 0 ? (
        <div aria-live="polite" className="sr-only" data-slot="library-more-live">
          {`${appendedCount}개 더 불러왔어요`}
        </div>
      ) : null}

      {items.length === 0 ? (
        <LibraryEmptyState
          icon="heart"
          title="선호작이 비어 있어요"
          description="작품 상세에서 하트를 누르면 여기에 모여요."
          primary={{ label: '작품 찾아보기', href: '/series/free' }}
        />
      ) : (
        <>
          <ul ref={listRef} className="flex flex-col gap-2" data-slot="library-list">
            {items.map((item) => (
              <LibraryRow
                key={item.workId}
                rowId={item.workId}
                title={item.title}
                href={`/works/${item.workId}`}
                coverImageUrl={item.coverImageUrl}
                genre={item.genre}
                badges={
                  item.newChapter ? (
                    <Badge className="text-[11px]" data-slot="new-chapter-badge">
                      새 회차
                    </Badge>
                  ) : null
                }
                meta={buildFavoriteMeta(item, nowMs)}
                actions={
                  <Button
                    variant={item.newChapter ? 'default' : 'outline'}
                    className="min-h-11 flex-1 px-4 text-sm font-semibold sm:w-28 sm:flex-none"
                    nativeButton={false}
                    render={<Link href={item.readHref} />}
                  >
                    {item.hasProgress ? '이어 읽기' : '첫 화 읽기'}
                  </Button>
                }
              />
            ))}
          </ul>
          {loadMoreHref ? (
            <LibraryMoreButton tabLabel="선호작" isLoadingMore={isLoadingMore} onClick={loadMore} />
          ) : null}
        </>
      )}
    </div>
  );
}

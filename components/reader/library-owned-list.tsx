'use client';

import { useRef, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { LibraryOwnedItem, OwnedFilter } from '@/lib/reader/library-owned';
import { OWNED_FILTER_OPTIONS, buildOwnedFilterHref } from '@/lib/reader/library-owned-href';
import {
  LibraryEmptyState,
  LibraryMoreButton,
  LibraryRow,
  useLibraryLoadMore,
} from '@/components/reader/library-row';

/** 내서재 소장함(22-06, UI-SPEC 3-4). 필터는 전체·소장중만 노출한다(대여 필터·팝업은 Phase 33). */

/** `{M}화 · 소장중 회차 {K}개`. 공개가 중단된 소장 회차가 있으면 ` · 비공개 {H}개`, 작품째 중단됐으면 화수 대신 `비공개 작품`. */
export function buildOwnedMeta(
  item: Pick<LibraryOwnedItem, 'publicChapterCount' | 'ownedChapterCount'>
    & Partial<Pick<LibraryOwnedItem, 'hiddenChapterCount' | 'workHidden'>>,
): string {
  if (item.workHidden) return `비공개 작품 · 소장중 회차 ${item.ownedChapterCount}개`;
  const hidden = item.hiddenChapterCount ? ` · 비공개 ${item.hiddenChapterCount}개` : '';
  return `${item.publicChapterCount}화 · 소장중 회차 ${item.ownedChapterCount}개${hidden}`;
}

export function LibraryOwnedFilterChips({ own }: { own: OwnedFilter }) {
  const router = useRouter();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function select(value: OwnedFilter) {
    if (value === own) return;
    router.push(buildOwnedFilterHref(value), { scroll: false });
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = OWNED_FILTER_OPTIONS.length;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    select(OWNED_FILTER_OPTIONS[next].value);
  }

  return (
    <div role="group" aria-label="소장 상태" className="flex flex-wrap gap-2" data-slot="library-owned-chips">
      {OWNED_FILTER_OPTIONS.map((option, index) => {
        const selected = option.value === own;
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

export interface LibraryOwnedListProps {
  items: LibraryOwnedItem[];
  total: number;
  own: OwnedFilter;
  loadMoreHref: string | null;
}

export function LibraryOwnedList({ items, total, own, loadMoreHref }: LibraryOwnedListProps) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const { isLoadingMore, appendedCount, loadMore } = useLibraryLoadMore({
    itemIds: items.map((i) => i.workId),
    loadMoreHref,
    listRef,
  });

  return (
    <div className="flex flex-col gap-4" data-slot="library-owned-list">
      <div aria-live="polite" className="sr-only" data-slot="library-count">{`작품 ${total}개`}</div>
      {appendedCount > 0 ? (
        <div aria-live="polite" className="sr-only" data-slot="library-more-live">
          {`${appendedCount}개 더 불러왔어요`}
        </div>
      ) : null}

      {items.length === 0 && own === 'owned' ? (
        <div
          data-slot="library-filter-empty"
          className="flex min-h-[260px] flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-4 py-8 text-center"
        >
          <div className="flex max-w-80 flex-col gap-2">
            <p className="text-lg leading-[1.2] font-semibold text-foreground">소장중인 회차가 없어요</p>
            <p className="text-sm leading-[1.5] font-normal text-muted-foreground">
              전체에서 다른 상태의 회차를 확인해 보세요.
            </p>
          </div>
          <Button
            className="min-h-11 px-4 text-sm font-semibold"
            nativeButton={false}
            data-empty-primary="true"
            render={<Link href={buildOwnedFilterHref('all')} />}
          >
            전체 보기
          </Button>
        </div>
      ) : items.length === 0 ? (
        <LibraryEmptyState
          icon="lock"
          title="소장한 회차가 없어요"
          description="유료 회차를 소장하면 여기서 다시 볼 수 있어요."
          primary={{ label: '유료연재 보러 가기', href: '/series/paid' }}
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
                  item.ownedChapterCount > 0 ? (
                    <Badge variant="outline" className="text-[11px]" data-slot="owned-badge">
                      소장중
                    </Badge>
                  ) : null
                }
                meta={buildOwnedMeta(item)}
                actions={
                  <Button
                    variant="outline"
                    className="min-h-11 flex-1 px-4 text-sm font-semibold sm:w-28 sm:flex-none"
                    nativeButton={false}
                    render={<Link href={item.readHref} />}
                  >
                    읽기
                  </Button>
                }
              />
            ))}
          </ul>
          {loadMoreHref ? (
            <LibraryMoreButton tabLabel="소장함" isLoadingMore={isLoadingMore} onClick={loadMore} />
          ) : null}
        </>
      )}
    </div>
  );
}

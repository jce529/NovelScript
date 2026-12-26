'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { setReadingHiddenAction } from '@/app/library/actions';
import type { LibraryReadingItem } from '@/lib/reader/library-reading';
import {
  LibraryEmptyState,
  LibraryMoreButton,
  LibraryProgressBar,
  LibraryRow,
  formatRelativeTime,
  useLibraryLoadMore,
} from '@/components/reader/library-row';

export const READING_HIDE_TOAST = '이어 읽기 목록에서 숨겼어요';
export const READING_RESTORE_TOAST = '이어 읽기 목록에 다시 넣었어요';
export const READING_HIDE_FAILURE = '숨기지 못했어요. 다시 시도해 주세요.';
export const READING_UNAVAILABLE_REASON = '볼 수 없는 회차예요';

export interface LibraryReadingMetaInput {
  chapterNumber: number | null;
  totalChapters: number | null;
  completed: boolean;
  unavailable: boolean;
  timeLabel: string;
}

/** UI-SPEC 3-1 메타 문구. 순번을 모르면(null) 회차 번호를 표시하지 않는다. */
export function buildReadingMeta(input: LibraryReadingMetaInput): string {
  const { chapterNumber, totalChapters, completed, unavailable, timeLabel } = input;
  const parts: string[] = [];
  if (unavailable) {
    if (chapterNumber !== null) parts.push(`${chapterNumber}화 읽는 중`);
  } else if (completed) {
    parts.push('완독');
    if (totalChapters !== null) parts.push(`총 ${totalChapters}화`);
  } else {
    if (chapterNumber !== null) parts.push(`${chapterNumber}화 읽는 중`);
    if (totalChapters !== null) parts.push(`총 ${totalChapters}화`);
  }
  if (timeLabel) parts.push(timeLabel);
  return parts.join(' · ');
}

export interface LibraryReadingListProps {
  items: LibraryReadingItem[];
  total: number;
  loadMoreHref: string | null;
  /** 서버 렌더 시각(ms). 서버·클라이언트가 같은 값으로 상대 시각을 계산해 hydration 차이를 막는다. */
  nowMs: number;
}

export type FocusRequest = { kind: 'hide' | 'row'; id: string } | { kind: 'empty' } | null;

export interface ReadingHideDeps {
  action: (workId: string, hidden: boolean) => Promise<{ ok: boolean; error?: string }>;
  setHidden: (workId: string, hidden: boolean) => void;
  requestFocus: (request: FocusRequest) => void;
  notify: {
    show: (message: string, options: { duration: number; action: { label: string; onClick: () => void } }) => string | number;
    info: (message: string) => void;
    error: (message: string) => void;
    dismiss: (id: string | number) => void;
  };
}

/** D-06: 낙관적 제거 → 5초 실행 취소 토스트 → 실패 시 복원. 같은 작품의 요청은 순서대로 보낸다. */
export function createReadingHideController(deps: ReadingHideDeps) {
  const inflight = new Map<string, Promise<unknown>>();

  /** 던져진 오류도 실패 결과로 바꿔, 같은 작품의 다음 요청이 막히지 않게 한다. */
  function run(workId: string, hidden: boolean): Promise<{ ok: boolean; error?: string }> {
    const prior = inflight.get(workId) ?? Promise.resolve();
    const task = prior
      .catch(() => undefined)
      .then(() => deps.action(workId, hidden))
      .catch((): { ok: boolean; error?: string } => ({ ok: false }));
    inflight.set(workId, task);
    return task;
  }

  async function undo(workId: string) {
    deps.setHidden(workId, false);
    deps.requestFocus({ kind: 'hide', id: workId });
    const result = await run(workId, false);
    if (!result.ok) {
      deps.setHidden(workId, true);
      deps.notify.error(result.error ?? READING_HIDE_FAILURE);
      return;
    }
    deps.notify.info(READING_RESTORE_TOAST);
  }

  async function hide(workId: string, neighborId: string | null) {
    deps.setHidden(workId, true);
    deps.requestFocus(neighborId ? { kind: 'hide', id: neighborId } : { kind: 'empty' });
    const toastId = deps.notify.show(READING_HIDE_TOAST, {
      duration: 5000,
      action: { label: '실행 취소', onClick: () => void undo(workId) },
    });
    const result = await run(workId, true);
    if (!result.ok) {
      deps.notify.dismiss(toastId);
      deps.setHidden(workId, false);
      deps.requestFocus({ kind: 'hide', id: workId });
      deps.notify.error(result.error ?? READING_HIDE_FAILURE);
    }
  }

  return { hide, undo };
}

export function LibraryReadingList({ items, total, loadMoreHref, nowMs }: LibraryReadingListProps) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [focusRequest, setFocusRequest] = useState<FocusRequest>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const visible = items.filter((item) => !hiddenIds.has(item.workId));
  const { isLoadingMore, appendedCount, loadMore } = useLibraryLoadMore({
    itemIds: items.map((i) => i.workId),
    loadMoreHref,
    listRef,
  });

  useEffect(() => {
    if (!focusRequest) return;
    const root = rootRef.current;
    if (root) {
      let target: HTMLElement | null = null;
      if (focusRequest.kind === 'empty') {
        target = root.querySelector<HTMLElement>('[data-empty-primary]');
      } else {
        const row = Array.from(root.querySelectorAll<HTMLElement>('[data-row-id]')).find(
          (el) => el.dataset.rowId === focusRequest.id,
        );
        target =
          focusRequest.kind === 'hide'
            ? (row?.querySelector<HTMLElement>('[data-hide-button]') ?? row ?? null)
            : (row ?? null);
      }
      target?.focus();
    }
  }, [focusRequest]);

  const controller = useMemo(
    () =>
      createReadingHideController({
        action: setReadingHiddenAction,
        setHidden: (workId, hidden) =>
          setHiddenIds((prev) => {
            const next = new Set(prev);
            if (hidden) next.add(workId);
            else next.delete(workId);
            return next;
          }),
        requestFocus: setFocusRequest,
        notify: {
          show: (message, options) => toast(message, options),
          info: (message) => void toast(message),
          error: (message) => void toast.error(message),
          dismiss: (id) => void toast.dismiss(id),
        },
      }),
    [],
  );

  function hide(item: LibraryReadingItem) {
    const index = visible.findIndex((v) => v.workId === item.workId);
    const neighbor = visible[index + 1] ?? visible[index - 1] ?? null;
    void controller.hide(item.workId, neighbor ? neighbor.workId : null);
  }

  const shownTotal = Math.max(0, total - hiddenIds.size);

  return (
    <div ref={rootRef} className="flex flex-col gap-4" data-slot="library-reading-list">
      <div aria-live="polite" className="sr-only" data-slot="library-count">{`작품 ${shownTotal}개`}</div>
      {appendedCount > 0 ? (
        <div aria-live="polite" className="sr-only" data-slot="library-more-live">
          {`${appendedCount}개 더 불러왔어요`}
        </div>
      ) : null}

      {visible.length === 0 && !loadMoreHref ? (
        <LibraryEmptyState
          icon="book"
          title="아직 읽은 작품이 없어요"
          description="마음에 드는 작품을 찾아 첫 화를 읽어 보세요."
          primary={{ label: '랭킹 보러 가기', href: '/#weekly-ranking' }}
          secondary={{ label: '무료연재 둘러보기', href: '/series/free' }}
        />
      ) : (
        <>
          <ul ref={listRef} className="flex flex-col gap-2" data-slot="library-list">
            {visible.map((item) => {
              const reasonId = `reading-reason-${item.workId}`;
              const meta = buildReadingMeta({
                chapterNumber: item.chapterNumber,
                totalChapters: item.totalChapters,
                completed: item.completed,
                unavailable: item.unavailable,
                timeLabel: formatRelativeTime(item.updatedAt, nowMs),
              });
              return (
                <LibraryRow
                  key={item.workId}
                  rowId={item.workId}
                  title={item.title}
                  href={`/works/${item.workId}`}
                  coverImageUrl={item.coverImageUrl}
                  genre={item.genre}
                  badges={
                    item.unavailable ? (
                      <Badge variant="secondary" className="bg-muted text-[11px] text-muted-foreground">
                        볼 수 없음
                      </Badge>
                    ) : null
                  }
                  meta={meta}
                  note={
                    item.unavailable ? (
                      <span id={reasonId} className="text-[11px] leading-[1.5] font-normal text-muted-foreground">
                        {READING_UNAVAILABLE_REASON}
                      </span>
                    ) : null
                  }
                  progress={
                    !item.unavailable && item.progressPercent !== null ? (
                      <LibraryProgressBar title={item.title} percent={item.progressPercent} />
                    ) : null
                  }
                  actions={
                    <>
                      {item.unavailable || !item.readHref ? (
                        <Button
                          type="button"
                          disabled
                          focusableWhenDisabled
                          aria-disabled="true"
                          aria-describedby={item.unavailable ? reasonId : undefined}
                          className="min-h-11 flex-1 px-4 text-sm font-semibold sm:w-28 sm:flex-none"
                        >
                          이어 읽기
                        </Button>
                      ) : (
                        <Button
                          variant={item.completed ? 'outline' : 'default'}
                          className="min-h-11 flex-1 px-4 text-sm font-semibold sm:w-28 sm:flex-none"
                          nativeButton={false}
                          render={<Link href={item.readHref} />}
                        >
                          {item.completed ? '다시 읽기' : '이어 읽기'}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="min-h-11 flex-1 px-4 text-sm sm:w-28 sm:flex-none"
                        nativeButton={false}
                        render={<Link href={`/works/${item.workId}`} />}
                      >
                        자세히
                      </Button>
                    </>
                  }
                  trailing={
                    <Button
                      type="button"
                      variant="ghost"
                      className="size-11 text-muted-foreground"
                      aria-label={`${item.title} 이어 읽기 목록에서 숨기기`}
                      data-hide-button="true"
                      onClick={() => hide(item)}
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  }
                />
              );
            })}
          </ul>
          {loadMoreHref ? (
            <LibraryMoreButton tabLabel="이어 읽기" isLoadingMore={isLoadingMore} onClick={loadMore} />
          ) : null}
        </>
      )}
    </div>
  );
}

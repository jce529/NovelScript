'use client';

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { SupportText } from '@/components/legal/support-text';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toggleLibraryAuthorNotifyAction, toggleLibraryWorkNotifyAction } from '@/app/library/actions';
import type { LibraryNotifyResult } from '@/app/library/actions';
import type {
  LibraryAuthorSubscriptionItem,
  LibrarySubscriptionSection,
  LibraryWorkSubscriptionItem,
} from '@/lib/reader/library-subscriptions';
import {
  LibraryEmptyState,
  LibraryMoreButton,
  LibraryRow,
  formatRelativeTime,
  useLibraryLoadMore,
} from '@/components/reader/library-row';
import {
  SUBSCRIPTION_KIND_OPTIONS,
  buildSubscriptionKindHref,
  buildSubscriptionsLoadMoreHref,
  type SubscriptionKind,
} from '@/lib/reader/library-subscriptions-href';

export { buildSubscriptionsLoadMoreHref };

/**
 * 내서재 알림 구독 탭(22-06, UI-SPEC 3-3). 꺼도 행은 남는다(D-01·D-02).
 * 2026-12-22: 작품 알림·작가 알림을 한 화면에 쌓지 않고 `작품`/`작가` 칩으로 나눠 하나씩 보인다.
 */

export const WORK_NOTIFY_ON_TOAST = '새 회차 알림을 켰어요.';
export const WORK_NOTIFY_OFF_TOAST = '새 회차 알림을 껐어요.';
export const AUTHOR_NOTIFY_ON_TOAST = '작가 알림을 켰어요.';
export const AUTHOR_NOTIFY_OFF_TOAST = '작가 알림을 껐어요.';
export const NOTIFY_STATE_ON = '알림 켜짐';
export const NOTIFY_STATE_OFF = '알림 꺼짐';
export const WORK_SECTION_GUIDE = '알림을 끄면 새 회차가 올라와도 알려드리지 않아요. 선호작과 알림 구독은 따로 관리돼요.';
export const AUTHOR_SECTION_GUIDE =
  '작가 알림을 켜 두면 그 작가의 새 작품과 새 회차를 알려드려요. 작가 페이지에서 구독하면 이곳에 나타나요. 끄면 알림만 멈추고 목록에는 남아요.';
export const AUTHOR_MISSING_META = '작가 페이지가 없어요';
const SWITCH_FAILURE = '알림 설정을 바꾸지 못했어요. 다시 시도해 주세요.';

/** 작품 알림 메타: 완결은 `완결 · 알림 받을 회차 없음`, 아니면 `최근 회차 {M}화 · {상대 시각}`. */
export function buildWorkNotifyMeta(
  item: Pick<LibraryWorkSubscriptionItem, 'completed' | 'publicChapterCount' | 'lastPublishedAt'>,
  nowMs: number,
): string {
  if (item.completed) return '완결 · 알림 받을 회차 없음';
  const parts = [`최근 회차 ${item.publicChapterCount}화`];
  const rel = formatRelativeTime(item.lastPublishedAt, nowMs);
  if (rel) parts.push(rel);
  return parts.join(' · ');
}

export interface NotifyToggleDeps {
  current: boolean;
  action: () => Promise<LibraryNotifyResult>;
  setNotify: (value: boolean) => void;
  setPending: (value: boolean) => void;
  setAlert: (message: string | null) => void;
  toast: { success: (message: string) => void; error: (message: string) => void };
  copy: { on: string; off: string };
}

/** 낙관적 전환 → 서버 액션 → 실패 시 롤백. 정지 계정은 인라인 alert, 그 외 실패는 토스트. */
export async function runNotifyToggle(deps: NotifyToggleDeps): Promise<boolean> {
  const { current } = deps;
  deps.setAlert(null);
  deps.setPending(true);
  deps.setNotify(!current);
  let result: LibraryNotifyResult;
  try {
    result = await deps.action();
  } catch {
    result = { ok: false, error: SWITCH_FAILURE, inline: false };
  }
  deps.setPending(false);
  if (result.ok) {
    deps.setNotify(result.notify);
    deps.toast.success(result.notify ? deps.copy.on : deps.copy.off);
    return true;
  }
  deps.setNotify(current);
  if (result.inline) deps.setAlert(result.error);
  else deps.toast.error(SWITCH_FAILURE);
  return false;
}

/** 스위치 + 상태 텍스트(스위치 왼쪽) + 정지 계정 인라인 alert 상태를 묶는 훅. */
function useNotifySwitch(initial: boolean, action: () => Promise<LibraryNotifyResult>, copy: { on: string; off: string }) {
  const [notify, setNotify] = useState(initial);
  const [pending, setPending] = useState(false);
  const [alertMessage, setAlert] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function toggle() {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await runNotifyToggle({
        current: notify,
        action,
        setNotify,
        setPending,
        setAlert,
        toast: { success: (m) => void toast.success(m), error: (m) => void toast.error(m) },
        copy,
      });
    } finally {
      inFlight.current = false;
    }
  }

  return { notify, pending, alertMessage, toggle };
}

function NotifyControl({
  label,
  notify,
  pending,
  onToggle,
}: {
  label: string;
  notify: boolean;
  pending: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-2" data-slot="notify-control">
      <span className="text-xs leading-[1.5] font-normal text-muted-foreground" data-slot="notify-state">
        {notify ? NOTIFY_STATE_ON : NOTIFY_STATE_OFF}
      </span>
      <Switch aria-label={label} checked={notify} disabled={pending} onCheckedChange={() => onToggle()} />
    </div>
  );
}

function InlineAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-border px-2 py-1 text-xs leading-[1.5] font-normal text-foreground"
      data-slot="notify-alert"
    >
      <SupportText>{message}</SupportText>
    </p>
  );
}

function WorkNotifyRow({ item, nowMs }: { item: LibraryWorkSubscriptionItem; nowMs: number }) {
  const { notify, pending, alertMessage, toggle } = useNotifySwitch(
    item.notify,
    () => toggleLibraryWorkNotifyAction(item.workId),
    { on: WORK_NOTIFY_ON_TOAST, off: WORK_NOTIFY_OFF_TOAST },
  );
  return (
    <LibraryRow
      rowId={item.workId}
      title={item.title}
      href={`/works/${item.workId}`}
      coverImageUrl={item.coverImageUrl}
      genre={item.genre}
      badges={
        item.completed ? (
          <Badge variant="outline" className="text-[11px]">
            완결
          </Badge>
        ) : null
      }
      meta={buildWorkNotifyMeta(item, nowMs)}
      note={<InlineAlert message={alertMessage} />}
      actions={
        <NotifyControl label={`${item.title} 새 회차 알림`} notify={notify} pending={pending} onToggle={() => void toggle()} />
      }
    />
  );
}

function AuthorNotifyRow({ item }: { item: LibraryAuthorSubscriptionItem }) {
  const { notify, pending, alertMessage, toggle } = useNotifySwitch(
    item.notify,
    () => toggleLibraryAuthorNotifyAction(item.authorId),
    { on: AUTHOR_NOTIFY_ON_TOAST, off: AUTHOR_NOTIFY_OFF_TOAST },
  );
  const initial = Array.from(item.penName)[0] ?? '작';
  return (
    <li
      data-slot="library-row"
      data-row-id={item.authorId}
      tabIndex={-1}
      className="relative flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <div className="order-1 flex min-w-0 flex-1 items-center gap-4">
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-primary to-accent text-sm font-semibold text-primary-foreground"
        >
          {initial}
        </span>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <h3 className="min-w-0 text-sm leading-[1.2] font-semibold text-foreground">
            {item.linkable ? (
              <Link
                href={`/author/${item.authorId}`}
                data-slot="library-row-link"
                className='block truncate rounded-sm after:absolute after:inset-0 after:content-[""] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
              >
                {item.penName}
              </Link>
            ) : (
              <span className="block truncate">{item.penName}</span>
            )}
          </h3>
          <p className="text-xs leading-[1.5] font-normal text-muted-foreground">
            {item.linkable ? item.metaLabel : AUTHOR_MISSING_META}
          </p>
          <InlineAlert message={alertMessage} />
        </div>
      </div>
      <div className="relative z-10 order-2 w-full sm:w-auto">
        <NotifyControl label={`${item.penName} 작가 알림`} notify={notify} pending={pending} onToggle={() => void toggle()} />
      </div>
    </li>
  );
}

/** `작품 N` / `작가 N` 칩. 소장함 필터 칩과 같은 모양·키보드 동작. */
export function LibrarySubscriptionKindChips({
  kind,
  counts,
}: {
  kind: SubscriptionKind;
  counts: { work: number; author: number | null };
}) {
  const router = useRouter();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function select(value: SubscriptionKind) {
    if (value === kind) return;
    router.push(buildSubscriptionKindHref(value), { scroll: false });
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = SUBSCRIPTION_KIND_OPTIONS.length;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    select(SUBSCRIPTION_KIND_OPTIONS[next].value);
  }

  return (
    <div role="group" aria-label="구독 종류" className="flex flex-wrap gap-2" data-slot="library-subscription-chips">
      {SUBSCRIPTION_KIND_OPTIONS.map((option, index) => {
        const selected = option.value === kind;
        const n = counts[option.value];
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
            className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border px-4 text-xs leading-[1.5] font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
              selected
                ? 'border-foreground bg-foreground text-background'
                : 'border-border bg-secondary text-muted-foreground hover:text-foreground'
            }`}
          >
            {option.label}
            {n !== null ? <span className="tabular-nums">{n}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function SectionBlock({
  id,
  title,
  guide,
  emptyLine,
  count,
  children,
}: {
  id: string;
  title: string;
  guide: string;
  emptyLine: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3" data-slot="subscriptions-section">
      <h2 id={id} className="text-sm leading-[1.2] font-semibold text-foreground">
        {title}
      </h2>
      {count === 0 ? (
        <p className="text-xs leading-[1.5] font-normal text-muted-foreground" data-slot="section-empty">
          {emptyLine}
        </p>
      ) : (
        children
      )}
      <p className="text-xs leading-[1.5] font-normal text-muted-foreground">{guide}</p>
    </section>
  );
}

function WorkSection({
  section,
  loadMoreHref,
  nowMs,
}: {
  section: LibrarySubscriptionSection<LibraryWorkSubscriptionItem>;
  loadMoreHref: string | null;
  nowMs: number;
}) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const { isLoadingMore, appendedCount, loadMore } = useLibraryLoadMore({
    itemIds: section.items.map((i) => i.workId),
    loadMoreHref,
    listRef,
  });
  return (
    <SectionBlock id="subscriptions-work-heading" title="작품 알림" guide={WORK_SECTION_GUIDE} emptyLine="구독 중인 작품이 없어요" count={section.items.length}>
      <ul ref={listRef} className="flex flex-col gap-2" data-slot="library-list">
        {section.items.map((item) => (
          <WorkNotifyRow key={item.workId} item={item} nowMs={nowMs} />
        ))}
      </ul>
      {appendedCount > 0 ? (
        <div aria-live="polite" className="sr-only">{`${appendedCount}개 더 불러왔어요`}</div>
      ) : null}
      {loadMoreHref ? <LibraryMoreButton tabLabel="작품 알림" isLoadingMore={isLoadingMore} onClick={loadMore} /> : null}
    </SectionBlock>
  );
}

function AuthorSection({
  section,
  error,
  loadMoreHref,
}: {
  section: LibrarySubscriptionSection<LibraryAuthorSubscriptionItem> | null;
  error: string | null;
  loadMoreHref: string | null;
}) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const items = section?.items ?? [];
  const { isLoadingMore, appendedCount, loadMore } = useLibraryLoadMore({
    itemIds: items.map((i) => i.authorId),
    loadMoreHref,
    listRef,
  });
  if (!section) {
    return (
      <section aria-labelledby="subscriptions-author-heading" className="flex flex-col gap-3" data-slot="subscriptions-section">
        <h2 id="subscriptions-author-heading" className="text-sm leading-[1.2] font-semibold text-foreground">
          작가 알림
        </h2>
        <p role="alert" className="text-xs leading-[1.5] font-normal text-muted-foreground" data-slot="section-error">
          {error ?? '작가 알림을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'}
        </p>
      </section>
    );
  }
  return (
    <SectionBlock id="subscriptions-author-heading" title="작가 알림" guide={AUTHOR_SECTION_GUIDE} emptyLine="구독 중인 작가가 없어요" count={items.length}>
      <ul ref={listRef} className="flex flex-col gap-2" data-slot="library-list">
        {items.map((item) => (
          <AuthorNotifyRow key={item.authorId} item={item} />
        ))}
      </ul>
      {appendedCount > 0 ? (
        <div aria-live="polite" className="sr-only">{`${appendedCount}개 더 불러왔어요`}</div>
      ) : null}
      {loadMoreHref ? <LibraryMoreButton tabLabel="작가 알림" isLoadingMore={isLoadingMore} onClick={loadMore} /> : null}
    </SectionBlock>
  );
}

export interface LibrarySubscriptionsListProps {
  kind?: SubscriptionKind;
  works: LibrarySubscriptionSection<LibraryWorkSubscriptionItem>;
  authors: LibrarySubscriptionSection<LibraryAuthorSubscriptionItem> | null;
  authorsError: string | null;
  nowMs: number;
}

export function LibrarySubscriptionsList({ kind = 'work', works, authors, authorsError, nowMs }: LibrarySubscriptionsListProps) {
  if (kind === 'author') {
    // 작가 조회 실패(authors=null)는 빈 상태로 보지 않는다: 오류 안내를 보인다.
    if (authors !== null && authors.total === 0) {
      return (
        <div className="flex flex-col gap-4" data-slot="library-subscriptions-list" data-kind="author">
          <div aria-live="polite" className="sr-only" data-slot="library-count">작가 0명</div>
          <LibraryEmptyState
            icon="bell"
            title="구독 중인 작가가 없어요"
            description="작가 페이지에서 알림을 받으면 이곳에 모여요."
            primary={{ label: '작품 찾아보기', href: '/series/free' }}
          />
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-8" data-slot="library-subscriptions-list" data-kind="author">
        <div aria-live="polite" className="sr-only" data-slot="library-count">{`작가 ${authors?.total ?? 0}명`}</div>
        <AuthorSection
          section={authors}
          error={authorsError}
          loadMoreHref={authors?.hasMore ? buildSubscriptionsLoadMoreHref('author', authors.page + 1) : null}
        />
      </div>
    );
  }
  if (works.total === 0) {
    return (
      <div className="flex flex-col gap-4" data-slot="library-subscriptions-list" data-kind="work">
        <div aria-live="polite" className="sr-only" data-slot="library-count">작품 0개</div>
        <LibraryEmptyState
          icon="bell"
          title="구독 중인 작품이 없어요"
          description="알림을 켜 두면 새 회차가 올라올 때 알려드려요."
          primary={{ label: '작품 찾아보기', href: '/series/free' }}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-8" data-slot="library-subscriptions-list" data-kind="work">
      <div aria-live="polite" className="sr-only" data-slot="library-count">{`작품 ${works.total}개`}</div>
      <WorkSection
        section={works}
        loadMoreHref={works.hasMore ? buildSubscriptionsLoadMoreHref('work', works.page + 1) : null}
        nowMs={nowMs}
      />
    </div>
  );
}

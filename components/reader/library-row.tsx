'use client';

import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Bell, Heart, Lock, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { BUTTON_ROW } from '@/components/ui/button-row';

/** 내서재 공통 행·빈 상태·오류·더보기 조각(22-05, UI-SPEC 3·4·5절). */

const DAY_MS = 24 * 60 * 60 * 1000;

/** 상대 시각: 방금·n분 전·n시간 전·어제·n일 전, 7일 초과는 YYYY.MM.DD(KST). 서버·클라이언트가 같은 now로 계산한다. */
export function formatRelativeTime(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = nowMs - t;
  if (diff < 60_000) return '방금';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)}분 전`;
  if (diff < DAY_MS) return `${Math.floor(diff / (60 * 60_000))}시간 전`;
  const days = Math.floor(diff / DAY_MS);
  if (days === 1) return '어제';
  if (days <= 7) return `${days}일 전`;
  const kst = new Date(t + 9 * 60 * 60_000);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(kst.getUTCDate()).padStart(2, '0');
  return `${kst.getUTCFullYear()}.${mm}.${dd}`;
}

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function LibraryProgressBar({ title, percent }: { title: string; percent: number }) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      role="progressbar"
      aria-label={`${title} 진도`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${value}%` }} />
    </div>
  );
}

export interface LibraryRowProps {
  rowId: string;
  title: string;
  /** 제목·표지가 가는 작품 상세 경로. 제목 Link 하나가 행 전체 히트 영역을 대표해 탭 정지가 1개다. */
  href: string;
  coverImageUrl: string | null;
  /** 제목 오른쪽 인라인 배지. */
  badges?: ReactNode;
  meta?: ReactNode;
  /** 메타 아래 보조 줄(비활성 이유 등). */
  note?: ReactNode;
  progress?: ReactNode;
  /** 행 동작 버튼 줄(오른쪽, 모바일에서는 아래 줄 전체 폭). */
  actions?: ReactNode;
  /** 오른쪽 끝 아이콘 컨트롤(X). */
  trailing?: ReactNode;
}

export function LibraryRow({
  rowId,
  title,
  href,
  coverImageUrl,
  badges,
  meta,
  note,
  progress,
  actions,
  trailing,
}: LibraryRowProps) {
  return (
    <li
      data-slot="library-row"
      data-row-id={rowId}
      tabIndex={-1}
      className={cn(
        'relative flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4',
        FOCUS_RING,
      )}
    >
      <div className="order-1 flex min-w-0 flex-1 gap-4">
        <div className="aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-lg bg-muted">
          {coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverImageUrl} alt={`${title} 표지`} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[11px] leading-[1.5] font-normal text-muted-foreground">
              표지 없음
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="min-w-0 text-sm leading-[1.2] font-semibold text-foreground">
              <Link
                href={href}
                data-slot="library-row-link"
                className={cn(
                  'block truncate rounded-sm after:absolute after:inset-0 after:content-[""]',
                  FOCUS_RING,
                )}
              >
                {title}
              </Link>
            </h3>
            {badges}
          </div>
          {meta ? <p className="text-xs leading-[1.5] font-normal text-muted-foreground">{meta}</p> : null}
          {note}
          {progress}
        </div>
      </div>
      {trailing ? <div className="relative z-10 order-2 shrink-0 sm:order-3">{trailing}</div> : null}
      {actions ? (
        <div className="relative z-10 order-3 flex w-full gap-2 sm:order-2 sm:w-auto">{actions}</div>
      ) : null}
    </li>
  );
}

const ICONS = { book: BookOpen, heart: Heart, bell: Bell, lock: Lock } as const;
export type LibraryEmptyIcon = keyof typeof ICONS;

export interface LibraryEmptyAction {
  label: string;
  href: string;
}

export interface LibraryEmptyStateProps {
  icon: LibraryEmptyIcon;
  title: string;
  description: string;
  primary: LibraryEmptyAction;
  secondary?: LibraryEmptyAction;
}

export function LibraryEmptyState({ icon, title, description, primary, secondary }: LibraryEmptyStateProps) {
  const Icon = ICONS[icon];
  return (
    <div
      data-slot="library-empty"
      className="flex min-h-[260px] flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-4 py-8 text-center"
    >
      <span className="flex size-[52px] items-center justify-center rounded-full bg-muted text-muted-foreground" aria-hidden>
        <Icon className="size-6" />
      </span>
      <div className="flex max-w-80 flex-col gap-2">
        <p className="text-lg leading-[1.2] font-semibold text-foreground">{title}</p>
        <p className="text-sm leading-[1.5] font-normal text-muted-foreground">{description}</p>
      </div>
      <div className={BUTTON_ROW}>
        <Button
          className="min-h-11 px-4 text-sm font-semibold"
          nativeButton={false}
          data-empty-primary="true"
          render={<Link href={primary.href} />}
        >
          {primary.label}
        </Button>
        {secondary ? (
          <Button
            className="min-h-11 px-4 text-sm"
            variant="outline"
            nativeButton={false}
            render={<Link href={secondary.href} />}
          >
            {secondary.label}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function LibraryErrorCard() {
  const router = useRouter();
  return (
    <div
      role="alert"
      data-slot="library-error"
      className="flex min-h-[260px] flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-4 py-8 text-center"
    >
      <TriangleAlert className="size-6 text-muted-foreground" aria-hidden />
      <div className="flex max-w-80 flex-col gap-2">
        <p className="text-lg leading-[1.2] font-semibold text-foreground">불러오지 못했어요</p>
        <p className="text-sm leading-[1.5] font-normal text-muted-foreground">
          연결 상태를 확인한 뒤 다시 시도해 주세요.
        </p>
      </div>
      <Button className="min-h-11 px-4 text-sm font-semibold" onClick={() => router.refresh()}>
        다시 시도
      </Button>
    </div>
  );
}

/** 더보기: URL page 누적(router.push scroll:false), 클릭 중 불러오는 중…, 새 첫 행 포커스, 완료 aria-live. */
export function useLibraryLoadMore({
  itemIds,
  loadMoreHref,
  listRef,
}: {
  itemIds: readonly string[];
  loadMoreHref: string | null;
  listRef: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const shown = itemIds.length;
  const [base, setBase] = useState<{ fromShown: number; targetHref: string } | null>(null);

  const isLoadingMore = base !== null && shown <= base.fromShown && loadMoreHref === base.targetHref;
  const appendedCount = base !== null && shown > base.fromShown ? shown - base.fromShown : 0;
  const focusId = base !== null && shown > base.fromShown ? itemIds[base.fromShown] : null;

  useEffect(() => {
    if (!focusId) return;
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-row-id]');
    if (!rows) return;
    for (const row of rows) {
      if (row.dataset.rowId === focusId) {
        row.focus();
        return;
      }
    }
  }, [focusId, listRef]);

  function loadMore() {
    if (!loadMoreHref || isLoadingMore) return;
    setBase({ fromShown: shown, targetHref: loadMoreHref });
    router.push(loadMoreHref, { scroll: false });
  }

  return { isLoadingMore, appendedCount, loadMore };
}

export function LibraryMoreButton({
  tabLabel,
  isLoadingMore,
  onClick,
}: {
  tabLabel: string;
  isLoadingMore: boolean;
  onClick: () => void;
}) {
  return (
    <div className="flex justify-center">
      <Button
        type="button"
        variant="outline"
        className="min-h-11 min-w-11 px-4 text-sm font-semibold"
        aria-label={`${tabLabel} 더 보기`}
        disabled={isLoadingMore}
        onClick={onClick}
        data-slot="library-load-more"
      >
        {isLoadingMore ? '불러오는 중…' : '더보기'}
      </Button>
    </div>
  );
}

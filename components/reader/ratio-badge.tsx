import { cn } from '@/lib/utils';

export interface RatioBadgeProps {
  /** 0~100 정수 백분율. null이면 렌더하지 않는다(표본 부족 방어). */
  percent: number | null | undefined;
  className?: string;
}

/**
 * 연독률 pill (UI-SPEC §4, FLAG 2).
 * 모바일 3열(표지 약 109px)에서는 `N%`만 보이고 `연독률`은 sr-only,
 * 데스크톱(sm:)에서는 `연독률 N%`를 보여 RankBadge와 겹치지 않게 한다.
 */
export function RatioBadge({ percent, className }: RatioBadgeProps) {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) {
    return null;
  }
  const value = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <span
      data-slot="ratio-badge"
      className={cn(
        'inline-flex items-center rounded-full bg-foreground px-2 py-0.5 text-[11px] leading-[1.2] font-semibold text-background tabular-nums',
        className,
      )}
    >
      <span data-slot="ratio-badge-label-desktop" aria-hidden="true" className="hidden sm:inline">
        {'연독률\u00A0'}
      </span>
      <span data-slot="ratio-badge-label-sr" className="sr-only sm:hidden">
        {'연독률 '}
      </span>
      <span>{`${value}%`}</span>
    </span>
  );
}

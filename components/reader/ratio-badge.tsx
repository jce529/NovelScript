import { cn } from '@/lib/utils';

export interface RatioBadgeProps {
  /** 0~100 정수 백분율. null이면 렌더하지 않는다(표본 부족 방어). */
  percent: number | null | undefined;
  className?: string;
}

/**
 * 연독률 pill (UI-SPEC §4, FLAG 2).
 * 접근성 텍스트는 모든 브레이크포인트에서 `연독률 N%`(sr-only 한 개).
 * 시각 표현은 모바일 3열(표지 약 109px)에서 `N%`, 데스크톱(sm:)에서 `연독률 N%`이며 aria-hidden이다.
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
      <span data-slot="ratio-badge-sr" className="sr-only">
        {`연독률 ${value}%`}
      </span>
      <span data-slot="ratio-badge-label-desktop" aria-hidden="true" className="hidden sm:inline">
        {'연독률 '}
      </span>
      <span data-slot="ratio-badge-value" aria-hidden="true">{`${value}%`}</span>
    </span>
  );
}

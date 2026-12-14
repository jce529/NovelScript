import { cn } from '@/lib/utils';

export interface RankBadgeProps {
  rank: number;
  className?: string;
}

/**
 * 순위 숫자 overlay (UI-SPEC §4, FLAG 1·3).
 * 모바일 24px / 데스크톱 32px, 100위까지 가변 너비, 불투명 배경으로 표지 위 4.5:1 이상.
 * 1~3위도 색 강조 없이 같은 스타일(accent 예약).
 */
export function RankBadge({ rank, className }: RankBadgeProps) {
  return (
    <span
      data-slot="rank-badge"
      data-rank={rank}
      className={cn(
        'inline-flex h-6 min-w-6 items-center justify-center rounded-br-lg bg-foreground px-1 text-xs leading-none font-semibold text-background tabular-nums sm:h-8 sm:min-w-8 sm:px-2 sm:text-sm',
        className,
      )}
    >
      <span aria-hidden="true">{rank}</span>
      <span className="sr-only">{`${rank}위`}</span>
    </span>
  );
}

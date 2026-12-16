'use client';

/**
 * 31-03 (UI-SPEC 정산 "일별 크레딧"): single-series daily credit bars, CSS only. Self-contained on purpose
 * (no import from the economy chart component) but keeps the same keyboard / aria contract:
 * roving tabindex over day buttons (←/→ previous/next, Home/End first/last), always-visible `aria-live`
 * detail line `{M}월 {D}일 · 크레딧 +{n}`, `sr-only` summary before the bars. No legend (one series).
 * A day whose net credit is negative (refund deductions) draws a short destructive mark at the base.
 */

import { useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import { formatKstDayLabel } from '@/lib/economy/period';
import { FOCUS_RING, formatSigned } from '@/components/studio/economy-ui';

export type EarningsBarDay = { day: string; credit: number };

export function EarningsBars({ days }: { days: readonly EarningsBarDay[] }) {
  const [selected, setSelected] = useState(days.length - 1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const max = Math.max(0, ...days.map((d) => d.credit));
  const total = days.reduce((sum, d) => sum + d.credit, 0);
  const allZero = days.every((d) => d.credit === 0);
  const peakIndex = days.reduce((best, d, i) => (d.credit > days[best].credit ? i : best), 0);
  const index = Math.min(Math.max(selected, 0), days.length - 1);
  const current = days[index];

  const select = (i: number) => {
    const next = Math.min(Math.max(i, 0), days.length - 1);
    setSelected(next);
    refs.current[next]?.focus();
  };

  if (days.length === 0 || allZero) {
    return (
      <p className="flex h-40 items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground md:h-[200px]">
        이 기간에는 표시할 데이터가 없어요
      </p>
    );
  }

  return (
    <div>
      <p className="sr-only">
        {`기간 합계 ${formatSigned(total)}토큰, 가장 많이 쌓인 날 ${formatKstDayLabel(days[peakIndex].day)} ${formatSigned(days[peakIndex].credit)}토큰`}
      </p>
      <div
        role="group"
        aria-label="일별 크레딧, 막대를 선택하면 그날의 상세가 아래에 표시됩니다"
        className="flex h-40 items-end gap-1 md:h-[200px]"
      >
        {days.map((d, i) => {
          const isSelected = i === index;
          return (
            <button
              key={d.day}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              aria-label={`${formatKstDayLabel(d.day)}, 크레딧 ${formatSigned(d.credit, true)}토큰`}
              aria-pressed={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => select(i)}
              onKeyDown={(event) => {
                const keys: Record<string, number> = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: days.length - 1 };
                if (event.key in keys) {
                  event.preventDefault();
                  select(keys[event.key]);
                }
              }}
              className={cn(
                'relative flex h-full min-w-0 flex-1 flex-col-reverse items-stretch rounded-sm',
                isSelected && 'bg-muted before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-primary',
                FOCUS_RING,
              )}
            >
              {d.credit > 0 && max > 0 ? (
                <span aria-hidden="true" className="block w-full rounded-t-sm bg-primary" style={{ height: `${(d.credit / max) * 100}%` }} />
              ) : (
                <span aria-hidden="true" className={cn('h-0.5', d.credit < 0 ? 'h-1 bg-destructive' : 'bg-border')} />
              )}
            </button>
          );
        })}
      </div>
      <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{formatKstDayLabel(days[0].day)}</span>
        <span>{formatKstDayLabel(days[days.length - 1].day)}</span>
      </div>
      <p aria-live="polite" className="mt-3 min-h-11 rounded-lg bg-muted px-3 py-2 text-sm tabular-nums">
        {current ? `${formatKstDayLabel(current.day)} · 크레딧 ${formatSigned(current.credit, true)}` : ''}
      </p>
    </div>
  );
}

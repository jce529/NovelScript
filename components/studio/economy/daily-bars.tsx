'use client';

/**
 * 31-02 (UI-SPEC "일별 막대 차트 계약"): stacked daily spend bars, CSS only (no chart library).
 *
 * - Series come from SPEND_SERIES (AI 코워커 대화 → 회차 구매, bottom to top). Legend chips toggle a series
 *   (`aria-pressed`), the chart height stays.
 * - Each day is a `button` in a roving-tabindex group: ←/→ previous/next, Home/End first/last, focus moves the
 *   selection at once. The selected day's numbers are in an always-visible `aria-live` line under the chart.
 * - `sr-only` summary before the bars; the same numbers are in the transaction table and the CSV.
 */

import { useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import { formatKstDayLabel } from '@/lib/economy/period';
import { FOCUS_RING, formatNumber } from '@/components/studio/economy-ui';

export type DailyBarsSeries = { id: string; label: string; colorClass: string; chipClass: string };
export type DailyBarsDay = { day: string; values: Record<string, number> };

export function DailyBars({ series, days }: { series: readonly DailyBarsSeries[]; days: DailyBarsDay[] }) {
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() => Object.fromEntries(series.map((s) => [s.id, true])));
  const [selected, setSelected] = useState(days.length - 1);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const active = series.filter((s) => enabled[s.id]);
  const totals = useMemo(
    () => days.map((d) => active.reduce((sum, s) => sum + (d.values[s.id] ?? 0), 0)),
    [days, active],
  );
  const max = Math.max(0, ...totals);
  const seriesTotals = series.map((s) => days.reduce((sum, d) => sum + (d.values[s.id] ?? 0), 0));
  const periodTotal = days.reduce((sum, d) => sum + series.reduce((t, s) => t + (d.values[s.id] ?? 0), 0), 0);
  const allZero = periodTotal === 0;

  const peakIndex = totals.reduce((best, value, i) => (value > totals[best] ? i : best), 0);
  const index = Math.min(Math.max(selected, 0), days.length - 1);
  const current = days[index];

  const select = (i: number) => {
    const next = Math.min(Math.max(i, 0), days.length - 1);
    setSelected(next);
    refs.current[next]?.focus();
  };

  const detail = (() => {
    if (!current) return '';
    if (active.length === 0) return '표시할 종류를 하나 이상 켜 주세요.';
    const parts = active.map((s) => `${s.label} ${formatNumber(current.values[s.id] ?? 0)}`);
    return `${formatKstDayLabel(current.day)} · ${parts.join(' · ')} · 합계 ${formatNumber(totals[index] ?? 0)}`;
  })();

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {series.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={enabled[s.id]}
            onClick={() => setEnabled((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-xs font-semibold md:min-h-8',
              enabled[s.id] ? 'bg-background text-foreground' : 'bg-muted text-muted-foreground line-through',
              FOCUS_RING,
            )}
          >
            <span aria-hidden="true" className={cn('size-2.5 rounded-full', s.chipClass)} />
            {s.label} <span className="tabular-nums">{formatNumber(seriesTotals[i])}</span>
          </button>
        ))}
      </div>

      {allZero ? (
        <p className="mt-4 flex h-40 items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground md:h-[200px]">
          이 기간에는 표시할 데이터가 없어요
        </p>
      ) : (
        <>
          <p className="sr-only">
            {`기간 합계 ${formatNumber(periodTotal)}토큰, 가장 많이 쓴 날 ${formatKstDayLabel(days[peakIndex].day)} ${formatNumber(totals[peakIndex])}토큰`}
          </p>
          <div
            role="group"
            aria-label="일별 토큰 소모, 막대를 선택하면 그날의 상세가 아래에 표시됩니다"
            className="mt-4 flex h-40 items-end gap-1 md:h-[200px]"
          >
            {days.map((d, i) => {
              const isSelected = i === index;
              const label = [
                formatKstDayLabel(d.day),
                ...active.map((s) => `${s.label} ${formatNumber(d.values[s.id] ?? 0)}토큰`),
              ].join(', ');
              return (
                <button
                  key={d.day}
                  ref={(el) => { refs.current[i] = el; }}
                  type="button"
                  aria-label={label}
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
                  {totals[i] === 0 ? (
                    <span aria-hidden="true" className="h-0.5 bg-border" />
                  ) : (
                    active.map((s) => {
                      const value = d.values[s.id] ?? 0;
                      if (value === 0) return null;
                      return (
                        <span
                          key={s.id}
                          aria-hidden="true"
                          className={cn('block w-full first:rounded-b-sm last:rounded-t-sm', s.colorClass)}
                          style={{ height: `${(value / max) * 100}%` }}
                        />
                      );
                    })
                  )}
                </button>
              );
            })}
          </div>
          <div aria-hidden="true" className="mt-1 flex justify-between text-xs text-muted-foreground">
            <span>{formatKstDayLabel(days[0].day)}</span>
            <span>{formatKstDayLabel(days[days.length - 1].day)}</span>
          </div>
        </>
      )}
      <p aria-live="polite" className="mt-3 min-h-11 rounded-lg bg-muted px-3 py-2 text-sm tabular-nums">
        {allZero ? '' : detail}
      </p>
    </div>
  );
}

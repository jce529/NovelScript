import type { EconomyPeriod } from '@/lib/economy/summary';

/**
 * 31-02 (D-19): screen periods for /studio/economy and /studio/earnings.
 *
 * Internally every module uses the summary.ts union; screens never accept `'all'` from the URL (it is only
 * the cumulative read inside getEconomySummary / settlement). URL values are `7d | month | 30d` and are
 * mapped at this one parse / serialize point. This module is client-safe (no server imports); the period
 * boundaries live in the server-only `period-range.ts`, which reuses summary.ts `economyPeriodRange`.
 */
export type ViewPeriod = Exclude<EconomyPeriod, 'all'>;
export type PeriodQueryValue = '7d' | 'month' | '30d';

/** UI-SPEC: `?period=7d|month|30d`, default `30d`. */
export const DEFAULT_VIEW_PERIOD: ViewPeriod = '30d';
export const VIEW_PERIODS: readonly ViewPeriod[] = ['7d', 'this_month', '30d'];

const FROM_QUERY: Record<PeriodQueryValue, ViewPeriod> = { '7d': '7d', month: 'this_month', '30d': '30d' };
const TO_QUERY: Record<ViewPeriod, PeriodQueryValue> = { '7d': '7d', this_month: 'month', '30d': '30d' };
const LABEL: Record<ViewPeriod, string> = { '7d': '최근 7일', this_month: '이번 달', '30d': '최근 30일' };
const SEGMENT_LABEL: Record<ViewPeriod, string> = { '7d': '7일', this_month: '이번 달', '30d': '30일' };

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whitelist parse. Unknown values, arrays and `all` fall back to the default. */
export function parsePeriodParam(value: string | string[] | undefined | null): ViewPeriod {
  if (typeof value !== 'string') return DEFAULT_VIEW_PERIOD;
  return Object.prototype.hasOwnProperty.call(FROM_QUERY, value)
    ? FROM_QUERY[value as PeriodQueryValue]
    : DEFAULT_VIEW_PERIOD;
}

export function periodQueryValue(period: ViewPeriod): PeriodQueryValue {
  return TO_QUERY[period];
}

/** `최근 7일` / `이번 달` / `최근 30일` (KPI `{기간명} …`). */
export function periodLabel(period: ViewPeriod): string {
  return LABEL[period];
}

/** `7일` / `이번 달` / `30일` (segment buttons). */
export function periodSegmentLabel(period: ViewPeriod): string {
  return SEGMENT_LABEL[period];
}

/** `href?period=…` (plus extra params). Used for the cross links so period survives navigation. */
export function hrefWithPeriod(href: string, period: ViewPeriod, extra: Record<string, string | null | undefined> = {}): string {
  const params = new URLSearchParams({ period: periodQueryValue(period) });
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  return `${href}?${params.toString()}`;
}

/** KST `YYYY-MM-DD` of an instant. */
export function kstDayKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant of KST 00:00 of a `YYYY-MM-DD` KST day. */
export function kstDayStartUtc(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, -9)).toISOString();
}

/** Every KST day from `startUtc` (a KST midnight) through `now`'s KST day; no future days. */
export function kstDaysFrom(startUtc: string, now: Date = new Date()): string[] {
  const days: string[] = [];
  const last = kstDayKey(now);
  for (let t = new Date(startUtc).getTime() + KST_OFFSET_MS; ; t += DAY_MS) {
    const day = new Date(t).toISOString().slice(0, 10);
    days.push(day);
    if (day >= last || days.length > 62) break;
  }
  return days;
}

/** `12월 1일` */
export function formatKstDayLabel(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${m}월 ${d}일`;
}

/** `12/14` */
export function formatKstDayShort(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${m}/${d}`;
}

import 'server-only';
import { economyPeriodRange } from '@/lib/economy/summary';
import { kstDaysFrom, type ViewPeriod } from '@/lib/economy/period';

/** KST half-open `[start, end)` UTC bounds of a screen period; the single source is summary.ts. */
export function viewPeriodRange(period: ViewPeriod, now: Date = new Date()): { startUtc: string; endUtc: string } {
  return economyPeriodRange(period, now);
}

/** Every KST day of the period through today (`이번 달` stops at today, 7d/30d are 7/30 days). */
export function kstDaysInPeriod(period: ViewPeriod, now: Date = new Date()): string[] {
  return kstDaysFrom(viewPeriodRange(period, now).startUtc, now);
}

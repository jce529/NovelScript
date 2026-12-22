import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/reader/chapter-purchase-entry', () => ({ ChapterPurchaseEntry: () => null }));

import { chapterPriceTagLabel } from '@/components/reader/work-chapter-list';

// 2026-12-22 decision: the work-detail chapter tab labels every row (무료 / 소장 / price).
describe('chapterPriceTagLabel', () => {
  it('labels free rows 무료 (null or 0 price)', () => {
    expect(chapterPriceTagLabel({ state: 'readable', priceTier: null, entitled: false })).toBe('무료');
    expect(chapterPriceTagLabel({ state: 'readable', priceTier: 0, entitled: false })).toBe('무료');
  });

  it('labels an owned paid row 소장', () => {
    expect(chapterPriceTagLabel({ state: 'readable', priceTier: 30, entitled: true })).toBe('소장');
  });

  it('shows the price on a readable paid row the viewer does not own (author/admin view)', () => {
    expect(chapterPriceTagLabel({ state: 'readable', priceTier: 30, entitled: false })).toBe('30토큰');
  });

  it('leaves purchase-required and blinded rows to their own UI', () => {
    expect(chapterPriceTagLabel({ state: 'purchase_required', priceTier: 30, entitled: false })).toBeNull();
    expect(chapterPriceTagLabel({ state: 'blinded', priceTier: 30, entitled: false })).toBeNull();
  });
});

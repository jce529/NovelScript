import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  buildChapterRows,
  buildCreditHistory,
  chapterCsvCells,
  chapterRowsTotal,
  decodeCreditCursor,
  encodeCreditCursor,
  fillCreditDays,
  pageCreditHistory,
  resolveWorkFilter,
  type OwnWork,
} from '@/lib/economy/earnings';
import { parseSettlementBreakdown, type SettlementBreakdown } from '@/lib/economy/settlement';

const W1 = '11111111-1111-4111-8111-111111111111';
const W2 = '22222222-2222-4222-8222-222222222222';
const OTHER = '99999999-9999-4999-8999-999999999999';
const C1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const C2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const C3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

const WORKS: OwnWork[] = [
  { id: W1, title: '달빛 아래 서점', free: false },
  { id: W2, title: '겨울 정원의 편지', free: false },
];

/** Unfiltered: chapters 27+27+9 = 63, unattributed +3, refund −27 -> total 39. */
function unfiltered(): SettlementBreakdown {
  return parseSettlementBreakdown({
    rateBps: 9000,
    totalCredit: 39,
    permanentCount: 4,
    permanentCredit: 63,
    refundCredit: -27,
    unattributedCredit: 3,
    distinctBuyers: 3,
    days: [
      { day: '2026-12-13', credit: 39 },
      { day: '2026-12-14', credit: 27 },
      { day: '2026-12-15', credit: -27 },
    ],
    chapters: [
      { workId: W2, workTitle: '겨울 정원의 편지', chapterId: C3, chapterNumber: 3, chapterTitle: '3', price: 10, count: 1, credit: 9 },
      { workId: W2, workTitle: '겨울 정원의 편지', chapterId: C2, chapterNumber: 4, chapterTitle: '4', price: 30, count: 1, credit: 27 },
      { workId: W1, workTitle: '달빛 아래 서점', chapterId: C1, chapterNumber: 6, chapterTitle: '6', price: 30, count: 1, credit: 27 },
    ],
    dayChapters: [
      { day: '2026-12-14', workId: W1, workTitle: '달빛 아래 서점', chapterId: C1, chapterNumber: 6, chapterTitle: '6', count: 1, paidTokens: 30, credit: 27 },
      { day: '2026-12-13', workId: W2, workTitle: '겨울 정원의 편지', chapterId: C2, chapterNumber: 4, chapterTitle: '4', count: 1, paidTokens: 30, credit: 27 },
      { day: '2026-12-13', workId: W2, workTitle: '겨울 정원의 편지', chapterId: C3, chapterNumber: 3, chapterTitle: '3', count: 1, paidTokens: 10, credit: 9 },
    ],
    unattributedDays: [{ day: '2026-12-13', credit: 3 }],
    refundDays: [{ day: '2026-12-15', credit: -27 }],
  });
}

/** Work filter W2: only W2 chapters, no refund / residual. */
function filteredW2(): SettlementBreakdown {
  return parseSettlementBreakdown({
    rateBps: 9000,
    totalCredit: 36,
    permanentCount: 2,
    permanentCredit: 36,
    refundCredit: 0,
    unattributedCredit: 0,
    distinctBuyers: 2,
    days: [{ day: '2026-12-13', credit: 36 }],
    chapters: [
      { workId: W2, workTitle: '겨울 정원의 편지', chapterId: C2, chapterNumber: 4, chapterTitle: '4', price: 30, count: 1, credit: 27 },
      { workId: W2, workTitle: '겨울 정원의 편지', chapterId: C3, chapterNumber: 3, chapterTitle: '3', price: 10, count: 1, credit: 9 },
    ],
    dayChapters: [
      { day: '2026-12-13', workId: W2, workTitle: '겨울 정원의 편지', chapterId: C2, chapterNumber: 4, chapterTitle: '4', count: 1, paidTokens: 30, credit: 27 },
      { day: '2026-12-13', workId: W2, workTitle: '겨울 정원의 편지', chapterId: C3, chapterNumber: 3, chapterTitle: '3', count: 1, paidTokens: 10, credit: 9 },
    ],
    unattributedDays: [],
    refundDays: [],
  });
}

describe('resolveWorkFilter', () => {
  it('no param means no filter', () => {
    expect(resolveWorkFilter(undefined, WORKS)).toEqual({ ok: true, workId: null });
    expect(resolveWorkFilter('', WORKS)).toEqual({ ok: true, workId: null });
  });
  it('accepts an own work (case-insensitive) and returns the stored id', () => {
    expect(resolveWorkFilter(W1.toUpperCase(), WORKS)).toEqual({ ok: true, workId: W1 });
  });
  it("rejects someone else's work, malformed ids and repeated params", () => {
    expect(resolveWorkFilter(OTHER, WORKS)).toEqual({ ok: false });
    expect(resolveWorkFilter('not-a-uuid', WORKS)).toEqual({ ok: false });
    expect(resolveWorkFilter([W1, W2], WORKS)).toEqual({ ok: false });
  });
});

describe('buildChapterRows', () => {
  it('unfiltered: chapter rows + unattributed + refund rows sum to totalCredit', () => {
    const data = unfiltered();
    const rows = buildChapterRows(data, { filtered: false });
    expect(rows.map((r) => r.key)).toEqual([
      `chapter:${W2}:${C2}`,
      `chapter:${W1}:${C1}`,
      `chapter:${W2}:${C3}`,
      'unattributed',
      'refund',
    ]);
    const refund = rows.find((r) => r.kind === 'refund')!;
    expect(refund).toMatchObject({ work: '환불 차감', chapter: '—', price: null, permanentCount: 0, rentalCount: 0, credit: -27 });
    expect(chapterRowsTotal(rows)).toBe(data.totalCredit);
    expect(chapterRowsTotal(rows.filter((r) => r.kind === 'chapter')) + data.refundCredit + data.unattributedCredit).toBe(data.totalCredit);
  });

  it('ties sort by work title then chapter number', () => {
    const rows = buildChapterRows(unfiltered(), { filtered: false }).filter((r) => r.kind === 'chapter');
    // 27 / 27 tie: 겨울 정원의 편지 (ㄱ) before 달빛 아래 서점 (ㄷ).
    expect(rows.slice(0, 2).map((r) => r.work)).toEqual(['겨울 정원의 편지', '달빛 아래 서점']);
    expect(rows.map((r) => r.chapter)).toEqual(['4화', '6화', '3화']);
  });

  it('work filter: only that work, no refund row, sum == totalCredit', () => {
    const data = filteredW2();
    const rows = buildChapterRows(data, { filtered: true });
    expect(rows.every((r) => r.kind === 'chapter' && r.work === '겨울 정원의 편지')).toBe(true);
    expect(rows.some((r) => r.kind === 'refund')).toBe(false);
    expect(chapterRowsTotal(rows)).toBe(data.totalCredit);
  });

  it('filtered even with a refund in the payload never adds the refund row', () => {
    const rows = buildChapterRows(unfiltered(), { filtered: true });
    expect(rows.map((r) => r.kind)).toEqual(['chapter', 'chapter', 'chapter']);
  });

  it('rental is always 0 and the CSV rental price is an empty cell', () => {
    const rows = buildChapterRows(unfiltered(), { filtered: false });
    expect(rows.every((r) => r.rentalCount === 0)).toBe(true);
    expect(chapterCsvCells(rows[0])).toEqual(['겨울 정원의 편지', '4화', 30, '', 1, 0, 27]);
    expect(chapterCsvCells(rows[rows.length - 1])).toEqual(['환불 차감', '—', '—', '', 0, 0, -27]);
  });

  it('omits chapters without sales', () => {
    const data = { ...filteredW2(), chapters: [...filteredW2().chapters, { ...filteredW2().chapters[0], chapterId: C1, count: 0, credit: 0 }] };
    expect(buildChapterRows(data, { filtered: true })).toHaveLength(2);
  });
});

describe('credit history', () => {
  it('groups by KST day desc, chapters before residual before refund, no buyer or time fields', () => {
    const rows = buildCreditHistory(unfiltered(), { filtered: false });
    expect(rows.map((r) => [r.day, r.kind, r.label, r.paidTokens, r.credit])).toEqual([
      ['2026-12-15', 'refund', '환불 차감 (일별 합계)', null, -27],
      ['2026-12-14', 'chapter', '달빛 아래 서점 6화 소장 1건', 30, 27],
      ['2026-12-13', 'chapter', '겨울 정원의 편지 4화 소장 1건', 30, 27],
      ['2026-12-13', 'chapter', '겨울 정원의 편지 3화 소장 1건', 10, 9],
      ['2026-12-13', 'unattributed', '작가 크레딧 · 내역 없음 (일별 합계)', null, 3],
    ]);
    const json = JSON.stringify(rows);
    expect(json).not.toMatch(/buyer|user_id|paid_at|created_at|T\d{2}:/);
    expect(rows.reduce((s, r) => s + r.credit, 0)).toBe(unfiltered().totalCredit);
  });

  it('filtered labels drop the work title and skip refund groups', () => {
    const rows = buildCreditHistory(filteredW2(), { filtered: true });
    expect(rows.map((r) => r.label)).toEqual(['4화 소장 1건', '3화 소장 1건']);
  });

  it('pages 50 at a time with a cursor, no duplicates or gaps', () => {
    const many: SettlementBreakdown = {
      ...filteredW2(),
      dayChapters: Array.from({ length: 123 }, (_, i) => ({
        day: `2026-${String(10 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
        workId: W2,
        workTitle: '겨울 정원의 편지',
        chapterId: i % 2 ? C2 : C3,
        chapterNumber: i % 2 ? 4 : 3,
        chapterTitle: null,
        count: 1,
        paidTokens: 10,
        credit: 9,
      })),
    };
    const all = buildCreditHistory(many, { filtered: true });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = pageCreditHistory(all, cursor === null ? null : decodeCreditCursor(cursor));
      expect(page.rows.length).toBeLessThanOrEqual(50);
      seen.push(...page.rows.map((r) => r.key));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual(all.map((r) => r.key));
    expect(new Set(seen).size).toBe(all.length);
  });

  it('cursor round-trips and rejects junk', () => {
    const key = `2026-12-13|0|${W2}:${C2}`;
    expect(decodeCreditCursor(encodeCreditCursor(key))).toBe(key);
    expect(decodeCreditCursor(encodeCreditCursor('2026-12-13|2|'))).toBe('2026-12-13|2|');
    expect(decodeCreditCursor('zzz')).toBeNull();
    expect(decodeCreditCursor(encodeCreditCursor('x|0|'))).toBeNull();
    expect(decodeCreditCursor(Buffer.from(JSON.stringify({ k: '2026-12-13|0|', x: 1 })).toString('base64url'))).toBeNull();
  });
});

describe('fillCreditDays', () => {
  it('fills every period day with 0 when missing', () => {
    expect(fillCreditDays([{ day: '2026-12-14', credit: 27 }], ['2026-12-13', '2026-12-14', '2026-12-15'])).toEqual([
      { day: '2026-12-13', credit: 0 },
      { day: '2026-12-14', credit: 27 },
      { day: '2026-12-15', credit: 0 },
    ]);
  });
});

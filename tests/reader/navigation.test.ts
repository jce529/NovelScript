import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  READER_MAIN_TABS,
  buildSubRowHref,
  getActiveMainTab,
  getActiveSubKey,
  getHeaderVariant,
  getMainTabHref,
  getRankingSubKey,
  getSubRow,
  NAVIGATION_RANKING_SUB_KEYS,
} from '@/lib/reader/navigation';

describe('reader navigation', () => {
  it('has four main tabs in order with connected free/paid/library hrefs and null for the unimplemented ranking tab', () => {
    expect(READER_MAIN_TABS.map((t) => t.label)).toEqual([
      '무료연재',
      '유료연재',
      '랭킹',
      '내서재',
    ]);
    expect(READER_MAIN_TABS.map((t) => t.href)).toEqual([
      '/series/free',
      '/series/paid',
      '/ranking',
      '/library',
    ]);
    expect(getMainTabHref('free')).toBe('/series/free');
    expect(getMainTabHref('paid')).toBe('/series/paid');
    expect(getMainTabHref('ranking')).toBe('/ranking');
    expect(getMainTabHref('library')).toBe('/library');
  });

  it('returns confirmed sub rows per tab', () => {
    expect(getSubRow('free').map((s) => s.label)).toEqual(['전체', '신작', '인기', '완결']);
    expect(getSubRow('paid').map((s) => s.label)).toEqual(['전체', '신작', '인기', '완결']);
    expect(getSubRow('ranking').map((s) => s.label)).toEqual([
      '주간 랭킹',
      '신작 랭킹',
      '완결작',
    ]);
    expect(getSubRow('library').map((s) => s.label)).toEqual([
      '이어 읽기',
      '선호작',
      '알림 구독',
      '소장함',
    ]);
  });

  it('connects free/paid, ranking (23) and library (22) sub-row hrefs', () => {
    expect(getSubRow('free').map((s) => s.href)).toEqual([
      '/series/free',
      '/series/free?sub=new',
      '/series/free?sub=popular',
      '/series/free?sub=completed',
    ]);
    expect(getSubRow('paid').map((s) => s.href)).toEqual([
      '/series/paid',
      '/series/paid?sub=new',
      '/series/paid?sub=popular',
      '/series/paid?sub=completed',
    ]);
    expect(getSubRow('ranking').map((s) => s.href)).toEqual([
      '/ranking',
      '/ranking?sub=rookie',
      '/ranking?sub=completed',
    ]);
    expect(getSubRow('library').map((s) => s.href)).toEqual([
      '/library',
      '/library/favorites',
      '/library/subscriptions',
      '/library/owned',
    ]);
  });

  it('classifies routes including /series/free and /series/paid as reader', () => {
    expect(getHeaderVariant('/')).toBe('reader');
    expect(getHeaderVariant('/works/abc')).toBe('reader');
    expect(getHeaderVariant('/works/abc/')).toBe('reader');
    expect(getHeaderVariant('/series/free')).toBe('reader');
    expect(getHeaderVariant('/series/paid')).toBe('reader');
    expect(getHeaderVariant('/series/free/')).toBe('reader');
    expect(getHeaderVariant('/series/paid/')).toBe('reader');
    expect(getHeaderVariant('/search')).toBe('reader');
    expect(getHeaderVariant('/author/author-1')).toBe('reader');
    expect(getHeaderVariant('/works/abc/chapters/def')).toBe('viewer');
    for (const p of [
      '/studio',
      '/studio/works/1',
      '/admin',
      '/admin/x',
      '/settings',
      '/settings/account',
      '/settings/writer/ai',
      '/write',
      '/start',
      '/login',
    ]) {
      expect(getHeaderVariant(p)).toBe('compact');
    }
    expect(getHeaderVariant(null)).toBe('reader');
  });

  it('derives active main tab from pathname (free, paid, null on /search and /author/[id], free fallback elsewhere)', () => {
    expect(getActiveMainTab('/series/free')).toBe('free');
    expect(getActiveMainTab('/series/free/')).toBe('free');
    expect(getActiveMainTab('/series/free?sub=new')).toBe('free');
    expect(getActiveMainTab('/series/paid')).toBe('paid');
    expect(getActiveMainTab('/series/paid/')).toBe('paid');
    expect(getActiveMainTab('/series/paid?sub=completed')).toBe('paid');

    expect(getActiveMainTab('/search')).toBeNull();
    expect(getActiveMainTab('/search?q=판타지')).toBeNull();
    expect(getActiveMainTab('/author/user-123')).toBeNull();
    expect(getActiveMainTab('/author/user-123/')).toBeNull();

    expect(getActiveMainTab('/')).toBe('free');
    expect(getActiveMainTab('/works/abc')).toBe('free');
    expect(getActiveMainTab(null)).toBe('free');
    expect(getActiveMainTab(undefined)).toBe('free');
  });

  it('normalizes sub active key and builds sub-row hrefs preserving genre while dropping sort and page', () => {
    expect(getActiveSubKey(null)).toBe('all');
    expect(getActiveSubKey(undefined)).toBe('all');
    expect(getActiveSubKey('all')).toBe('all');
    expect(getActiveSubKey('unknown')).toBe('all');
    expect(getActiveSubKey('new')).toBe('new');
    expect(getActiveSubKey('popular')).toBe('popular');
    expect(getActiveSubKey('completed')).toBe('completed');

    const freeSub = getSubRow('free');
    const query = new URLSearchParams('sub=popular&genre=판타지&sort=started&page=3');

    expect(decodeURIComponent(buildSubRowHref(freeSub[0], query)!)).toBe(
      '/series/free?genre=판타지',
    );
    expect(decodeURIComponent(buildSubRowHref(freeSub[1], query)!)).toBe(
      '/series/free?sub=new&genre=판타지',
    );
    expect(decodeURIComponent(buildSubRowHref(freeSub[2], query)!)).toBe(
      '/series/free?sub=popular&genre=판타지',
    );
    expect(decodeURIComponent(buildSubRowHref(freeSub[3], query)!)).toBe(
      '/series/free?sub=completed&genre=판타지',
    );

    const multi = new URLSearchParams('genre=판타지,SF&tag=회귀,성장&page=3');
    expect(decodeURIComponent(buildSubRowHref(freeSub[1], multi)!)).toBe('/series/free?sub=new&genre=판타지,SF&tag=회귀,성장');
    expect(decodeURIComponent(buildSubRowHref(getSubRow('ranking')[1], multi)!)).toBe(
      '/ranking?sub=rookie&genre=판타지,SF&tag=회귀,성장',
    );

    // Invalid or '전체' genre is omitted
    const invalidGenreQuery = new URLSearchParams('genre=없는장르&sort=popular&page=2');
    expect(buildSubRowHref(freeSub[0], invalidGenreQuery)).toBe('/series/free');
    expect(buildSubRowHref(freeSub[1], invalidGenreQuery)).toBe('/series/free?sub=new');

    // Non-series sub items stay untouched
    for (const item of getSubRow('library')) expect(buildSubRowHref(item, query)).toBe(item.href);
  });

  it('classifies /ranking as reader header with ranking active tab (D-10, D-14)', () => {
    expect(getHeaderVariant('/ranking')).toBe('reader');
    expect(getHeaderVariant('/ranking/')).toBe('reader');
    expect(getActiveMainTab('/ranking')).toBe('ranking');
    expect(getActiveMainTab('/ranking?sub=rookie')).toBe('ranking');
    expect(getActiveMainTab('/rankings')).toBe('free');
  });

  it('normalizes ranking sub key with whitelist and weekly fallback (T-23-08)', () => {
    expect(getRankingSubKey(null)).toBe('weekly');
    expect(getRankingSubKey('weekly')).toBe('weekly');
    expect(getRankingSubKey('unknown')).toBe('weekly');
    expect(getRankingSubKey('new')).toBe('weekly');
    expect(getRankingSubKey('rookie')).toBe('rookie');
    expect(getRankingSubKey('hall')).toBe('hall');
    expect(getRankingSubKey('completed')).toBe('completed');
    expect([...NAVIGATION_RANKING_SUB_KEYS]).toEqual(['weekly', 'rookie', 'hall', 'completed']);
  });

  it('ranking sub-row hrefs keep valid genre/period, drop sort/status/page, and hall drops all', () => {
    const row = getSubRow('ranking');
    const q = new URLSearchParams('sub=rookie&genre=판타지&period=monthly&sort=completion&status=ongoing&page=3');
    expect(row.map((s) => decodeURIComponent(buildSubRowHref(s, q)!))).toEqual([
      '/ranking?genre=판타지&period=monthly',
      '/ranking?sub=rookie&genre=판타지&period=monthly',
      '/ranking?sub=completed&genre=판타지&period=monthly',
    ]);
    // 메뉴에는 없지만 주소로는 열리는 명예의 전당은 필터를 모두 버린다.
    expect(buildSubRowHref({ key: 'hall', label: '명예의 전당', href: '/ranking?sub=hall', rankingSub: 'hall' }, q)).toBe('/ranking?sub=hall');
    const bad = new URLSearchParams('genre=없는장르&period=weekly');
    expect(buildSubRowHref(row[0], bad)).toBe('/ranking');
    expect(buildSubRowHref(row[1], 'period=bogus')).toBe('/ranking?sub=rookie');
  });

  it('treats the whole /library subtree as the reader header with the library tab active (22-05)', () => {
    for (const p of ['/library', '/library/', '/library/favorites', '/library/subscriptions', '/library/owned', '/library?page=3', '/library/favorites?sort=added']) {
      expect(getHeaderVariant(p)).toBe('reader');
      expect(getActiveMainTab(p)).toBe('library');
    }
    // Lookalike paths are not library routes.
    expect(getHeaderVariant('/libraryx')).toBe('compact');
    expect(getActiveMainTab('/libraryx')).toBe('free');
    // Sub-row hrefs drop every query (sort/own/page/workPage/authorPage).
    const q = new URLSearchParams('sort=added&own=owned&page=3&workPage=2&authorPage=2');
    for (const item of getSubRow('library')) expect(buildSubRowHref(item, q)).toBe(item.href);
    // Other tabs keep their Phase 21 behavior.
    expect(getActiveMainTab('/series/paid')).toBe('paid');
    expect(getActiveMainTab('/series/free')).toBe('free');
  });

  it('keeps /search (any query, tag filter, trailing slash) on the reader header with no active main tab (27-03)', () => {
    for (const p of ['/search', '/search/', '/search?q=판타지', '/search?q=판타지&tab=works', '/search?tag=회귀']) {
      expect(getHeaderVariant(p)).toBe('reader');
      expect(getActiveMainTab(p)).toBeNull();
    }
    // Phase 21 pathname-derived active tabs are preserved alongside search.
    expect(getActiveMainTab('/series/free?sub=popular')).toBe('free');
    expect(getActiveMainTab('/series/paid')).toBe('paid');
    // Lookalike paths are not treated as the search route.
    expect(getActiveMainTab('/searching')).toBe('free');
    expect(getHeaderVariant('/searching')).toBe('compact');
  });

  it('home page links 더보기 anchors to ranking destinations, plus the popular lists that stand in for an empty ranking (D-16, U-02, A-13)', () => {
    const src = readFileSync(path.resolve(process.cwd(), 'app/page.tsx'), 'utf8');
    for (const [href, label] of [
      ['/ranking', '주간 랭킹'],
      ['/series/free?sub=popular', '무료 인기 작품'],
      ['/series/paid?sub=popular', '유료 인기 작품'],
    ]) {
      expect(src).toContain('href="' + href + '" aria-label="' + label + ' 더보기"');
    }
    expect(src.match(/더보기 ›/g)?.length).toBe(3);
    expect(src).toContain('HorizontalSlider');
  });
});

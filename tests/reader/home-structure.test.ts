import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const m = vi.hoisted(() => ({ user: vi.fn(), ranking: vi.fn(), recent: vi.fn(), popular: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: m.user() } }) } }),
}));
vi.mock('@/lib/discovery/ranking-list', () => ({ listRankingSnapshot: m.ranking }));
vi.mock('@/lib/discovery/work-list', async (original) => ({
  ...(await original<typeof import('@/lib/discovery/work-list')>()), listWorkSeries: m.popular,
}));
vi.mock('@/lib/reader/progress', () => ({ listRecentlyRead: m.recent }));
vi.mock('@/components/layout/site-header', () => ({ SiteHeader: () => React.createElement('header') }));

import HomePage from '@/app/page';
import { normalizeRankingSearchParams } from '@/lib/reader/ranking';

const entry = (i: number) => ({
  rank: i, workId: `w${i}`, title: `작품${i}`, coverImageUrl: null, authorName: `작가${i}`, genre: '판타지',
  publishedChapterCount: 12, reachedReaders: 30, completionPercent: 80 - i, retentionPercent: 70 - i,
});
const result = (count: number) => ({
  items: Array.from({ length: count }, (_, i) => entry(i + 1)), total: count, shown: count, page: 1, hasMore: false,
  run: null, emptyKind: count === 0 ? 'snapshot-missing' : null,
});
const render = async () => renderToStaticMarkup(await HomePage());
const recentItem = { workId: 'w1', workTitle: '작품1', coverImageUrl: null, chapterId: 'c9', chapterTitle: '제9', chapterOrderIndex: 8, chapterBlinded: false, updatedAt: 'x' };

const popularWork = (i: number) => ({
  id: `p${i}`, title: `인기작${i}`, coverImageUrl: null, authorName: '작가', genre: '판타지', publishedChapterCount: 3,
  publishedPriceTiers: [null], firstPaidEpisodeOrder: null, minPaidPriceTier: null,
});

describe('home structure', () => {
  beforeEach(() => {
    m.popular.mockReset();
    m.popular.mockResolvedValue({ items: [] });
  });

  it('logged-in order: 이어 읽기 / 주간 랭킹 / 루키 쿼터존 / 명예의 전당', async () => {
    m.user.mockReturnValue({ id: 'u1' });
    m.ranking.mockResolvedValue(result(2));
    m.recent.mockResolvedValue([recentItem]);
    const html = await render();
    const idx = ['이어 읽기', '주간 랭킹', '루키 쿼터존', '명예의 전당'].map((t) => html.indexOf(`>${t}</h2>`));
    expect(idx.every((i) => i >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    expect(html).toContain('href="/works/w1/chapters/c9"');
    expect(html).toContain('role="region"');
  });

  it('guest has no 이어 읽기', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockResolvedValue(result(1));
    const html = await render();
    expect(html).not.toContain('이어 읽기');
    expect(m.recent).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: null }));
    expect(html.indexOf('>주간 랭킹</h2>')).toBeGreaterThanOrEqual(0);
  });

  it('has no promo banner, 더보기 links only go to /ranking (Phase 23), and the banner file is gone', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockResolvedValue(result(24));
    const html = await render();
    expect(html).not.toContain('신작 프리미어 위크');
    const moreLinks = [...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>[^<]*더보기/g)].map((x) => x[1].replace(/&amp;/g, '&'));
    expect(moreLinks.sort()).toEqual(['/ranking', '/ranking?sub=hall', '/ranking?sub=rookie']);
    expect(html.match(/>[^<]*더보기[^<]*</g)?.length).toBe(3); // 링크 글자 외 가짜 더보기 금지
    expect(html).not.toContain('limit=');
    expect(existsSync(resolve(process.cwd(), 'components/reader/promo-banner.tsx'))).toBe(false);
  });

  it('shows only 준비 중 notices for 루키 and 명예의 전당, and the empty ranking message', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockResolvedValue(result(0));
    const html = await render();
    expect(html).toContain('루키 쿼터존은 준비 중');
    expect(html).toContain('명예의 전당은 준비 중');
    expect(html).toContain('아직 집계된 순위가 없어요');
  });

  it('주간 랭킹은 /ranking 기본 화면과 같은 순위를 순위·완독률과 함께 보여 준다 (A-13)', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockClear();
    m.ranking.mockResolvedValue(result(3));
    const html = await render();
    expect(m.ranking).toHaveBeenCalledWith(expect.anything(), normalizeRankingSearchParams({}));
    expect(['>1위<', '>2위<', '>3위<'].every((t) => html.includes(t))).toBe(true);
    expect(html).toContain('완독률 79% · 연독률 69%');
    expect(html).toContain('완독률과 연독률을 함께 반영한 순서예요. 매주 월요일 갱신돼요.');
    expect(html).toMatch(/href="\/ranking"[^>]*aria-label="주간 랭킹 더보기"|aria-label="주간 랭킹 더보기"[^>]*href="\/ranking"/);
    expect(html).toContain('aria-label="주간 랭킹 목록"');
    expect(html).not.toMatch(/Weekly Ranking/i);
    expect(html).not.toContain('인기순');
  });

  it('순위를 못 읽어도 홈의 나머지는 그린다', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockRejectedValue(new Error('db down'));
    const html = await render();
    expect(html).toContain('순위를 불러오지 못했어요');
    expect(html).not.toContain('db down');
    expect(html).toContain('>명예의 전당</h2>');
  });

  it('읽은 작품이 없을 때 작품 둘러보기는 비어 있을 수 있는 랭킹이 아니라 연재 목록으로 간다', async () => {
    m.user.mockReturnValue({ id: 'u1' });
    m.recent.mockResolvedValue([]);
    m.ranking.mockResolvedValue(result(0));
    expect(await render()).toMatch(/href="\/series\/free"[^>]*>작품 둘러보기/);
  });

  it('순위가 비면 인기 작품을 제 이름과 같은 기준의 더보기로 대신 보여 준다 (A-13)', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockResolvedValue(result(0));
    m.popular.mockResolvedValue({ items: [popularWork(1), popularWork(2)] });
    const html = await render();
    expect(m.popular).toHaveBeenCalledWith(expect.anything(), { kind: 'all', sub: 'popular' });
    expect(html).toContain('>인기 작품</h2>');
    expect(html).toContain('aria-label="인기 작품 목록"');
    expect(html).toContain('조회수·좋아요·다음화 이동률을 종합한 순서예요.');
    expect(html).toContain('href="/works/p1"');
    expect(html).toContain('href="/series/free?sub=popular"');
    expect(html).toContain('href="/series/paid?sub=popular"');
    expect(html).not.toContain('주간 랭킹');
    expect(html).not.toContain('href="/ranking"');
    expect(html).not.toContain('data-slot="rank-badge"');
    expect(html).not.toContain('아직 집계된 순위가 없어요');
  });

  it('순위가 있거나 못 읽었으면 인기 작품을 조회하지 않는다', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockResolvedValue(result(1));
    await render();
    m.ranking.mockRejectedValue(new Error('db down'));
    await render();
    expect(m.popular).not.toHaveBeenCalled();
  });

  it('인기 작품도 못 읽으면 순위 없음 안내를 보여 준다', async () => {
    m.user.mockReturnValue(null);
    m.ranking.mockResolvedValue(result(0));
    m.popular.mockRejectedValue(new Error('db down'));
    const html = await render();
    expect(html).toContain('>주간 랭킹</h2>');
    expect(html).toContain('아직 집계된 순위가 없어요');
  });
});

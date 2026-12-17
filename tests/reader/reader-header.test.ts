import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const m = vi.hoisted(() => ({ path: '/', search: '', user: true }));
vi.mock('next/navigation', () => ({
  usePathname: () => m.path,
  useSearchParams: () => new URLSearchParams(m.search),
  useRouter: () => ({ push: () => undefined }),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: m.user ? { id: 'u1', email: 'reader@x.com' } : null },
      }),
    },
    from: () => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.eq = () => q;
      q.maybeSingle = () =>
        Promise.resolve({ data: { role: 'reader', pen_name: null, balance: 1234 } });
      return q;
    },
  }),
}));
vi.mock('@/components/layout/account-panel', () => ({
  AccountPanel: (p: { displayName: string; balance: number }) =>
    React.createElement('div', { 'data-account': p.displayName, 'data-bal': p.balance }),
}));

vi.mock('@/components/payment/header-token-balance', () => ({
  HeaderTokenBalance: (p: { balance: number; loggedIn: boolean }) =>
    p.loggedIn
      ? React.createElement(
          'div',
          { 'data-balance': '1' },
          p.balance.toLocaleString('ko-KR'),
          React.createElement('button', { 'aria-label': '토큰 충전하기' }),
        )
      : null,
}));

import { SiteHeader } from '@/components/layout/site-header';
import { ReaderHeaderFrame } from '@/components/reader/reader-header-frame';

async function render(path: string, user = true, search = '') {
  m.path = path;
  m.search = search;
  m.user = user;
  return renderToStaticMarkup(await SiteHeader());
}

describe('SiteHeader reader frame', () => {
  it('reader route: 4 tabs, overflow rows, nav aria-labels, search entry, balance, account', async () => {
    const html = await render('/');
    expect(html).toContain('data-header="reader"');
    expect(html).toContain('aria-label="연재 구분"');
    expect(html).toContain('aria-label="서브 구분"');
    for (const l of ['무료연재', '유료연재', '랭킹', '내서재']) expect(html).toContain(l);
    expect(html.match(/overflow-x-auto/g)?.length).toBe(2);
    expect(html).toContain('전체');
    expect(html).toContain('min-h-11 min-w-11');
    // 27-03: the disabled placeholder is replaced by a desktop search form + mobile /search link.
    expect(html).not.toContain('검색 (준비 중)');
    expect(html).toMatch(/<div[^>]*class="[^"]*hidden[^"]*md:flex[^"]*"[^>]*data-header-search="desktop"/);
    expect(html).toMatch(/<form[^>]*role="search"[^>]*action="\/search"/);
    expect(html).toContain('placeholder="작품, 태그, 작가 검색"');
    expect(html).toMatch(/<a(?=[^>]*aria-label="검색")(?=[^>]*size-11)(?=[^>]*md:hidden)[^>]*href="\/search"/);
    expect(html).toContain('1,234');
    expect(html).toContain('aria-label="토큰 충전하기"');
    expect(html).toContain('data-account="reader"');
    expect(html.match(/sticky/g)?.length).toBe(1);
  });

  it('renders 2-tier reader header on /series/free and /series/paid with URL-derived active states, genre preservation, and sort/page removal', async () => {
    const freeHtml = await render('/series/free', true, 'sub=new&genre=판타지&sort=popular&page=3');
    expect(freeHtml).toContain('data-header="reader"');
    expect(freeHtml).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/free"[^>]*>무료연재<\/a>/);
    expect(freeHtml).toMatch(/<a[^>]*href="\/series\/paid"[^>]*>유료연재<\/a>/);
    expect(freeHtml).not.toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/paid"/);
    expect(freeHtml).toMatch(/<a[^>]*href="\/ranking"[^>]*>랭킹<\/a>/);
    expect(freeHtml).toMatch(/<a[^>]*href="\/library"[^>]*>내서재<\/a>/);
    expect(freeHtml).not.toMatch(/<a(?=[^>]*aria-current="page")[^>]*>내서재<\/a>/);

    const decodedFree = decodeURIComponent(freeHtml);
    expect(decodedFree).toContain('href="/series/free?genre=판타지"');
    expect(decodedFree).toContain('href="/series/free?sub=new&amp;genre=판타지"');
    expect(decodedFree).toContain('href="/series/free?sub=popular&amp;genre=판타지"');
    expect(decodedFree).toContain('href="/series/free?sub=completed&amp;genre=판타지"');
    expect(decodedFree).not.toContain('sort=popular');
    expect(decodedFree).not.toContain('page=3');
    expect(freeHtml).toMatch(/<a[^>]*aria-current="page"[^>]*>신작<\/a>/);
    expect(freeHtml).not.toMatch(/<a[^>]*aria-current="page"[^>]*>전체<\/a>/);

    const paidHtml = await render('/series/paid', true, 'sub=completed');
    expect(paidHtml).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/paid"[^>]*>유료연재<\/a>/);
    expect(paidHtml).not.toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/free"/);
    expect(paidHtml).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/paid\?sub=completed"[^>]*>완결<\/a>/);
  });

  it('renders the library sub row with pathname-derived aria-current and drops every query (22-05)', async () => {
    const cases: Array<[string, string]> = [
      ['/library', '이어 읽기'],
      ['/library/favorites', '선호작'],
      ['/library/subscriptions', '알림 구독'],
      ['/library/owned', '소장함'],
    ];
    for (const [path, label] of cases) {
      const html = await render(path, true, 'sort=added&own=owned&page=3');
      expect(html).toContain('data-header="reader"');
      expect(html).toContain('aria-label="내서재 구분"');
      expect(html).not.toContain('aria-label="서브 구분"');
      expect(html).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/library"[^>]*>내서재<\/a>/);
      expect(html.match(/aria-current="page"/g)?.length).toBe(2);
      expect(html).toMatch(new RegExp(`<a(?=[^>]*aria-current="page")[^>]*>${label}</a>`));
      expect(html).not.toContain('sort=added');
      expect(html).not.toContain('page=3');
    }
    const html = await render('/library/favorites', false);
    expect(html).toContain('href="/library/subscriptions"');
    expect(html).toContain('href="/library/owned"');
  });

  it('renders ranking tab, 4 sub links, and exactly one aria-current sub item on /ranking (D-10, D-14)', async () => {
    const html = await render('/ranking', true, 'sub=rookie&genre=판타지&period=monthly&sort=completion&status=ongoing&page=2');
    expect(html).toContain('data-header="reader"');
    expect(html).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/ranking"[^>]*>랭킹<\/a>/);
    expect(html).not.toMatch(/<span[^>]*aria-disabled="true"[^>]*>랭킹<\/span>/);
    const decoded = decodeURIComponent(html);
    expect(decoded).toContain('href="/ranking?genre=판타지&amp;period=monthly"');
    expect(decoded).toContain('href="/ranking?sub=hall"');
    expect(decoded).toContain('href="/ranking?sub=completed&amp;genre=판타지&amp;period=monthly"');
    expect(decoded).not.toContain('sort=completion');
    expect(decoded).not.toContain('status=ongoing');
    expect(decoded).not.toContain('page=2');
    expect(html).toMatch(/<a(?=[^>]*aria-current="page")[^>]*>루키 쿼터존<\/a>/);
    const subRow = html.slice(html.indexOf('data-row="sub"'));
    expect(subRow.match(/aria-current="page"/g)?.length).toBe(1);

    const unknown = await render('/ranking', true, 'sub=bogus');
    expect(unknown).toMatch(/<a(?=[^>]*aria-current="page")[^>]*>주간 랭킹<\/a>/);
    const hall = await render('/ranking', true, 'sub=hall');
    expect(hall).toMatch(/<a(?=[^>]*aria-current="page")[^>]*>명예의 전당<\/a>/);
  });

  it('hides the sub row and leaves all main tabs inactive on /search and /author/[id]', async () => {
    for (const p of ['/search', '/author/author-1']) {
      const html = await render(p, true, 'sub=new&genre=판타지');
      expect(html).toContain('data-header="reader"');
      expect(html).toContain('aria-label="연재 구분"');
      expect(html).not.toContain('aria-label="서브 구분"');
      expect(html).not.toContain('data-row="sub"');
      expect(html).not.toContain('aria-current="page"');
      expect(html.match(/overflow-x-auto/g)?.length).toBe(1);
    }
  });

  it('search entry renders for guests too and prefills q on /search', async () => {
    const guest = await render('/', false);
    expect(guest).toMatch(/<form[^>]*role="search"/);
    expect(guest).toMatch(/<a[^>]*aria-label="검색"[^>]*href="\/search"/);
    const onSearch = await render('/search', true, 'q=판타지');
    expect(onSearch).toContain('value="판타지"');
    expect(onSearch).not.toContain('aria-current="page"');
  });

  it('keeps home (/) and work detail (/works/[id]) fallback on free/전체', async () => {
    for (const p of ['/', '/works/work-1']) {
      const html = await render(p);
      expect(html).toContain('data-header="reader"');
      expect(html).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/free"[^>]*>무료연재<\/a>/);
      expect(html).toMatch(/<a(?=[^>]*aria-current="page")[^>]*href="\/series\/free"[^>]*>전체<\/a>/);
    }
  });

  it('compact routes have no reader tabs', async () => {
    for (const p of ['/studio', '/admin', '/settings/account']) {
      const html = await render(p);
      expect(html).not.toContain('무료연재');
      expect(html).toContain('data-account="reader"');
      expect(html).toContain('h-14');
    }
  });

  it('viewer route renders no header', async () => {
    expect(await render('/works/a/chapters/b')).toBe('');
  });

  it('guest: login link, no balance', async () => {
    const html = await render('/', false);
    expect(html).toContain('/login');
    expect(html).not.toContain('data-balance');
    expect(html).not.toContain('충전');
  });

  it('balanceSlot replaces default balance', () => {
    m.path = '/';
    m.search = '';
    const html = renderToStaticMarkup(
      React.createElement(ReaderHeaderFrame, {
        brand: 'b',
        account: 'a',
        loggedIn: true,
        balance: 5,
        balanceSlot: React.createElement('i', { 'data-slot': '1' }),
      }),
    );
    expect(html).toContain('data-slot="1"');
    expect(html).not.toContain('data-balance');
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  RECENT_SEARCHES_KEY,
  RECENT_SEARCHES_LIMIT,
  addRecentSearch,
  clearRecentSearches,
  getSearchInputSyncValue,
  parseRecentSearches,
  planSearchSubmit,
  readRecentSearches,
  removeRecentSearch,
  runSearch,
  writeRecentSearches,
} from '@/lib/reader/search-recent';

describe('recent searches (pure)', () => {
  it('uses the agreed storage key and a 10-item cap', () => {
    expect(RECENT_SEARCHES_KEY).toBe('ns.recent-searches');
    expect(RECENT_SEARCHES_LIMIT).toBe(10);
  });

  it('adds newest first, normalizes, and lifts duplicates (case-insensitive) to the front', () => {
    let list: string[] = [];
    list = addRecentSearch(list, '  판타지  ');
    list = addRecentSearch(list, '#회귀');
    list = addRecentSearch(list, 'Romance');
    expect(list).toEqual(['Romance', '회귀', '판타지']);
    list = addRecentSearch(list, '판타지');
    expect(list).toEqual(['판타지', 'Romance', '회귀']);
    list = addRecentSearch(list, 'romance');
    expect(list).toEqual(['romance', '판타지', '회귀']);
    list = addRecentSearch(list, '  회귀　 ');
    expect(list).toEqual(['회귀', 'romance', '판타지']);
  });

  it('keeps only the latest 10', () => {
    let list: string[] = [];
    for (let i = 0; i < 13; i += 1) list = addRecentSearch(list, `검색${i}`);
    expect(list).toHaveLength(10);
    expect(list[0]).toBe('검색12');
    expect(list[9]).toBe('검색3');
  });

  it('ignores empty or too-short terms', () => {
    const list = ['판타지'];
    expect(addRecentSearch(list, '   ')).toEqual(['판타지']);
    expect(addRecentSearch(list, '가')).toEqual(['판타지']);
    expect(addRecentSearch(list, '#')).toEqual(['판타지']);
  });

  it('removes one item by normalized match and clears all', () => {
    const list = ['회귀', 'Romance', '판타지'];
    expect(removeRecentSearch(list, 'romance')).toEqual(['회귀', '판타지']);
    expect(removeRecentSearch(list, '없음')).toEqual(list);
    expect(clearRecentSearches()).toEqual([]);
  });

  it('parses stored JSON defensively (bad JSON, non-arrays, junk entries, dupes, overflow)', () => {
    expect(parseRecentSearches(null)).toEqual([]);
    expect(parseRecentSearches('')).toEqual([]);
    expect(parseRecentSearches('{oops')).toEqual([]);
    expect(parseRecentSearches('{"a":1}')).toEqual([]);
    expect(parseRecentSearches(JSON.stringify(['판타지', 3, null, ' 판타지 ', '가', '회귀']))).toEqual([
      '판타지',
      '회귀',
    ]);
    const many = Array.from({ length: 15 }, (_, i) => `검색${i}`);
    expect(parseRecentSearches(JSON.stringify(many))).toEqual(many.slice(0, 10));
  });

  it('reads/writes storage and silently falls back to an empty list on failure', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(readRecentSearches(storage)).toEqual([]);
    expect(writeRecentSearches(storage, ['판타지', '회귀'])).toBe(true);
    expect(store.get('ns.recent-searches')).toBe('["판타지","회귀"]');
    expect(readRecentSearches(storage)).toEqual(['판타지', '회귀']);

    const broken = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceeded');
      },
    };
    expect(readRecentSearches(broken)).toEqual([]);
    expect(writeRecentSearches(broken, ['판타지'])).toBe(false);
    expect(readRecentSearches(null)).toEqual([]);
    expect(writeRecentSearches(undefined, ['판타지'])).toBe(false);
  });
});

describe('search submit planning', () => {
  it('classifies empty, too-short and searchable input after normalization', () => {
    expect(planSearchSubmit('')).toEqual({ kind: 'empty' });
    expect(planSearchSubmit('   #  ')).toEqual({ kind: 'empty' });
    expect(planSearchSubmit(' 가 ')).toEqual({ kind: 'too_short', term: '가', url: '/search?q=%EA%B0%80' });
    expect(planSearchSubmit('  판타지   회귀 ')).toEqual({ kind: 'ok', term: '판타지 회귀' });
  });

  function deps(result: unknown = { ok: true, term: '판타지', url: '/search?q=%ED%8C%90%ED%83%80%EC%A7%80' }) {
    const calls: string[] = [];
    return {
      calls,
      execute: vi.fn(async (t: string) => {
        calls.push(`execute:${t}`);
        if (result instanceof Error) throw result;
        return result as never;
      }),
      save: vi.fn((t: string) => void calls.push(`save:${t}`)),
      navigate: vi.fn((u: string) => void calls.push(`navigate:${u}`)),
    };
  }

  it('runs the single action, then saves recent, then navigates (in that order) for valid input', async () => {
    const d = deps();
    const outcome = await runSearch('  판타지 ', d);
    expect(outcome).toBe('navigated');
    expect(d.execute).toHaveBeenCalledTimes(1);
    expect(d.calls).toEqual([
      'execute:판타지',
      'save:판타지',
      'navigate:/search?q=%ED%8C%90%ED%83%80%EC%A7%80',
    ]);
  });

  it('does not call the action or navigate for empty input', async () => {
    const d = deps();
    expect(await runSearch('   ', d)).toBe('empty');
    expect(d.calls).toEqual([]);
  });

  it('sends 1-character input to the guidance state without logging or saving', async () => {
    const d = deps();
    expect(await runSearch('가', d)).toBe('too_short');
    expect(d.execute).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
    expect(d.calls).toEqual(['navigate:/search?q=%EA%B0%80']);
  });

  it('still saves and navigates when the action throws (logging is best-effort)', async () => {
    const d = deps(new Error('network'));
    expect(await runSearch('회귀물', d)).toBe('navigated');
    expect(d.calls).toEqual([
      'execute:회귀물',
      'save:회귀물',
      `navigate:/search?q=${encodeURIComponent('회귀물')}`,
    ]);
  });
});

describe('header input sync with /search URL', () => {
  const p = (s: string) => new URLSearchParams(s);
  it('fills the normalized q on /search and clears it for tag filters and other routes', () => {
    expect(getSearchInputSyncValue('/search', p('q=%20판타지%20%20회귀'))).toBe('판타지 회귀');
    expect(getSearchInputSyncValue('/search/', p('q=판타지&tab=works'))).toBe('판타지');
    expect(getSearchInputSyncValue('/search', p('tag=회귀'))).toBe('');
    expect(getSearchInputSyncValue('/search', p('tag=회귀&q=판타지'))).toBe('');
    expect(getSearchInputSyncValue('/search', p(''))).toBe('');
    expect(getSearchInputSyncValue('/', p('q=판타지'))).toBe('');
    expect(getSearchInputSyncValue(null, null)).toBe('');
  });
});

describe('focus-index after removal', () => {
  it('focuses the next item, else the previous, else the input (null)', async () => {
    const { focusIndexAfterRemoval } = await import('@/lib/reader/search-recent');
    expect(focusIndexAfterRemoval(3, 0)).toBe(0);
    expect(focusIndexAfterRemoval(3, 1)).toBe(1);
    expect(focusIndexAfterRemoval(2, 2)).toBe(1);
    expect(focusIndexAfterRemoval(0, 0)).toBeNull();
  });
});

const nav = vi.hoisted(() => ({ path: '/', search: '' }));
const spies = vi.hoisted(() => ({ execute: 0, suggest: 0 }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: () => undefined }),
}));
vi.mock('@/lib/search/actions', () => ({
  executeSearchAction: async () => {
    spies.execute += 1;
    return { ok: false, reason: 'empty' };
  },
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    spies.suggest += 1;
    return {};
  },
}));

describe('SearchEntry / SearchSuggestionsPanel markup', () => {
  async function renderEntry(path: string, search: string, props: Record<string, unknown> = {}) {
    nav.path = path;
    nav.search = search;
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { SearchEntry } = await import('@/components/reader/search-entry');
    return renderToStaticMarkup(React.createElement(SearchEntry, props));
  }

  it('renders the role=search GET form with the UI-SPEC input attributes and makes no request on render', async () => {
    const html = await renderEntry('/', '');
    expect(html).toMatch(/<form[^>]*role="search"/);
    expect(html).toContain('action="/search"');
    expect(html).toContain('method="get"');
    expect(html).toMatch(/<input[^>]*type="search"/);
    expect(html).toContain('name="q"');
    expect(html).toContain('aria-label="검색어"');
    expect(html).toContain('placeholder="작품, 태그, 작가 검색"');
    expect(html.toLowerCase()).toContain('autocomplete="off"');
    expect(html.toLowerCase()).toContain('enterkeyhint="search"');
    expect(html.toLowerCase()).toContain('spellcheck="false"');
    expect(html).not.toContain('role="combobox"');
    expect(html).not.toContain('aria-expanded');
    // Popover panel is closed on first render and nothing is fetched or logged.
    expect(html).not.toContain('검색어 도우미');
    expect(spies.execute).toBe(0);
    expect(spies.suggest).toBe(0);
    // No clear button while empty.
    expect(html).not.toContain('검색어 지우기');
  });

  it('prefills q on /search (with a 44px clear button) and stays empty for tag filters', async () => {
    const withQ = await renderEntry('/search', 'q=판타지');
    expect(withQ).toContain('value="판타지"');
    expect(withQ).toMatch(/aria-label="검색어 지우기"[^>]*class="[^"]*size-11/);
    const tag = await renderEntry('/search', 'tag=회귀');
    expect(tag).not.toContain('value="회귀"');
  });

  it('inline mode renders the panel without recent items on the server (hydration-safe)', async () => {
    const html = await renderEntry('/search', '', { panelMode: 'inline' });
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="검색어 도우미"');
    expect(html).toContain('최근 검색어');
    expect(html).not.toContain('최근 검색어가 없어요.');
    expect(html).not.toContain('전체 삭제');
    expect(html).toContain('추천 검색어');
    expect(html).toContain('입력하는 동안 자동완성은 제공하지 않아요.');
    expect(html).toContain('aria-live="polite"');
  });

  it('inputClassName reaches the form (desktop body input hidden with md:hidden) while the panel stays', async () => {
    const html = await renderEntry('/search', '', { panelMode: 'inline', inputClassName: 'md:hidden' });
    expect(html).toMatch(/<form[^>]*class="[^"]*md:hidden/);
    expect(html).toContain('aria-label="검색어 도우미"');
    const plain = await renderEntry('/search', '', { panelMode: 'inline' });
    expect(plain).not.toContain('md:hidden');
  });

  async function renderPanel(props: Record<string, unknown>) {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const React = await import('react');
    const { SearchSuggestionsPanel } = await import('@/components/reader/search-suggestions');
    const base = {
      recentLoaded: true,
      recent: [],
      suggestions: { status: 'ok', suggestions: [] },
      onSelect: () => undefined,
      onRemove: () => [],
      onClear: () => undefined,
      onFocusInput: () => undefined,
    };
    return renderToStaticMarkup(React.createElement(SearchSuggestionsPanel, { ...base, ...props } as never));
  }

  it('shows recent chips with 44px delete buttons and a clear-all button, separate from recommendations', async () => {
    const html = await renderPanel({
      recent: ['판타지', '회귀'],
      suggestions: {
        status: 'ok',
        suggestions: [
          { term: '로맨스', source: 'featured' },
          { term: '무협', source: 'popular' },
        ],
      },
    });
    expect(html).toContain('전체 삭제');
    expect(html).toMatch(/aria-label="판타지 삭제"[^>]*class="[^"]*size-11/);
    expect(html).toContain('aria-label="회귀 삭제"');
    expect(html).toContain('aria-label="1번 로맨스, 운영"');
    expect(html).toContain('aria-label="2번 무협, 인기"');
    expect(html.indexOf('data-recent-list')).toBeLessThan(html.indexOf('data-suggest-list'));
    expect(html).not.toContain('role="listbox"');
  });

  it('renders empty and error states per section without hiding the other section', async () => {
    const empty = await renderPanel({});
    expect(empty).toContain('최근 검색어가 없어요.');
    expect(empty).not.toContain('전체 삭제');
    expect(empty).toContain('지금은 추천할 검색어가 없어요.');

    const failed = await renderPanel({ recent: ['판타지'], suggestions: { status: 'error' } });
    expect(failed).toContain('추천 검색어를 불러오지 못했어요.');
    expect(failed).toContain('aria-label="판타지 삭제"');
  });
});

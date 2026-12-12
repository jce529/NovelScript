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

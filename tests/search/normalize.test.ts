import { describe, expect, it } from 'vitest';
import {
  SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH, normalizeSearchTerm, normalizeTag, parseSearchParams,
  isSearchableTerm,
} from '../../lib/search/normalize';

describe('normalizeSearchTerm (SEARCH-01)', () => {
  it('trims outer and collapses inner whitespace including full-width spaces', () => {
    expect(normalizeSearchTerm('  \u3000달빛 \u3000  아카데미\t\n ')).toBe('달빛 아카데미');
  });
  it('removes exactly one leading # and re-trims', () => {
    expect(normalizeSearchTerm('#  무협')).toBe('무협');
    expect(normalizeSearchTerm('##무협')).toBe('#무협');
    expect(normalizeSearchTerm('무협#')).toBe('무협#');
  });
  it('cuts to 50 characters by code point before the length check', () => {
    const long = '가'.repeat(80);
    expect(Array.from(normalizeSearchTerm(long))).toHaveLength(SEARCH_MAX_LENGTH);
    expect(Array.from(normalizeSearchTerm('😀'.repeat(60)))).toHaveLength(50);
  });
  it('returns empty string for non-strings and blanks', () => {
    expect(normalizeSearchTerm(undefined)).toBe('');
    expect(normalizeSearchTerm(null)).toBe('');
    expect(normalizeSearchTerm('   #  ')).toBe('');
  });
  it('requires two characters after normalization', () => {
    expect(SEARCH_MIN_LENGTH).toBe(2);
    expect(isSearchableTerm('가')).toBe(false);
    expect(isSearchableTerm('')).toBe(false);
    expect(isSearchableTerm('가나')).toBe(true);
    expect(isSearchableTerm('😀😀')).toBe(true);
  });
});

describe('normalizeTag', () => {
  it('lowercases ASCII, strips one leading #, accepts Korean/digits/underscore', () => {
    expect(normalizeTag('#Fantasy_1')).toBe('fantasy_1');
    expect(normalizeTag('  회귀  ')).toBe('회귀');
    // mirrors SQL lower(search_normalize_term(x))
    expect(normalizeTag('# Tag')).toBe('tag');
    expect(normalizeSearchTerm('달빛\u200B\u200B검')).toBe('달빛 검');
  });
  it('rejects empty, too long, inner whitespace and symbols', () => {
    expect(normalizeTag('')).toBeNull();
    expect(normalizeTag('가'.repeat(21))).toBeNull();
    expect(normalizeTag('가'.repeat(20))).toBe('가'.repeat(20));
    expect(normalizeTag('a b')).toBeNull();
    for (const bad of ['a,b', 'a!', '😀', 'a-b', "a'b", '##a']) expect(normalizeTag(bad)).toBeNull();
    expect(normalizeTag(undefined)).toBeNull();
  });
});

describe('parseSearchParams', () => {
  it('defaults to all tab and page 1 for a valid q', () => {
    expect(parseSearchParams({ q: ' 달빛 ' })).toEqual({ mode: 'query', status: 'ok', q: '달빛', tab: 'all', page: 1 });
  });
  it('keeps a one-character q as too_short and empty as empty', () => {
    expect(parseSearchParams({ q: '가' })).toMatchObject({ mode: 'query', status: 'too_short', q: '가' });
    expect(parseSearchParams({ q: '  ' })).toMatchObject({ mode: 'query', status: 'empty', q: '' });
    expect(parseSearchParams({})).toMatchObject({ mode: 'query', status: 'empty' });
  });
  it('maps unknown tab to all and takes the first array value', () => {
    expect(parseSearchParams({ q: '달빛', tab: 'bogus' })).toMatchObject({ tab: 'all' });
    expect(parseSearchParams({ q: ['달빛', 'x'], tab: ['tags'] })).toMatchObject({ q: '달빛', tab: 'tags' });
  });
  it('parses page only on the works tab', () => {
    expect(parseSearchParams({ q: '달빛', tab: 'works', page: '3' })).toMatchObject({ page: 3 });
    expect(parseSearchParams({ q: '달빛', tab: 'tags', page: '3' })).toMatchObject({ page: 1 });
    expect(parseSearchParams({ q: '달빛', tab: 'all', page: '3' })).toMatchObject({ page: 1 });
    for (const bad of ['0', '-2', '1.5', 'abc', '', '1e2', '99999999999999999999'])
      expect(parseSearchParams({ q: '달빛', tab: 'works', page: bad })).toMatchObject({ page: 1 });
  });
  it('tag mode ignores q/tab and requires a valid exact tag', () => {
    expect(parseSearchParams({ tag: '#회귀', q: '달빛', tab: 'works', page: '2' }))
      .toEqual({ mode: 'tag', tag: '회귀', page: 1 });
    expect(parseSearchParams({ tag: 'a b' })).toEqual({ mode: 'tag', tag: null, page: 1 });
  });
});

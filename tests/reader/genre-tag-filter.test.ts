(globalThis as { self?: unknown }).self ??= globalThis;
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import {
  GenreTagFilter, GenreTagPanel, filterDoneLabel, filterTriggerLabel, toggleGenre, toggleTag,
  type GenreTagFilterProps,
} from '@/components/reader/genre-tag-filter';
import { MAX_FILTER_TAGS, parseGenres, parseTags, writeSelection } from '@/lib/reader/genre-tag-filter';
import { GENRES } from '@/lib/works/genres';

type El = { type?: unknown; props?: Record<string, unknown> };
function find(node: unknown, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((child) => find(child, match, out));
  else if (node && typeof node === 'object') {
    const el = node as El;
    if (match(el)) out.push(el);
    find(el.props?.children, match, out);
  }
  return out;
}
const slot = (name: string) => (el: El) => el.props?.['data-slot'] === name;

describe('주소 규칙', () => {
  it('예전 genre 주소와 쉼표로 이은 여러 값을 읽고, 모르는 값과 중복은 뺀다', () => {
    expect(parseGenres('판타지')).toEqual(['판타지']);
    expect(parseGenres('판타지,무협,없는장르,판타지, SF ')).toEqual(['판타지', '무협', 'SF']);
    expect(parseGenres('미스터리/스릴러')).toEqual(['미스터리/스릴러']);
    expect(parseGenres(['무협', '판타지'])).toEqual(['무협']);
    for (const empty of [undefined, null, '', '전체', []]) expect(parseGenres(empty)).toEqual([]);
  });

  it('태그는 규칙에 맞는 것만 소문자로 남기고 10개까지 읽는다', () => {
    expect(parseTags('회귀,#성장,SwordMan,성 장,a;drop,회귀,')).toEqual(['회귀', '성장', 'swordman']);
    expect(parseTags('tag0.eq.x)')).toEqual([]);
    expect(parseTags(Array.from({ length: 20 }, (_, i) => `t${i}`).join(','))).toHaveLength(MAX_FILTER_TAGS);
  });

  it('적은 주소를 다시 읽으면 같은 선택이 되고, 비우면 항목이 사라진다', () => {
    const params = new URLSearchParams('sort=popular');
    writeSelection(params, { genres: ['미스터리/스릴러', 'SF'], tags: ['회귀', '성장'] });
    const back = new URLSearchParams(params.toString());
    expect(parseGenres(back.get('genre'))).toEqual(['미스터리/스릴러', 'SF']);
    expect(parseTags(back.get('tag'))).toEqual(['회귀', '성장']);
    writeSelection(back, { genres: [], tags: [] });
    expect(back.toString()).toBe('sort=popular');
  });
});

describe('고르기 도우미', () => {
  it('버튼과 완료 문구', () => {
    expect(filterTriggerLabel({ genres: [], tags: [] })).toBe('장르·태그 전체');
    expect(filterTriggerLabel({ genres: ['무협'], tags: ['회귀'] })).toBe('장르·태그 2개');
    expect(filterDoneLabel(1234, false)).toBe('작품 1,234개 보기');
    expect(filterDoneLabel(0, false)).toBe('작품 0개 보기');
    expect(filterDoneLabel(null, false)).toBe('작품 보기');
    expect(filterDoneLabel(3, true)).toBe('작품을 찾고 있어요…');
  });

  it('다시 누르면 빠지고, 태그는 10개를 넘겨 고르지 않는다', () => {
    const one = toggleGenre({ genres: [], tags: [] }, '무협');
    expect(one.genres).toEqual(['무협']);
    expect(toggleGenre(one, '무협').genres).toEqual([]);
    const full = { genres: [], tags: Array.from({ length: MAX_FILTER_TAGS }, (_, i) => `t${i}`) };
    expect(toggleTag(full, '더')).toBe(full);
    expect(toggleTag(full, 't0').tags).toHaveLength(MAX_FILTER_TAGS - 1);
  });
});

describe('GenreTagPanel', () => {
  const render = (over: Partial<React.ComponentProps<typeof GenreTagPanel>> = {}) => renderToStaticMarkup(
    React.createElement(GenreTagPanel, {
      id: 'p', genres: GENRES, popularTags: ['회귀', '성장'], selection: { genres: ['무협'], tags: ['희귀태그'] },
      doneLabel: '작품 3개 보기', onToggleGenre: vi.fn(), onToggleTag: vi.fn(), onDone: vi.fn(), ...over,
    }),
  );

  it('검색창, 장르 13개, 많이 쓰는 태그와 이미 고른 태그, 완료 버튼을 이름과 함께 보여 준다', () => {
    const html = render();
    expect(html).toContain('aria-label="장르·태그 고르기"');
    expect(html).toContain('aria-label="장르나 태그 검색"');
    expect(html).toContain('많이 쓰는 태그');
    for (const value of [...GENRES, '회귀', '성장', '희귀태그']) expect(html).toContain(`data-filter-option="${value}"`);
    expect(html).toMatch(/aria-pressed="true"[^>]*data-filter-option="무협"/);
    expect(html).toMatch(/aria-pressed="true"[^>]*data-filter-option="희귀태그"/);
    expect(html).toMatch(/aria-pressed="false"[^>]*data-filter-option="회귀"/);
    expect(html).toContain('작품 3개 보기');
    expect(html.match(/<button/g)!.length).toBe(html.match(/min-h-11/g)!.length);
  });

  it('태그 10개를 고르면 나머지 태그를 막고 까닭을 알려 준다', () => {
    const tags = Array.from({ length: MAX_FILTER_TAGS }, (_, i) => `t${i}`);
    const html = render({ selection: { genres: [], tags } });
    expect(html).toMatch(/disabled=""[^>]*data-filter-option="회귀"/);
    expect(html).not.toMatch(/disabled=""[^>]*data-filter-option="t0"/);
    expect(html).toContain('태그는 10개까지 고를 수 있어요.');
  });
});

/** jsdom이 없어 훅을 대신 들고 다시 그리며 누르는 동작을 확인한다. */
function mount(initial: Omit<GenreTagFilterProps, 'onChange'>) {
  const cells: unknown[] = [];
  const refs: { current: unknown }[] = [];
  let index = 0;
  let refIndex = 0;
  const onChange = vi.fn<GenreTagFilterProps['onChange']>();
  vi.spyOn(React, 'useState').mockImplementation(((init: unknown) => {
    const i = index++;
    if (!(i in cells)) cells[i] = init;
    return [cells[i], (next: unknown) => { cells[i] = next; }];
  }) as never);
  vi.spyOn(React, 'useRef').mockImplementation((() => (refs[refIndex++] ??= { current: null })) as never);
  vi.spyOn(React, 'useId').mockReturnValue('id');
  vi.spyOn(React, 'useEffect').mockImplementation(() => {});
  vi.spyOn(React, 'useTransition').mockReturnValue([false, (run) => { void run(); }]);
  vi.spyOn(React, 'useOptimistic').mockImplementation(((value: unknown) => [value, () => {}]) as never);
  let props = initial;
  return {
    onChange,
    refs,
    render(over: Partial<GenreTagFilterProps> = {}) {
      props = { ...props, ...over };
      index = 0;
      refIndex = 0;
      return GenreTagFilter({ ...props, onChange });
    },
  };
}

describe('GenreTagFilter 동작', () => {
  const none = { genres: [], tags: [] };
  const base = { genres: GENRES, popularTags: ['회귀'], selection: none, resultCount: 3 };
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it('버튼으로 펼치고, 완료 버튼과 Esc로 접으며 초점을 버튼으로 돌려준다', () => {
    const view = mount(base);
    const trigger = find(view.render(), slot('genre-tag-trigger'))[0];
    expect(trigger.props?.['aria-expanded']).toBe(false);
    (trigger.props?.onClick as () => void)();

    let tree = view.render();
    const focus = vi.fn();
    view.refs[0].current = { focus };
    expect(find(tree, slot('genre-tag-trigger'))[0].props).toMatchObject({ 'aria-expanded': true, 'aria-controls': 'id' });
    (find(tree, (el) => el.type === GenreTagPanel)[0].props?.onDone as () => void)();
    expect(focus).toHaveBeenCalledTimes(1);
    tree = view.render();
    expect(find(tree, (el) => el.type === GenreTagPanel)).toHaveLength(0);

    (find(tree, slot('genre-tag-trigger'))[0].props?.onClick as () => void)();
    const preventDefault = vi.fn();
    (find(view.render(), slot('genre-tag-filter'))[0].props?.onKeyDown as (e: unknown) => void)(
      { key: 'Escape', nativeEvent: { isComposing: false }, preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(focus).toHaveBeenCalledTimes(2);
    expect(find(view.render(), (el) => el.type === GenreTagPanel)).toHaveLength(0);
  });

  it('펼친 동안 첫 선택만 뒤로 가기 기록을 만들고, 그다음부터는 같은 기록을 바꾼다', () => {
    const view = mount(base);
    (find(view.render(), slot('genre-tag-trigger'))[0].props?.onClick as () => void)();
    const panel = (over?: Partial<GenreTagFilterProps>) =>
      find(view.render(over), (el) => el.type === GenreTagPanel)[0].props as unknown as React.ComponentProps<typeof GenreTagPanel>;

    panel().onToggleGenre('무협');
    expect(view.onChange).toHaveBeenLastCalledWith({ genres: ['무협'], tags: [] }, { replace: false });
    panel({ selection: { genres: ['무협'], tags: [] } }).onToggleTag('회귀');
    expect(view.onChange).toHaveBeenLastCalledWith({ genres: ['무협'], tags: ['회귀'] }, { replace: true });
  });

  it('칩 ×로 하나씩, 모두 지우기로 전부 빼고 초점을 옆 칩이나 버튼에 둔다', () => {
    const view = mount({ ...base, selection: { genres: ['무협'], tags: ['회귀'] } });
    const tree = view.render();
    const triggerFocus = vi.fn();
    view.refs[0].current = { focus: triggerFocus };
    const chips = find(tree, (el) => Boolean(el.props?.['data-filter-chip']));
    expect(chips.map((c) => c.props?.['aria-label'])).toEqual(['무협 빼기', '회귀 빼기']);

    const neighborFocus = vi.fn();
    const neighbor = { hasAttribute: () => true, focus: neighborFocus };
    (chips[0].props?.onClick as (e: unknown) => void)({ currentTarget: { nextElementSibling: neighbor, previousElementSibling: null } });
    expect(view.onChange).toHaveBeenLastCalledWith({ genres: [], tags: ['회귀'] }, { replace: false });
    expect(neighborFocus).toHaveBeenCalledTimes(1);

    (find(tree, slot('genre-tag-clear'))[0].props?.onClick as () => void)();
    expect(view.onChange).toHaveBeenLastCalledWith({ genres: [], tags: [] }, { replace: false });
    expect(triggerFocus).toHaveBeenCalledTimes(1);
  });
});

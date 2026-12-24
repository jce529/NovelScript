import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * 27-06 검색어 운영 (SEARCH-02, D-04/D-05). app/admin/search/actions.ts is a public POST
 * endpoint: these tests call it directly with the session and privileged clients mocked at
 * the module boundary and assert re-authorization, input validation, exact RPC binding and
 * error-code mapping. Pure editor rules and the reader-identical preview are tested too.
 * Rendering, focus and responsive layout are manual UAT.
 */

const h = vi.hoisted(() => ({
  sessionUserId: null as string | null,
  isAdmin: true,
  authDown: false,
  rpcError: null as { message: string; code?: string } | null,
  rpcData: null as unknown,
  rpcThrows: false,
  featuredRows: [] as unknown,
  settings: null as unknown,
  rpc: null as unknown as ReturnType<typeof import('vitest').vi.fn>,
  revalidatePath: null as unknown as ReturnType<typeof import('vitest').vi.fn>,
}));

vi.mock('next/cache', () => {
  h.revalidatePath = vi.fn();
  return { revalidatePath: h.revalidatePath };
});
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND'); }),
  unstable_rethrow: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () =>
        h.sessionUserId
          ? { data: { user: { id: h.sessionUserId } }, error: null }
          : { data: { user: null }, error: { message: 'no session' } },
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => {
  h.rpc = vi.fn(async () => {
    if (h.rpcThrows) throw new Error('network');
    return h.rpcError ? { data: null, error: h.rpcError } : { data: h.rpcData, error: null };
  });
  return {
    createAdminClient: () => ({
      rpc: h.rpc,
      from: (table: string) => {
        const builder = {
          select: () => builder,
          eq: () => builder,
          is: () => builder,
          order: async () => ({ data: h.featuredRows, error: null }),
          maybeSingle: async () => {
            if (h.authDown) return { data: null, error: { message: 'down' } };
            if (table === 'search_settings') return { data: h.settings, error: null };
            if (table === 'profiles') return { data: { id: h.sessionUserId, role: 'reader', deleted_at: null }, error: null };
            return { data: h.isAdmin ? { id: 'membership' } : null, error: null };
          },
        };
        return builder;
      },
    }),
  };
});

import * as searchActions from '../../app/admin/search/actions';
import {
  addSearchFeaturedTermAction,
  deleteSearchFeaturedTermAction,
  moveSearchFeaturedTermAction,
  saveSearchFeaturedSlotsAction,
  setSearchTermHiddenAction,
} from '../../app/admin/search/actions';
import {
  FEATURED_SLOT_OPTIONS,
  featuredProblemMessage,
  mapFeaturedRows,
  focusAfterMove,
  focusAfterRemove,
  focusAfterToggle,
  mapModerationRows,
  moveTerm,
  normalizeHiddenTerm,
  popularFromModeration,
  previewSuggestions,
  ratioLabel,
  validateFeaturedTerm,
  type ModerationRow,
} from '../../lib/admin/search-operations';
import { composeSuggestions } from '../../lib/search/queries';
import { ADMIN_NAV_ITEMS, isAdminNavActive } from '../../components/admin/admin-nav';

const adminId = '10000000-0000-4000-8000-000000000003';
const rows = (...terms: string[]) => terms.map((term, i) => ({ term, position: i + 1 }));

beforeEach(() => {
  h.sessionUserId = adminId;
  h.isAdmin = true;
  h.authDown = false;
  h.rpcError = null;
  h.rpcData = null;
  h.rpcThrows = false;
  h.rpc.mockClear();
  h.revalidatePath.mockClear();
});

describe('authorization on every action (direct POST)', () => {
  const calls: [string, () => Promise<{ ok: boolean; error?: string }>][] = [
    ['slots', () => saveSearchFeaturedSlotsAction(2)],
    ['add', () => addSearchFeaturedTermAction('무협 완결')],
    ['move', () => moveSearchFeaturedTermAction('무협', 'up')],
    ['delete', () => deleteSearchFeaturedTermAction('무협')],
    ['hide', () => setSearchTermHiddenAction('욕설', true)],
    ['unhide', () => setSearchTermHiddenAction('욕설', false)],
  ];

  it.each(calls)('%s: anonymous caller gets not_found and nothing is written', async (_name, call) => {
    h.sessionUserId = null;
    expect(await call()).toEqual({ ok: false, error: 'not_found' });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(calls)('%s: signed-in non-admin gets not_found and nothing is written', async (_name, call) => {
    h.isAdmin = false;
    expect(await call()).toEqual({ ok: false, error: 'not_found' });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it('authorization backend failure is unavailable, not a write', async () => {
    h.authDown = true;
    expect(await saveSearchFeaturedSlotsAction(3)).toEqual({ ok: false, error: 'unavailable' });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('a membership revoked between page load and action is caught by the DB too', async () => {
    h.rpcError = { message: 'admin_required', code: '42501' };
    expect(await addSearchFeaturedTermAction('무협')).toEqual({ ok: false, error: 'not_found' });
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it('the module exports only async server actions', () => {
    for (const [name, value] of Object.entries(searchActions)) {
      expect(typeof value, name).toBe('function');
      expect(value.constructor.name, name).toBe('AsyncFunction');
    }
    const source = readFileSync(path.resolve(__dirname, '../../app/admin/search/actions.ts'), 'utf8');
    expect(source.startsWith("'use server';")).toBe(true);
  });
});

describe('ratio (featured slots) — saved only on the button', () => {
  it.each(FEATURED_SLOT_OPTIONS)('accepts %i and calls save_search_featured_slots once', async (k) => {
    h.rpcData = k;
    expect(await saveSearchFeaturedSlotsAction(k)).toEqual({ ok: true, data: { featuredSlots: k } });
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith('save_search_featured_slots', { p_slots: k });
    expect(h.revalidatePath).toHaveBeenCalledWith('/admin/search');
  });

  it.each([-1, 6, 2.5, '3', null, undefined, Number.NaN])('rejects %p before any RPC', async (bad) => {
    const result = await saveSearchFeaturedSlotsAction(bad as number);
    expect(result).toMatchObject({ ok: false, error: 'validation_failed', fieldErrors: { slots: 'range' } });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('maps the DB range re-check to validation_failed', async () => {
    h.rpcError = { message: 'invalid_slots', code: '22023' };
    expect(await saveSearchFeaturedSlotsAction(3)).toMatchObject({ ok: false, error: 'validation_failed' });
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it('unknown DB failures and thrown errors become unavailable (no raw message)', async () => {
    h.rpcError = { message: 'relation "secret" does not exist' };
    expect(await saveSearchFeaturedSlotsAction(3)).toEqual({ ok: false, error: 'unavailable' });
    h.rpcError = null;
    h.rpcThrows = true;
    expect(await saveSearchFeaturedSlotsAction(3)).toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('featured terms — add / move / delete each save immediately', () => {
  it('add normalizes like the reader search box (spaces, leading #) and keeps inner spaces', async () => {
    h.rpcData = rows('판타지', '무협 완결');
    const result = await addSearchFeaturedTermAction('  #무협 　 완결  ');
    expect(h.rpc).toHaveBeenCalledWith('add_search_featured_term', { p_term: '무협 완결' });
    expect(result).toEqual({ ok: true, data: { terms: ['판타지', '무협 완결'] } });
    expect(h.revalidatePath).toHaveBeenCalledWith('/admin/search');
  });

  it.each(['', ' ', '가', '#가', 'a'.repeat(21), 123, null, 'x'.repeat(500)])(
    'add rejects %p as length before any RPC',
    async (bad) => {
      expect(await addSearchFeaturedTermAction(bad as string)).toMatchObject({
        ok: false,
        error: 'validation_failed',
        fieldErrors: { term: 'length' },
      });
      expect(h.rpc).not.toHaveBeenCalled();
    },
  );

  it('accepts exactly 2 and 20 characters', async () => {
    h.rpcData = rows('무협');
    expect((await addSearchFeaturedTermAction('무협')).ok).toBe(true);
    h.rpcData = rows('가'.repeat(20));
    expect((await addSearchFeaturedTermAction('가'.repeat(20))).ok).toBe(true);
  });

  it.each([
    ['duplicate_term', '23505', 'duplicate'],
    ['too_many_terms', '22023', 'limit'],
    ['invalid_term', '22023', 'length'],
  ])('maps DB %s to fieldErrors.term=%s', async (message, code, problem) => {
    h.rpcError = { message, code };
    expect(await addSearchFeaturedTermAction('무협')).toEqual({
      ok: false,
      error: 'validation_failed',
      fieldErrors: { term: problem },
    });
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it('move sends the direction and returns the atomic DB order', async () => {
    h.rpcData = [{ term: '무협', position: 1 }, { term: '판타지', position: 2 }];
    const result = await moveSearchFeaturedTermAction('무협', 'up');
    expect(h.rpc).toHaveBeenCalledWith('move_search_featured_term', { p_term: '무협', p_direction: 'up' });
    expect(result).toEqual({ ok: true, data: { terms: ['무협', '판타지'] } });
  });

  it('move orders by position even if rows arrive unordered', async () => {
    h.rpcData = [{ term: 'B', position: 2 }, { term: 'A', position: 1 }];
    expect(await moveSearchFeaturedTermAction('AB', 'down')).toEqual({ ok: true, data: { terms: ['A', 'B'] } });
  });

  it.each(['left', '', null, 'UP'])('move rejects direction %p', async (bad) => {
    expect(await moveSearchFeaturedTermAction('무협', bad as 'up')).toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('delete returns the renumbered list', async () => {
    h.rpcData = rows('판타지');
    expect(await deleteSearchFeaturedTermAction('무협')).toEqual({ ok: true, data: { terms: ['판타지'] } });
    expect(h.rpc).toHaveBeenCalledWith('delete_search_featured_term', { p_term: '무협' });
  });

  it('a term already gone (another admin) is stale_target, not success', async () => {
    h.rpcError = { message: 'term_not_found', code: '22023' };
    expect(await deleteSearchFeaturedTermAction('무협')).toEqual({ ok: false, error: 'stale_target' });
    expect(await moveSearchFeaturedTermAction('무협', 'down')).toEqual({ ok: false, error: 'stale_target' });
  });

  it('a malformed RPC payload is unavailable', async () => {
    h.rpcData = [{ term: 1 }];
    expect(await deleteSearchFeaturedTermAction('무협')).toEqual({ ok: false, error: 'unavailable' });
  });
});

describe('hidden popular terms (D-05)', () => {
  it('hide stores the normalized lower-cased term', async () => {
    h.rpcData = true;
    expect(await setSearchTermHiddenAction('  #ABC 욕설 ', true)).toEqual({
      ok: true,
      data: { term: 'abc 욕설', hidden: true },
    });
    expect(h.rpc).toHaveBeenCalledWith('set_search_term_hidden', { p_term: 'abc 욕설', p_hidden: true });
    expect(h.revalidatePath).toHaveBeenCalledWith('/admin/search');
  });

  it('unhide passes p_hidden=false', async () => {
    h.rpcData = false;
    expect(await setSearchTermHiddenAction('욕설', false)).toEqual({ ok: true, data: { term: '욕설', hidden: false } });
    expect(h.rpc).toHaveBeenCalledWith('set_search_term_hidden', { p_term: '욕설', p_hidden: false });
  });

  it.each([
    ['가', true],
    ['a'.repeat(51), true],
    [42, true],
    ['욕설', 'yes'],
    ['욕설', null],
  ])('rejects term=%p hidden=%p before any RPC', async (term, hidden) => {
    expect(await setSearchTermHiddenAction(term as string, hidden as boolean)).toMatchObject({
      ok: false,
      error: 'validation_failed',
    });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('hidden terms drop out of the reader preview immediately', () => {
    const moderation: ModerationRow[] = [
      { term: '욕설', searchCount: 40, hidden: false, hiddenAt: null },
      { term: '회귀', searchCount: 30, hidden: false, hiddenAt: null },
      { term: '헌터', searchCount: 20, hidden: false, hiddenAt: null },
    ];
    const before = previewSuggestions({ featured: [], moderation, featuredSlots: 0 }).map((s) => s.term);
    expect(before).toEqual(['욕설', '회귀', '헌터']);
    const hidden = moderation.map((r) => (r.term === '욕설' ? { ...r, hidden: true } : r));
    const after = previewSuggestions({ featured: [], moderation: hidden, featuredSlots: 0 }).map((s) => s.term);
    expect(after).toEqual(['회귀', '헌터']);
  });
});

describe('pure editor rules', () => {
  it('validateFeaturedTerm flags duplicates case-insensitively and the 20-term cap', () => {
    expect(validateFeaturedTerm('ABC', ['abc'])).toEqual({ ok: false, problem: 'duplicate' });
    const full = Array.from({ length: 20 }, (_, i) => `term${i}`);
    expect(validateFeaturedTerm('새 검색어', full)).toEqual({ ok: false, problem: 'limit' });
    expect(validateFeaturedTerm(' #무협  완결 ', [])).toEqual({ ok: true, term: '무협 완결' });
  });

  it('normalizeHiddenTerm lower-cases and enforces 2..50', () => {
    expect(normalizeHiddenTerm(' #Foo  Bar ')).toBe('foo bar');
    expect(normalizeHiddenTerm('x')).toBeNull();
    expect(normalizeHiddenTerm('가'.repeat(50))).toBe('가'.repeat(50));
  });

  it('moveTerm swaps neighbours and ignores edge moves', () => {
    expect(moveTerm(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveTerm(['a', 'b', 'c'], 'b', 'down')).toEqual(['a', 'c', 'b']);
    expect(moveTerm(['a', 'b'], 'a', 'up')).toEqual(['a', 'b']);
    expect(moveTerm(['a', 'b'], 'b', 'down')).toEqual(['a', 'b']);
  });

  it('ratio options are the six 5-slot splits with UI copy', () => {
    expect(FEATURED_SLOT_OPTIONS).toEqual([0, 1, 2, 3, 4, 5]);
    expect(ratioLabel(3)).toBe('운영 3 : 인기 2');
    expect(ratioLabel(0)).toBe('운영 0 : 인기 5');
  });

  it('problem codes map to UI-SPEC copy', () => {
    expect(featuredProblemMessage('length')).toBe('검색어는 2~20자로 입력해 주세요.');
    expect(featuredProblemMessage('duplicate')).toBe('이미 등록한 검색어예요.');
    expect(featuredProblemMessage('limit')).toBe('운영 선정어는 최대 20개까지 등록할 수 있어요.');
    expect(featuredProblemMessage(undefined)).toBe('저장하지 못했어요. 다시 시도해 주세요.');
  });

  it('popularFromModeration matches list_popular_search_terms filter and order', () => {
    const list: ModerationRow[] = [
      { term: 'b', searchCount: 5, hidden: false, hiddenAt: null },
      { term: 'a', searchCount: 5, hidden: false, hiddenAt: null },
      { term: 'c', searchCount: 9, hidden: false, hiddenAt: null },
      { term: 'd', searchCount: 9, hidden: true, hiddenAt: '2026-12-12T00:00:00Z' },
      { term: 'e', searchCount: 0, hidden: true, hiddenAt: '2026-12-12T00:00:00Z' },
    ];
    expect(popularFromModeration(list)).toEqual(['c', 'a', 'b']);
  });

  it('preview is exactly the reader composition (composeSuggestions) with the selected ratio', () => {
    const featured = ['운영1', '운영2', '운영3', '운영4'];
    const moderation: ModerationRow[] = [
      { term: '인기1', searchCount: 9, hidden: false, hiddenAt: null },
      { term: '인기2', searchCount: 8, hidden: false, hiddenAt: null },
      { term: '인기3', searchCount: 7, hidden: false, hiddenAt: null },
    ];
    for (const k of FEATURED_SLOT_OPTIONS) {
      expect(previewSuggestions({ featured, moderation, featuredSlots: k })).toEqual(
        composeSuggestions({ featured, popular: ['인기1', '인기2', '인기3'], featuredSlots: k }),
      );
    }
    const def = previewSuggestions({ featured, moderation, featuredSlots: 3 });
    expect(def.map((s) => `${s.source}:${s.term}`)).toEqual([
      'featured:운영1', 'featured:운영2', 'featured:운영3', 'popular:인기1', 'popular:인기2',
    ]);
  });

  it('row mappers reject bad shapes', () => {
    expect(mapFeaturedRows(null)).toBeNull();
    expect(mapFeaturedRows([{ term: 'a' }])).toBeNull();
    expect(mapModerationRows([{ term: 'a', search_count: '7', hidden: false, hidden_at: null }])).toEqual([
      { term: 'a', searchCount: 7, hidden: false, hiddenAt: null },
    ]);
    expect(mapModerationRows([{ term: 'a', hidden: 'no' }])).toBeNull();
  });
});

describe('/admin/search page loader and admin entry link', () => {
  type El = { type: unknown; props: Record<string, unknown> };
  const findProps = (node: unknown, type: unknown): Record<string, unknown> | null => {
    if (!node || typeof node !== 'object') return null;
    const el = node as El;
    if (el.type === type) return el.props;
    const children = el.props?.children;
    for (const child of Array.isArray(children) ? children : [children]) {
      const hit = findProps(child, type);
      if (hit) return hit;
    }
    return null;
  };

  beforeEach(() => {
    h.featuredRows = [];
    h.settings = null;
  });

  it('non-admin gets the standard 404 before any search data is read', async () => {
    const { default: Page } = await import('../../app/admin/search/page');
    h.isAdmin = false;
    await expect(Page()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('admin load passes saved ratio, ordered featured terms and moderation rows to the editor', async () => {
    const { default: Page } = await import('../../app/admin/search/page');
    const { SearchOperations } = await import('../../components/admin/search-operations');
    h.settings = { featured_slots: 1 };
    h.featuredRows = [{ term: 'B', position: 2 }, { term: 'A', position: 1 }];
    h.rpcData = [{ term: '욕설', search_count: 9, hidden: true, hidden_at: '2026-12-12T00:00:00Z' }];
    const tree = await Page();
    expect(h.rpc).toHaveBeenCalledWith('list_search_term_moderation', { p_limit: 50 });
    expect(findProps(tree, SearchOperations)).toEqual({
      featuredSlots: 1,
      featured: ['A', 'B'],
      moderation: [{ term: '욕설', searchCount: 9, hidden: true, hiddenAt: '2026-12-12T00:00:00Z' }],
    });
  });

  it('missing settings row falls back to the default 3 : 2 split', async () => {
    const { default: Page } = await import('../../app/admin/search/page');
    const { SearchOperations } = await import('../../components/admin/search-operations');
    h.rpcData = [];
    expect(findProps(await Page(), SearchOperations)).toMatchObject({ featuredSlots: 3, featured: [] });
  });

  it('a failed moderation read surfaces as a load error (error boundary), not an empty list', async () => {
    const { default: Page } = await import('../../app/admin/search/page');
    h.rpcError = { message: 'boom' };
    await expect(Page()).rejects.toThrow('admin_search_operations_unavailable');
  });

  it('the 검색어 운영 entry lives in the admin layout nav, leaving the queue page untouched (Phase 29)', () => {
    const layout = readFileSync(path.resolve(__dirname, '../../app/admin/layout.tsx'), 'utf8');
    expect(layout).toMatch(/<AdminNav \/>/);
    const page = readFileSync(path.resolve(__dirname, '../../app/admin/page.tsx'), 'utf8');
    expect(page).not.toMatch(/admin\/search|검색어 운영/);
    expect(ADMIN_NAV_ITEMS).toEqual([
      { href: '/admin', label: '신고 관리' },
      { href: '/admin/search', label: '검색어 운영' },
      { href: '/admin/refunds', label: '환불' },
    ]);
  });

  it('marks the current admin section only', () => {
    expect(isAdminNavActive('/admin', '/admin')).toBe(true);
    expect(isAdminNavActive('/admin/search', '/admin')).toBe(false);
    expect(isAdminNavActive('/admin/search', '/admin/search')).toBe(true);
    expect(isAdminNavActive('/admin/searching', '/admin/search')).toBe(false);
  });
});

describe('focus targets after admin actions (BUG-01)', () => {
  it('keeps focus on the moved row, switching direction at an edge', () => {
    expect(focusAfterMove(['b', 'a', 'c'], 'b', 'up')).toEqual({ kind: 'down', term: 'b' });
    expect(focusAfterMove(['a', 'b', 'c'], 'b', 'up')).toEqual({ kind: 'up', term: 'b' });
    expect(focusAfterMove(['a', 'c', 'b'], 'b', 'down')).toEqual({ kind: 'up', term: 'b' });
    expect(focusAfterMove(['a', 'b', 'c'], 'B', 'down')).toEqual({ kind: 'down', term: 'b' });
    expect(focusAfterMove(['only'], 'only', 'up')).toEqual({ kind: 'remove', term: 'only' });
    expect(focusAfterMove(['a'], 'gone', 'up')).toEqual({ kind: 'input' });
  });
  it('focuses the next row after delete, the new last row at the end, or the input when empty', () => {
    expect(focusAfterRemove(['a', 'b', 'c'], 'b', ['a', 'c'])).toEqual({ kind: 'remove', term: 'c' });
    expect(focusAfterRemove(['a', 'b'], 'b', ['a'])).toEqual({ kind: 'remove', term: 'a' });
    expect(focusAfterRemove(['a'], 'a', [])).toEqual({ kind: 'input' });
  });
  it('keeps focus on the same row toggle after hide/unhide', () => {
    expect(focusAfterToggle('uat인기')).toEqual({ kind: 'hide', term: 'uat인기' });
  });
});

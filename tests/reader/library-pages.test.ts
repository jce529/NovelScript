(globalThis as { self?: unknown }).self ??= globalThis;
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const m = vi.hoisted(() => ({
  listReading: vi.fn(),
  listFavorites: vi.fn(),
  setHidden: vi.fn(),
  getUser: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/library',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('sonner', () => ({ toast: m.toast }));
vi.mock('@/components/layout/site-header', () => ({ SiteHeader: async () => null }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: m.getUser } }),
}));
vi.mock('@/lib/reader/library-reading', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/reader/library-reading')>()),
  listLibraryReading: m.listReading,
  setLibraryReadingHidden: m.setHidden,
}));
vi.mock('@/lib/reader/library-favorites', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/reader/library-favorites')>()),
  listLibraryFavorites: m.listFavorites,
}));

import { LibraryContent, buildLibraryLoadMoreHref, buildLibraryLoginHref } from '@/app/library/library-content';
import { setReadingHiddenAction } from '@/app/library/actions';
import { formatRelativeTime } from '@/components/reader/library-row';
import {
  READING_HIDE_FAILURE,
  READING_HIDE_TOAST,
  READING_RESTORE_TOAST,
  buildReadingMeta,
  createReadingHideController,
  type ReadingHideDeps,
} from '@/components/reader/library-reading-list';
import { buildFavoriteMeta, buildFavoritesSortHref } from '@/components/reader/library-favorites-list';
import type { LibraryReadingItem } from '@/lib/reader/library-reading';
import type { LibraryFavoriteItem } from '@/lib/reader/library-favorites';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const USER = '11111111-1111-4111-8111-111111111111';

function reading(over: Partial<LibraryReadingItem> = {}): LibraryReadingItem {
  return {
    workId: 'w1',
    title: '달빛 서점',
    coverImageUrl: null,
    chapterId: 'c1',
    chapterNumber: 12,
    totalChapters: 18,
    progressPercent: 67,
    completed: false,
    unavailable: false,
    readHref: '/works/w1/chapters/c1',
    updatedAt: '2026-12-14T10:00:00Z',
    ...over,
  };
}

function favorite(over: Partial<LibraryFavoriteItem> = {}): LibraryFavoriteItem {
  return {
    workId: 'f1',
    title: '별의 도서관',
    coverImageUrl: 'https://img.example/f1.png',
    addedAt: '2026-12-01T00:00:00Z',
    publicChapterCount: 12,
    lastPublishedAt: '2026-12-13T08:00:00Z',
    newChapter: false,
    hasProgress: false,
    readHref: '/works/f1/chapters/fc1',
    ...over,
  };
}

async function render(tab: 'reading' | 'favorites', searchParams: Record<string, string> = {}) {
  return renderToStaticMarkup(
    await LibraryContent({ tab, searchParams: Promise.resolve(searchParams), now: NOW }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  m.getUser.mockResolvedValue({ data: { user: { id: USER } } });
});

describe('library shell and login guard (LIB-01)', () => {
  it('shows an in-page login prompt without redirect, controls, or data queries and preserves the return path', async () => {
    m.getUser.mockResolvedValue({ data: { user: null } });
    const html = await render('favorites', { sort: 'added', page: '2' });
    expect(html).toContain('로그인하면 내서재를 쓸 수 있어요');
    expect(html).toContain('로그인하기');
    expect(html).toContain('둘러보기만 할게요');
    expect(html).toContain('href="/series/free"');
    expect(html).toContain('href="/login?next=%2Flibrary%2Ffavorites%3Fsort%3Dadded%26page%3D2"');
    expect(html).not.toContain('aria-label="정렬"');
    expect(html).not.toContain('<ul');
    expect(m.listFavorites).not.toHaveBeenCalled();
    expect(m.listReading).not.toHaveBeenCalled();
    expect(html).toContain('<h1');
  });

  it('builds login and load-more hrefs', () => {
    expect(buildLibraryLoginHref('/library', {})).toBe('/login?next=%2Flibrary');
    expect(buildLibraryLoginHref('/library', { page: ['3', '4'] })).toBe('/login?next=%2Flibrary%3Fpage%3D3%26page%3D4');
    expect(buildLibraryLoadMoreHref('reading', 4)).toBe('/library?page=4');
    expect(buildLibraryLoadMoreHref('favorites', 2, 'updated')).toBe('/library/favorites?page=2');
    expect(buildLibraryLoadMoreHref('favorites', 2, 'title')).toBe('/library/favorites?sort=title&page=2');
  });

  it('renders a retryable error card with the shell kept when the query fails', async () => {
    m.listReading.mockRejectedValue(new Error('boom'));
    const html = await render('reading');
    expect(html).toContain('role="alert"');
    expect(html).toContain('불러오지 못했어요');
    expect(html).toContain('연결 상태를 확인한 뒤 다시 시도해 주세요.');
    expect(html).toContain('다시 시도');
    expect(html).toContain('이어 읽기</h1>');
    expect(html).not.toContain('boom');
  });
});

describe('reading tab (LIB-02)', () => {
  it('restores the accumulated page from the URL and renders progress, resume, completed, unavailable and null-number rows', async () => {
    m.listReading.mockResolvedValue({
      items: [
        reading(),
        reading({ workId: 'w2', title: '완독작', chapterNumber: 18, totalChapters: 18, progressPercent: 100, completed: true, readHref: '/works/w2/chapters/c2' }),
        reading({ workId: 'w3', title: '비공개작', chapterNumber: 5, totalChapters: null, progressPercent: null, unavailable: true, readHref: null }),
        reading({ workId: 'w4', title: '번호모름', chapterNumber: null, totalChapters: null, progressPercent: null, unavailable: true, readHref: null }),
      ],
      total: 80,
      page: 3,
      hasMore: true,
    });
    const html = await render('reading', { page: '3' });
    expect(m.listReading).toHaveBeenCalledWith(expect.anything(), { userId: USER, page: 3 });
    expect(html).toContain('<ul');
    expect(html).toContain('작품 80개');
    // progress bar
    expect(html).toMatch(/role="progressbar"[^>]*aria-valuenow="67"/);
    expect(html).toContain('aria-label="달빛 서점 진도"');
    expect(html).toContain('12화 읽는 중 · 총 18화 · 2시간 전');
    expect(html).toMatch(/<a[^>]*href="\/works\/w1\/chapters\/c1"[^>]*>이어 읽기<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/works\/w1"[^>]*>자세히<\/a>/);
    // completed
    expect(html).toContain('완독 · 총 18화 · 2시간 전');
    expect(html).toMatch(/<a[^>]*href="\/works\/w2\/chapters\/c2"[^>]*>다시 읽기<\/a>/);
    // unavailable
    expect(html).toContain('볼 수 없음');
    expect(html).toContain('5화 읽는 중 · 2시간 전');
    expect(html).toContain('볼 수 없는 회차예요');
    expect(html).toMatch(/<button(?=[^>]*disabled)(?=[^>]*aria-disabled="true")(?=[^>]*aria-describedby="reading-reason-w3")[^>]*>이어 읽기<\/button>/);
    expect(html.match(/role="progressbar"/g)?.length).toBe(2);
    // null chapter number renders no number at all
    expect(html).not.toContain('null');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('0화 읽는 중');
    // hide controls
    expect(html).toContain('aria-label="달빛 서점 이어 읽기 목록에서 숨기기"');
    // single link per title + load more
    expect(html).toContain('href="/works/w1"');
    expect(html).toContain('aria-label="이어 읽기 더 보기"');
    expect(html).toContain('더보기');
    expect(html).toContain('이어 읽기 목록에서 숨기기');
  });

  it('shows the empty state with next actions when nothing was read', async () => {
    m.listReading.mockResolvedValue({ items: [], total: 0, page: 1, hasMore: false });
    const html = await render('reading');
    expect(html).toContain('아직 읽은 작품이 없어요');
    expect(html).toContain('랭킹 보러 가기');
    expect(html).toContain('무료연재 둘러보기');
    expect(html).not.toContain('<ul');
  });
});

describe('favorites tab (LIB-03)', () => {
  it('normalizes sort, keeps it in the load-more URL and marks new chapters and resume actions', async () => {
    m.listFavorites.mockResolvedValue({
      items: [
        favorite({ newChapter: true, hasProgress: true }),
        favorite({ workId: 'f2', title: '제목이둘', coverImageUrl: null, lastPublishedAt: null, publicChapterCount: 0, readHref: '/works/f2' }),
      ],
      total: 30,
      page: 3,
      hasMore: true,
    });
    const html = await render('favorites', { sort: 'added', page: '3' });
    expect(m.listFavorites).toHaveBeenCalledWith(expect.anything(), { userId: USER, sort: 'added', page: 3 });
    expect(html).toContain('최근 업데이트순');
    expect(html).toContain('최근 추가순');
    expect(html).toContain('제목순');
    expect(html).toMatch(/aria-pressed="true"[^>]*>최근 추가순</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>제목순</);
    expect(html).toContain('새 회차');
    expect(html).toContain('12화 · 어제 업데이트');
    expect(html).toMatch(/<a[^>]*href="\/works\/f1\/chapters\/fc1"[^>]*>이어 읽기<\/a>/);
    expect(html).toMatch(/<a[^>]*href="\/works\/f2"[^>]*>첫 화 읽기<\/a>/);
    expect(html).toContain('alt="별의 도서관 표지"');
    expect(html).toContain('aria-label="선호작 더 보기"');
  });

  it('falls back to the default sort for unknown values and shows the empty state', async () => {
    m.listFavorites.mockResolvedValue({ items: [], total: 0, page: 1, hasMore: false });
    const html = await render('favorites', { sort: 'bogus' });
    expect(m.listFavorites).toHaveBeenCalledWith(expect.anything(), { userId: USER, sort: 'updated', page: 1 });
    expect(html).toMatch(/aria-pressed="true"[^>]*>최근 업데이트순</);
    expect(html).toContain('선호작이 비어 있어요');
    expect(html).toContain('작품 찾아보기');
  });

  it('builds sort hrefs that omit the default and always drop page', () => {
    expect(buildFavoritesSortHref('updated')).toBe('/library/favorites');
    expect(buildFavoritesSortHref('added')).toBe('/library/favorites?sort=added');
    expect(buildFavoritesSortHref('title')).toBe('/library/favorites?sort=title');
  });
});

describe('formatting helpers', () => {
  it('formats relative times', () => {
    const ago = (ms: number) => new Date(NOW - ms).toISOString();
    expect(formatRelativeTime(ago(10_000), NOW)).toBe('방금');
    expect(formatRelativeTime(ago(5 * 60_000), NOW)).toBe('5분 전');
    expect(formatRelativeTime(ago(2 * 3600_000), NOW)).toBe('2시간 전');
    expect(formatRelativeTime(ago(30 * 3600_000), NOW)).toBe('어제');
    expect(formatRelativeTime(ago(3 * 86400_000), NOW)).toBe('3일 전');
    expect(formatRelativeTime('2026-11-01T00:00:00Z', NOW)).toBe('2026.11.01');
    expect(formatRelativeTime(null, NOW)).toBe('');
    expect(formatRelativeTime('nope', NOW)).toBe('');
  });

  it('builds reading and favorite meta copy', () => {
    expect(buildReadingMeta({ chapterNumber: 12, totalChapters: 18, completed: false, unavailable: false, timeLabel: '2시간 전' })).toBe('12화 읽는 중 · 총 18화 · 2시간 전');
    expect(buildReadingMeta({ chapterNumber: 18, totalChapters: 18, completed: true, unavailable: false, timeLabel: '어제' })).toBe('완독 · 총 18화 · 어제');
    expect(buildReadingMeta({ chapterNumber: 5, totalChapters: null, completed: false, unavailable: true, timeLabel: '3일 전' })).toBe('5화 읽는 중 · 3일 전');
    expect(buildReadingMeta({ chapterNumber: null, totalChapters: null, completed: false, unavailable: true, timeLabel: '3일 전' })).toBe('3일 전');
    expect(buildFavoriteMeta({ publicChapterCount: 9, lastPublishedAt: new Date(NOW - 3 * 86400_000).toISOString() }, NOW)).toBe('9화 · 3일 전');
    expect(buildFavoriteMeta({ publicChapterCount: 0, lastPublishedAt: null }, NOW)).toBe('0화');
  });
});

describe('reading hide controller (D-06)', () => {
  function setup(results: Array<{ ok: boolean; error?: string }>) {
    const action = vi.fn(async () => results.shift() ?? { ok: true });
    const hidden = new Set<string>();
    const focus: unknown[] = [];
    const shown: Array<{ message: string; options: { duration: number; action: { label: string; onClick: () => void } } }> = [];
    const notify = {
      show: vi.fn((message: string, options: (typeof shown)[number]['options']) => {
        shown.push({ message, options });
        return 'toast-1';
      }),
      info: vi.fn(),
      error: vi.fn(),
      dismiss: vi.fn(),
    };
    const deps: ReadingHideDeps = {
      action,
      setHidden: (id, h) => (h ? hidden.add(id) : hidden.delete(id)),
      requestFocus: (r) => focus.push(r),
      notify,
    };
    return { controller: createReadingHideController(deps), action, hidden, focus, shown, notify };
  }

  it('removes optimistically, offers a 5s undo toast and moves focus to the next row', async () => {
    const t = setup([{ ok: true }]);
    await t.controller.hide('w1', 'w2');
    expect(t.hidden.has('w1')).toBe(true);
    expect(t.action).toHaveBeenCalledWith('w1', true);
    expect(t.shown[0].message).toBe(READING_HIDE_TOAST);
    expect(t.shown[0].options.duration).toBe(5000);
    expect(t.shown[0].options.action.label).toBe('실행 취소');
    expect(t.focus[0]).toEqual({ kind: 'hide', id: 'w2' });
    expect(t.notify.error).not.toHaveBeenCalled();
  });

  it('focuses the empty-state button when the last row is hidden', async () => {
    const t = setup([{ ok: true }]);
    await t.controller.hide('w1', null);
    expect(t.focus[0]).toEqual({ kind: 'empty' });
  });

  it('restores the row, dismisses the undo toast and reports failure', async () => {
    const t = setup([{ ok: false, error: 'x' }]);
    await t.controller.hide('w1', 'w2');
    expect(t.hidden.has('w1')).toBe(false);
    expect(t.notify.dismiss).toHaveBeenCalledWith('toast-1');
    expect(t.notify.error).toHaveBeenCalledWith(READING_HIDE_FAILURE);
    expect(t.focus.at(-1)).toEqual({ kind: 'hide', id: 'w1' });
  });

  it('undo restores the row, returns focus and confirms; a failed undo re-hides', async () => {
    const t = setup([{ ok: true }, { ok: true }]);
    await t.controller.hide('w1', 'w2');
    t.shown[0].options.action.onClick();
    await vi.waitFor(() => expect(t.notify.info).toHaveBeenCalledWith(READING_RESTORE_TOAST));
    expect(t.action).toHaveBeenLastCalledWith('w1', false);
    expect(t.hidden.has('w1')).toBe(false);

    const f = setup([{ ok: true }, { ok: false, error: '다시 넣지 못했어요.' }]);
    await f.controller.hide('w1', 'w2');
    await f.controller.undo('w1');
    expect(f.hidden.has('w1')).toBe(true);
    expect(f.notify.error).toHaveBeenCalledWith('다시 넣지 못했어요.');
  });
});

describe('hide server action', () => {
  it('requires login, surfaces write denial and succeeds only when the RPC updated a row', async () => {
    m.getUser.mockResolvedValueOnce({ data: { user: null } });
    expect(await setReadingHiddenAction('w1', true)).toEqual({ ok: false, error: '로그인이 필요해요.' });
    expect(m.setHidden).not.toHaveBeenCalled();

    m.setHidden.mockResolvedValueOnce({ denied: { error: '계정 이용이 제한되어요', code: 'write_suspended' } });
    expect(await setReadingHiddenAction('w1', true)).toEqual({ ok: false, error: '계정 이용이 제한되어요' });

    m.setHidden.mockResolvedValueOnce({ error: '숨김 설정을 변경하지 못했어요.' });
    expect(await setReadingHiddenAction('w1', true)).toEqual({ ok: false, error: READING_HIDE_FAILURE });

    m.setHidden.mockResolvedValueOnce({ updated: false });
    expect((await setReadingHiddenAction('w1', true)).ok).toBe(false);

    m.setHidden.mockResolvedValueOnce({ updated: true });
    expect(await setReadingHiddenAction('w1', false)).toEqual({ ok: true });
    expect(m.setHidden).toHaveBeenLastCalledWith(expect.anything(), { workId: 'w1', userId: USER, hidden: false });
  });
});

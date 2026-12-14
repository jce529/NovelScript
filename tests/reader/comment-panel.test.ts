import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/app/works/[workId]/chapters/[chapterId]/comment-actions', () => ({
  loadChapterCommentsAction: vi.fn(),
  loadCommentRepliesAction: vi.fn(),
  createCommentAction: vi.fn(),
  editCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  toggleCommentLikeAction: vi.fn(),
  reportCommentAction: vi.fn(),
}));

import {
  CommentPanelBody,
  commentEntryLabel,
  commentPanelReducer,
  createCommentController,
  formatCommentTime,
  initialCommentPanelState,
  sheetSideFor,
  shouldCloseOnDrag,
  type CommentPanelActions,
  type CommentPanelEvent,
  type CommentPanelState,
} from '@/components/reader/comment-panel';
import type {
  ChapterCommentsPage, CommentItem, CommentThread, CommentViewerState, VisibleComment,
} from '@/lib/reader/comments';

const W = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = Date.parse('2026-12-14T12:00:00Z');

const open: CommentViewerState = { loggedIn: true, commentsEnabled: true, blocker: null, restriction: null };

function visible(n: number, over: Partial<VisibleComment> = {}): VisibleComment {
  return {
    state: 'visible', id: id(n), parentId: null, body: `본문 ${n}`, authorName: `독자${n}`,
    authorRole: 'reader', isWorkAuthor: false, isMine: false, likeCount: n, liked: false, edited: false,
    createdAt: '2026-12-14T11:55:00Z', ...over,
  };
}
function thread(item: CommentItem, replies: CommentItem[] = [], replyCount = replies.length): CommentThread {
  const last = replies[replies.length - 1];
  return { ...item, replyCount, replies, repliesCursor: replyCount > replies.length && last ? last.id : null } as CommentThread;
}
function page(items: CommentThread[], over: Partial<ChapterCommentsPage> = {}): ChapterCommentsPage {
  return { total: items.length, viewer: open, items, nextCursor: null, ...over };
}
function stateFrom(p: ChapterCommentsPage): CommentPanelState {
  return initialCommentPanelState({ ok: true, page: p });
}

function fakeActions(over: Partial<CommentPanelActions> = {}): CommentPanelActions {
  const fail = async () => ({ ok: false as const, code: 'unavailable' as const, error: '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.' });
  return {
    load: vi.fn(fail), loadReplies: vi.fn(fail), create: vi.fn(fail), edit: vi.fn(fail),
    remove: vi.fn(fail), toggleLike: vi.fn(fail), report: vi.fn(fail), ...over,
  } as CommentPanelActions;
}
function harness(initial: CommentPanelState, actions = fakeActions()) {
  let state = initial;
  const events: CommentPanelEvent[] = [];
  const notify = { error: vi.fn(), success: vi.fn(), login: vi.fn() };
  const dispatch = (event: CommentPanelEvent) => { events.push(event); state = commentPanelReducer(state, event); };
  const controller = createCommentController({ actions, workId: W, chapterId: C, dispatch, notify });
  return { get state() { return state; }, events, notify, controller, actions };
}

function body(state: CommentPanelState, over: Record<string, unknown> = {}) {
  const h = harness(state);
  return renderToStaticMarkup(createElement(CommentPanelBody, {
    state,
    controller: h.controller,
    titleId: 'comments-title',
    loginHref: `/login?next=${encodeURIComponent(`/works/${W}/chapters/${C}`)}`,
    draft: '',
    onDraftChange: () => {},
    onClose: () => {},
    onRequireLogin: () => {},
    onNotice: () => {},
    now: NOW,
    ...over,
  }));
}

describe('comment panel state', () => {
  it('starts from the server page, or an error state when the first load failed', () => {
    const s = stateFrom(page([thread(visible(1))], { total: 7 }));
    expect(s).toMatchObject({ sort: 'latest', status: 'ready', total: 7, viewer: open });
    expect(s.items).toHaveLength(1);

    const failed = initialCommentPanelState({ ok: false, code: 'load_failed', error: '댓글을 불러오지 못했어요.' });
    expect(failed).toMatchObject({ status: 'error', loadError: '댓글을 불러오지 못했어요.', total: null, viewer: null, items: [] });
    expect(initialCommentPanelState(undefined)).toMatchObject({ status: 'error', total: null });
  });

  it('labels the bar entry with the count once known', () => {
    expect(commentEntryLabel(12)).toBe('댓글 12');
    expect(commentEntryLabel(0)).toBe('댓글 0');
    expect(commentEntryLabel(null)).toBe('댓글');
  });

  it('switching sort replaces the list; 더 보기 appends without duplicates', () => {
    let s = stateFrom(page([thread(visible(1)), thread(visible(2))], { nextCursor: { id: id(2), likeCount: 2 } }));
    s = commentPanelReducer(s, { type: 'more-start' });
    expect(s.more).toBe('loading');
    s = commentPanelReducer(s, { type: 'more-success', page: page([thread(visible(2)), thread(visible(3))], { total: 3 }) });
    expect(s.items.map((t) => t.id)).toEqual([id(1), id(2), id(3)]);
    expect(s).toMatchObject({ more: 'idle', nextCursor: null, total: 3 });

    s = commentPanelReducer(s, { type: 'load-start', sort: 'likes' });
    expect(s).toMatchObject({ sort: 'likes', status: 'loading' });
    s = commentPanelReducer(s, { type: 'load-success', sort: 'likes', page: page([thread(visible(9))]) });
    expect(s.items.map((t) => t.id)).toEqual([id(9)]);
    expect(s.status).toBe('ready');

    s = commentPanelReducer(s, { type: 'load-failure', error: '댓글을 불러오지 못했어요.' });
    expect(s).toMatchObject({ status: 'error', loadError: '댓글을 불러오지 못했어요.' });
    s = commentPanelReducer(s, { type: 'more-failure' });
    expect(s.more).toBe('error');
  });

  it('formats relative times in Korean', () => {
    expect(formatCommentTime('2026-12-14T11:59:40Z', NOW)).toBe('방금 전');
    expect(formatCommentTime('2026-12-14T11:55:00Z', NOW)).toBe('5분 전');
    expect(formatCommentTime('2026-12-14T09:00:00Z', NOW)).toBe('3시간 전');
    expect(formatCommentTime('2026-12-12T12:00:00Z', NOW)).toBe('2일 전');
    expect(formatCommentTime('2026-11-01T12:00:00Z', NOW)).toMatch(/2026/);
  });

  it('uses a right panel on desktop and a bottom sheet under 768px; dragging far enough closes', () => {
    expect(sheetSideFor(true)).toBe('right');
    expect(sheetSideFor(false)).toBe('bottom');
    expect(shouldCloseOnDrag(40)).toBe(false);
    expect(shouldCloseOnDrag(120)).toBe(true);
  });
});

describe('comment panel markup', () => {
  it('shows the header count, sort toggle, close button and a writable composer', () => {
    const out = body(stateFrom(page([thread(visible(1))], { total: 3 })));
    expect(out).toContain('id="comments-title"');
    expect(out).toContain('댓글 3');
    expect(out).toMatch(/aria-pressed="true"[^>]*>최신순/);
    expect(out).toMatch(/aria-pressed="false"[^>]*>좋아요순/);
    expect(out).toContain('닫기');
    expect(out).toContain('placeholder="댓글을 입력하세요"');
    expect(out).toContain('0/800');
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*댓글 등록/);
  });

  it('empty, loading and error states', () => {
    expect(body(stateFrom(page([])))).toContain('아직 댓글이 없어요. 첫 댓글을 남겨 보세요.');
    const loading = commentPanelReducer(stateFrom(page([])), { type: 'load-start', sort: 'likes' });
    expect(body(loading)).toContain('aria-busy="true"');
    const failed = initialCommentPanelState({ ok: false, code: 'load_failed', error: '댓글을 불러오지 못했어요.' });
    const out = body(failed);
    expect(out).toContain('댓글을 불러오지 못했어요.');
    expect(out).toContain('다시 시도');
    expect(out).not.toContain('placeholder="댓글을 입력하세요"');
  });

  it('anonymous viewers get a disabled input and a login link back to the chapter', () => {
    const out = body(stateFrom(page([], { viewer: { ...open, loggedIn: false, blocker: 'auth_required' } })));
    expect(out).toContain('로그인하고 댓글을 남겨 보세요');
    expect(out).toMatch(/<textarea[^>]*disabled/);
    expect(out).toContain(`href="/login?next=${encodeURIComponent(`/works/${W}/chapters/${C}`)}"`);
  });

  it('unverified, comment-suspended and account-suspended viewers see the exact notice', () => {
    const unverified = body(stateFrom(page([], { viewer: { ...open, blocker: 'verification_required' } })));
    expect(unverified).toContain('본인 확인 후 댓글을 쓸 수 있어요');
    expect(unverified).toContain('본인 확인하기');
    expect(unverified).toContain('href="/account"');
    expect(unverified).toMatch(/<textarea[^>]*disabled/);

    const permanent = body(stateFrom(page([], {
      viewer: { ...open, blocker: 'comment_suspended', restriction: { permanent: true, endsAt: null } },
    })));
    expect(permanent).toContain('댓글 작성이 제한된 계정이에요');
    expect(permanent).not.toContain('까지)');

    const timed = body(stateFrom(page([], {
      viewer: { ...open, blocker: 'comment_suspended', restriction: { permanent: false, endsAt: '2026-12-20T00:00:00Z' } },
    })));
    expect(timed).toMatch(/댓글 작성이 제한된 계정이에요 \(.*2026.* 까지\)/);

    const account = body(stateFrom(page([], { viewer: { ...open, blocker: 'write_suspended' } })));
    expect(account).toContain('계정 이용이 제한되어 이 작업을 할 수 없어요. 기존 작품과 구매한 회차는 계속 볼 수 있어요.');
  });

  it('a closed work shows the notice and no input at all', () => {
    const out = body(stateFrom(page([thread(visible(1))], { viewer: { ...open, commentsEnabled: false, blocker: 'comments_closed' } })));
    expect(out).toContain('작가가 댓글을 닫았어요');
    expect(out).not.toContain('<textarea');
    expect(out).toContain('본문 1');
  });

  it('renders rows with nickname, writer badge, relative time, edited marker and plain-text body', () => {
    const out = body(stateFrom(page([
      thread(visible(1, { authorName: '펜네임', authorRole: 'writer', isWorkAuthor: true, edited: true, body: '<img src=x onerror=alert(1)>\n둘째 줄' })),
    ])));
    expect(out).toContain('펜네임');
    expect(out).toMatch(/>작가</);
    expect(out).toContain('5분 전');
    expect(out).toContain('(수정됨)');
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(out).not.toContain('<img');
    expect(out).toContain('whitespace-pre-wrap');
  });

  it('nests replies one level and offers the remaining count; 더 보기 for more parents', () => {
    const replies = [visible(11, { parentId: id(1) }), visible(12, { parentId: id(1) }), visible(13, { parentId: id(1) })];
    const out = body(stateFrom(page([thread(visible(1), replies, 5)], { nextCursor: { id: id(1), likeCount: null } })));
    expect(out).toMatch(/<ul[^>]*>[\s\S]*<li[\s\S]*<ul[^>]*>[\s\S]*본문 11/);
    expect(out).toContain('답글 2개 더 보기');
    expect(out).toContain('댓글 더 보기');
  });
});

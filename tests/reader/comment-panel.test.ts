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

  it('on short viewports the composer scrolls with the list instead of squeezing it (29-UAT O1)', () => {
    const out = body(stateFrom(page([thread(visible(1))], { total: 3 })));
    expect(out).toContain('[@media(max-height:480px)]:overflow-y-auto');
    expect(out).toContain('[@media(max-height:480px)]:overflow-visible');
    const wrapper = out.indexOf('[@media(max-height:480px)]:overflow-y-auto');
    expect(wrapper).toBeGreaterThan(-1);
    expect(wrapper).toBeLessThan(out.indexOf('placeholder="댓글을 입력하세요"'));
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
    expect(unverified).toContain('href="/settings/account"');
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

describe('comment row interactions (controller)', () => {
  const ok = <T extends object>(v: T) => ({ ok: true as const, ...v });
  const failure = (code: string, error: string) => ({ ok: false as const, code, error }) as never;

  it('top-level submit re-reads the latest first page; failure keeps the input (returns the error)', async () => {
    const fresh = page([thread(visible(50)), thread(visible(1))], { total: 2 });
    const actions = fakeActions({
      create: vi.fn(async () => ok({ id: id(50), parentId: null, createdAt: '2026-12-14T12:00:00Z' })),
      load: vi.fn(async () => ok({ page: fresh })),
    });
    const h = harness({ ...stateFrom(page([thread(visible(1))])), sort: 'likes' }, actions);
    expect(await h.controller.submit('  새 댓글  ', null)).toEqual({ ok: true });
    expect(actions.create).toHaveBeenCalledWith({ workId: W, chapterId: C, body: '새 댓글', parentId: null });
    expect(actions.load).toHaveBeenCalledWith({ workId: W, chapterId: C, sort: 'latest' });
    expect(h.state).toMatchObject({ sort: 'latest', total: 2 });
    expect(h.state.items[0].id).toBe(id(50));

    const limited = harness(stateFrom(page([])), fakeActions({
      create: vi.fn(async () => failure('comment_rate_limited', '잠시 후 다시 시도해 주세요. 댓글은 1분에 5개까지 쓸 수 있어요.')),
    }));
    expect(await limited.controller.submit('또', null)).toMatchObject({ ok: false, code: 'comment_rate_limited' });
    expect(limited.actions.load).not.toHaveBeenCalled();
    expect(await limited.controller.submit('   ', null)).toMatchObject({ ok: false, code: 'invalid_comment_body' });
    expect(await limited.controller.submit('가'.repeat(801), null)).toMatchObject({ ok: false, code: 'comment_too_long' });
  });

  it('a reply attaches to the same parent, bumps counts and reads the thread tail', async () => {
    const parent = thread(visible(1), [visible(11, { parentId: id(1) })]);
    const actions = fakeActions({
      create: vi.fn(async () => ok({ id: id(12), parentId: id(1), createdAt: '2026-12-14T12:00:00Z' })),
      loadReplies: vi.fn(async () => ok({ page: { items: [visible(12, { parentId: id(1) })], nextCursor: null } })),
    });
    const h = harness(stateFrom(page([parent], { total: 2 })), actions);
    expect(await h.controller.submit('답글', parent)).toEqual({ ok: true });
    expect(actions.create).toHaveBeenCalledWith(expect.objectContaining({ parentId: id(1), body: '답글' }));
    expect(actions.loadReplies).toHaveBeenCalledWith({ parentId: id(1), cursorId: id(11) });
    expect(h.state.total).toBe(3);
    expect(h.state.items[0].replyCount).toBe(2);
    expect(h.state.items[0].replies.map((r) => r.id)).toEqual([id(11), id(12)]);
  });

  it('like toggles optimistically, settles to the server value and rolls back on failure', async () => {
    let resolveLike: (v: unknown) => void = () => {};
    const actions = fakeActions({ toggleLike: vi.fn(() => new Promise((r) => { resolveLike = r; })) as never });
    const item = visible(1, { likeCount: 4 });
    const h = harness(stateFrom(page([thread(item)])), actions);
    const pending = h.controller.toggleLike(item, open);
    expect(h.state.items[0]).toMatchObject({ liked: true, likeCount: 5 });
    await h.controller.toggleLike(item, open); // second press while pending is ignored
    expect(actions.toggleLike).toHaveBeenCalledTimes(1);
    resolveLike(ok({ liked: true, likeCount: 9 }));
    await pending;
    expect(h.state.items[0]).toMatchObject({ liked: true, likeCount: 9 });

    const broken = harness(stateFrom(page([thread(item)])));
    await broken.controller.toggleLike(item, open);
    expect(broken.state.items[0]).toMatchObject({ liked: false, likeCount: 4 });
    expect(broken.notify.error).toHaveBeenCalled();

    const thrown = harness(stateFrom(page([thread(item)])), fakeActions({ toggleLike: vi.fn(async () => { throw new Error('net'); }) }));
    await thrown.controller.toggleLike(item, open);
    expect(thrown.state.items[0]).toMatchObject({ liked: false, likeCount: 4 });

    const anon = harness(stateFrom(page([thread(item)])));
    await anon.controller.toggleLike(item, { loggedIn: false });
    expect(anon.notify.login).toHaveBeenCalled();
    expect(anon.actions.toggleLike).not.toHaveBeenCalled();
  });

  it('edit patches body and the edited marker; delete leaves a placeholder and keeps replies', async () => {
    const reply = visible(11, { parentId: id(1) });
    const mine = visible(1, { isMine: true });
    const actions = fakeActions({
      edit: vi.fn(async () => ok({ id: id(1), body: '고친 글', editedAt: '2026-12-14T12:00:00Z' })),
      remove: vi.fn(async () => ok({ id: id(1) })),
    });
    const h = harness(stateFrom(page([thread(mine, [reply])], { total: 2 })), actions);
    expect(await h.controller.saveEdit(mine, ' 고친 글 ')).toEqual({ ok: true });
    expect(h.state.items[0]).toMatchObject({ body: '고친 글', edited: true });
    expect(await h.controller.remove(mine)).toEqual({ ok: true });
    expect(h.state.items[0]).toEqual({
      state: 'deleted', id: id(1), parentId: null, placeholder: '삭제된 댓글', replyCount: 1, replies: [reply], repliesCursor: null,
    });
    expect(h.state.total).toBe(1);
    const out = body(h.state);
    expect(out).toContain('삭제된 댓글');
    expect(out).not.toContain('고친 글');
    expect(out).toContain('본문 11');

    const failedEdit = harness(stateFrom(page([thread(mine)])), fakeActions({
      edit: vi.fn(async () => failure('comment_unavailable', '삭제되었거나 숨겨진 댓글이에요.')),
    }));
    expect(await failedEdit.controller.saveEdit(mine, '새 글')).toMatchObject({ ok: false, error: '삭제되었거나 숨겨진 댓글이에요.' });
    expect(failedEdit.state.items[0]).toMatchObject({ body: '본문 1' });
  });

  it('report sends one of the four reasons; duplicates come back as already_reported', async () => {
    const item = visible(2);
    const h = harness(stateFrom(page([thread(item)])), fakeActions({ report: vi.fn(async () => ok({ id: id(2) })) }));
    expect(await h.controller.report(item, '스포일러', open)).toEqual({ ok: true });
    expect(h.actions.report).toHaveBeenCalledWith({ workId: W, chapterId: C, commentId: id(2), reasonCategory: '스포일러' });
    expect(h.notify.success).toHaveBeenCalledWith('신고가 접수됐어요');

    const dup = harness(stateFrom(page([thread(item)])), fakeActions({
      report: vi.fn(async () => failure('already_reported', '이미 신고한 댓글이에요')),
    }));
    expect(await dup.controller.report(item, '기타', open)).toMatchObject({ ok: false, code: 'already_reported', error: '이미 신고한 댓글이에요' });

    const anon = harness(stateFrom(page([thread(item)])));
    expect(await anon.controller.report(item, '기타', { loggedIn: false })).toMatchObject({ ok: false, code: 'auth_required' });
    expect(anon.notify.login).toHaveBeenCalled();
  });

  it('loads more replies from the last shown reply and merges without duplicates', async () => {
    const replies = [visible(11, { parentId: id(1) }), visible(12, { parentId: id(1) }), visible(13, { parentId: id(1) })];
    const t = thread(visible(1), replies, 5);
    const actions = fakeActions({
      loadReplies: vi.fn(async () => ok({ page: { items: [replies[2], visible(14, { parentId: id(1) }), visible(15, { parentId: id(1) })], nextCursor: null } })),
    });
    const h = harness(stateFrom(page([t])), actions);
    expect(await h.controller.loadReplies(t)).toBe(true);
    expect(actions.loadReplies).toHaveBeenCalledWith({ parentId: id(1), cursorId: id(13) });
    expect(h.state.items[0].replies.map((r) => r.id)).toEqual([id(11), id(12), id(13), id(14), id(15)]);
    expect(h.state.items[0].repliesCursor).toBeNull();
    expect(body(h.state)).not.toContain('더 보기</button>');
  });
});

describe('comment row capabilities (markup)', () => {
  it('own comments show 수정·삭제 and no 신고; others show 답글·신고; like is aria-pressed with its count', () => {
    const out = body(stateFrom(page([thread(visible(1, { isMine: true, liked: true, likeCount: 3 }))])));
    expect(out).toContain('수정');
    expect(out).toContain('삭제');
    expect(out).not.toMatch(/>신고</);
    expect(out).toMatch(/aria-pressed="true"[^>]*aria-label="좋아요 3"/);

    const other = body(stateFrom(page([thread(visible(2))])));
    expect(other).toMatch(/>답글</);
    expect(other).toMatch(/>신고</);
    expect(other).not.toMatch(/>수정</);
  });

  it('placeholders have no actions, likes, author or original body', () => {
    const out = body(stateFrom(page([
      thread({ state: 'hidden', id: id(1), parentId: null, placeholder: '관리자에 의해 숨겨진 댓글' }, [visible(11, { parentId: id(1) })]),
    ])));
    expect(out).toContain('관리자에 의해 숨겨진 댓글');
    const placeholderRow = out.slice(out.indexOf('data-comment-placeholder'), out.indexOf('본문 11'));
    expect(placeholderRow).not.toMatch(/좋아요|답글|신고|수정|삭제/);
    // A reply under a hidden parent cannot be answered (parent_unavailable) but can still be liked.
    expect(out).toMatch(/aria-label="좋아요 11"/);
    expect(out).not.toMatch(/>답글</);
  });

  it('a closed work keeps the list read-only: like counts shown, no like/reply/report/compose controls', () => {
    const closed = { ...open, commentsEnabled: false, blocker: 'comments_closed' as const };
    const out = body(stateFrom(page([thread(visible(1, { likeCount: 7 }), [visible(11, { parentId: id(1) })])], { viewer: closed })));
    expect(out).toContain('좋아요 7');
    expect(out).not.toContain('aria-pressed="false" aria-label');
    expect(out).not.toMatch(/aria-label="좋아요/);
    expect(out).not.toMatch(/>답글<|>신고<|>수정<|>삭제</);
    expect(out).not.toContain('<textarea');
  });

  it('blocked writers (unverified, comment-suspended) get no reply button; anonymous keep it for the login prompt', () => {
    for (const blocker of ['verification_required', 'comment_suspended'] as const) {
      const out = body(stateFrom(page([thread(visible(2))], { viewer: { ...open, blocker } })));
      expect(out).not.toMatch(/>답글</);
      expect(out).toMatch(/>신고</);
      expect(out).toMatch(/aria-label="좋아요 2"/);
    }
    const anon = body(stateFrom(page([thread(visible(2))], { viewer: { ...open, loggedIn: false, blocker: 'auth_required' } })));
    expect(anon).toMatch(/>답글</);
    const account = body(stateFrom(page([thread(visible(2))], { viewer: { ...open, blocker: 'write_suspended' } })));
    expect(account).not.toMatch(/>답글<|>신고<|aria-label="좋아요/);
  });
});

describe('29-04 cross-check fixes', () => {
  const ok = <T extends object>(v: T) => ({ ok: true as const, ...v });

  it('server-sync after a revalidate follows the server viewer/count and hidden state, keeping locally loaded pages and replies', () => {
    const reply11 = visible(11, { parentId: id(1) });
    let s = stateFrom(page([thread(visible(1), [reply11], 25), thread(visible(2))], { total: 30, nextCursor: { id: id(2), likeCount: null } }));
    s = commentPanelReducer(s, { type: 'more-success', page: page([thread(visible(3))], { total: 30, nextCursor: null }) });
    s = commentPanelReducer(s, { type: 'replies-loaded', parentId: id(1), page: { items: [visible(12, { parentId: id(1) })], nextCursor: id(12) } });

    const closed = { ...open, commentsEnabled: false, blocker: 'comments_closed' as const };
    s = commentPanelReducer(s, {
      type: 'server-sync',
      page: page([
        thread(visible(9)), // new on the server
        thread({ state: 'hidden', id: id(1), parentId: null, placeholder: '관리자에 의해 숨겨진 댓글' }, [reply11], 25),
        thread(visible(2, { body: '고쳐진 본문', edited: true })),
      ], { total: 29, viewer: closed, nextCursor: { id: id(2), likeCount: null } }),
    });
    expect(s.viewer).toEqual(closed);
    expect(s.total).toBe(29);
    expect(s.items.map((t) => t.id)).toEqual([id(9), id(1), id(2), id(3)]);
    expect(s.items[1]).toMatchObject({ state: 'hidden', replyCount: 25 });
    expect(s.items[1]).not.toHaveProperty('body');
    expect(s.items[1].replies.map((r) => r.id)).toEqual([id(11), id(12)]);
    expect(s.items[1].repliesCursor).toBe(id(12));
    expect(s.items[2]).toMatchObject({ body: '고쳐진 본문', edited: true });
    expect(s.nextCursor).toBeNull(); // the locally exhausted list stays exhausted

    const out = body(s);
    expect(out).toContain('작가가 댓글을 닫았어요');
    expect(out).not.toContain('<textarea');
    expect(out).not.toMatch(/>답글<|>신고</);
    expect(out).not.toContain('본문 1<');
  });

  it('server-sync on the likes sort only updates known threads', () => {
    const s0 = { ...stateFrom(page([thread(visible(2))])), sort: 'likes' as const };
    const s = commentPanelReducer(s0, { type: 'server-sync', page: page([thread(visible(9)), thread(visible(2, { likeCount: 40 }))]) });
    expect(s.items.map((t) => t.id)).toEqual([id(2)]);
    expect(s.items[0]).toMatchObject({ likeCount: 40 });
  });

  it('CommentPanel renders with the render-time prop sync (SSR smoke; rerender itself is not testable without a DOM)', async () => {
    const { CommentPanel } = await import('@/components/reader/comment-panel');
    const first = { ok: true as const, page: page([thread(visible(1))], { total: 1 }) };
    const out = renderToStaticMarkup(createElement(CommentPanel, {
      workId: W, chapterId: C, initial: first, open: false, onOpenChange: () => {}, actions: fakeActions(),
    }));
    expect(out).toContain('댓글 1');
  });

  it('a saved comment whose list refresh fails clears the input, keeps the list and offers a retry (no re-submit)', async () => {
    const load = vi.fn()
      .mockResolvedValueOnce({ ok: false, code: 'load_failed', error: '댓글을 불러오지 못했어요.' })
      .mockResolvedValueOnce(ok({ page: page([thread(visible(50)), thread(visible(1))], { total: 2 }) }));
    const actions = fakeActions({
      create: vi.fn(async () => ok({ id: id(50), parentId: null, createdAt: '2026-12-14T12:00:00Z' })),
      load,
    });
    const h = harness({ ...stateFrom(page([thread(visible(1))])), sort: 'likes' }, actions);
    expect(await h.controller.submit('새 댓글', null, 'likes')).toEqual({ ok: true, refreshFailed: true });
    expect(h.state).toMatchObject({ status: 'ready', sort: 'likes', refreshError: { message: '댓글을 등록했어요. 목록을 불러오지 못했어요.' } });
    expect(h.state.items.map((t) => t.id)).toEqual([id(1)]);
    const out = body(h.state);
    expect(out).toContain('댓글을 등록했어요. 목록을 불러오지 못했어요.');
    expect(out).toContain('다시 시도');
    expect(out).toContain('본문 1');

    expect(await h.controller.retryRefresh(h.state)).toBe(true);
    expect(actions.create).toHaveBeenCalledTimes(1);
    expect(h.state.refreshError).toBeNull();
    expect(h.state.items[0].id).toBe(id(50));
  });

  it('a new reply in a thread with many unloaded replies is read until it shows up', async () => {
    const shown = [11, 12, 13].map((n) => visible(n, { parentId: id(1) }));
    const t = thread(visible(1), shown, 50);
    const pageOf = (from: number, to: number, next: string | null) => ok({
      page: { items: Array.from({ length: to - from + 1 }, (_, i) => visible(from + i, { parentId: id(1) })), nextCursor: next },
    });
    const loadReplies = vi.fn()
      .mockResolvedValueOnce(pageOf(14, 33, id(33)))
      .mockResolvedValueOnce(pageOf(34, 51, null)); // 51 = the new reply
    const actions = fakeActions({
      create: vi.fn(async () => ok({ id: id(51), parentId: id(1), createdAt: '2026-12-14T12:00:00Z' })),
      loadReplies,
    });
    const h = harness(stateFrom(page([t], { total: 51 })), actions);
    expect(await h.controller.submit('늦은 답글', t)).toEqual({ ok: true });
    expect(loadReplies.mock.calls.map((c) => c[0].cursorId)).toEqual([id(13), id(33)]);
    expect(h.state.items[0].replies.some((r) => r.id === id(51))).toBe(true);
    expect(h.state.items[0].replyCount).toBe(51);
    expect(h.state.items[0].repliesCursor).toBeNull();

    const failing = harness(stateFrom(page([t])), fakeActions({
      create: vi.fn(async () => ok({ id: id(51), parentId: id(1), createdAt: '2026-12-14T12:00:00Z' })),
    }));
    expect(await failing.controller.submit('답글', t)).toEqual({ ok: true, refreshFailed: true });
    expect(failing.state.refreshError).toEqual({ message: '답글을 등록했어요. 목록을 불러오지 못했어요.', threadId: id(1), targetId: id(51) });
  });
});

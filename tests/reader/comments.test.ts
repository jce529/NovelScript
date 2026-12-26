import { describe, it, expect, vi, beforeEach } from 'vitest';

// Phase 29-03: reader comment reads (DTO whitelist) and Server Actions. Unit tests with a mocked
// Supabase client; the real RPC behaviour is covered by tests/comments/*.database.test.ts.

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser }, rpc: mocks.rpc }),
}));

const lib = await import('../../lib/reader/comments');
const actions = await import('../../app/works/[workId]/chapters/[chapterId]/comment-actions');
const { REPORT_CATEGORIES } = await import('../../lib/reader/reports');

const W = '11111111-1111-4111-8111-111111111111';
const C = '22222222-2222-4222-8222-222222222222';
const ME = '33333333-3333-4333-8333-333333333333';
const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
const T = '2026-12-13T10:00:00.123456+00:00';

function visible(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: id(n), parent_id: null, state: 'visible', body: `본문 ${n}`, author_name: `독자${n}`,
    author_role: 'reader', is_work_author: false, is_mine: false, like_count: n, liked: false,
    edited: false, created_at: T, ...extra,
  };
}
function placeholder(n: number, state: 'deleted' | 'hidden', extra: Record<string, unknown> = {}) {
  return {
    id: id(n), parent_id: null, state, body: null, author_name: null, author_role: null,
    is_work_author: false, is_mine: false, like_count: null, liked: false, edited: false, created_at: T, ...extra,
  };
}
function thread(row: Record<string, unknown>, replies: Record<string, unknown>[] = [], replyCount = replies.length) {
  return { ...row, reply_count: replyCount, replies };
}
function pageResponse(items: unknown[], extra: Record<string, unknown> = {}) {
  return {
    data: { total: items.length, comments_enabled: true, viewer_blocker: null, items, next_cursor: null, ...extra },
    error: null,
  };
}
const client = () => ({ rpc: mocks.rpc }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: ME } } });
});

describe('getChapterComments (03-01)', () => {
  it('calls get_chapter_comments with 20-item pages and id cursors only', async () => {
    mocks.rpc.mockResolvedValue(pageResponse([]));
    await lib.getChapterComments(client(), { workId: W, chapterId: C });
    expect(mocks.rpc).toHaveBeenCalledWith('get_chapter_comments', {
      p_work_id: W, p_chapter_id: C, p_sort: 'latest', p_limit: 20, p_cursor_id: null, p_cursor_like_count: null,
    });

    await lib.getChapterComments(client(), { workId: W, chapterId: C, sort: 'likes', cursor: { id: id(9), likeCount: 4 } });
    expect(mocks.rpc).toHaveBeenLastCalledWith('get_chapter_comments', {
      p_work_id: W, p_chapter_id: C, p_sort: 'likes', p_limit: 20, p_cursor_id: id(9), p_cursor_like_count: 4,
    });

    // latest never forwards a like-count cursor (deterministic created_at, id order).
    await lib.getChapterComments(client(), { workId: W, chapterId: C, sort: 'latest', cursor: { id: id(9), likeCount: 4 } });
    expect(mocks.rpc).toHaveBeenLastCalledWith('get_chapter_comments', expect.objectContaining({ p_cursor_like_count: null }));
  });

  it('rejects malformed ids and sorts before touching the DB', async () => {
    expect(await lib.getChapterComments(client(), { workId: 'x', chapterId: C })).toMatchObject({ ok: false, code: 'invalid_input' });
    expect(await lib.getChapterComments(client(), { workId: W, chapterId: C, sort: 'oldest' as never }))
      .toMatchObject({ ok: false, code: 'invalid_input' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('maps rows to the DTO, keeps order, and exposes the next cursor', async () => {
    mocks.rpc.mockResolvedValue(pageResponse(
      [thread(visible(2, { liked: true, edited: true, is_mine: true })), thread(visible(1))],
      { total: 7, next_cursor: { id: id(1), created_at: T, like_count: 1 } },
    ));
    const result = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!result.ok) throw new Error('expected ok');
    expect(result.page.total).toBe(7);
    expect(result.page.items.map((item) => item.id)).toEqual([id(2), id(1)]);
    expect(result.page.items[0]).toEqual({
      state: 'visible', id: id(2), parentId: null, body: '본문 2', authorName: '독자2', authorRole: 'reader',
      isWorkAuthor: false, isMine: true, likeCount: 2, liked: true, edited: true,
      createdAt: '2026-12-13T10:00:00.123Z', replyCount: 0, replies: [], repliesCursor: null,
    });
    expect(result.page.nextCursor).toEqual({ id: id(1), likeCount: 1 });
  });

  it('reflects the current nickname on every read and badges writer accounts (CMT-06/D-02/D-15)', async () => {
    mocks.rpc.mockResolvedValueOnce(pageResponse([thread(visible(1, { author_name: '독자1234' }))]));
    mocks.rpc.mockResolvedValueOnce(pageResponse([
      thread(visible(1, { author_name: '새닉네임' })),
      thread(visible(2, { author_name: '필명작가', author_role: 'writer', is_work_author: true })),
    ]));
    const first = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    const second = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!first.ok || !second.ok) throw new Error('expected ok');
    expect(first.page.items[0]).toMatchObject({ authorName: '독자1234' });
    expect(second.page.items[0]).toMatchObject({ authorName: '새닉네임', authorRole: 'reader' });
    expect(second.page.items[1]).toMatchObject({ authorName: '필명작가', authorRole: 'writer', isWorkAuthor: true });
  });

  it('turns deleted/hidden rows into placeholders without body, author, likes or action state (D-06)', async () => {
    const leaky = {
      body: '숨긴 원문', author_name: '숨긴작성자', like_count: 99, liked: true, is_mine: true,
      reporter_id: ME, resolution_note: '내부 사유',
    };
    mocks.rpc.mockResolvedValue(pageResponse([
      thread(placeholder(1, 'deleted', leaky), [visible(11, { parent_id: id(1) })]),
      thread(placeholder(2, 'hidden', leaky), [placeholder(21, 'hidden', { ...leaky, parent_id: id(2) })]),
    ]));
    const result = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!result.ok) throw new Error('expected ok');
    const [deleted, hidden] = result.page.items;
    expect(deleted).toEqual({
      state: 'deleted', id: id(1), parentId: null, placeholder: '삭제된 댓글',
      replyCount: 1, replies: [expect.objectContaining({ id: id(11), state: 'visible', parentId: id(1) })],
      repliesCursor: null,
    });
    expect(hidden).toMatchObject({ state: 'hidden', placeholder: '관리자에 의해 숨겨진 댓글' });
    expect(hidden.replies[0]).toEqual({ state: 'hidden', id: id(21), parentId: id(2), placeholder: '관리자에 의해 숨겨진 댓글' });
    const json = JSON.stringify(result.page);
    for (const secret of ['숨긴 원문', '숨긴작성자', '99', ME, '내부 사유', 'reporter', 'resolution']) {
      expect(json).not.toContain(secret);
    }
  });

  it('returns the first 3 replies and a cursor for the rest', async () => {
    const replies = [11, 12, 13].map((n) => visible(n, { parent_id: id(1) }));
    mocks.rpc.mockResolvedValue(pageResponse([thread(visible(1), replies, 5)]));
    const result = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!result.ok) throw new Error('expected ok');
    expect(result.page.items[0]).toMatchObject({ replyCount: 5, repliesCursor: id(13) });
    expect(result.page.items[0].replies.map((r) => r.id)).toEqual([id(11), id(12), id(13)]);
  });

  it('keeps reading a closed work but reports it as read-only (D-14)', async () => {
    mocks.rpc.mockResolvedValue(pageResponse([thread(visible(1, { is_mine: true }))], {
      comments_enabled: false, viewer_blocker: 'comments_closed',
    }));
    const result = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!result.ok) throw new Error('expected ok');
    expect(result.page.items).toHaveLength(1);
    expect(result.page.viewer).toEqual({ loggedIn: true, commentsEnabled: false, blocker: 'comments_closed', restriction: null });
    expect(lib.commentCapabilities(result.page.items[0], result.page.viewer))
      .toEqual({ canLike: false, canReply: false, canReport: false, canEdit: false, canDelete: false });
    expect(lib.commentBlockerNotice(result.page.viewer)).toBe('작가가 댓글을 닫았어요');
  });

  it('describes anonymous, unverified and suspended viewers', async () => {
    mocks.rpc.mockResolvedValueOnce(pageResponse([], { viewer_blocker: 'auth_required' }));
    const anon = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!anon.ok) throw new Error('expected ok');
    expect(anon.page.viewer).toMatchObject({ loggedIn: false, blocker: 'auth_required', restriction: null });
    expect(lib.commentBlockerNotice(anon.page.viewer)).toBe('로그인하고 댓글을 남겨 보세요');
    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    mocks.rpc.mockResolvedValueOnce(pageResponse([], { viewer_blocker: 'verification_required' }));
    const unverified = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!unverified.ok) throw new Error('expected ok');
    expect(lib.commentBlockerNotice(unverified.page.viewer)).toBe('본인 확인 후 댓글을 쓸 수 있어요');

    mocks.rpc.mockResolvedValueOnce(pageResponse([], { viewer_blocker: 'write_suspended' }));
    const suspended = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!suspended.ok) throw new Error('expected ok');
    expect(lib.commentBlockerNotice(suspended.page.viewer))
      .toBe('계정 이용이 제한되어 이 작업을 할 수 없어요. 기존 작품과 구매한 회차는 계속 볼 수 있어요.');
  });

  it('reads the comment-suspension end from get_my_comment_restriction', async () => {
    mocks.rpc.mockImplementation(async (fn: string) => fn === 'get_my_comment_restriction'
      ? { data: { kind: 'comment_suspension', ends_at: '2026-12-20T00:00:00+00:00' }, error: null }
      : pageResponse([], { viewer_blocker: 'comment_suspended' }));
    const timed = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!timed.ok) throw new Error('expected ok');
    expect(mocks.rpc).toHaveBeenCalledWith('get_my_comment_restriction', {});
    expect(timed.page.viewer.restriction).toEqual({ permanent: false, endsAt: '2026-12-20T00:00:00.000Z' });
    expect(lib.commentBlockerNotice(timed.page.viewer, () => '12월 20일 09:00'))
      .toBe('댓글 작성이 제한된 계정이에요 (12월 20일 09:00 까지)');

    mocks.rpc.mockImplementation(async (fn: string) => fn === 'get_my_comment_restriction'
      ? { data: { kind: 'comment_permanent_suspension', ends_at: null }, error: null }
      : pageResponse([], { viewer_blocker: 'comment_suspended' }));
    const permanent = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    if (!permanent.ok) throw new Error('expected ok');
    expect(permanent.page.viewer.restriction).toEqual({ permanent: true, endsAt: null });
    expect(lib.commentBlockerNotice(permanent.page.viewer)).toBe('댓글 작성이 제한된 계정이에요');
  });

  it('maps DB failures to stable codes without the raw message', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'chapter_unavailable', code: 'P0001' } });
    expect(await lib.getChapterComments(client(), { workId: W, chapterId: C }))
      .toEqual({ ok: false, code: 'chapter_unavailable', error: '지금은 이 회차의 댓글을 이용할 수 없어요.' });

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'relation "public.comments" does not exist', code: '42P01' } });
    const failed = await lib.getChapterComments(client(), { workId: W, chapterId: C });
    expect(failed).toEqual({ ok: false, code: 'load_failed', error: '댓글을 불러오지 못했어요.' });
    expect(JSON.stringify(failed)).not.toContain('relation');

    mocks.rpc.mockRejectedValueOnce(new Error('fetch failed'));
    expect(await lib.getChapterComments(client(), { workId: W, chapterId: C })).toMatchObject({ ok: false, code: 'load_failed' });

    // A malformed row fails the whole page closed.
    mocks.rpc.mockResolvedValueOnce(pageResponse([thread({ ...visible(1), state: 'weird' })]));
    expect(await lib.getChapterComments(client(), { workId: W, chapterId: C })).toMatchObject({ ok: false, code: 'load_failed' });
  });
});

describe('getCommentReplies (03-01)', () => {
  it('continues a thread from a reply cursor', async () => {
    mocks.rpc.mockResolvedValue({
      data: { items: [visible(14, { parent_id: id(1) }), placeholder(15, 'deleted', { parent_id: id(1) })], next_cursor: { id: id(15), created_at: T } },
      error: null,
    });
    const result = await lib.getCommentReplies(client(), { parentId: id(1), cursorId: id(13) });
    expect(mocks.rpc).toHaveBeenCalledWith('get_comment_replies', { p_parent_id: id(1), p_limit: 20, p_cursor_id: id(13) });
    if (!result.ok) throw new Error('expected ok');
    expect(result.page.items.map((r) => r.state)).toEqual(['visible', 'deleted']);
    expect(result.page.nextCursor).toBe(id(15));
  });

  it('rejects replies that belong to another thread', async () => {
    mocks.rpc.mockResolvedValue({ data: { items: [visible(14, { parent_id: id(2) })], next_cursor: null }, error: null });
    expect(await lib.getCommentReplies(client(), { parentId: id(1) })).toMatchObject({ ok: false, code: 'load_failed' });
  });
});

describe('pure helpers', () => {
  it('mergeCommentPages drops ids already shown (likes-sort drift)', () => {
    const merged = lib.mergeCommentPages([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }, { id: 'c' }]);
    expect(merged.map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('commentCapabilities follows ownership, blocker and placeholder state', () => {
    const open = { commentsEnabled: true, blocker: null };
    const mine = { state: 'visible', id: id(1), parentId: null, isMine: true } as never;
    const other = { state: 'visible', id: id(2), parentId: null, isMine: false } as never;
    const reply = { state: 'visible', id: id(3), parentId: id(9), isMine: false } as never;
    const gone = { state: 'deleted', id: id(4), parentId: null, placeholder: '삭제된 댓글' } as never;
    expect(lib.commentCapabilities(mine, open)).toEqual({ canLike: true, canReply: true, canReport: false, canEdit: true, canDelete: true });
    expect(lib.commentCapabilities(other, open)).toEqual({ canLike: true, canReply: true, canReport: true, canEdit: false, canDelete: false });
    expect(lib.commentCapabilities(reply, open, false)).toMatchObject({ canReply: false });
    expect(lib.commentCapabilities(gone, open)).toEqual({ canLike: false, canReply: false, canReport: false, canEdit: false, canDelete: false });
    expect(lib.commentCapabilities(mine, { commentsEnabled: true, blocker: 'comment_suspended' }))
      .toMatchObject({ canEdit: false, canDelete: true, canLike: true });
    expect(lib.commentCapabilities(other, { commentsEnabled: true, blocker: 'write_suspended' }))
      .toMatchObject({ canLike: false, canReport: false });
  });

  it('commentCapabilities: only anonymous viewers keep the reply button (login prompt); blocked writers do not', () => {
    const other = { state: 'visible', id: id(2), parentId: null, isMine: false } as never;
    const reply = { state: 'visible', id: id(3), parentId: id(9), isMine: false } as never;
    // Anonymous: reply/like/report stay visible so the UI can ask for login.
    expect(lib.commentCapabilities(other, { commentsEnabled: true, blocker: 'auth_required' }))
      .toEqual({ canLike: true, canReply: true, canReport: true, canEdit: false, canDelete: false });
    // D-01: unverified readers like and report but cannot reply.
    expect(lib.commentCapabilities(other, { commentsEnabled: true, blocker: 'verification_required' }))
      .toEqual({ canLike: true, canReply: false, canReport: true, canEdit: false, canDelete: false });
    // D-12: comment suspension blocks replies only; like and report remain.
    expect(lib.commentCapabilities(other, { commentsEnabled: true, blocker: 'comment_suspended' }))
      .toEqual({ canLike: true, canReply: false, canReport: true, canEdit: false, canDelete: false });
    // Account suspension blocks every write, including like and report.
    expect(lib.commentCapabilities(other, { commentsEnabled: true, blocker: 'write_suspended' }))
      .toEqual({ canLike: false, canReply: false, canReport: false, canEdit: false, canDelete: false });
    for (const blocker of ['verification_required', 'comment_suspended', 'write_suspended'] as const) {
      expect(lib.commentCapabilities(reply, { commentsEnabled: true, blocker }).canReply).toBe(false);
    }
  });

  it('validateCommentBody trims and counts code points up to 800', () => {
    expect(lib.validateCommentBody('  안녕  ')).toEqual({ ok: true, body: '안녕' });
    expect(lib.validateCommentBody('   ')).toEqual({ ok: false, code: 'invalid_comment_body' });
    expect(lib.validateCommentBody('😀'.repeat(800))).toMatchObject({ ok: true });
    expect(lib.validateCommentBody('가'.repeat(801))).toEqual({ ok: false, code: 'comment_too_long' });
  });

  it('COMMENT_REPORT_CATEGORIES matches the 0060 CHECK and differs from work report categories', () => {
    expect(lib.COMMENT_REPORT_CATEGORIES).toEqual(['욕설·비하·혐오', '스포일러', '광고·도배', '기타']);
    expect(REPORT_CATEGORIES).toEqual(['내용 불일치/표절', '혐오·유해 콘텐츠', '부적절한 표지', '스팸/광고', '기타']);
  });

  it('mapCommentDbError passes known codes only', () => {
    expect(lib.mapCommentDbError({ message: 'comment_rate_limited' })).toBe('comment_rate_limited');
    expect(lib.mapCommentDbError({ message: 'already_reported' })).toBe('already_reported');
    expect(lib.mapCommentDbError({ message: 'permission denied for function create_comment' })).toBe('auth_required');
    expect(lib.mapCommentDbError({ message: 'browser session required' })).toBe('unavailable');
    expect(lib.mapCommentDbError({ message: 'duplicate key value violates unique constraint "x"' })).toBe('unavailable');
    expect(lib.mapCommentDbError(null)).toBe('unavailable');
  });
});

describe('comment Server Actions (03-02)', () => {
  const PATH = `/works/${W}/chapters/${C}`;

  it('creates a comment with session identity only and revalidates the chapter', async () => {
    mocks.rpc.mockResolvedValue({ data: { id: id(5), parent_id: null, chapter_id: C, created_at: T }, error: null });
    const forged = { workId: W, chapterId: C, body: '  첫 댓글 ', userId: id(99), authorId: id(99) } as never;
    const result = await actions.createCommentAction(forged);
    expect(result).toEqual({ ok: true, id: id(5), parentId: null, createdAt: '2026-12-13T10:00:00.123Z' });
    expect(mocks.rpc).toHaveBeenCalledWith('create_comment', { p_work_id: W, p_chapter_id: C, p_body: '첫 댓글', p_parent_id: null });
    expect(JSON.stringify(mocks.rpc.mock.calls)).not.toContain(id(99));
    expect(mocks.revalidatePath).toHaveBeenCalledWith(PATH);
  });

  it('posts a reply under the given parent', async () => {
    mocks.rpc.mockResolvedValue({ data: { id: id(6), parent_id: id(1), chapter_id: C, created_at: T }, error: null });
    expect(await actions.createCommentAction({ workId: W, chapterId: C, body: '답글', parentId: id(1) }))
      .toMatchObject({ ok: true, parentId: id(1) });
    expect(mocks.rpc).toHaveBeenCalledWith('create_comment', expect.objectContaining({ p_parent_id: id(1) }));
  });

  it('refuses anonymous callers for every mutation without touching the DB', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    const results = await Promise.all([
      actions.createCommentAction({ workId: W, chapterId: C, body: '글' }),
      actions.editCommentAction({ workId: W, chapterId: C, commentId: id(1), body: '글' }),
      actions.deleteCommentAction({ workId: W, chapterId: C, commentId: id(1) }),
      actions.toggleCommentLikeAction({ workId: W, chapterId: C, commentId: id(1) }),
      actions.reportCommentAction({ workId: W, chapterId: C, commentId: id(1), reasonCategory: '기타' }),
    ]);
    for (const result of results) expect(result).toEqual({ ok: false, code: 'auth_required', error: '로그인이 필요해요.' });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('treats a failing session lookup as unauthenticated', async () => {
    mocks.getUser.mockRejectedValue(new Error('jwt expired'));
    expect(await actions.createCommentAction({ workId: W, chapterId: C, body: '글' })).toMatchObject({ ok: false, code: 'auth_required' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('validates input before calling the DB', async () => {
    expect(await actions.createCommentAction({ workId: W, chapterId: C, body: '  ' })).toMatchObject({ code: 'invalid_comment_body' });
    expect(await actions.createCommentAction({ workId: W, chapterId: C, body: '가'.repeat(801) }))
      .toEqual({ ok: false, code: 'comment_too_long', error: '댓글은 800자까지 쓸 수 있어요.' });
    expect(await actions.createCommentAction({ workId: 'nope', chapterId: C, body: '글' })).toMatchObject({ code: 'invalid_input' });
    expect(await actions.editCommentAction({ workId: W, chapterId: C, commentId: 'x', body: '글' })).toMatchObject({ code: 'invalid_input' });
    expect(await actions.reportCommentAction({ workId: W, chapterId: C, commentId: id(1), reasonCategory: '혐오·유해 콘텐츠' }))
      .toMatchObject({ code: 'invalid_report_reason' });
    expect(await actions.createCommentAction(null as never)).toMatchObject({ code: 'invalid_input' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['comment_rate_limited', '잠시 후 다시 시도해 주세요. 댓글은 1분에 5개까지 쓸 수 있어요.'],
    ['verification_required', '본인 확인 후 댓글을 쓸 수 있어요'],
    ['comment_suspended', '댓글 작성이 제한된 계정이에요'],
    ['write_suspended', '계정 이용이 제한되어 이 작업을 할 수 없어요. 기존 작품과 구매한 회차는 계속 볼 수 있어요.'],
    ['comments_closed', '작가가 댓글을 닫았어요'],
    ['parent_unavailable', '삭제되었거나 숨겨진 댓글에는 답글을 달 수 없어요.'],
  ])('maps create_comment %s to a stable result and keeps the cache', async (code, message) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: code, code: 'P0001' } });
    expect(await actions.createCommentAction({ workId: W, chapterId: C, body: '글' })).toEqual({ ok: false, code, error: message });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('hides unexpected DB errors and thrown failures', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'syntax error at or near "select"', code: '42601' } });
    const raw = await actions.createCommentAction({ workId: W, chapterId: C, body: '글' });
    expect(raw).toEqual({ ok: false, code: 'unavailable', error: '지금은 처리할 수 없어요. 잠시 후 다시 시도해 주세요.' });
    expect(JSON.stringify(raw)).not.toContain('syntax');

    mocks.rpc.mockRejectedValueOnce(new Error('ECONNRESET'));
    expect(await actions.deleteCommentAction({ workId: W, chapterId: C, commentId: id(1) })).toMatchObject({ ok: false, code: 'unavailable' });
  });

  it('edits and deletes own comments', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: id(1), edited_at: T }, error: null });
    expect(await actions.editCommentAction({ workId: W, chapterId: C, commentId: id(1), body: ' 고친 글 ' }))
      .toEqual({ ok: true, id: id(1), body: '고친 글', editedAt: '2026-12-13T10:00:00.123Z' });
    expect(mocks.rpc).toHaveBeenLastCalledWith('edit_comment', { p_comment_id: id(1), p_body: '고친 글' });

    mocks.rpc.mockResolvedValueOnce({ data: { id: id(1), deleted_at: T }, error: null });
    expect(await actions.deleteCommentAction({ workId: W, chapterId: C, commentId: id(1) })).toEqual({ ok: true, id: id(1) });
    expect(mocks.rpc).toHaveBeenLastCalledWith('delete_comment', { p_comment_id: id(1) });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(2);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(PATH);

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'not_comment_author' } });
    expect(await actions.editCommentAction({ workId: W, chapterId: C, commentId: id(2), body: '남의 글' }))
      .toMatchObject({ ok: false, code: 'not_comment_author' });
  });

  it('toggles likes from the DB state without revalidating the page', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { liked: true, like_count: 3 }, error: null });
    expect(await actions.toggleCommentLikeAction({ workId: W, chapterId: C, commentId: id(1) }))
      .toEqual({ ok: true, liked: true, likeCount: 3 });
    expect(mocks.rpc).toHaveBeenCalledWith('toggle_comment_like', { p_comment_id: id(1) });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'comment_unavailable' } });
    expect(await actions.toggleCommentLikeAction({ workId: W, chapterId: C, commentId: id(1) }))
      .toMatchObject({ ok: false, code: 'comment_unavailable' });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('reports with the comment categories, no verification step, and maps duplicates', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: id(50), created_at: T }, error: null });
    expect(await actions.reportCommentAction({ workId: W, chapterId: C, commentId: id(1), reasonCategory: '스포일러' }))
      .toEqual({ ok: true, id: id(50) });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith('report_comment', { p_comment_id: id(1), p_reason_category: '스포일러' });

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'already_reported' } });
    expect(await actions.reportCommentAction({ workId: W, chapterId: C, commentId: id(1), reasonCategory: '기타' }))
      .toEqual({ ok: false, code: 'already_reported', error: '이미 신고한 댓글이에요' });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'own_comment' } });
    expect(await actions.reportCommentAction({ workId: W, chapterId: C, commentId: id(1), reasonCategory: '기타' }))
      .toMatchObject({ ok: false, code: 'own_comment' });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('loads pages and replies for anonymous viewers through the session client', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    mocks.rpc.mockResolvedValueOnce(pageResponse([thread(visible(1))], { viewer_blocker: 'auth_required' }));
    const page = await actions.loadChapterCommentsAction({ workId: W, chapterId: C, sort: 'likes', cursor: { id: id(3), likeCount: 0 } });
    expect(page).toMatchObject({ ok: true, page: { viewer: { loggedIn: false } } });
    expect(mocks.rpc).toHaveBeenCalledWith('get_chapter_comments', expect.objectContaining({ p_sort: 'likes', p_cursor_id: id(3) }));

    mocks.rpc.mockResolvedValueOnce({ data: { items: [], next_cursor: null }, error: null });
    expect(await actions.loadCommentRepliesAction({ parentId: id(1), cursorId: id(13) }))
      .toEqual({ ok: true, page: { items: [], nextCursor: null } });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

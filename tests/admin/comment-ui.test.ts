import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
vi.mock('@/app/admin/actions', () => ({
  adjustUserSanctionAction: vi.fn(),
  moderateReportGroupAction: vi.fn(),
  resolveReviewRequestAction: vi.fn(),
  unblindTargetAction: vi.fn(),
}));
vi.mock('@/app/admin/comment-actions', () => ({ moderateCommentReportsAction: vi.fn() }));

import { QueueTabs } from '@/components/admin/report-queue';
import {
  CommentQueue,
  commentDetailHref,
  commentLocation,
} from '@/components/admin/comment-queue';
import {
  CommentModerationForm,
  CommentStatusMessage,
  DurationPreview,
} from '@/components/admin/comment-moderation-form';
import {
  COMMENT_ACTION_CHOICES,
  STALE_MESSAGE,
  describeCommentFailure,
  durationChoices,
  estimateEndsAt,
  resolveCommand,
  validateCommentForm,
} from '@/lib/admin/comment-form';
import { parseQueueParams, queueHref } from '@/lib/admin/queue-params';
import type { CommentReportGroupSummary } from '@/lib/admin/comment-types';
import type { AdminPage } from '@/lib/admin/types';

const A1 = '11111111-1111-4111-8111-111111111111';
const C1 = '33333333-3333-4333-8333-333333333333';

const group = (over: Partial<CommentReportGroupSummary> = {}): CommentReportGroupSummary => ({
  commentId: C1,
  workId: 'w1',
  chapterId: 'c1',
  workTitle: '별빛 도서관',
  chapterTitle: '첫 장',
  chapterOrderIndex: 2,
  isReply: false,
  commentState: 'visible',
  bodyExcerpt: '<script>alert(1)</script> 본문',
  authorId: 'u1',
  authorName: '닉네임',
  authorRole: 'reader',
  reportCount: 3,
  categories: ['스팸'],
  status: 'open',
  statuses: ['open'],
  oldestReportedAt: '2026-12-01T00:00:00.000Z',
  anchorReportId: A1,
  ...over,
});
const page = (items: CommentReportGroupSummary[], hasNext = false): AdminPage<CommentReportGroupSummary> => ({
  items,
  hasNext,
  totalCount: items.length,
} as AdminPage<CommentReportGroupSummary>);

describe('comment tab URL state', () => {
  it('orders the four tabs and links to tab=comments', () => {
    const html = renderToStaticMarkup(createElement(QueueTabs, { state: parseQueueParams({ tab: 'comments' }) }));
    const labels = [...html.matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]);
    expect(labels).toEqual(['작품·회차 신고', '댓글 신고', '작가 재검토', '제재 이력']);
    expect(html).toContain('href="/admin?tab=comments"');
    expect(html).toMatch(/href="\/admin\?tab=comments"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/admin\?tab=comments"/);
    expect(html).toContain('href="/admin?tab=reviews"');
    expect(html).toContain('href="/admin?tab=sanctions"');
    expect(html).toContain('href="/admin"');
  });

  it('keeps status and page for the comments tab and round-trips', () => {
    const state = parseQueueParams({ tab: 'comments', status: 'resolved', page: '3' });
    expect(state).toMatchObject({ tab: 'comments', status: 'resolved', page: 3 });
    expect(queueHref(state)).toBe('/admin?tab=comments&status=resolved&page=3');
    expect(parseQueueParams(Object.fromEntries(new URLSearchParams(queueHref(state).split('?')[1])))).toEqual(state);
  });

  it('falls back to open for unknown status and still ignores status elsewhere', () => {
    expect(parseQueueParams({ tab: 'comments', status: 'bogus' }).status).toBe('open');
    expect(parseQueueParams({ tab: 'reviews', status: 'resolved' }).status).toBe('open');
  });
});

describe('comment queue', () => {
  const state = parseQueueParams({ tab: 'comments', status: 'all', page: '2' });

  it('renders rows with link, role, count, location and escapes the body', () => {
    const html = renderToStaticMarkup(createElement(CommentQueue, { state, page: page([group()]) }));
    expect(html).toContain(`href="/admin/comments/${A1}?tab=comments&amp;status=all&amp;page=2"`);
    expect(html).toContain('독자');
    expect(html).toContain('신고 3건');
    expect(html).toContain('닉네임 · 별빛 도서관 3화 댓글');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('shows the empty message for the open queue', () => {
    const html = renderToStaticMarkup(
      createElement(CommentQueue, { state: parseQueueParams({ tab: 'comments' }), page: page([]) })
    );
    expect(html).toContain('미처리 댓글 신고가 없습니다');
  });

  it('exposes no reporter identity', () => {
    const html = renderToStaticMarkup(createElement(CommentQueue, { state, page: page([group()]) }));
    expect(html).not.toMatch(/reporter|신고자/);
  });

  it('builds location and detail href helpers', () => {
    expect(commentLocation(group({ chapterOrderIndex: null, chapterTitle: '프롤로그' }))).toBe('별빛 도서관 프롤로그 댓글');
    expect(commentDetailHref(parseQueueParams({}), group())).toBe(`/admin/comments/${A1}`);
  });
});

describe('comment action rules', () => {
  it('offers five actions and the preset durations', () => {
    expect(COMMENT_ACTION_CHOICES.map((c) => c.label)).toEqual(['댓글 숨김', '경고', '댓글 정지', '계정 정지', '기각']);
    expect(durationChoices('comment_suspend')).toEqual([1, 7, 30, 'permanent']);
    expect(durationChoices('account_suspend')).toEqual([7, 30, 'permanent']);
    expect(durationChoices('hide')).toEqual([]);
  });

  it('maps permanent to its own action and rejects missing or wrong durations', () => {
    expect(resolveCommand('comment_suspend', 'permanent')).toEqual({ action: 'comment_permanent_suspend', durationDays: null });
    expect(resolveCommand('account_suspend', 'permanent')).toEqual({ action: 'account_permanent_suspend', durationDays: null });
    expect(resolveCommand('comment_suspend', 7)).toEqual({ action: 'comment_suspend', durationDays: 7 });
    expect(resolveCommand('account_suspend', 1)).toBeNull();
    expect(resolveCommand('account_suspend', null)).toBeNull();
    expect(resolveCommand('hide', null)).toEqual({ action: 'hide', durationDays: null });
    expect(resolveCommand('dismiss', null)).toEqual({ action: 'dismiss', durationDays: null });
  });

  it('requires both reasons except for dismiss and enforces length limits', () => {
    expect(validateCommentForm({ choice: 'hide', duration: null, reason: ' ', publicReason: '' })).toEqual({
      reason: '조치 사유를 입력해 주세요.',
      publicReason: '조치 사유를 입력해 주세요.',
    });
    expect(validateCommentForm({ choice: 'dismiss', duration: null, reason: '', publicReason: '' })).toEqual({});
    expect(validateCommentForm({ choice: 'warn', duration: null, reason: 'a'.repeat(2001), publicReason: 'b' }).reason).toMatch(/2000/);
    expect(validateCommentForm({ choice: 'warn', duration: null, reason: 'a', publicReason: 'b'.repeat(501) }).publicReason).toMatch(/500/);
    expect(validateCommentForm({ choice: 'comment_suspend', duration: null, reason: 'a', publicReason: 'b' }).duration).toBeTruthy();
    expect(validateCommentForm({ choice: 'comment_suspend', duration: 'permanent', reason: 'a', publicReason: 'b' })).toEqual({});
  });

  it('estimates the end time from the captured base time only', () => {
    const base = Date.parse('2026-12-14T00:00:00.000Z');
    expect(estimateEndsAt(7, base)).toBe('2026-12-21T00:00:00.000Z');
    expect(estimateEndsAt('permanent', base)).toBeNull();
    expect(estimateEndsAt(7, null)).toBeNull();
  });

  it('maps failures: stale, reason, self sanction, generic', () => {
    expect(describeCommentFailure({ ok: false, error: 'stale_target' })).toEqual({ kind: 'stale' });
    expect(describeCommentFailure({ ok: false, error: 'conflict' })).toEqual({ kind: 'stale' });
    expect(describeCommentFailure({ ok: false, error: 'self_sanction_forbidden' })).toMatchObject({ kind: 'error', message: '자기 자신은 제재할 수 없어요.' });
    expect(describeCommentFailure({ ok: false, error: 'unavailable' })).toMatchObject({ message: '처리하지 못했습니다. 다시 시도해 주세요.' });
  });
});

describe('comment moderation form', () => {
  const props = { commentId: C1, reportIds: [A1], targetVersion: 'v1', authorName: '닉네임', targetName: '별빛 도서관 3화 댓글' };

  it('renders the default hide action with counters, aria and 44px targets', () => {
    const html = renderToStaticMarkup(createElement(CommentModerationForm, props));
    expect(html).toContain('댓글 숨김 확정');
    expect(html).toContain('0/2000');
    expect(html).toContain('0/500');
    expect(html).toContain('작성자에게 전달되는 사유');
    expect(html).toContain('min-h-11');
    expect(html).toContain('aria-live="polite"');
    // 29-UAT O2: focused controls keep clear of the 56px sticky admin header.
    expect(html).toContain('[&amp;_:is(select,textarea,input,button)]:scroll-mt-20');
    expect(html).toContain('이 댓글을 숨깁니다. 답글은 유지되고 작성자에게 사유가 전달돼요.');
    expect(html).toContain('검토한 미처리 신고 1건');
    expect(html).not.toMatch(/reporter/i);
  });

  it('shows the stale message with a refresh button and an error alert', () => {
    const stale = renderToStaticMarkup(createElement(CommentStatusMessage, { status: { kind: 'stale' }, onRefresh: () => {} }));
    expect(stale).toContain(STALE_MESSAGE);
    expect(stale).toContain('다른 관리자가 이 항목을 변경했습니다. 새로고침 후 확인해 주세요');
    expect(stale).toContain('새로고침');
    const error = renderToStaticMarkup(
      createElement(CommentStatusMessage, { status: { kind: 'error', message: '처리하지 못했습니다. 다시 시도해 주세요.' }, onRefresh: () => {} })
    );
    expect(error).toContain('role="alert"');
    // 29-UAT O3: one live region only — role="alert" must not sit inside an aria-live wrapper.
    expect(stale).toContain('role="alert"');
    expect(stale).not.toContain('aria-live');
  });

  it('marks the duration preview as an estimate in UTC and local time', () => {
    const base = Date.parse('2026-12-14T00:00:00.000Z');
    const html = renderToStaticMarkup(createElement(DurationPreview, { duration: 7, baseTime: base }));
    expect(html).toContain('추정');
    expect(html).toContain('UTC 2026-12-21T00:00:00.000Z');
    expect(renderToStaticMarkup(createElement(DurationPreview, { duration: 'permanent', baseTime: base }))).toContain('영구');
    expect(renderToStaticMarkup(createElement(DurationPreview, { duration: null, baseTime: null }))).toContain('기간을 선택하면');
  });
});

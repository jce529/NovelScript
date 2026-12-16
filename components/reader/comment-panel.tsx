'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback, useId, useMemo, useReducer, useRef, useState, useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { toast } from 'sonner';
import {
  ChevronDown, CornerDownRight, Flag, Heart, LoaderCircle, MessageSquare, Pencil, Trash2, X,
} from 'lucide-react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  COMMENT_BODY_MAX,
  COMMENT_DELETED_PLACEHOLDER,
  COMMENT_ERROR_MESSAGES,
  COMMENT_REPORT_CATEGORIES,
  commentBlockerNotice,
  commentBodyLength,
  commentCapabilities,
  mergeCommentPages,
  validateCommentBody,
  type ChapterCommentsInput,
  type ChapterCommentsPage,
  type CommentCursor,
  type CommentErrorCode,
  type CommentItem,
  type CommentRepliesInput,
  type CommentRepliesPage,
  type CommentReportCategory,
  type CommentResult,
  type CommentSort,
  type CommentThread,
  type CommentViewerState,
  type VisibleComment,
} from '@/lib/reader/comments';
import {
  createCommentAction,
  deleteCommentAction,
  editCommentAction,
  loadChapterCommentsAction,
  loadCommentRepliesAction,
  reportCommentAction,
  toggleCommentLikeAction,
} from '@/app/works/[workId]/chapters/[chapterId]/comment-actions';

/**
 * Phase 29-04 reader comment panel (CMT-01~04/06, 29-UI-SPEC 독자 댓글 창).
 *
 * The list state lives in `CommentPanel`, which ViewerShell renders unconditionally (never keyed by
 * open state), so opening/closing the sheet and the RSC re-render that `revalidatePath` attaches to
 * create/edit/delete responses never reset the list or remount the viewer. Server props are read
 * once (useReducer initializer); later prop changes are ignored on purpose.
 *
 * Bodies are React text nodes only (T-29-11). Placeholder rows render the placeholder copy and
 * nothing else — no body, author, likes or actions (D-06, T-29-12).
 */

// ---------------------------------------------------------------------------
// Pure state
// ---------------------------------------------------------------------------

export interface CommentPanelState {
  sort: CommentSort;
  status: 'ready' | 'loading' | 'error';
  loadError: string | null;
  more: 'idle' | 'loading' | 'error';
  /** null until a page has loaded (bar shows plain `댓글`). */
  total: number | null;
  /** null until a page has loaded; the composer is hidden without it. */
  viewer: CommentViewerState | null;
  items: CommentThread[];
  nextCursor: CommentCursor | null;
  /** The write succeeded but re-reading the list failed: keep the list, offer a retry, never
   * suggest re-submitting. `threadId`/`targetId` identify a reply refresh. */
  refreshError: { message: string; threadId: string | null; targetId: string | null } | null;
}

export const COMMENT_REFRESH_FAILED = '댓글을 등록했어요. 목록을 불러오지 못했어요.';
export const REPLY_REFRESH_FAILED = '답글을 등록했어요. 목록을 불러오지 못했어요.';
/** Pages of replies read after posting a reply, until the new reply shows up (20 each). */
export const REPLY_FOLLOW_PAGES = 10;

export type CommentPanelEvent =
  | { type: 'load-start'; sort: CommentSort }
  | { type: 'load-success'; sort: CommentSort; page: ChapterCommentsPage }
  | { type: 'load-failure'; error: string }
  | { type: 'more-start' }
  | { type: 'more-success'; page: ChapterCommentsPage }
  | { type: 'more-failure' }
  | { type: 'replies-loaded'; parentId: string; page: CommentRepliesPage }
  | { type: 'reply-created'; parentId: string }
  | { type: 'item-patch'; id: string; patch: Partial<Pick<VisibleComment, 'body' | 'edited' | 'liked' | 'likeCount'>> }
  | { type: 'item-deleted'; id: string }
  | { type: 'refresh-failed'; message: string; sort: CommentSort; threadId: string | null; targetId: string | null }
  | { type: 'refresh-cleared' }
  /** Fresh server props after a revalidate re-render (same ViewerShell, new `initial`). */
  | { type: 'server-sync'; page: ChapterCommentsPage };

export function initialCommentPanelState(
  initial: CommentResult<{ page: ChapterCommentsPage }> | null | undefined,
): CommentPanelState {
  const base: CommentPanelState = {
    sort: 'latest', status: 'ready', loadError: null, more: 'idle', total: null, viewer: null, items: [], nextCursor: null,
    refreshError: null,
  };
  if (initial && initial.ok) {
    return { ...base, total: initial.page.total, viewer: initial.page.viewer, items: initial.page.items, nextCursor: initial.page.nextCursor };
  }
  return { ...base, status: 'error', loadError: initial && !initial.ok ? initial.error : COMMENT_ERROR_MESSAGES.load_failed };
}

function mapItems(items: CommentThread[], id: string, fn: (item: CommentItem) => CommentItem): CommentThread[] {
  return items.map((thread) => {
    if (thread.id === id) {
      const next = fn(thread);
      return { ...next, replyCount: thread.replyCount, replies: thread.replies, repliesCursor: thread.repliesCursor } as CommentThread;
    }
    if (!thread.replies.some((reply) => reply.id === id)) return thread;
    return { ...thread, replies: thread.replies.map((reply) => (reply.id === id ? fn(reply) : reply)) };
  });
}

function syncThread(local: CommentThread, server: CommentThread): CommentThread {
  const fresh = new Map(server.replies.map((reply) => [reply.id, reply]));
  const replies = mergeCommentPages(local.replies.map((reply) => fresh.get(reply.id) ?? reply), server.replies);
  const replyCount = Math.max(server.replyCount, replies.length);
  const last = replies[replies.length - 1];
  return {
    ...server,
    replies,
    replyCount,
    repliesCursor: replyCount > replies.length && last ? (local.repliesCursor ?? last.id) : null,
  } as CommentThread;
}

/**
 * Applies a fresh server first page without losing local work: viewer permissions and the count
 * always follow the server (closed work, new blocker); threads on the server page replace their
 * local copy by id (a comment hidden or deleted meanwhile becomes a placeholder) while keeping
 * replies the reader already expanded; threads only loaded locally (더 보기) stay; on the latest
 * sort, server threads the list does not have yet are put on top.
 */
export function syncWithServer(state: CommentPanelState, page: ChapterCommentsPage): CommentPanelState {
  if (state.status === 'error' && state.viewer === null) {
    return { ...state, status: 'ready', loadError: null, total: page.total, viewer: page.viewer, items: page.items, nextCursor: page.nextCursor };
  }
  const server = new Map(page.items.map((thread) => [thread.id, thread]));
  const local = new Set(state.items.map((thread) => thread.id));
  const synced = state.items.map((thread) => {
    const fresh = server.get(thread.id);
    return fresh ? syncThread(thread, fresh) : thread;
  });
  const added = state.sort === 'latest' ? page.items.filter((thread) => !local.has(thread.id)) : [];
  return {
    ...state,
    total: page.total,
    viewer: page.viewer,
    items: [...added, ...synced],
    nextCursor: state.items.length === 0 ? page.nextCursor : state.nextCursor,
  };
}

export function commentPanelReducer(state: CommentPanelState, event: CommentPanelEvent): CommentPanelState {
  switch (event.type) {
    case 'load-start':
      return { ...state, sort: event.sort, status: 'loading', loadError: null, more: 'idle' };
    case 'load-success':
      return {
        ...state, sort: event.sort, status: 'ready', loadError: null, more: 'idle', refreshError: null,
        total: event.page.total, viewer: event.page.viewer, items: event.page.items, nextCursor: event.page.nextCursor,
      };
    case 'load-failure':
      return { ...state, status: 'error', loadError: event.error };
    case 'more-start':
      return { ...state, more: 'loading' };
    case 'more-success':
      return {
        ...state, more: 'idle', total: event.page.total, viewer: event.page.viewer,
        items: mergeCommentPages(state.items, event.page.items), nextCursor: event.page.nextCursor,
      };
    case 'more-failure':
      return { ...state, more: 'error' };
    case 'replies-loaded':
      return {
        ...state,
        items: state.items.map((thread) => (thread.id === event.parentId
          ? { ...thread, replies: mergeCommentPages(thread.replies, event.page.items), repliesCursor: event.page.nextCursor }
          : thread)),
      };
    case 'reply-created':
      return {
        ...state,
        total: state.total === null ? null : state.total + 1,
        items: state.items.map((thread) => (thread.id === event.parentId ? { ...thread, replyCount: thread.replyCount + 1 } : thread)),
      };
    case 'item-patch':
      return {
        ...state,
        items: mapItems(state.items, event.id, (item) => (item.state === 'visible' ? { ...item, ...event.patch } : item)),
      };
    case 'refresh-failed':
      return {
        ...state, sort: event.sort, status: 'ready',
        refreshError: { message: event.message, threadId: event.threadId, targetId: event.targetId },
      };
    case 'refresh-cleared':
      return { ...state, refreshError: null };
    case 'server-sync':
      return syncWithServer(state, event.page);
    case 'item-deleted': {
      let removed = false;
      const items = mapItems(state.items, event.id, (item) => {
        if (item.state !== 'visible') return item;
        removed = true;
        return { state: 'deleted', id: item.id, parentId: item.parentId, placeholder: COMMENT_DELETED_PLACEHOLDER };
      });
      return { ...state, items, total: removed && state.total !== null ? Math.max(0, state.total - 1) : state.total };
    }
  }
}

export function commentEntryLabel(total: number | null): string {
  return total === null ? '댓글' : `댓글 ${total}`;
}

export function formatCommentTime(iso: string, now: number = Date.now()): string {
  const time = Date.parse(iso);
  const minutes = Math.floor(Math.max(0, now - time) / 60000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(time));
}

/** Local-timezone end of a comment suspension (UI-SPEC: `{종료 일시 로컬 시간대} 까지`). */
export function formatRestrictionEnd(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

export const DESKTOP_QUERY = '(min-width: 768px)';
export function sheetSideFor(desktop: boolean): 'right' | 'bottom' {
  return desktop ? 'right' : 'bottom';
}

export const DRAG_CLOSE_PX = 96;
export function shouldCloseOnDrag(dy: number): boolean {
  return dy >= DRAG_CLOSE_PX;
}

// ---------------------------------------------------------------------------
// Controller (side effects; injectable actions for tests)
// ---------------------------------------------------------------------------

type CommentInputBase = { workId: string; chapterId: string };

export interface CommentPanelActions {
  load(input: ChapterCommentsInput): Promise<CommentResult<{ page: ChapterCommentsPage }>>;
  loadReplies(input: CommentRepliesInput): Promise<CommentResult<{ page: CommentRepliesPage }>>;
  create(input: CommentInputBase & { body: string; parentId?: string | null }): Promise<CommentResult<{ id: string; parentId: string | null; createdAt: string }>>;
  edit(input: CommentInputBase & { commentId: string; body: string }): Promise<CommentResult<{ id: string; body: string; editedAt: string }>>;
  remove(input: CommentInputBase & { commentId: string }): Promise<CommentResult<{ id: string }>>;
  toggleLike(input: CommentInputBase & { commentId: string }): Promise<CommentResult<{ liked: boolean; likeCount: number }>>;
  report(input: CommentInputBase & { commentId: string; reasonCategory: string }): Promise<CommentResult<{ id: string }>>;
}

export const SERVER_COMMENT_ACTIONS: CommentPanelActions = {
  load: loadChapterCommentsAction,
  loadReplies: loadCommentRepliesAction,
  create: createCommentAction,
  edit: editCommentAction,
  remove: deleteCommentAction,
  toggleLike: toggleCommentLikeAction,
  report: reportCommentAction,
};

export interface CommentNotifier {
  error(message: string): void;
  success(message: string): void;
  /** Anonymous viewer pressed like/report/reply. */
  login(): void;
}

/** `refreshFailed`: the write is saved but the list could not be re-read (input is still cleared). */
export type CommentOutcome = { ok: true; refreshFailed?: true } | { ok: false; code: CommentErrorCode; error: string };

const unavailable = (): CommentOutcome => ({ ok: false, code: 'unavailable', error: COMMENT_ERROR_MESSAGES.unavailable });

async function call<T>(fn: () => Promise<CommentResult<T>>): Promise<CommentResult<T>> {
  try {
    const result = await fn();
    return result ?? (unavailable() as CommentResult<T>);
  } catch {
    return unavailable() as CommentResult<T>;
  }
}

export function createCommentController({
  actions, workId, chapterId, dispatch, notify,
}: {
  actions: CommentPanelActions;
  workId: string;
  chapterId: string;
  dispatch: (event: CommentPanelEvent) => void;
  notify: CommentNotifier;
}) {
  const ctx = { workId, chapterId };
  const likePending = new Set<string>();

  async function reload(sort: CommentSort): Promise<boolean> {
    dispatch({ type: 'load-start', sort });
    const result = await call(() => actions.load({ ...ctx, sort }));
    if (result.ok) dispatch({ type: 'load-success', sort, page: result.page });
    else dispatch({ type: 'load-failure', error: result.code === 'chapter_unavailable' ? result.error : COMMENT_ERROR_MESSAGES.load_failed });
    return result.ok;
  }

  /** Re-reads the latest first page but keeps the current list on failure (post-write refresh). */
  async function refreshLatest(previousSort: CommentSort): Promise<boolean> {
    dispatch({ type: 'load-start', sort: 'latest' });
    const result = await call(() => actions.load({ ...ctx, sort: 'latest' }));
    if (result.ok) {
      dispatch({ type: 'load-success', sort: 'latest', page: result.page });
      return true;
    }
    dispatch({ type: 'refresh-failed', message: COMMENT_REFRESH_FAILED, sort: previousSort, threadId: null, targetId: null });
    return false;
  }

  /** Reads the thread forward from its last shown reply until `targetId` appears (bounded), so a
   * new reply shows even when many older replies were still unloaded. */
  async function followReplies(thread: CommentThread, targetId: string | null): Promise<boolean> {
    let cursorId = thread.replies[thread.replies.length - 1]?.id ?? null;
    for (let i = 0; i < REPLY_FOLLOW_PAGES; i += 1) {
      const result = await call(() => actions.loadReplies({ parentId: thread.id, cursorId }));
      if (!result.ok) return false;
      dispatch({ type: 'replies-loaded', parentId: thread.id, page: result.page });
      if (!targetId || !result.page.nextCursor || result.page.items.some((reply) => reply.id === targetId)) return true;
      cursorId = result.page.nextCursor;
    }
    return true;
  }

  async function loadReplies(thread: CommentThread): Promise<boolean> {
    const cursorId = thread.replies[thread.replies.length - 1]?.id ?? null;
    const result = await call(() => actions.loadReplies({ parentId: thread.id, cursorId }));
    if (result.ok) dispatch({ type: 'replies-loaded', parentId: thread.id, page: result.page });
    else notify.error(result.error);
    return result.ok;
  }

  return {
    changeSort: (sort: CommentSort) => reload(sort),
    retry: (sort: CommentSort) => reload(sort),

    async loadMore(sort: CommentSort, cursor: CommentCursor): Promise<boolean> {
      dispatch({ type: 'more-start' });
      const result = await call(() => actions.load({ ...ctx, sort, cursor }));
      if (result.ok) dispatch({ type: 'more-success', page: result.page });
      else dispatch({ type: 'more-failure' });
      return result.ok;
    },

    loadReplies,

    /** Retry for the "등록했어요. 목록을 불러오지 못했어요." banner. */
    async retryRefresh(state: Pick<CommentPanelState, 'refreshError' | 'items' | 'sort'>): Promise<boolean> {
      const pending = state.refreshError;
      if (!pending) return true;
      if (pending.threadId === null) return refreshLatest(state.sort);
      const thread = state.items.find((t) => t.id === pending.threadId);
      if (!thread) {
        dispatch({ type: 'refresh-cleared' });
        return true;
      }
      const ok = await followReplies(thread, pending.targetId);
      dispatch(ok ? { type: 'refresh-cleared' } : {
        type: 'refresh-failed', message: REPLY_REFRESH_FAILED, sort: state.sort, threadId: thread.id, targetId: pending.targetId,
      });
      return ok;
    },

    /** Top-level (thread = null) or reply. No optimistic insert: on success the latest page or the
     * thread's replies are re-read; on failure the caller keeps the input. */
    async submit(body: string, thread: CommentThread | null, currentSort: CommentSort = 'latest'): Promise<CommentOutcome> {
      const valid = validateCommentBody(body);
      if (!valid.ok) return { ok: false, code: valid.code, error: COMMENT_ERROR_MESSAGES[valid.code] };
      const result = await call(() => actions.create({ ...ctx, body: valid.body, parentId: thread?.id ?? null }));
      if (!result.ok) return { ok: false, code: result.code, error: result.error };
      if (thread) {
        dispatch({ type: 'reply-created', parentId: thread.id });
        if (!(await followReplies(thread, result.id))) {
          dispatch({ type: 'refresh-failed', message: REPLY_REFRESH_FAILED, sort: currentSort, threadId: thread.id, targetId: result.id });
          return { ok: true, refreshFailed: true };
        }
        dispatch({ type: 'refresh-cleared' });
      } else if (!(await refreshLatest(currentSort))) {
        return { ok: true, refreshFailed: true };
      }
      return { ok: true };
    },

    async saveEdit(item: VisibleComment, body: string): Promise<CommentOutcome> {
      const valid = validateCommentBody(body);
      if (!valid.ok) return { ok: false, code: valid.code, error: COMMENT_ERROR_MESSAGES[valid.code] };
      const result = await call(() => actions.edit({ ...ctx, commentId: item.id, body: valid.body }));
      if (!result.ok) return { ok: false, code: result.code, error: result.error };
      dispatch({ type: 'item-patch', id: item.id, patch: { body: result.body, edited: true } });
      return { ok: true };
    },

    async remove(item: VisibleComment): Promise<CommentOutcome> {
      const result = await call(() => actions.remove({ ...ctx, commentId: item.id }));
      if (!result.ok) {
        notify.error(result.error);
        return { ok: false, code: result.code, error: result.error };
      }
      dispatch({ type: 'item-deleted', id: item.id });
      return { ok: true };
    },

    /** Optimistic toggle; the server value settles it, a failure rolls back and toasts. */
    async toggleLike(item: VisibleComment, viewer: Pick<CommentViewerState, 'loggedIn'>): Promise<void> {
      if (!viewer.loggedIn) {
        notify.login();
        return;
      }
      if (likePending.has(item.id)) return;
      likePending.add(item.id);
      const before = { liked: item.liked, likeCount: item.likeCount };
      dispatch({
        type: 'item-patch', id: item.id,
        patch: { liked: !item.liked, likeCount: Math.max(0, item.likeCount + (item.liked ? -1 : 1)) },
      });
      try {
        const result = await call(() => actions.toggleLike({ ...ctx, commentId: item.id }));
        if (result.ok) {
          dispatch({ type: 'item-patch', id: item.id, patch: { liked: result.liked, likeCount: result.likeCount } });
        } else {
          dispatch({ type: 'item-patch', id: item.id, patch: before });
          if (result.code === 'auth_required') notify.login();
          else notify.error(result.error);
        }
      } finally {
        likePending.delete(item.id);
      }
    },

    async report(
      item: VisibleComment, reasonCategory: CommentReportCategory, viewer: Pick<CommentViewerState, 'loggedIn'>,
    ): Promise<CommentOutcome> {
      if (!viewer.loggedIn) {
        notify.login();
        return { ok: false, code: 'auth_required', error: COMMENT_ERROR_MESSAGES.auth_required };
      }
      const result = await call(() => actions.report({ ...ctx, commentId: item.id, reasonCategory }));
      if (!result.ok) return { ok: false, code: result.code, error: result.error };
      notify.success('신고가 접수됐어요');
      return { ok: true };
    },
  };
}

export type CommentController = ReturnType<typeof createCommentController>;

/** What pressing `답글`/`신고` should do for this viewer before opening anything. */
export function commentGate(viewer: CommentViewerState): 'login' | 'ok' {
  return viewer.loggedIn ? 'ok' : 'login';
}

// ---------------------------------------------------------------------------
// Entry + sheet
// ---------------------------------------------------------------------------

function subscribeDesktop(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}
function desktopSnapshot() {
  return typeof window === 'undefined' || typeof window.matchMedia !== 'function' || window.matchMedia(DESKTOP_QUERY).matches;
}

export function CommentPanel({
  workId, chapterId, initial, dark = false, open, onOpenChange, actions = SERVER_COMMENT_ACTIONS,
}: {
  workId: string;
  chapterId: string;
  initial: CommentResult<{ page: ChapterCommentsPage }> | null | undefined;
  dark?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions?: CommentPanelActions;
}) {
  const router = useRouter();
  const [state, dispatch] = useReducer(commentPanelReducer, initial, initialCommentPanelState);
  // A revalidate re-render brings a new `initial` under the same key: merge it (permissions, count,
  // hidden/deleted states) instead of resetting the list (render-time prop sync, no effect).
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    if (initial?.ok) dispatch({ type: 'server-sync', page: initial.page });
  }
  // The top-level draft survives closing the sheet.
  const [draft, setDraft] = useState('');
  const [dragY, setDragY] = useState(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, () => true);
  const side = sheetSideFor(desktop);
  const chapterPath = `/works/${workId}/chapters/${chapterId}`;
  const loginHref = `/login?next=${encodeURIComponent(chapterPath)}`;

  const notify = useMemo<CommentNotifier>(() => ({
    error: (message) => toast.error(message),
    success: (message) => toast.success(message),
    login: () => toast.error(COMMENT_ERROR_MESSAGES.auth_required, {
      action: { label: '로그인', onClick: () => router.push(loginHref) },
    }),
  }), [router, loginHref]);

  const controller = useMemo(
    () => createCommentController({ actions, workId, chapterId, dispatch, notify }),
    [actions, workId, chapterId, notify],
  );

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => onOpenChange(true)}
        className="inline-flex h-11 min-w-11 items-center gap-1.5 rounded-lg px-4 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      >
        <MessageSquare className="size-4" aria-hidden />
        {commentEntryLabel(state.total)}
      </button>
      {/* trap-focus: focus stays in the panel and Esc closes it, but the page scroll is not locked,
          so the reading position and reading-progress tracking are untouched while it is open. */}
      <Sheet open={open} onOpenChange={(next) => { if (!next) setDragY(0); onOpenChange(next); }} modal="trap-focus">
        <SheetContent
          side={side}
          showCloseButton={false}
          finalFocus={triggerRef}
          aria-labelledby={titleId}
          style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
          className={cn(
            'gap-0 p-0',
            'data-[side=right]:w-[400px] data-[side=right]:max-w-full data-[side=right]:sm:max-w-[400px]',
            'data-[side=bottom]:h-[80dvh] data-[side=bottom]:rounded-t-xl',
            dark && 'dark',
          )}
        >
          <CommentPanelBody
            state={state}
            controller={controller}
            titleId={titleId}
            loginHref={loginHref}
            draft={draft}
            onDraftChange={setDraft}
            onClose={close}
            onRequireLogin={notify.login}
            onNotice={notify.error}
            dark={dark}
            mobile={side === 'bottom'}
            onDrag={setDragY}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

function DragHandle({ onDrag, onClose }: { onDrag: (dy: number) => void; onClose: () => void }) {
  const start = useRef<number | null>(null);
  const last = useRef(0);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    start.current = e.clientY;
    last.current = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (start.current === null) return;
    last.current = Math.max(0, e.clientY - start.current);
    onDrag(last.current);
  };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    onDrag(0);
    if (shouldCloseOnDrag(last.current)) onClose();
  };
  return (
    <div
      aria-hidden
      data-drag-handle=""
      className="flex h-6 shrink-0 touch-none items-center justify-center"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel body (renderable without the sheet for tests)
// ---------------------------------------------------------------------------

export interface CommentPanelBodyProps {
  state: CommentPanelState;
  controller: CommentController;
  titleId: string;
  loginHref: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onClose: () => void;
  onRequireLogin: () => void;
  onNotice: (message: string) => void;
  dark?: boolean;
  mobile?: boolean;
  onDrag?: (dy: number) => void;
  now?: number;
}

export function CommentPanelBody({
  state, controller, titleId, loginHref, draft, onDraftChange, onClose, onRequireLogin, onNotice,
  dark = false, mobile = false, onDrag, now,
}: CommentPanelBodyProps) {
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VisibleComment | null>(null);
  const [reportTarget, setReportTarget] = useState<VisibleComment | null>(null);
  const [reported, setReported] = useState<ReadonlySet<string>>(() => new Set());
  const [announce, setAnnounce] = useState('');
  const viewer = state.viewer;

  function startReply(thread: CommentThread) {
    if (!viewer) return;
    if (commentGate(viewer) === 'login') {
      onRequireLogin();
      return;
    }
    setEditingId(null);
    setReplyTo(thread.id);
  }

  function startReport(item: VisibleComment) {
    if (!viewer) return;
    if (commentGate(viewer) === 'login') {
      onRequireLogin();
      return;
    }
    setReportTarget(item);
  }

  const rowProps = {
    viewer, controller, editingId, now,
    onEdit: (item: VisibleComment) => { setReplyTo(null); setEditingId(item.id); },
    onEditDone: () => setEditingId(null),
    onDelete: setDeleteTarget,
    onReport: startReport,
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      {mobile && onDrag && <DragHandle onDrag={onDrag} onClose={onClose} />}
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2 md:px-6">
        <h2 id={titleId} className="mr-auto text-xl font-semibold">{commentEntryLabel(state.total)}</h2>
        <div role="group" aria-label="정렬" className="flex items-center">
          {(['latest', 'likes'] as const).map((sort) => (
            <button
              key={sort}
              type="button"
              aria-pressed={state.sort === sort}
              disabled={state.status === 'loading'}
              onClick={() => { if (state.sort !== sort) void controller.changeSort(sort); }}
              className={cn(
                'inline-flex h-11 items-center rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring',
                state.sort === sort ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {sort === 'latest' ? '최신순' : '좋아요순'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden />닫기
        </button>
      </header>

      <p role="status" aria-live="polite" className="sr-only">{announce}</p>

      {/* Short viewports (≈200% zoom, landscape phones): the composer scrolls with the list so
          the list is not squeezed to one row. Taller viewports keep the composer fixed. */}
      <div className="flex min-h-0 flex-1 flex-col [@media(max-height:480px)]:overflow-y-auto [@media(max-height:480px)]:overscroll-contain">
      {viewer && (
        <div className="shrink-0 border-b border-border px-4 py-3 md:px-6">
          <TopComposer
            viewer={viewer}
            loginHref={loginHref}
            draft={draft}
            onDraftChange={onDraftChange}
            onSubmit={async (body) => {
              const result = await controller.submit(body, null, state.sort);
              if (result.ok && !result.refreshFailed) setAnnounce('댓글을 등록했어요');
              return result;
            }}
          />
        </div>
      )}

      {state.refreshError && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-sm md:px-6">
          <p>{state.refreshError.message}</p>
          <Button variant="outline" className="h-11 px-4" onClick={() => void controller.retryRefresh(state)}>다시 시도</Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 md:px-6 [@media(max-height:480px)]:flex-none [@media(max-height:480px)]:overflow-visible">
        {state.status === 'loading' ? (
          <ul aria-busy="true" aria-label="댓글 불러오는 중" className="flex flex-col">
            {[0, 1, 2].map((n) => (
              <li key={n} className="flex h-28 flex-col gap-2 border-b border-border py-4">
                <span className="h-4 w-24 rounded bg-muted" />
                <span className="h-4 w-full rounded bg-muted" />
                <span className="h-4 w-2/3 rounded bg-muted" />
              </li>
            ))}
          </ul>
        ) : state.status === 'error' ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
            <p>{state.loadError ?? COMMENT_ERROR_MESSAGES.load_failed}</p>
            <Button variant="outline" className="h-11 px-4" onClick={() => void controller.retry(state.sort)}>다시 시도</Button>
          </div>
        ) : state.items.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">아직 댓글이 없어요. 첫 댓글을 남겨 보세요.</p>
        ) : (
          <ul className="flex flex-col">
            {state.items.map((thread) => (
              <li key={thread.id} className="border-b border-border py-3">
                <CommentRow item={thread} threadParentVisible {...rowProps} onReply={() => startReply(thread)} />
                {thread.replies.length > 0 && (
                  <ul className="mt-1 flex flex-col pl-4">
                    {thread.replies.map((reply) => (
                      <li key={reply.id} className="flex gap-1 py-2">
                        <CornerDownRight className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <CommentRow
                            item={reply}
                            threadParentVisible={thread.state === 'visible'}
                            {...rowProps}
                            onReply={() => startReply(thread)}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {thread.repliesCursor !== null && (
                  <MoreRepliesButton thread={thread} controller={controller} />
                )}
                {replyTo === thread.id && viewer && (
                  <div className="mt-2 pl-4">
                    <InlineComposer
                      label="답글 입력"
                      placeholder="답글을 입력하세요"
                      submitLabel="답글 등록"
                      cancelLabel="취소"
                      autoFocus
                      onCancel={() => setReplyTo(null)}
                      onSubmit={async (body) => {
                        const result = await controller.submit(body, thread, state.sort);
                        if (result.ok) {
                          setReplyTo(null);
                          if (!result.refreshFailed) setAnnounce('답글을 등록했어요');
                        }
                        return result;
                      }}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {state.status === 'ready' && state.nextCursor && (
          <div className="flex flex-col items-center gap-2 pt-4">
            {state.more === 'error' && <p role="alert" className="text-sm">{COMMENT_ERROR_MESSAGES.load_failed}</p>}
            <Button
              variant="outline"
              className="h-11 px-4"
              disabled={state.more === 'loading'}
              onClick={() => { if (state.nextCursor) void controller.loadMore(state.sort, state.nextCursor); }}
            >
              {state.more === 'loading' && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {state.more === 'error' ? '다시 시도' : '댓글 더 보기'}
            </Button>
          </div>
        )}
      </div>
      </div>

      <DeleteCommentDialog
        target={deleteTarget}
        dark={dark}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async (item) => {
          const result = await controller.remove(item);
          if (result.ok) {
            setDeleteTarget(null);
            setAnnounce('댓글을 삭제했어요');
          }
        }}
      />
      <ReportCommentDialog
        target={reportTarget}
        dark={dark}
        alreadyReported={reportTarget ? reported.has(reportTarget.id) : false}
        onCancel={() => setReportTarget(null)}
        onSubmit={async (item, category) => {
          if (!viewer) return { ok: false, code: 'unavailable', error: COMMENT_ERROR_MESSAGES.unavailable };
          const result = await controller.report(item, category, viewer);
          if (result.ok || result.code === 'already_reported') {
            setReported((prev) => new Set(prev).add(item.id));
          }
          if (result.ok) setReportTarget(null);
          else if (result.code !== 'already_reported') onNotice(result.error);
          return result;
        }}
      />
    </div>
  );
}

function MoreRepliesButton({ thread, controller }: { thread: CommentThread; controller: CommentController }) {
  const [pending, setPending] = useState(false);
  const remaining = Math.max(0, thread.replyCount - thread.replies.length);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try { await controller.loadReplies(thread); } finally { setPending(false); }
      }}
      className="ml-4 inline-flex h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ChevronDown className="size-4" aria-hidden />}
      {remaining > 0 ? `답글 ${remaining}개 더 보기` : '답글 더 보기'}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

const actionClass = 'inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring';

function CommentRow({
  item, threadParentVisible, viewer, controller, editingId, now, onReply, onEdit, onEditDone, onDelete, onReport,
}: {
  item: CommentItem;
  threadParentVisible: boolean;
  viewer: CommentViewerState | null;
  controller: CommentController;
  editingId: string | null;
  now?: number;
  onReply: () => void;
  onEdit: (item: VisibleComment) => void;
  onEditDone: () => void;
  onDelete: (item: VisibleComment) => void;
  onReport: (item: VisibleComment) => void;
}) {
  // D-06: placeholder rows carry nothing but the placeholder copy.
  if (item.state !== 'visible') {
    return <p className="py-1 text-muted-foreground" data-comment-placeholder="">{item.placeholder}</p>;
  }
  const caps = viewer
    ? commentCapabilities(item, viewer, threadParentVisible)
    : { canLike: false, canReply: false, canReport: false, canEdit: false, canDelete: false };
  const editing = editingId === item.id && caps.canEdit;

  return (
    <article className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-semibold [overflow-wrap:anywhere]">{item.authorName}</span>
        {(item.authorRole === 'writer' || item.isWorkAuthor) && <Badge variant="secondary">작가</Badge>}
        <time dateTime={item.createdAt} className="text-muted-foreground">{formatCommentTime(item.createdAt, now)}</time>
        {item.edited && <span className="text-muted-foreground">(수정됨)</span>}
      </div>
      {editing ? (
        <InlineComposer
          label="댓글 수정"
          placeholder="댓글을 입력하세요"
          submitLabel="수정 저장"
          cancelLabel="수정 취소"
          initialValue={item.body}
          autoFocus
          onCancel={onEditDone}
          onSubmit={async (body) => {
            const result = await controller.saveEdit(item, body);
            if (result.ok) onEditDone();
            return result;
          }}
        />
      ) : (
        <p className="whitespace-pre-wrap text-base leading-normal [overflow-wrap:anywhere]">{item.body}</p>
      )}
      <div className="-ml-2 flex flex-wrap items-center">
        {caps.canLike ? (
          <button
            type="button"
            aria-pressed={item.liked}
            aria-label={`좋아요 ${item.likeCount}`}
            onClick={() => viewer && void controller.toggleLike(item, viewer)}
            className={cn(actionClass, item.liked && 'text-primary')}
          >
            <Heart className={cn('size-4', item.liked && 'fill-current')} aria-hidden />
            좋아요 {item.likeCount}
          </button>
        ) : (
          <span className="inline-flex h-11 items-center gap-1 px-2 text-sm text-muted-foreground">
            <Heart className="size-4" aria-hidden />좋아요 {item.likeCount}
          </span>
        )}
        {caps.canReply && (
          <button type="button" onClick={onReply} className={actionClass}>
            <CornerDownRight className="size-4" aria-hidden />답글
          </button>
        )}
        {caps.canEdit && !editing && (
          <button type="button" onClick={() => onEdit(item)} className={actionClass}>
            <Pencil className="size-4" aria-hidden />수정
          </button>
        )}
        {caps.canDelete && (
          <button type="button" onClick={() => onDelete(item)} className={actionClass}>
            <Trash2 className="size-4" aria-hidden />삭제
          </button>
        )}
        {caps.canReport && (
          <button type="button" onClick={() => onReport(item)} className={actionClass}>
            <Flag className="size-4" aria-hidden />신고
          </button>
        )}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Composers
// ---------------------------------------------------------------------------

function TopComposer({
  viewer, loginHref, draft, onDraftChange, onSubmit,
}: {
  viewer: CommentViewerState;
  loginHref: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: (body: string) => Promise<CommentOutcome>;
}) {
  const noticeId = useId();
  // D-14: a closed work has no input at all.
  if (!viewer.commentsEnabled || viewer.blocker === 'comments_closed') {
    return <p role="status" className="text-sm text-muted-foreground">작가가 댓글을 닫았어요</p>;
  }
  const notice = commentBlockerNotice(viewer, formatRestrictionEnd);
  if (notice) {
    return (
      <div className="flex flex-col gap-2">
        <label className="sr-only" htmlFor={`${noticeId}-input`}>댓글 입력</label>
        <Textarea
          id={`${noticeId}-input`}
          disabled
          aria-describedby={noticeId}
          placeholder="댓글을 입력하세요"
          className="min-h-16 resize-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p id={noticeId} className="text-sm text-muted-foreground">{notice}</p>
          {viewer.blocker === 'auth_required' && (
            <Link href={loginHref} className="inline-flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
              로그인
            </Link>
          )}
          {viewer.blocker === 'verification_required' && (
            <Link href="/settings/account" className="inline-flex h-11 items-center px-2 text-sm font-semibold underline underline-offset-4">
              본인 확인하기
            </Link>
          )}
        </div>
      </div>
    );
  }
  return (
    <InlineComposer
      label="댓글 입력"
      placeholder="댓글을 입력하세요"
      submitLabel="댓글 등록"
      value={draft}
      onValueChange={onDraftChange}
      onSubmit={onSubmit}
    />
  );
}

/**
 * Textarea + count + submit. The input is cleared only after a successful submit; a failure keeps
 * the text and shows the error in an aria-live region (D-04, rate limit included).
 */
function InlineComposer({
  label, placeholder, submitLabel, cancelLabel, initialValue = '', value, onValueChange, onSubmit, onCancel, autoFocus,
}: {
  label: string;
  placeholder: string;
  submitLabel: string;
  cancelLabel?: string;
  initialValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  onSubmit: (body: string) => Promise<CommentOutcome>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [local, setLocal] = useState(initialValue);
  const text = value ?? local;
  const setText = onValueChange ?? setLocal;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const length = commentBodyLength(text);
  const tooLong = length > COMMENT_BODY_MAX;
  const empty = text.trim().length === 0;

  async function submit() {
    if (pending || empty || tooLong) return;
    setPending(true);
    setError(null);
    try {
      const result = await onSubmit(text);
      if (result.ok) setText('');
      else setError(result.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => { e.preventDefault(); void submit(); }}
    >
      <label className="sr-only" htmlFor={inputId}>{label}</label>
      <Textarea
        id={inputId}
        value={text}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-invalid={tooLong || undefined}
        aria-describedby={`${inputId}-status`}
        onChange={(e) => { setText(e.target.value); if (error) setError(null); }}
        className="min-h-16 resize-y text-base"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={cn('text-sm', tooLong ? 'text-destructive' : 'text-muted-foreground')}>{length}/{COMMENT_BODY_MAX}</span>
        <div className="flex items-center gap-1">
          {onCancel && (
            <Button type="button" variant="ghost" className="h-11 px-3" onClick={onCancel} disabled={pending}>{cancelLabel}</Button>
          )}
          <Button type="submit" className="h-11 min-w-24 px-4" disabled={pending || empty || tooLong}>
            {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            {submitLabel}
          </Button>
        </div>
      </div>
      <p id={`${inputId}-status`} role="status" aria-live="polite" className={cn('text-sm text-destructive', !error && !tooLong && 'sr-only')}>
        {error ?? (tooLong ? COMMENT_ERROR_MESSAGES.comment_too_long : '')}
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

function DeleteCommentDialog({
  target, dark, onCancel, onConfirm,
}: {
  target: VisibleComment | null;
  dark: boolean;
  onCancel: () => void;
  onConfirm: (item: VisibleComment) => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={target !== null} onOpenChange={(next) => { if (!next && !pending) onCancel(); }}>
      <DialogContent className={cn(dark && 'dark')} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>댓글 삭제</DialogTitle>
          <DialogDescription>이 댓글을 삭제할까요? 답글은 남아요.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className="h-11" onClick={onCancel} disabled={pending}>취소</Button>
          <Button
            variant="destructive"
            className="h-11"
            disabled={pending}
            onClick={async () => {
              if (!target) return;
              setPending(true);
              try { await onConfirm(target); } finally { setPending(false); }
            }}
          >
            삭제
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReportCommentDialog({
  target, dark, alreadyReported, onCancel, onSubmit,
}: {
  target: VisibleComment | null;
  dark: boolean;
  alreadyReported: boolean;
  onCancel: () => void;
  onSubmit: (item: VisibleComment, category: CommentReportCategory) => Promise<CommentOutcome>;
}) {
  const [category, setCategory] = useState<CommentReportCategory | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const groupId = useId();
  const duplicate = alreadyReported ? COMMENT_ERROR_MESSAGES.already_reported : message;

  function reset() {
    setCategory(null);
    setMessage(null);
  }

  return (
    <Dialog open={target !== null} onOpenChange={(next) => { if (!next && !pending) { reset(); onCancel(); } }}>
      <DialogContent className={cn(dark && 'dark')}>
        <DialogHeader>
          <DialogTitle>댓글 신고</DialogTitle>
          <DialogDescription>신고 사유를 선택해 주세요.</DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col" disabled={pending || alreadyReported}>
          <legend className="sr-only">신고 사유</legend>
          {COMMENT_REPORT_CATEGORIES.map((c) => (
            <label key={c} className="flex h-11 cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name={groupId}
                value={c}
                checked={category === c}
                onChange={() => setCategory(c)}
                className="size-4 accent-primary"
              />
              {c}
            </label>
          ))}
        </fieldset>
        <p role="status" aria-live="polite" className={cn('text-sm', !duplicate && 'sr-only')}>{duplicate ?? ''}</p>
        <DialogFooter>
          <Button variant="outline" className="h-11" disabled={pending} onClick={() => { reset(); onCancel(); }}>취소</Button>
          <Button
            variant="destructive"
            className="h-11"
            disabled={pending || alreadyReported || category === null}
            onClick={async () => {
              if (!target || !category) return;
              setPending(true);
              try {
                const result = await onSubmit(target, category);
                if (result.ok) reset();
                else if (result.code === 'already_reported') setMessage(result.error);
              } finally {
                setPending(false);
              }
            }}
          >
            신고하기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, BookOpenCheck, MessageSquareOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SuspensionDialog } from '@/components/moderation/suspension-notice';
import {
  acknowledgeCommentNoticeAction, acknowledgePublicationNotificationAction, acknowledgeWarningAction, getAccountNoticesAction,
} from '@/lib/moderation/actions';
import {
  NOTICE_ACK_ERROR, NOTICE_ACK_LABEL, NOTICE_LOAD_ERROR, NOTICE_TITLE,
  type CommentNotice, type PublicationNotice, type SuspensionNotice, type WarningNotice,
} from '@/lib/moderation/user-actions';

/*
 * D-09 shared notice. Mounted once in the root layout so it never blocks rendering, login or
 * logout: loading happens after hydration through a Server Action, and any failure only shows a
 * retry line. Each warning is acknowledged individually and only disappears after the server
 * confirms persistence; there is no dismiss-on-navigation.
 */

type LoadState =
  | { status: 'idle' | 'loading' | 'anonymous' }
  | { status: 'error' }
  | { status: 'ready'; warnings: WarningNotice[]; suspension: SuspensionNotice | null; publicationNotices: PublicationNotice[]; commentNotices: CommentNotice[] };

export const PUBLICATION_NOTICE_TITLE = '공개 알림';

/** Safe copy: title plus a plain "published" line; never mentions hiding, blinding or reasons. */
export function publicationNoticeText(notice: Pick<PublicationNotice, 'title' | 'chapterId'>): string {
  return notice.chapterId ? `${notice.title} 회차 공개` : `${notice.title} 공개`;
}

export function publicationNoticeHref(notice: Pick<PublicationNotice, 'workId' | 'chapterId'>): string {
  return notice.chapterId
    ? `/works/${notice.workId}/chapters/${notice.chapterId}`
    : `/works/${notice.workId}`;
}

export function AccountNotices() {
  const pathname = usePathname();
  const [state, setState] = useState<LoadState>({ status: 'idle' });
  const lastStatus = useRef<LoadState['status'] | 'partial'>('idle');
  // 서버가 확인을 승인한 댓글 알림 ID. 오래된 재조회 응답이 되살리지 못하게 응답 적용 시 제외한다.
  const ackedComments = useRef<Set<string>>(new Set());
  const loadSeq = useRef(0);
  const focusAfterAck = useRef(false);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setState({ status: 'loading' });
    try {
      const result = await getAccountNoticesAction();
      if (seq !== loadSeq.current) return; // 더 새로운 조회가 있으면 이 응답은 버린다.
      const next: LoadState = result.ok
        ? {
          status: 'ready', warnings: result.warnings, suspension: result.suspension ?? null, publicationNotices: result.publicationNotices,
          commentNotices: result.commentNotices.filter((n) => !ackedComments.current.has(n.id)),
        }
        : result.code === 'unauthenticated' ? { status: 'anonymous' } : { status: 'error' };
      // 댓글 알림만 실패했으면 다음 이동 때 다시 조회하도록 표시한다(조용한 재시도).
      lastStatus.current = result.ok && result.commentNoticesError ? 'partial' : next.status;
      setState(next);
    } catch {
      if (seq !== loadSeq.current) return;
      lastStatus.current = 'error';
      setState({ status: 'error' });
    }
  }, []);

  // First access loads; later navigations only re-check when we had no session yet (login).
  useEffect(() => {
    if (lastStatus.current === 'idle' || lastStatus.current === 'anonymous' || lastStatus.current === 'partial') {
      void load();
    }
  }, [pathname, load]);

  // 댓글 알림을 확인해 목록이 줄면 포커스를 남아 있는 요소로 옮긴다(없으면 main).
  const commentCount = state.status === 'ready' ? state.commentNotices.length : 0;
  useEffect(() => {
    if (!focusAfterAck.current) return;
    focusAfterAck.current = false;
    const next = document.querySelector<HTMLElement>('[data-notice-kind] button:not([disabled])');
    if (next) { next.focus(); return; }
    const main = document.querySelector<HTMLElement>('main');
    if (main) {
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus();
    }
  }, [commentCount]);

  if (state.status === 'error') {
    return (
      <div role="status" className="flex items-center justify-center gap-2 border-b border-border bg-muted px-4 py-2 text-sm">
        <span>{NOTICE_LOAD_ERROR}</span>
        <Button variant="outline" size="sm" onClick={() => void load()}>다시 시도</Button>
      </div>
    );
  }
  if (state.status !== 'ready') return null;
  const suspensionDialog = <SuspensionDialog notice={state.suspension} />;
  if (state.warnings.length === 0 && state.publicationNotices.length === 0 && state.commentNotices.length === 0) return suspensionDialog;

  return (
    <>
      {suspensionDialog}
      {state.warnings.length > 0 && (
        <section aria-label={NOTICE_TITLE} className="flex flex-col gap-2 border-b border-border bg-muted px-4 py-3">
          {state.warnings.map((warning) => (
            <WarningItem
              key={warning.id}
              warning={warning}
              onAcknowledged={() => setState((current) => current.status === 'ready'
                ? { ...current, warnings: current.warnings.filter((w) => w.id !== warning.id) }
                : current)}
            />
          ))}
        </section>
      )}
      {state.commentNotices.length > 0 && (
        <CommentNoticeSection
          notices={state.commentNotices}
          onAcknowledged={(id) => {
            ackedComments.current.add(id);
            focusAfterAck.current = true;
            setState((current) => current.status === 'ready'
            ? { ...current, commentNotices: current.commentNotices.filter((n) => n.id !== id) }
            : current);
          }}
        />
      )}
      {state.publicationNotices.length > 0 && (
        <section aria-label={PUBLICATION_NOTICE_TITLE} className="flex flex-col gap-2 border-b border-border bg-muted px-4 py-3">
          {state.publicationNotices.map((notice) => (
            // Server-confirmed ack, then reload so the next pending notice (max 25 per load) appears.
            <PublicationNoticeItem key={notice.id} notice={notice} onAcknowledged={() => void load()} />
          ))}
        </section>
      )}
    </>
  );
}

/** 29-UI-SPEC 문구와 같은 계열. 숨김은 공개 사유만, 정지는 종료 시각(영구면 없음)을 보여준다. */
export function commentNoticeHeadline(
  notice: Pick<CommentNotice, 'kind' | 'endsAt'>,
  formatTime: (iso: string) => string = (iso) => new Date(iso).toLocaleString(),
  now: number = Date.now(),
): string {
  if (notice.kind === 'comment_hidden') return '작성한 댓글이 운영 정책에 따라 숨겨졌어요.';
  if (notice.kind === 'comment_permanent_suspension' || !notice.endsAt) return '댓글 작성이 제한된 계정이에요';
  // 이미 끝난 기간제 정지는 현재 상태가 아니라 지난 조치임을 밝힌다.
  if (new Date(notice.endsAt).getTime() <= now) return `${formatTime(notice.endsAt)} 까지 댓글 작성이 제한됐었어요`;
  return `댓글 작성이 제한된 계정이에요 (${formatTime(notice.endsAt)} 까지)`;
}

function CommentNoticeSection({ notices, onAcknowledged }: { notices: CommentNotice[]; onAcknowledged: (id: string) => void }) {
  return (
    <section aria-label={NOTICE_TITLE} className="flex flex-col gap-2 border-b border-border bg-muted px-4 py-3">
      {notices.map((notice) => (
        <CommentNoticeItem
          key={notice.id}
          notice={notice}
          onAcknowledged={() => onAcknowledged(notice.id)}
        />
      ))}
    </section>
  );
}

export function CommentNoticeItem({ notice, onAcknowledged }: { notice: CommentNotice; onAcknowledged: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function acknowledge() {
    startTransition(async () => {
      setError(null);
      try {
        const result = await acknowledgeCommentNoticeAction(notice.id);
        if (result.ok) onAcknowledged();
        else setError(result.error);
      } catch {
        setError(NOTICE_ACK_ERROR);
      }
    });
  }

  return (
    <div role="alert" data-notice-kind={notice.kind} className="mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center">
      <MessageSquareOff className="size-4 shrink-0 text-destructive" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="text-sm">{NOTICE_TITLE}</strong>
        <p className="text-sm">{commentNoticeHeadline(notice)}</p>
        {notice.publicReason && <p className="text-sm whitespace-pre-wrap break-words">{notice.publicReason}</p>}
        {notice.createdAt && (
          <time dateTime={notice.createdAt} className="text-xs text-muted-foreground">
            {new Date(notice.createdAt).toLocaleString()}
          </time>
        )}
        <p className="text-sm text-destructive" aria-live="polite">{error}</p>
      </div>
      <Button size="sm" disabled={pending} onClick={acknowledge} className="min-h-11 sm:min-h-7">
        {pending ? '처리 중…' : error ? '다시 시도' : NOTICE_ACK_LABEL}
      </Button>
    </div>
  );
}

export function PublicationNoticeItem({ notice, onAcknowledged }: { notice: PublicationNotice; onAcknowledged: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function acknowledge() {
    startTransition(async () => {
      setError(null);
      try {
        const result = await acknowledgePublicationNotificationAction(notice.id);
        if (result.ok) onAcknowledged();
        else setError(result.error);
      } catch {
        setError(NOTICE_ACK_ERROR);
      }
    });
  }

  return (
    <div role="status" className="mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center">
      <BookOpenCheck className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link href={publicationNoticeHref(notice)} className="text-sm font-medium break-words underline-offset-2 hover:underline">
          {publicationNoticeText(notice)}
        </Link>
        {notice.createdAt && (
          <time dateTime={notice.createdAt} className="text-xs text-muted-foreground">
            {new Date(notice.createdAt).toLocaleString()}
          </time>
        )}
        <p className="text-sm text-destructive" aria-live="polite">{error}</p>
      </div>
      <Button size="sm" variant="outline" disabled={pending} onClick={acknowledge} className="min-h-11 sm:min-h-7">
        {pending ? '처리 중…' : NOTICE_ACK_LABEL}
      </Button>
    </div>
  );
}

function WarningItem({ warning, onAcknowledged }: { warning: WarningNotice; onAcknowledged: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function acknowledge() {
    startTransition(async () => {
      setError(null);
      try {
        const result = await acknowledgeWarningAction(warning.id);
        if (result.ok) onAcknowledged();
        else setError(result.error);
      } catch {
        setError(NOTICE_ACK_ERROR);
      }
    });
  }

  return (
    <div role="alert" className="mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center">
      <AlertTriangle className="size-4 shrink-0 text-destructive" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="text-sm">{NOTICE_TITLE}</strong>
        <p className="text-sm whitespace-pre-wrap break-words">{warning.publicReason}</p>
        {warning.createdAt && (
          <time dateTime={warning.createdAt} className="text-xs text-muted-foreground">
            {new Date(warning.createdAt).toLocaleString()}
          </time>
        )}
        {error && <p className="text-sm text-destructive" aria-live="polite">{error}</p>}
      </div>
      <Button size="sm" disabled={pending} onClick={acknowledge} className="min-h-11 sm:min-h-7">
        {pending ? '처리 중…' : NOTICE_ACK_LABEL}
      </Button>
    </div>
  );
}

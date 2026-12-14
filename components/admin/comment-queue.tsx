'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import type { CommentReportGroupSummary } from '@/lib/admin/comment-types';
import type { AdminPage, ReportQueueFilter } from '@/lib/admin/types';
import { queueHref, queueQuery, type AdminQueueState } from '@/lib/admin/queue-params';
import {
  LocalTime,
  Pagination,
  QUEUE_FILTER_LABELS,
  ReportStatusBadges,
} from '@/components/admin/report-queue';

/*
 * Admin comment-report queue (CMT-05, D-10). One row per reported comment; duplicate
 * reports collapse into reportCount. The DTO has no reporter field, and every user text is
 * rendered as a React text node.
 */

export const COMMENT_ROLE_LABELS = { reader: '독자', writer: '작가' } as const;

export function commentLocation(group: Pick<CommentReportGroupSummary, 'workTitle' | 'chapterOrderIndex' | 'chapterTitle'>): string {
  const chapter =
    group.chapterOrderIndex !== null ? `${group.chapterOrderIndex + 1}화` : (group.chapterTitle ?? '');
  return `${group.workTitle} ${chapter} 댓글`.replace(/\s+/g, ' ').trim();
}

export function commentDetailHref(state: AdminQueueState, group: Pick<CommentReportGroupSummary, 'anchorReportId'>): string {
  return `/admin/comments/${group.anchorReportId}${queueQuery(state)}`;
}

function CommentStatusSelect({ state }: { state: AdminQueueState }) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="admin-comment-status" className="text-sm font-medium">
        상태
      </label>
      <select
        id="admin-comment-status"
        value={state.status}
        onChange={(event) =>
          router.push(queueHref({ tab: 'comments', status: event.target.value as ReportQueueFilter, page: 1 }))
        }
        className="h-11 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      >
        {(Object.keys(QUEUE_FILTER_LABELS) as ReportQueueFilter[]).map((status) => (
          <option key={status} value={status}>
            {QUEUE_FILTER_LABELS[status]}
          </option>
        ))}
      </select>
    </div>
  );
}

function Row({ state, group }: { state: AdminQueueState; group: CommentReportGroupSummary }) {
  const placeholder =
    group.commentState === 'hidden' ? '숨김' : group.commentState === 'deleted' ? '삭제됨' : null;
  return (
    <li className="border-b border-border py-4">
      <Link
        href={commentDetailHref(state, group)}
        className="flex min-w-0 flex-col gap-2 rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex flex-wrap items-center gap-2">
          {group.categories.map((category) => (
            <Badge key={category} variant="outline">
              {category}
            </Badge>
          ))}
          <Badge variant="secondary">{COMMENT_ROLE_LABELS[group.authorRole]}</Badge>
          <span className="text-sm">신고 {group.reportCount}건</span>
          {placeholder ? <Badge variant="outline">{placeholder}</Badge> : null}
          {group.isReply ? <Badge variant="outline">답글</Badge> : null}
        </span>
        <span className="line-clamp-1 [overflow-wrap:anywhere]">
          <span className="sr-only">본문: </span>
          {group.bodyExcerpt}
        </span>
        <span className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {group.authorName ?? '알 수 없는 사용자'} · {commentLocation(group)}
        </span>
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <ReportStatusBadges group={group} />
        <span>
          <span className="sr-only">가장 오래된 신고: </span>
          <LocalTime value={group.oldestReportedAt} />
        </span>
      </div>
    </li>
  );
}

export function CommentQueue({ state, page }: { state: AdminQueueState; page: AdminPage<CommentReportGroupSummary> }) {
  return (
    <section aria-labelledby="comment-queue-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="comment-queue-heading" className="text-xl font-semibold">
          {QUEUE_FILTER_LABELS[state.status]} 댓글 신고
        </h2>
        <CommentStatusSelect state={state} />
      </div>
      {page.items.length === 0 ? (
        <p className="py-8 text-muted-foreground">
          {state.status === 'open' ? '미처리 댓글 신고가 없습니다' : `${QUEUE_FILTER_LABELS[state.status]} 댓글 신고가 없습니다`}
        </p>
      ) : (
        <ul className="flex flex-col">
          {page.items.map((group) => (
            <Row key={group.commentId} state={state} group={group} />
          ))}
        </ul>
      )}
      <Pagination state={state} page={page} />
    </section>
  );
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireAdminPage } from '@/lib/admin/auth';
import { getCommentReportDetail } from '@/lib/admin/comment-queries';
import { parseQueueParams, queueHref } from '@/lib/admin/queue-params';
import { Badge } from '@/components/ui/badge';
import { ACTION_TYPE_LABELS, LocalTime } from '@/components/admin/report-queue';
import { CommentModerationForm } from '@/components/admin/comment-moderation-form';
import { COMMENT_ROLE_LABELS, commentLocation } from '@/components/admin/comment-queue';

const STATE_LABELS = { visible: '노출 중', deleted: '작성자 삭제', hidden: '관리자 숨김' } as const;

/** The reportId segment is any report of the comment (anchorReportId). */
export default async function AdminCommentReportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ reportId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const [{ reportId }, query] = await Promise.all([params, searchParams]);
  const back = queueHref({ ...parseQueueParams(query), tab: 'comments' });

  const result = await getCommentReportDetail(reportId);
  if (!result.ok) {
    if (result.error === 'unavailable') throw new Error('admin_comment_report_unavailable');
    notFound();
  }
  const detail = result.data;
  const { comment, parent, authorHistory, authorCurrent } = detail;
  const authorName = comment.authorName ?? '알 수 없는 사용자';
  const targetName = commentLocation(comment);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={back}
        className="inline-flex min-h-11 w-fit items-center gap-1 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        신고 목록
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{comment.isReply ? '답글' : '댓글'}</Badge>
          <Badge variant={comment.state === 'visible' ? 'secondary' : 'destructive'}>{STATE_LABELS[comment.state]}</Badge>
          <Badge variant="secondary">{COMMENT_ROLE_LABELS[comment.authorRole]}</Badge>
        </div>
        <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{targetName}</h1>
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {authorName} · <LocalTime value={comment.createdAt} />
          {comment.editedAt ? ' (수정됨)' : ''}
        </p>
        <Link
          href={`/works/${comment.workId}/chapters/${comment.chapterId}`}
          className="inline-flex min-h-11 w-fit items-center rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          회차에서 보기
        </Link>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          <section aria-labelledby="comment-body-heading" className="flex flex-col gap-2">
            <h2 id="comment-body-heading" className="text-xl font-semibold">대상 댓글</h2>
            {parent ? (
              <p className="rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                원 댓글: “{parent.body}”
              </p>
            ) : null}
            <div className="max-h-[70vh] overflow-y-auto rounded-lg border border-border p-4 text-base leading-relaxed whitespace-pre-wrap select-text [overflow-wrap:anywhere]">
              {comment.body}
            </div>
          </section>

          <section aria-labelledby="comment-reasons-heading" className="flex flex-col gap-2">
            <h2 id="comment-reasons-heading" className="text-xl font-semibold">
              신고 내역 <span className="text-base font-normal text-muted-foreground">{detail.reportCount}건</span>
            </h2>
            <p className="text-sm text-muted-foreground">신고자 정보는 공개되지 않습니다.</p>
            <ul className="flex flex-col">
              {detail.reasonCounts.map((item) => (
                <li key={item.reasonCategory} className="flex items-center justify-between gap-4 border-b border-border py-3">
                  <span className="font-medium [overflow-wrap:anywhere]">{item.reasonCategory}</span>
                  <span className="text-sm text-muted-foreground">
                    {item.count}건 (미처리 {item.openCount}건)
                  </span>
                </li>
              ))}
            </ul>
            {detail.firstReportedAt ? (
              <p className="text-sm text-muted-foreground">
                가장 오래된 신고: <LocalTime value={detail.firstReportedAt} />
              </p>
            ) : null}
          </section>

          <section aria-labelledby="comment-author-heading" className="flex flex-col gap-3">
            <h2 id="comment-author-heading" className="text-xl font-semibold">작성자 이력</h2>
            <p>
              경고 {authorHistory.warnings}회 · 댓글 정지 {authorHistory.commentSuspensions}회 · 계정 정지{' '}
              {authorHistory.accountSuspensions}회
            </p>
            <p className="text-sm text-muted-foreground">
              현재 계정 상태:{' '}
              {authorCurrent.accountKind === 'none' ? '제한 없음' : authorCurrent.accountKind === 'permanent_suspension' ? '영구 정지' : '기간 정지'}
              {authorCurrent.accountUntil ? <> (<LocalTime value={authorCurrent.accountUntil} /> 까지)</> : null}
              {' · '}댓글:{' '}
              {authorCurrent.commentKind === 'none' ? '제한 없음' : authorCurrent.commentKind === 'comment_permanent_suspension' ? '영구 정지' : '기간 정지'}
              {authorCurrent.commentUntil ? <> (<LocalTime value={authorCurrent.commentUntil} /> 까지)</> : null}
            </p>
            {detail.actions.length === 0 ? (
              <p className="text-muted-foreground">이 댓글에 대한 조치 기록이 없습니다</p>
            ) : (
              <ul className="flex flex-col">
                {detail.actions.map((action) => (
                  <li key={action.id} className="flex flex-col gap-1 border-b border-border py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        {ACTION_TYPE_LABELS[action.actionType as keyof typeof ACTION_TYPE_LABELS] ?? action.actionType}
                      </span>
                      <span className="text-sm text-muted-foreground"><LocalTime value={action.createdAt} /></span>
                    </div>
                    {action.reason ? (
                      <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                        <span className="font-medium text-muted-foreground">내부 사유 </span>
                        {action.reason}
                      </p>
                    ) : null}
                    {action.publicReason ? (
                      <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                        <span className="font-medium text-muted-foreground">공개 사유 </span>
                        {action.publicReason}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-8 lg:sticky lg:top-20 lg:self-start">
          {detail.actionable ? (
            <CommentModerationForm
              key={`${detail.targetVersion}:${detail.reviewedReportIds.join(',')}`}
              commentId={comment.id}
              reportIds={detail.reviewedReportIds}
              targetVersion={detail.targetVersion}
              authorName={authorName}
              targetName={targetName}
            />
          ) : (
            <p role="status" className="text-muted-foreground">
              미처리 신고가 없습니다. 다른 관리자가 이 항목을 이미 처리했을 수 있습니다.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

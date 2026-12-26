import type { AdminActionType } from '@/lib/admin/types';
import type { CommentReportGroupSummary } from '@/lib/admin/comment-types';

/*
 * Display labels and pure formatters shared by admin server pages and client components.
 * This module must stay free of 'use client': a server component cannot call or read
 * non-component exports of a client module (they become client references). BUG-01.
 */

export const ACTION_TYPE_LABELS: Record<AdminActionType, string> = {
  report_resolve: '신고 처리 완료',
  report_dismiss: '신고 기각',
  work_blind: '작품 블라인드',
  work_unblind: '작품 블라인드 해제',
  chapter_blind: '회차 블라인드',
  chapter_unblind: '회차 블라인드 해제',
  user_warn: '경고',
  user_suspend: '기간 정지',
  user_permanent_suspend: '영구 정지',
  user_sanction_lift: '제재 해제',
  review_maintain: '재검토 유지',
  review_unblind: '재검토 블라인드 해제',
  admin_grant: '관리자 지정',
  admin_revoke: '관리자 해제',
  comment_hide: '댓글 숨김',
  comment_report_dismiss: '댓글 신고 기각',
  user_comment_suspend: '댓글 정지',
  user_comment_permanent_suspend: '댓글 영구 정지',
  work_cover_remove: '표지 내림',
};

export const COMMENT_ROLE_LABELS = { reader: '독자', writer: '작가' } as const;

export function commentLocation(group: Pick<CommentReportGroupSummary, 'workTitle' | 'chapterOrderIndex' | 'chapterTitle'>): string {
  const chapter =
    group.chapterOrderIndex !== null ? `${group.chapterOrderIndex + 1}화` : (group.chapterTitle ?? '');
  return `${group.workTitle} ${chapter} 댓글`.replace(/\s+/g, ' ').trim();
}

/**
 * Phase 29 comment moderation DTOs (CMT-05, D-09..D-11). camelCase shapes returned to the
 * /admin comment-report tab. Values mirror 0060_comment_moderation.sql - keep them in sync.
 *
 * Whitelist rule (T-29-15): no reporter ID, reporter nickname or per-reporter field exists in
 * any of these types. Admin-only internal reasons appear only in Admin* records.
 */

import type { ReportStatus } from '@/lib/admin/types';

export type CommentState = 'visible' | 'deleted' | 'hidden';
export type CommentAuthorRole = 'reader' | 'writer';

/** One queue row = one reported comment (duplicate reports collapse into reportCount). */
export interface CommentReportGroupSummary {
  commentId: string;
  workId: string;
  chapterId: string;
  workTitle: string;
  chapterTitle: string | null;
  chapterOrderIndex: number | null;
  isReply: boolean;
  commentState: CommentState;
  /** First 120 characters of the body (plain text). */
  bodyExcerpt: string;
  authorId: string;
  authorName: string | null;
  authorRole: CommentAuthorRole;
  reportCount: number;
  /** Reason categories present in the group (reason badges). */
  categories: string[];
  /** Representative status (open > resolved > dismissed). */
  status: ReportStatus;
  statuses: ReportStatus[];
  oldestReportedAt: string;
  /** Any report ID of this comment; the detail route resolves the whole group from it. */
  anchorReportId: string;
}

export interface CommentReportTargetComment {
  id: string;
  workId: string;
  chapterId: string;
  workTitle: string;
  chapterTitle: string | null;
  chapterOrderIndex: number | null;
  /** Full body; admins also see deleted/hidden bodies. Render as text only. */
  body: string;
  state: CommentState;
  isReply: boolean;
  createdAt: string;
  editedAt: string | null;
  authorId: string;
  authorName: string | null;
  authorRole: CommentAuthorRole;
}

/** The parent comment when the reported comment is a reply. */
export interface CommentReportParent {
  id: string;
  body: string;
  state: CommentState;
  authorName: string | null;
  createdAt: string;
}

export interface CommentReportReasonCount {
  reasonCategory: string;
  count: number;
  openCount: number;
}

export interface CommentAuthorHistory {
  warnings: number;
  commentSuspensions: number;
  accountSuspensions: number;
}

export type AccountSanctionState = 'none' | 'suspension' | 'permanent_suspension';
export type CommentSanctionState = 'none' | 'comment_suspension' | 'comment_permanent_suspension';

/** The author's current restrictions; expiry already judged by the database clock. */
export interface CommentAuthorCurrentSanction {
  accountKind: AccountSanctionState;
  accountUntil: string | null;
  commentKind: CommentSanctionState;
  commentUntil: string | null;
}

/** Admin-only audit record of an earlier action on this comment (internal reason included). */
export interface AdminCommentActionRecord {
  id: string;
  /** admin_actions.action_type (e.g. comment_hide, user_warn, user_comment_suspend). */
  actionType: string;
  reason: string | null;
  publicReason: string | null;
  endsAt: string | null;
  createdAt: string;
}

export interface CommentReportDetail {
  comment: CommentReportTargetComment;
  parent: CommentReportParent | null;
  reasonCounts: CommentReportReasonCount[];
  reportCount: number;
  openReportCount: number;
  firstReportedAt: string | null;
  /** Exact open report IDs the operator reviewed; the command resolves only this set. */
  reviewedReportIds: string[];
  /** Opaque version; the command fails with stale_target if it changed. */
  targetVersion: string;
  /** False when no open report is left (already handled by another administrator). */
  actionable: boolean;
  authorHistory: CommentAuthorHistory;
  authorCurrent: CommentAuthorCurrentSanction;
  actions: AdminCommentActionRecord[];
}

/** D-11 actions. Durations are presets only; the database computes the end time. */
export const COMMENT_MODERATION_ACTIONS = [
  'hide',
  'warn',
  'comment_suspend',
  'comment_permanent_suspend',
  'account_suspend',
  'account_permanent_suspend',
  'dismiss',
] as const;
export type CommentModerationAction = (typeof COMMENT_MODERATION_ACTIONS)[number];

export const COMMENT_SUSPENSION_DAYS = [1, 7, 30] as const;
export const ACCOUNT_SUSPENSION_DAYS = [7, 30] as const;
export type CommentSuspensionDays = (typeof COMMENT_SUSPENSION_DAYS)[number];
export type AccountSuspensionDays = (typeof ACCOUNT_SUSPENSION_DAYS)[number];

export const COMMENT_REASON_MAX = 2000;
export const COMMENT_PUBLIC_REASON_MAX = 500;

/** Outcome of moderate_comment_reports. endsAt is the database-computed end (null if none). */
export interface CommentModerationResult {
  actionId: string;
  actionType: string;
  commentId: string;
  reportIds: string[];
  status: 'resolved' | 'dismissed';
  endsAt: string | null;
}

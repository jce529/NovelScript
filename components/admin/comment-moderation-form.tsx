'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { moderateCommentReportsAction } from '@/app/admin/comment-actions';
import { LocalTime } from '@/components/admin/report-queue';
import { COMMENT_PUBLIC_REASON_MAX, COMMENT_REASON_MAX } from '@/lib/admin/comment-types';
import {
  CONFIRM_EFFECTS,
  COMMENT_ACTION_CHOICES,
  DESTRUCTIVE_CHOICES,
  ESTIMATE_NOTE,
  STALE_MESSAGE,
  describeCommentFailure,
  durationChoices,
  durationLabel,
  estimateEndsAt,
  reasonRequired,
  resolveCommand,
  validateCommentForm,
  type CommentActionChoice,
  type CommentDurationChoice,
  type CommentFormErrors,
  type CommentFormStatus,
} from '@/lib/admin/comment-form';

/*
 * Admin comment moderation form (CMT-05, D-11). Submits the exact reviewed report IDs and
 * target version it was rendered with plus an idempotency key created when the form mounts.
 * The key is reused on retries of the same input and replaced after an edit or a success.
 * The actor and the end time are never sent: the server uses the session and its own clock.
 */

export function CommentStatusMessage({ status, onRefresh }: { status: CommentFormStatus; onRefresh: () => void }) {
  return (
    // No aria-live wrapper: each message is a role="alert" region, which is already live.
    // Nesting both made some screen readers announce the stale notice twice (29-UAT O3).
    <div className="min-h-0">
      {status.kind === 'stale' ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          <p>{STALE_MESSAGE}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={onRefresh}>
            새로고침
          </Button>
        </div>
      ) : null}
      {status.kind === 'error' ? (
        <p role="alert" className="text-sm text-destructive">
          {status.message}
        </p>
      ) : null}
    </div>
  );
}

/** Estimated end preview in UTC and local time, plainly marked as an estimate. */
export function DurationPreview({ duration, baseTime }: { duration: CommentDurationChoice | null; baseTime: number | null }) {
  if (duration === 'permanent') {
    return <p className="text-sm font-medium text-destructive">종료 시각 없이 영구 적용됩니다.</p>;
  }
  const endsAt = estimateEndsAt(duration, baseTime);
  return (
    <p className="text-sm text-muted-foreground" suppressHydrationWarning>
      {endsAt ? (
        <>
          종료 예정(추정): <LocalTime value={endsAt} withZone /> (UTC {endsAt}). {ESTIMATE_NOTE}
        </>
      ) : (
        '기간을 선택하면 종료 시각이 표시됩니다.'
      )}
    </p>
  );
}

function ReasonField({
  id,
  label,
  hint,
  value,
  max,
  error,
  required,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  max: number;
  error?: string;
  required: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-destructive"> (필수)</span> : <span className="text-muted-foreground"> (선택)</span>}
      </Label>
      <p id={hintId} className="text-sm text-muted-foreground">
        {hint}
      </p>
      <Textarea
        id={id}
        value={value}
        rows={3}
        maxLength={max}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, error ? errorId : null].filter(Boolean).join(' ')}
        onChange={(event) => onChange(event.target.value)}
      />
      <p className="text-right text-sm text-muted-foreground">
        <span aria-live="off">
          {value.length}/{max}
        </span>
      </p>
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface CommentModerationFormProps {
  commentId: string;
  reportIds: string[];
  targetVersion: string;
  authorName: string;
  targetName: string;
}

export function CommentModerationForm({
  commentId,
  reportIds,
  targetVersion,
  authorName,
  targetName,
}: CommentModerationFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<CommentActionChoice>('hide');
  const [duration, setDuration] = useState<CommentDurationChoice | null>(null);
  const [baseTime, setBaseTime] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [publicReason, setPublicReason] = useState('');
  const [errors, setErrors] = useState<CommentFormErrors>({});
  const [status, setStatus] = useState<CommentFormStatus>({ kind: 'idle' });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applied, setApplied] = useState<string | null>(null);
  // Created at mount; replaced after an edit or a success so a retry is idempotent.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const inFlight = useRef(false);

  const option = COMMENT_ACTION_CHOICES.find((o) => o.value === choice)!;
  const durations = durationChoices(choice);
  const required = reasonRequired(choice);
  const sanction = choice === 'warn' || choice === 'comment_suspend' || choice === 'account_suspend';

  const touched = () => {
    setIdempotencyKey(crypto.randomUUID());
    if (status.kind !== 'idle') setStatus({ kind: 'idle' });
    if (applied) setApplied(null);
  };

  const submit = () => {
    if (inFlight.current) return;
    const command = resolveCommand(choice, duration);
    if (!command) return;
    inFlight.current = true;
    setConfirmOpen(false);
    startTransition(async () => {
      try {
        const result = await moderateCommentReportsAction({
          idempotencyKey,
          commentId,
          reportIds,
          targetVersion,
          action: command.action,
          durationDays: command.durationDays,
          reason: reason.trim() || null,
          publicReason: choice === 'dismiss' ? null : publicReason.trim() || null,
        });
        if (result.ok) {
          setIdempotencyKey(crypto.randomUUID());
          setErrors({});
          setStatus({ kind: 'idle' });
          setReason('');
          setPublicReason('');
          setDuration(null);
          setBaseTime(null);
          setApplied(
            result.data.endsAt
              ? `${option.submit} 완료. 확정 종료 시각: ${result.data.endsAt}`
              : `${option.submit} 완료.`
          );
          toast.success(`${option.submit}되었습니다.`);
          router.refresh();
          return;
        }
        // Inputs and the idempotency key stay so the operator can fix and retry.
        if (result.fieldErrors) {
          const next: CommentFormErrors = {};
          if (result.fieldErrors.reason) next.reason = '입력 내용을 확인해 주세요.';
          if (result.fieldErrors.publicReason) next.publicReason = '입력 내용을 확인해 주세요.';
          if (result.fieldErrors.durationDays) next.duration = '정지 기간을 다시 선택해 주세요.';
          setErrors(next);
        }
        setStatus(describeCommentFailure(result));
      } catch {
        setStatus({ kind: 'error', message: '처리하지 못했습니다. 다시 시도해 주세요.' });
      } finally {
        inFlight.current = false;
      }
    });
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || inFlight.current) return;
    const next = validateCommentForm({ choice, duration, reason, publicReason });
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setConfirmOpen(true);
  };

  const edit = <T,>(setter: (value: T) => void) => (value: T) => {
    touched();
    setter(value);
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4 [&_:is(select,textarea,input,button)]:scroll-mt-20" aria-labelledby="comment-moderation-heading">
      <h2 id="comment-moderation-heading" className="text-xl font-semibold">조치</h2>
      <p className="text-sm text-muted-foreground">검토한 미처리 신고 {reportIds.length}건에 적용됩니다.</p>

      <div className="flex flex-col gap-2">
        <Label htmlFor="comment-moderation-action">조치 선택</Label>
        <select
          id="comment-moderation-action"
          value={choice}
          disabled={pending}
          onChange={(event) => {
            edit(setChoice)(event.target.value as CommentActionChoice);
            setDuration(null);
            setBaseTime(null);
            setErrors({});
          }}
          className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        >
          {COMMENT_ACTION_CHOICES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {sanction ? <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">대상: {authorName}</p> : null}
        <p className="text-sm text-muted-foreground">{CONFIRM_EFFECTS[choice]}</p>
      </div>

      {durations.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span id="comment-duration-label" className="text-sm font-medium">
            정지 기간<span className="text-destructive"> (필수)</span>
          </span>
          <div role="group" aria-labelledby="comment-duration-label" className="flex flex-wrap gap-2">
            {durations.map((value) => (
              <Button
                key={value}
                type="button"
                variant={duration === value ? 'default' : 'outline'}
                aria-pressed={duration === value}
                disabled={pending}
                className="min-h-11 min-w-11"
                onClick={() => {
                  touched();
                  setErrors({});
                  setDuration(value);
                  setBaseTime(Date.now());
                }}
              >
                {durationLabel(value)}
              </Button>
            ))}
          </div>
          <DurationPreview duration={duration} baseTime={baseTime} />
          {errors.duration ? <p className="text-sm text-destructive">{errors.duration}</p> : null}
        </div>
      ) : null}

      <ReasonField
        id="comment-moderation-reason"
        label={required ? '내부 사유' : '처리 메모 (내부)'}
        hint="관리자만 볼 수 있습니다."
        value={reason}
        max={COMMENT_REASON_MAX}
        error={errors.reason}
        required={required}
        disabled={pending}
        onChange={edit(setReason)}
      />

      {required ? (
        <ReasonField
          id="comment-moderation-reason-public"
          label="작성자에게 전달되는 사유"
          hint="공개 사유만 작성자에게 알림으로 전달돼요. 조치는 대상 계정에 알림으로 전달돼요. 작가 계정도 같은 기준으로 처리해요."
          value={publicReason}
          max={COMMENT_PUBLIC_REASON_MAX}
          error={errors.publicReason}
          required
          disabled={pending}
          onChange={edit(setPublicReason)}
        />
      ) : null}

      <CommentStatusMessage status={status} onRefresh={() => router.refresh()} />
      <div aria-live="polite">{applied ? <p className="text-sm font-medium">{applied}</p> : null}</div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={DESTRUCTIVE_CHOICES.has(choice) ? 'destructive' : 'default'}
          disabled={pending}
          aria-disabled={pending}
          className="min-h-11 w-full sm:w-auto"
        >
          <LoaderCircle aria-hidden="true" className={cn('animate-spin', pending ? 'visible' : 'invisible')} />
          {option.submit}
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={(next) => !pending && setConfirmOpen(next)}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{option.submit}</DialogTitle>
            <DialogDescription>{CONFIRM_EFFECTS[choice]}</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="font-medium text-muted-foreground">대상</dt>
            <dd className="[overflow-wrap:anywhere]">{sanction ? `${authorName} (${targetName})` : targetName}</dd>
            {durations.length > 0 && duration !== null ? (
              <>
                <dt className="font-medium text-muted-foreground">기간</dt>
                <dd>{durationLabel(duration)}</dd>
              </>
            ) : null}
            <dt className="font-medium text-muted-foreground">전달 사유</dt>
            <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {choice === 'dismiss' ? '전달하지 않음' : publicReason.trim()}
            </dd>
          </dl>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => setConfirmOpen(false)}>
              취소
            </Button>
            <Button
              type="button"
              variant={DESTRUCTIVE_CHOICES.has(choice) ? 'destructive' : 'default'}
              className="min-h-11"
              disabled={pending}
              onClick={submit}
            >
              {option.submit}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

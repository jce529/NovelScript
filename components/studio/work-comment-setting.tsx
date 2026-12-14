'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { setWorkCommentsEnabledAction } from '@/app/studio/[workId]/comment-settings-actions';
import type { SetWorkCommentsEnabledResult } from '@/lib/works/actions';

export const WORK_COMMENT_COPY = {
  legend: '댓글 허용',
  description:
    '켜 두면 독자가 이 작품의 모든 회차에 댓글을 남길 수 있어요. 끄면 새 댓글과 답글을 쓸 수 없고 기존 댓글은 읽기 전용으로 남아요.',
  stateOn: '댓글 허용 중',
  stateOff: '댓글 닫힘',
  closeConfirm: '독자가 이 작품에 댓글을 쓸 수 없게 돼요. 기존 댓글은 읽기 전용으로 남아요.',
  closeConfirmAction: '댓글 끄기',
  closeConfirmCancel: '취소',
  saveSuccessOn: '댓글을 허용했어요.',
  saveSuccessOff: '댓글을 닫았어요.',
  saveError: '댓글 허용 설정을 저장하지 못했어요. 다시 시도해 주세요.',
} as const;

export type WorkCommentSaveFn = (
  workId: string,
  enabled: boolean,
) => Promise<SetWorkCommentsEnabledResult>;

export interface WorkCommentSettingProps {
  workId: string;
  initialEnabled?: boolean;
  saveAction?: WorkCommentSaveFn;
}

const focusRingClass =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export interface WorkCommentState {
  enabled: boolean;
  saving: boolean;
  confirming: boolean;
}

/**
 * 비낙관적 상태 전이(UI-SPEC): 켜기는 바로 저장, 끄기는 확인 뒤 저장.
 * 성공이면 서버가 돌려준 실제 DB 값으로 동기화하고, 실패·예외면 원값으로 복귀한다.
 */
/** 확인 패널 열림/닫힘 전이에서 포커스를 보낼 곳을 정한다(테스트 가능한 순수 함수). */
export function resolveConfirmFocus(
  prevConfirming: boolean,
  nextConfirming: boolean,
): 'cancel' | 'toggle' | null {
  if (!prevConfirming && nextConfirming) return 'cancel';
  if (prevConfirming && !nextConfirming) return 'toggle';
  return null;
}

export function createWorkCommentController({
  workId,
  initialEnabled = true,
  saveAction = (id, enabled) => setWorkCommentsEnabledAction(id, enabled),
  notify = toast,
  onChange,
}: {
  workId: string;
  initialEnabled?: boolean;
  saveAction?: WorkCommentSaveFn;
  notify?: Pick<typeof toast, 'success' | 'error'>;
  onChange?: (state: WorkCommentState) => void;
}) {
  let state: WorkCommentState = { enabled: initialEnabled !== false, saving: false, confirming: false };
  const publish = (next: WorkCommentState) => {
    state = next;
    onChange?.(state);
  };

  async function save(next: boolean): Promise<WorkCommentState> {
    if (state.saving) return state;
    const previous = state.enabled;
    publish({ enabled: previous, saving: true, confirming: state.confirming });
    try {
      const result = await saveAction(workId, next);
      if (result?.ok) {
        publish({ enabled: result.commentsEnabled, saving: false, confirming: false });
        notify.success(result.commentsEnabled ? WORK_COMMENT_COPY.saveSuccessOn : WORK_COMMENT_COPY.saveSuccessOff);
        return state;
      }
    } catch {
      // 아래 실패 처리로 합류
    }
    publish({ enabled: previous, saving: false, confirming: false });
    notify.error(WORK_COMMENT_COPY.saveError);
    return state;
  }

  return {
    getState: () => state,
    async toggle(): Promise<WorkCommentState> {
      if (state.saving) return state;
      if (state.enabled) {
        publish({ ...state, confirming: true });
        return state;
      }
      return save(true);
    },
    confirmClose: () => save(false),
    /** 서버가 내려준 새 값(router refresh 등)을 반영한다. 저장 중이나 확인 중에는 덮어쓰지 않는다. */
    sync(nextEnabled: boolean): WorkCommentState {
      if (!state.saving && !state.confirming && state.enabled !== nextEnabled) {
        publish({ ...state, enabled: nextEnabled });
      }
      return state;
    },
    cancelClose(): WorkCommentState {
      if (!state.saving) publish({ ...state, confirming: false });
      return state;
    },
  };
}

/** workId가 바뀌면 상태를 새로 만든다. */
export function WorkCommentSetting(props: WorkCommentSettingProps) {
  return <WorkCommentSettingInner key={props.workId} {...props} />;
}

function WorkCommentSettingInner({
  workId,
  initialEnabled = true,
  saveAction,
}: WorkCommentSettingProps) {
  const [view, setView] = useState<WorkCommentState>({
    enabled: initialEnabled !== false,
    saving: false,
    confirming: false,
  });
  const [controller] = useState(() =>
    createWorkCommentController({ workId, initialEnabled, saveAction, onChange: setView }),
  );
  const { enabled, saving, confirming } = view;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const prevConfirming = useRef(false);

  useEffect(() => {
    controller.sync(initialEnabled !== false);
  }, [controller, initialEnabled]);

  useEffect(() => {
    const target = resolveConfirmFocus(prevConfirming.current, confirming);
    prevConfirming.current = confirming;
    if (target === 'cancel') cancelRef.current?.focus();
    else if (target === 'toggle') toggleRef.current?.focus();
  }, [confirming]);
  const descriptionId = `work-comment-description-${workId}`;

  return (
    <fieldset aria-describedby={descriptionId} className="min-w-0 rounded-xl border bg-card p-4">
      <legend className="px-1 text-sm font-semibold leading-[1.2]">{WORK_COMMENT_COPY.legend}</legend>
      <p id={descriptionId} className="mt-1 text-xs font-normal leading-[1.5] text-muted-foreground">
        {WORK_COMMENT_COPY.description}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          ref={toggleRef}
          type="button"
          aria-pressed={enabled}
          aria-describedby={descriptionId}
          aria-busy={saving}
          disabled={saving}
          onClick={() => void controller.toggle()}
          className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-4 text-sm font-semibold leading-[1.5] ${focusRingClass} disabled:cursor-not-allowed disabled:opacity-50 ${
            enabled
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-background text-foreground hover:bg-muted'
          }`}
        >
          {enabled ? WORK_COMMENT_COPY.stateOn : WORK_COMMENT_COPY.stateOff}
        </button>
      </div>
      {confirming && (
        <div
          role="alertdialog"
          onKeyDown={(e) => {
            if (e.key === 'Escape') controller.cancelClose();
          }}
          aria-label={WORK_COMMENT_COPY.closeConfirm} className="mt-3 space-y-3 rounded-lg border bg-muted p-3">
          <p className="text-xs font-normal leading-[1.5]">{WORK_COMMENT_COPY.closeConfirm}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void controller.confirmClose()}
              className={`inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground ${focusRingClass} disabled:opacity-50`}
            >
              {WORK_COMMENT_COPY.closeConfirmAction}
            </button>
            <button
              ref={cancelRef}
              type="button"
              disabled={saving}
              onClick={() => controller.cancelClose()}
              className={`inline-flex min-h-11 items-center rounded-lg border bg-background px-4 text-sm font-semibold ${focusRingClass} disabled:opacity-50`}
            >
              {WORK_COMMENT_COPY.closeConfirmCancel}
            </button>
          </div>
        </div>
      )}
    </fieldset>
  );
}

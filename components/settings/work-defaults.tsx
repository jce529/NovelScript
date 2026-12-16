'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { LoaderCircle } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import {
  saveDefaultCommentsEnabledAction,
  type SaveWorkDefaultsResult,
} from '@/app/settings/writer/works/actions';

export const WORK_DEFAULTS_COPY = {
  title: '새 작품 기본값',
  description: '새로 만드는 작품에 처음 적용돼요. 기존 작품에는 영향을 주지 않아요.',
  existingNote: '기존 작품은 각 작품 설정에서 바꿔요.',
  commentsLabel: '댓글 허용',
  commentsDescription: '켜 두면 새 작품에서 독자가 댓글을 남길 수 있어요. 작품마다 따로 바꿀 수 있어요.',
  on: '켜짐',
  off: '꺼짐',
  saving: '댓글 허용 저장 중…',
  saveSuccess: '새 작품 기본값을 저장했어요.',
  saveError: '저장하지 못했어요. 다시 시도해 주세요.',
} as const;

export type DefaultSaveFn = (enabled: boolean) => Promise<SaveWorkDefaultsResult>;

export interface WorkDefaultsState {
  enabled: boolean;
  saving: boolean;
}

/**
 * 비낙관적 상태 전이: 저장 중에는 원래 값을 유지하고, 서버가 돌려준 값으로 확정한다.
 * 실패·예외면 원래 값으로 복귀하고 실패 토스트를 띄운다. 저장 중 중복 호출은 무시한다.
 */
export function createWorkDefaultsController({
  initialEnabled = true,
  saveAction = saveDefaultCommentsEnabledAction,
  notify = toast,
  onChange,
}: {
  initialEnabled?: boolean;
  saveAction?: DefaultSaveFn;
  notify?: Pick<typeof toast, 'success' | 'error'>;
  onChange?: (state: WorkDefaultsState) => void;
}) {
  let state: WorkDefaultsState = { enabled: initialEnabled !== false, saving: false };
  const publish = (next: WorkDefaultsState) => {
    state = next;
    onChange?.(state);
  };

  return {
    getState: () => state,
    async set(next: boolean): Promise<WorkDefaultsState> {
      if (state.saving) return state;
      const previous = state.enabled;
      publish({ enabled: previous, saving: true });
      try {
        const result = await saveAction(next);
        if (result?.ok) {
          publish({ enabled: result.commentsEnabled, saving: false });
          notify.success(WORK_DEFAULTS_COPY.saveSuccess);
          return state;
        }
      } catch {
        // 아래 실패 처리로 합류
      }
      publish({ enabled: previous, saving: false });
      notify.error(WORK_DEFAULTS_COPY.saveError);
      return state;
    },
  };
}

export interface WorkDefaultRow {
  key: string;
  label: string;
  description: string;
  control: React.ReactNode;
}

/** 기본값 목록 구조 계약(D-11): 항목을 추가하려면 배열에 한 줄을 더한다. */
export function WorkDefaultsList({ rows }: { rows: WorkDefaultRow[] }) {
  return (
    <ul className="divide-y">
      {rows.map((row) => (
        <li key={row.key} className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p id={`work-default-${row.key}-label`} className="text-sm font-semibold leading-[1.5]">
              {row.label}
            </p>
            <p id={`work-default-${row.key}-description`} className="text-xs leading-[1.5] text-muted-foreground">
              {row.description}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">{row.control}</div>
        </li>
      ))}
    </ul>
  );
}

/** 스위치 + 상태 텍스트. 순수 표현이라 서버 렌더 마크업 테스트가 가능하다. */
export function CommentsDefaultSwitch({
  enabled,
  saving,
  onToggle,
}: {
  enabled: boolean;
  saving: boolean;
  onToggle?: (next: boolean) => void;
}) {
  return (
    <>
      {saving && <LoaderCircle aria-hidden className="size-4 animate-spin text-muted-foreground" />}
      <span className="min-w-8 text-xs text-muted-foreground" aria-live="polite">
        {saving ? WORK_DEFAULTS_COPY.saving : enabled ? WORK_DEFAULTS_COPY.on : WORK_DEFAULTS_COPY.off}
      </span>
      <Switch
        checked={enabled}
        disabled={saving}
        aria-labelledby="work-default-comments-label"
        aria-describedby="work-default-comments-description"
        onCheckedChange={(next) => onToggle?.(next)}
      />
    </>
  );
}

export function WorkDefaults({
  initialEnabled = true,
  saveAction,
}: {
  initialEnabled?: boolean;
  saveAction?: DefaultSaveFn;
}) {
  const [view, setView] = useState<WorkDefaultsState>({ enabled: initialEnabled !== false, saving: false });
  const [controller] = useState(() =>
    createWorkDefaultsController({ initialEnabled, saveAction, onChange: setView }),
  );

  const rows: WorkDefaultRow[] = [
    {
      key: 'comments',
      label: WORK_DEFAULTS_COPY.commentsLabel,
      description: WORK_DEFAULTS_COPY.commentsDescription,
      control: (
        <CommentsDefaultSwitch
          enabled={view.enabled}
          saving={view.saving}
          onToggle={(next) => void controller.set(next)}
        />
      ),
    },
  ];

  return (
    <section aria-labelledby="work-defaults-title" id="defaults" className="rounded-xl border bg-card p-4">
      <h2 id="work-defaults-title" tabIndex={-1} className="text-base font-semibold leading-[1.2]">
        {WORK_DEFAULTS_COPY.title}
      </h2>
      <p className="mt-1 text-sm leading-[1.5] text-muted-foreground">{WORK_DEFAULTS_COPY.description}</p>
      <WorkDefaultsList rows={rows} />
      <p className="mt-2 text-xs leading-[1.5] text-muted-foreground">{WORK_DEFAULTS_COPY.existingNote}</p>
    </section>
  );
}

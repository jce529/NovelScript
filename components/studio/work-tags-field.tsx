'use client';

import { useId, useState } from 'react';
import { toast } from 'sonner';
import { normalizeTag, TAG_MAX_LENGTH } from '@/lib/search/normalize';
import {
  updateWorkTagsAction,
  type ReplaceWorkTagsResult,
} from '@/app/studio/[workId]/search-tag-actions';

export const WORK_TAGS_MAX = 10;

export const WORK_TAGS_COPY = {
  legend: '태그',
  description:
    '작품을 설명하는 짧은 키워드를 최대 10개까지 붙일 수 있어요. 독자가 태그로 작품을 찾을 수 있어요.',
  inputLabel: '태그 추가',
  placeholder: '예: 회귀, 서고',
  add: '추가',
  save: '태그 저장',
  saving: '저장 중…',
  exposure: '발행한 작품의 태그만 독자 검색에 노출돼요.',
  errorLength: '태그는 1~20자로 입력해 주세요.',
  errorChars: '태그에는 공백과 기호를 쓸 수 없어요.',
  errorCount: '태그는 최대 10개까지 추가할 수 있어요.',
  duplicate: '이미 추가한 태그예요.',
  saveSuccess: '태그를 저장했어요.',
  saveError: '태그를 저장하지 못했어요. 다시 시도해 주세요.',
} as const;

export type AddTagResult = { ok: true; tags: string[] } | { ok: false; error: string };

/** Pure UI rule for adding one tag to the editing list (mirrors server `normalizeTag`). */
export function addTagToList(current: readonly string[], raw: string): AddTagResult {
  const trimmed = raw.trim();
  const stripped = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (stripped.length === 0 || Array.from(stripped).length > TAG_MAX_LENGTH) {
    return { ok: false, error: WORK_TAGS_COPY.errorLength };
  }
  const tag = normalizeTag(trimmed);
  if (tag === null) return { ok: false, error: WORK_TAGS_COPY.errorChars };
  if (current.includes(tag)) return { ok: false, error: WORK_TAGS_COPY.duplicate };
  if (current.length >= WORK_TAGS_MAX) return { ok: false, error: WORK_TAGS_COPY.errorCount };
  return { ok: true, tags: [...current, tag] };
}

export function isSameTagList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((tag, i) => tag === b[i]);
}

export interface WorkTagsFieldProps {
  workId: string;
  initialTags?: string[];
  saveAction?: (workId: string, tags: string[]) => Promise<ReplaceWorkTagsResult>;
}

const focusRingClass =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * Input error after a save attempt (BUG-02): a successful save clears any stale add-time error;
 * a failed save keeps it next to the chips still being edited.
 */
export function errorAfterSave(saved: boolean, current: string | null): string | null {
  return saved ? null : current;
}

export function WorkTagsField({
  workId,
  initialTags = [],
  saveAction = (id, tags) => updateWorkTagsAction(id, tags),
}: WorkTagsFieldProps) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const descriptionId = `${uid}-description`;
  const errorId = `${uid}-error`;

  const [savedTags, setSavedTags] = useState<string[]>(initialTags);
  const [tags, setTags] = useState<string[]>(initialTags);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [saving, setSaving] = useState(false);

  const dirty = !isSameTagList(tags, savedTags);

  function commitDraft() {
    if (draft.trim() === '') return;
    const result = addTagToList(tags, draft);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTags(result.tags);
    setDraft('');
    setError(null);
    setAnnounce(`#${result.tags[result.tags.length - 1]} 추가했어요`);
  }

  function removeTag(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag));
    setError(null);
    setAnnounce(`#${tag} 제거했어요`);
  }

  async function handleSave() {
    if (saving || !dirty) return;
    setSaving(true);
    try {
      const result = await saveAction(workId, tags);
      if (result?.ok) {
        setSavedTags(result.tags);
        setTags(result.tags);
        setError((current) => errorAfterSave(true, current));
        toast.success(WORK_TAGS_COPY.saveSuccess);
      } else {
        toast.error(WORK_TAGS_COPY.saveError);
      }
    } catch {
      toast.error(WORK_TAGS_COPY.saveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset aria-describedby={descriptionId} className="min-w-0 rounded-xl border bg-card p-4">
      <legend className="px-1 text-sm font-semibold leading-[1.2]">{WORK_TAGS_COPY.legend}</legend>
      <p id={descriptionId} className="mt-1 text-xs font-normal leading-[1.5] text-muted-foreground">
        {WORK_TAGS_COPY.description}
      </p>

      <div className="mt-4 space-y-2">
        <label htmlFor={inputId} className="block text-sm font-semibold leading-[1.5]">
          {WORK_TAGS_COPY.inputLabel}
        </label>
        <div className="flex min-w-0 items-center gap-2">
          <input
            id={inputId}
            type="text"
            value={draft}
            placeholder={WORK_TAGS_COPY.placeholder}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                commitDraft();
              }
            }}
            className={`min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm ${focusRingClass}`}
          />
          <button
            type="button"
            onClick={commitDraft}
            className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-semibold hover:bg-muted ${focusRingClass}`}
          >
            {WORK_TAGS_COPY.add}
          </button>
        </div>
        {error && (
          <p id={errorId} role="alert" className="text-xs font-normal leading-[1.5] text-destructive">
            {error}
          </p>
        )}
      </div>

      {tags.length > 0 && (
        <ul className="mt-3 flex min-w-0 flex-wrap gap-2">
          {tags.map((tag) => (
            <li
              key={tag}
              className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border border-border bg-muted pl-3 text-sm"
            >
              <span className="min-w-0 break-all">#{tag}</span>
              <button
                type="button"
                aria-label={`${tag} 제거`}
                onClick={() => removeTag(tag)}
                className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full ${focusRingClass}`}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      <p className="mt-3 text-xs font-normal leading-[1.5] text-muted-foreground">
        {WORK_TAGS_COPY.exposure}
      </p>

      <div className="mt-3">
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => {
            void handleSave();
          }}
          className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground ${focusRingClass} disabled:cursor-not-allowed disabled:opacity-50`}
        >
          {saving ? WORK_TAGS_COPY.saving : WORK_TAGS_COPY.save}
        </button>
      </div>
    </fieldset>
  );
}

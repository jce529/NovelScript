'use client';

import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  addSearchFeaturedTermAction,
  deleteSearchFeaturedTermAction,
  moveSearchFeaturedTermAction,
  saveSearchFeaturedSlotsAction,
  setSearchTermHiddenAction,
} from '@/app/admin/search/actions';
import {
  FEATURED_SLOT_OPTIONS,
  SEARCH_OPS_COPY as C,
  featuredProblemMessage,
  focusAfterMove,
  focusAfterRemove,
  focusAfterToggle,
  previewSuggestions,
  ratioLabel,
  validateFeaturedTerm,
  type FocusTarget,
  type ModerationRow,
} from '@/lib/admin/search-operations';

/*
 * 검색어 운영 편집기 (UI-SPEC 8절, D-04/D-05). Ratio is saved only by `비율 저장`; each
 * featured add / move / delete and each hide toggle saves immediately through its own
 * Server Action and the list is replaced by the order the DB returns. The preview uses the
 * reader composition function, so it shows exactly what the search panel would show for
 * the selected ratio, current featured order and current non-hidden popular terms.
 */

export interface SearchOperationsProps {
  featuredSlots: number;
  featured: string[];
  moderation: ModerationRow[];
}

const ROW_BUTTON = 'h-11 min-w-11';
const INPUT_ID = 'search-ops-featured-input';
const INPUT_ERROR_ID = 'search-ops-featured-error';

type Failure = { ok: false; error: string; fieldErrors?: Record<string, string> };

function failureMessage(result: Failure): string {
  if (result.error === 'validation_failed' && result.fieldErrors?.term) {
    return featuredProblemMessage(result.fieldErrors.term);
  }
  return C.failed;
}

export function SearchOperations({ featuredSlots, featured: initialFeatured, moderation: initialModeration }: SearchOperationsProps) {
  const [savedSlots, setSavedSlots] = useState(featuredSlots);
  const [slots, setSlots] = useState(featuredSlots);
  const [featured, setFeatured] = useState(initialFeatured);
  const [moderation, setModeration] = useState(initialModeration);
  const [draft, setDraft] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [pending, startTransition] = useTransition();

  const inputRef = useRef<HTMLInputElement>(null);
  const rowButtons = useRef(new Map<string, HTMLButtonElement | null>());
  const buttonKey = (term: string, kind: 'up' | 'down' | 'remove' | 'hide') => `${kind}:${term}`;
  // BUG-01: buttons are disabled while `pending`, so focus is restored only after the transition
  // (server action + revalidation) has settled and the target button is enabled again.
  const pendingFocus = useRef<FocusTarget | null>(null);
  useEffect(() => {
    if (pending || !pendingFocus.current) return;
    const target = pendingFocus.current;
    pendingFocus.current = null;
    const el = target.kind === 'input' ? inputRef.current : rowButtons.current.get(buttonKey(target.term, target.kind));
    (el ?? inputRef.current)?.focus();
  }, [pending, featured, moderation]);

  const announce = (message: string) => {
    setAnnouncement(message);
    toast.success(message);
  };
  const fail = (message: string) => {
    setAnnouncement(message);
    toast.error(message);
  };

  const saveRatio = () => {
    startTransition(async () => {
      const result = await saveSearchFeaturedSlotsAction(slots);
      if (result.ok) {
        setSavedSlots(result.data.featuredSlots);
        announce(C.ratioSaved);
      } else fail(C.ratioFailed);
    });
  };

  const addTerm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const checked = validateFeaturedTerm(draft, featured);
    if (!checked.ok) {
      setInputError(featuredProblemMessage(checked.problem));
      inputRef.current?.focus();
      return;
    }
    startTransition(async () => {
      const result = await addSearchFeaturedTermAction(checked.term);
      if (result.ok) {
        setFeatured(result.data.terms);
        setDraft('');
        setInputError(null);
        announce(C.added);
      } else {
        const message = failureMessage(result);
        if (result.error === 'validation_failed') setInputError(message);
        fail(message);
      }
      pendingFocus.current = { kind: 'input' };
    });
  };

  const moveTermAt = (term: string, direction: 'up' | 'down') => {
    startTransition(async () => {
      const result = await moveSearchFeaturedTermAction(term, direction);
      if (!result.ok) {
        fail(failureMessage(result));
        pendingFocus.current = { kind: direction, term };
        return;
      }
      const terms = result.data.terms;
      setFeatured(terms);
      announce(C.moved);
      pendingFocus.current = focusAfterMove(terms, term, direction);
    });
  };

  const removeTerm = (term: string) => {
    const previous = featured;
    startTransition(async () => {
      const result = await deleteSearchFeaturedTermAction(term);
      if (!result.ok) {
        fail(failureMessage(result));
        pendingFocus.current = { kind: 'remove', term };
        return;
      }
      const terms = result.data.terms;
      setFeatured(terms);
      announce(C.removed);
      pendingFocus.current = focusAfterRemove(previous, term, terms);
    });
  };

  const toggleHidden = (row: ModerationRow) => {
    const hidden = !row.hidden;
    startTransition(async () => {
      const result = await setSearchTermHiddenAction(row.term, hidden);
      if (!result.ok) {
        fail(C.failed);
        pendingFocus.current = focusAfterToggle(row.term);
        return;
      }
      setModeration((rows) =>
        rows.map((r) =>
          r.term === row.term
            ? { ...r, hidden: result.data.hidden, hiddenAt: result.data.hidden ? new Date().toISOString() : null }
            : r,
        ),
      );
      announce(result.data.hidden ? C.hiddenDone : C.unhiddenDone);
      pendingFocus.current = focusAfterToggle(row.term);
    });
  };

  const preview = previewSuggestions({ featured, moderation, featuredSlots: slots });

  return (
    <div className="flex flex-col gap-8">
      <p className="sr-only" aria-live="polite" role="status">
        {announcement}
      </p>

      {/* 1. 비율 설정 */}
      <section aria-labelledby="search-ops-ratio" className="flex flex-col gap-2">
        <h2 id="search-ops-ratio" className="text-sm font-semibold">{C.ratioTitle}</h2>
        <p className="text-xs text-muted-foreground">{C.ratioHelp}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(slots)}
            onValueChange={(value) => {
              const k = Number(value);
              if (FEATURED_SLOT_OPTIONS.includes(k)) setSlots(k);
            }}
          >
            <SelectTrigger aria-label={C.ratioSelectLabel} className="h-11 min-w-40 data-[size=default]:h-11">
              <SelectValue>{(value: string) => ratioLabel(Number(value))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {FEATURED_SLOT_OPTIONS.map((k) => (
                <SelectItem key={k} value={String(k)} className="min-h-11">
                  {ratioLabel(k)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" className="h-11" onClick={saveRatio} disabled={pending || slots === savedSlots}>
            {C.ratioSave}
          </Button>
        </div>
      </section>

      {/* 2. 운영 선정어 */}
      <section aria-labelledby="search-ops-featured" className="flex flex-col gap-2">
        <h2 id="search-ops-featured" className="text-sm font-semibold">{C.featuredTitle}</h2>
        <p className="text-xs text-muted-foreground">{C.featuredHelp}</p>
        <form onSubmit={addTerm} className="flex flex-col gap-2" noValidate>
          <Label htmlFor={INPUT_ID} className="text-sm">{C.addLabel}</Label>
          <div className="flex gap-2">
            <Input
              id={INPUT_ID}
              ref={inputRef}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (inputError) setInputError(null);
              }}
              maxLength={60}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={inputError ? true : undefined}
              aria-describedby={inputError ? INPUT_ERROR_ID : undefined}
              className="h-11 max-w-sm flex-1"
            />
            <Button type="submit" className="h-11 min-w-11" disabled={pending}>
              {C.add}
            </Button>
          </div>
          {inputError && (
            <p id={INPUT_ERROR_ID} role="alert" className="text-xs text-foreground">
              {inputError}
            </p>
          )}
        </form>

        {featured.length === 0 ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">{C.featuredEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {featured.map((term, index) => (
              <li key={term} className="flex min-h-11 items-center gap-2 rounded-lg border bg-card px-4 py-1">
                <span className="w-6 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{term}</span>
                <Button
                  type="button"
                  variant="ghost"
                  className={ROW_BUTTON}
                  ref={(el) => { rowButtons.current.set(buttonKey(term, 'up'), el); }}
                  onClick={() => moveTermAt(term, 'up')}
                  disabled={pending || index === 0}
                  aria-label={`${term} 위로 이동`}
                >
                  <ArrowUp aria-hidden />
                  <span className="hidden sm:inline">{C.up}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className={ROW_BUTTON}
                  ref={(el) => { rowButtons.current.set(buttonKey(term, 'down'), el); }}
                  onClick={() => moveTermAt(term, 'down')}
                  disabled={pending || index === featured.length - 1}
                  aria-label={`${term} 아래로 이동`}
                >
                  <ArrowDown aria-hidden />
                  <span className="hidden sm:inline">{C.down}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className={ROW_BUTTON}
                  ref={(el) => { rowButtons.current.set(buttonKey(term, 'remove'), el); }}
                  onClick={() => removeTerm(term)}
                  disabled={pending}
                  aria-label={`${term} 삭제`}
                >
                  <Trash2 aria-hidden />
                  <span className="hidden sm:inline">{C.remove}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 3. 인기 검색어 숨김 (D-05) */}
      <section aria-labelledby="search-ops-hidden" className="flex flex-col gap-2">
        <h2 id="search-ops-hidden" className="text-sm font-semibold">{C.hiddenTitle}</h2>
        <p className="text-xs text-muted-foreground">{C.hiddenHelp}</p>
        {moderation.length === 0 ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">{C.hiddenEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {moderation.map((row) => (
              <li key={row.term} className="flex min-h-11 flex-wrap items-center gap-2 rounded-lg border bg-card px-4 py-1">
                <span className="min-w-0 flex-1 truncate text-sm">{row.term}</span>
                <span className="text-xs text-muted-foreground tabular-nums">최근 7일 {row.searchCount}회</span>
                {row.hidden && <span className="text-[11px] text-muted-foreground">{C.hiddenBadge}</span>}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  ref={(el) => { rowButtons.current.set(buttonKey(row.term, 'hide'), el); }}
                  onClick={() => toggleHidden(row)}
                  disabled={pending}
                  aria-label={`${row.term} ${row.hidden ? C.unhide : C.hide}`}
                >
                  {row.hidden ? C.unhide : C.hide}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. 미리보기 (읽기 전용) */}
      <section aria-labelledby="search-ops-preview" className="flex flex-col gap-2">
        <h2 id="search-ops-preview" className="text-xs text-muted-foreground">{C.previewTitle}</h2>
        {preview.length === 0 ? (
          <p className="text-sm text-muted-foreground">{C.previewEmpty}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {preview.map((s) => (
              <li
                key={`${s.source}:${s.term}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border bg-card px-4 text-sm"
              >
                <span>{s.term}</span>
                <span className="text-[11px] text-muted-foreground">
                  {s.source === 'featured' ? C.featuredBadge : C.popularBadge}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

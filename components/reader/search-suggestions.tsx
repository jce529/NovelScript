'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import type { Suggestion } from '@/lib/search/queries';
import { focusIndexAfterRemoval } from '@/lib/reader/search-recent';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** `idle` renders like `loading` (fetch starts lazily when the panel first opens). */
export type SuggestionsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; suggestions: Suggestion[] }
  | { status: 'error' };

export interface SearchSuggestionsPanelProps {
  /** false during SSR/hydration: the recent list is not rendered yet. */
  recentLoaded: boolean;
  recent: readonly string[];
  suggestions: SuggestionsState;
  /** Recent or recommended chip selected: run the search immediately. */
  onSelect: (term: string) => void;
  /** Removes one recent term and returns the remaining list. */
  onRemove: (term: string) => readonly string[];
  onClear: () => void;
  /** Move focus back to the search input. */
  onFocusInput: () => void;
  /** Esc inside the panel. */
  onEscape?: () => void;
  className?: string;
}

const SOURCE_LABEL: Record<Suggestion['source'], string> = { featured: '운영', popular: '인기' };

/**
 * UI-SPEC 2 focus panel: `최근 검색어` (local, per browser) + `추천 검색어` (operator/popular).
 * A plain region (no combobox/listbox, no arrow-key navigation); Tab moves through items.
 */
export function SearchSuggestionsPanel({
  recentLoaded,
  recent,
  suggestions,
  onSelect,
  onRemove,
  onClear,
  onFocusInput,
  onEscape,
  className,
}: SearchSuggestionsPanelProps) {
  const headingId = useId();
  const [announcement, setAnnouncement] = useState('');
  const termButtons = useRef<(HTMLButtonElement | null)[]>([]);
  /** undefined = nothing pending; null = focus the input; n = focus recent term n. */
  const pendingFocus = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    const target = pendingFocus.current;
    if (target === undefined) return;
    pendingFocus.current = undefined;
    if (target === null) onFocusInput();
    else (termButtons.current[target] ?? null)?.focus();
  }, [recent, onFocusInput]);

  function handleRemove(term: string, index: number) {
    const remaining = onRemove(term);
    const next = focusIndexAfterRemoval(remaining.length, index);
    pendingFocus.current = next;
    setAnnouncement(`${term}를 삭제했어요`);
    // If the list did not change identity (storage write failed) focus immediately.
    if (remaining.length === recent.length) {
      pendingFocus.current = undefined;
      if (next === null) onFocusInput();
      else termButtons.current[next]?.focus();
    }
  }

  function handleClear() {
    onClear();
    setAnnouncement('최근 검색어를 모두 삭제했어요');
    onFocusInput();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onEscape?.();
    }
  }

  return (
    <div
      role="region"
      aria-label="검색어 도우미"
      onKeyDown={handleKeyDown}
      className={`flex flex-col gap-6 rounded-xl border border-border bg-background p-4 text-sm ${className ?? ''}`}
      data-search-panel=""
    >
      <section aria-labelledby={`${headingId}-recent`} className="flex flex-col gap-2">
        <div className="flex min-h-11 items-center justify-between gap-2">
          <h2 id={`${headingId}-recent`} className="text-sm font-semibold">
            최근 검색어
          </h2>
          {recentLoaded && recent.length > 0 ? (
            <button
              type="button"
              onClick={handleClear}
              className={`inline-flex min-h-11 items-center px-2 text-xs text-muted-foreground hover:text-foreground ${FOCUS_RING}`}
            >
              전체 삭제
            </button>
          ) : null}
        </div>
        {recentLoaded ? (
          recent.length > 0 ? (
            <ul className="flex flex-wrap gap-2" data-recent-list="">
              {recent.map((term, index) => (
                <li
                  key={term}
                  className="inline-flex max-w-full items-center rounded-full border border-border bg-background"
                >
                  <button
                    type="button"
                    ref={(el) => {
                      termButtons.current[index] = el;
                    }}
                    onClick={() => onSelect(term)}
                    className={`inline-flex min-h-11 min-w-0 items-center rounded-full pl-4 pr-1 text-sm ${FOCUS_RING}`}
                  >
                    <span className="truncate">{term}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${term} 삭제`}
                    onClick={() => handleRemove(term, index)}
                    className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground ${FOCUS_RING}`}
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">최근 검색어가 없어요.</p>
          )
        ) : null}
      </section>

      <section aria-labelledby={`${headingId}-suggest`} className="flex flex-col gap-2">
        <h2 id={`${headingId}-suggest`} className="flex min-h-11 items-center text-sm font-semibold">
          추천 검색어
        </h2>
        <SuggestionList state={suggestions} onSelect={onSelect} />
      </section>

      <p className="text-xs text-muted-foreground">입력하는 동안 자동완성은 제공하지 않아요.</p>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

function SuggestionList({
  state,
  onSelect,
}: {
  state: SuggestionsState;
  onSelect: (term: string) => void;
}) {
  if (state.status === 'error') {
    return <p className="text-xs text-foreground">추천 검색어를 불러오지 못했어요.</p>;
  }
  if (state.status !== 'ok') {
    return <div aria-hidden className="h-11" data-suggest-loading="" />;
  }
  if (state.suggestions.length === 0) {
    return <p className="text-xs text-muted-foreground">지금은 추천할 검색어가 없어요.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2" data-suggest-list="">
      {state.suggestions.map((s, i) => {
        const label = SOURCE_LABEL[s.source];
        return (
          <li key={s.term} className="max-w-full">
            <button
              type="button"
              aria-label={`${i + 1}번 ${s.term}, ${label}`}
              onClick={() => onSelect(s.term)}
              className={`inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-border bg-background px-4 text-sm hover:bg-muted ${FOCUS_RING}`}
            >
              <span className="font-semibold">{i + 1}</span>
              <span className="truncate">{s.term}</span>
              <span className="text-[11px] text-muted-foreground">{label}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

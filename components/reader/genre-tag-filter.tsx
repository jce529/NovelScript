'use client';

import React from 'react';
import { ChevronDown, X } from 'lucide-react';
import { FILTER_RESET_FOCUS_EVENT } from '@/components/reader/work-grid';
import { MAX_FILTER_TAGS, countSelection, type GenreTagSelection } from '@/lib/reader/genre-tag-filter';
import { isSearchableTerm, normalizeSearchTerm } from '@/lib/search/normalize';
import { cn } from '@/lib/utils';

interface FilterResetBridgeGlobal {
  __readerFilterResetPending?: boolean;
  __readerFocusFilterTrigger?: (() => void) | null;
}

export interface GenreTagFilterProps {
  genres: readonly string[];
  popularTags: readonly string[];
  /** 주소에 적힌 선택 */
  selection: GenreTagSelection;
  /** 지금 조건에 맞는 작품 수. 불러오지 못했으면 null */
  resultCount: number | null;
  /** 주소를 바꾼다. `replace`면 뒤로 가기 기록을 새로 만들지 않는다. */
  onChange: (next: GenreTagSelection, options: { replace: boolean }) => void;
}

const SEARCH_DELAY_MS = 250;
const NO_TAGS: readonly string[] = [];

const focusRingClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function filterTriggerLabel(selection: GenreTagSelection): string {
  const count = countSelection(selection);
  return count > 0 ? `장르·태그 ${count}개` : '장르·태그 전체';
}

export function filterDoneLabel(resultCount: number | null, pending: boolean): string {
  if (pending) return '작품을 찾고 있어요…';
  return resultCount === null ? '작품 보기' : `작품 ${resultCount.toLocaleString('ko-KR')}개 보기`;
}

export function toggleGenre(selection: GenreTagSelection, genre: string): GenreTagSelection {
  const { genres } = selection;
  return { ...selection, genres: genres.includes(genre) ? genres.filter((g) => g !== genre) : [...genres, genre] };
}

export function toggleTag(selection: GenreTagSelection, tag: string): GenreTagSelection {
  const { tags } = selection;
  if (tags.includes(tag)) return { ...selection, tags: tags.filter((t) => t !== tag) };
  return tags.length >= MAX_FILTER_TAGS ? selection : { ...selection, tags: [...tags, tag] };
}

const selectionKey = (selection: GenreTagSelection) => `${selection.genres.join(',')}|${selection.tags.join(',')}`;

const matching = (values: readonly string[], query: string) =>
  values.filter((value) => value.toLowerCase().includes(query));

/** '/' 뒤에서 줄을 바꿀 수 있게 한다(미스터리/스릴러). */
function OptionLabel({ value }: { value: string }) {
  const [head, ...rest] = value.split('/');
  return (
    <span className="min-w-0">
      {head}
      {rest.map((part) => (
        <React.Fragment key={part}>
          /<wbr />
          {part}
        </React.Fragment>
      ))}
    </span>
  );
}

function OptionGroup({ title, values, selected, disabledRest = false, onToggle }: {
  title: string;
  values: readonly string[];
  selected: readonly string[];
  /** 더 고를 수 없을 때 고르지 않은 값을 막는다. */
  disabledRest?: boolean;
  onToggle: (value: string) => void;
}) {
  const titleId = React.useId();
  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-2">
      <p id={titleId} className="text-xs leading-[1.5] font-semibold text-muted-foreground">{title}</p>
      <div className="grid grid-cols-3 gap-2">
        {values.map((value) => {
          const isSelected = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={isSelected}
              disabled={disabledRest && !isSelected}
              data-filter-option={value}
              onClick={() => onToggle(value)}
              className={cn(
                'flex min-h-11 min-w-0 items-center justify-center rounded-lg border px-1.5 py-1 text-center text-[13px] leading-tight transition-colors motion-reduce:transition-none disabled:opacity-50',
                focusRingClass,
                isSelected
                  ? 'border-primary bg-primary font-semibold text-primary-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted',
              )}
            >
              <OptionLabel value={value} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 두 글자부터 공개 작품의 태그를 모두 찾는다. 많이 쓰는 태그에 없는 태그도 고를 수 있게 한다. */
function useTagSearch(query: string): { tags: readonly string[]; searching: boolean } {
  const [found, setFound] = React.useState<{ query: string; tags: readonly string[] }>({ query: '', tags: NO_TAGS });
  const searchable = isSearchableTerm(query);

  React.useEffect(() => {
    if (!searchable) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      let tags: readonly string[] = NO_TAGS;
      try {
        const response = await fetch(`/api/reader/tags?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (response.ok) tags = ((await response.json()) as { tags: string[] }).tags;
      } catch {
        // 검색이 안 되면 이미 받아 둔 장르와 태그에서만 찾는다.
      }
      if (!controller.signal.aborted) setFound({ query, tags });
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchable]);

  const current = searchable && found.query === query;
  return { tags: current ? found.tags : NO_TAGS, searching: searchable && !current };
}

export interface GenreTagPanelProps {
  id: string;
  genres: readonly string[];
  popularTags: readonly string[];
  selection: GenreTagSelection;
  doneLabel: string;
  onToggleGenre: (genre: string) => void;
  onToggleTag: (tag: string) => void;
  onDone: () => void;
}

export function GenreTagPanel({
  id, genres, popularTags, selection, doneLabel, onToggleGenre, onToggleTag, onDone,
}: GenreTagPanelProps) {
  const [draft, setDraft] = React.useState('');
  const query = normalizeSearchTerm(draft).toLowerCase();
  const search = useTagSearch(query);

  const shownGenres = matching(genres, query);
  // 고른 태그는 많이 쓰는 태그에 없어도 목록에서 뺄 수 있어야 한다.
  const known = [...popularTags, ...selection.tags.filter((tag) => !popularTags.includes(tag))];
  const shownTags = query ? [...new Set([...matching(known, query), ...search.tags])] : known;
  const isEmpty = shownGenres.length === 0 && shownTags.length === 0;
  const tagsFull = selection.tags.length >= MAX_FILTER_TAGS;

  return (
    <div
      id={id}
      role="group"
      aria-label="장르·태그 고르기"
      data-slot="genre-tag-panel"
      className="absolute inset-x-0 top-full z-15 mt-1.5 flex flex-col gap-3 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl sm:right-auto sm:w-[26rem]"
    >
      <div className="-m-1 flex max-h-[min(380px,60dvh)] flex-col gap-3.5 overflow-y-auto overscroll-contain p-1">
        <input
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="장르나 태그 검색"
          aria-label="장르나 태그 검색"
          className={cn(
            'h-11 w-full shrink-0 rounded-lg border border-border bg-background px-3 text-base text-foreground sm:text-sm',
            focusRingClass,
          )}
        />
        {shownGenres.length > 0 ? (
          <OptionGroup title="장르" values={shownGenres} selected={selection.genres} onToggle={onToggleGenre} />
        ) : null}
        {shownTags.length > 0 ? (
          <OptionGroup
            title={query ? '태그' : '많이 쓰는 태그'}
            values={shownTags}
            selected={selection.tags}
            disabledRest={tagsFull}
            onToggle={onToggleTag}
          />
        ) : null}
        <p role="status" className="text-sm leading-[1.5] text-muted-foreground empty:hidden">
          {isEmpty
            ? search.searching ? '태그를 찾고 있어요…' : '맞는 장르나 태그가 없어요.'
            : tagsFull ? `태그는 ${MAX_FILTER_TAGS}개까지 고를 수 있어요.` : null}
        </p>
      </div>
      <button
        type="button"
        data-slot="genre-tag-done"
        onClick={onDone}
        className={cn(
          'flex min-h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 motion-reduce:transition-none',
          focusRingClass,
        )}
      >
        {doneLabel}
      </button>
    </div>
  );
}

/** 장르·태그 고르기: 드롭다운 버튼과 고른 것 칩 (시안 2026-12-25-genre-tag-preview). */
export function GenreTagFilter({ genres, popularTags, selection: urlSelection, resultCount, onChange }: GenreTagFilterProps) {
  const [open, setOpen] = React.useState(false);
  const [openedWith, setOpenedWith] = React.useState('');
  const [pending, startTransition] = React.useTransition();
  // 새 목록이 올 때까지 누른 결과를 먼저 보여 준다.
  const [selection, setOptimisticSelection] = React.useOptimistic(urlSelection);
  const panelId = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const g = globalThis as unknown as FilterResetBridgeGlobal;
    const focusTrigger = () => {
      g.__readerFilterResetPending = false;
      triggerRef.current?.focus();
    };
    g.__readerFocusFilterTrigger = focusTrigger;
    if (g.__readerFilterResetPending) focusTrigger();
    window.addEventListener(FILTER_RESET_FOCUS_EVENT, focusTrigger);
    return () => {
      window.removeEventListener(FILTER_RESET_FOCUS_EVENT, focusTrigger);
      if (g.__readerFocusFilterTrigger === focusTrigger) g.__readerFocusFilterTrigger = null;
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function change(next: GenreTagSelection) {
    if (selectionKey(next) === selectionKey(selection)) return;
    // 목록을 펼친 동안 여러 개를 눌러도 뒤로 가기 한 번이면 펼치기 전으로 돌아간다.
    const replace = open && selectionKey(urlSelection) !== openedWith;
    startTransition(() => {
      setOptimisticSelection(next);
      onChange(next, { replace });
    });
  }

  function toggleOpen() {
    if (!open) setOpenedWith(selectionKey(urlSelection));
    setOpen(!open);
  }

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  /** 누른 칩이 사라져도 키보드 위치를 잃지 않게 옆 칩이나 버튼으로 옮긴다. */
  function removeChip(event: React.MouseEvent<HTMLButtonElement>, next: GenreTagSelection) {
    const chip = event.currentTarget;
    const neighbor = countSelection(next) === 0
      ? null
      : [chip.nextElementSibling, chip.previousElementSibling].find((el) => el?.hasAttribute('data-filter-chip'));
    ((neighbor as HTMLElement | null | undefined) ?? triggerRef.current)?.focus();
    change(next);
  }

  const chips = [
    ...selection.genres.map((value) => ({ key: `genre:${value}`, value, next: toggleGenre(selection, value) })),
    ...selection.tags.map((value) => ({ key: `tag:${value}`, value, next: toggleTag(selection, value) })),
  ];

  return (
    <>
      <div
        ref={boxRef}
        data-slot="genre-tag-filter"
        className="relative w-full sm:w-72"
        onKeyDown={(event) => {
          if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            close();
          }
        }}
        onBlur={(event) => {
          if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <button
          ref={triggerRef}
          type="button"
          data-slot="genre-tag-trigger"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={toggleOpen}
          className={cn(
            'flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background pr-2 pl-2.5 text-sm leading-[1.5] text-foreground',
            focusRingClass,
          )}
        >
          {filterTriggerLabel(selection)}
          <ChevronDown
            aria-hidden="true"
            className={cn('size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')}
          />
        </button>
        {open ? (
          <GenreTagPanel
            id={panelId}
            genres={genres}
            popularTags={popularTags}
            selection={selection}
            doneLabel={filterDoneLabel(resultCount, pending)}
            onToggleGenre={(genre) => change(toggleGenre(selection, genre))}
            onToggleTag={(tag) => change(toggleTag(selection, tag))}
            onDone={close}
          />
        ) : null}
      </div>

      {chips.length > 0 ? (
        <div
          role="group"
          aria-label="고른 장르·태그"
          data-slot="genre-tag-chips"
          className="flex w-full flex-wrap items-center gap-2 sm:order-last"
        >
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              data-filter-chip={chip.value}
              aria-label={`${chip.value} 빼기`}
              onClick={(event) => removeChip(event, chip.next)}
              className={cn(
                'inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg border border-primary bg-primary/10 px-3 text-sm font-semibold text-primary',
                focusRingClass,
              )}
            >
              <span className="min-w-0">{chip.value}</span>
              <X aria-hidden="true" className="size-3.5 shrink-0" />
            </button>
          ))}
          <button
            type="button"
            data-slot="genre-tag-clear"
            onClick={() => {
              triggerRef.current?.focus();
              change({ genres: [], tags: [] });
            }}
            className={cn('inline-flex min-h-11 items-center px-2 text-sm text-muted-foreground underline hover:text-foreground', focusRingClass)}
          >
            모두 지우기
          </button>
        </div>
      ) : null}
    </>
  );
}

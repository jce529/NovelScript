'use client';

import {
  Suspense,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { executeSearchAction } from '@/lib/search/actions';
import {
  RECENT_SEARCHES_EVENT,
  RECENT_SEARCHES_KEY,
  addRecentSearch,
  clearRecentSearches,
  getSearchInputSyncValue,
  parseRecentSearches,
  removeRecentSearch,
  runSearch,
  writeRecentSearches,
} from '@/lib/reader/search-recent';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/* ------------------------------------------------------------------------------------------ */
/* SearchInput: the bare form + input (reused by the 27-04 mobile /search page).               */
/* ------------------------------------------------------------------------------------------ */

export interface SearchInputProps {
  /** Controlled value. Omit (with onValueChange) for a static, no-JS GET form. */
  value?: string;
  onValueChange?: (value: string) => void;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  onFocus?: () => void;
  onClick?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onClear?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  autoFocus?: boolean;
  busy?: boolean;
  className?: string;
}

/**
 * UI-SPEC 1: `<form role="search" action="/search" method="get">` + `<input type="search" name="q">`.
 * Without JS it degrades to a plain GET to /search (no logging); with JS the caller
 * intercepts submit and runs the single search action.
 */
export function SearchInput({
  value,
  onValueChange,
  onSubmit,
  onFocus,
  onClick,
  onKeyDown,
  onClear,
  inputRef,
  autoFocus,
  busy,
  className,
}: SearchInputProps) {
  const controlled = value !== undefined;
  return (
    <form
      role="search"
      action="/search"
      method="get"
      onSubmit={onSubmit}
      aria-busy={busy || undefined}
      className={`relative flex w-full items-center ${className ?? ''}`}
      data-search-form=""
    >
      <Search
        className="pointer-events-none absolute left-4 size-4 text-muted-foreground"
        aria-hidden
      />
      <input
        ref={inputRef}
        type="search"
        name="q"
        aria-label="검색어"
        placeholder="작품, 태그, 작가 검색"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={100}
        autoFocus={autoFocus}
        {...(controlled
          ? { value, onChange: (e) => onValueChange?.(e.currentTarget.value) }
          : {})}
        onFocus={onFocus}
        onClick={onClick}
        onKeyDown={onKeyDown}
        className={`h-11 w-full min-w-0 rounded-full border border-input bg-background pl-10 ${
          controlled && value ? 'pr-12' : 'pr-4'
        } text-sm text-foreground placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden ${FOCUS_RING}`}
      />
      {controlled && value ? (
        <button
          type="button"
          aria-label="검색어 지우기"
          onClick={onClear}
          className={`absolute right-0 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground ${FOCUS_RING}`}
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </form>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Recent searches store (localStorage, read after mount via useSyncExternalStore).           */
/* ------------------------------------------------------------------------------------------ */

function getStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function subscribeRecent(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === RECENT_SEARCHES_KEY) onChange();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(RECENT_SEARCHES_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(RECENT_SEARCHES_EVENT, onChange);
  };
}

/** Raw string snapshot (stable between reads); failures read as an empty list. */
function getRecentSnapshot(): string {
  try {
    return getStorage()?.getItem(RECENT_SEARCHES_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

/** Server render (and hydration) never shows recent searches. */
function getRecentServerSnapshot(): null {
  return null;
}

function commitRecent(next: string[]) {
  writeRecentSearches(getStorage(), next);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(RECENT_SEARCHES_EVENT));
}

export interface RecentSearchesState {
  /** false during SSR/hydration: render nothing for the recent list yet. */
  loaded: boolean;
  items: string[];
  add: (term: string) => void;
  remove: (term: string) => string[];
  clear: () => void;
}

export function useRecentSearches(): RecentSearchesState {
  const raw = useSyncExternalStore(subscribeRecent, getRecentSnapshot, getRecentServerSnapshot);
  const items = useMemo(() => (raw === null ? [] : parseRecentSearches(raw)), [raw]);
  const add = useCallback((term: string) => {
    commitRecent(addRecentSearch(parseRecentSearches(getRecentSnapshot()), term));
  }, []);
  const remove = useCallback((term: string) => {
    const next = removeRecentSearch(parseRecentSearches(getRecentSnapshot()), term);
    commitRecent(next);
    return next;
  }, []);
  const clear = useCallback(() => commitRecent(clearRecentSearches()), []);
  return { loaded: raw !== null, items, add, remove, clear };
}

/* ------------------------------------------------------------------------------------------ */
/* SearchEntry: input + execution (header on desktop; 27-04 mobile page).                     */
/* ------------------------------------------------------------------------------------------ */

export interface SearchEntryProps {
  /** Focus the input on mount (mobile /search). */
  autoFocus?: boolean;
  className?: string;
}

function SearchEntryConnected({ autoFocus, className }: SearchEntryProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlValue = getSearchInputSyncValue(pathname, searchParams);

  const [value, setValue] = useState(urlValue);
  const [syncedUrlValue, setSyncedUrlValue] = useState(urlValue);
  // Re-sync when the URL's q changes (navigation, back/forward); tag filters clear it.
  if (syncedUrlValue !== urlValue) {
    setSyncedUrlValue(urlValue);
    setValue(urlValue);
  }

  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const recent = useRecentSearches();

  const execute = useCallback(
    async (raw: string) => {
      if (busy) return;
      setBusy(true);
      try {
        const outcome = await runSearch(raw, {
          execute: executeSearchAction,
          save: recent.add,
          navigate: (url) => router.push(url),
        });
        if (outcome === 'empty') inputRef.current?.focus();
      } finally {
        setBusy(false);
      }
    },
    [busy, recent.add, router],
  );

  return (
    <SearchInput
      value={value}
      onValueChange={setValue}
      onSubmit={(e) => {
        e.preventDefault();
        void execute(value);
      }}
      onClear={() => {
        setValue('');
        inputRef.current?.focus();
      }}
      inputRef={inputRef}
      autoFocus={autoFocus}
      busy={busy}
      className={className}
    />
  );
}

/**
 * Search entry with execution. URL hooks live inside a Suspense boundary; the fallback is
 * the static GET form so prerendered pages still have a working search box.
 */
export function SearchEntry(props: SearchEntryProps) {
  return (
    <Suspense fallback={<SearchInput className={props.className} />}>
      <SearchEntryConnected {...props} />
    </Suspense>
  );
}

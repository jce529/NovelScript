'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { executeSearchAction } from '@/lib/search/actions';
import { normalizeSearchTerm } from '@/lib/search/normalize';
import { getSearchSuggestions } from '@/lib/search/queries';
import { createClient as createBrowserSupabase } from '@/lib/supabase/client';
import { SearchSuggestionsPanel, type SuggestionsState } from '@/components/reader/search-suggestions';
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
/* Recommended terms (fetched lazily on first open with the anon browser client).             */
/* ------------------------------------------------------------------------------------------ */

export function useSearchSuggestions(initial?: SuggestionsState) {
  const [state, setState] = useState<SuggestionsState>(initial ?? { status: 'idle' });
  const started = useRef(initial !== undefined && initial.status !== 'idle');
  const ensureLoaded = useCallback(() => {
    if (started.current) return;
    started.current = true;
    void getSearchSuggestions(createBrowserSupabase())
      .then((res) => setState(res.ok ? { status: 'ok', suggestions: res.suggestions } : { status: 'error' }))
      .catch(() => setState({ status: 'error' }));
  }, []);
  return { state, ensureLoaded };
}

/* ------------------------------------------------------------------------------------------ */
/* SearchEntry: input + panel + execution (header on desktop; 27-04 mobile page).             */
/* ------------------------------------------------------------------------------------------ */

export interface SearchEntryProps {
  /**
   * `popover` (header): panel floats under the input, opens on focus/click and closes on
   * Esc, outside click, focus leaving, or search execution.
   * `inline` (/search with empty q): panel is always rendered below the input.
   */
  panelMode?: 'popover' | 'inline';
  /** Focus the input on mount (mobile /search). In popover mode this also opens the panel. */
  autoFocus?: boolean;
  /** Pre-fetched recommendation state (e.g. from a server page); skips the client fetch. */
  initialSuggestions?: SuggestionsState;
  className?: string;
  /** Extra classes for the input form only (e.g. `md:hidden` to show just the panel on desktop). */
  inputClassName?: string;
}

function SearchEntryConnected({
  panelMode = 'popover',
  autoFocus,
  initialSuggestions,
  className,
  inputClassName,
}: SearchEntryProps) {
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

  const inline = panelMode === 'inline';
  const [open, setOpen] = useState(false);
  const panelVisible = inline || open;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const recent = useRecentSearches();
  const { state: suggestions, ensureLoaded } = useSearchSuggestions(initialSuggestions);

  const openPanel = useCallback(() => {
    setOpen(true);
    ensureLoaded();
  }, [ensureLoaded]);

  // A hidden own input (desktop empty /search uses inputClassName="md:hidden") hands focus to the
  // visible header search instead of dropping it on <body>.
  const focusInput = useCallback(() => {
    const own = inputRef.current;
    if (own && own.offsetParent !== null) return own.focus();
    document.querySelector<HTMLInputElement>('header input[name="q"]')?.focus();
  }, []);

  // Inline panels are visible from the first paint: start the recommendation fetch on mount.
  useEffect(() => {
    if (inline) ensureLoaded();
  }, [inline, ensureLoaded]);

  // Outside click closes the floating panel.
  useEffect(() => {
    if (inline || !open) return;
    const onPointerDown = (event: PointerEvent) => {
      const root = containerRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [inline, open]);

  const execute = useCallback(
    async (raw: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const outcome = await runSearch(raw, {
          execute: executeSearchAction,
          save: recent.add,
          navigate: (url) => router.push(url),
        });
        if (outcome === 'empty') {
          // Empty submit: no navigation, keep focus and keep the panel open.
          focusInput();
          openPanel();
        } else {
          setOpen(false);
          if (outcome === 'navigated') setValue(normalizeSearchTerm(raw));
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [focusInput, openPanel, recent.add, router],
  );

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (inline) return;
    const next = event.relatedTarget;
    if (next instanceof Node && containerRef.current?.contains(next)) return;
    // Defer: a removed chip blurs before focus moves to its neighbour; clicks on
    // non-focusable panel areas leave focus on <body> (outside click handles real exits).
    window.setTimeout(() => {
      const active = document.activeElement;
      const root = containerRef.current;
      if (!root || !active || active === document.body) return;
      if (!root.contains(active)) setOpen(false);
    }, 0);
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full ${className ?? ''}`}
      onBlur={handleBlur}
      data-search-entry={panelMode}
    >
      <SearchInput
        value={value}
        onValueChange={setValue}
        onSubmit={(e) => {
          e.preventDefault();
          void execute(value);
        }}
        onFocus={openPanel}
        onClick={openPanel}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !inline) {
            e.preventDefault();
            setOpen(false);
          }
        }}
        onClear={() => {
          setValue('');
          focusInput();
          openPanel();
        }}
        inputRef={inputRef}
        autoFocus={autoFocus}
        busy={busy}
        className={inputClassName}
      />
      {panelVisible ? (
        <SearchSuggestionsPanel
          recentLoaded={recent.loaded}
          recent={recent.items}
          suggestions={suggestions}
          onSelect={(term) => void execute(term)}
          onRemove={recent.remove}
          onClear={recent.clear}
          onFocusInput={focusInput}
          onEscape={() => {
            if (!inline) setOpen(false);
            focusInput();
          }}
          className={
            inline
              ? 'mt-2'
              : 'absolute inset-x-0 top-full z-30 mt-2 max-h-[min(70vh,32rem)] overflow-y-auto shadow-lg'
          }
        />
      ) : null}
    </div>
  );
}

/**
 * Search entry with the focus panel and execution. URL hooks live inside a Suspense
 * boundary; the fallback is the static GET form so prerendered pages still have a working
 * search box.
 */
export function SearchEntry(props: SearchEntryProps) {
  return (
    <Suspense
      fallback={
        <div className={`relative w-full ${props.className ?? ''}`}>
          <SearchInput className={props.inputClassName} />
        </div>
      }
    >
      <SearchEntryConnected {...props} />
    </Suspense>
  );
}

'use client';

import React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GenreTagFilter } from '@/components/reader/genre-tag-filter';
import {
  GENRE_PARAM,
  TAG_PARAM,
  countSelection,
  parseGenres,
  parseTags,
  writeSelection,
  type GenreTagSelection,
} from '@/lib/reader/genre-tag-filter';
import { cn } from '@/lib/utils';

export interface ListFilterOption {
  value: string;
  label: string;
}

export interface ListFilterBarDefaults {
  sort: string;
  status?: string;
  period?: string;
}

export interface ListFilterBarParamNames {
  genre?: string;
  tag?: string;
  sort?: string;
  status?: string;
  period?: string;
}

export interface ListFilterBarProps {
  genres: readonly string[];
  /** 드롭다운의 "많이 쓰는 태그" */
  popularTags?: readonly string[];
  /** 지금 조건에 맞는 작품 수. 모르면 null */
  resultCount?: number | null;
  sortOptions: readonly ListFilterOption[];
  statusOptions?: readonly ListFilterOption[];
  defaults: ListFilterBarDefaults;
  paramNames?: ListFilterBarParamNames;
  resetKeys?: readonly string[];
  scrollToTop?: boolean;
  /** Optional period select (Phase 23). Rendered between sort and status when provided. */
  periodOptions?: readonly ListFilterOption[];
  /** aria-label of the status select (default `상태`). */
  statusAriaLabel?: string;
  /** When set, the status select is fixed to this value, disabled, and the URL status is ignored. */
  statusLocked?: string;
  /** Default true (Phase 21): changing status also removes sort. Ranking passes false. */
  statusResetsSort?: boolean;
}

const focusRingClass =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

const mobileEqualClass = 'max-sm:min-w-0 max-sm:flex-1';

const selectTriggerClass = cn(
  'min-h-11 min-w-11 data-[size=default]:h-11 text-sm leading-[1.5] motion-reduce:transition-none',
  focusRingClass,
);

export function ListFilterBar({
  genres,
  popularTags = [],
  resultCount = null,
  sortOptions,
  statusOptions,
  defaults,
  paramNames,
  resetKeys,
  scrollToTop = false,
  periodOptions,
  statusAriaLabel = '상태',
  statusLocked,
  statusResetsSort = true,
}: ListFilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const genreParam = paramNames?.genre ?? GENRE_PARAM;
  const tagParam = paramNames?.tag ?? TAG_PARAM;
  const sortParam = paramNames?.sort ?? 'sort';
  const statusParam = paramNames?.status ?? 'status';
  const periodParam = paramNames?.period ?? 'period';

  const defaultSort = defaults.sort;
  const defaultStatus = defaults.status ?? statusOptions?.[0]?.value ?? 'all';

  const effectiveResetKeys = React.useMemo(
    () =>
      resetKeys && resetKeys.length > 0
        ? Array.from(new Set(['page', ...resetKeys]))
        : ['page'],
    [resetKeys],
  );

  const rawGenres = searchParams.get(genreParam);
  const rawTags = searchParams.get(tagParam);
  const selection = React.useMemo<GenreTagSelection>(
    () => ({ genres: parseGenres(rawGenres), tags: parseTags(rawTags) }),
    [rawGenres, rawTags],
  );

  const rawSort = searchParams.get(sortParam);
  const currentSort =
    rawSort && sortOptions.some((opt) => opt.value === rawSort)
      ? rawSort
      : defaultSort;
  const currentSortLabel =
    sortOptions.find((opt) => opt.value === currentSort)?.label ?? currentSort;

  const nonDefaultStatusValues = React.useMemo(
    () =>
      new Set(
        (statusOptions ?? [])
          .map((opt) => opt.value)
          .filter((val) => val !== defaultStatus),
      ),
    [statusOptions, defaultStatus],
  );

  const defaultPeriod = defaults.period ?? periodOptions?.[0]?.value ?? '';
  const rawPeriod = searchParams.get(periodParam);
  const currentPeriod =
    rawPeriod && periodOptions?.some((opt) => opt.value === rawPeriod)
      ? rawPeriod
      : defaultPeriod;
  const currentPeriodLabel =
    periodOptions?.find((opt) => opt.value === currentPeriod)?.label ?? currentPeriod;

  const rawStatus = searchParams.get(statusParam);
  const currentStatus = statusLocked
    ? statusLocked
    : rawStatus && nonDefaultStatusValues.has(rawStatus)
      ? rawStatus
      : defaultStatus;
  const currentStatusLabel =
    statusOptions?.find((opt) => opt.value === currentStatus)?.label ?? currentStatus;

  function pushParams(params: URLSearchParams, { replace = false } = {}) {
    const query = params.toString();
    const nextHref = query ? `${pathname}?${query}` : pathname;
    if (replace) router.replace(nextHref, { scroll: scrollToTop });
    else router.push(nextHref, { scroll: scrollToTop });
  }

  function handleSelectionChange(next: GenreTagSelection, options: { replace: boolean }) {
    const params = new URLSearchParams(searchParams.toString());
    writeSelection(params, next, { genre: genreParam, tag: tagParam });
    for (const key of effectiveResetKeys) {
      if (key !== genreParam && key !== tagParam && key !== sortParam) {
        params.delete(key);
      }
    }
    pushParams(params, options);
  }

  function handleSortChange(nextSort: string | null) {
    const resolved = nextSort ?? defaultSort;
    const params = new URLSearchParams(searchParams.toString());
    if (!resolved || resolved === defaultSort) {
      params.delete(sortParam);
    } else {
      params.set(sortParam, resolved);
    }
    for (const key of effectiveResetKeys) {
      if (key !== sortParam) {
        params.delete(key);
      }
    }
    pushParams(params);
  }

  function handlePeriodChange(nextPeriod: string | null) {
    const resolved = nextPeriod ?? defaultPeriod;
    const params = new URLSearchParams(searchParams.toString());
    if (!resolved || resolved === defaultPeriod) {
      params.delete(periodParam);
    } else {
      params.set(periodParam, resolved);
    }
    for (const key of effectiveResetKeys) {
      if (key !== periodParam) {
        params.delete(key);
      }
    }
    pushParams(params);
  }

  function handleStatusChange(nextStatus: string | null) {
    if (statusLocked) return;
    const resolved = nextStatus ?? defaultStatus;
    const params = new URLSearchParams(searchParams.toString());
    const beforeValue = params.get(statusParam);

    if (!resolved || resolved === defaultStatus) {
      if (beforeValue !== null && nonDefaultStatusValues.has(beforeValue)) {
        params.delete(statusParam);
      } else {
        return;
      }
    } else {
      if (beforeValue === resolved) {
        return;
      }
      params.set(statusParam, resolved);
    }

    const afterValue = params.get(statusParam);
    if (afterValue !== beforeValue) {
      for (const key of effectiveResetKeys) {
        if (key !== statusParam) {
          params.delete(key);
        }
      }
      if (statusResetsSort) {
        params.delete(sortParam);
      }
      pushParams(params);
    }
  }

  const controlTriggerClass = cn(selectTriggerClass, mobileEqualClass);

  const hasStatusSelect = Boolean(statusOptions && statusOptions.length > 0);

  return (
    <div
      data-slot="list-filter-bar"
      className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
    >
      <GenreTagFilter
        genres={genres}
        popularTags={popularTags}
        selection={selection}
        resultCount={resultCount}
        onChange={handleSelectionChange}
      />

      <div
        data-slot="list-filter-controls"
        className="flex w-full items-center justify-end gap-2 sm:w-auto sm:shrink-0"
      >
        <Select value={currentSort} onValueChange={handleSortChange}>
          <SelectTrigger aria-label="정렬" className={controlTriggerClass}>
            <SelectValue>{() => currentSortLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {sortOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {periodOptions && periodOptions.length > 0 ? (
          <Select value={currentPeriod} onValueChange={handlePeriodChange}>
            <SelectTrigger aria-label="기간" className={controlTriggerClass}>
              <SelectValue>{() => currentPeriodLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {periodOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}

        {hasStatusSelect ? (
          <Select
            value={currentStatus}
            onValueChange={handleStatusChange}
            disabled={Boolean(statusLocked)}
          >
            <SelectTrigger
              aria-label={statusAriaLabel}
              aria-disabled={statusLocked ? 'true' : undefined}
              className={controlTriggerClass}
            >
              <SelectValue>{() => currentStatusLabel}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {statusOptions!.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      {/* 화면 낭독기에는 WorkGrid가 작품 수를 알린다. */}
      {countSelection(selection) > 0 && resultCount ? (
        <p data-slot="list-filter-count" className="w-full text-xs leading-[1.5] text-muted-foreground sm:order-last">
          {`고른 조건에 맞는 작품 ${resultCount.toLocaleString('ko-KR')}개`}
        </p>
      ) : null}
    </div>
  );
}

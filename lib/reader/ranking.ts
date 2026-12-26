import { parseGenres, parseTags, writeSelection } from '@/lib/reader/genre-tag-filter';
import { MIN_SAMPLE_READERS } from '@/lib/reader/completion';

/**
 * Phase 23 랭킹 URL·표시 계약 (D-02, D-14, UI-SPEC §8).
 * 순위·점수 계산은 SQL 스냅샷(`refresh_ranking_snapshots`)이 하며, 이 파일에는 점수 산식을 두지 않는다.
 * 아래 상수는 표시·카피·읽기 상한용 사본이다(원본: SQL `ranking_config()`).
 */

export const RANKING_MAX_RANK = 100;
export const ROOKIE_MIN_CHAPTERS = 10;
export const ROOKIE_MIN_CHARS = 50_000;
export const ROOKIE_MAX_AGE_DAYS = 90;
export { MIN_SAMPLE_READERS };

export const RANKING_BASE_PATH = '/ranking';
export const RANKING_MAX_PAGE = 5;

export const RANKING_SUB_KEYS = ['weekly', 'rookie', 'hall', 'completed'] as const;
export const RANKING_SORTS = ['overall', 'completion', 'continuation'] as const;
export const RANKING_PERIODS = ['weekly', 'monthly', 'all'] as const;
export const RANKING_STATUSES = ['all', 'ongoing', 'completed'] as const;

export type RankingSubKey = (typeof RANKING_SUB_KEYS)[number];
export type RankingSort = (typeof RANKING_SORTS)[number];
export type RankingPeriod = (typeof RANKING_PERIODS)[number];
export type RankingStatus = (typeof RANKING_STATUSES)[number];

export interface NormalizedRankingParams {
  sub: RankingSubKey;
  /** 빈 목록 = 전체. 하나라도 맞으면 나온다. */
  genres: readonly string[];
  /** 빈 목록 = 전체. 모두 달려 있어야 나온다. */
  tags: readonly string[];
  sort: RankingSort;
  period: RankingPeriod;
  status: RankingStatus;
  page: number;
}

export const DEFAULT_RANKING_PARAMS: NormalizedRankingParams = {
  sub: 'weekly',
  genres: [],
  tags: [],
  sort: 'overall',
  period: 'weekly',
  status: 'all',
  page: 1,
};

export type RankingSortColumn = 'overall_score' | 'completion_rate' | 'retention_rate';

/** UI-SPEC §3 정렬 안내 문구 */
export const RANKING_SORT_DESCRIPTIONS: Readonly<Record<RankingSort, string>> = {
  overall: '완독률과 연독률을 함께 반영한 순서예요.',
  completion: '끝까지 읽은 독자 비율이 높은 순서예요.',
  continuation: '다음 화로 이어서 읽은 독자 비율이 높은 순서예요.',
};

export const RANKING_SAMPLE_NOTICE = `도달 독자가 ${MIN_SAMPLE_READERS}명 미만인 작품은 순위에 넣지 않아요.`;

type RawParams = Record<string, string | string[] | undefined | null>;

function first(raw: RawParams, key: string): string | undefined {
  const value = raw[key];
  const picked = Array.isArray(value) ? value[0] : value;
  return typeof picked === 'string' ? picked : undefined;
}

function pick<T extends string>(
  values: readonly T[],
  value: string | undefined,
  fallback: T
): T {
  return value !== undefined && (values as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** T-23-05: URL 값은 화이트리스트로만 통과시킨다. */
export function normalizeRankingSearchParams(raw: RawParams = {}): NormalizedRankingParams {
  const sub = pick(RANKING_SUB_KEYS, first(raw, 'sub'), 'weekly');

  // D-12: 명예의 전당은 다른 쿼리를 모두 무시한다.
  if (sub === 'hall') {
    return { ...DEFAULT_RANKING_PARAMS, sub };
  }

  const pageRaw = Number(first(raw, 'page'));
  const pageInt = Number.isFinite(pageRaw) ? Math.floor(pageRaw) : 1;
  const page = Math.min(Math.max(pageInt, 1), RANKING_MAX_PAGE);

  // D-13: 완결작은 status=completed로 잠근다.
  const status: RankingStatus =
    sub === 'completed' ? 'completed' : pick(RANKING_STATUSES, first(raw, 'status'), 'all');

  return {
    sub,
    genres: parseGenres(first(raw, 'genre')),
    tags: parseTags(first(raw, 'tag')),
    sort: pick(RANKING_SORTS, first(raw, 'sort'), 'overall'),
    period: pick(RANKING_PERIODS, first(raw, 'period'), 'weekly'),
    status,
    page,
  };
}

/** 기본값을 생략한 정규 쿼리 문자열의 href. 변경 시 호출측이 page를 지우려면 overrides에 page를 넣지 않는다. */
export function buildRankingHref(
  current: Partial<NormalizedRankingParams>,
  overrides: Partial<NormalizedRankingParams> = {}
): string {
  const hasPageOverride = 'page' in overrides;
  const merged = normalizeRankingSearchParams(
    toRaw({
      ...DEFAULT_RANKING_PARAMS,
      ...current,
      ...overrides,
      // 장르·정렬·기간·연재 등 변경 시 page 제거
      page: hasPageOverride ? overrides.page : Object.keys(overrides).length > 0 ? 1 : current.page,
    })
  );

  const query = new URLSearchParams();
  if (merged.sub !== 'weekly') query.set('sub', merged.sub);
  if (merged.sub !== 'hall') {
    writeSelection(query, merged);
    if (merged.sort !== 'overall') query.set('sort', merged.sort);
    if (merged.period !== 'weekly') query.set('period', merged.period);
    if (merged.sub !== 'completed' && merged.status !== 'all') query.set('status', merged.status);
    if (merged.page > 1) query.set('page', String(merged.page));
  }
  const qs = query.toString();
  return qs ? `${RANKING_BASE_PATH}?${qs}` : RANKING_BASE_PATH;
}

/** 서브 행 이동: genre·tag·period만 유지(hall은 모두 제거), sort·status·page 제거. */
export function buildRankingSubHref(
  current: Partial<NormalizedRankingParams>,
  sub: RankingSubKey
): string {
  if (sub === 'hall') return buildRankingHref({}, { sub });
  return buildRankingHref(
    { genres: current.genres ?? [], tags: current.tags ?? [], period: current.period ?? 'weekly' },
    { sub }
  );
}

function toRaw(params: Partial<NormalizedRankingParams>): RawParams {
  return {
    sub: params.sub,
    genre: params.genres?.join(','),
    tag: params.tags?.join(','),
    sort: params.sort,
    period: params.period,
    status: params.status,
    page: params.page === undefined ? undefined : String(params.page),
  };
}

/** D-02: 정렬 열은 이 함수에서만 고른다(T-23-05). */
export function getRankingSortColumn(sort: RankingSort): RankingSortColumn {
  return sort === 'completion'
    ? 'completion_rate'
    : sort === 'continuation'
      ? 'retention_rate'
      : 'overall_score';
}

export interface RankingPeriodLabelInput {
  periodKind: RankingPeriod;
  periodStart: string | Date;
  /** 반열림 구간의 제외 끝 */
  periodEnd: string | Date;
}

const KST = 'Asia/Seoul';

function kstParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: KST,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** UI-SPEC §3 기준일 줄. 연도는 올해가 아닐 때만 포함한다. */
export function formatRankingPeriodLabel(
  input: RankingPeriodLabelInput,
  now: Date | string | number = new Date()
): string {
  const nowYear = kstParts(new Date(now)).year;
  const start = kstParts(new Date(input.periodStart));
  const endExclusive = new Date(input.periodEnd);

  if (input.periodKind === 'all') {
    const end = kstParts(endExclusive);
    const text =
      end.year === nowYear
        ? `${pad2(end.month)}.${pad2(end.day)}`
        : `${end.year}.${pad2(end.month)}.${pad2(end.day)}`;
    return `전체 누적 · ${text} 기준`;
  }

  if (input.periodKind === 'monthly') {
    const text = start.year === nowYear ? `${start.month}월` : `${start.year}년 ${start.month}월`;
    return `지난달(${text}) 기준`;
  }

  const end = kstParts(new Date(endExclusive.getTime() - 1));
  const crossesYear = start.year !== nowYear || end.year !== nowYear;
  const fmt = (p: { year: number; month: number; day: number }) =>
    crossesYear ? `${p.year}.${pad2(p.month)}.${pad2(p.day)}` : `${pad2(p.month)}.${pad2(p.day)}`;
  return `지난주(${fmt(start)} ~ ${fmt(end)}) 기준`;
}

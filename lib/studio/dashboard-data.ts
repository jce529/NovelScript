/**
 * 30-04 (HUB-01, HUB-02): 작가 대시보드 데이터 로더. 세션(RLS) Supabase 클라이언트만 받는다 — 관리자
 * 클라이언트 금지.
 *
 * 경계(T-30-06, T-30-07):
 *  - 작품은 `owner_id = userId` + `deleted_at is null`로 조회하고(works_owner_all RLS와 같은 조건) JS에서도
 *    owner_id를 다시 확인한다.
 *  - 회차는 소유 작품 id로만 묶어 조회한다. chapters_owner_all RLS가 본인 작품의 비공개·삭제·블라인드
 *    회차까지 읽게 해 주므로 0054의 유효 인접쌍 계산에 필요한 전체 목록을 만들 수 있다. 본문(content)은
 *    select하지 않는다(컬럼 권한으로도 막혀 있다).
 *  - URL의 work/chapter 값은 RPC 인자로 직접 쓰지 않는다. 소유 목록/그 작품의 공개 회차에서 찾은 id만 쓴다.
 *  - RPC 응답은 `lib/reader/reading-metrics.ts` 파서로 검사하고, 위반·실패는 영역별 `{ status: 'error' }`로
 *    격리한다(목록 / 카드 지표 / 선택 작품 통계 / 선호작 / 회차 이탈).
 *
 * 화면(30-05/06/07)은 여기 DTO를 그대로 `lib/studio/dashboard-derive.ts`의 순수 함수에 넘긴다:
 *  - 카드: deriveSerialChip(work.chapters, work.serialStatus), derivePriceChip(work.chapters),
 *          deriveCardRates(cardMetrics.status === 'ok' ? cardMetrics.summary : null)
 *  - KPI: deriveOwnerKpis({ chapters: work.chapters, chapterMetrics, summary }) + bookmarks.count
 *  - 그래프: deriveCompletionChart(work.chapters, chapterMetrics), deriveDropoffChart(dropoff.dropoff, chapter.number)
 */
import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  parseChapterDropoff,
  parseWorkChapterMetrics,
  parseWorkReadingMetrics,
  type ChapterDropoff,
  type WorkChapterMetrics,
  type WorkReadingMetrics,
} from '@/lib/reader/reading-metrics';
import {
  isLiveChapter,
  listLiveChapters,
  sortChapters,
  type DashboardChapter,
  type LiveChapter,
  type SerialStatus,
} from '@/lib/studio/dashboard-derive';

// ---------------------------------------------------------------------------
// DTO
// ---------------------------------------------------------------------------

/** derive 함수 입력(`DashboardChapter`) + 카드 날짜용 타임스탬프. 본문은 없다. */
export type DashboardChapterRow = DashboardChapter & {
  publishedAt: string | null;
  updatedAt: string | null;
};

export type CardMetricsResult = { status: 'ok'; summary: WorkReadingMetrics | null } | { status: 'error' };

export type DashboardWork = {
  id: string;
  title: string;
  coverImageUrl: string | null;
  genre?: string | null;
  serialStatus: SerialStatus;
  createdAt: string;
  updatedAt: string;
  /** 정렬·첫 진입 선택 기준: max(works.updated_at, 비삭제 회차 updated_at/published_at). */
  lastActivityAt: string;
  /** 비공개·삭제·블라인드 포함 전체 회차, (orderIndex, id) 정렬. */
  chapters: DashboardChapterRow[];
  liveChapterCount: number;
  /** 카드 `최신 {number}화 · {M월 D일} 업데이트`. 공개 회차가 없으면 null. */
  latestLiveChapter: { id: string; number: number; publishedAt: string | null } | null;
  /** `work_reading_metrics`(공개 요약). 작품별로 실패가 격리된다. */
  cardMetrics: CardMetricsResult;
};

/** 목록 실패(`error`)와 작품 0개(`ok` + 빈 배열)를 구분한다. */
export type DashboardWorksResult = { status: 'ok'; works: DashboardWork[] } | { status: 'error' };

export type DashboardStatsResult = { status: 'ok'; chapterMetrics: WorkChapterMetrics } | { status: 'error' };
export type DashboardBookmarksResult = { status: 'ok'; count: number } | { status: 'error' };
export type DashboardDropoffResult =
  | { status: 'ok'; chapterId: string; dropoff: ChapterDropoff }
  | { status: 'error'; chapterId: string };

export type DashboardSelection = {
  work: DashboardWork;
  /** 선택 작품의 공개 회차(표시 번호 포함). 공개 회차가 없으면 null. */
  chapter: LiveChapter | null;
  /** `work_chapter_metrics` — KPI·회차별 완독률 그래프 입력. */
  stats: DashboardStatsResult;
  /** `author_work_bookmark_count` — 선호작 KPI. */
  bookmarks: DashboardBookmarksResult;
  /** `chapter_dropoff` — 선택 회차가 없으면 null. */
  dropoff: DashboardDropoffResult | null;
};

export type AuthorDashboardData = {
  works: DashboardWorksResult;
  /** 목록 실패·작품 0개면 null. */
  selection: DashboardSelection | null;
};

/** Next searchParams 값 형태(string | string[] | undefined)를 그대로 받는다. */
export type SearchParamValue = string | string[] | null | undefined;

// ---------------------------------------------------------------------------
// 내부 도우미
// ---------------------------------------------------------------------------

const CHAPTER_PAGE_SIZE = 1000;
/** `.in('work_id', ...)` URL 길이를 제한하기 위한 묶음 크기. */
const WORK_ID_CHUNK = 100;
/** 카드 지표 RPC 동시 호출 상한(요청 단위 병렬화, 무제한 fan-out 금지). */
const CARD_METRICS_CONCURRENCY = 4;

const CHAPTER_COLUMNS =
  'id, work_id, order_index, is_published, deleted_at, admin_blinded, price_tier, view_count, published_at, updated_at';
const WORK_COLUMNS = 'id, owner_id, title, cover_image_url, genre, serial_status, created_at, updated_at';

type WorkRow = {
  id: string;
  owner_id: string;
  title: string;
  cover_image_url: string | null;
  genre?: string | null;
  serial_status: string | null;
  created_at: string;
  updated_at: string;
};

type ChapterRow = {
  id: string;
  work_id: string;
  order_index: number;
  is_published: boolean;
  deleted_at: string | null;
  admin_blinded: boolean | null;
  price_tier: number | null;
  view_count: number | null;
  published_at: string | null;
  updated_at: string | null;
};

async function mapWithConcurrency<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const latest = (values: (string | null | undefined)[]): string | null => {
  let best: string | null = null;
  let bestTime = -Infinity;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (Number.isFinite(time) && time > bestTime) {
      bestTime = time;
      best = value;
    }
  }
  return best;
};

function toChapterRow(row: ChapterRow): DashboardChapterRow {
  return {
    id: row.id,
    orderIndex: row.order_index,
    published: row.is_published === true,
    deleted: row.deleted_at !== null,
    adminBlinded: row.admin_blinded === true,
    priceTier: row.price_tier,
    viewCount: row.view_count ?? 0,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

async function fetchChapters(supabase: SupabaseClient, workIds: string[]): Promise<ChapterRow[]> {
  const rows: ChapterRow[] = [];
  for (let start = 0; start < workIds.length; start += WORK_ID_CHUNK) {
    const chunk = workIds.slice(start, start + WORK_ID_CHUNK);
    for (let from = 0; ; from += CHAPTER_PAGE_SIZE) {
      const { data, error } = await supabase
        .from('chapters')
        .select(CHAPTER_COLUMNS)
        .in('work_id', chunk)
        .order('work_id', { ascending: true })
        .order('order_index', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + CHAPTER_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const page = (data ?? []) as ChapterRow[];
      rows.push(...page);
      if (page.length < CHAPTER_PAGE_SIZE) break;
    }
  }
  return rows;
}

async function loadCardMetrics(supabase: SupabaseClient, workId: string): Promise<CardMetricsResult> {
  try {
    const { data, error } = await supabase.rpc('work_reading_metrics', { p_work_id: workId });
    if (error) return { status: 'error' };
    const summary = parseWorkReadingMetrics(data);
    if (summary && summary.workId !== workId) return { status: 'error' };
    return { status: 'ok', summary };
  } catch {
    return { status: 'error' };
  }
}

function firstParam(value: SearchParamValue): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function parseBookmarkCount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Task 1: 작품 목록 + 전체 회차 + 카드 지표
// ---------------------------------------------------------------------------

/**
 * 본인 작품(임시저장 포함) 목록을 최근 활동 내림차순으로 읽는다.
 * 작품/회차 조회 실패는 목록 실패(`error`), 카드 지표 실패는 그 작품의 `cardMetrics`만 `error`.
 */
export async function loadDashboardWorks(
  supabase: SupabaseClient,
  { userId }: { userId: string }
): Promise<DashboardWorksResult> {
  let workRows: WorkRow[];
  let chapterRows: ChapterRow[];
  try {
    const { data, error } = await supabase
      .from('works')
      .select(WORK_COLUMNS)
      .eq('owner_id', userId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });
    if (error) return { status: 'error' };
    workRows = ((data ?? []) as WorkRow[]).filter((row) => row.owner_id === userId);
    if (workRows.length === 0) return { status: 'ok', works: [] };
    chapterRows = await fetchChapters(
      supabase,
      workRows.map((row) => row.id)
    );
  } catch {
    return { status: 'error' };
  }

  const chaptersByWork = new Map<string, DashboardChapterRow[]>();
  for (const row of workRows) chaptersByWork.set(row.id, []);
  for (const row of chapterRows) chaptersByWork.get(row.work_id)?.push(toChapterRow(row));

  const cardMetrics = await mapWithConcurrency(workRows, CARD_METRICS_CONCURRENCY, (row) =>
    loadCardMetrics(supabase, row.id)
  );

  const works = workRows.map((row, index): DashboardWork => {
    const chapters = sortChapters(chaptersByWork.get(row.id) ?? []) as DashboardChapterRow[];
    const live = listLiveChapters(chapters) as (LiveChapter & DashboardChapterRow)[];
    const last = live.at(-1);
    const activity = latest([
      row.updated_at,
      ...chapters.filter((c) => !c.deleted).flatMap((c) => [c.updatedAt, c.publishedAt]),
    ]);
    return {
      id: row.id,
      title: row.title,
      coverImageUrl: row.cover_image_url,
      genre: row.genre ?? null,
      serialStatus: row.serial_status === 'completed' ? 'completed' : 'ongoing',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastActivityAt: activity ?? row.updated_at,
      chapters,
      liveChapterCount: live.length,
      latestLiveChapter: last ? { id: last.id, number: last.number, publishedAt: last.publishedAt } : null,
      cardMetrics: cardMetrics[index],
    };
  });

  works.sort((a, b) => {
    const diff = Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt);
    if (Number.isFinite(diff) && diff !== 0) return diff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return { status: 'ok', works };
}

// ---------------------------------------------------------------------------
// Task 2: 선택 작품 / 선택 회차
// ---------------------------------------------------------------------------

/** `work` 매개변수가 본인 목록에 있으면 그 작품, 아니면 첫 작품(최근 활동). 목록이 비면 null. */
export function resolveSelectedWork(works: readonly DashboardWork[], workParam: SearchParamValue): DashboardWork | null {
  if (works.length === 0) return null;
  const wanted = firstParam(workParam);
  return (wanted && works.find((work) => work.id.toLowerCase() === wanted)) || works[0];
}

/** `chapter` 매개변수가 선택 작품의 공개 회차면 그 회차, 아니면 마지막 공개 회차. 공개 회차가 없으면 null. */
export function resolveSelectedChapter(work: DashboardWork, chapterParam: SearchParamValue): LiveChapter | null {
  const live = listLiveChapters(work.chapters);
  if (live.length === 0) return null;
  const wanted = firstParam(chapterParam);
  return (wanted && live.find((chapter) => chapter.id.toLowerCase() === wanted)) || live[live.length - 1];
}

async function loadStats(supabase: SupabaseClient, work: DashboardWork): Promise<DashboardStatsResult> {
  try {
    const { data, error } = await supabase.rpc('work_chapter_metrics', { p_work_id: work.id });
    if (error) return { status: 'error' };
    const chapterMetrics = parseWorkChapterMetrics(data);
    const own = new Set(work.chapters.map((chapter) => chapter.id));
    if (!chapterMetrics.every((metric) => own.has(metric.chapterId))) return { status: 'error' };
    return { status: 'ok', chapterMetrics };
  } catch {
    return { status: 'error' };
  }
}

async function loadBookmarks(supabase: SupabaseClient, workId: string): Promise<DashboardBookmarksResult> {
  try {
    const { data, error } = await supabase.rpc('author_work_bookmark_count', { p_work_id: workId });
    if (error) return { status: 'error' };
    const count = parseBookmarkCount(data);
    return count === null ? { status: 'error' } : { status: 'ok', count };
  } catch {
    return { status: 'error' };
  }
}

async function loadDropoff(supabase: SupabaseClient, chapterId: string): Promise<DashboardDropoffResult> {
  try {
    const { data, error } = await supabase.rpc('chapter_dropoff', { p_chapter_id: chapterId });
    if (error) return { status: 'error', chapterId };
    const dropoff = parseChapterDropoff(data);
    if (dropoff.chapterId !== chapterId) return { status: 'error', chapterId };
    return { status: 'ok', chapterId, dropoff };
  } catch {
    return { status: 'error', chapterId };
  }
}

/**
 * 선택 작품의 `work_chapter_metrics`·`author_work_bookmark_count`와 선택 회차의 `chapter_dropoff`만 부른다.
 * 세 호출은 병렬이며 서로의 실패에 영향받지 않는다. `works`는 반드시 `loadDashboardWorks`의 owner-scoped
 * 결과여야 한다(URL 값은 이 목록 안에서만 해석된다).
 */
export async function loadDashboardSelection(
  supabase: SupabaseClient,
  {
    works,
    workParam,
    chapterParam,
  }: { works: readonly DashboardWork[]; workParam?: SearchParamValue; chapterParam?: SearchParamValue }
): Promise<DashboardSelection | null> {
  const work = resolveSelectedWork(works, workParam);
  if (!work) return null;
  const chapter = resolveSelectedChapter(work, chapterParam);

  const [stats, bookmarks, dropoff] = await Promise.all([
    loadStats(supabase, work),
    loadBookmarks(supabase, work.id),
    chapter && isLiveChapter(chapter) ? loadDropoff(supabase, chapter.id) : Promise.resolve(null),
  ]);

  return { work, chapter, stats, bookmarks, dropoff };
}

/** 페이지용 한 번 호출: 목록 → 선택. 목록 실패·작품 0개면 selection null(경제 aside는 별도 로더). */
export async function loadAuthorDashboard(
  supabase: SupabaseClient,
  { userId, workParam, chapterParam }: { userId: string; workParam?: SearchParamValue; chapterParam?: SearchParamValue }
): Promise<AuthorDashboardData> {
  const works = await loadDashboardWorks(supabase, { userId });
  if (works.status !== 'ok') return { works, selection: null };
  const selection = await loadDashboardSelection(supabase, { works: works.works, workParam, chapterParam });
  return { works, selection };
}

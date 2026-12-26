import type { SupabaseClient } from '@supabase/supabase-js';
import { WORK_LIST_PAGE_SIZE, normalizeWorkListPage } from '@/lib/discovery/work-list';
import { applyTagFilters, tagEmbeds } from '@/lib/discovery/tag-filter';
import {
  RANKING_MAX_PAGE,
  RANKING_MAX_RANK,
  getRankingSortColumn,
  type NormalizedRankingParams,
  type RankingPeriod,
} from '@/lib/reader/ranking';

/**
 * Phase 23 스냅샷 읽기 경로 (D-02, D-07, D-15).
 * 점수는 SQL 스냅샷(`ranking_snapshot_entries`)에 저장된 값을 그대로 읽는다.
 * 요청마다 점수를 재계산하지 않으며 live RPC·computeTrendingScores는 호출하지 않는다.
 */

export type RankingEmptyKind = 'snapshot-missing' | 'empty';

export interface RankingRunInfo {
  periodKind: RankingPeriod;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
}

export interface RankingListItem {
  /** 순위 1부터 (정렬 순서 인덱스 + 1) */
  rank: number;
  workId: string;
  title: string;
  coverImageUrl: string | null;
  authorName: string;
  genre: string | null;
  ageRating?: string | null;
  publishedChapterCount: number;
  reachedReaders: number;
  /** 0~100 정수 백분율 */
  completionPercent: number;
  /** 0~100 정수 백분율 */
  retentionPercent: number;
}

export interface RankingListResult {
  items: RankingListItem[];
  /** min(count, 100) */
  total: number;
  shown: number;
  page: number;
  hasMore: boolean;
  run: RankingRunInfo | null;
  emptyKind: RankingEmptyKind | null;
}

export type RankingListParams = Pick<
  NormalizedRankingParams,
  'sub' | 'genres' | 'tags' | 'sort' | 'period' | 'status' | 'page'
>;

interface RawRunRow {
  id: string;
  period_kind: RankingPeriod;
  period_start: string;
  period_end: string;
  generated_at: string;
}

interface RawWorkEmbed {
  title: string;
  cover_image_url: string | null;
  age_rating?: string | null;
  owner_id: string;
}

interface RawPenNameRow {
  owner_id: string;
  pen_name: string | null;
}

interface RawEntryRow {
  work_id: string;
  reached_readers: number;
  completion_rate: number;
  retention_rate: number;
  published_chapter_count: number;
  genre: string | null;
  works: RawWorkEmbed | RawWorkEmbed[] | null;
}

const entrySelect = (tags: readonly string[]) =>
  `work_id, reached_readers, completion_rate, retention_rate, published_chapter_count, genre, works!inner(title, cover_image_url, owner_id, age_rating${tagEmbeds(tags)})`;

function emptyResult(
  page: number,
  run: RankingRunInfo | null,
  emptyKind: RankingEmptyKind
): RankingListResult {
  return { items: [], total: 0, shown: 0, page, hasMore: false, run, emptyKind };
}

function toPercent(rate: number): number {
  const value = Number.isFinite(rate) ? Math.round(rate * 100) : 0;
  return Math.min(100, Math.max(0, value));
}

function firstOf<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function listRankingSnapshot(
  supabase: SupabaseClient,
  params: RankingListParams
): Promise<RankingListResult> {
  // T-23-07: 요청 page는 1~5로 제한해 최대 100행만 읽는다.
  const requestedPage = Math.min(
    Math.max(Number.isFinite(params.page) ? Math.floor(params.page) : 1, 1),
    RANKING_MAX_PAGE
  );

  // 명예의 전당은 스냅샷을 쓰지 않는다(D-12).
  if (params.sub === 'hall') return emptyResult(1, null, 'empty');

  const { data: runData, error: runError } = await supabase
    .from('ranking_snapshot_runs')
    .select('id, period_kind, period_start, period_end, generated_at')
    .eq('period_kind', params.period)
    .order('period_start', { ascending: false })
    .limit(1);

  if (runError) throw new Error(runError.message);

  const runRow = ((runData ?? []) as RawRunRow[])[0];
  if (!runRow) return emptyResult(requestedPage, null, 'snapshot-missing');

  const run: RankingRunInfo = {
    periodKind: runRow.period_kind,
    periodStart: runRow.period_start,
    periodEnd: runRow.period_end,
    generatedAt: runRow.generated_at,
  };

  const sortColumn = getRankingSortColumn(params.sort);
  const limit = Math.min(requestedPage * WORK_LIST_PAGE_SIZE, RANKING_MAX_RANK);

  // T-23-06: 삭제·관리자 블라인드·세계수 가지 초안 제외(+ works RLS)
  let query = supabase
    .from('ranking_snapshot_entries')
    .select(entrySelect(params.tags), { count: 'exact' })
    .eq('run_id', runRow.id)
    .is('works.deleted_at', null)
    .eq('works.admin_blinded', false)
    .eq('works.is_branch_draft', false);

  if (params.sub === 'rookie') query = query.eq('is_rookie', true);

  const serialStatus =
    params.sub === 'completed' ? 'completed' : params.status !== 'all' ? params.status : null;
  if (serialStatus) query = query.eq('serial_status', serialStatus);
  if (params.genres.length > 0) query = query.in('genre', params.genres);
  query = applyTagFilters(query, params.tags, 'works.');

  const { data, error, count } = await query
    .order(sortColumn, { ascending: false })
    .order('reached_readers', { ascending: false })
    .order('work_id', { ascending: true })
    .range(0, limit - 1);

  if (error) throw new Error(error.message);

  const total = Math.min(count ?? 0, RANKING_MAX_RANK);
  if (total === 0) return emptyResult(1, run, 'empty');

  const page = normalizeWorkListPage(requestedPage, total, WORK_LIST_PAGE_SIZE);
  const visibleLimit = Math.min(page * WORK_LIST_PAGE_SIZE, total);

  const rows = ((data ?? []) as unknown as RawEntryRow[]).slice(0, visibleLimit);

  // 23-05 교차 검토: profiles RLS가 본인 행만 열어 두어 임베드로는 다른 작가 필명을 읽을 수 없다.
  // 0062의 공개 필명 RPC(최대 100명, 공개 작품이 있는 삭제되지 않은 프로필만)로 한 번에 받는다.
  const ownerIds = [...new Set(rows.map((row) => firstOf(row.works)?.owner_id).filter((id): id is string => !!id))];
  const penNames = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: nameData, error: nameError } = await supabase.rpc('ranking_public_pen_names', {
      p_owner_ids: ownerIds,
    });
    if (nameError) throw new Error(nameError.message);
    for (const row of (nameData ?? []) as RawPenNameRow[]) {
      const name = row.pen_name?.trim();
      if (name) penNames.set(row.owner_id, name);
    }
  }

  const items: RankingListItem[] = rows.map((row, index) => {
    const work = firstOf(row.works);
    const penName = work ? penNames.get(work.owner_id) : undefined;
    return {
      rank: index + 1,
      workId: row.work_id,
      title: work?.title ?? '',
      coverImageUrl: work?.cover_image_url ?? null,
      authorName: penName && penName.length > 0 ? penName : '작가',
      genre: row.genre ?? null,
      ageRating: work?.age_rating ?? null,
      publishedChapterCount: row.published_chapter_count,
      reachedReaders: row.reached_readers,
      completionPercent: toPercent(row.completion_rate),
      retentionPercent: toPercent(row.retention_rate),
    };
  });

  return {
    items,
    total,
    shown: items.length,
    page,
    hasMore: items.length < total,
    run,
    emptyKind: items.length === 0 ? 'empty' : null,
  };
}

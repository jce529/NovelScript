import { normalizeSearchTerm } from '@/lib/search/normalize';
import { composeSuggestions, DEFAULT_FEATURED_SLOTS, SUGGEST_SLOTS, type Suggestion } from '@/lib/search/queries';

/**
 * 27-06 검색어 운영 (SEARCH-02, D-04/D-05). Pure rules and copy shared by the admin Server
 * Actions, the page loader and the client editor. The database (0058) re-checks every rule;
 * these exist so the editor can explain a rejection before a round trip and so the actions
 * never send malformed input to an RPC.
 */

export const FEATURED_TERM_MIN = 2;
export const FEATURED_TERM_MAX = 20;
export const FEATURED_TERMS_LIMIT = 20;
export const HIDDEN_TERM_MAX = 50;
export const MODERATION_LIST_LIMIT = 50;
/** Ratio options: featured k : popular (5 - k), k = 0..5. */
export const FEATURED_SLOT_OPTIONS = Array.from({ length: SUGGEST_SLOTS + 1 }, (_, k) => k);
export { DEFAULT_FEATURED_SLOTS, SUGGEST_SLOTS };

export type FeaturedTermProblem = 'length' | 'duplicate' | 'limit';

const length = (value: string) => Array.from(value).length;
/** Unicode control characters (C0, DEL, C1) — mirrors the DB `[[:cntrl:]]` guard. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/u;

/** Normalizes like the reader search box (spaces collapsed, one leading `#` dropped). */
export function normalizeOperationTerm(raw: unknown): string {
  return normalizeSearchTerm(raw);
}

export function isValidSlots(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= SUGGEST_SLOTS;
}

/** Returns the normalized featured term or the reason it cannot be added to `existing`. */
export function validateFeaturedTerm(
  raw: unknown,
  existing: readonly string[] = [],
): { ok: true; term: string } | { ok: false; problem: FeaturedTermProblem } {
  if (typeof raw !== 'string' || length(raw) > 200) return { ok: false, problem: 'length' };
  const term = normalizeOperationTerm(raw);
  if (length(term) < FEATURED_TERM_MIN || length(term) > FEATURED_TERM_MAX || CONTROL_CHARS.test(term)) {
    return { ok: false, problem: 'length' };
  }
  const key = term.toLowerCase();
  if (existing.some((t) => t.toLowerCase() === key)) return { ok: false, problem: 'duplicate' };
  if (existing.length >= FEATURED_TERMS_LIMIT) return { ok: false, problem: 'limit' };
  return { ok: true, term };
}

/** Hidden terms are stored lower-cased; same 2..50 window as the search log. */
export function normalizeHiddenTerm(raw: unknown): string | null {
  if (typeof raw !== 'string' || length(raw) > 200) return null;
  // normalizeSearchTerm truncates at 50; an overlong term must be rejected, not cut (DB rejects too).
  const untruncated = raw.trim().replace(/\s+/gu, ' ').replace(/^#/, '').trim();
  if (length(untruncated) > HIDDEN_TERM_MAX) return null;
  const term = normalizeOperationTerm(raw).toLowerCase();
  if (length(term) < 2 || length(term) > HIDDEN_TERM_MAX || CONTROL_CHARS.test(term)) return null;
  return term;
}

/** Local mirror of the DB swap: moves `term` one step; out-of-range moves are no-ops. */
export function moveTerm(terms: readonly string[], term: string, direction: 'up' | 'down'): string[] {
  const index = terms.findIndex((t) => t.toLowerCase() === term.toLowerCase());
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= terms.length) return [...terms];
  const next = [...terms];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export interface ModerationRow {
  term: string;
  searchCount: number;
  hidden: boolean;
  hiddenAt: string | null;
}

/**
 * The popular terms readers would get right now: same filter and order as
 * `list_popular_search_terms` (not hidden, >= 3 in 7 days, count desc, term asc).
 */
export function popularFromModeration(rows: readonly ModerationRow[]): string[] {
  return rows
    .filter((row) => !row.hidden && row.searchCount >= 3)
    .sort((a, b) => b.searchCount - a.searchCount || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0))
    .map((row) => row.term);
}

/** Read-only preview built with the reader composition function itself. */
export function previewSuggestions(input: {
  featured: readonly string[];
  moderation: readonly ModerationRow[];
  featuredSlots: number;
}): Suggestion[] {
  return composeSuggestions({
    featured: input.featured,
    popular: popularFromModeration(input.moderation),
    featuredSlots: input.featuredSlots,
  });
}

/* ---------- DB row mapping (page loader + actions) ---------- */

const rec = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Maps `term, position` rows (any order) to terms in position order; null on a bad shape. */
export function mapFeaturedRows(data: unknown): string[] | null {
  if (!Array.isArray(data)) return null;
  const rows: { term: string; position: number }[] = [];
  for (const raw of data) {
    const row = rec(raw);
    if (!row || typeof row.term !== 'string' || typeof row.position !== 'number') return null;
    rows.push({ term: row.term, position: row.position });
  }
  return rows.sort((a, b) => a.position - b.position).map((row) => row.term);
}

export function mapModerationRows(data: unknown): ModerationRow[] | null {
  if (!Array.isArray(data)) return null;
  const rows: ModerationRow[] = [];
  for (const raw of data) {
    const row = rec(raw);
    if (!row || typeof row.term !== 'string' || typeof row.hidden !== 'boolean') return null;
    const count = Number(row.search_count ?? 0);
    rows.push({
      term: row.term,
      searchCount: Number.isFinite(count) ? count : 0,
      hidden: row.hidden,
      hiddenAt: typeof row.hidden_at === 'string' ? row.hidden_at : null,
    });
  }
  return rows;
}

/* ---------- Copy (UI-SPEC 8절) ---------- */

export const SEARCH_OPS_COPY = {
  title: '검색어 운영',
  ratioTitle: '추천 검색어 비율',
  ratioHelp: '추천 검색어 5개 중 운영 선정어와 최근 인기 검색어를 몇 개씩 보여줄지 정해요.',
  ratioSelectLabel: '운영 선정어 개수',
  ratioSave: '비율 저장',
  ratioSaved: '비율을 저장했어요.',
  ratioFailed: '비율을 저장하지 못했어요. 다시 시도해 주세요.',
  featuredTitle: '운영 선정어',
  featuredHelp: '앞에서부터 순서대로 노출돼요. 개수가 모자라면 인기 검색어로 채워요.',
  addLabel: '선정어 추가',
  add: '추가',
  up: '위로',
  down: '아래로',
  remove: '삭제',
  errLength: '검색어는 2~20자로 입력해 주세요.',
  errDuplicate: '이미 등록한 검색어예요.',
  errLimit: '운영 선정어는 최대 20개까지 등록할 수 있어요.',
  added: '선정어를 추가했어요.',
  moved: '순서를 바꿨어요.',
  removed: '선정어를 삭제했어요.',
  failed: '저장하지 못했어요. 다시 시도해 주세요.',
  previewTitle: '독자에게는 이렇게 보여요',
  previewEmpty: '지금은 추천할 검색어가 없어요.',
  featuredEmpty: '아직 운영 선정어가 없어요. 추가하면 추천 검색어 앞쪽에 노출돼요.',
  hiddenTitle: '인기 검색어 숨김',
  hiddenHelp: '최근 7일 동안 3번 이상 검색된 검색어예요. 숨긴 검색어는 추천 검색어에서 바로 빠져요.',
  hiddenEmpty: '최근 7일 동안 집계된 인기 검색어가 없어요.',
  hide: '추천에서 숨기기',
  unhide: '숨김 해제',
  hiddenDone: '추천에서 숨겼어요.',
  unhiddenDone: '숨김을 해제했어요.',
  hiddenBadge: '숨김',
  featuredBadge: '운영',
  popularBadge: '인기',
} as const;

export const ratioLabel = (k: number) => `운영 ${k} : 인기 ${SUGGEST_SLOTS - k}`;

export function featuredProblemMessage(problem: string | undefined): string {
  if (problem === 'length') return SEARCH_OPS_COPY.errLength;
  if (problem === 'duplicate') return SEARCH_OPS_COPY.errDuplicate;
  if (problem === 'limit') return SEARCH_OPS_COPY.errLimit;
  return SEARCH_OPS_COPY.failed;
}

/**
 * Where keyboard focus goes after an action (UI-SPEC 8, BUG-01). Row buttons are disabled while
 * an action is pending, so the editor applies this only after the transition settles.
 */
export type FocusTarget =
  | { kind: 'up' | 'down' | 'remove' | 'hide'; term: string }
  | { kind: 'input' };

/** Same-direction button of the moved row; at an edge that one is disabled, so the other one. */
export function focusAfterMove(terms: readonly string[], term: string, direction: 'up' | 'down'): FocusTarget {
  const index = terms.findIndex((t) => t.toLowerCase() === term.toLowerCase());
  if (index < 0) return { kind: 'input' };
  const atEdge = direction === 'up' ? index === 0 : index === terms.length - 1;
  const kind = atEdge ? (direction === 'up' ? 'down' : 'up') : direction;
  // A single row has both buttons disabled: fall back to its delete button.
  if (terms.length === 1) return { kind: 'remove', term: terms[0] };
  return { kind, term: terms[index] };
}

/** The row that took the removed row's place (or the new last row); none left -> the input. */
export function focusAfterRemove(previous: readonly string[], removed: string, terms: readonly string[]): FocusTarget {
  if (terms.length === 0) return { kind: 'input' };
  const index = Math.max(previous.indexOf(removed), 0);
  return { kind: 'remove', term: terms[Math.min(index, terms.length - 1)] };
}

/** The hide/unhide toggle of the same row (its label flips, the element stays). */
export function focusAfterToggle(term: string): FocusTarget {
  return { kind: 'hide', term };
}

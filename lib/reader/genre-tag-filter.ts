import { normalizeTag } from '@/lib/search/normalize';
import { GENRES } from '@/lib/works/genres';

/**
 * 랭킹·연재 목록의 장르·태그 고르기 주소 규칙 (2026-12-25 사용자 결정).
 * 여러 개는 쉼표로 잇는다: `?genre=판타지,무협&tag=회귀,성장`. 장르 하나짜리 예전 주소(`?genre=판타지`)도
 * 그대로 읽힌다. 장르 이름과 태그에는 쉼표가 들어갈 수 없다(0058 태그 규칙).
 */
export const GENRE_PARAM = 'genre';
export const TAG_PARAM = 'tag';

/** 작품 하나에 달 수 있는 태그가 10개라, 이보다 많이 고르면 맞는 작품이 있을 수 없다. */
export const MAX_FILTER_TAGS = 10;

export interface GenreTagSelection {
  /** 하나라도 맞으면 나온다. */
  genres: readonly string[];
  /** 모두 달려 있어야 나온다. */
  tags: readonly string[];
}

type RawValue = string | readonly string[] | null | undefined;

function split(raw: RawValue): string[] {
  const value = typeof raw === 'string' ? raw : raw?.[0];
  return value ? value.split(',') : [];
}

/** 아는 장르만 남기고 중복을 뺀다. */
export function parseGenres(raw: RawValue): string[] {
  const known = split(raw).map((value) => value.trim()).filter((value) => (GENRES as readonly string[]).includes(value));
  return [...new Set(known)];
}

/** 태그 규칙에 맞는 값만 소문자로 남기고 중복을 뺀다. */
export function parseTags(raw: RawValue): string[] {
  const valid = split(raw).map(normalizeTag).filter((tag): tag is string => tag !== null);
  return [...new Set(valid)].slice(0, MAX_FILTER_TAGS);
}

/** 고른 값을 주소에 적는다. 고른 것이 없으면 그 항목을 지운다. */
export function writeSelection(
  params: URLSearchParams,
  selection: Partial<GenreTagSelection>,
  names: { genre?: string; tag?: string } = {},
): void {
  const entries = [
    [names.genre ?? GENRE_PARAM, parseGenres((selection.genres ?? []).join(','))],
    [names.tag ?? TAG_PARAM, parseTags((selection.tags ?? []).join(','))],
  ] as const;
  for (const [name, values] of entries) {
    if (values.length > 0) params.set(name, values.join(','));
    else params.delete(name);
  }
}

export function countSelection(selection: GenreTagSelection): number {
  return selection.genres.length + selection.tags.length;
}

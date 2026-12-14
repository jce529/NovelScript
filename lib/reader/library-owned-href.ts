import type { OwnedFilter } from './library-owned';

/**
 * 소장함 URL 빌더(서버·클라이언트 공용). `'use client'` 모듈에 두면 서버 컴포넌트가
 * 호출할 수 없어 24개 초과 `더보기` 렌더가 500이 된다(Phase 22 BUG-01).
 */
const OWNED_PATH = '/library/owned';

export const OWNED_FILTER_OPTIONS: ReadonlyArray<{ value: OwnedFilter; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'owned', label: '소장중' },
];

/** 기본값(all)은 URL에서 생략하고 page는 항상 제거한다. */
export function buildOwnedFilterHref(own: OwnedFilter): string {
  return own === 'owned' ? `${OWNED_PATH}?own=owned` : OWNED_PATH;
}

/** 더보기 href: 필터를 유지하고 누적 page를 둔다. */
export function buildOwnedLoadMoreHref(own: OwnedFilter, page: number): string {
  const params = new URLSearchParams();
  if (own === 'owned') params.set('own', 'owned');
  params.set('page', String(page));
  return `${OWNED_PATH}?${params.toString()}`;
}

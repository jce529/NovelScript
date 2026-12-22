/**
 * 알림 구독 탭 URL 빌더(서버·클라이언트 공용, library-owned-href와 같은 이유로 분리).
 * 2026-12-22 사용자 결정: 작품 알림과 작가 알림을 한 화면에 쌓지 않고 `작품`/`작가` 칩으로 나눈다.
 */
const SUBSCRIPTIONS_PATH = '/library/subscriptions';

export type SubscriptionKind = 'work' | 'author';

export const SUBSCRIPTION_KIND_OPTIONS: ReadonlyArray<{ value: SubscriptionKind; label: string }> = [
  { value: 'work', label: '작품' },
  { value: 'author', label: '작가' },
];

/** 알 수 없는 값은 기본값 `work`로 본다. */
export function normalizeSubscriptionKind(value: string | null | undefined): SubscriptionKind {
  return value === 'author' ? 'author' : 'work';
}

/** 칩 전환 href: 기본값(work)은 생략하고 누적 page는 버린다. */
export function buildSubscriptionKindHref(kind: SubscriptionKind): string {
  return kind === 'author' ? `${SUBSCRIPTIONS_PATH}?kind=author` : SUBSCRIPTIONS_PATH;
}

/** 더보기 href: 보고 있는 칩을 유지하고 그 칩의 누적 page만 둔다. */
export function buildSubscriptionsLoadMoreHref(kind: SubscriptionKind, page: number): string {
  const params = new URLSearchParams();
  if (kind === 'author') params.set('kind', 'author');
  if (page > 1) params.set(kind === 'author' ? 'authorPage' : 'workPage', String(page));
  const qs = params.toString();
  return qs ? `${SUBSCRIPTIONS_PATH}?${qs}` : SUBSCRIPTIONS_PATH;
}

/**
 * 30-07 (HUB-03, D-04): Phase 30/31/32 교차 경로와 활성 플래그의 유일한 단일 정의(single source).
 *
 * 계약(이름 고정 — Phase 31/32가 import한다):
 *  - `DASHBOARD_ROUTES.economy`  → `/studio/economy`    (Phase 31 경제 관리 상세. 30 대시보드 `상세 보기`)
 *  - `DASHBOARD_ROUTES.earnings` → `/studio/earnings`   (Phase 31 정산·수익 내역. 30 대시보드 `정산·수익 내역 보기`)
 *  - `DASHBOARD_ROUTES.writerAi` → `/settings/writer/ai` (Phase 32 설정 허브 작가 AI 키. 30 대시보드 BYOK 버튼)
 *  - `resolveDashboardLink(entry)` → `{ kind: 'link', href }` | `{ kind: 'disabled' }`
 *
 * 소비자:
 *  - Phase 30: `components/studio/dashboard-economy.tsx`(경제 관리·크레딧 aside).
 *  - Phase 31: 31-04 `account-panel` 메뉴 항목과 economy/earnings 화면. 해당 화면을 만들 때 여기의
 *    `economy`·`earnings` 플래그를 true로 바꾼다.
 *  - Phase 32: 설정 허브의 지갑·설정 링크. 이 모듈을 import하고 `writerAi` 화면을 만들 때 `writerAi`
 *    플래그를 true로 바꾼다.
 *  이 경로들을 다른 곳에 다시 정의하지 않는다. 화면이 생기면 플래그만 전환하면 컴포넌트 변경 없이 링크가 된다.
 *
 * 가드: `tests/studio/dashboard-routes.test.ts`는 각 플래그가 route 파일
 * (`app/studio/economy/page.tsx`, `app/studio/earnings/page.tsx`, `app/settings/writer/ai/page.tsx`)의
 * 존재(`existsSync`)와 일치하는지 검사한다. 31/32가 route를 추가하고 플래그를 바꾸지 않으면 일부러 실패한다.
 *
 * BYOK 버튼은 `resolveByokLink()`를 쓴다. Phase 30은 Phase 32 전까지 기존 키 관리 화면으로 보내는
 * 임시 폴백을 두었으나(2026-12-15 사용자 결정), 32-07이 허브 화면을 만들고 `writerAi`를 켜면서 폴백을
 * 없앴다. 이제 BYOK 버튼은 항상 `writerAi.href`(허브 AI 키 화면)로 간다. 옛 주소는 리다이렉트만 한다.
 *
 * `href`는 리터럴 타입으로 유지한다(32-09: `lib/ai/chat-request.ts`의 `settingsHref` 리터럴 타입이
 * `DASHBOARD_ROUTES.writerAi.href`를 쓴다). `enabled`는 boolean으로 둔다(테스트가 플래그를 바꿔 렌더한다).
 * 비활성 항목은 링크를 만들지 않는다(T-30-11): 화면은 `aria-disabled="true"` span + `준비 중` 칩으로 그린다.
 */

export type DashboardRouteEntry<H extends string = string> = { readonly href: H; readonly enabled: boolean };

export type DashboardRouteKey = 'economy' | 'earnings' | 'writerAi';

export const DASHBOARD_ROUTES: {
  readonly economy: DashboardRouteEntry<'/studio/economy'>;
  readonly earnings: DashboardRouteEntry<'/studio/earnings'>;
  readonly writerAi: DashboardRouteEntry<'/settings/writer/ai'>;
} = {
  /** Phase 31 경제 관리 상세. route: app/studio/economy/page.tsx (31-02에서 생성, 2026-12-16). */
  economy: { href: '/studio/economy', enabled: true },
  /** Phase 31 정산·수익 내역. route: app/studio/earnings/page.tsx (31-03에서 생성, 2026-12-16). */
  earnings: { href: '/studio/earnings', enabled: true },
  /** Phase 32 설정 허브 작가 AI 키(BYOK). route: app/settings/writer/ai/page.tsx (32-07에서 생성, 2026-12-16). */
  writerAi: { href: '/settings/writer/ai', enabled: true },
};

export type ResolvedDashboardLink = { kind: 'link'; href: string } | { kind: 'disabled' };

/** 활성 항목은 href 링크, 비활성 항목은 href 없는 disabled 표시(앵커를 만들지 않는다). */
export function resolveDashboardLink(entry: DashboardRouteEntry): ResolvedDashboardLink {
  return entry.enabled ? { kind: 'link', href: entry.href } : { kind: 'disabled' };
}

/** BYOK 버튼 목적지. 허브 AI 키 화면(`writerAi.href`)으로 가는 항상 활성 링크다(32-07에서 폴백 제거). */
export function resolveByokLink(
  writerAi: DashboardRouteEntry = DASHBOARD_ROUTES.writerAi,
): { kind: 'link'; href: string } {
  return { kind: 'link', href: writerAi.href };
}

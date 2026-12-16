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
 * BYOK 버튼은 `resolveByokLink()`를 쓴다(2026-12-15 사용자 결정): `writerAi`가 켜져 있으면 허브
 * `/settings/writer/ai`, 꺼져 있는 동안(Phase 32 전)은 기존 키 관리 화면 `BYOK_LEGACY_HREF`
 * (`/studio/settings/ai-providers`)로 항상 활성 링크를 준다. Phase 32는 `writerAi` 플래그만 켜면 된다.
 * 비활성 항목은 링크를 만들지 않는다(T-30-11): 화면은 `aria-disabled="true"` span + `준비 중` 칩으로 그린다.
 */

export type DashboardRouteEntry = { readonly href: string; readonly enabled: boolean };

export type DashboardRouteKey = 'economy' | 'earnings' | 'writerAi';

export const DASHBOARD_ROUTES: { readonly [K in DashboardRouteKey]: DashboardRouteEntry } = {
  /** Phase 31 경제 관리 상세. route: app/studio/economy/page.tsx (31-02에서 생성, 2026-12-16). */
  economy: { href: '/studio/economy', enabled: true },
  /** Phase 31 정산·수익 내역. route: app/studio/earnings/page.tsx (31-03에서 생성, 2026-12-16). */
  earnings: { href: '/studio/earnings', enabled: true },
  /** Phase 32 설정 허브 작가 AI 키(BYOK). route: app/settings/writer/ai/page.tsx (2026-12-15 기준 없음). */
  writerAi: { href: '/settings/writer/ai', enabled: false },
};

export type ResolvedDashboardLink = { kind: 'link'; href: string } | { kind: 'disabled' };

/** 활성 항목은 href 링크, 비활성 항목은 href 없는 disabled 표시(앵커를 만들지 않는다). */
export function resolveDashboardLink(entry: DashboardRouteEntry): ResolvedDashboardLink {
  return entry.enabled ? { kind: 'link', href: entry.href } : { kind: 'disabled' };
}

/**
 * Phase 32 전까지의 BYOK 키 관리 화면(기존 경로, 2026-12-15 사용자 결정으로 유지).
 * `DASHBOARD_ROUTES`의 항목이 아니다 — 폴백 전용이다.
 */
export const BYOK_LEGACY_HREF = '/studio/settings/ai-providers';

/** BYOK 버튼 목적지. `writerAi`가 켜져 있으면 허브, 아니면 기존 화면. 항상 활성 링크다. */
export function resolveByokLink(
  writerAi: DashboardRouteEntry = DASHBOARD_ROUTES.writerAi,
): { kind: 'link'; href: string } {
  return { kind: 'link', href: writerAi.enabled ? writerAi.href : BYOK_LEGACY_HREF };
}

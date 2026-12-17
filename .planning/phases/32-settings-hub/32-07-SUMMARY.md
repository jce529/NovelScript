---
phase: 32-settings-hub
plan: "07"
subsystem: settings
tags: [settings, byok, mcp, redirect]
requires: [32-02, 30-07-dashboard-routes]
provides: ["/settings/writer/ai", "/settings/writer/ai/connectors", "writerAi.enabled = true"]
affects: [app/studio/settings, lib/studio/dashboard-routes.ts]
key-files:
  created:
    - app/settings/writer/ai/page.tsx
    - app/settings/writer/ai/connectors/page.tsx
    - tests/settings/ai-redirects.test.ts
  modified:
    - app/studio/settings/ai-providers/page.tsx
    - app/studio/settings/ai-providers/actions.ts
    - app/studio/settings/mcp-connections/page.tsx
    - app/studio/settings/mcp-connections/actions.ts
    - lib/studio/dashboard-routes.ts
    - components/studio/dashboard-economy.tsx
    - tests/ai/byok-settings-ui.test.ts
    - tests/ai/byok-settings-actions.test.ts
    - tests/ai/narrow-width-controls.test.ts
    - tests/mcp/connections.test.ts
    - tests/studio/dashboard-routes.test.ts
    - tests/studio/dashboard-economy.test.ts
requirements-completed: [HUB-07]
---

# Phase 32 Plan 07: AI 키·커넥터 허브 이동 Summary

## 구현

- `/settings/writer/ai`: 기존 ai-providers 본문(데이터 로드, 기본 모델 select, `ByokKeyCards`, 사용량)을 옮겼다. 컴포넌트·action은 기존 폴더에서 import해 기능·문구 유지. 자체 `main`·`h1` 제거, 화면 제목 h2(`AI 제공자 설정`), 섹션 h2·카드 h3. `AI 커넥터 관리` 링크는 `${writerAi.href}/connectors`.
- `/settings/writer/ai/connectors`: 기존 연결 조회 + `ConnectionCards`.
- 옛 `/studio/settings/ai-providers` → `/settings/writer/ai`(`saved`·`error`만 보존), `/studio/settings/mcp-connections` → `/settings/writer/ai/connectors`(쿼리 보존). 역할 가드는 writer 레이아웃.
- action `settingsPath`(revalidate·redirect)를 `DASHBOARD_ROUTES.writerAi.href`와 그 `/connectors`로.
- `lib/studio/dashboard-routes.ts`: `writerAi.enabled = true`. 항목 타입을 `DashboardRouteEntry<'/settings/writer/ai'>`처럼 href 리터럴로(32-09가 의존), `enabled`는 boolean 유지. Phase 30 임시 폴백 `BYOK_LEGACY_HREF` 제거 — `resolveByokLink`는 항상 허브 AI 키 화면(인계 노트 `phase30-byok-link-2026-12-15.md`).

## 검증

- unit: byok-settings-ui·byok-settings-actions·narrow-width-controls·dashboard-routes·dashboard-economy·mcp connections 63 passed, `tests/settings/ai-redirects.test.ts` 3 passed. tsc·eslint 통과.

## Deviations from Plan

1. **[추가] Phase 30 테스트·컴포넌트 주석 갱신** — `tests/studio/dashboard-economy.test.ts`(writerAi 꺼져도 BYOK는 허브로), `components/studio/dashboard-economy.tsx` 주석. 폴백 제거에 따른 것.
2. **[추가] `tests/settings/ai-redirects.test.ts`** — 옛 주소 리다이렉트·쿼리 보존 검사.
3. 섹션 제목은 h2로 두었다(카드 h3과 단계가 겹치지 않게). 화면 제목 h2 + 섹션 h2.

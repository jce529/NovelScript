---
phase: 32-settings-hub
plan: "08"
subsystem: settings
tags: [settings, account, links, redirect]
requires: [32-03, 32-07]
provides: ["계정 진입 링크 /settings·/settings/account", "옛 /account 리터럴 감사 테스트"]
affects: [components/layout/account-panel.tsx, components/reader/comment-panel.tsx, lib/reader/navigation.ts]
key-files:
  created:
    - tests/settings/settings-links.test.ts
  modified:
    - components/layout/account-panel.tsx
    - components/reader/comment-panel.tsx
    - app/write/start/actions.ts
    - app/auth/complete-email/actions.ts
    - lib/reader/navigation.ts
    - tests/reader/comment-panel.test.ts
    - tests/reader/navigation.test.ts
    - tests/reader/reader-header.test.ts
requirements-completed: [HUB-07]
---

# Phase 32 Plan 08: 계정 진입 경로 교체 Summary

## 구현

- 계정 패널 톱니(`계정 설정`) → `/settings`. Phase 30 `DashboardMenuItem`, Phase 31 `EconomyMenuItems`(경제 관리·정산·수익)와 `b776763` 팝오버 닫힘 처리는 그대로.
- 댓글 `본인 확인하기` → `/settings/account`. 작가 전환(`app/write/start/actions.ts`)·이메일 완료(`app/auth/complete-email/actions.ts`) 복귀 → `/settings/account`.
- `COMPACT_PREFIXES`의 `/account`를 `/settings`로 교체.
- Phase 25 미병합: `IdentityVerificationSection`·`LinkResultToast`·발행 `next` 생성 지점 없음. `app/auth/callback/route.ts`에도 `/account` 복귀가 없어 수정하지 않았다(계획 03의 상태 전용 표시 유지). Phase 25가 들어오면 그 복귀 경로를 `/settings/account`로 맞춰야 한다.
- 감사에 걸리던 주석(`lib/settings/viewer.ts`, `lib/settings/account-info.ts`, 32-07이 만든 AI 화면 두 개의 옛 AI 경로 주석)을 경로 표기 없이 고쳤다.

## 검증

- unit: settings-links 5, reader comment-panel·navigation·reader-header, studio account-economy-menu·dashboard-entry, reader header-topup 포함 69 passed.
- 감사 `rg -n -P '(?<![\w/@.-])/account(?![\w/-])' app components lib -g '!app/account/page.tsx'` → 결과 없음. 같은 감사를 `tests/settings/settings-links.test.ts`가 회귀 검사로 돌린다.
- eslint 통과.

## Deviations from Plan

1. `app/auth/callback/route.ts`는 바꿀 곳이 없어 수정하지 않았다(Phase 25 미병합).
2. **[추가]** 감사 정규식에 걸리는 주석 4곳 정리(기능 변화 없음).

---
phase: 32-settings-hub
plan: "02"
subsystem: settings
tags: [settings, layout, navigation, auth-guard]
requires: []
provides: ["/settings 셸·메뉴", "getSettingsViewer / getWriterSettingsViewer", "작가 전용 단일 가드"]
affects: [app/settings]
key-files:
  created:
    - app/settings/layout.tsx
    - app/settings/page.tsx
    - app/settings/writer/layout.tsx
    - components/settings/settings-nav.tsx
    - components/settings/settings-menu.ts
    - lib/settings/viewer.ts
    - tests/settings/settings-shell.test.ts
requirements-completed: [HUB-07]
---

# Phase 32 Plan 02: 설정 허브 셸·메뉴·작가 가드 Summary

## 구현

- `lib/settings/viewer.ts`: `getSettingsViewer()`(React `cache`) — getUser → `profiles(role, deleted_at)` → `isAccountActive`. 세션 없음 `/login`, 탈퇴 계정 signOut 후 `/login`. `getWriterSettingsViewer()`는 독자를 `/settings/account`로. 셸·작가 레이아웃·각 페이지가 같은 함수를 쓴다(역할 가드 복제 없음).
- `components/settings/settings-menu.ts`: `{group,label,chip,href,icon,roles}` 배열(계정 2·작가 4), `visibleSettingsMenu(role)`, `activeSettingsHref(path)`(가장 긴 접두 일치 — `/settings/writer/ai/connectors`는 `AI 커넥터`만 현재).
- `components/settings/settings-nav.tsx`(client): 데스크톱 240px 좌 메뉴(그룹 소제목, 현재 항목 `aria-current=page` + `bg-primary/10` + 좌측 2px 바), 모바일 sticky(top 56px) 가로 칩(44px, 현재 칩 primary 채움·마운트 시 중앙 스크롤, 그룹명 sr-only, 오른쪽 페이드). 메뉴 이동 뒤 본문 첫 h2로 포커스·맨 위 스크롤.
- `app/settings/layout.tsx`: SiteHeader 한 번, h1 `설정` 하나, `max-w-5xl`, 본문 `main[data-settings-main]` 최대 672px.
- `app/settings/page.tsx` → `/settings/account`. `app/settings/writer/layout.tsx` 한 곳에서 작가 검사.

## 검증

- `tests/settings/settings-shell.test.ts` 13 passed(메뉴 계약, 독자 DOM에 작가 그룹 없음, 작가 6항목·칩 라벨, aria-current 2곳(좌 메뉴·칩), 44px·포커스 링, 비로그인·탈퇴 계정 `/login`, h1 하나, `/settings` 리다이렉트, 독자 작가 URL 4개 → `/settings/account`).
- tsc·eslint 통과. 360px 오버플로·칩 스크롤·키보드 포커스는 32-10 브라우저에서.

## Deviations from Plan

1. **[추가] `components/settings/settings-menu.ts`·`lib/settings/viewer.ts`** — 서버 레이아웃이 `'use client'` 파일의 상수를 값으로 쓸 수 없어 메뉴 배열을 분리했고, 세션 검사를 공유 함수로 뺐다.

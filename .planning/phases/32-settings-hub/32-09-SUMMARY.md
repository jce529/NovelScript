---
phase: 32-settings-hub
plan: "09"
subsystem: settings
tags: [settings, byok, mcp, links]
requires: [32-03, 32-07]
provides: ["AI 키·커넥터 진입 링크를 writerAi 기반으로", "AI_CONNECTORS_HREF", "구 AI 설정 링크 회귀 검사"]
affects: [components/ai, components/proposals, lib/ai/chat-request.ts, app/studio/[workId]/chapters/[chapterId]/ai-panel]
key-files:
  created:
    - tests/settings/ai-links.test.ts
  modified:
    - components/ai/model-picker.tsx
    - components/proposals/refine-model.ts
    - components/proposals/inbox.tsx
    - components/proposals/proposal-queue.tsx
    - app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanel.tsx
    - app/studio/[workId]/chapters/[chapterId]/ai-panel/AiPanelNotice.tsx
    - app/studio/[workId]/chapters/[chapterId]/ai-panel/DefaultFallbackNotice.tsx
    - lib/ai/chat-request.ts
requirements-completed: [HUB-07]
---

# Phase 32 Plan 09: AI·커넥터 링크 교체 Summary

구현은 agy `gemini-4-neon-medium`(accept-edits, 셸 금지), 검증은 Claude(테스트·tsc·감사 직접 실행 + sonnet 리뷰 "NO ISSUES").

## 구현

- `KEY_MANAGEMENT_HREF`, `AI_PROVIDER_SETTINGS_HREF`, AI 패널(`AiPanel`·`AiPanelNotice`·`DefaultFallbackNotice`) 링크, `chat-request.ts`의 `settingsHref`(타입 `typeof DASHBOARD_ROUTES.writerAi.href`)를 모두 `DASHBOARD_ROUTES.writerAi.href`로.
- 커넥터 링크는 `components/proposals/refine-model.ts`의 `AI_CONNECTORS_HREF = \`${writerAi.href}/connectors\` as const`를 인박스·큐가 공유.
- `lib/studio/dashboard-routes.ts`는 읽기만(수정 없음).

## 검증

- unit 7파일 196 passed(ai-panel-model, ai-panel-notice, chat-request-lifecycle, model-picker, proposals refine·review-ui, settings ai-links).
- `npx tsc --noEmit` 통과, eslint 통과.
- 감사 `rg -n -P '(?<![\w@])/studio/settings/(ai-providers|mcp-connections)' app components lib`(옛 리다이렉트 페이지 두 개 제외) → 결과 없음. 32-07이 만든 허브 AI 화면 주석의 옛 경로 표기는 32-08 커밋에서 정리.

## Deviations from Plan

1. **[추가]** 커넥터 경로 상수 `AI_CONNECTORS_HREF`를 `refine-model.ts`에 export해 두 컴포넌트가 공유(하드코딩 중복 방지).

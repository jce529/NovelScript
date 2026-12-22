---
id: BUG-08
title: 모바일에서 이미 열린 문서를 트리에서 누르면 집필 탭으로 돌아오지 않음 + 트리 id 중복
status: fixed-pending-complete
severity: low
found: 2026-12-22
found_during: Phase 16 16-03 통합 확인 (16-UAT 8번)
origin_phase: 16 (커밋 21c6e39, e402e62) / id 중복은 17-07 (b546f17)
files:
  - components/studio/workspace/mobile-pane-state.ts
  - components/studio/workspace/StudioPane.tsx
  - components/studio/sidebar-groups.tsx
  - tests/studio/mobile-pane-state.test.ts
---

# BUG-08: 같은 문서 다시 누르기

## 증상
- 1024px 미만의 `설정집·회차` 탭에서 지금 열려 있는 문서를 누르면 아무 변화가 없다. 다른 문서는 집필 탭으로 정상 이동한다.
- 작품 트리가 데스크톱용·모바일용으로 두 번 그려져 `sidebar-group-*` id 6개가 중복된다. 모바일 접기 버튼의 `aria-controls`가 숨은 쪽을 가리킨다.

## 재현
375px에서 `/studio/{workId}/kb/{nodeId}` → `설정집·회차` 탭 → 같은 문서 클릭 → 트리 탭에 그대로 머문다.

## 기대 / 실제
- 기대(16-03 확인 기준 2): 집필 탭으로 돌아온다. / 실제: 트리 탭 유지.

## 원인
- Next `Link`는 클라이언트 이동을 하려고 클릭 이벤트에 `preventDefault()`를 호출한다. 그 뒤 버블링된 이벤트를 `StudioPane`이 받을 때는 `defaultPrevented`가 항상 true라서 `isSameDocumentActivation`이 바로 false를 돌려준다. 단위 테스트는 `defaultPrevented: false`를 직접 넣어 통과했다.
- `SidebarGroup`의 `contentId`가 고정 문자열이다.

## 수정 방향
- `StudioPane`에서 캡처 단계(`onClickCapture`)로 판정한다. 메뉴·수정 키·새 탭 제외 규칙은 유지한다.
- `contentId`를 `useId()` 기반으로 바꾼다.

## 검증
- 실제 `Link`처럼 `preventDefault`를 호출하는 자식으로 회귀 테스트.
- 브라우저 375px: 같은 문서 → 집필, 다른 문서 → 집필, 문서 메뉴(연필·휴지통·…) 클릭은 탭 유지, 중복 id 0개.

## 적용한 수정 (2026-12-22, 2fdf844)
- 판정은 버블 단계에 두고, 취소 여부만 캡처 단계에서 기록한다. 판정 전체를 캡처로 옮기면 길게 누르기 메뉴가 막는 클릭까지 탭을 바꾸게 되어 방향을 바꿨다.
- `contentId`는 `useId()`.
- 브라우저 확인(375px): 같은 문서 → 집필, 다른 문서 → 집필, 행 메뉴 열기 → 탭 유지. 중복 id 0개(1100px).

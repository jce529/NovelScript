---
id: BUG-09
title: 모바일에서 폴더의 문서·폴더 추가 버튼을 열 수 없고, 꾹 눌러 끌어 옮기기가 안 됨
status: fixed-pending-device-check
severity: medium
found: 2026-12-24
found_during: Phase 20 휴대폰 확인(사용자, Android Chrome)
origin_phase: 17 (17-07 사이드바 트리 이동·행 버튼)
files:
  - components/studio/kb-tree.tsx
  - components/studio/kb-node-menu.tsx
  - components/studio/tree-dnd.tsx
  - components/studio/use-touch-ui.ts
  - lib/kb/kb-node-menu-controller.ts
---

# BUG-09: 모바일 폴더 추가 메뉴와 끌어 옮기기

## 증상
- 모바일에서 기본 폴더(인물·장소 등)에 자물쇠만 보이고, 문서·폴더 추가 버튼을 열 방법이 없다.
- 트리 항목을 꾹 누르면 들리지 않고 메뉴가 열린다.

## 원인
- 행 버튼은 마우스를 올리거나 활성 행일 때만 보인다. 폴더는 활성 행이 되지 않고, 잠긴 폴더는 행 메뉴 항목도 없었다.
- 터치 드래그는 17-07에서 길게 누르기 메뉴와 충돌하지 않도록 일부러 꺼 두었다.

## 수정 방향 (2026-12-24 사용자 확정)
- lg 미만 또는 hover가 없는 기기: 폴더 행에 자물쇠 대신 `…`가 항상 보인다. 기본 폴더는 문서 추가·폴더 추가, 직접 만든 폴더는 이동…·이름 바꾸기·삭제도 준다. 회차 폴더는 새 회차 만들기·폴더 추가.
- 꾹 누르고(500ms) 끌면 이동, 제자리에서 떼면 메뉴, 누르자마자 밀면 스크롤.
- 데스크톱 화면과 기본 폴더의 이름 변경·이동·삭제 제한은 그대로다.

## 검증
- 단위 테스트: `tests/kb/kb-node-menu.test.ts`, `tests/studio/tree-move-ui.test.ts`. 전체 단위 4,713건, 타입, 린트 통과.
- 브라우저(373×748, 합성 터치 이벤트): 폴더 메뉴, 제자리 떼기 → 메뉴, 다른 카테고리로 끌기 → 이유 안내, 밀기 → 반응 없음, 문서 추가 창 열림.
- 남은 확인: 실기기에서 실제로 폴더를 옮기는 동작.

---
id: 02-06
title: 회차 목록·연표 드래그 손잡이의 hydration 경고 수정
fixed: 2026-12-23
files:
  - components/studio/chapter-list.tsx
  - components/world-tree/era-board.tsx
  - tests/studio/dnd-hydration-id.test.ts
---

# 02-06: 회차 목록·연표 드래그 손잡이의 hydration 경고 수정

원본: Phase 02 BUG-06 (2026-12-23 발견)

## 증상
회차 목록을 열면 드래그 손잡이의 `aria-describedby`가 서버와 브라우저에서 다르다는 hydration 경고가 나왔다. 손잡이가 없는 id를 가리켜 스크린리더의 드래그 안내도 끊겼다.

## 원인
`DndContext`에 `id`가 없으면 dnd-kit이 전역 카운터로 `DndDescribedBy-N`을 만든다. 서버의 카운터는 요청마다 커지고 브라우저는 0부터 센다.

## 수정
`ChapterList`와 `EraBoard`의 `DndContext`에 `useId()` 값을 `id`로 넘겼다(`tree-dnd.tsx`와 같은 방식). `PlacementTree`는 서버에서 그려지지 않아 그대로 뒀다.

## 검증
- 회귀 테스트: 수정 전 2건 실패, 수정 후 3건 통과.
- 실제 회차 목록(로그인, 2026-12-23): 여러 번 새로 열어도 경고 없음, 손잡이 2개 모두 실제 안내문을 가리킴. 키보드(스페이스·화살표)로 순서를 바꾸면 DB에 저장되고, 다시 되돌아온다. 사용자 확인 완료.
- 연표 편집 화면은 임시 페이지에서만 확인했다(경고 없음, 마우스 드래그 정상).

## 커밋
`ba9b481`

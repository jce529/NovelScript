---
id: BUG-06
title: 회차 목록 드래그 손잡이의 aria-describedby가 서버와 브라우저에서 달라 hydration 경고 발생
status: open
severity: low
found: 2026-12-23
found_during: 총괄 세션의 스튜디오 화면 점검 (`/studio/[workId]/chapters`)
origin_phase: 02 (2986f12 feat(02-06) — 회차 목록 드래그 정렬). 같은 원인이 Phase 18 연표 편집(2f5be50 feat(18-08))에도 있음
files:
  - components/studio/chapter-list.tsx
  - components/world-tree/era-board.tsx
  - tests/studio/dnd-hydration-id.test.ts
---

# BUG-06: 회차 목록 드래그 손잡이의 aria-describedby가 서버와 브라우저에서 달라 hydration 경고 발생

## 증상

회차 목록 화면을 열면 콘솔에 서버 HTML과 클라이언트 속성이 다르다는 React hydration 경고가 나온다. 다른 속성은 드래그 손잡이의 `aria-describedby`다.

## 재현

1. 서버를 켠 뒤 `/studio/[workId]/chapters`를 두 번 이상 새로고침한다.
2. 단위 테스트: 같은 컴포넌트를 연속으로 두 번 `renderToString`하면 `DndDescribedBy-N`의 N이 달라진다(`tests/studio/dnd-hydration-id.test.ts`, 수정 전 `ChapterList`·`EraBoard` 실패).

## 기대 / 실제

- 기대: 서버가 보낸 값과 브라우저의 첫 렌더 값이 같다.
- 실제: 서버는 요청을 처리할수록 번호가 커지고, 브라우저는 새로고침마다 0부터 센다. React는 다른 속성을 고치지 않으므로, 손잡이가 실제 안내문 요소(`DndDescribedBy-0` 등)와 다른 id를 가리켜 스크린리더의 드래그 안내도 끊길 수 있다.

## 원인

- `DndContext`에 `id`를 주지 않으면 `@dnd-kit/core`가 `useUniqueId("DndDescribedBy", id)`로 값을 만든다.
- `@dnd-kit/utilities`의 `useUniqueId`는 모듈 전역 카운터(`ids[prefix]`)를 올려 `DndDescribedBy-N`을 만든다. `id`가 있으면 그 값을 그대로 쓴다.
- 서버 프로세스의 카운터는 요청 사이에 초기화되지 않아 브라우저의 카운터와 어긋난다.

`DndContext`를 쓰는 곳별 판정:

| 파일 | `id` | 서버 렌더 | 판정 |
|---|---|---|---|
| `components/studio/chapter-list.tsx` | 없음 | 됨 | 수정 대상 |
| `components/world-tree/era-board.tsx` | 없음 | 됨 | 수정 대상(같은 원인) |
| `components/studio/tree-dnd.tsx` | `useId()` | 됨 | 이미 정상 |
| `ai-panel/PlacementTree.tsx` | 없음 | 안 됨 — 업로드 대화상자에서 트리를 불러온 뒤에만 그림 | hydration 대상이 아니라 그대로 둠 |

## 수정 방향

- `ChapterList`와 `EraBoard`의 `DndContext`에 React `useId()` 값을 `id`로 준다. `tree-dnd.tsx`와 같은 방식이다.
- `suppressHydrationWarning`은 쓰지 않는다. 센서·충돌 판정·이동 처리 코드는 바꾸지 않는다.

## 검증

- 회귀 테스트 `tests/studio/dnd-hydration-id.test.ts`가 수정 전 실패, 수정 후 통과.
- 기존 드래그 관련 단위 테스트, 타입 검사, eslint 통과.
- 실제 브라우저에서 서버 HTML에 `hydrateRoot`를 했을 때 경고가 없고 드래그 정렬이 그대로 되는지 확인.

## 적용 내용 (2026-12-23)

- `chapter-list.tsx`, `era-board.tsx`: `useId()` 값을 `DndContext`의 `id`로 전달. 다른 동작은 바꾸지 않았다.
- `tests/studio/dnd-hydration-id.test.ts` 추가: `ChapterList`·`EraBoard`·`TreeDndProvider`를 연속으로 두 번 서버 렌더해 `aria-describedby`가 같은지 확인한다.

## 확인 결과 (2026-12-23)

- 회귀 테스트: 수정 전 2건 실패(`ChapterList`, `EraBoard`) / 1건 통과(`TreeDndProvider`), 수정 후 3건 통과.
- 단위 테스트 `tests/studio`, `tests/world-tree`, 업로드 대화상자·배치 2개 파일: 53개 파일 863건 통과.
- eslint `--max-warnings=0` 통과(바꾼 파일 3개). 타입 검사는 바꾼 파일에 오류 없음. 이 워크트리에는 Next가 생성하는 타입이 없어 `app/layout.tsx`의 `LayoutProps` 오류 1건이 남는다(이번 변경과 무관).
- 실제 브라우저(Next 없이 두 컴포넌트를 서버 렌더 후 `hydrateRoot`한 임시 페이지, 커밋하지 않음):
  - 수정 전: 같은 hydration 경고 재현(서버 `DndDescribedBy-6`, 브라우저 `DndDescribedBy-0`). 손잡이 5개 모두 존재하지 않는 id를 가리켰다.
  - 수정 후: 경고 없음. 손잡이 5개 모두 실제 안내문 요소를 가리킨다.
  - 마우스 드래그: 회차 순서 변경과 `reorderChaptersAction` 호출 인자, 연표 구간 안 작품 순서 변경이 정상.
- 확인하지 못한 것: 로그인이 필요한 실제 `/studio/[workId]/chapters`와 연표 편집 화면, 키보드 드래그.

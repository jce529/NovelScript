---
id: BUG-02
title: 반영·거절·되돌리기 직후 헤더·사이드바 대기 배지가 갱신되지 않음
status: open
severity: medium
found: 2026-11-13
found_during: 14-09 Task 2 수동 인수, 관찰 2
origin_phase: 14 (14-06 서버 액션 래퍼, 14-11 헤더 `AI 검토 대기` 배지)
files:
  - app/studio/[workId]/review/[proposalId]/actions.ts
  - components/proposals/proposal-detail.tsx
---

# BUG-02: 반영 직후 대기 배지 미갱신

## 증상
초안을 반영하면 완료 화면은 뜨지만 스튜디오 헤더 `AI 검토 대기` 배지와 작품 사이드바 `리뷰 큐` 배지가 이전 값(4)에 머문다. 다른 화면으로 이동해야 3으로 바뀐다.

## 재현
대기 4건 상태에서 초안 상세 → 반영 → 완료 화면에서 헤더·사이드바 숫자 확인.

## 기대 / 실제
- 기대: 결정 직후 두 배지가 바로 줄어든다.
- 실제: 이동 전까지 그대로.

## 원인
`actions.ts`의 `revalidateWork`가 `revalidatePath(`/studio/${workId}`, 'layout')`만 부른다.
- 헤더 배지는 상위 `app/studio/layout.tsx`에 있어 이 경로 무효화 범위 밖이다.
- Next 16 문서상 실제 경로(literal)에는 `type`을 붙이지 않는다(`revalidatePath.md`). 작품 레이아웃도 지금 화면에서 다시 그려지지 않았다.
- 클라이언트(`proposal-detail.tsx`)는 성공 때 `router.refresh()`를 부르지 않는다(상세를 고정하려는 의도).

## 수정 방향
- 서버 액션 성공 경로(수락·거절·되돌리기)에서 `next/cache`의 `refresh()`를 불러 현재 화면의 클라이언트 라우터를 새로 고친다(Next 16 `refresh.md`: Server Action 전용). 기존 `revalidatePath`는 유지하되 `/studio` 레이아웃도 무효화 대상에 넣는다.
- 새로 고친 뒤 서버가 주는 `view`가 바뀌어도 완료 화면은 클라이언트의 `outcome` 상태로 고정돼 있는지 확인한다(덩어리·라벨이 바뀌어 보이면 안 된다).

## 적용 내용 (2026-12-13, bug-execute)
- `app/studio/[workId]/review/[proposalId]/actions.ts` `revalidateWork`: 기존 `revalidatePath('/studio/{id}', 'layout')`에 `revalidatePath('/studio', 'layout')`와 `refresh()`(next/cache, Server Action 전용)를 더했다. 수락·거절·되돌리기 성공 때만 호출하고, stale·confirm_required·오류 때는 호출하지 않는다.
- 새로 고친 뒤에도 상세 화면은 `outcome.snapshot`(수락·되돌리기)이나 서버의 새 상태(거절)로 그려지고, `key={detail.id}`가 그대로라 상태가 초기화되지 않는다.
- 테스트(`tests/proposals/review-ui.test.ts`): 수락·거절·되돌리기 성공 때 `/studio` 무효화와 `refresh` 1회, stale 때 미호출.

## 검증
- 단위: 액션 테스트에서 성공 시 `refresh`·`revalidatePath` 호출, 실패 시 미호출.
- 수동: 반영·거절·되돌리기 직후 헤더·사이드바 배지 숫자(14-09 재판정 5.2·5.15).

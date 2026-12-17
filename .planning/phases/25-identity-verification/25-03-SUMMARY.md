---
phase: 25-identity-verification
plan: "03"
subsystem: studio
tags: [studio, publish, paid, verification]
requires: [25-01]
provides: ["publishChapterAction 서버 사전 차단", "derivePublishToolbar", "PaidLockNotice"]
affects: [app/studio/[workId]/chapters/[chapterId], lib/chapters/actions, lib/studio]
key-files:
  created:
    - lib/studio/derive-publish-toolbar.ts
    - components/account/PaidLockNotice.tsx
    - tests/studio/paid-publish-lock.test.ts
  modified:
    - app/studio/[workId]/chapters/[chapterId]/actions.ts
    - app/studio/[workId]/chapters/[chapterId]/page.tsx
    - lib/chapters/actions.ts
    - tests/chapters/publish-verification.test.ts
requirements-completed: [AUTH-11]
commits: [1f2462c]
---

# Phase 25 Plan 03: 유료 발행 잠금 Summary

## 구현

- `getChapterAction`이 같은 `getUser()`로 `isVerified`를 돌려준다.
- `publishChapterAction`: `priceTier !== null`이고 미확인이면 행을 건드리기 전에 `{ ok:false, error, verificationRequired:true }`(0051 미적용 공유 DB에서도 차단, T-25-07). 무료는 통과. `publishChapter`의 0051 트리거 오류 매핑도 같은 신호.
- `VERIFICATION_REQUIRED_PAID_MESSAGE`: `카카오·구글 계정을 연결해 본인 확인을 마친 계정만 유료 회차를 발행할 수 있어요. 무료로 발행하거나 본인 확인 후 다시 시도해 주세요.`(번호 인증 제거).
- `derivePublishToolbar({ isVerified, savedPriceTier, isPaid })` → `{ paidDisabled, showPriceSelect, priceSelectDisabled, publishDisabled, notice }`. 미확인: 유료 버튼 disabled + Lock + `aria-describedby="paid-lock-notice"`, 새·무료 회차는 가격 선택 없이 무료 발행, 저장된 유료 회차는 가격을 그대로 잠긴 채 보이고 발행 버튼을 막는다. `무료`를 직접 누를 때만 가격 null로 발행(T-25-08). 확인됨·로딩 중은 기존 그대로.
- `PaidLockNotice`: `본인 확인 후 유료 발행할 수 있어요 · 확인하러 가기`(44px 링크) → `/settings/account?next=<회차>#identity-verification`. 저장 안 된 변경이 있으면 이동을 막고 `저장하지 않은 변경이 있어요. 저장한 뒤 이동해 주세요.` 토스트.
- 서버 `verificationRequired` 오류는 `toast.error(message, { action: { label: '확인하러 가기' } })`(같은 미저장 가드).
- 회차 화면에 `LinkResultToast`를 두되 서버 상태를 불러온 뒤에만 마운트한다(로딩 전 거짓 판정 방지). 스튜디오 배너·뷰어 안내 없음.

## 검증

- unit: publish-verification 7(문구, 0051 매핑, 미확인 유료 차단·무료 허용·소셜/전화 확인 통과·트리거 신호 전달, isVerified), paid-publish-lock 9(네 상태, 안내 렌더, 화면 연결).
- 전체 unit 4533/4533, tsc 0.

## Deviations from Plan

- 확인 링크를 `/account` 대신 `/settings/account`로(Phase 32).
- 가격 셀렉트 잠금을 위해 `priceSelectDisabled` 필드를 추가했다.

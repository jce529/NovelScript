---
phase: 32-settings-hub
plan: "03"
subsystem: settings
tags: [settings, account, deletion, identity]
requires: [32-02]
provides: ["/settings/account 내 계정", "/account 영구 리다이렉트", "탈퇴 확인 문구 서버 재검사"]
affects: [app/account, app/settings/account]
key-files:
  created:
    - app/settings/account/page.tsx
    - lib/settings/account-info.ts
    - tests/settings/settings-account.test.ts
  modified:
    - app/account/page.tsx
    - app/account/actions.ts
    - app/account/DeleteAccountButton.tsx
    - tests/auth/account-deletion-ui.test.ts
    - tests/auth/account-deletion.test.ts
requirements-completed: [HUB-07, HUB-08]
---

# Phase 32 Plan 03: 내 계정·탈퇴 확인 Summary

## 구현

- `/settings/account`(독자·작가 공통): 카드 `로그인 계정`(`dl`: 로그인 방식 이메일/카카오/구글, 가린 이메일 `ab***@gmail.com`, 본인 확인 `완료`/`미확인`), 독자에게만 `작가로 시작하기` 카드와 독자 닉네임 행(읽기 전용, Phase 33 안내 문구만, 없으면 행 숨김), 카드 `계정 탈퇴`. BYOK 요약 카드는 없앴다(D-14).
- 본인 확인 판정은 세션 사용자로 `user_is_verified`(0052)와 같은 규칙(google/kakao identity 또는 phone 확인). 그 함수는 authenticated가 실행할 수 없어서다(Phase 25 D-16).
- Phase 25 미병합: `rg IdentityVerificationSection` 결과 없음 → `VERIFY_IDENTITY_HREF = null`, `본인 확인하기` 버튼은 DOM에 없음, `미확인` 배지와 안내만.
- `/account`: `permanentRedirect`로 `/settings/account`. `next`·`identity`·`identity_error`·`provider`만 전달(배열이면 첫 값), 해시는 브라우저가 유지.
- 탈퇴 대화상자: 요약(작가 `작품 n개, 잔액 m토큰이 삭제돼요.` / 독자 `잔액 m토큰이 삭제돼요.`, 천 단위 쉼표), 기존 안내 3줄 유지, `확인을 위해 아래에 탈퇴를 입력해 주세요.` 입력(`autocomplete=off`, placeholder `탈퇴`), 앞뒤 공백 제거 후 `탈퇴`일 때만 `탈퇴하기` 실제 활성. 닫으면 입력 초기화, pending 중 모든 컨트롤 disabled·닫기 불가. 연재 중 문구 없음.
- `deleteAccountAction(confirmation)`: 세션 확인 뒤 문구 재검사, 불일치 `확인 문구가 맞지 않아요. 탈퇴를 입력해 주세요.`이고 `softDeleteAccount`를 부르지 않는다. 삭제 정책은 그대로.

## 검증

- unit: `tests/settings/settings-account.test.ts` 11, `tests/auth/account-deletion-ui.test.ts` 10 passed(헬퍼, 역할별 카드, 25 버튼 없음, 소셜 완료, 작가 화면에 AI 요약 없음·h2 2개·h1 없음, 리다이렉트 쿼리 화이트리스트, 대화상자 요약·입력·비활성 버튼, 문구 판정, 서버 action 불일치 시 삭제·로그아웃 없음, 성공·실패 경로).
- DB: `tests/auth/account-deletion.test.ts` 7/7(일회용 DB, ref 가드 추가, 0066 트리거와 purge 공존 확인).
- tsc·eslint 통과. 실제 입력·포커스 이동은 32-10.

## Deviations from Plan

1. **[추가] `lib/settings/account-info.ts`** — 로그인 방식·이메일 가림·본인 확인 판정·리다이렉트 대상·확인 문구 판정을 순수 함수로 모았다.
2. 작가에게는 독자 닉네임 행을 두지 않았다(계획 behavior "reader만 닉네임 안내").

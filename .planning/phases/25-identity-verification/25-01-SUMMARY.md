---
phase: 25-identity-verification
plan: "01"
subsystem: auth
tags: [auth, identity-linking, oauth-callback, verification]
requires: []
provides: ["getIdentityVerification 단일 판정", "/auth/callback intent=link 분기", "LinkResultToast"]
affects: [app/auth/callback, lib/auth, lib/settings/account-info]
key-files:
  created:
    - lib/auth/verification.ts
    - lib/auth/identity-link.ts
    - components/account/LinkResultToast.tsx
    - tests/auth/verification.test.ts
    - tests/auth/identity-link.test.ts
    - tests/auth/identity-link-callback.test.ts
    - tests/auth/link-result-toast.test.ts
  modified:
    - app/auth/callback/route.ts
    - lib/settings/account-info.ts
requirements-completed: [AUTH-09, AUTH-10]
commits: [1660305, 35bfcd4]
---

# Phase 25 Plan 01: 서버 판정·연결 콜백·복귀 알림 Summary

## 구현

- `getIdentityVerification(user)` → `{ verified, providers }`. 서버 `getUser()`의 `identities`(google/kakao)와 `phone_confirmed_at`만 본다. 이메일 identity는 근거가 아니다. 공개 RPC·0063 없음(D-16). Phase 32의 `isVerifiedUser`는 이 함수로 위임해 판정이 한 곳이다.
- 0052 드리프트 검사: 테스트가 `user_is_verified` 본문에서 `provider in ('google','kakao')`, `phone_confirmed_at is not null`을 정규식(공백·대소문자 허용)으로 확인한다.
- `lib/auth/identity-link.ts`: `classifyLinkError`(identity_already_exists → already_linked, access_denied + 코드 없음 → cancelled, 그 외 failed), `linkReturnPath`(없음·무효 → `/settings/account`), `withLinkResult`/`stripLinkResult`(URL API, 다른 쿼리·해시 보존), `alreadyLinkedPath`, `identityVerificationHref`, `buildLinkRedirectTo`, `readLinkResult`/`readAlreadyLinked`, 토스트 문구.
- `/auth/callback`: `intent=link`면 별도 분기. 오류는 code 교환 전에 분류한다. 중복은 `getUser()`로 내 계정에 이미 있는 provider인지 보고, 남의 계정일 때만 `/settings/account?next=…&identity_error=already_linked&provider=…#identity-verification`. provider 허용 목록 밖이면 failed. 성공은 기존 `exchangeCodeForSession` + 탈퇴 계정 처리 + 이메일 완료 분기를 거쳐 `next?identity=linked`. 공급자 오류 설명은 리다이렉트에 반사하지 않는다. 일반 로그인 분기는 그대로다.
- `LinkResultToast({ verified })`: 결과 쿼리를 한 번 읽어 토스트(성공은 서버 verified일 때만, 취소 중립, 실패 오류, already_linked는 섹션 인라인에 위임) 후 `router.replace`로 결과 키만 제거한다. 호출부는 `<Suspense fallback={null}>`로 감싼다(useSearchParams).

## 검증

- unit: verification 7, identity-link 9, identity-link-callback 12, link-result-toast 7, account-deletion-ui 회귀 통과.
- tsc 0.

## Deviations from Plan

- 기본 복귀지·중복 안내 주소를 `/account` 대신 `/settings/account`로 했다(Phase 32 병합, STATE 2026-12-17 메모). 옛 `/account`는 32의 리다이렉트가 결과 키를 넘긴다.
- 토스트 판정 로직을 순수 함수(`readLinkResult`)로 빼서 node 환경 테스트로 검증했다(렌더 테스트 환경에 DOM이 없음).

---
phase: 25-identity-verification
plan: "02"
subsystem: account
tags: [account, identity-linking, settings-hub]
requires: [25-01]
provides: ["IdentityVerificationSection", "IdentityLinkButtons", "DuplicateLinkAlert", "/settings/account 본인 확인 섹션"]
affects: [app/settings/account, components/account, lib/settings/account-info]
key-files:
  created:
    - components/account/IdentityVerificationSection.tsx
    - components/account/IdentityLinkButtons.tsx
    - components/account/DuplicateLinkAlert.tsx
    - tests/auth/identity-verification-section.test.ts
    - tests/auth/identity-link-buttons.test.ts
  modified:
    - app/settings/account/page.tsx
    - lib/settings/account-info.ts
    - tests/settings/settings-account.test.ts
requirements-completed: [AUTH-09, AUTH-10]
commits: [d9b18e4, 36d3408]
---

# Phase 25 Plan 02: 본인 확인 섹션 Summary

## 구현

- `IdentityVerificationSection`(프레젠테이션, page 레이아웃·h1 없음): `<section id="identity-verification" aria-labelledby=…>`, `scroll-mt-20`. 확인 필요(outline + ShieldAlert): 혜택 문장, 작가 추가 줄, 카카오 → 구글 연결 버튼(44px, outline), 보조 안내. 확인됨(secondary + ShieldCheck): 연결된 수단 행만, 연결 권유·버튼·안내 없음. 번호 인증·해제·합치기 UI 없음(D-02·D-08).
- `DuplicateLinkAlert`: `role="alert"`, 제목 + 3단계(D-11 RESEARCH 결론대로 탈퇴 안내 표시), 44px 닫기. 미확인 계정에서는 항상 마운트하고 provider를 클라이언트 상태로 잡아 URL 정리 뒤에도 남는다.
- `IdentityLinkButtons`: 브라우저 클라이언트 `auth.linkIdentity({ provider, options: { redirectTo } })`(`startIdentityLink`로 분리), redirectTo는 `buildLinkRedirectTo`(intent=link·provider·검증된 next). 대기 중 둘 다 disabled + `aria-busy` + `연결하는 중…`, 즉시 오류(manual_linking_disabled 등)면 해제 + failed 토스트, bfcache 복귀(`pageshow` persisted) 시 해제.
- `/settings/account`: `searchParams`의 `next`(→ `linkReturnPath`), `identity_error=already_linked`+허용 provider를 읽어 섹션에 넘긴다. **사용자 결정(2026-12-17):** 로그인 계정 카드의 32 `본인 확인` 행(완료/미확인)을 빼고 카드 바로 아래 섹션 하나로 상태를 보인다. `VERIFY_IDENTITY_HREF`·`unverifiedNotice` 제거.

## 검증

- unit: section 13(리뷰 수정 2 포함), buttons 5, settings-account 회귀 갱신(행 제거·섹션 위치·중복 안내·작가 h2 3개).
- 전체 unit 279파일 4533/4533, tsc 0, lint는 Phase 28 기존 경고 1건(`tests/author/subscriptions.test.ts`)만.
- 교차 리뷰: Gemini `gemini-4-neon-high`(agy, plan 모드) — high 1(중복 안내가 router.replace 뒤 언마운트), low 1(bfcache 대기 고착) → `36d3408`에서 수정.

## Task 3 (사람 확인) — 대기

공유·일회용 Supabase 대시보드의 Enable Manual Linking, 카카오·구글 provider, `/auth/callback` 쿼리 포함 Redirect URL, 카카오 이메일 동의 또는 이메일 없는 사용자 허용 확인과 실제 왕복은 사용자 확인 단계에서 기록한다.

## Deviations from Plan

- 배치: `/account` 대신 Phase 32의 `/settings/account`(위 사용자 결정 포함). 카드·제목 스타일은 허브 카드(`bg-card p-4 md:p-6`, h2 `text-xl`)에 맞췄다(UI-SPEC의 14px 제목 대신, 같은 화면 다른 카드와 일관).
- 컴포넌트 1개 추가(`DuplicateLinkAlert`, 닫기 상태 때문에 클라이언트 분리).
- 일회용 DB 테스트는 사용자 결정으로 실행하지 않음(이 phase는 DB 변경 없음).

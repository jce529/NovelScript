---
id: BUG-01
title: 메일 링크를 다른 브라우저에서 열면 로그인 실패 화면이 나옴
status: open
severity: high
found: 2026-12-23
found_during: Phase 24 실제 메일 확인(총괄 세션 + 사용자)
origin_phase: 24 (lib/auth/password-actions.ts가 메일 링크에 기존 /auth/callback을 재사용)
files:
  - lib/auth/password-actions.ts
  - app/auth/callback/route.ts
  - app/auth/auth-code-error/page.tsx
---

# BUG-01: 메일 링크를 다른 브라우저에서 열면 로그인 실패 화면이 나옴

## 증상

가입 인증 메일의 링크를 가입한 브라우저가 아닌 곳(메일 앱 내장 브라우저, 다른 기기)에서 열면 이메일 인증은 끝나는데 화면에는 `/auth/auth-code-error`의 "로그인에 실패했습니다"가 나온다.

## 재현

1. 브라우저 A에서 이메일로 가입한다.
2. 인증 메일의 링크를 브라우저 B(또는 휴대폰 메일 앱)에서 연다.

## 기대 / 실제

- 기대: 어느 브라우저에서 열어도 인증이 끝나고 로그인된다. 재설정 링크면 새 비밀번호 화면으로 간다.
- 실제: 인증은 됐는데 실패 화면이 나온다. 같은 링크를 다시 열면 만료 오류로 같은 화면이 나온다.

## 원인

**실제 메일로 확인한 사실 (2026-12-23)**

- 메일 발송 성공, Supabase `/verify` 303, `email_confirmed_at` 기록, 프로필·지갑 생성 정상.
- 이어진 `/auth/callback?code=...`는 약 20ms 만에 307로 `/auth/auth-code-error`로 갔다. 인증 서버 로그에 `/token` 요청이 없고 `last_sign_in_at`도 비어 있다.
- 9초 뒤 두 번째 접속은 `/auth/callback?error=access_denied&error_code=otp_expired`로 돌아왔다.

**코드로 확인한 사실** (`@supabase/ssr` 0.12.5, `@supabase/auth-js` 2.112.4)

- `createServerClient`는 `flowType: "pkce"`로 고정돼 있고, 가입·재설정을 요청할 때 code verifier를 그 브라우저의 쿠키에 저장한다.
- `exchangeCodeForSession`은 verifier가 없으면 서버에 요청하지 않고 `pkce_code_verifier_not_found`를 돌려준다. 위 로그에 `/token`이 없는 것과 일치한다.
- 콜백은 오류 종류를 구분하지 않고 모두 같은 실패 화면으로 보낸다.

**코드로 추정한 것 (실제로 시험하지 않음)**

- 비밀번호 재설정 링크도 같은 경로(`next=/auth/reset-password`)를 쓰므로, 다른 브라우저에서는 세션이 생기지 않아 비밀번호를 바꿀 수 없을 것이다.

## 수정 방향

"어느 브라우저에서 열어도 되도록" 고치기로 사용자가 동의했다(2026-12-23).

1. `/auth/confirm` 화면을 추가한다. 메일 템플릿의 `{{ .TokenHash }}`를 받아 확인 버튼을 보여 주고, 버튼을 누르면 서버 액션이 `verifyOtp({ type, token_hash })`를 호출한다. 이 방식은 verifier 쿠키가 필요 없고, 공식 문서가 서버 렌더링 앱에 안내하는 방식이다([이메일 템플릿](https://supabase.com/docs/guides/auth/auth-email-templates)).
2. GET은 토큰을 쓰지 않는다. 같은 문서의 "Email prefetching" 절이 설명하듯 메일 보안 검사가 링크를 미리 열면 일회용 토큰이 소모되기 때문이다.
3. `type`은 `email`(가입)과 `recovery`(재설정)만 받는다. 재설정은 항상 `/auth/reset-password`로 보낸다. 가입은 `redirect_to`에서 `next`만 꺼내 `safeReturnPath`로 검증하고 주소의 호스트는 쓰지 않는다.
4. 탈퇴 계정·이메일 미입력 처리는 콜백에서 공용 함수로 꺼내 두 경로가 같이 쓴다. `intent=link` 흐름은 바꾸지 않는다.
5. 기존 `code` 링크는 계속 동작한다. 자동 로그인을 못 한 이유를 정해진 값으로만 넘겨 안내 문구를 나눈다. URL의 오류 문구는 화면에 내보내지 않는다.

## 검증

- 단위 테스트: 쿠키 없는 가입 인증·재설정, 만료·재사용 토큰, 허용하지 않은 `type`, 외부 주소 `next`, 탈퇴 계정, GET이 토큰을 쓰지 않음, 기존 `code` 콜백 회귀.
- 템플릿을 바꾼 뒤 실제 메일: 가입과 재설정 링크를 각각 다른 브라우저에서 열어 확인한다.

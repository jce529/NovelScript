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

## 적용한 변경 (2026-12-23)

- `app/auth/confirm/page.tsx`, `components/auth/ConfirmMailLinkForm.tsx`: 메일 링크가 여는 확인 화면. GET은 버튼만 보여 준다.
- `lib/auth/mail-link-actions.ts`: 버튼을 누르면 `verifyOtp`를 호출한다. 만료·재사용이면 안내 화면으로 보내고, 일시적인 오류면 같은 화면에서 다시 누를 수 있다.
- `lib/auth/mail-link.ts`: `type`·토큰 형식 검사, `redirect_to`에서 `next` 추출, 실패 이유 분류와 안내 문구.
- `lib/auth/finish-login.ts`: 탈퇴 계정·이메일 미입력 정책을 콜백에서 옮겨 두 경로가 함께 쓴다.
- `app/auth/callback/route.ts`: 로그인 경로만 바꿨다. 성공 동작은 같고, 실패하면 이유(`reason`, `flow`)를 정해진 값으로 넘긴다. `intent=link`는 그대로다.
- `app/auth/auth-code-error/page.tsx`: 이유별 안내와 다음 행동 링크.
- `tests/auth/mail-link.test.ts`: 실제 `@supabase/ssr` 클라이언트에 빈 쿠키와 가짜 `fetch`를 주어 확인한다.

**템플릿을 바꾸기 전에는 새 메일도 기존 링크로 나간다.** 이때 다른 브라우저에서 열면 안내 문구만 나아지고 자동 로그인은 되지 않으며, 재설정은 여전히 요청한 브라우저에서만 된다.

## 사용자가 할 설정 (Supabase 대시보드)

순서를 지킨다. 템플릿을 먼저 바꾸면 메일 링크가 없는 화면(404)으로 간다.

1. 이 코드를 메일 링크가 열릴 서버에 먼저 반영한다.
2. Authentication → URL Configuration의 **Site URL**이 그 서버 주소인지 확인한다(끝에 `/` 없이). 새 링크는 항상 Site URL로 열린다. 휴대폰으로 시험하려면 휴대폰에서 열리는 주소여야 하고, `localhost`면 열리지 않는다.
3. Authentication → Emails에서 지금 템플릿을 따로 복사해 둔 뒤(되돌릴 때 필요) 아래 두 개로 바꾼다.
4. 가입과 재설정을 새로 요청해 받은 메일로 확인한다. 이미 보낸 메일은 기존 링크 그대로다.

**Confirm signup**

```html
<h2>이메일 인증</h2>
<p>NovelScript에 가입해 주셔서 고마워요. 아래 링크를 열고 "이메일 인증하기" 버튼을 누르면 가입이 끝나요.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&redirect_to={{ .RedirectTo }}">이메일 인증하러 가기</a></p>
<p>직접 가입하지 않았다면 이 메일은 무시해 주세요.</p>
```

**Reset password**

```html
<h2>비밀번호 재설정</h2>
<p>아래 링크를 열고 "비밀번호 재설정 계속하기" 버튼을 누르면 새 비밀번호를 정할 수 있어요.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">비밀번호 재설정하러 가기</a></p>
<p>직접 요청하지 않았다면 이 메일은 무시해 주세요. 비밀번호는 바뀌지 않아요.</p>
```

## 확인 결과

- 단위 테스트 `tests/auth` 전체와 `tests/mcp/login-return.test.ts`, `tsc --noEmit`, eslint(`--max-warnings=0`) 통과.
- 로컬 서버와 가짜 Supabase로 브라우저 확인: GET에서 `/verify` 호출 없음, 재설정 버튼 → 새 비밀번호 화면, 만료 토큰 안내, 쿠키 없는 기존 `code` 링크 안내.

**아직 확인하지 못한 것**

- 실제 Supabase와 실제 메일로 새 링크를 여는 전체 흐름(템플릿 변경이 필요하다).
- `{{ .RedirectTo }}`가 메일에서 어떻게 인코딩되는지. 인코딩되지 않고 `next` 안에 `&`가 있으면 돌아갈 주소의 뒷부분이 빠질 수 있다. 사이트 밖으로 나가지는 않는다.
- 앱 코드는 토큰을 로그에 남기지 않지만, 링크 주소에 토큰이 들어 있어 서버의 접속 로그(`next dev` 포함)에는 남는다. 버튼을 눌러 쓰거나 만료되면 다시 쓸 수 없다.

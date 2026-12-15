---
phase: 25
slug: identity-verification
status: approved
reviewed_at: 2026-12-15
shadcn_initialized: true
preset: base-nova / neutral base / indigo primary (existing components.json, unchanged)
created: 2026-12-15
requirements: AUTH-09, AUTH-10, AUTH-11
mockups: https://claude.ai/artifact/Hn2HjaqNYeGf21mB8XPqhr (Phase 25 본인 확인 목업 — 계정 설정 데스크톱·375px, 회차 발행 영역)
---

# Phase 25 — UI Design Contract

> `/account` 본인 확인 섹션(카카오·구글 연결), 연결 후 복귀 알림, 중복 연결 오류, 발행 영역의 유료 잠금 안내의 화면 계약.
> 디자인 시스템·글자 크기·간격·색은 **Phase 21~23 UI-SPEC을 상속**한다(글자 11/12/14/18px, 굵기 400/600, 간격 4·8·16·24·32·48, 60/30/10 색). 새 토큰·새 shadcn 컴포넌트는 만들지 않는다.
> 번호(SMS) 인증은 이번 범위 밖이다(D-01). 상품 결정은 모두 `25-CONTEXT.md`에 잠겨 있다.

---

## 화면·상태 목록

| # | 화면 / 상태 | 사용자 | 진입 |
|---|-------------|--------|------|
| 1 | `/account` 본인 확인 — **확인 필요** (이메일 전용 가입자) | 독자·작가 | `/account`, 발행 영역 링크 |
| 2 | `/account` 본인 확인 — **확인됨 (소셜 가입)** | 독자·작가 | `/account` |
| 3 | `/account` 본인 확인 — **확인됨 (이메일 가입 후 카카오/구글 연결)** | 독자·작가 | 연결 직후·이후 `/account` |
| 4 | 연결 완료 복귀 알림 (`/account`, 회차 발행 화면) | 연결한 사용자 | OAuth 왕복 후 |
| 5 | 연결 실패: 이미 다른 계정에 연결됨 (D-10) | 연결 시도한 사용자 | OAuth 왕복 후 |
| 6 | 연결 실패: 취소·공급자 오류·Manual linking 꺼짐 (D-12) | 연결 시도한 사용자 | OAuth 왕복 후 |
| 7 | 발행 영역 — 미인증 작가 (유료 잠금, 무료 발행 가능) | 작가 | 회차 화면 |
| 8 | 발행 영역 — 인증 작가 (변경 없음) | 작가 | 회차 화면 |
| 9 | 발행 실패 오류 (`VERIFICATION_REQUIRED_PAID_MESSAGE`) | 작가 | 발행 클릭 |

---

## Design System

| Property | Value |
|----------|-------|
| Tool | shadcn (initialized, unchanged) |
| Preset | `base-nova`, baseColor `neutral`, indigo primary — 새 레지스트리 없음 |
| Component library | base-ui (`render` prop 규칙 유지) |
| Icon library | lucide-react (`ShieldCheck` 확인됨, `ShieldAlert` 확인 필요, `Check` 연결됨 행, `Lock` 유료 잠금, `TriangleAlert` 오류; 모두 `aria-hidden`, 16px 배지·행 / 20px 섹션 헤더) |
| Font | 기존 앱 폰트 유지 (신규 폰트 없음) |
| 재사용(설치됨) | `Button`, `Badge`, `Separator`, `Sonner` (`toast`) |
| 신규 shadcn 추가 | 없음 |
| 신규 도메인 컴포넌트 | `IdentityVerificationSection` (독립, 아래 1절), `IdentityLinkButtons`(클라이언트, `linkIdentity` 호출), `LinkResultToast`(클라이언트, 쿼리 읽고 토스트 후 URL 정리), `PaidLockNotice`(발행 영역 안내) |
| 기존 컴포넌트 처리 | `/account`의 기존 섹션 카드 스타일(`rounded-lg border border-border p-4`, 제목 `h2 text-sm`)을 따르되 제목 굵기는 `font-semibold`(600)로 둔다 — 이 phase는 400·600만 쓴다 |

---

## Spacing Scale

4 / 8 / 16 / 24 / 32 / 48만 쓴다. 예외: **연결 버튼·링크 히트 영역 최소 44px**(모바일 포함). 섹션 카드 패딩 16px, 카드 내부 블록 간격 16px, 행 간격 8px, `/account` 섹션 간 24px(기존 `gap-6`). 12px(`p-3`·`px-3`·`gap-3`)는 쓰지 않는다 — 연결됨 행 좌우 패딩은 `px-4`(16px), 오류 블록 패딩은 `p-4`(16px)로 둔다.

---

## Typography

글자 크기 **12 / 14px** 두 단계만 이 phase에서 쓴다(상속 체계의 11·18px은 이 화면들에 쓰이지 않음, 페이지 `h1 계정 설정`의 기존 크기는 그대로), 굵기 정확히 2개 **400 / 600**. 본문 line-height 1.5, 제목 1.2.

| 요소 | 크기·굵기 |
|------|-----------|
| 섹션 제목 `h2` (`본인 확인`) | 14px / 600 |
| 상태 배지 글자 | 12px / 600 |
| 혜택·설명 문장, 연결 행 라벨, 오류 본문 | 14px / 400 |
| 보조 안내(작은 설명, 오류 다음 단계 목록) | 12px / 400, `text-muted-foreground` |
| 버튼 라벨 | 14px / 600 |
| 발행 영역 잠금 안내 한 줄 | 12px / 400 (링크 600) |

`Badge` 기본 `text-xs`(12px)·`font-medium`은 이 계약의 12px/600으로 `className="font-semibold"`로 맞춘다.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `--background` | 페이지 배경 |
| Secondary (30%) | `--card` / `--secondary` | 섹션 카드, 연결된 수단 행 배경 |
| Accent (10%) | indigo `--primary` | **이 phase에서는 포커스 링과 `확인하러 가기` 링크 텍스트·밑줄 외에 쓰지 않는다** (아래 예약 목록) |
| Destructive | `--destructive` | 연결 실패 오류 문구·알림 아이콘에만. 파괴적 액션(해제·삭제)은 이 phase에 없다 |

Accent reserved for: (1) 키보드 포커스 링, (2) 발행 영역 `확인하러 가기` 링크 텍스트. **상태 배지에 accent를 쓰지 않는다.**

- `확인됨` 배지: `Badge variant="secondary"` + `ShieldCheck` 아이콘(중립 톤, 초록 등 새 의미 색을 만들지 않는다 — 기존 시스템에 success 토큰이 없다).
- `확인 필요` 배지: `Badge variant="outline"` + `ShieldAlert` 아이콘. 오류가 아니므로 destructive를 쓰지 않는다.
- 상태는 **색이 아니라 아이콘 + 글자**로 전달한다(색각 이상 대응).
- 카카오 버튼: 브랜드 노랑을 쓰지 않는다. 로그인 페이지의 `bg-yellow-300`은 임시 스타일이며, 이 섹션은 `Button variant="outline"`을 두 버튼에 동일하게 쓴다(외부 브랜드 색이 계약 색 비율을 깨지 않도록, 근거: 색 예약 규칙). 다크 모드는 토큰 자동 반전.

---

## Focal Points

- `/account`: 본인 확인 카드의 **헤더 줄(제목 + 상태 배지)과 바로 아래 혜택 문장**이 첫 시선. 미확인일 때 두 번째 시선은 `카카오 계정 연결하기` 버튼(목록 첫 행). 중복 연결 오류가 있으면 오류 블록이 헤더 바로 아래에서 초점이 된다.
- 회차 발행 툴바: 미인증 작가에게는 **잠긴 `유료` 버튼과 바로 뒤 잠금 안내 문장·`확인하러 가기` 링크**가 초점. `발행하기`(무료)는 기존 위치·강조를 유지한다.

---

## 1. `/account` 본인 확인 섹션 (AUTH-09)

### 배치
- `app/account/page.tsx`에서 **이메일 블록 바로 아래**(필명 블록 앞)에 `<IdentityVerificationSection />`을 둔다(D-04). 독자·작가 공통.
- `IdentityVerificationSection`은 props로 `{ verified: boolean; providers: ('google'|'kakao')[]; returnTo: string; isWriter: boolean }`만 받는 **프레젠테이션 컴포넌트**다. 인증 판정(D-16)은 부모(서버 컴포넌트)가 계산해 넘긴다. 자체 페이지 레이아웃·`main`·`h1`·`SiteHeader`를 포함하지 않으므로 Phase 32 허브의 계정 항목에 그대로 옮겨 담을 수 있다(D-06). 섹션의 id는 `identity-verification`(링크 앵커 `/account#identity-verification`).
- 카드: `<section aria-labelledby="identity-verification-heading" id="identity-verification" className="rounded-lg border border-border p-4 flex flex-col gap-4">`.

### 구성 (위→아래)
1. **헤더 줄**: `h2#identity-verification-heading` `본인 확인` (좌) + 상태 배지 (우). 모바일(375px)에서도 한 줄 유지(배지 `shrink-0`).
2. **혜택·상태 문장**(14px): 상태별 카피 표 참조.
3. **연결 수단 목록** `ul` (카카오 먼저 — 한국 서비스 기본 로그인 수단, 권장 순서 채택): 행마다 `li` = 라벨 + 오른쪽 상태/버튼.
4. **보조 안내**(12px muted, 미확인일 때만): 연결 후 해제는 문의로만 가능 안내(D-08·D-09), 이메일 인증은 본인 확인이 아님(D-03).

**번호 인증 자리(D-02 결정): 숨긴다.** 동작하지 않는 UI를 보이지 않고 `준비 중` 표기가 사용자에게 곧 약속처럼 읽히는 것을 피한다. `phone_confirmed_at` 분기는 DB에 남아 있으므로, 번호 인증을 넣는 phase에서 이 섹션에 행 하나만 추가하면 된다(행 컴포넌트가 `provider` 목록 기반).

### 상태 1 — 확인 필요 (이메일 전용)
- 배지 `확인 필요`(outline + `ShieldAlert`).
- 문장: 카피 표 `미확인 문장`.
- 목록 두 행 모두 **버튼 표시**: `카카오 계정 연결하기`, `구글 계정 연결하기`. `Button variant="outline"` `h-11`(44px) 전체 폭(모바일 `w-full`, 데스크톱 섹션 폭 안에서 행당 1개 `w-full sm:w-auto`). 행 왼쪽에 라벨 없이 버튼 라벨만으로 충분하므로 행 = 버튼 하나(라벨 중복 금지).
- 보조 안내 노출.

### 상태 2 — 확인됨 (소셜 가입)
- 배지 `확인됨`(secondary + `ShieldCheck`).
- 문장: `확인됨 문장`. **더 연결하라고 권하지 않는다**(D-05): 연결 버튼 없음, 보조 안내 없음.
- 목록: 가입에 쓴 수단만 한 행 `카카오 · 연결됨`(또는 구글) + `Check`. 다른 수단 행·버튼을 만들지 않는다.

### 상태 3 — 확인됨 (연결로 인증)
- 상태 2와 동일 레이아웃. 연결된 수단 행만 표시. 둘 다 연결된 경우 두 행 모두 `연결됨`.

### 행 구조
- 연결됨 행: `<li className="flex min-h-11 items-center justify-between rounded-md bg-secondary px-4">` 라벨(14px/400) + `연결됨`(12px/600, `Check` 16px).
- 해제 버튼·메뉴는 **만들지 않는다**(D-08).

### 버튼 동작
- 클릭 → `supabase.auth.linkIdentity({ provider, options: { redirectTo: <origin>/auth/callback?next=<safeReturnPath(returnTo)> } })`. `returnTo`는 시작한 화면 경로(`/account` 또는 `/studio/{workId}/chapters/{chapterId}`). 서버에서 반드시 `safeReturnPath`로 재검증(D-07).
- 대기: 버튼 `disabled` + `aria-busy="true"` + 라벨 `연결하는 중…`. 클릭한 버튼만 바뀌고 다른 버튼도 중복 클릭 방지로 `disabled`. 이탈하는 페이지라 별도 스피너 없음. 호출이 `error`를 즉시 반환하면(네트워크 등) 대기를 풀고 상태 6 토스트.

### 카피 표

| 요소 | 카피 |
|------|------|
| 섹션 제목 | `본인 확인` |
| 배지(미확인) | `확인 필요` |
| 배지(확인) | `확인됨` |
| 미확인 문장 | `카카오나 구글 계정을 연결하면 본인 확인이 끝나요. 확인하면 내 완독이 랭킹·작품 지표에 반영돼요.` (D-15 독자용 혜택 문장을 그대로 포함) |
| 미확인 문장 — 작가일 때 추가 줄(12px muted) | `작가는 본인 확인 후 유료 회차를 발행할 수 있어요.` |
| 확인됨 문장 | `본인 확인이 끝났어요. 내 완독이 랭킹·작품 지표에 반영돼요.` (작가 추가 줄 없음) |
| 버튼 | `카카오 계정 연결하기` / `구글 계정 연결하기` |
| 버튼 대기 | `연결하는 중…` |
| 연결됨 행 | `카카오` + `연결됨` / `구글` + `연결됨` |
| 보조 안내 | `이메일 인증만으로는 본인 확인이 되지 않아요. 한 번 연결한 계정은 화면에서 해제할 수 없고, 해제가 필요하면 문의해 주세요.` |

> 작가 여부로 추가 줄을 보여 주는 것은 `profile.role` 기준(이미 `page.tsx`에 있음), 부모가 `isWriter` boolean을 넘긴다(props에 `isWriter` 추가).

---

## 2. 복귀 알림 (D-07, D-12) — 토스트

**형태: 기존 `sonner` 토스트(`toast.success` / `toast.error`)를 쓴다.** 근거: 회차 발행 화면이 이미 `toast`를 쓰고 `app/layout.tsx`에 `Toaster`가 있다. 새 인라인 배너를 만들지 않는다. 단 **오류는 토스트가 사라져도 남도록 `/account` 섹션 안에 인라인 오류 블록**을 함께 둔다(상태 5, 아래).

### 전달 방식 (계약)
- OAuth 왕복 후 `/auth/callback`이 `next`로 리다이렉트할 때 **결과를 쿼리로 붙인다**: 성공 `?identity=linked`, 실패 `?identity_error=already_linked|cancelled|failed`. `LinkResultToast`(클라이언트)가 마운트 시 한 번 읽어 토스트를 띄우고 `router.replace`로 해당 쿼리만 제거한다(새로고침 재알림 방지, 다른 쿼리 보존). `/account`와 회차 발행 화면 두 곳 모두에 둔다.
- 결과 쿼리는 서버 상태를 대체하지 않는다: 성공 토스트는 쿼리 + 서버 판정 `verified === true`일 때만 띄운다(쿼리를 손으로 붙여도 거짓 성공이 안 보임).

### 카피

| 상황 | 형태 | 카피 |
|------|------|------|
| 연결 성공 | `toast.success`, 4초 | `본인 확인을 마쳤어요` |
| 취소·동의 거부 (`cancelled`) | `toast` (중립) | `연결을 취소했어요. 필요하면 다시 연결할 수 있어요.` |
| 공급자 오류·Manual linking 꺼짐·기타 (`failed`) | `toast.error` | `계정을 연결하지 못했어요. 잠시 후 다시 시도해 주세요. 계속 안 되면 문의해 주세요.` |
| 연결 호출 즉시 실패 | `toast.error` | 위 `failed`와 같은 문구 |

- 취소(D-12): 취소는 오류가 아니므로 `toast`(중립)를 쓰고 `error` 스타일을 쓰지 않는다 → `toast('연결을 취소했어요. 필요하면 다시 연결할 수 있어요.')`.
- 토스트 영역은 sonner 기본 `aria-live`를 쓴다. 성공 토스트는 `polite`, 오류는 인라인 블록의 `role="alert"`가 즉시 읽힌다(중복 낭독을 피하려 오류 토스트는 `failed`에만 쓰고, `already_linked`는 토스트 없이 인라인 블록만 쓴다).

---

## 3. 중복 연결 오류 (D-10, D-11) — 상태 5

`identity_already_exists` → 콜백이 `?identity_error=already_linked&provider=kakao|google`로 복귀시킨다. **시작한 화면이 `/account`든 회차 화면이든 사용자를 `/account#identity-verification`으로 보내** 인라인 블록을 보여 준다(회차 화면에서는 토스트 `failed` 없이 이 이동으로 처리 — 중복 안내는 3단계 안내가 길어 토스트에 담지 않는다).

### 인라인 오류 블록
섹션 카드 안, 헤더 줄 바로 아래. `div role="alert"` (마운트 시 즉시 낭독), `rounded-md border border-destructive/40 bg-destructive/10 p-4 flex flex-col gap-2`, `TriangleAlert` 16px `text-destructive` + 제목 14px/600.

| 줄 | 카피 |
|----|------|
| 제목 | `이 카카오 계정은 다른 NovelScript 계정에 연결돼 있어요` (구글이면 `이 구글 계정은 …`) |
| 본문(12px, 번호 목록 `ol`) | 1. `다른 계정(구글 또는 카카오)으로 연결해 보세요.` / 2. `{카카오|구글} 계정이 연결된 NovelScript 계정으로 로그인해 보세요.` / 3. `그 계정이 필요 없다면 탈퇴하면 연결이 풀려요. 탈퇴한 계정은 되돌릴 수 없어요.` |
| 닫기 | 오류 블록 오른쪽 `Button variant="ghost" size="icon"` `aria-label="안내 닫기"` (44px 히트 영역) |

- **3번 항목은 D-11 research 결과에 따른 조건부 줄이다.** soft delete 뒤 같은 소셜을 다른 계정에 연결할 수 있다고 확인된 경우에만 표시한다. 확인 전 기본값은 **표시하지 않는다**(잘못 약속하지 않도록 안전한 쪽). 빼면 목록은 2개 항목이다.
- 2번의 다른 계정 로그인 링크는 두지 않는다(지금 로그인한 계정에서 로그아웃해야 하므로 파괴적 흐름을 유도하지 않는다). 문장 안내만 한다.
- 블록은 `?identity_error` 쿼리 정리 뒤에도 클라이언트 상태로 유지되고, 사용자가 닫거나 새로고침하면 사라진다. 계정 상태는 바뀌지 않으며 `확인 필요` 배지와 두 연결 버튼은 그대로 남는다(다른 소셜로 바로 재시도 가능, 1번 안내와 일치).
- 연결 버튼 아래 줄에 오류 대상 수단 이름은 반복하지 않는다.

---

## 4. 발행 영역 — 미인증 작가 (D-13, D-14, AUTH-11)

위치: `app/studio/[workId]/chapters/[chapterId]/page.tsx` 툴바의 `무료`·`유료` 토글(`ml-auto` 앞 블록). 서버 컴포넌트/로더가 `isVerified`를 화면에 넘긴다(D-16 판정 재사용).

### 인증 작가(상태 8)
**변경 없음.** 지금 코드 그대로(`무료`/`유료` 토글, 유료 선택 시 `가격 선택` 셀렉트).

### 미인증 작가(상태 7)
- `무료` 버튼: 그대로 동작. 기본 선택(`isPaid=false`)이며 발행 가능.
- `유료` 버튼: `disabled` + `aria-disabled="true"`, 라벨 앞 `Lock` 아이콘 16px, 라벨 `유료`, `aria-describedby="paid-lock-notice"`. 시각은 `variant="outline"` + 흐림(`opacity-50`은 대비 4.5:1을 깨뜨릴 수 있으므로 `text-muted-foreground`만 쓴다). 미인증 작가의 신규 무료 회차는 `isPaid=false`로 시작하지만 저장된 유료 회차의 가격과 `isPaid=true` 상태는 보존하며, 명시적으로 `무료`를 선택할 때만 무료로 전환한다.
- 가격 셀렉트: 미인증일 때는 렌더하지 않는다(유료 선택이 불가능하므로).
- 잠금 안내(툴바 아래 줄 또는 토글 옆 줄바꿈, `flex-wrap`이라 좁은 폭에서 자연히 내려감):
  `<p id="paid-lock-notice" className="text-xs text-muted-foreground w-full">본인 확인 후 유료 발행할 수 있어요 · <Link href="/account?next=…#identity-verification">확인하러 가기</Link></p>`
  - 링크 스타일: `text-primary underline underline-offset-4 font-semibold`, 히트 영역 `min-h-11 inline-flex items-center`.
  - 링크 목적지: `/account?next=<현재 회차 화면 경로>#identity-verification`. `/account`가 `next`를 받아 `returnTo`로 `IdentityVerificationSection`에 넘기고 연결 완료 후 그 회차 화면으로 복귀한다(D-07). `next`는 `safeReturnPath`로 검증, 없거나 무효면 `/account`.
  - 같은 탭에서 이동한다(미저장 초안이 있을 수 있으므로 이동 직전 `회차 저장` 상태가 dirty면 `window.confirm` 대신 기존 저장 상태 칩을 따른다 — 이 phase는 자동 저장 동작을 바꾸지 않고, dirty일 때 링크 클릭을 가로채 `toast('저장하지 않은 변경이 있어요. 저장한 뒤 이동해 주세요.')`로 막는다).
- 접근성: `유료`가 disabled여도 스크린리더가 이유를 읽도록 `aria-describedby`로 안내 문장을 연결한다. 탭 순서: `무료` → (disabled `유료`는 건너뜀) → `확인하러 가기` 링크 → `발행하기`. 안내 문장은 툴바 DOM 순서상 토글 바로 뒤에 둬서 시각·포커스 순서가 같다.

### 복귀 후 (회차 화면)
- 연결 성공으로 돌아오면 `LinkResultToast`가 `본인 확인을 마쳤어요` 토스트를 띄우고, 로더가 `isVerified=true`를 새로 읽어 `유료` 잠금과 안내 문장이 사라진다. 초안·선택은 복귀 시 서버에서 다시 불러오므로 저장된 본문이 기준이다.

### 발행 실패 오류 (D-14, 상태 9)
- 미인증 상태에서 서버가 `verification_required_for_paid`를 던진 경우(예: 화면 로드 뒤 인증 상태가 달라졌거나 UI를 우회한 경우)에도 토스트 오류에 같은 확인 경로를 붙인다. `toast.error(message, { action: { label: '확인하러 가기', onClick: () => router.push(...) } })`로 액션 버튼을 둔다(액션 버튼 라벨 `확인하러 가기`, 같은 `next` 링크).
- `VERIFICATION_REQUIRED_PAID_MESSAGE`(`lib/chapters/actions.ts`) **개정 문구**("번호 인증" 제거):

  `카카오·구글 계정을 연결해 본인 확인을 마친 계정만 유료 회차를 발행할 수 있어요. 무료로 발행하거나 본인 확인 후 다시 시도해 주세요.`

  - 기존 `카카오·구글 또는 번호 인증을 마친 계정만 …인증 후 다시 시도해주세요.` 를 위 문구로 교체한다(해요체, 띄어쓰기 `해 주세요`로 통일 — 기존 코드의 `해주세요`와 섞이지 않게 이 문장만 `해 주세요`).
  - 이 상수를 참조하는 테스트가 있으면 문구 단언을 함께 고친다(plan에서 grep).

---

## 5. 접근성 계약

| 항목 | 규칙 |
|------|------|
| 랜드마크·제목 | 섹션은 `section[aria-labelledby]`, 제목은 `h2`(페이지 `h1 계정 설정` 아래). 허브에 옮겨도 제목 단계는 부모가 정한다(`headingLevel` prop 불필요, 허브가 감싸는 래퍼에서 `h2` 유지 권장) |
| 포커스 순서 | `이메일` → 섹션 헤더(배지는 텍스트라 포커스 없음) → [오류 블록 닫기 버튼] → `카카오 계정 연결하기` → `구글 계정 연결하기` → 이후 섹션 |
| 포커스 링 | 기존 `focus-visible:ring-[3px]` 유지, 오프셋 가리지 않음 |
| 상태 알림 | 성공: sonner `aria-live`. 오류(상태 5): `role="alert"`로 즉시. 취소·일반 실패: sonner. 배지·연결됨 행은 시각 정보가 텍스트로 이미 있으므로 `aria-live` 불필요(리다이렉트 후 서버 렌더) |
| 상태를 색에만 의존하지 않음 | 배지는 아이콘 + 글자, 연결됨 행은 `Check` + `연결됨` 글자 |
| 버튼 이름 | `카카오 계정 연결하기`(공급자 이름이 이름 안에 있음), 대기 중 `aria-busy` + 라벨 변경. 아이콘 단독 버튼은 `aria-label` 필수(`안내 닫기`) |
| 터치 | 모든 상호작용 44px 이상 |
| 모션 | 토스트 외 애니메이션 없음, `prefers-reduced-motion` 기본 준수 |
| 비활성 `유료` | `aria-disabled` + `aria-describedby` 안내, 이유가 시각·청각 모두 전달 |
| 대비 | 안내 12px muted 글자는 `--muted-foreground` 4.5:1 확인(라이트·다크) |

---

## 6. 반응형

- **375px**: 카드 폭 = 화면 − 32px(기존 `p-4`). 헤더 줄 한 줄(제목 + 배지). 연결 버튼은 `w-full`, 두 버튼 세로 스택 간격 8px. 오류 블록은 본문 12px 번호 목록이 줄바꿈되며 닫기 버튼은 우상단. 발행 영역은 툴바 `flex-wrap`으로 잠금 안내가 새 줄로 내려간다.
- **데스크톱**(`max-w-md` 계정 페이지 폭 유지): 버튼은 카드 폭 안에서 `w-full`로 스택(두 개 나란히 두지 않는다 — 카드가 좁고 라벨이 길다). 발행 툴바는 한 줄에 토글 + 잠금 안내가 이어진다.

---

## 7. 구현 연결 메모 (planner용)

- `app/auth/callback/route.ts`: `linkIdentity` 복귀도 같은 콜백을 쓰므로 (a) 이미 로그인한 사용자의 연결 복귀를 구별(쿼리의 `error_code=identity_already_exists` 등)해 `identity_error` 쿼리를 붙이고, (b) 성공 시 `next`에 `identity=linked`를 붙인다. 쿼리 병합은 `safeReturnPath` 결과에 `URLSearchParams`로 한다.
- 인증 판정은 서버에서 세션 `identities`/`phone_confirmed_at`으로 읽어 `verified`, `providers`를 계산한다(D-16, `user_is_verified`와 동일 기준: google·kakao identity 또는 `phone_confirmed_at`). 이메일 identity는 `providers`에 넣지 않는다.
- Supabase 대시보드 Manual linking 꺼짐은 `failed`로 떨어진다. 코드 분기 없이 일반 실패 문구를 쓴다.

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | `Button`, `Badge`, `Separator`, `Sonner` (모두 설치됨, 신규 추가 없음) | not required |
| 서드파티 | 없음 | not applicable |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-12-15 (gsd-ui-checker, revision 1)

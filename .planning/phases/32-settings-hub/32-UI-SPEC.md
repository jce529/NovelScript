---
phase: 32
slug: settings-hub
status: approved
reviewed_at: 2026-12-15
mockup: https://claude.ai/artifact/3YoUEifZ8HJXtgJi9Tf92m
shadcn_initialized: true
preset: base-nova
created: 2026-12-15
---

# Phase 32 - UI Design Contract

32-CONTEXT.md D-01~D-13, REQUIREMENTS HUB-07·08·09, 목업 29번(`SettingsStudio.dc.html`)·4번(`SettingsHub.dc.html`), 기존 `/account`·AI 설정 화면 코드를 근거로 한다. 29번 보드와 다른 점은 CONTEXT 결정을 따른다: 14일 이름 제한(D-06), 지갑 링크 숨김·`준비 중`(D-09), 기본값 1개(D-11), 작품별 가격 설정 없음·`대여 가격 30%` 없음·`세계관 공개` 링크 없음(D-12·D-13), 연재 중 작품 탈퇴 차단 문구 없음(D-10). 표시가 `(기본값)`인 항목은 CONTEXT가 정하지 않아 researcher가 정한 값이다. 승인은 계약 검토이며 렌더 인수가 아니다.

## Design System

| Property | Value |
| --- | --- |
| Tool / preset | Existing shadcn, base-nova (components.json, baseColor neutral, lucide) |
| Components | Existing button, badge, dialog, input, label, textarea, switch, separator, sheet, sonner, tooltip, scroll-area. 신규 설치 없음. 이름 입력은 `input`, 소개는 `textarea`, 새 작품 기본값 토글은 `switch`(`WorkCommentSetting`의 확인 흐름 재사용) |
| Icons | lucide-react: Settings, User, Wallet, KeyRound, Plug, FolderOpen, ChevronRight, ShieldCheck, ShieldAlert, Lock, LoaderCircle, ExternalLink |
| Font | Existing Geist sans + 시스템 한글 폴백, 신규 폰트 요청 없음 |
| Theme | Existing CSS semantic tokens(light·dark). 하드코딩 hex 금지(목업 hex는 토큰으로 치환) |

## Spacing Scale

4(아이콘·라벨 간격) / 8(촘촘한 간격) / 16(카드 내부·모바일 페이지 패딩) / 24(데스크톱 패딩·카드 사이) / 32(메뉴-본문 간격) / 48(큰 구분). 모두 4의 배수.
예외: 클릭·탭 대상은 최소 44x44px(스케일과 무관, 시각 크기가 작으면 투명 패딩으로 확보).

## Typography

| Role | Size | Weight | Line height |
| --- | --- | --- | --- |
| Body | 16px | 400 | 1.5 |
| Label / 보조 / 버튼 / 메뉴 | 14px | 600 (보조 설명은 14px 400) | 1.5 |
| Section heading (카드 제목) | 20px | 600 | 1.4 |
| Page heading | 24px | 600 | 1.3 |

크기는 14·16·20·24, 굵기는 400·600 두 가지뿐. 수치(잔액 등)는 20px/600에 `tabular-nums`. letter spacing 0, 뷰포트 비례 폰트 없음.

## Color

| Role | Token | Use |
| --- | --- | --- |
| Dominant (60%) | background / foreground | 페이지·본문 표면 |
| Secondary (30%) | card / muted / border / muted-foreground | 카드, 좌 메뉴 패널, 구분선, 보조 설명 |
| Accent (10%) | primary / primary-foreground | 현재 메뉴 항목 표시, 저장·확인 버튼(`프로필 저장`, `작가 이름 바꾸기`, `토큰 충전`, `본인 확인하기`), 스위치 켜짐, 모바일 현재 칩 채움(같은 10% 예산 안), 포커스 링 |
| Destructive | destructive | `계정 탈퇴하기` 링크, 탈퇴 대화상자의 `탈퇴하기` 버튼, 입력 검증 오류 문구에만 |
| Status | 텍스트 + badge | `완료` / `미확인` / `준비 중` / `연결됨` / `확인 필요`: 색만으로 구분하지 않고 아이콘 또는 텍스트를 항상 같이 둔다 |

Accent 금지: 일반 링크 전체, 카드 배경, 아이콘 장식. 일반 링크는 foreground + underline.

## Routes and Layout

### 라우트 표 (D-01·D-02·D-04, 경로명은 이 표로 확정)

| 신규 경로 | 내용 | 노출 |
| --- | --- | --- |
| `/settings` | `/settings/account`로 redirect | 로그인 |
| `/settings/account` | 내 계정: 로그인 계정·본인 확인 · 독자 닉네임 · 탈퇴 (독자에게는 `작가로 시작하기` 카드 추가) | 독자·작가 |
| `/settings/wallet` | 지갑 요약 · 링크 · 최근 결제 | 독자·작가 |
| `/settings/writer` | 작가 프로필(작가 이름·소개) | 작가 |
| `/settings/writer/ai` | AI 키 관리 · 기본 모델 · 이번 달 사용량 (구 ai-providers 그대로) | 작가 |
| `/settings/writer/ai/connectors` | AI 커넥터 (구 mcp-connections 그대로) | 작가 |
| `/settings/writer/works` | 새 작품 기본값 · 내 작품 | 작가 |

작가 전용 화면은 모두 `/settings/writer/*` 아래에 두고, `app/settings/writer/layout.tsx` 한 곳에서 작가 여부를 검사한다(D-14). AI 키·커넥터는 독자 화면·독자 메뉴·계정 화면 어디에도 나오지 않는다(요약 카드 포함).

| 옛 경로 | 처리 |
| --- | --- |
| `/account` | `/settings/account` redirect(영구) |
| `/studio/settings/ai-providers` | `/settings/writer/ai` redirect(쿼리 `saved`·`error` 보존) |
| `/studio/settings/mcp-connections` | `/settings/writer/ai/connectors` redirect(쿼리 보존) |
| `/studio/settings` (있다면) | `/settings/writer/ai` |

가드: 비로그인 `/login`, 탈퇴 계정은 기존처럼 signOut 후 `/login`. 독자가 `/settings/writer/*`에 직접 접근하면 `/settings/account`로 redirect(D-03·D-14). 작가 전환 직후 `/account`로 가던 `redirect`(`app/write/start/actions.ts`, `app/auth/complete-email/actions.ts`)와 헤더 톱니, 댓글 패널의 `/account` 링크는 `/settings/account`로 바꾼다. 허브 안의 프로그램 링크는 서버 action `settingsPath` revalidate도 새 경로를 쓴다.

### 허브 셸 (공통 레이아웃 `app/settings/layout.tsx`)

- 전역 `SiteHeader` 아래에 `max-w-5xl` 중앙 정렬. 페이지 제목 `설정`(24px/600)은 셸 상단에 한 번.
- **데스크톱(>=768px)**: 2열. 좌 메뉴 폭 240px 고정(`card` 배경, border, radius, 패딩 8px, sticky top 16px) + 32px 간격 + 본문(`flex-1`, 최대 폭 672px). 메뉴는 `<nav aria-label="설정 메뉴">` 안에 그룹별 소제목(14px/600, muted) + 항목 `ul`.
- 메뉴 항목: 높이 44px, 아이콘 16px + 라벨 14px/600, 현재 항목은 `aria-current="page"` + `bg-primary/10 text-primary` + 좌측 2px primary 바(색 외에 바 형태로도 구분). hover `bg-muted`.
- **모바일(<768px) (기본값)**: 좌 메뉴 대신 본문 위에 가로 스크롤 칩 내비(`<nav aria-label="설정 메뉴">`, sticky top = 헤더 높이, 배경 background, 하단 border). 칩 높이 44px, 가로 패딩 16px, 칩 사이 8px, 현재 칩은 primary 채움 + `aria-current="page"`. 그룹명은 칩 앞에 14px muted 라벨 대신 `sr-only`로만 제공하고, 칩 라벨은 짧게 쓴다(`내 계정` `지갑` `작가 프로필` `AI 키` `AI 커넥터` `작품`). 현재 칩은 마운트 시 `scrollIntoView({inline:'center'})`. 내비 컨테이너만 가로 스크롤이며 페이지 전체 가로 스크롤은 없다. 오른쪽 끝에 16px 페이드로 더 있음을 암시.
- 본문 패딩 모바일 16px / 데스크톱 24px. 카드 사이 간격 모바일 16px / 데스크톱 24px. 360px에서 가로 스크롤 없음, 모든 버튼 행은 줄바꿈 허용(`flex-wrap`).

### 메뉴 구성과 역할별 노출 (D-03)

| 그룹 | 항목 | 경로 | 독자 | 작가 |
| --- | --- | --- | --- | --- |
| 계정 | 내 계정 | `/settings/account` | 노출 | 노출 |
| 계정 | 지갑 | `/settings/wallet` | 노출 | 노출 |
| 작가 | 작가 프로필 | `/settings/writer` | 숨김 | 노출 |
| 작가 | AI 키 · 모델 · 사용량 | `/settings/writer/ai` | 숨김 | 노출 |
| 작가 | AI 커넥터 | `/settings/writer/ai/connectors` | 숨김 | 노출 |
| 작가 | 작품 기본값 · 내 작품 | `/settings/writer/works` | 숨김 | 노출 |

- 메뉴는 **계정(독자·작가 공통)** / **작가(작가 전용)** 두 그룹이다(D-14). 독자는 `작가` 그룹 자체를 렌더하지 않는다(비활성 표시도 없음). 독자 메뉴는 `계정` 그룹 하나이며 모바일 칩은 `내 계정` `지갑` 두 개.
- Phase 33이 계정 그룹에 항목(독자 닉네임·자동 결제)을 추가할 수 있도록 메뉴는 `{group, label, href, icon, roles}` 배열로 정의한다(구조 계약).
- `작품 기본값 · 내 작품`은 한 페이지(`/settings/writer/works`) 한 항목이다.

## 화면별 계약

화면별 시선 중심(focal point): 작가 프로필 = `작가 이름` 입력(잠금이면 잠금 안내), 내 계정 = `본인 확인` 행, 지갑 = `잔액` 수치(20px/600), AI = 기존 키 카드 목록, 작품 = `새 작품 기본값` 스위치. primary 버튼은 화면당 하나.

모든 화면: 카드 = `card` 배경 + 1px border + radius-lg + 패딩 16px(데스크톱 24px), 카드 제목 h2 20px/600, 설명 14px/400 muted. 페이지 h1은 셸의 `설정` 하나, 각 화면은 h2부터 시작한다.

### 1. 작가 프로필 (`/settings/writer`, 작가 전용)

- 카드 `작가 프로필`:
  - 라벨 `작가 이름`(14px/600) + `input`(높이 44px, maxLength 20) + 도움말 `2~20자예요. 작가 페이지와 작품 상세에 표시돼요. 독자 닉네임과는 따로 쓰여요.`
  - 라벨 `작가 소개` + `textarea`(4줄, maxLength 300 (기본값)) + 글자수 `0/300`(우측 정렬 14px muted, `aria-live` 아님).
  - 하단 오른쪽 `프로필 저장`(primary). 이름·소개 둘 중 하나라도 바뀌었을 때만 활성. pending 중 `프로필 저장 중…` + 스피너, 버튼 폭 고정.
- **이름 잠금 상태 (D-06)**: 마지막 변경(`pen_name_set_at`)이 14일 이내면 이름 `input`을 `disabled`(+ `Lock` 아이콘 16px)로 두고 입력 아래에 `작가 이름은 14일에 한 번만 바꿀 수 있어요. {n}일 뒤에 다시 바꿀 수 있어요.`(n = 올림한 남은 일수, 1 이상) 표시, `aria-describedby`로 입력에 연결. 소개는 계속 편집 가능. 마지막 날(남은 시간 24시간 미만)은 `내일부터 바꿀 수 있어요.`. 14일이 지나면 잠금 해제, 안내는 기본 도움말로 복귀. 이름 변경 안 하고 소개만 저장하면 잠금 시각이 갱신되지 않는다(문구 변화 없음).
- **저장 전 확인(이름 변경 시에만)**: 이름이 바뀐 채 `프로필 저장`을 누르면 대화상자 `작가 이름을 바꿀까요?` + 본문 `바꾸면 14일 동안 다시 바꿀 수 없어요.` + `취소` / `작가 이름 바꾸기`(primary). 소개만 바꾼 저장은 확인 없이 즉시 저장.
- 검증 오류(필드 아래, `role="alert"`, destructive 텍스트): 길이 `2~20자로 입력해 주세요.` / 중복 `이미 사용 중인 필명입니다.`(기존 문구 재사용) / 서버 거절(잠금) `{n}일 뒤에 바꿀 수 있어요.` / 소개 초과 `소개는 300자까지 쓸 수 있어요.`
- 성공: 토스트 `프로필을 저장했어요.` 그리고 잠금 상태로 즉시 전환(남은 `14일`). 실패 토스트 `저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.`(입력 유지).
- 독자(작가 전환 전)는 이 화면에 들어올 수 없다. 대신 `내 계정` 화면 맨 위에 카드 `작가로 시작하기`: `작품을 쓰고 싶다면 작가로 시작해 보세요.` + `글쓰기 시작하기` 링크 버튼(outline, `/write/start`).

### 2. 내 계정: 로그인 계정 + 본인 확인 + 독자 닉네임 (`/settings/account`, 독자·작가 공통)

- 독자 닉네임 행(읽기 전용, 로그인 계정 카드 안 마지막 행): 라벨 `독자 닉네임`, 값, 보조 `독자 닉네임은 나중에 계정 설정에서 바꿀 수 있어요.`(Phase 33 전 안내만, 링크·버튼 없음). 닉네임이 없으면 행 숨김.
- 이 화면에는 AI 키·커넥터 요약을 두지 않는다(기존 `/account`의 BYOK 요약 카드 삭제, D-14).

- 카드 `로그인 계정`, 행 목록(`dl`): `로그인 방식`(`이메일` / `카카오` / `구글`) · `이메일`(일부 가림 예 `ab***@gmail.com`; 소셜 계정에 이메일이 없으면 `-`) · `본인 확인`.
- 본인 확인 행 상태:
  - `완료`: `ShieldCheck` 아이콘 + badge `완료`.
  - `미확인` + Phase 25 화면 있음: `ShieldAlert` + badge `미확인` + 보조 `미확인 계정은 유료 회차 발행·랭킹 집계에서 빠져요.` + 버튼 `본인 확인하기`(primary, Phase 25 경로로 링크).
  - `미확인` + Phase 25 화면 없음(현재): 위 보조 문구까지만 보이고 버튼은 렌더하지 않는다(비활성 버튼도 두지 않음).
  - 독자도 같은 행을 본다(문구 동일, `유료 회차 발행·랭킹 집계` 대신 독자에게도 같은 안내를 쓴다. 변경 필요 시 Phase 25가 결정).
- Phase 25 화면 존재 여부는 서버에서 단일 상수(`VERIFY_IDENTITY_HREF: string | null`)로 둔다. null이면 버튼 숨김. Phase 25가 병합되면 값만 채운다(구조 계약).

### 3. 탈퇴 (`/settings/account`, 맨 아래 별도 카드)

- 카드 `계정 탈퇴`(destructive 테두리 아님, 일반 카드) + 설명 `탈퇴하면 되돌릴 수 없어요.` + 트리거 `계정 탈퇴하기`(variant link, destructive 텍스트, 높이 44px).
- 대화상자(기존 `DeleteAccountButton` 확장, 포커스: 열릴 때 `취소`, 닫힐 때 트리거로 복귀 유지):
  - 제목 `정말 탈퇴할까요?`
  - 삭제 요약(작가): `작품 {n}개, 잔액 {m}토큰이 삭제돼요.` / (독자): `잔액 {m}토큰이 삭제돼요.` 설정 문서 수는 요약에 넣지 않는다(집계 쿼리 추가 없음, 기본값). 숫자는 천 단위 쉼표. 0개면 `작품 0개`로 그대로 표기.
  - 기존 안내 유지: `탈퇴하면 되돌릴 수 없어요.` / `필명과 소개{작가면 ', 등록한 AI API 키'}가 삭제되고, 같은 소셜 계정으로 다시 로그인하면 새 계정으로 시작해요.` / `결제·토큰 사용 기록은 법적·정산 목적으로 남아요.`
  - 입력: 라벨 `확인을 위해 아래에 탈퇴를 입력해 주세요.` + `input`(높이 44px, `autocomplete="off"`, placeholder `탈퇴`). 정확히 `탈퇴`(앞뒤 공백 제거 후 일치)일 때만 `탈퇴하기`(destructive)가 활성. 불일치 시 입력 아래 도움말 없음(버튼 비활성만으로 충분), 버튼 `aria-disabled` 대신 실제 `disabled`.
  - pending: 모든 컨트롤 `disabled`, 버튼 `탈퇴 처리 중…`(`role="status"`), 대화상자 바깥 클릭·Esc 무시(기존 동작).
  - 오류: `role="alert"` `탈퇴를 끝내지 못했어요. 잠시 뒤 다시 시도해 주세요.`(서버 메시지 우선). 입력 유지. 서버가 확인 문구 불일치로 거절하면 `확인 문구가 맞지 않아요. 탈퇴를 입력해 주세요.`
  - 성공: `/login`으로 replace(기존). 대화상자가 닫힐 때 입력값은 초기화.
- 연재 중 작품 안내 없음(D-10).

### 4. 지갑 (`/settings/wallet`)

- 카드 `내 지갑`: 수치 3칸(`dl`) — `잔액`(노벨 토큰) · `누적 작가 크레딧`(작가만) · `이번 달 소모`. 데스크톱 3열, 모바일 1열 스택(360px). 각 칸: 값 20px/600 `tabular-nums` + 단위 `토큰`, 라벨 14px muted. 독자는 2칸(작가 크레딧 칸을 렌더하지 않음). 값 아래 `누적 작가 크레딧` 보조: `잔액에 포함돼요.`
- 링크 행(버튼 높이 44px, `flex-wrap` gap 8px): `토큰 충전`(primary, 기존 충전 화면), `토큰 소모 상세`(outline), `정산·수익`(outline, 작가만). Phase 31 주소가 정해지기 전에는 `토큰 소모 상세`·`정산·수익`을 렌더하지 않는다(숨김, 비활성도 아님). 31 주소는 `WALLET_USAGE_HREF` / `SETTLEMENT_HREF: string | null`로 둔다.
- 카드 `최근 결제`: 최대 3건 `ul`. 행: 이름(`토큰 충전 {n}개`) · `{MM/DD HH:mm} · {결제수단}` · 금액 `{n,nnn}원` · badge 상태(`완료` / `실패 · 청구 안 됨` / `취소됨`). 상태는 텍스트 badge. 3건 이하면 그만큼만.
  - 빈 상태: `아직 결제 내역이 없어요.` + `토큰 충전` 링크(outline).
  - 하단 `구독 · 결제 내역 보기` 버튼은 `disabled` + badge `준비 중`을 나란히, `aria-disabled` 아닌 실제 `disabled`, 설명 `영수증 확인과 환불 요청은 준비 중이에요.`(Phase 34에서 활성).
- 로딩: 3칸과 3행 스켈레톤(높이 고정). 오류: 카드 안 `지갑 정보를 불러오지 못했어요.` + `다시 시도`(outline).

### 5. AI 화면 (`/settings/writer/ai`, `/settings/writer/ai/connectors`, 작가 전용)

- 기존 `ai-providers`·`mcp-connections` 페이지 본문(키 카드, 기본 모델 select, 이번 달 사용량, 커넥터 카드)을 그대로 이동한다. 문구·동작·오류 처리는 `10-UI-SPEC.md`와 현재 구현을 따르고 이 phase에서 바꾸지 않는다. 바뀌는 것은 (a) 자체 `SiteHeader`·최상위 `main`·`h1`을 제거하고 허브 셸 안에서 렌더, (b) 페이지 제목을 허브 h1 `설정` 아래 h2로 강등, (c) 내부 링크·`revalidatePath` 경로를 새 주소로 교체뿐이다.
- 메뉴 라벨: `AI 키 · 모델 · 사용량`, `AI 커넥터`. 두 화면 사이 이동은 좌 메뉴로 한다(기존 화면 내 상호 링크가 있으면 새 주소로).
- 독자 접근: 계정 화면으로 redirect(메시지 없음).
- 본문 최대 폭은 허브 본문 폭(672px)을 따른다. 기존 화면이 더 넓은 레이아웃을 쓰면 허브 폭에 맞춰 카드 내부 그리드를 1열로 접는다.

### 6. 작품 (`/settings/writer/works`, 작가 전용)

- 카드 `새 작품 기본값`(`#defaults`):
  - 설명 `새로 만드는 작품에 처음 적용돼요. 기존 작품에는 영향을 주지 않아요.`
  - 기본값 목록 `ul`(구조 계약: `{key, label, description, control}` 배열, 항목 추가 시 한 줄 추가). 현재 1행: `댓글 허용` + 설명 `켜 두면 새 작품에서 독자가 댓글을 남길 수 있어요. 작품마다 따로 바꿀 수 있어요.` + `switch`(44px 터치 영역, 상태 텍스트 `켜짐`/`꺼짐` 병기, `role="switch"`, 라벨 연결). 기본 상태 켜짐.
  - 저장은 스위치를 누르는 즉시(비낙관적: pending 동안 스위치 `disabled` + 스피너, 서버 성공 값으로 확정). 성공 토스트 `새 작품 기본값을 저장했어요.` / 실패 토스트 `저장하지 못했어요. 다시 시도해 주세요.` 후 원래 값으로 복귀. 끌 때 확인 대화상자는 두지 않는다(기존 작품에 영향 없음).
  - 항상 보이는 안내(아이콘 `Info` 없이 텍스트): `기존 작품은 각 작품 설정에서 바꿔요.`
  - 유료 회차 가격·알림·설정 문서·AI 이미지 표기 항목은 없다(D-11·D-12).
- 카드 `내 작품`(`#works`): 작품 `ul`, 행 = 제목(16px/600, 한 줄 말줄임, `title` 속성 없이 전체 이름은 링크 `aria-label`) + 연재 상태 badge(`연재 중` / `완결` / `임시저장` / `휴재`; 실제 `serial_status` 값에 맞춰 매핑, 값에 없는 상태는 만들지 않는다) + 우측 `작품 설정` 링크 버튼(outline, 높이 44px, `/studio/{workId}/settings`). 모바일은 제목 줄 아래로 버튼이 내려오고 전체 폭(`w-full`). 정렬: 최근 수정 순. 최대 50개, 초과 시 `전체 작품은 스튜디오에서 볼 수 있어요.` + `스튜디오로 이동` 링크(기본값).
  - 빈 상태: 제목 `아직 작품이 없어요.` 본문 `첫 작품을 만들면 여기에 모여요.` + 버튼 `새 작품 만들기`(primary, 기존 새 작품 진입 경로). 자동 이동 없음.
  - `세계관 공개`·`작품 정보 편집` 링크는 두지 않는다(D-13).
  - 로딩: 행 스켈레톤 3개. 오류: `작품 목록을 불러오지 못했어요.` + `다시 시도`.

## Interaction Contract

- 저장 피드백: 폼 저장은 sonner 토스트(성공·실패) + 필드 오류는 필드 아래 인라인(`role="alert"`). 토스트는 2.4~4초, 포커스를 가져가지 않는다. 같은 화면에서 저장이 연속 실패해도 입력은 유지.
- pending: 해당 컨트롤만 `disabled`, 라벨은 진행형(`프로필 저장 중…`처럼 `{대상} 저장 중…`), 버튼 폭·행 높이 고정(레이아웃 점프 없음). 중복 제출 방지.
- 페이지 이동: 좌 메뉴는 `Link`(전체 새로고침 없음). 이동 후 포커스는 본문 h2로(`tabIndex=-1`). 스크롤은 맨 위.
- 대화상자(이름 변경 확인·탈퇴): 기존 `dialog` 포커스 트랩, Esc 닫기, 닫힌 뒤 트리거로 포커스 복귀, pending 중 닫기 불가.
- 입력 변경 후 메뉴를 눌러 이탈해도 별도 경고는 없다(기본값; 저장 안 된 변경은 버려진다).
- 다크 모드: 모든 색은 토큰이라 별도 규칙 없음. 현재 메뉴 표시는 두 모드에서 4.5:1 이상 대비 확인.

## Copywriting Contract

| Element | Copy |
| --- | --- |
| 페이지 제목 | `설정` |
| 메뉴 그룹 | `계정`(공통) / `작가`(작가 전용) |
| Primary CTA | `프로필 저장` (프로필) / `토큰 충전` (지갑) / `본인 확인하기` (본인 확인) / `새 작품 만들기` (작품 빈 상태) |
| Empty (작품 0개) | `아직 작품이 없어요.` + `첫 작품을 만들면 여기에 모여요.` + `새 작품 만들기` |
| Empty (결제 0건) | `아직 결제 내역이 없어요.` + `토큰 충전` |
| Error (공통 로드) | `{대상}을 불러오지 못했어요.` + `다시 시도` |
| Error (저장) | `저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.` |
| 이름 잠금 | `작가 이름은 14일에 한 번만 바꿀 수 있어요. {n}일 뒤에 다시 바꿀 수 있어요.` |
| 이름 중복 | `이미 사용 중인 필명입니다.` |
| 이름 길이 | `2~20자로 입력해 주세요.` |
| 이름 변경 확인 | 제목 `작가 이름을 바꿀까요?` / `바꾸면 14일 동안 다시 바꿀 수 없어요.` / `작가 이름 바꾸기` · `취소` |
| 취소 버튼 | `취소`는 대화상자 닫기 전용의 의도적 예외(기존 탈퇴 대화상자와 같은 문구) |
| 본인 확인 | `완료` / `미확인` + `미확인 계정은 유료 회차 발행·랭킹 집계에서 빠져요.` |
| 결제 내역 준비 | `구독 · 결제 내역 보기` + badge `준비 중` |
| 새 작품 기본값 안내 | `새로 만드는 작품에 처음 적용돼요.` / `기존 작품은 각 작품 설정에서 바꿔요.` |
| Destructive confirmation | `계정 탈퇴하기`: 제목 `정말 탈퇴할까요?` + `작품 {n}개, 잔액 {m}토큰이 삭제돼요.` + `확인을 위해 아래에 탈퇴를 입력해 주세요.` + 버튼 `탈퇴하기` (입력이 `탈퇴`일 때만 활성) |

문구는 해요체·짧게, 디자인 설명·기능 홍보 문구 없음. 숫자는 천 단위 쉼표, 날짜 `MM/DD HH:mm`(로컬 시간대).

## Accessibility and States

- 랜드마크: `nav[aria-label="설정 메뉴"]`, `main`, 헤딩 순서 h1(`설정`) → h2(카드). 현재 항목 `aria-current="page"`.
- 모든 클릭·탭 대상 44x44px 이상(메뉴 항목·칩·버튼·스위치·입력), 보이는 포커스 링(`focus-visible:outline-2 outline-offset-2 outline-ring`), 키보드로 메뉴 → 본문 순서 이동 가능, 메뉴가 본문보다 먼저 탭 순서.
- 입력은 `label` 명시 연결, 도움말·오류는 `aria-describedby`, 오류 `role="alert"`, 잠금 입력은 `disabled`와 잠금 사유 텍스트를 함께 둔다(색·아이콘만으로 전달하지 않음).
- 상태 badge는 텍스트 포함, 스위치는 `켜짐`/`꺼짐` 텍스트 병기.
- 360px: 가로 스크롤 없음, 메뉴 칩 내비만 컨테이너 내부 가로 스크롤, 수치 카드 1열, 버튼 행 줄바꿈, 긴 작품 제목은 한 줄 말줄임. 200% 확대에서도 동일.
- 로딩은 영역 높이를 유지하는 스켈레톤, `prefers-reduced-motion`에서 애니메이션 최소화.
- 상태 매트릭스: 독자/작가 x (잠금/비잠금 이름) x (본인 확인 완료/미확인, 25 화면 유무) x (31 링크 유무) x (작품 0/n)를 위 규칙대로 렌더하고, 숨김은 DOM에서 제거한다.

## Registry Safety

| Registry | Blocks Used | Safety Gate |
| --- | --- | --- |
| shadcn official | 기존 설치된 button, badge, dialog, input, label, textarea, switch, separator, sheet, sonner, tooltip, scroll-area | not required |

서드파티 레지스트리·블록·신규 디자인 의존성·네트워크 에셋 없음.

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** checker 6/6 PASS (2026-12-15, revision 1에서 CTA `저장`→`프로필 저장` 등 수정). 2026-12-15 사용자 요청으로 메뉴를 계정/작가 그룹으로 재편(D-14, 작가 전용 화면 `/settings/writer/*`) — 사용자 승인 2026-12-15("검증 끝, 반영해").

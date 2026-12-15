---
phase: 30
slug: author-dashboard
status: approved
reviewed_at: 2026-12-15
mockup: https://claude.ai/artifact/J22VqM5gJT7CkgynN8dvM1
shadcn_initialized: true
preset: base-nova (neutral, lucide)
created: 2026-12-15
---

# Phase 30 — UI Design Contract: 작가 대시보드 (`/studio/dashboard`)

> 출처: 30-CONTEXT.md(D-01..D-16, 확정), 목업 26번 보드 `Dashboard.dc.html`(화면 구성·문구·크기 기준), 보드 30 `StudioEmptyStates.dc.html`(작품 0개), 19-UI-SPEC.md(토큰·타이포·간격 관례), `lib/reader/reading-metrics.ts`(DTO), `app/globals.css`(토큰). 목업의 샘플 수치(달빛 서고 등)와 "최근 30일 기준(샘플)" 문구는 화면에 넣지 않는다(D-02). 목업이 배경 `#f7f7f9`·고정 hex를 쓴 곳은 모두 앱 토큰으로 바꾼다(19-UI-SPEC A6와 동일).

---

## Design System

| Property | Value |
|----------|-------|
| Tool | shadcn (`components.json` 있음) |
| Preset | base-nova, baseColor neutral, cssVariables true (새 preset 없음) |
| Component library | shadcn base-nova. 사용: `Button`, `Badge`, `Tabs`(그래프 모드 전환), `Dialog`(기존 토큰 충전 모달 재사용), `Separator`(작품 카드 `작품 홈으로` 줄 구분선). `Card` 컴포넌트는 없으므로 추가하지 않고 `div`에 `rounded-xl border bg-card p-4` 클래스를 쓴다 |
| Icon library | lucide-react (기존). 사용 아이콘: `ChevronRight`(링크 ›), `Plus`(새 작품 만들기), `Coins`(선택, 토큰), `TriangleAlert`(오류) |
| Font | `--font-sans` (기존 앱 폰트) |
| Chart | 차트 라이브러리 추가 없음. 직접 SVG(`viewBox="0 0 100 100" preserveAspectRatio="none"`, `vector-effect: non-scaling-stroke`, 목업과 동일). 점 마커는 SVG 안의 `preserveAspectRatio=none` 왜곡을 피하려고 SVG 위에 절대 위치한 `div`로 그린다 |

새 shadcn 블록·새 의존성 추가 없음.

---

## Spacing Scale

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | 아이콘-텍스트 간격, KPI 값-라벨 간격 |
| sm | 8px | KPI 칸 gap, 칩 간 gap, 카드 내부 요소 gap, 회차 버튼 gap |
| md | 16px | 카드 padding, 작품 카드 그리드 gap, 통계/오른쪽 열 gap, 모바일 페이지 좌우 padding |
| lg | 24px | 섹션 간격(헤더 / 작품 그리드 / 통계+aside), 데스크톱 페이지 좌우 padding |
| xl | 32px | 빈 상태 패널 상하 padding |
| 2xl | 48px | 페이지 하단 padding |
| 3xl | 64px | 사용 안 함(예약) |

Exceptions (모두 4의 배수):
- 12px: 카드 내부 밀도용 보조 간격(작품 카드 선택 버튼 padding·gap, KPI 칸 `p-3` — 경제 관리 잔액 칸·크레딧 칸도 같은 KPI 칸이다). 목업 26번 보드 값을 유지한다. 이 곳들 외에는 12px를 간격으로 쓰지 않는다.
- 작품 카드 표지 64 x 88px 고정: 포스터 비율(약 3:4)의 최소 표지 크기이며 카드 높이를 정한다.
- 그래프 영역 높이 208px(데스크톱) / 176px(모바일): 목업 210px을 4의 배수로 맞춘 값이고, 모바일은 첫 화면에 KPI와 함께 들어오도록 줄인 값이다. 왼쪽 y축 여백 40px은 `100%` 라벨이 들어가는 폭이다.
- 오른쪽 열 폭 320px 고정(`lg` 이상): 목업 값. 경제 관리 버튼 문구(`외부 API 키(BYOK) 등록·관리`)가 한 줄에 들어가는 최소 폭이다.
- 페이지 최대 폭 1240px: 목업 값. 와이드 화면에서 그래프가 과하게 늘어나지 않게 한다.
- 컨트롤 높이 36px(세그먼트 탭, 데스크톱)·40px(메인 버튼, 데스크톱): 목업의 34px·40px 보조 컨트롤을 4의 배수로 맞춘 값. 아래 터치 대상 규칙에 따라 모바일에서는 44px로 올린다.
- 터치 대상 하한 44px(`min-h-11 min-w-11`): 모바일(`<md`)의 세그먼트 탭, 회차 버튼, 작품 카드 선택 영역, 카드 안 `작품 홈으로` 링크, 버튼 전부. 데스크톱(`md` 이상)은 보조 컨트롤(회차 버튼 32px, 세그먼트 탭 36px, 메인 버튼 40px)만 줄일 수 있다.

---

## Typography

크기 4종, 굵기 2종(400 / 600).

| Role | Size | Weight | Line Height | 사용처 |
|------|------|--------|-------------|--------|
| Body | 14px | 400 | 1.5 | 보조 설명(`sub`), 카드 두 번째·세 번째 줄, 칩 보조 문구, 버튼 라벨(600) |
| Label | 12px | 400 (칩·x/y축 숫자는 600) | 1.5 | KPI 라벨, 칩, 축 눈금, 회차 버튼, 보조 링크 안내 |
| Heading | 16px | 600 | 1.2 | 섹션 제목 `{작품} · 통계`·`경제 관리`·`이번 달 작가 크레딧`, 작품 카드 제목, `상세 보기 ›` 류 링크(600) |
| Display | 22px | 600 | 1.2 | 페이지 h1 `내 작품`, KPI 숫자 4개, 경제 관리 잔액·크레딧 숫자 |

시안의 11·13·15·18px는 가장 가까운 선언 크기로 흡수한다(11→12, 13→14, 15→16, 18→22). 칩은 12px/600.

---

## Color

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `--background` | 페이지 배경 |
| Secondary (30%) | `--card` + `--border`, `--muted` | 작품 카드, 통계 카드, aside 카드, KPI 칸(`bg-muted/50`), 회색 칩(`secondary`), 빗금 표지 자리표시 |
| Accent (10%) | `--primary` indigo-600 | 아래 목록만 |
| Destructive | `--destructive` | 가장 크게 하락한 지점의 점 마커 1개, 오류 아이콘. 파괴 동작 없음 |
| Warning (의미색 예외) | amber-100 배경 / amber-800 글자 | 하락 인사이트 칩, `표본 적음` 보조 칩(19-UI-SPEC의 amber 예외와 같은 방식) |

본문은 `--foreground`, 보조는 `--muted-foreground`(흰 배경 기준 4.5:1 이상. `bg-muted/50` 위 라벨이 4.5:1 미만이면 `text-foreground/70`으로 올린다).

Accent reserved for:
1. `새 작품 만들기` 주 버튼, `토큰 충전` 주 버튼, 작품 0개 빈 상태의 주 CTA
2. 선택된 작품 카드의 테두리(`border-primary`)와 옅은 배경(`bg-primary/5`)
3. 연재 상태 칩 `연재중`(`bg-primary/10 text-primary` 계열 indigo 칩)
4. 그래프 선과 면(선 `--primary`, 면 `--primary` 12% 투명), 선택된 회차 버튼 배경
5. `상세 보기 ›` · `정산·수익 내역 보기 ›` · `작품 홈으로 ›` 링크 글자, 포커스 링(`--ring`)

KPI 칸, 일반 칩(`완결`·`임시저장`·무료/유료), 세그먼트 탭 선택 상태(`bg-foreground text-background`, 목업의 검정 선택 버튼)는 accent를 쓰지 않는다. 한 화면에 indigo 외 강조색은 없다(빨강 점·amber 칩은 의미색).

---

## Layout and Interaction Contract

### 구성 (데스크톱, `lg` 1024px 이상)

**주 시선 지점(focal point):** 선택한 작품의 KPI 4개 줄과 그래프의 가장 크게 하락한 지점 마커(빨간 점 + amber 칩). 나머지 요소는 이 둘을 받치는 보조 위치다.

페이지: `main` 최대 폭 1240px 가운데 정렬, 좌우 padding 24px, 상 24px / 하 48px, 섹션 간격 24px. 상단 `SiteHeader`는 `app/studio/layout.tsx`가 이미 그리므로 목업 상단 바(로고·토큰 알약·아바타)는 다시 만들지 않는다.

1. **Breadcrumb**: `내 스튜디오 / 대시보드`(14px, `nav aria-label="현재 위치"`, `내 스튜디오`는 `/studio` 링크, `대시보드`는 `aria-current="page"` 600).
2. **페이지 헤더 행**: 왼쪽 h1 `내 작품`(22px/600), 오른쪽 `+ 새 작품 만들기` 주 버튼(h 40px, `/studio/works/new`). 좁으면 줄바꿈.
3. **작품 카드 그리드**: `grid-template-columns: repeat(auto-fit, minmax(280px, 1fr))`, gap 16px. 섹션 제목은 `sr-only h2` `작품 목록`.
4. **통계 + aside 2열**: `grid-template-columns: minmax(0, 1fr) 320px`, gap 16px, `align-items: start`.
   - 왼쪽 통계 카드(1개).
   - 오른쪽 aside: `경제 관리` 카드, 그 아래 `이번 달 작가 크레딧` 카드(카드 사이 간격은 통계/오른쪽 열 gap과 같은 16px).

### 작품 카드 (D-05..D-09)

카드 = `div.rounded-xl.border.bg-card` 래퍼 하나. 안에 (a) 선택용 `button`이 래퍼의 위쪽 전체를 차지하고, (b) 래퍼 맨 아래 한 줄에 `작품 홈으로 ›` 링크(`/studio/{workId}`)를 둔다. 링크와 버튼은 형제이며 중첩하지 않는다(링크 안 버튼·버튼 안 링크 금지). 링크 줄은 border-top 1px, 높이 44px, 14px/600 indigo.

선택 버튼 내용(왼쪽 표지, 오른쪽 텍스트, gap·padding은 12px 예외값):
- 표지 64 x 88px, 모서리 8px. 이미지 없으면 `repeating-linear-gradient(45deg, muted 0 8px, background 8px 16px)` 빗금. 이미지는 `object-cover`, `alt=""`(장식, 제목이 같은 영역에 있음).
- 칩 줄(gap 8px): 연재 상태 칩 + 무료/유료 칩(12px/600).
  - 연재 상태(D-06): 공개 회차 0개 → `임시저장`(회색), 아니면 `serial_status`: `ongoing` → `연재중`(indigo), `completed` → `완결`(회색).
  - 무료/유료(D-07): 공개 회차 중 `price_tier`가 있는 첫 회차가 N화면 `유료 {N}화~`, 없으면 `무료`, 공개 회차 0개면 `미정`(모두 회색).
- 제목(16px/600, 한 줄 말줄임, `title` 속성에 전체 제목).
- 14px muted: `최신 {N}화 · {M}월 {D}일 업데이트`. 공개 회차 0개면 `아직 공개한 회차가 없어요`.
- 14px muted: `연독률 {X}% · 완독률 {Y}%`. 값이 null이거나 `sampleSufficient=false`면 숫자 자리에 `—`(D-09). 둘 다 `—`여도 문구 틀은 유지한다.

상태:
- 기본 `border-border`, hover `bg-muted/50`, 포커스 `focus-visible:ring-3 ring-ring/50`.
- 선택: 래퍼 `border-primary bg-primary/5 ring-1 ring-primary`(목업의 inset 1px 테두리 대응), 선택 버튼에 `aria-pressed="true"`. 비선택은 `aria-pressed="false"`. 카드 선택은 페이지 이동이 없다(D-08).
- 첫 진입 선택은 최근 업데이트 작품. 선택은 URL `?work={workId}`에 `history.replaceState`(또는 `router.replace(..., { scroll: false })`)로 반영하고, 유효하지 않은 `work`는 첫 진입 규칙으로 되돌린다(구현 방식은 계획 재량).
- 작품이 많으면(예: 20개 이상) 그리드가 길어지는 것을 허용한다. 카드 영역 내부 스크롤은 두지 않는다.

### 통계 카드 (D-10..D-13)

카드 내부 gap 16px.

**머리 행**(flex, 줄바꿈 허용, 양끝 정렬):
- 왼쪽: h2 `{작품 제목} · 통계`(16px/600, 말줄임) + 14px muted `스크롤 끝까지 읽은 독자의 비율이에요. 전체 기간 기준.`
- 오른쪽: 그래프 모드 세그먼트(아래 "그래프 모드 전환").

**KPI 4개**: `dl`로 구성(각 칸 `div`: `dd` 값 22px/600 위, `dt` 라벨 12px muted 아래 — 시각 순서와 읽기 순서를 맞추려고 마크업은 `dt`→`dd`이고 CSS `flex-col-reverse`를 쓴다). 칸: `rounded-lg border bg-muted/50 p-3`. 4열(`lg`), 모바일·태블릿(`<lg`)은 2x2, gap 8px.

| 순서 | 라벨 | 값 | 비고 |
|---|---|---|---|
| 1 | `연독률 (다음 화로 이어 읽음)` | `{n}%` 정수 반올림 | null이면 `—` |
| 2 | `평균 완독률` | `{n}%` | null이면 `—` |
| 3 | `누적 조회` | `48,210`(ko-KR 천 단위) | 공개 회차 `view_count` 합 |
| 4 | `선호작` | `3,128` | 작가 전용 RPC |

표본 보조 문구: 도달 독자 1~4명이면 KPI 1·2 칸 아래(또는 KPI 줄 아래 한 줄)에 amber 보조 칩 `독자 {N}명 기준 · 표본 적음`을 한 번만 보인다(D-10: 숫자는 그대로 보임). 5명 이상이면 `독자 {N}명 기준`만 14px muted로 KPI 줄 아래에 둔다. 도달 독자 0명이면 값은 `—`, 표본 문구 대신 `데이터 없음` 상태(아래)를 쓴다.

**인사이트 줄**: amber 칩(`{인사이트}`) + 14px muted 보조 문구, flex 줄바꿈, gap 8px. 문구는 "가장 크게 하락한 지점" 절 참조.

**그래프 영역**: 높이 208px(모바일 176px), `border-left`·`border-bottom` 1px `--border`, 왼쪽 여백 40px(y축 라벨 자리), 중앙 50% 점선 1px(`border-dashed`). y축 라벨 `100%` / `50%` / `0`(12px muted). 선 2px `--primary`, 면은 선 아래 `--primary` 12%. 마커: 12px 원, `--destructive`, 흰 2px 테두리, 중심을 점에 맞춘다.

**그래프 아래 영역**: 모드별로 다르다(아래).

### 그래프 모드 전환 (세그먼트)

shadcn `Tabs`(base-nova) 사용: `TabsList` 라벨 `그래프 종류`(`aria-label`), 탭 둘: `회차별 완독률`(기본), `회차 내 이탈 구간`. 그래프 영역과 그 아래 영역이 `TabsContent`(role `tabpanel`, `aria-labelledby` 연결). 방향키 이동·Home/End는 Tabs 기본 동작을 쓴다. 스타일: 비선택 `bg-card border`, 선택 `bg-foreground text-background`(accent 아님). 높이 데스크톱 36px, 모바일 44px.

탭 전환·회차 버튼 클릭은 제어 모드(`value` 상태)로 구현한다: `회차별` 탭 아래 회차 버튼을 누르면 `회차 내 이탈 구간` 탭으로 바뀌고 그 회차가 선택된다(D-11). 작품 카드를 바꾸면 모드는 `회차별 완독률`로, 선택 회차는 해당 작품의 마지막 공개 회차로 초기화한다(목업은 7화였으나 데이터 의존이라 고정값을 쓰지 않는다).

### 모드 1 — 회차별 완독률 (D-11, D-12)

- 데이터: 공개 회차를 `orderIndex` 오름차순으로 N개. 점 i의 값 = `work_chapter_metrics[i].completionRate`(0~1)를 0~100%로.
- x 위치: `(i + 0.5) / N` x 100%(목업과 같다). y 위치: `100 - value`.
- `completionRate === null`인 회차(도달 0): 그 점을 그리지 않고 선을 끊는다(SVG에서 null 구간마다 별도 `polyline`/`path`). 면도 구간별로 닫는다. 단독 점(앞뒤가 모두 null/가장자리)은 4px 점만 찍는다. 공개 회차가 1개면 선 없이 점 1개, 하락 계산 없음.
- 가장 큰 하락(D-12): 인접한 두 회차(i-1, i)가 모두 non-null일 때만 `d = value[i-1] - value[i]`를 계산. `d`가 최대인 쌍의 뒤쪽 점 i에 마커. 동률이면 앞쪽(작은 i). 정수 %p로 반올림해 `d < 1`이면 마커·하락 칩을 내지 않고 `뚜렷한 하락이 없어요`(회색 칩)를 보인다.
- 인사이트: 칩 `{n}화에서 {X}%p 하락`(n = 마커 점 회차의 순서 번호, 공개 회차 정렬 기준 1부터 — 구현 시 회차 목록 화면의 번호 표기와 같은 값을 쓴다) + 보조 `이 회차 앞뒤의 전개나 분량을 살펴보세요.`
- 아래 영역: 회차 버튼 줄(`flex-wrap`, gap 8px, 왼쪽 여백 40px) — 버튼 라벨 `{n}화`, 12px, 클릭 시 이탈 구간 탭으로 전환. 버튼마다 `aria-label="{n}화 이탈 구간 보기, 완독률 {X}%"`(null이면 `완독률 없음`). 그 아래 12px muted 한 줄: `회차를 누르면 \`회차 내 이탈 구간\`에서 그 회차의 스크롤 위치별 이탈을 볼 수 있어요.` (백틱은 문구 안에서 그대로 `회차 내 이탈 구간`을 감싸는 따옴표 역할 — 화면에는 백틱을 표시하지 않고 `회차 내 이탈 구간`을 600 굵기로만 강조.)
- x축 눈금: 회차 수가 많아 라벨을 겹치지 않게 하려고 x축 라벨은 두지 않는다(회차 버튼이 x축 역할).

### 모드 2 — 회차 내 이탈 구간 (D-11, D-12)

- 데이터: 선택 회차의 `chapter_dropoff`: `reached`, `completed`, `buckets[0..19]`. 회차 전환 시 요청(또는 선로딩).
- 남은 독자 비율 곡선 유도: 점 21개 `k = 0..20`을 그린다.
  - `remaining[k] = (reached - sum(buckets[0..k-1])) / reached` x 100 (`k = 0`이면 100%).
  - `remaining[20] = (reached - sum(buckets[0..19])) / reached` = `completed / reached`(끝까지 읽은 비율, 검증기 불변식 `sum(buckets) = reached - completed`로 보장).
  - 따라서 곡선은 100%에서 시작해 단조 비증가하며 마지막 점이 이 회차 완독률이다.
- x 위치: `k * 5%`(점 0 = 본문 시작, 점 20 = 본문 끝)이므로 x축 라벨 `본문 시작 · 25% · 50% · 75% · 본문 끝`(12px muted, `justify-between`)이 정확히 맞는다. 라벨 25%/50%/75%는 점 5/10/15에 대응. y = `100 - remaining[k]`.
- 가장 큰 하락: `drop[k] = buckets[k] / reached x 100`(= `remaining[k] - remaining[k+1]`), `k = 0..19`. 최대 `drop`을 갖는 k에 대해 마커를 점 `k+1`(하락이 끝난 점, 즉 `x = (k+1) x 5%`)에 둔다. 동률이면 가장 앞 k. 정수 %p로 반올림해 `X < 1`이면 마커 없이 `뚜렷한 이탈 구간이 없어요`.
- 인사이트: 칩 `{P}% 지점에서 {X}%p 이탈`(P = `(k+1) x 5`, X = 반올림한 `drop[k]`) + 보조 `{n}화 본문에서 독자가 가장 많이 떠난 위치예요. 해당 문단을 살펴보세요.`(n = 선택 회차 번호). 의미: 독자 중 X%가 본문 P% 지점에 도달하기 전에 읽기를 멈췄다.
- 아래 영역: x축 라벨 줄 + `회차:` 라벨 + 회차 번호 버튼 줄(숫자만, `flex-wrap`, 선택된 버튼 `bg-primary text-primary-foreground` 600, `aria-pressed`). 버튼 크기 데스크톱 32 x 32px / 모바일 44 x 44px.
- 도달 독자가 있지만 5명 미만이면 인사이트 줄 옆에 amber 칩 `독자 {N}명 기준 · 표본 적음`.

### 경제 관리 카드 (D-14)

- 머리 행: h2 `경제 관리`(16px/600) 왼쪽, 오른쪽 `상세 보기 ›`(링크 또는 `준비 중`, 아래 "준비 중 링크").
- 잔액 칸(KPI 스타일): 값 `{n} 토큰`(22px/600, ko-KR 쉼표) + 라벨 `노벨 토큰 잔액 · 독자·작가 공용 지갑`(12px muted).
- 버튼 3개를 세로로(gap 8px, 전체 폭, 높이 40px / 모바일 44px):
  1. `토큰 충전` 주 버튼 — 기존 `token-topup-dialog.tsx` 충전 모달을 열고 헤더와 같은 흐름·같은 결제 미연동 상태를 쓴다(새 모달 없음). 모달이 닫히면 포커스를 이 버튼으로 돌려준다.
  2. `외부 API 키(BYOK) 등록·관리` 아웃라인 버튼(Link) — `/studio/settings/ai-providers`(경로 상수 모듈 한 곳).
  3. `현금 환전 (준비 중)` 비활성 버튼(`disabled`, `bg-muted text-muted-foreground`).
- 안내 14px muted: `현금 환전은 현재 범위 밖이에요. 유료 회차 수익은 아래 크레딧으로 쌓여요.`

### 이번 달 작가 크레딧 카드 (D-03, D-15)

- h2 `이번 달 작가 크레딧`.
- KPI 칸: 값 `+{n} 토큰`(22px/600, 쉼표), 라벨 `유료 회차 소장·대여 (작가 90% 잠정)`(12px muted). 크레딧이 0이면 `+0 토큰`. 계정 전체 합계이며 작품 선택과 무관하게 바뀌지 않는다.
- 링크 `정산·수익 내역 보기 ›`(14px/600 indigo, 또는 `준비 중`).

### 준비 중 링크 (D-04)

31·32 경로는 상수 모듈 한 곳에서 가져온다. 대상 화면이 아직 없으면(상수 값이 `null`) 링크를 렌더하지 않고 `<span aria-disabled="true">` 안에 14px/600 `--muted-foreground` 텍스트 + `준비 중` 회색 칩을 둔다: 예 `상세 보기 ›` 자리에 `상세 보기` + 칩 `준비 중`. 탭 포커스·클릭 대상이 아니다(링크가 아님). BYOK는 항상 활성 링크(`/studio/settings/ai-providers`). 대상 화면이 생기면 상수만 바꾸면 되고 컴포넌트 변경은 없다.

### 진입 동선 (D-01, D-16)

- `/studio` 작품 목록 헤더 행에 `대시보드` 보조(아웃라인) 링크 버튼을 `새 작품 만들기` 왼쪽에 추가(`/studio/dashboard`). 기존 작품 목록은 그대로 둔다.
- `components/layout/account-panel.tsx`의 스튜디오 항목(`href=isWriter ? '/studio' : '/write/start'`) 바로 아래에 writer에게만 `대시보드` 항목을 둔다. 배치 확정은 Phase 32와 맞춘다(항목 하나만 추가).

### 모바일 (`<lg`, 목업 없음 — CONTEXT 재량)

- 1열 세로 순서: breadcrumb → 헤더 행(h1 + `새 작품 만들기` 전체 폭 버튼 가능) → 작품 카드 → 통계 카드 → 경제 관리 카드 → 이번 달 작가 크레딧 카드. 오른쪽 aside 열은 통계 아래로 쌓이고 폭 100%.
- 페이지 좌우 padding 16px. 작품 카드 그리드는 `auto-fit minmax(280px, 1fr)`이 자연스럽게 1열(폰)·2열(태블릿)이 된다. 카드 가로폭이 좁아도 표지 64px은 유지하고 텍스트가 줄어든다.
- KPI 2x2. 그래프 높이 176px, y축 라벨 여백 40px 유지.
- 터치 대상 44px 하한 적용(위 "Exceptions"). 회차 버튼이 많으면 줄바꿈으로 2줄 이상 늘어난다(가로 스크롤 금지).
- 머리 행의 탭은 제목 아래 줄로 내려가 전체 폭(`grid-cols-2`)을 쓴다.

### 상태

| 상태 | 처리 |
|------|------|
| 로딩 (첫 진입) | 서버 컴포넌트가 작품 목록·선택 작품 지표·aside 데이터를 `Promise.all`로 읽는다. 별도 스피너 없이 렌더. 선택 작품 전환·회차 전환 시 클라이언트 요청이 걸리는 동안 해당 영역(통계 카드 본문 또는 그래프 영역)에 스켈레톤(`animate-pulse bg-muted rounded`, `motion-reduce:animate-none`)을 보이고 컨테이너에 `aria-busy="true"`. 카드 그리드·aside는 그대로 유지 |
| 데이터 없음 | 작품에 공개 회차 0개, 또는 도달 독자 0명(모드 1), 또는 선택 회차의 `reached = 0`(모드 2): 그래프 자리에 회색 칩 `데이터 없음` + 14px muted `발행한 회차가 생기면 통계가 쌓여요.` (모드 2 회차 `reached=0`이면 보조 문구만 `이 회차는 아직 읽은 독자가 없어요.`). KPI 1·2는 `—`, KPI 3·4는 0이면 `0`. 마커·인사이트 칩 없음. 선·축은 그리지 않고 점선 가이드만 둔다 |
| 표본 적음 | 도달 독자 1~4명: 값은 보이고 amber 칩 `독자 {N}명 기준 · 표본 적음`(통계 카드). 작품 카드의 비율은 `—`(D-09, 공개 요약 규칙) |
| 작품 0개 | 통계·카드 그리드 영역 전체를 보드 30 빈 상태 패널 하나로 대체(아래). 오른쪽 aside(경제 관리·크레딧)는 계정 단위라 그대로 보인다(아래 가정 A1) |
| 작품 목록 조회 실패 | 카드 그리드 자리에 오류 블록(`TriangleAlert` + 제목 + 설명 + `다시 시도` 버튼). aside는 독립적으로 렌더 |
| 통계 RPC 실패(선택 작품) | 통계 카드 본문에 오류 블록. 카드 그리드·aside는 정상. 작품 카드의 비율은 `—` |
| 회차 내 이탈 RPC 실패 | 그래프 영역만 오류 블록(`이 회차의 이탈 구간을 불러오지 못했어요.` + `다시 시도`). 다른 회차 버튼은 계속 동작 |
| 잔액 조회 실패 | 잔액 칸 값 `—`, 라벨 대신 `잔액을 확인하지 못했어요`. `토큰 충전`·링크는 동작 |
| 크레딧 RPC 실패 | 값 `—`, 라벨 대신 `크레딧을 확인하지 못했어요`. 링크는 그대로 |
| 31/32 대상 없음 | `준비 중` 비활성 표기(위 절) |

작품 0개 빈 상태 패널(보드 30, `StudioEmptyStates.dc.html` 행 `대시보드 · 작품 그리드`): `rounded-xl border bg-card`, 상하 padding 32px, 가운데 정렬, 책 아이콘(lucide `BookOpen` 40px muted), h2 `아직 작품이 없어요`(16px/600), 14px muted `첫 작품을 만들고 설정집과 회차를 쓰기 시작해 보세요.`, 주 버튼 `+ 새 작품 만들기`(`/studio/works/new`). 보드 30의 보조 버튼 `에디터 먼저 둘러보기`는 이 phase에 대응 경로가 없으므로 넣지 않는다(가정 A2). 자동 이동 없음.

### 접근성

- **구조**: h1 `내 작품` 하나. h2: `작품 목록`(sr-only), `{작품} · 통계`, `경제 관리`, `이번 달 작가 크레딧`. 오른쪽 열은 `aside aria-label="경제 관리와 크레딧"`.
- **작품 카드 선택**: 선택 `button`에 `aria-pressed`, 접근 가능한 이름 = 제목 + 상태·가격 칩 + 통계 문구가 이어 읽히도록 칩·문구를 같은 버튼 안에 둔다. `작품 홈으로 ›`는 별도 링크이고 `aria-label="{제목} 작품 홈으로"`. 선택 변경 시 통계 카드 본문에 `aria-live="polite"`(제목·KPI 변경을 안내하되 그래프 전체를 읽지 않도록 `h2`와 KPI 영역에만 적용)를 건다.
- **세그먼트**: shadcn `Tabs`(`tablist`/`tab`/`tabpanel`, `aria-selected`, 방향키·Home/End). `TabsList`에 `aria-label="그래프 종류"`.
- **차트 텍스트 대안**: SVG에 `role="img"`와 요약 `aria-label`을 둔다. 요약 문구 예: 모드 1 `회차별 완독률 꺾은선 그래프. 공개 {N}개 회차, 가장 높은 {n1}화 {a}%, 가장 낮은 {n2}화 {b}%. {인사이트 칩 문구}`, 모드 2 `{n}화 본문 위치별 남은 독자 비율 곡선. 본문 시작 100%, 본문 끝 {c}%. {인사이트 칩 문구}`. null 회차가 있으면 `{k}개 회차는 데이터 없음`을 덧붙인다. 같은 패널에 `sr-only` 데이터 표(`caption`, 회차별 `{n}화 / 도달 / 완독 / 완독률`, 또는 5% 단위 `위치 / 남은 독자 비율 / 해당 구간 이탈 %p`)를 둔다. 마커의 의미는 색에만 의존하지 않고 인사이트 칩 텍스트로 전달한다(칩은 `role="status"`가 아닌 일반 텍스트이되, 모드·회차가 바뀌면 `aria-live="polite"` 영역에 포함).
- **회차 버튼**: `aria-label`에 완독률 값을 포함(위 모드 1). 모드 2의 회차 번호 버튼은 `aria-pressed`와 `aria-label="{n}화"`.
- **터치 대상**: 모바일 모든 대화형 요소 최소 44 x 44px(위 Exceptions). 데스크톱 최소 32px.
- **포커스**: 전 대화형 요소 `focus-visible:ring-3 ring-ring/50`. 모달 닫힘 후 트리거로 복귀.
- **비활성**: `준비 중` 항목은 `aria-disabled="true"`이고 링크가 아니므로 탭 순서에서 빠진다(텍스트는 스크린리더가 읽는다). `현금 환전` 버튼은 `disabled`.
- **색 대비**: 모든 텍스트 4.5:1 이상, 선·점·그래프 요소는 비텍스트 3:1 이상(indigo-600 on white, destructive on white). amber 칩 amber-800 on amber-100 4.5:1 이상.
- **움직임**: 스켈레톤 pulse 외 애니메이션 없음, `prefers-reduced-motion`에서 pulse 제거.

---

## Copywriting Contract

| Element | Copy |
|---------|------|
| 페이지 h1 | `내 작품` |
| Breadcrumb | `내 스튜디오 / 대시보드` |
| Primary CTA | `+ 새 작품 만들기` |
| 보조 진입 링크 (`/studio` 헤더) | `대시보드` |
| 계정 메뉴 항목 | `대시보드` |
| 카드 링크 | `작품 홈으로 ›` |
| 연재 상태 칩 | `연재중` / `완결` / `임시저장` |
| 무료/유료 칩 | `무료` / `유료 {N}화~` / `미정` |
| 카드 줄 2 | `최신 {N}화 · {M}월 {D}일 업데이트` (공개 회차 없음: `아직 공개한 회차가 없어요`) |
| 카드 줄 3 | `연독률 {X}% · 완독률 {Y}%` (값 없음: `—`) |
| 통계 제목 | `{작품 제목} · 통계` |
| 통계 설명 | `스크롤 끝까지 읽은 독자의 비율이에요. 전체 기간 기준.` |
| 탭 | `회차별 완독률` / `회차 내 이탈 구간` |
| KPI 라벨 | `연독률 (다음 화로 이어 읽음)` / `평균 완독률` / `누적 조회` / `선호작` |
| 표본 문구 | `독자 {N}명 기준` / `독자 {N}명 기준 · 표본 적음` |
| 하락 칩 (모드 1) | `{n}화에서 {X}%p 하락` |
| 하락 보조 (모드 1) | `이 회차 앞뒤의 전개나 분량을 살펴보세요.` |
| 하락 칩 (모드 2) | `{P}% 지점에서 {X}%p 이탈` |
| 하락 보조 (모드 2) | `{n}화 본문에서 독자가 가장 많이 떠난 위치예요. 해당 문단을 살펴보세요.` |
| 하락 없음 | `뚜렷한 하락이 없어요` (모드 2: `뚜렷한 이탈 구간이 없어요`) |
| 회차 안내 (모드 1 하단) | `회차를 누르면 \`회차 내 이탈 구간\`에서 그 회차의 스크롤 위치별 이탈을 볼 수 있어요.` (표시는 백틱 없이 `회차 내 이탈 구간` 600 굵기) |
| x축 (모드 2) | `본문 시작` · `25%` · `50%` · `75%` · `본문 끝` |
| 회차 선택 라벨 (모드 2) | `회차:` |
| Empty (그래프) | 칩 `데이터 없음` + `발행한 회차가 생기면 통계가 쌓여요.` |
| Empty (회차 독자 없음) | `데이터 없음` + `이 회차는 아직 읽은 독자가 없어요.` |
| Empty (작품 0개) | `아직 작품이 없어요` / `첫 작품을 만들고 설정집과 회차를 쓰기 시작해 보세요.` / `+ 새 작품 만들기` |
| 경제 관리 제목·링크 | `경제 관리` / `상세 보기 ›` (없으면 `상세 보기` + `준비 중`) |
| 잔액 | `{n} 토큰` + `노벨 토큰 잔액 · 독자·작가 공용 지갑` |
| 버튼 | `토큰 충전` / `외부 API 키(BYOK) 등록·관리` / `현금 환전 (준비 중)` |
| 환전 안내 | `현금 환전은 현재 범위 밖이에요. 유료 회차 수익은 아래 크레딧으로 쌓여요.` |
| 크레딧 | 제목 `이번 달 작가 크레딧` / 값 `+{n} 토큰` / 라벨 `유료 회차 소장·대여 (작가 90% 잠정)` / 링크 `정산·수익 내역 보기 ›` (없으면 `정산·수익 내역 보기` + `준비 중`) |
| Error (통계) | 제목 `통계를 불러오지 못했어요` / 설명 `잠시 후 다시 시도해 주세요. 계속되면 새로고침해 주세요.` / 버튼 `다시 시도` |
| Error (회차 이탈) | `이 회차의 이탈 구간을 불러오지 못했어요.` + `다시 시도` |
| Error (작품 목록) | 제목 `작품을 불러오지 못했어요` / 설명 `새로고침해 주세요.` / 버튼 `다시 시도` |
| Error (잔액·크레딧) | `잔액을 확인하지 못했어요` / `크레딧을 확인하지 못했어요` (값 `—`) |
| Destructive confirmation | 없음. 이 화면에는 삭제·되돌릴 수 없는 동작이 없다 |

숫자 포맷: 천 단위 쉼표(`toLocaleString('ko-KR')`), 비율은 정수 %(반올림), 날짜는 `{M}월 {D}일`(0 채움 없음, KST 기준).

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | 기존 `button`, `badge`, `tabs`, `dialog`(충전 모달 재사용), `separator`. 새 블록 추가 없음 | not required |
| third-party | 없음 | not applicable |

---

## Assumptions (CONTEXT.md가 열어 둔 부분을 이 spec이 정한 값)

- A1. **(사용자 확정 2026-12-15: 오른쪽 열은 남긴다)** 작품 0개일 때 "대시보드 전체 빈 상태"(D-13)는 작품 그리드+통계 영역을 빈 상태 패널로 대체하되, 계정 단위인 오른쪽 열(잔액·충전·크레딧)은 남긴다(충전·BYOK는 작품 없이도 쓸 수 있음). 데스크톱은 패널이 왼쪽 열을, 모바일은 패널이 먼저 오고 aside가 아래에 온다.
- A2. 보드 30의 보조 버튼 `에디터 먼저 둘러보기`는 이 phase에서 가리킬 실제 경로가 없어 넣지 않는다.
- A3. 그래프 모드 2는 점 21개(`k = 0..20`, 마지막 = 완독률)로 그린다. CONTEXT D-11은 구간 k의 값만 정의했고(20점), x축 눈금과 정확히 맞추려고 끝점을 추가했다. 20점만 쓰는 구현이어도 마커 규칙(`buckets[k] / reached`)은 같다.
- A4. 마커·인사이트 임계: 하락이 정수 %p 기준 1 미만이면 "뚜렷한 하락 없음". 동률은 앞쪽 우선.
- A5. 회차 번호 `{n}화`는 공개 회차를 `orderIndex` 순으로 센 1부터의 순번이며, 회차 목록 화면에 표기되는 번호와 다르면 후자를 따른다(계획 단계에서 확인).
- A6. 선택 작품 URL 반영(`?work=`)과 그래프 모드·회차는 클라이언트 상태(URL에 넣지 않음). 계획 재량으로 `?view=`·`?chapter=`를 추가해도 UI 계약은 변하지 않는다.
- A7. 목업의 상단 바(로고·토큰 알약·독자 화면 링크·아바타)는 기존 `SiteHeader`가 대신한다. 헤더의 토큰 알약과 aside 잔액이 같은 지갑 값이므로 충전 후 둘 다 갱신되어야 한다(구현 시 같은 상태 소스 사용).
- A8. 색은 목업 hex 대신 토큰으로: indigo-600 → `--primary`, `#e4e4e7` → `--border`, `#f4f4f5` → `--muted`, 빨강 점 → `--destructive`, 노랑 칩 → amber-100/800(19-UI-SPEC 선례).

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS (1회 수정: 12px 예외 명시)
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-12-15 (gsd-ui-checker, sonnet, 2회차). 목업 Artifact: https://claude.ai/artifact/J22VqM5gJT7CkgynN8dvM1 (저장소 사본 `mockups/`).

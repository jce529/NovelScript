# Phase 23: 독자용 랭킹 목록 - Research

**Researched:** 2026-12-13
**Domain:** Postgres 스냅샷 집계(pg_cron 예약) + Next.js 16 서버 페이지 + 기존 독자 목록 컴포넌트 재사용
**Confidence:** HIGH (코드·마이그레이션 직접 확인) / MEDIUM (pg_cron 호스팅 세부, 아래 Assumptions Log)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- **D-01:** 순위는 Phase 26 데이터(완독률·연독률)로 매긴다. 현행 `computeTrendingScores`(조회·좋아요·다음화 이동률)는 랭킹에서 쓰지 않는다(홈 피드·연재 목록 인기 정렬은 이 phase 범위 밖).
- **D-02:** 기본 정렬 `종합` = 완독률과 연독률의 **50:50 평균에 도달 독자 수(로그) 보정**을 곱한 점수. 가중치·보정식은 상수 한 곳(정렬 키 함수)에 두고 값만 교체 가능하게 한다. 정확한 보정식은 plan에서 확정(소수 독자 100% 작품이 위로 쏠리지 않는 것이 요건).
- **D-03:** 정렬 셀렉트는 `종합`·`완독률`·`연독률` 3종.
- **D-04:** 카드 배지는 `연독률 N%`. 표본 부족(도달 독자 5명 미만, 26의 `null`)이면 배지를 그리지 않는다. 표본 부족 작품은 **순위에서 제외**한다(빈 목록은 안내 카드).
- **D-05:** 제외 규칙(작가 본인·미인증·삭제 프로필)은 26의 집계 규칙을 그대로 따른다.
- **D-06:** `기간` 셀렉트는 `주간`·`월간`·`전체`. 서브 행 `주간 랭킹`의 기본값은 주간.
- **D-07:** 주간 = **지난주(월~일, KST) 확정**, 월간 = **지난달 확정**, 전체 = 누적. 세 기간 모두 **월요일 0시(KST)에 갱신**되는 스냅샷(순위표 테이블)을 읽는다. 목업 문구 `매주 월요일 갱신`과 일치.
- **D-08:** 스냅샷은 **예약 작업(pg_cron)** 이 월요일 0시에 계산·저장한다. 공유 DB에서 pg_cron 활성화·스케줄 등록은 **사용자가 직접** 한다(CONTEXT에 선행 조건으로 명시). 실행 전 스냅샷이 없으면 안내 카드(비어 있음)로 처리.
- **D-09:** 기간 안의 읽기 기록 판정: 회차를 기간 안에 열었거나(`opened_at`) 완독한(`completed_at`) 기록. 완독은 기간 안 완독만, 연독은 기간 안 완독자 중 다음 회차를 연 사람(시점 제한 없음, 26 D-04). 작품 지표는 26의 도달자 가중 합산 방식과 같은 정의를 쓰되 기간 필터를 얹는다(26 RPC를 재사용할지 기간용 새 함수를 둘지는 plan에서 결정).
- **D-10:** `주간 랭킹` — 위 규칙의 전체 작품 순위.
- **D-11:** `루키 쿼터존` — 공개 회차 10화 이상 **또는** 5만 자 이상이고 **연재 시작일(첫 공개 회차 `published_at`)이 90일 이내**인 작품만, 같은 종합 점수로 줄 세운다(상수 둘: 90일, 10화/5만 자). 비면 구역을 숨기지 않고 안내 카드(16번 보드).
- **D-12:** `명예의 전당` — 이 phase에서는 **준비 안내 셸만**. 서브 행은 연결하되 안내 카드 + 랭킹 보기 버튼. 리뷰 phase가 생기면 채운다.
- **D-13:** `완결작` — `works.serial_status = 'completed'`(Phase 21) 작품을 같은 종합 점수로 줄 세운다. 기간 셀렉트는 그대로 적용, `연재` 셀렉트는 `완결만`으로 고정.
- **D-14:** 경로는 `/ranking` 한 주소 + 쿼리(`sub=weekly|rookie|hall|completed`, 기본 weekly, `genre`, `sort`, `period`, `status`, `page`). Phase 21과 같은 방식.
- **D-15:** 순위는 **최대 100위**, 한 번에 **24개씩 `더보기`**(URL `page`, 21의 규칙 재사용).
- **D-16:** 진입: `lib/reader/navigation.ts`의 `ranking` 탭(`href: null`)과 서브 행 4개 `href`를 `/ranking?sub=…`로 연결한다. 홈의 주간 랭킹·루키·명예의 전당 `더보기 ›` 3곳도 같은 곳으로 연결한다(홈의 현행 인기 정렬 슬라이더 자체는 유지하되 주간 랭킹 슬라이더를 스냅샷으로 바꿀지는 plan에서 판단). `getHeaderVariant`/`getActiveMainTab`는 `/ranking`을 reader·`ranking` 탭으로 분류한다.

### Claude's Discretion
- 월간·전체 스냅샷 보관 기간·테이블 형태, 카드 순위 숫자 스타일(목업 따름), `연재` 셀렉트 옵션 라벨, 빈 상태 문구(16번 보드 임시안).

### Deferred Ideas (OUT OF SCOPE)
- 명예의 전당 리뷰 카드 목록·리뷰 작성(별도 리뷰 phase, 백로그 4번)
- `태그검색` 칩(검색은 Phase 27)
- 홈 슬라이더·연재 목록 인기 정렬의 완독·연독 전환(21의 정렬 키 함수에서 별도 후속)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| RANK-01 | 헤더 랭킹 탭·홈 `더보기 ›`에서 `/ranking` 진입, 서브 행 4종 URL(`?sub=`) 유지 | §Architecture "네비게이션 변경 지점"(헤더 서브 행 active 판정이 `item.sub`(연재용)에 묶여 있어 추가 수정 필요), §충돌 위험 |
| RANK-02 | 완독·연독 종합 점수·정렬 3종·표본 부족 제외·순위 숫자/연독률 배지·100위/24개 더보기 | §점수식(D-02 확정안), §스냅샷 설계(열·정렬·타이브레이크), §읽기 경로 |
| RANK-03 | 주간·월간·전체 스냅샷을 월요일 0시 예약 작업이 계산·저장하고 기간 셀렉트로 읽음 | §기간 지표 SQL, §refresh 함수·멱등·보관, §pg_cron 절차 |
| RANK-04 | 루키(10화/5만 자 + 90일)·완결작·명예의 전당 셸·빈 상태 | §루키·완결 규칙, §UI-SPEC FLAG 권고, §빈 상태 판별 |
</phase_requirements>

## Summary

0054의 `work_reading_metrics`는 작품 1개·무기간·실시간·SECURITY DEFINER(+auth 가드) RPC라 3000작품 일괄 집계에도, 기간 창에도 맞지 않는다. 정의(소유자·미인증·삭제 프로필 제외, 도달자 가중 합산, 인접 연독쌍, 표본 임계)는 그대로 재사용하되 **전 작품을 한 번에 집계하는 set-based SQL 함수 `ranking_compute_metrics(p_from, p_to)`를 0062에 새로 둔다**. 이 함수는 `SECURITY INVOKER`·모든 API 롤 EXECUTE 회수(내부 전용)라 MCP 정적 경계 검사(`tests/mcp/migration-oauth-boundary.test.ts`)의 SECURITY DEFINER 가드 규칙을 건드리지 않는다. 정합은 "무기간 호출 결과 = `work_reading_metrics` 결과" 패리티 테스트로 고정한다.

스냅샷은 `ranking_snapshot_runs`(기간 종류·기간 시작/끝·생성 시각, `unique(period_kind, period_start)`)와 `ranking_snapshot_entries`(run당 작품 1행: 도달 독자, 완독률, 연독률, 종합 점수, 장르, 연재 상태, 루키 여부, 공개 회차 수)로 둔다. **서브 행 3종(weekly/rookie/completed)을 별도 행으로 쪼개지 않고 한 run의 플래그(`is_rookie`, `serial_status`)로 읽는다.** 장르·연재·정렬 필터와 100위 상한은 **읽기 시점**에 적용한다(장르를 고르면 그 장르 안 1~100위). 표본 충족 작품만 전부 저장하므로(수백 단위) 별도 top-100 컷은 저장 단계에서 하지 않는다. 읽기는 새 SECURITY DEFINER RPC 없이 PostgREST 테이블 SELECT(공개 읽기 RLS + `oauth_browser_only`)로 하고, 카드 표시는 `works!inner` 임베드로 삭제·블라인드 작품을 걸러낸다.

pg_cron은 마이그레이션이 **전혀 건드리지 않는다**(`cron.` 참조 0건을 정적 테스트로 고정). 사용자가 확장을 켜고 `0 15 * * 0`(일요일 15:00 UTC = 월요일 00:00 KST)로 `select public.ranking_refresh_all()`을 등록하는 SQL을 `23-USER-SETUP.md`로 제공한다. 테스트는 `ranking_refresh_all(p_now)`에 시각 인자를 받아 cron 없이 직접 호출한다.

**Primary recommendation:** 0062 한 파일에 `ranking_config()` + 테이블 2개 + `ranking_compute_metrics` + `ranking_refresh_snapshot/ranking_refresh_all`(INVOKER, EXECUTE 전부 회수, `p_now` 인자로 결정적 테스트) + 공개 읽기 RLS를 넣고, UI는 `/ranking` 서버 컴포넌트가 최신 run을 읽어 `SeriesCard`(overlay/corner/footer)·`WorkGrid`·확장한 `ListFilterBar`로 그린다.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| 기간별 완독·연독 지표 집계 | Database (SQL 함수) | — | 읽기 기록 전수 집계, 정의가 26 SQL과 같아야 함 |
| 점수 산식·상수(가중치, 보정, 루키 기준) | Database (`ranking_config()` 원본) | TS 사본(카피·테스트용) | 26의 `reading_completion_config` 패턴 그대로(SQL 원본 + TS 사본 + 일치 테스트) |
| 월요일 0시 갱신 | Database (pg_cron, 사용자 등록) | — | D-08 |
| 스냅샷 저장·보관·멱등 | Database | — | 단일 트랜잭션 delete+insert |
| 필터(장르·연재)·정렬·100위 상한 | API/Backend (Next 서버 컴포넌트가 PostgREST 질의) | Database(인덱스) | 스냅샷 단일 테이블 질의로 충분 |
| 카드 데이터(제목·표지·필명) | API/Backend (`works!inner` 임베드, RLS) | — | 삭제·블라인드 작품 자동 제외 |
| URL 쿼리 정규화·기간 라벨 | Frontend Server (SSR) | — | 21과 동일, `searchParams` Promise |
| 필터 바 상호작용 | Browser (`ListFilterBar` 클라이언트) | — | URL 동기화 |
| 헤더 탭·서브 행 활성 판정 | Browser(`ReaderHeaderFrame`) + 순수 함수(`navigation.ts`) | — | 기존 구조 |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | 16.3.2 (설치 확인) | `/ranking` 서버 컴포넌트, `searchParams: Promise<…>` | AGENTS.md: 이 버전은 breaking change 있음 → `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md`로 `searchParams`가 Promise임을 확인함 [VERIFIED: node_modules/next/dist/docs] |
| @supabase/supabase-js | 기존 | PostgREST 질의 | 새 의존성 없음 |
| PostgreSQL / Supabase | 기존 | 스냅샷 테이블·함수 | 기존 마이그레이션 패턴 |
| vitest | 4.1.11 (설치 확인) | 단위·DB 테스트 | `node node_modules/vitest/vitest.mjs run <file>` [VERIFIED: node_modules] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| lucide-react | 기존 | `Trophy`·`Sparkles`·`TriangleAlert`·`Award` 아이콘 | UI-SPEC 빈 상태 |
| pg_cron | Supabase 확장 | 월요일 0시 예약 | **사용자가** 활성화·등록 (migration 비의존) |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| 새 set-based SQL 함수 | `work_reading_metrics`를 작품마다 호출 | 작품 수만큼 호출, 기간 필터 없음, auth/OAuth 가드 때문에 cron 컨텍스트에서 부적합 → 기각 |
| PostgREST 테이블 읽기 | definer 읽기 RPC | RPC는 catalog(`EXPOSED_DEFINER_RPCS`)·가드·권한 표면이 늘고 RLS를 우회하므로 가시성 필터를 중복 구현해야 함 → 기각(성능 문제가 EXPLAIN으로 확인되면 재검토) |
| 서브 행별 별도 행 | 플래그 컬럼 | 별도 행은 저장량 3배 + 정렬 키 중복; 플래그가 단순 |

**Installation:** 새 npm 패키지 없음.

## Package Legitimacy Audit

이 phase는 외부 패키지를 설치하지 않는다(기존 의존성·shadcn 기존 컴포넌트만 사용). slopcheck 대상 없음.

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

## 핵심 설계 결정 (planner는 그대로 따를 것)

### 1. 스냅샷 테이블 형태 (Claude's Discretion 해소)

```sql
create table if not exists public.ranking_snapshot_runs (
  id            uuid primary key default gen_random_uuid(),
  period_kind   text not null check (period_kind in ('weekly','monthly','all')),
  period_start  timestamptz not null,   -- 포함. 'all'은 'epoch' 고정
  period_end    timestamptz not null,   -- 제외(반열림 [start,end))
  generated_at  timestamptz not null default now(),
  entry_count   integer not null default 0,
  unique (period_kind, period_start)
);

create table if not exists public.ranking_snapshot_entries (
  run_id        uuid not null references public.ranking_snapshot_runs(id) on delete cascade,
  work_id       uuid not null references public.works(id) on delete cascade,
  reached_readers        integer not null,
  completion_rate        double precision not null,
  retention_rate         double precision not null,
  overall_score          double precision not null,
  genre                  text,
  serial_status          text not null check (serial_status in ('ongoing','completed')),
  is_rookie              boolean not null default false,
  published_chapter_count integer not null default 0,
  primary key (run_id, work_id)
);
create index on public.ranking_snapshot_entries (run_id, genre);
```

- **키/보관:** weekly·monthly는 기간마다 새 run(append), `all`은 `period_start='epoch'` 한 행을 매주 제자리 갱신. refresh가 weekly 최근 8개·monthly 최근 6개만 남기고 나머지 run을 삭제(cascade). 읽기는 항상 `period_kind`별 `period_start desc limit 1`.
- **한 run = 서브 행 3종 공용.** `weekly` 서브 행 = 전체 entries, `rookie` = `is_rookie`, `completed` = `serial_status='completed'`(D-13).
- **필터는 읽기 시점.** 장르 선택 시 그 장르 안에서 정렬 후 1~100위(순위 = 인덱스+1). 이를 위해 run당 표본 충족 작품을 **전부** 저장한다(상한 컷 없음). 스케일 임계: run당 entries가 수천을 넘으면 장르×플래그별 top-100 사전 컷으로 전환(현재 불필요) [ASSUMED: 베타 규모 수백 작품].
- **표본 부족·null 제외(D-04):** `reached_readers >= min_sample_readers` AND `completion_rate`·`retention_rate` 둘 다 not null인 작품만 저장. 연독률이 null인 경우(표본은 충분하나 유효 연독쌍 완독자 0, 예: 1화짜리 작품)도 제외한다 — 종합 점수가 50:50 평균이라 계산 불가, 배지도 그릴 수 없음. 이 해석은 **Open Question 1**.
- **타이브레이크(결정적):** 선택 정렬 지표 내림차순 → `reached_readers` 내림차순 → `work_id` 오름차순. PostgREST: `.order(metric,{ascending:false}).order('reached_readers',{ascending:false}).order('work_id')`. 비율은 `numeric→double precision`으로 같은 식에서 나오므로 동일 입력은 동일 값; 점수는 `round(x::numeric, 6)::double precision`으로 소수 6자리에 고정해 부동소수 잡음 방지.
- **100위 상한:** `total = min(count, 100)`, 질의 `.range(0, min(page*24, 100)-1)`, `normalizeWorkListPage(page, total, 24)` 재사용(total ≤ 100이면 최대 page 5, 5페이지 = 100개).

### 2. 기간 지표: 새 set-based 함수 (D-09 선택 결과)

`work_reading_metrics` 재사용 불가 사유: (a) 작품 1개 단위, (b) 기간 필터 없음, (c) `auth.uid()`·OAuth 가드 선행, (d) `user_is_verified`를 행마다 호출. 따라서 `ranking_compute_metrics(p_from timestamptz, p_to timestamptz)`를 새로 둔다. `language sql stable set search_path = ''`, SECURITY INVOKER, `revoke all … from public, anon, authenticated, service_role`.

정의 대응(0054와 동일 규칙):

| 규칙 | 0054 | ranking_compute_metrics |
|------|------|--------------------------|
| 대상 작품 | 단건 | `deleted_at is null and not admin_blinded and not is_branch_draft` 전체(listWorkSeries와 같은 3조건) |
| 유효 회차 | `is_published and deleted_at is null and not admin_blinded` | 동일, `partition by work_id`로 한 번에 `lead()` |
| 유효 독자 | `user_id <> owner_id`, `profiles.deleted_at is null`, `user_is_verified` | 동일. **`user_is_verified`는 후보 독자 distinct 집합에 대해 1회씩만 호출**(MATERIALIZED CTE) |
| 도달 | `chapter_reading_state` 행 | 행 중 `opened_at ∈ [from,to)` **또는** `completed_at ∈ [from,to)` (D-09) |
| 완독 | `completed_at is not null` | `completed_at ∈ [from,to)` |
| 연독 분자 | N화 완독자 중 N+1화 행 존재(시점 무제한) | 창 안 완독자 중 N+1화 행 존재 — **N+1 행은 창 필터 없이** `valid_state`에서 조회 |
| 작품 완독률 | Σcompleted/Σreached | 동일 |
| 작품 연독률 | Σ유효쌍 nextOpened / Σ유효쌍 completed | 동일 |
| 표본 | `reachedReaders(distinct) >= min_sample_readers` | 동일, `reading_completion_config().min_sample_readers` |
| `전체(all)` | — | `p_from='-infinity'`, `p_to = period_end` |

SQL 골격(planner 참고용, 최종 문법은 구현 시 일회용 DB에서 검증):

```sql
create or replace function public.ranking_compute_metrics(p_from timestamptz, p_to timestamptz)
returns table (work_id uuid, reached_readers integer, total_reached bigint, total_completed bigint,
               pair_completed bigint, pair_next_opened bigint)
language sql stable set search_path = '' as $$
  with live_works as (
    select w.id, w.owner_id from public.works w
     where w.deleted_at is null and not coalesce(w.admin_blinded,false) and not coalesce(w.is_branch_draft,false)
  ),
  ordered as (
    select c.work_id, c.id as chapter_id,
           (c.is_published and c.deleted_at is null and not coalesce(c.admin_blinded,false)) as is_live,
           lead(c.id) over w as next_id,
           lead(c.is_published and c.deleted_at is null and not coalesce(c.admin_blinded,false)) over w as next_live
      from public.chapters c join live_works lw on lw.id = c.work_id
    window w as (partition by c.work_id order by c.order_index, c.id)
  ),
  live_ch as (
    select work_id, chapter_id, case when coalesce(next_live,false) then next_id end as valid_next
      from ordered where is_live
  ),
  verified as materialized (
    select p.id from (select distinct s.user_id from public.chapter_reading_state s
                        join live_ch lc on lc.chapter_id = s.chapter_id) cu
      join public.profiles p on p.id = cu.user_id and p.deleted_at is null
     where public.user_is_verified(cu.user_id)
  ),
  valid_state as (
    select s.work_id, s.user_id, s.chapter_id, s.opened_at, s.completed_at
      from public.chapter_reading_state s
      join live_ch lc on lc.chapter_id = s.chapter_id
      join live_works lw on lw.id = s.work_id and s.user_id <> lw.owner_id
      join verified v on v.id = s.user_id
  ),
  windowed as (
    select vs.*, (vs.completed_at >= p_from and vs.completed_at < p_to) as done_in
      from valid_state vs
     where (vs.opened_at >= p_from and vs.opened_at < p_to)
        or (vs.completed_at >= p_from and vs.completed_at < p_to)
  ),
  chapter_counts as (
    select lc.work_id, lc.chapter_id, lc.valid_next,
           count(w.user_id) as reached,
           count(*) filter (where w.done_in) as completed,
           count(n.user_id) filter (where w.done_in and lc.valid_next is not null) as next_opened
      from live_ch lc
      left join windowed w on w.chapter_id = lc.chapter_id
      left join valid_state n on n.user_id = w.user_id and n.chapter_id = lc.valid_next
     group by lc.work_id, lc.chapter_id, lc.valid_next
  ),
  readers as (select work_id, count(distinct user_id)::integer as n from windowed group by work_id)
  select cc.work_id, coalesce(r.n,0), sum(cc.reached), sum(cc.completed),
         coalesce(sum(cc.completed) filter (where cc.valid_next is not null),0),
         coalesce(sum(cc.next_opened) filter (where cc.valid_next is not null),0)
    from chapter_counts cc left join readers r on r.work_id = cc.work_id
   group by cc.work_id, r.n;
$$;
```

주의: `count(*) filter (where w.done_in)`은 left join으로 생긴 NULL 행도 세지 않도록 `w.user_id is not null` 조건을 함께 둘 것(구현 시 단위 케이스로 확인). `chapter_reading_state_completed_chapter_idx`(0054)와 `chapter_reading_state_chapter_idx`(0024)가 이미 있어 조인은 인덱스를 탄다. 기간 조건에 쓰이는 `opened_at`/`completed_at` 단독 인덱스는 없다 — 베타 규모에서는 주 1회 전수 스캔으로 충분, 행 수가 수백만을 넘으면 `(opened_at)`·`(completed_at)` 인덱스를 후속 추가 [ASSUMED].

**D-09 해석 한계(문서화 대상):** `opened_at`은 "최초 열람 시각"(0024가 보존)이라, 이전 주에 처음 열고 이번 주에 **다시 읽기만** 한 기록은 도달로 안 잡힌다(완독했을 때만 `completed_at`으로 잡힘). 사용자 결정(D-09)을 그대로 따른다.

### 3. 종합 점수식 (D-02 확정안)

```
overall = (w_c * completion_rate + w_r * retention_rate)
          * LEAST(1, LN(1 + reached_readers) / LN(1 + reach_reference))
w_c = 0.5, w_r = 0.5, reach_reference = 50
```

| 도달 독자 n | 보정계수 | 100%/100% 작품 점수 |
|-------------|----------|---------------------|
| 5 (최소 표본) | 0.456 | 0.456 |
| 10 | 0.610 | 0.610 |
| 20 | 0.774 | 0.774 |
| 30 | 0.873 | 0.873 |
| 50 이상 | 1.000 | 1.000 |

예: A(5명, 100%/100%) = 0.456 < B(30명, 70%/60%) = 0.65×0.873 = 0.567. 소수 독자 만점 작품이 위로 쏠리지 않는다(요건 충족). `reach_reference=50`은 베타 규모 가정이며 값만 바꾸면 된다(**Open Question 2**: 실제 분포로 재보정).

**상수의 원본은 SQL `ranking_config()`** (26의 `reading_completion_config()` 패턴 그대로):

```sql
create or replace function public.ranking_config(
  out weight_completion numeric, out weight_retention numeric, out reach_reference integer,
  out rookie_min_chapters integer, out rookie_min_chars integer, out rookie_max_age_days integer,
  out max_rank integer, out keep_weekly_runs integer, out keep_monthly_runs integer
) returns record language sql stable set search_path = '' as $$
  select 0.5, 0.5, 50, 10, 50000, 90, 100, 8, 6;
$$;
revoke all on function public.ranking_config() from public, anon, authenticated, service_role;
```

TS 쪽 `lib/reader/ranking.ts`는 **표시·카피·읽기 상한용 사본**(`RANKING_MAX_RANK=100`, `ROOKIE_MIN_CHAPTERS=10`, `ROOKIE_MIN_CHARS=50000`, `ROOKIE_MAX_AGE_DAYS=90`, `MIN_SAMPLE_READERS` 재사용)과 정렬 키 함수 `getRankingSortColumn(sort)`(`overall→overall_score`, `completion→completion_rate`, `continuation→retention_rate`)를 둔다. 순위 계산은 SQL이 하므로 TS에 점수 산식 사본은 두지 않되, 테스트에서만 순수 참조 구현 `referenceOverallScore`를 두어 SQL 상수와 일치를 정적 검사한다(0054 테스트의 fixture 참조 구현과 같은 방식). UI-SPEC 카피의 `90일`·`10화`·`5만 자`는 이 상수에서 보간.

### 4. refresh 함수·멱등·보관

```
ranking_refresh_snapshot(p_kind text, p_now timestamptz default now()) returns integer   -- 저장 entries 수
ranking_refresh_all(p_now timestamptz default now()) returns void   -- weekly, monthly, all 순서 호출, 단일 트랜잭션
```
둘 다 `SECURITY INVOKER`, `revoke all … from public, anon, authenticated, service_role`(cron은 job 소유자 `postgres`로 실행하므로 EXECUTE 불필요; 마이그레이션 적용 롤·테스트 롤도 `postgres`). 시작에서 `pg_advisory_xact_lock(hashtext('ranking_refresh'))`로 cron·수동 동시 실행 직렬화.

창 계산(KST, `p_now` 기준; 월요일 00:00 KST 정각 호출이면 이번 주 월요일이 `date_trunc('week')` 결과):

| kind | period_start | period_end |
|------|--------------|------------|
| weekly | `(date_trunc('week', p_now at time zone 'Asia/Seoul') - interval '7 days') at time zone 'Asia/Seoul'` | start + 7일 |
| monthly | `(date_trunc('month', kst) - interval '1 month') at time zone 'Asia/Seoul'` | `date_trunc('month', kst) at time zone 'Asia/Seoul'` |
| all | `'epoch'::timestamptz` (지표 계산에는 `-infinity`) | `date_trunc('week', kst) at time zone 'Asia/Seoul'` |

- 한국은 DST 없음 → 7일·월 경계 계산이 안전.
- 멱등: run 행 `insert … on conflict (period_kind, period_start) do update set period_end, generated_at = now()` 후 `delete from entries where run_id = …` + `insert … select`. 같은 주 재실행은 같은 run을 교체(독자는 커밋 전까지 이전 스냅샷을 봄 — MVCC).
- 루키 판정은 `p_now` 기준: 공개 유효 회차 수 ≥ `rookie_min_chapters` **또는** `coalesce(char_count,0)` 합 ≥ `rookie_min_chars` AND `min(published_at)`(유효 회차) > `p_now - rookie_max_age_days days`. `all`·`monthly`·`weekly` run 모두 같은 규칙.
- 보관: weekly 최근 8·monthly 최근 6 run만 유지(`ranking_config()`), 나머지 `delete`.
- **원자성 선택:** 세 kind를 한 트랜잭션에서 처리해 하나라도 실패하면 전부 롤백 → `cron.job_run_details`에 실패가 그대로 보인다(예외 삼킴 금지).
- 타임아웃: Supabase 롤별 `statement_timeout` 기본값은 이 리서치에서 검증하지 못했다 [ASSUMED]. 함수에 `set statement_timeout = '300s'`를 두는 것을 plan에서 일회용 DB 실측 후 결정.

### 5. pg_cron 절차 (사용자 선행 작업, migration 비의존)

- 마이그레이션 0062는 `pg_cron`/`cron.`을 **일절 참조하지 않는다**(pg_cron이 꺼진 DB에서도 적용 성공). 정적 테스트: 주석 제거한 SQL에 `/\bcron\./`·`create extension` 없음.
- pg_cron은 기본 GMT로 동작한다(`cron.timezone` 기본 GMT [CITED: github.com/citusdata/pg_cron README]). 호스팅 Supabase에서는 설정을 못 바꾼다고 가정하고 UTC 표현식을 쓴다 [ASSUMED]. 월요일 00:00 KST = **일요일 15:00 UTC** → `0 15 * * 0`.
- 같은 Supabase 문서는 "동시 8개 이하, 작업당 10분 이내"를 권고 [CITED: supabase.com/docs/guides/cron]; 본 작업은 주 1회 단일 job.
- 사용자 제공 SQL(`23-USER-SETUP.md`에 수록, 문장 복사 가능하게):
  ```sql
  -- 1) 확장 활성화: 대시보드 Database → Extensions → pg_cron (또는 아래)
  create extension if not exists pg_cron;
  -- 2) 최초 1회 수동 집계(예약 전에 화면이 비어 있지 않도록)
  select public.ranking_refresh_all();
  -- 3) 예약(재등록 안전)
  select cron.unschedule('ranking-refresh')
    where exists (select 1 from cron.job where jobname = 'ranking-refresh');
  select cron.schedule('ranking-refresh', '0 15 * * 0', $$select public.ranking_refresh_all()$$);
  -- 4) 확인
  select jobname, schedule, active from cron.job where jobname = 'ranking-refresh';
  select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
  ```
  `cron.unschedule(name)`은 이름으로 job을 제거하고 boolean을 반환한다 [CITED: github.com/citusdata/pg_cron]. 같은 이름 재등록이 갱신으로 동작하는지는 버전 의존이라 unschedule→schedule 패턴을 쓴다 [ASSUMED].
- **일회용 DB 검증은 cron 없이:** `select public.ranking_refresh_all('2031-03-10 00:00+09')`처럼 `p_now`를 넘겨 직접 호출.
- 공유 DB 선행 순서: 0052·0053·0054·0056 적용(0054는 불필요하나 패리티 테스트가 쓰므로 일회용에서는 필요) → 0062 → 사용자가 위 SQL 실행.

### 6. 의존성·0051 무의존 확인 [VERIFIED: 코드 grep]

0062가 필요로 하는 객체: `chapter_reading_state`(0024), `chapters.char_count`(0024), `works.is_branch_draft`(0032), `user_is_verified`(**0052**의 SECURITY DEFINER·`search_path=''` 정의, 모든 API 롤 EXECUTE 회수), `reading_completion_config()`(0053), `works.serial_status`(0056), `mcp_reject_oauth_caller`는 쓰지 않음(함수가 definer가 아님). 0052 본문은 0051을 참조하지 않으며 `create or replace`라 0051 적용 여부와 무관하다. 0051이 `user_is_verified`를 `authenticated`에 EXECUTE로 열어 둔 구버전을 정의하지만 0052가 덮어써 회수한다(0052 주석 확인). **0051 없이 0052 → 0053 → 0056 → 0062 순서로 적용 가능.** 일회용 DB는 0051~0058이 모두 적용돼 있어 테스트 선행조건 충족.

### 7. 보안·MCP 경계 (정적/DB 검사 통과 조건)

- **테이블 2개:** `enable row level security`; `revoke all … from public, anon, authenticated, service_role` 후 `grant select … to anon, authenticated`, `grant all … to service_role`(0058 방식 그대로); 정책 `ranking_runs_public_read`·`ranking_entries_public_read` = `for select to anon, authenticated using (true)`.
  - entries에 `world_work_reader_visible(work_id)` 같은 **행당 함수 정책을 쓰지 않는다** — 0050(BUG-02)이 행당 가시성 함수 때문에 비로그인 홈 피드 타임아웃을 겪었다. 가시성은 읽기 질의의 `works!inner`(works RLS)로 걸러진다. 스냅샷 자체에 포함된 정보(작품 id + 지표)는 공개 지표라 노출 위험이 낮다.
- **`oauth_browser_only`** 를 두 테이블 모두에 0058과 **동일 문구**로 추가(정적 테스트 정규식이 `as restrictive for all to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check (…)` 형태를 요구): `drop policy if exists …; create policy oauth_browser_only on public.<table> as restrictive for all to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);`
- **SECURITY DEFINER 함수를 새로 만들지 않는다** → `DEFINER_EXCEPTIONS`·`EXPOSED_DEFINER_RPCS` 변경 불필요. 만약 구현 중 definer가 필요해지면: 첫 문장 `perform public.mcp_reject_oauth_caller();`(plpgsql, declare 초기값에 `public.*` 호출 금지) 또는 `private` 예외 + EXECUTE 전부 회수.
- **카탈로그 갱신(필수):** `tests/mcp/read-boundary.database.test.ts`의 `EXPECTED_PUBLIC_TABLES`에 `ranking_snapshot_entries`·`ranking_snapshot_runs` 추가(47 → 49), 주석의 테이블 수 갱신. 이 파일은 Phase 22(`0061`)·29(`0059·0060`)도 같은 배열을 건드릴 가능성이 높아 병합 충돌 지점이다(알파벳 정렬 배열이라 줄 단위 충돌).
- **refresh 함수 접근 차단 증명 테스트:** 주석 제거한 0062에서 `ranking_*` 함수 3종에 대해 `grant execute … to (public|anon|authenticated)`가 없고 `revoke all`이 있음을 확인(정적), DB 테스트에서는 `set local role authenticated; select public.ranking_refresh_all()` → `42501` 확인.
- **OAuth 베어러 읽기:** 두 테이블이 restrictive 정책으로 베어러에게 0행(read-boundary 테스트가 이를 BLOCKED_TABLES로 검증).

### 8. 읽기 경로 (서버 컴포넌트)

1. `ranking_snapshot_runs`에서 `period_kind = <period>`를 `period_start desc limit 1`. 없으면 **스냅샷 없음** 상태.
2. 같은 run의 entries를 다음처럼 질의:
   ```ts
   supabase.from('ranking_snapshot_entries')
     .select('work_id, reached_readers, completion_rate, retention_rate, published_chapter_count, genre, works!inner(title, cover_image_url, profiles(pen_name))', { count: 'exact' })
     .eq('run_id', run.id)
     .is('works.deleted_at', null).eq('works.admin_blinded', false).eq('works.is_branch_draft', false)
     // sub/genre/status 필터
     .eq('is_rookie', true)                // sub=rookie
     .eq('serial_status', 'completed')      // sub=completed 또는 status=completed
     .eq('genre', genre)                    // genre != 전체
     .order(sortColumn, { ascending: false }).order('reached_readers', { ascending: false }).order('work_id')
     .range(0, Math.min(page * 24, 100) - 1)
   ```
3. 반환 DTO: `{ items[], total(<=100), shown, page, hasMore, run:{periodKind, periodStart, periodEnd, generatedAt} }` — 순위 = 인덱스+1. `total`은 `count` 후 `Math.min(count, 100)`.
4. `works!inner`는 works RLS(`works_public_read`)를 거치므로 소유자의 비공개 작품도 이 경로로는 entries에 있어야 보인다(스냅샷은 공개 유효 회차 작품만 담으므로 사실상 무관). 임베드가 PostgREST에서 모호하면(FK 이름 충돌) 2단계(entries 후 `works.in('id', ids)`)로 대체한다. 일회용 DB에서 `EXPLAIN`/응답 시간 확인(0050 교훈).

### 9. 루키·완결·빈 상태 규칙

- **루키:** §4. 90일은 스냅샷 시각(`p_now`) 기준이라 week 중간에 90일을 넘겨도 다음 월요일까지 목록에 남는다(스냅샷 의미와 일치).
- **완결:** `serial_status`는 스냅샷 시점 값을 저장. `sub=completed`에서 `status` 쿼리 무시(항상 completed). `status=ongoing`/`completed` 필터는 같은 컬럼.
- **빈 상태 판별(UI-SPEC §7 위임분):** run 없음 → 스냅샷 없음 카드; run 있고 `hasActiveFilter`(genre≠전체 또는 status≠기본, 단 `sub=completed`면 status 제외) → 필터 0건 카드; 필터 없는데 `sub=rookie`면 루키 빈 카드, `sub=completed`면 완결 빈 카드, `sub=weekly`면 스냅샷 없음 카드(집합 비어 있음).

## Architecture Patterns

### System Architecture Diagram

```
[사용자 · pg_cron 등록(수동)]            [독자 브라우저]
  cron: Sun 15:00 UTC (=Mon 00:00 KST)        │ GET /ranking?sub=&genre=&sort=&period=&status=&page=
        │                                      ▼
        ▼                          app/ranking/page.tsx (서버, searchParams: Promise)
 ranking_refresh_all(now)                 │ normalizeRankingSearchParams()
   ├─ pg_advisory_xact_lock               │ sub=hall ? → HallOfFameShell(질의 없음)
   ├─ for kind in weekly,monthly,all      ▼
   │    window(now,KST) ──► ranking_compute_metrics(from,to)  ◄── chapter_reading_state / chapters / works / profiles
   │         │                (소유자·미인증·삭제프로필 제외, 표본≥5)       user_is_verified (후보 독자 distinct 1회)
   │         ▼                                │
   │    점수 = 평균(완독,연독) × log 보정      │ listRankingEntries(): 최신 run 조회 → entries 질의
   │    is_rookie / serial_status / genre      │   (필터·정렬·타이브레이크·range≤100, works!inner로 가시성)
   │         ▼                                ▼
   │    ranking_snapshot_runs/entries ──► RankingPage 조립: RankingSubHeader(제목·기준 안내)
   └─ prune (weekly 8 · monthly 6)            + ListFilterBar(장르·정렬·기간·연재) + WorkGrid
                                              └ SeriesCard(overlay=RankBadge, corner=RatioBadge, footer=완독률)
                                    빈 상태: 스냅샷 없음 / 필터 0건 / 루키 / 완결 / 오류
```

### Recommended Project Structure
```
supabase/migrations/0062_reader_ranking.sql        # config + 테이블 + compute + refresh + RLS
lib/reader/ranking.ts                              # 상수 사본·타입·정렬 컬럼·URL 정규화·href 빌더·기준일 라벨(순수, client-safe)
lib/discovery/ranking-list.ts                      # listRankingEntries(supabase, params) 서버 조회(순수 변환 분리)
app/ranking/page.tsx | loading.tsx | error.tsx     # 서버 페이지(searchParams Promise)
components/reader/ranking/{rank-badge,ratio-badge,ranking-empty,hall-of-fame-shell,ranking-grid}.tsx
tests/ranking/{ranking-migration.test.ts,ranking.test.ts,ranking-list.test.ts,ranking-page.test.ts,ranking-refresh.database.test.ts}
.planning/phases/23-reader-ranking-list/23-USER-SETUP.md   # pg_cron 활성화·등록 SQL
```

### Pattern: 21 페이지 조립 재사용
`app/series/series-list-content.tsx`의 구조(`normalize…SearchParams` → `Suspense`로 감싼 `ListFilterBar` → `WorkGrid(loadMoreHref)` → 오류 시 `WorkGrid error`)를 그대로 따른다. 차이: `SeriesCard`에 `overlay`/`corner`/`footer`를 주면 `badge`는 그려지지 않는다(이미 `series-card.tsx`에 슬롯 구현됨 [VERIFIED: components/reader/series-card.tsx]).

### 네비게이션 변경 지점 (RANK-01) [VERIFIED: lib/reader/navigation.ts, components/reader/reader-header-frame.tsx]
1. `READER_MAIN_TABS`의 `ranking` `href: '/ranking'`; 기존 `navigation.test.ts`는 `ranking → null`을 단언하므로 갱신.
2. `READER_SUB_ROWS.ranking` 4개 href: `/ranking`, `/ranking?sub=rookie`, `/ranking?sub=hall`, `/ranking?sub=completed`. 항목에 `rankingSub?: RankingSubKey`를 추가(기존 `sub?: ReaderSeriesSubKey`는 연재용으로 유지).
3. **숨은 함정:** `ReaderHeaderSubRowNav`는 `isActive = s.sub ? activeSub === s.sub : false`라 랭킹 항목(`sub` 없음)은 **항상 비활성**이 된다 → `activeTab === 'ranking'`이면 `getRankingSubKey(searchParams.get('sub'))`와 `s.rankingSub`를 비교하도록 수정해야 한다. 또 `buildSubRowHref`는 `item.sub` 없으면 `item.href` 그대로 반환하므로 `genre`·`period` 유지(UI-SPEC §1)는 `buildRankingSubHref`를 별도로 두는 편이 21 동작 보존에 안전.
4. `getHeaderVariant`에 `matchesPrefix(path, '/ranking')` 추가, `getActiveMainTab`에 `/ranking` → `'ranking'` 추가(현재 나머지는 `'free'` 폴백).

### 컴포넌트 재사용 경계 (RANK-02/04) [VERIFIED: components/reader/list-filter-bar.tsx]
- 현재 `ListFilterBar`는 정렬·`status`(21에서는 `paramNames.status='sub'`) 셀렉트만 있고, `handleStatusChange`가 **`sort`를 무조건 삭제**한다. UI-SPEC §6 확장: `periodOptions`/`paramNames.period`/`defaults.period`, `statusAriaLabel`(기본 `상태`), `statusLocked`, `statusResetsSort`(기본 true). 랭킹은 `paramNames.status='status'`(독립 쿼리), `statusResetsSort={false}`.
- 기간 셀렉트는 정렬 뒤·연재 앞. 모바일 두 줄·`flex-1` 균등은 컨테이너 클래스 변경이 필요(기존 `shrink-0 justify-end` 래퍼가 21에서 쓰이므로 `periodOptions`가 있을 때만 새 레이아웃 클래스 적용해 21 스냅샷 테스트(`series-list-components.test.ts`) 보존).
- `statusLocked` 시 `Select`에 `disabled`와 래핑 `aria-disabled`·표시값 `완결만`(base-ui Select의 `disabled` prop 사용, 구현 시 확인).

### Anti-Patterns to Avoid
- `work_reading_metrics`를 작품마다 호출해 랭킹을 만들지 말 것(N+1, 기간 없음, OAuth 가드).
- 서브 행별로 snapshot 행을 따로 저장하지 말 것(플래그로 충분).
- entries RLS에 행당 가시성 함수를 쓰지 말 것(0050 타임아웃 전례).
- 마이그레이션에서 `create extension pg_cron`/`cron.schedule`을 실행하지 말 것(없는 DB에서 실패).
- refresh 안에서 `exception when others`로 실패를 삼키지 말 것(cron 실패 가시성 상실).
- 정적(비-DB) 테스트 파일에 `SUPABASE_DB_URL`·`postgres(`·`helpers/db` 문자열을 쓰지 말 것 — `vitest.config.ts`의 `DB_MARKER`가 내용 기준으로 파일을 직렬 db 프로젝트로 분류한다(주석에 적어도 분류됨).

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| 완독·연독 정의 | 새 정의 | 0054 규칙 그대로(위 표) + 패리티 테스트 | 26 DTO와 랭킹 수치가 어긋나면 작품 페이지 값과 모순 |
| 미인증 판정 | auth 테이블 직접 조회 | `public.user_is_verified()`(0052) | 이미 definer·EXECUTE 회수 |
| 표본 임계 | 상수 재정의 | `reading_completion_config().min_sample_readers` / TS `MIN_SAMPLE_READERS` | 단일 원본 |
| 더보기·페이지 보정 | 새 로직 | `normalizeWorkListPage`, `WORK_LIST_PAGE_SIZE`, `WorkGrid`의 `loadMoreHref` 규칙 | 21과 동작 일치 |
| 장르 목록·칩 | 새 목록 | `GENRES`, `ListFilterBar` | 칩 키보드 이동·포커스 리셋 브리지 포함 |
| 예약 실행 | 앱 내 스케줄러·Vercel cron | pg_cron(D-08, 사용자 설정) | 결정 고정 |
| 카드 | 새 카드 | `SeriesCard`(overlay/corner/footer) | UI-SPEC 계약 |

**Key insight:** 이 phase의 위험은 새 기술이 아니라 "정의 불일치"와 "MCP 경계/마이그레이션 환경 의존"이다. 정의는 패리티 테스트로, 환경 의존은 정적 테스트(`cron.` 부재, EXECUTE 회수, 정책 문구)로 막는다.

## Common Pitfalls

### Pitfall 1: 헤더 서브 행이 랭킹 항목을 활성으로 표시하지 못함
**What goes wrong:** `/ranking`에서 서브 행 4개가 모두 비활성(`aria-current` 없음).
**Why:** `ReaderHeaderSubRowNav`가 `item.sub`(연재용 키)와만 비교.
**How to avoid:** 랭킹 탭일 때 `getRankingSubKey` vs `item.rankingSub` 분기. `reader-header.test.ts`에 `/ranking?sub=rookie`일 때 `루키 쿼터존`만 `aria-current` 단언.

### Pitfall 2: 마이그레이션이 pg_cron 유무에 따라 깨짐
**How to avoid:** `cron.`·`create extension` 금지(정적 테스트). 예약은 `23-USER-SETUP.md` 한정.

### Pitfall 3: KST 경계 오류
**What goes wrong:** UTC `date_trunc('week')`는 월요일 00:00 UTC 기준이라 KST 월요일 09:00. 기간이 9시간 어긋남.
**How to avoid:** 반드시 `p_now at time zone 'Asia/Seoul'`로 변환 후 trunc, 다시 `at time zone 'Asia/Seoul'`로 timestamptz 복원. 테스트: `p_now='2031-03-10 00:00+09'` → weekly `[2031-03-03 00:00+09, 2031-03-10 00:00+09)`; `'2031-03-09 15:00+00'`(동일 시각)도 같은 결과; `'2031-03-09 14:59+00'`(일요일 23:59 KST)는 전전주 기준임을 단언.

### Pitfall 4: 구독/정적 테스트의 정책 정규식
**What goes wrong:** `oauth_browser_only` 정책 문구를 다르게 쓰면 `tests/mcp/migration-oauth-boundary.test.ts`가 실패(테이블마다 정확한 구문 요구).
**How to avoid:** 0058 블록을 그대로 복사.

### Pitfall 5: read-boundary 카탈로그 미갱신
`EXPECTED_PUBLIC_TABLES`에 새 테이블 2개를 안 넣으면 일회용 DB 카탈로그 테스트가 실패. 병렬 phase(22·29)와 같은 배열을 건드려 충돌 가능.

### Pitfall 6: 100위 상한과 `더보기` 조합
`total`을 100으로 상한 처리하지 않으면 `hasMore`가 100위를 넘어 계속 true. `normalizeWorkListPage(page, Math.min(count,100))`로 보정하고, `hasMore = shown < total`, 100위 도달 시 `순위는 100위까지 보여요.` 표시(UI-SPEC §4).

### Pitfall 7: 가시성 변화로 인한 순위 구멍
스냅샷 이후 삭제·블라인드된 작품이 `works!inner`로 빠지면 `count`(entries 수)와 실제 표시 수가 어긋날 수 있다. `total`은 임베드 inner join과 같은 질의의 `count`를 쓰므로(위 질의) 일관됨. 순위 숫자는 표시 후 인덱스+1이라 구멍이 생기지 않는다.

### Pitfall 8: 일회용 DB 테스트가 실데이터를 지움
refresh는 prune 단계에서 오래된 run을 삭제한다. 테스트는 미래 고정 시각(`2031-…`)과 **롤백되는 트랜잭션** 또는 자기 run만 정리하는 cleanup으로 실행한다. 실제 공유 DB에서는 절대 실행 금지(테스트 가드가 `ymudwg` 거부).

## Code Examples

### 읽기 질의 조립 (설계 §8) — `lib/discovery/ranking-list.ts`
```ts
// Source: 이 리서치 §8 (PostgREST 임베드 + RLS). 구현 시 supabase-js 타입에 맞춰 조정.
export const RANKING_MAX_RANK = 100;
export const RANKING_PAGE_SIZE = WORK_LIST_PAGE_SIZE; // 24
export function getRankingSortColumn(sort: RankingSort) {
  return sort === 'completion' ? 'completion_rate'
    : sort === 'continuation' ? 'retention_rate' : 'overall_score';
}
```

### URL 정규화 (UI-SPEC §8)
```ts
// 알 수 없는 값은 기본값으로: sub→weekly, sort→overall, period→weekly, status→all, page→1(상한 5는 total 확정 후 보정)
export function normalizeRankingSearchParams(raw: Record<string, string | string[] | undefined>): NormalizedRankingParams
```

### 기준일 라벨 (KST, 연도 생략 규칙)
`Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })`로 `MM.DD` 생성, 종료일은 `period_end - 1ms`(반열림 구간). 연도는 올해가 아닐 때만 포함.

## UI-SPEC 4 FLAG 권고

1. **시각 앵커·1~3위:** 앵커는 "첫 줄 카드 그리드(좌상단 순위 숫자)". 1~3위 색 강조 없음(accent 예약 규칙 유지, 순위는 텍스트). plan에 한 줄로 선언.
2. **모바일 배지 겹침:** 모바일 3열 표지 ≈ 109px. `100위`(≈30px) + `연독률 100%` pill(≈74px) + 우측 오프셋 4px ≈ 108px로 겹침 위험. **모바일은 `N%`만 표시**(`연독률` 글자는 `sr-only`로 유지해 스크린리더는 `연독률 N%`로 읽음), 데스크톱(`sm:`)은 `연독률 N%`. RatioBadge에 `compact` 분기(CSS `hidden sm:inline` + sr-only).
3. **RankBadge 크기:** 데스크톱 **32px**(min-width·height, 4의 배수 토큰), 모바일 **24px**. 28px 예외 제거. 표지 폭(데스크톱 최소 180px)에서 32px는 비례상 과하지 않다.
4. **§2 기준 안내 줄 노출 표:** `weekly` — 제목 설명 자리에 갱신 문구(중복 방지로 줄 1을 따로 두지 않음) + 줄 2(기준일 + 표본 안내); `rookie`·`completed` — 서브 행 전용 설명(이미 `매주 월요일 갱신돼요` 포함) + 줄 2; `hall` — 설명만(줄 2 없음). 줄 2는 스냅샷이 있을 때만. 연재 셀렉트는 `paramNames.status='status'`(독립 쿼리, `sub` 매핑 아님)로 명시. 모바일 완독률 footer 숨김은 UI-SPEC 그대로 확정(완독률순 안내는 상단 정렬 설명 줄이 대신함).

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `searchParams` 동기 객체 | `Promise`를 `await` | Next 15+ (이 repo 16.3.2) | 21과 동일하게 `await` |
| 실시간 집계 RPC(26 D-05) | 주기 스냅샷(23 D-07/08) | 26이 "요약 테이블·크론은 범위 밖"으로 남긴 후속 | DTO 정의는 같고 저장·읽기 분리 |

**Deprecated/outdated:** 랭킹에서 `computeTrendingScores` 사용(D-01로 금지).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | 호스팅 Supabase에서 pg_cron은 GMT 고정이라 UTC 표현식 필요 | §5 | 시간대가 다르면 갱신 시각이 어긋남 → 사용자가 `cron.job`으로 확인 |
| A2 | 같은 이름 `cron.schedule` 재등록이 갱신으로 동작하는지 버전 의존 → unschedule 후 schedule 패턴 | §5 | 영향 없음(패턴이 둘 다 안전) |
| A3 | 베타 규모: run당 표본 충족 작품 수백 단위, 전수 스캔 주 1회 허용 | §1, §2 | 규모가 커지면 인덱스·top-N 사전 컷 필요(임계 문서화) |
| A4 | `postgres` 롤의 `statement_timeout` 기본값이 refresh를 충분히 허용 | §4 | 타임아웃으로 cron 실패 → 함수에 `set statement_timeout` 추가 |
| A5 | `reach_reference=50`, 가중치 0.5/0.5가 베타 분포에서 적절 | §3 | 순위 품질; 상수 1곳 교체로 대응(Open Q 2) |
| A6 | PostgREST `works!inner` 임베드가 entries→works 단일 FK로 모호성 없이 동작 | §8 | 2단계 조회로 대체 |
| A7 | 연독률 null(유효 연독쌍 완독자 0)인 작품도 랭킹에서 제외 | §1 | 1화 작품이 영구 제외 — 사용자 확인 필요(Open Q 1) |
| A8 | `pg_cron` 확장 생성 SQL(`create extension if not exists pg_cron`)이 호스팅 환경에서 허용(대시보드 활성화가 안전) | §5 | 사용자가 대시보드로 활성화 |

## 사용자 결정 (2026-12-13, plan 전 확인)

- **U-01 (Open Question 1):** 표본은 충분(도달 독자 5명 이상)하지만 연독률이 null인 작품(공개 회차 1화뿐, 유효 연독쌍 완독자 0)은 **순위에서 제외**한다. 순위에 오른 작품은 항상 연독률이 있어 `연독률 N%` 배지를 그릴 수 있다(RatioBadge의 null 처리는 방어용으로만 남김).
- **U-02 (Open Question 3):** 홈 `주간 랭킹` 슬라이더는 **현행 인기 정렬 그대로 둔다.** 이 phase는 홈에 `더보기 ›` 링크 3개만 추가한다. 슬라이더 스냅샷 전환은 Deferred.
- **U-03:** 0051 보류와 무관하게 동작해야 한다(0054의 `user_is_verified`는 0052 정의). plan·테스트는 0051을 전제하지 않는다.

## Open Questions (RESOLVED)

1. **RESOLVED (U-01: 순위에서 제외)** — **연독률 null 작품(표본은 충분하나 유효 연독쌍 완독자 0, 예: 1화 작품)을 순위에서 뺄까?**
   - 알고 있는 것: D-04는 "26의 null = 표본 부족"만 언급. 점수는 두 비율의 50:50 평균이라 null이면 계산 불가.
   - 권고: 제외(종합 점수·배지 모두 정의 불가). 사용자에게 한 줄 확인 후 확정.
2. **RESOLVED (50 유지, `ranking_config()` 한 곳에서 교체 가능 — 실제 분포 재보정은 출시 후 후속)** — **`reach_reference`(50)·가중치 보정 재확인** — 일회용 DB `26-READING-CALIBRATION.md` 분포가 있으면 대조. 상수 1곳.
3. **RESOLVED (U-02: 바꾸지 않음)** — **홈 주간 랭킹 슬라이더를 스냅샷으로 바꿀지(D-16 위임)** — 권고: **바꾸지 않는다.** 홈 슬라이더 전환은 Deferred(홈 인기 정렬 전환) 항목과 겹치고 `app/page.tsx` 충돌 면적만 키운다. 이 phase는 `더보기 ›` 링크 3개만 추가.
4. **RESOLVED (23-USER-SETUP.md·총괄이 적용 순서 관리)** — **공유 DB 적용 순서:** 0052~0056이 미적용이라 0062는 그 뒤에만 적용 가능 — 총괄이 순서를 관리.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | 테스트·빌드 | ✓ | v22.14.0 | — |
| vitest | 테스트 | ✓ | 4.1.11 | — |
| Next.js | 페이지 | ✓ | 16.3.2 | — |
| 일회용 Supabase DB(0051~0058 적용) | DB 테스트·refresh 실측 | 미프로브(연결 금지 지침) | — | `node scripts/check-env.mjs`로 키 존재만 확인, DB 테스트는 게이트로 skip(`todo` 표시) |
| pg_cron(공유 DB) | 월요일 예약 | ✗(사용자 선행 작업) | — | 없음 — 스냅샷 없음 안내 카드가 정상 상태 |
| graphify | 코드 질의 | ✓(`graphify-out/graph.json` 존재) | — | — |

**Missing dependencies with no fallback:** 없음(pg_cron은 사용자 작업이며 화면은 비어 있음 상태를 정상 처리).
**Missing dependencies with fallback:** 일회용 DB 미접속 시 DB 테스트는 skip/todo.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest 4.1.11 (`vitest.config.ts`: `unit` / `db` 두 project, 내용 기준 자동 분류) |
| Config file | `vitest.config.ts` (`DB_MARKER`가 `helpers/db`·`SUPABASE_DB_URL`·`postgres(` 포함 파일을 db 프로젝트로 보냄) |
| Quick run command | `node node_modules/vitest/vitest.mjs run tests/ranking tests/reader/navigation.test.ts tests/mcp/migration-oauth-boundary.test.ts` |
| Full suite command | `node node_modules/vitest/vitest.mjs run` (일회용 DB 게이트 off 시 DB 스위트는 `todo`/skip) |

**DB 테스트 게이트 패턴(26·27 확인):** Phase 26은 `describe.runIf(process.env.WORK_READING_METRICS_DB_TEST === '1')` + 아닐 때 가시적 `it.todo`, `tests/helpers/db.ts`의 `pgPool`(=`SUPABASE_DB_URL`)·`createTestUser`·`deleteTestUserStrict`로 실제 사용자·작품·읽기 행을 만든다. Phase 27은 `describe.skipIf(!process.env.SUPABASE_DB_URL)` + `ymudwg` 포함 URL이면 throw. **23 권고:** `RANKING_DB_TEST=1` + `SUPABASE_DB_URL` 필수 + `ymudwg` 거부(27) + 가능하면 `assertDisposableRef`(MCP 가드). 공유 `.env.local`이 섞이지 않도록 프로세스 환경변수로 일회용 DB를 고정하고(STATE 주의사항) `.env*`는 읽지 않는다.

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| RANK-03 | 0062 번호·`cron.` 부재·`create extension` 부재·`ranking_config()` 값·함수 EXECUTE 전부 회수·정책 문구·INVOKER | static unit | `node node_modules/vitest/vitest.mjs run tests/ranking/ranking-migration.test.ts` | ❌ Wave 0 |
| RANK-03 | KST 창 계산(주간·월간·all) 경계 | DB(게이트) | `RANKING_DB_TEST=1 … run tests/ranking/ranking-refresh.database.test.ts` | ❌ Wave 0 |
| RANK-02/03 | `ranking_compute_metrics(-∞,∞)` = `work_reading_metrics` (패리티) | DB(게이트) | 동일 | ❌ Wave 0 |
| RANK-02 | 소유자·미인증·삭제 프로필·5명 미만 제외, 연독률 null 제외 | DB(게이트) + TS 참조 구현 unit | 동일 / `tests/ranking/ranking.test.ts` | ❌ Wave 0 |
| RANK-02 | 점수식 참조 구현·소수 독자 100% 비우세·타이브레이크 | unit | `run tests/ranking/ranking.test.ts` | ❌ Wave 0 |
| RANK-03 | refresh 멱등(재실행 후 entries 동일, run 1개)·prune·authenticated 호출 42501 | DB(게이트) | 동일 | ❌ Wave 0 |
| RANK-04 | 루키(10화/5만 자 경계, 90일 경계)·완결 플래그 | DB(게이트) + unit | 동일 | ❌ Wave 0 |
| RANK-02 | 읽기 변환: 필터·정렬 컬럼·100위 상한·`hasMore`·순위=인덱스+1·빈 상태 판별 | unit(fake supabase) | `run tests/ranking/ranking-list.test.ts` | ❌ Wave 0 |
| RANK-01 | `/ranking` variant=reader·활성 탭 ranking·서브 행 4 href·`aria-current` | unit | `run tests/reader/navigation.test.ts tests/reader/reader-header.test.ts` | ✅ 갱신 필요 |
| RANK-01/02 | `ListFilterBar` 확장(기간 셀렉트·`statusLocked`·`statusResetsSort=false`·21 회귀 없음) | unit | `run tests/reader/series-list-components.test.ts tests/ranking/ranking-page.test.ts` | ✅/❌ |
| RANK-04 | 빈 상태 4종·`hall` 셸·오류 카드 카피 | unit(렌더 문자열) | `run tests/ranking/ranking-page.test.ts` | ❌ Wave 0 |
| (경계) | 새 테이블 `oauth_browser_only`·definer 가드 | static unit | `run tests/mcp/migration-oauth-boundary.test.ts` | ✅ (0062 포함 자동 검사) |
| (경계) | 카탈로그 49개 테이블·OAuth 베어러 0행 | DB(게이트, MCP 일회용) | `run tests/mcp/read-boundary.database.test.ts` | ✅ 갱신 필요 |

### Sampling Rate
- **Per task commit:** 해당 태스크 테스트 파일 + `tests/mcp/migration-oauth-boundary.test.ts`(마이그레이션 변경 시)
- **Per wave merge:** `node node_modules/vitest/vitest.mjs run tests/ranking tests/reader tests/discovery tests/mcp/migration-oauth-boundary.test.ts` + `npx tsc --noEmit`
- **Phase gate:** 전체 unit green, 일회용 DB에서 0062 적용 → `RANKING_DB_TEST=1` 스위트 + read-boundary 통과, 브라우저(3100/일회용 DB) 확인 후 `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `tests/ranking/ranking-migration.test.ts` — 정적 계약(REQ RANK-03, 경계)
- [ ] `tests/ranking/ranking.test.ts` — 상수 사본 일치·점수 참조 구현·URL 정규화·기간 라벨
- [ ] `tests/ranking/ranking-list.test.ts` — 읽기 변환·상한·빈 상태 판별
- [ ] `tests/ranking/ranking-page.test.ts` — 컴포넌트·카피
- [ ] `tests/ranking/ranking-refresh.database.test.ts` — 실DB(게이트)
- [ ] 기존 갱신: `tests/reader/navigation.test.ts`, `tests/reader/reader-header.test.ts`, `tests/reader/series-list-components.test.ts`, `tests/mcp/read-boundary.database.test.ts`(EXPECTED_PUBLIC_TABLES +2)
- 프레임워크 설치: 없음(기존).

## Security Domain

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (공개 열람) | — |
| V3 Session Management | no | — |
| V4 Access Control | yes | refresh·config·compute 함수 EXECUTE 전 롤 회수; 테이블 쓰기는 service_role만; OAuth 베어러 restrictive 정책 |
| V5 Input Validation | yes | URL 쿼리 화이트리스트 정규화(알 수 없는 값→기본), PostgREST `.eq` 파라미터화, `p_kind` check 제약 |
| V6 Cryptography | no | — |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| 임의 사용자가 refresh 실행(DoS·집계 조작) | Elevation/DoS | `revoke all`, INVOKER, 테스트로 42501 확인 |
| MCP OAuth 베어러가 랭킹 테이블 읽기 | Info disclosure | `oauth_browser_only` restrictive 정책(0039 D-17) |
| 미인증 계정·작가 본인으로 순위 조작 | Tampering | 0054와 같은 제외 규칙(`user_is_verified`·owner·삭제 프로필) |
| search_path 주입 | Elevation | 함수 `set search_path = ''` + 완전 한정 이름 |
| 스냅샷으로 삭제 작품 노출 | Info disclosure | 읽기에서 `works!inner` + RLS/삭제·블라인드 필터 |
| 동시 refresh 경합 | Tampering | `pg_advisory_xact_lock` |

## 충돌 위험 (Phase 22·29 병행)

| 파일 | 23 변경 | 충돌 위험 |
|------|---------|-----------|
| `lib/reader/navigation.ts` | `ranking` 탭 href, `READER_SUB_ROWS.ranking`, `getHeaderVariant`, `getActiveMainTab`, 신규 `RankingSubKey` | **높음**: Phase 22가 바로 아래 `library` 탭 href·서브 행(같은 객체 인접 줄)과 `getHeaderVariant`/`getActiveMainTab`에 `/library`를 추가할 가능성 큼. 현재 22·29 브랜치는 이 파일에 diff 없음(2026-12-13 확인) |
| `components/reader/reader-header-frame.tsx` | 서브 행 활성 판정 분기 | 중간(22도 서브 행 활성 판정이 필요해지면 동일 함수 수정) |
| `app/page.tsx` | 섹션 제목 옆 `더보기 ›` 3개 | 낮음~중간(22가 `RecentlyReadSection` 근처를 수정할 수 있음). 홈 슬라이더는 건드리지 않음 |
| `components/reader/list-filter-bar.tsx` | 선택 prop 4개 추가 | 중간(22가 같은 컴포넌트에 prop 추가 가능성) |
| `tests/mcp/read-boundary.database.test.ts` | `EXPECTED_PUBLIC_TABLES` +2, 주석 수 | 높음(22·29도 새 테이블이면 같은 배열) |
| `.planning/REQUIREMENTS.md`·ROADMAP·STATE | — | 총괄 몫(plan 범위 밖) |

완화: navigation·header·ListFilterBar 변경은 **Wave 1의 작은 별도 plan**으로 먼저 끝내 병합 창을 줄이고, 변경 줄은 새 상수·새 함수 위주로 추가해 줄 단위 충돌을 최소화한다(기존 줄 수정은 `ranking` 탭 `href` 한 줄과 서브 행 4줄뿐). 병합 시 충돌은 두 쪽 모두 유지하는 방식으로 해소.

## 권장 Plan 분할 (waves)

| Plan | Wave | 내용 | 요구사항 | 의존 |
|------|------|------|----------|------|
| 23-01 | 1 | `0062_reader_ranking.sql`(config·테이블·RLS·oauth 정책·compute·refresh·prune) + 정적 테스트 + DB 테스트(게이트) + read-boundary 카탈로그 +2 + `23-USER-SETUP.md` | RANK-03, RANK-02 | 없음 |
| 23-02 | 1 | `lib/reader/ranking.ts`·`lib/discovery/ranking-list.ts`(상수 사본·정렬 컬럼·URL 정규화·href 빌더·기준일 라벨·읽기 변환) + 단위 테스트. **테이블·컬럼 계약은 위 §1을 인터페이스로 고정**해 01과 병렬 | RANK-02 | 없음(스키마 계약 문서) |
| 23-03 | 1 | `navigation.ts`·`ReaderHeaderFrame` 활성 판정·홈 `더보기 ›` 3개·`ListFilterBar` 확장 + 테스트 갱신 | RANK-01 | 없음 |
| 23-04 | 2 | `/ranking` 페이지·`RankBadge`·`RatioBadge`·`RankingEmpty`·`HallOfFameShell`·loading/error·FLAG 4건 반영 + 컴포넌트 테스트 | RANK-01, 02, 04 | 02, 03 |
| 23-05 | 3 | 일회용 DB에 0062 적용·`RANKING_DB_TEST=1` 실행·`ranking_refresh_all` 수동 호출 후 브라우저 확인(데스크톱·375px)·**목업 Artifact(CLAUDE.md UI phase 규칙)**·graphify·추적성 동기화 | 전체 | 01, 04 |

23-05는 사람 확인 체크포인트(브라우저·pg_cron 등록은 사용자 몫)를 포함한다. Codex planner가 만든 plan이 이 분할과 달라도 의존 방향(01·02·03 → 04 → 05)은 유지할 것.

## Sources

### Primary (HIGH confidence)
- 저장소 코드·마이그레이션 직접 확인: `0052`·`0053`·`0054`·`0056`·`0058`·`0039` 일부, `tests/mcp/*`, `tests/reader/work-reading-metrics*.test.ts`, `tests/search/search.database.test.ts`, `vitest.config.ts`, `lib/reader/navigation.ts`, `components/reader/{list-filter-bar,series-card,work-grid,reader-header-frame}.tsx`, `lib/discovery/work-list.ts`, `app/series/series-list-content.tsx`, `app/page.tsx`
- Next.js 16.3.2 로컬 문서: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/page.md` (`searchParams` Promise)

### Secondary (MEDIUM confidence)
- https://github.com/citusdata/pg_cron — `cron.timezone` 기본 GMT, `cron.schedule(job_name, schedule, command)`, `cron.unschedule(name)`, 단일 DB 설치
- https://supabase.com/docs/guides/cron — Supabase Cron은 pg_cron 기반, 동시 8개·작업당 10분 권고, `cron.job_run_details`에 실행 기록

### Tertiary (LOW confidence)
- 호스팅 Supabase의 pg_cron 시간대 고정·`statement_timeout` 기본값·확장 활성화 SQL 권한(Assumptions A1, A4, A8)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — 기존 의존성만 사용, 버전 로컬 확인
- Architecture: HIGH — 0054 정의와 기존 UI 컴포넌트를 직접 읽고 설계, SQL 골격은 일회용 DB 검증 전(구현 단계 확인 필요)
- Pitfalls: HIGH — 헤더 활성 판정·정적 경계 테스트·DB_MARKER 분류는 코드로 확인
- pg_cron 호스팅 세부: MEDIUM — 공식 문서 일부만 확인

**Research date:** 2026-12-13
**Valid until:** 2027-01-12 (30일; 단, 0051~0058 적용 상태·Phase 22/29 병합 상황이 바뀌면 충돌 절 재확인)

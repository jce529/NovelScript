# Phase 23 — 공유 DB 사용자 설정 (pg_cron 랭킹 갱신)

> 이 문서는 **사용자가 공유 Supabase 프로젝트에서 직접** 실행하는 절차다(D-08). 실행기·에이전트는 공유 DB에 접속하거나 아래 SQL을 실행하지 않는다.
> 마이그레이션 `0062_reader_ranking.sql`은 `pg_cron`을 만들거나 참조하지 않으므로, 확장을 켜기 전에도 적용된다.

## 0. 선행 조건: 마이그레이션 적용 순서

공유 DB에 아래 순서로 적용돼 있어야 한다. **0051은 필요 없다**(U-03, 보류 중이어도 무관).

| 순서 | 파일 | 0062가 쓰는 것 |
|------|------|----------------|
| 1 | `0052_verified_completion.sql` | `public.user_is_verified()` (미인증 독자 제외) |
| 2 | `0053_reader_completion_config.sql` | `public.reading_completion_config().min_sample_readers` (표본 5명) |
| 3 | `0054_work_reading_metrics.sql` | 같은 지표 정의(작품 페이지 값과 일치하는 기준, 패리티 테스트 대상) |
| 4 | `0056_works_serial_status.sql` | `works.serial_status` (완결작 플래그) |
| 5 | `0062_reader_ranking.sql` | 스냅샷 테이블 2개 + `ranking_refresh_all()` |

적용 여부 확인(SQL Editor):

```sql
select to_regprocedure('public.user_is_verified(uuid)') is not null            as has_0052,
       to_regprocedure('public.reading_completion_config()') is not null       as has_0053,
       to_regprocedure('public.work_reading_metrics(uuid)') is not null        as has_0054,
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'works'
                  and column_name = 'serial_status')                          as has_0056,
       to_regprocedure('public.ranking_refresh_all(timestamptz)') is not null  as has_0062;
```

다섯 값이 모두 `true`여야 다음 단계로 간다.

## 1. pg_cron 확장 활성화

Supabase Dashboard → **Database → Extensions** → `pg_cron` 검색 → 켜기.

(대시보드 대신 SQL Editor를 쓰려면 아래 한 줄. 대시보드에서 켰다면 생략.)

```sql
create extension if not exists pg_cron;
```

## 2. 최초 1회 수동 집계

예약 전에 화면이 비어 있지 않도록 지금 시각 기준으로 한 번 계산한다. 지난주·지난달·누적 세 스냅샷이 한 트랜잭션으로 만들어진다.

```sql
select public.ranking_refresh_all();
```

결과 확인:

```sql
select period_kind, period_start, period_end, generated_at, entry_count
  from public.ranking_snapshot_runs
 order by period_kind, period_start desc;
```

`entry_count`가 0이어도 정상이다 — 표본(도달 독자 5명) 미달이거나 연독률이 없는 작품은 순위에서 빠진다(D-04, U-01). 이 경우 `/ranking`은 안내 카드를 보여 준다.

## 3. 매주 월요일 00:00 KST 예약 등록

pg_cron은 **UTC**로 동작한다. 월요일 00:00 KST = **일요일 15:00 UTC** → cron 식 `0 15 * * 0`.

같은 이름(`ranking-refresh`)의 기존 job이 있으면 먼저 해제하고 다시 등록한다(여러 번 실행해도 안전).

```sql
select cron.unschedule(jobid)
  from cron.job
 where jobname = 'ranking-refresh';

select cron.schedule(
  'ranking-refresh',
  '0 15 * * 0',
  $$select public.ranking_refresh_all()$$
);
```

- `cron.unschedule(jobid)`는 `SELECT`로 호출한다(기존 job이 없으면 0행이라 아무 일도 안 일어난다).
- 실행은 job 소유자(`postgres`) 권한이다. `ranking_refresh_all()`은 `anon`·`authenticated`·`service_role`에 EXECUTE가 없으므로 앱에서 호출되지 않는다(정상).
- `ranking_refresh_all()`은 인자 없이 `now()`를 쓴다. 월요일 00:00 KST 실행이면 지난주 = 직전 월~일(KST), 지난달 = 직전 달력 월(KST), 누적 = 이번 주 월요일 00:00 KST 이전 전체.

## 4. 등록·실행 결과 확인

```sql
select jobid, jobname, schedule, command, active
  from cron.job
 where jobname = 'ranking-refresh';
```

기대값: `schedule = '0 15 * * 0'`, `active = true`.

첫 예약 실행(일요일 15:00 UTC) 이후:

```sql
select d.status, d.return_message, d.start_time, d.end_time
  from cron.job_run_details d
  join cron.job j on j.jobid = d.jobid
 where j.jobname = 'ranking-refresh'
 order by d.start_time desc
 limit 5;
```

- `status = 'succeeded'`이면 정상. `failed`면 `return_message`에 원인이 있다. 갱신 함수는 예외를 삼키지 않으므로, 실패 시 세 스냅샷 모두 이전 값이 그대로 남는다(부분 갱신 없음).
- 스냅샷 보관: 주간 최근 8개, 월간 최근 6개, 누적 1개(매주 제자리 갱신).

## 5. 알려진 한계·정상 상태

- **D-09 `opened_at` 한계:** `chapter_reading_state.opened_at`은 회차를 **처음 연 시각**만 보존한다. 이전 주에 처음 열고 이번 주에 다시 읽기만 한 기록은 이번 주 도달로 잡히지 않는다(이번 주에 완독했다면 `completed_at`으로 잡힌다). 사용자 결정(D-09) 그대로다.
- **pg_cron 설정 전 안내 카드는 정상:** 1~3단계를 하기 전에는 `ranking_snapshot_runs`가 비어 있어 `/ranking`이 "스냅샷 없음" 안내 카드를 보여 준다. 오류가 아니다.
- 2단계의 수동 집계 이후 첫 예약 실행 전까지는 수동 집계 시점 기준 스냅샷이 보인다.
- 시간대 설정(`cron.timezone`)은 바꾸지 않는다고 가정한다. 바꿀 수 있는 환경이라도 이 문서의 UTC 식을 그대로 쓴다.

## 되돌리기

```sql
select cron.unschedule(jobid) from cron.job where jobname = 'ranking-refresh';
```

스냅샷 테이블과 함수는 그대로 남고, 더 이상 자동 갱신되지 않는다.

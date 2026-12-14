begin;

-- Phase 23 (23-01, RANK-02 / RANK-03 / RANK-04): 독자용 랭킹 스냅샷.
--
-- 핵심 계약 (23-CONTEXT D-01..D-15, 23-RESEARCH 핵심 설계 결정 1~7, 사용자 결정 U-01 / U-03):
--   * D-01 순위는 Phase 26 지표(완독률·연독률)로만 매긴다. 0054 work_reading_metrics와 같은 정의를
--     전 작품 set-based 함수 ranking_compute_metrics(p_from, p_to)로 다시 계산한다.
--   * D-05 유효 독자: 작품 소유자 본인 / 미인증 계정(public.user_is_verified, 0052 정의) /
--     삭제 프로필을 도달·완독·연독 모든 분모·분자에서 제외한다.
--   * D-09 기간 판정: opened_at 또는 completed_at이 반열림 창 [p_from, p_to)에 든 기록이 도달,
--     완독은 창 안 completed_at만, 연독 분자는 창 안 완독자 중 다음 유효 회차 행이 있는 독자
--     (다음 회차 열람 시점은 제한하지 않는다, 26 D-04).
--   * D-04 / U-01: 도달 독자 min_sample_readers(5) 미만이거나 완독률·연독률 중 하나라도 null이면
--     스냅샷에 저장하지 않는다.
--   * D-02 종합 점수 = (w_c * 완독률 + w_r * 연독률) * least(1, ln(1+n) / ln(1+reach_reference)),
--     소수 6자리 고정. 상수 원본은 ranking_config() 한 곳.
--   * D-07 / D-08: weekly = 지난주(월~일, KST), monthly = 지난달(KST), all = 누적(이번 주 월요일
--     00:00 KST까지). 예약 실행은 사용자가 공유 DB에서 직접 등록한다(23-USER-SETUP.md).
--     이 마이그레이션은 예약 확장을 만들거나 참조하지 않는다(확장이 꺼진 DB에서도 적용 가능).
--   * D-11 루키: 공개 유효 회차 10화 이상 또는 5만 자 이상, 첫 공개 회차 published_at이 p_now 기준
--     90일 이내. D-13 완결: works.serial_status(0056) 스냅샷 시점 값.
--   * D-15 100위 상한은 읽기 시점에 적용한다(장르 필터 후 1~100위). 저장은 표본 충족 작품 전부.
--   * U-03: 0051을 전제하지 않는다. 의존 객체는 0024(chapter_reading_state, chapters.char_count),
--     0032(works.is_branch_draft), 0052(user_is_verified), 0053(reading_completion_config),
--     0056(works.serial_status)뿐이다.
--
-- 보안 경계:
--   * 새 SECURITY DEFINER 함수는 없다. 계산·갱신 함수는 모두 SECURITY INVOKER + 빈 search_path +
--     public / anon / authenticated / service_role EXECUTE 회수. 예약 작업과 마이그레이션은 소유자
--     postgres로 실행하므로 EXECUTE grant가 필요 없다. 일반 사용자 호출은 42501.
--   * 두 스냅샷 테이블은 공개 읽기(select to anon, authenticated using (true))이며, 0039 D-17의
--     restrictive oauth_browser_only로 MCP OAuth 베어러는 0행이다. 행당 가시성 함수 정책은 두지 않는다
--     (0050 BUG-02 타임아웃 전례). 삭제·블라인드 작품은 읽기 질의의 works!inner 임베드가 거른다.

-- ---------------------------------------------------------------------------
-- 1. 상수 원본 (DB 내부 전용)
--    weight_completion / weight_retention: 종합 점수 가중치 0.5 / 0.5 (D-02)
--    reach_reference: 도달 독자 로그 보정 기준 50명 (D-02, 실제 분포 재보정은 후속)
--    rookie_min_chapters / rookie_min_chars / rookie_max_age_days: 10화 / 5만 자 / 90일 (D-11)
--    max_rank: 읽기 상한 100위 (D-15)
--    keep_weekly_runs / keep_monthly_runs: 보관 run 수 8 / 6
-- ---------------------------------------------------------------------------
create or replace function public.ranking_config(
  out weight_completion numeric,
  out weight_retention numeric,
  out reach_reference integer,
  out rookie_min_chapters integer,
  out rookie_min_chars integer,
  out rookie_max_age_days integer,
  out max_rank integer,
  out keep_weekly_runs integer,
  out keep_monthly_runs integer
) returns record
language sql stable set search_path = '' as $$
  select
    0.5::numeric,
    0.5::numeric,
    50::integer,
    10::integer,
    50000::integer,
    90::integer,
    100::integer,
    8::integer,
    6::integer;
$$;

revoke all on function public.ranking_config()
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. 스냅샷 테이블
-- ---------------------------------------------------------------------------
create table if not exists public.ranking_snapshot_runs (
  id            uuid primary key default gen_random_uuid(),
  period_kind   text not null check (period_kind in ('weekly', 'monthly', 'all')),
  period_start  timestamptz not null,  -- 포함. 'all'은 'epoch' 고정
  period_end    timestamptz not null,  -- 제외(반열림 [start, end))
  generated_at  timestamptz not null default now(),
  entry_count   integer not null default 0,
  unique (period_kind, period_start),
  check (period_end > period_start)
);

create table if not exists public.ranking_snapshot_entries (
  run_id                  uuid not null references public.ranking_snapshot_runs(id) on delete cascade,
  work_id                 uuid not null references public.works(id) on delete cascade,
  reached_readers         integer not null,
  completion_rate         double precision not null,
  retention_rate          double precision not null,
  overall_score           double precision not null,
  genre                   text,
  serial_status           text not null check (serial_status in ('ongoing', 'completed')),
  is_rookie               boolean not null default false,
  published_chapter_count integer not null default 0,
  primary key (run_id, work_id)
);

create index if not exists ranking_snapshot_entries_run_genre_idx
  on public.ranking_snapshot_entries (run_id, genre);
-- works 삭제 cascade용.
create index if not exists ranking_snapshot_entries_work_idx
  on public.ranking_snapshot_entries (work_id);

alter table public.ranking_snapshot_runs enable row level security;
alter table public.ranking_snapshot_entries enable row level security;

drop policy if exists ranking_runs_public_read on public.ranking_snapshot_runs;
create policy ranking_runs_public_read on public.ranking_snapshot_runs
  for select to anon, authenticated using (true);
drop policy if exists ranking_entries_public_read on public.ranking_snapshot_entries;
-- 23-05 교차 검토(BLOCKER): 스냅샷 뒤에 삭제·블라인드·가지 초안이 된 작품의 지표가 직접 조회로
-- 새지 않도록 현재 공개 상태를 정책에서 다시 본다. 행마다 함수를 부르지 않고 works PK 단건 조회로
-- 인라인 검사한다(0050 피드 타임아웃 전례). works RLS(works_public_read)도 함께 적용된다.
create policy ranking_entries_public_read on public.ranking_snapshot_entries
  for select to anon, authenticated using (
    exists (
      select 1 from public.works w
       where w.id = ranking_snapshot_entries.work_id
         and w.deleted_at is null
         and not w.is_branch_draft
         and not w.admin_blinded
    )
  );

-- 0039 D-17: OAuth bearers (JWT client_id) are blocked on every table outside the four MCP read
-- tables (restrictive, intersects the read policies above; browser sessions and anon unchanged).
drop policy if exists oauth_browser_only on public.ranking_snapshot_runs;
create policy oauth_browser_only on public.ranking_snapshot_runs
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.ranking_snapshot_entries;
create policy oauth_browser_only on public.ranking_snapshot_entries
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

revoke all on table public.ranking_snapshot_runs, public.ranking_snapshot_entries
  from public, anon, authenticated, service_role;
grant select on table public.ranking_snapshot_runs, public.ranking_snapshot_entries
  to anon, authenticated;
grant all on table public.ranking_snapshot_runs, public.ranking_snapshot_entries
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. 기간 지표 (전 작품 set-based, 0054 정의 + 기간 창)
--    p_from = '-infinity', p_to = 'infinity'이면 work_reading_metrics와 같은 값(패리티 DB 테스트).
--    반환 비율은 표본 미달이거나 분모가 0이면 null (0054 DTO와 같은 규칙).
-- ---------------------------------------------------------------------------
create or replace function public.ranking_compute_metrics(p_from timestamptz, p_to timestamptz)
returns table (
  work_id uuid,
  reached_readers integer,
  total_reached bigint,
  total_completed bigint,
  pair_completed bigint,
  pair_next_opened bigint,
  completion_rate double precision,
  retention_rate double precision
)
language sql stable security invoker set search_path = '' as $$
  with live_works as (
    select w.id, w.owner_id
      from public.works w
     where w.deleted_at is null
       and not coalesce(w.admin_blinded, false)
       and not coalesce(w.is_branch_draft, false)
  ),
  ordered as (
    select
      c.work_id,
      c.id as chapter_id,
      (c.is_published = true and c.deleted_at is null and not coalesce(c.admin_blinded, false)) as is_live,
      lead(c.id) over w as next_id,
      lead(c.is_published = true and c.deleted_at is null and not coalesce(c.admin_blinded, false)) over w as next_live
    from public.chapters c
    join live_works lw on lw.id = c.work_id
    window w as (partition by c.work_id order by c.order_index, c.id)
  ),
  live_ch as (
    select o.work_id, o.chapter_id,
           case when coalesce(o.next_live, false) then o.next_id else null end as valid_next
      from ordered o
     where o.is_live
  ),
  -- 미인증 판정은 후보 독자 distinct 집합에 대해 한 번씩만 한다.
  verified as materialized (
    select p.id
      from (select distinct s.user_id
              from public.chapter_reading_state s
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
    select vs.work_id, vs.user_id, vs.chapter_id,
           coalesce(vs.completed_at >= p_from and vs.completed_at < p_to, false) as done_in
      from valid_state vs
     where (vs.opened_at >= p_from and vs.opened_at < p_to)
        or (vs.completed_at is not null and vs.completed_at >= p_from and vs.completed_at < p_to)
  ),
  chapter_counts as (
    select
      lc.work_id,
      lc.chapter_id,
      lc.valid_next,
      count(wd.user_id)::bigint as reached,
      count(wd.user_id) filter (where wd.done_in)::bigint as completed,
      count(nx.user_id) filter (where wd.done_in and lc.valid_next is not null)::bigint as next_opened
    from live_ch lc
    left join windowed wd on wd.chapter_id = lc.chapter_id
    left join valid_state nx on nx.user_id = wd.user_id and nx.chapter_id = lc.valid_next
    group by lc.work_id, lc.chapter_id, lc.valid_next
  ),
  readers as (
    select wd.work_id, count(distinct wd.user_id)::integer as n
      from windowed wd
     group by wd.work_id
  ),
  totals as (
    select
      cc.work_id,
      coalesce(max(r.n), 0)::integer as reached_readers,
      coalesce(sum(cc.reached), 0)::bigint as total_reached,
      coalesce(sum(cc.completed), 0)::bigint as total_completed,
      coalesce(sum(cc.completed) filter (where cc.valid_next is not null), 0)::bigint as pair_completed,
      coalesce(sum(cc.next_opened) filter (where cc.valid_next is not null), 0)::bigint as pair_next_opened
    from chapter_counts cc
    left join readers r on r.work_id = cc.work_id
    group by cc.work_id
  )
  select
    t.work_id,
    t.reached_readers,
    t.total_reached,
    t.total_completed,
    t.pair_completed,
    t.pair_next_opened,
    case when t.reached_readers >= cfg.min_sample_readers and t.total_reached > 0
      then (t.total_completed::numeric / t.total_reached::numeric)::double precision
    end,
    case when t.reached_readers >= cfg.min_sample_readers and t.pair_completed > 0
      then (t.pair_next_opened::numeric / t.pair_completed::numeric)::double precision
    end
  from totals t
  cross join public.reading_completion_config() cfg;
$$;

revoke all on function public.ranking_compute_metrics(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. 스냅샷 갱신 (한 기간 종류)
--    p_now 기준 KST 창:
--      weekly : [지난주 월요일 00:00 KST, 이번 주 월요일 00:00 KST)
--      monthly: [지난달 1일 00:00 KST, 이번 달 1일 00:00 KST)
--      all    : 저장 [epoch, 이번 주 월요일 00:00 KST), 계산 [-infinity, 이번 주 월요일 00:00 KST)
--    같은 (period_kind, period_start) 재실행은 같은 run을 제자리 교체한다(멱등).
--    예외를 삼키지 않는다: 실패는 호출 트랜잭션 전체를 롤백한다.
-- ---------------------------------------------------------------------------
create or replace function public.ranking_refresh_snapshot(p_kind text, p_now timestamptz default now())
returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_kst timestamp;
  v_week timestamp;
  v_start timestamptz;
  v_end timestamptz;
  v_calc_from timestamptz;
  v_cfg record;
  v_run uuid;
  v_count integer := 0;
  v_keep integer;
begin
  if p_kind is null or p_kind not in ('weekly', 'monthly', 'all') then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_now is null or not pg_catalog.isfinite(p_now) then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  -- cron과 수동 실행을 직렬화한다(트랜잭션 종료 시 해제).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ranking_refresh'));

  select * into v_cfg from public.ranking_config();

  v_kst := p_now at time zone 'Asia/Seoul';
  v_week := pg_catalog.date_trunc('week', v_kst);

  if p_kind = 'weekly' then
    v_start := (v_week - interval '7 days') at time zone 'Asia/Seoul';
    v_end := v_week at time zone 'Asia/Seoul';
    v_calc_from := v_start;
    v_keep := v_cfg.keep_weekly_runs;
  elsif p_kind = 'monthly' then
    v_start := (pg_catalog.date_trunc('month', v_kst) - interval '1 month') at time zone 'Asia/Seoul';
    v_end := pg_catalog.date_trunc('month', v_kst) at time zone 'Asia/Seoul';
    v_calc_from := v_start;
    v_keep := v_cfg.keep_monthly_runs;
  else
    v_start := 'epoch'::timestamptz;
    v_end := v_week at time zone 'Asia/Seoul';
    v_calc_from := '-infinity'::timestamptz;
    v_keep := null;
  end if;

  insert into public.ranking_snapshot_runs as r (period_kind, period_start, period_end, generated_at, entry_count)
  values (p_kind, v_start, v_end, pg_catalog.now(), 0)
  on conflict (period_kind, period_start) do update
    set period_end = excluded.period_end,
        generated_at = excluded.generated_at,
        entry_count = 0
  returning r.id into v_run;

  delete from public.ranking_snapshot_entries e where e.run_id = v_run;

  insert into public.ranking_snapshot_entries (
    run_id, work_id, reached_readers, completion_rate, retention_rate, overall_score,
    genre, serial_status, is_rookie, published_chapter_count
  )
  with work_shape as (
    select
      c.work_id,
      count(*)::integer as live_chapters,
      coalesce(sum(coalesce(c.char_count, 0)), 0)::bigint as live_chars,
      min(c.published_at) as first_published_at
    from public.chapters c
    where c.is_published = true
      and c.deleted_at is null
      and not coalesce(c.admin_blinded, false)
    group by c.work_id
  )
  select
    v_run,
    m.work_id,
    m.reached_readers,
    m.completion_rate,
    m.retention_rate,
    round(
      (
        (v_cfg.weight_completion * (m.total_completed::numeric / m.total_reached::numeric)
          + v_cfg.weight_retention * (m.pair_next_opened::numeric / m.pair_completed::numeric))
        * least(1::numeric, ln(1 + m.reached_readers::numeric) / ln(1 + v_cfg.reach_reference::numeric))
      ),
      6
    )::double precision,
    w.genre,
    w.serial_status,
    coalesce(
      (ws.live_chapters >= v_cfg.rookie_min_chapters or ws.live_chars >= v_cfg.rookie_min_chars)
      and ws.first_published_at > p_now - pg_catalog.make_interval(days => v_cfg.rookie_max_age_days),
      false
    ),
    coalesce(ws.live_chapters, 0)
  from public.ranking_compute_metrics(v_calc_from, v_end) m
  join public.works w on w.id = m.work_id
  left join work_shape ws on ws.work_id = m.work_id
  where m.completion_rate is not null
    and m.retention_rate is not null;

  get diagnostics v_count = row_count;

  update public.ranking_snapshot_runs r set entry_count = v_count where r.id = v_run;

  -- 보관: weekly 최근 8개, monthly 최근 6개 run만 남긴다(entries는 cascade).
  if v_keep is not null then
    delete from public.ranking_snapshot_runs r
     where r.period_kind = p_kind
       and r.id not in (
         select k.id from public.ranking_snapshot_runs k
          where k.period_kind = p_kind
          order by k.period_start desc
          limit v_keep
       );
  end if;

  return v_count;
end;
$$;

revoke all on function public.ranking_refresh_snapshot(text, timestamptz)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. 세 기간 일괄 갱신 (예약 작업 진입점, 단일 트랜잭션)
--    하나라도 실패하면 호출 문장 전체가 롤백되어 이전 스냅샷이 그대로 남는다.
-- ---------------------------------------------------------------------------
create or replace function public.ranking_refresh_all(p_now timestamptz default now())
returns void
language plpgsql volatile security invoker set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ranking_refresh'));
  perform public.ranking_refresh_snapshot('weekly', p_now);
  perform public.ranking_refresh_snapshot('monthly', p_now);
  perform public.ranking_refresh_snapshot('all', p_now);
end;
$$;

revoke all on function public.ranking_refresh_all(timestamptz)
  from public, anon, authenticated, service_role;

-- 23-05 교차 검토: profiles RLS는 본인 행만 열어 두어 비로그인·다른 독자는 profiles(pen_name)
-- 임베드로 작가 필명을 읽지 못한다(또 works↔profiles 관계가 여럿이라 임베드가 모호하다).
-- 0057 get_public_author_profile과 같은 공개 기준(삭제되지 않은 프로필, 빈 필명 제외, 독자에게
-- 보이는 작품 보유)으로 순위 카드에 필요한 필명만 묶어서 돌려준다. 한 번에 최대 100명.
create or replace function public.ranking_public_pen_names(p_owner_ids uuid[])
returns table (owner_id uuid, pen_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, btrim(p.pen_name)
  from public.profiles p
  where public.mcp_reject_oauth_caller()
    and p.id = any (p_owner_ids[1:100])
    and p.deleted_at is null
    and nullif(btrim(p.pen_name), '') is not null
    and exists (select 1 from public.works w
                where w.owner_id = p.id and public.world_work_reader_visible(w.id));
$$;
revoke all on function public.ranking_public_pen_names(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.ranking_public_pen_names(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';

commit;

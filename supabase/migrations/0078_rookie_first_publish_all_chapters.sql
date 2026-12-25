begin;

-- A-09 후속 (2026-12-25 사용자 결정): 신인(루키) 90일은 숨긴 회차까지 포함한 작품의 첫 발행일로 센다.
--
-- 0062는 지금 공개 중인 회차의 published_at만 봐서, 오래된 회차를 비공개로 돌리면 다시 신인이 될 수 있었다.
-- 바뀌는 것은 first_published_at 계산뿐이다. 10화·5만 자 조건과 회차 수는 지금처럼 공개 중인 회차만 센다.
-- 함수의 나머지는 0062 정의 그대로다. 저장된 스냅샷은 바꾸지 않으며 다음 랭킹 갱신부터 적용된다.
-- 0077(재발행해도 첫 발행일 유지) 뒤에 적용한다.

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
      count(*) filter (where c.is_live)::integer as live_chapters,
      coalesce(sum(coalesce(c.char_count, 0)) filter (where c.is_live), 0)::bigint as live_chars,
      -- 0078: 발행 취소·삭제·블라인드된 회차도 포함한다. 한 번도 발행하지 않은 회차는 published_at이 null이다.
      min(c.published_at) as first_published_at
    from (
      select ch.work_id, ch.char_count, ch.published_at,
             (ch.is_published and ch.deleted_at is null and not coalesce(ch.admin_blinded, false)) as is_live
      from public.chapters ch
    ) c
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

commit;

-- A-07 (2026-12-25 사용자 결정): 조회수·추천 검색어 부풀리기 차단.
-- * 공개 키로 부를 수 있던 increment_chapter_view(uuid), record_search_query(text)를 없애고,
--   같은 이름의 새 함수를 앱 서버(service_role)만 부를 수 있게 한다.
-- * 같은 사람은 같은 회차를 24시간에 한 번, 같은 검색어를 7일에 한 번만 센다.
--   7일은 추천 검색어 집계 기간과 같아서 "3번 이상"이 "서로 다른 3명 이상"에 가까워진다.
-- * 비로그인은 IP+브라우저로 구분하고, 한 IP에서는 회차·검색어마다 최대 5명까지만 센다.
-- * IP·브라우저 정보는 DB에 오지 않는다. 앱(lib/activity/count-marks.ts)이 서버 비밀값으로 만든 HMAC-SHA256
--   값만 받고, 여기서 대상(회차·검색어)을 섞어 한 번 더 해시해 저장한다. 그래서 이 표만으로는 한 사람의
--   열람·검색 목록을 이을 수 없다. 대상은 DB가 정규화한 값을 쓰므로 표기를 바꿔 다시 셀 수 없다.
-- * 이미 쌓인 조회수와 검색어는 바꾸지 않는다.
-- 주의: 0051은 옛 increment_chapter_view(uuid)를 다시 만들고 비로그인에 여는 파일이므로 0075 뒤에 적용하면 안 된다.
begin;

create table public.count_dedup_marks (
  visitor_hash text primary key check (visitor_hash ~ '^[0-9a-f]{64}$'),
  -- 비로그인만: 같은 IP의 인원 상한 확인용. 로그인 사용자는 null.
  network_hash text check (network_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
create index count_dedup_marks_network_idx on public.count_dedup_marks (network_hash) where network_hash is not null;
create index count_dedup_marks_expires_idx on public.count_dedup_marks (expires_at);

-- API 정책과 권한이 없다. 아래 SECURITY DEFINER 함수만 읽고 쓴다.
alter table public.count_dedup_marks enable row level security;
revoke all on table public.count_dedup_marks from public, anon, authenticated, service_role;
-- 0039 D-17: OAuth bearer(JWT client_id)는 MCP 읽기 표 4개 밖에서는 막는다.
create policy oauth_browser_only on public.count_dedup_marks
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- 이번 요청을 세도 되면 표시를 남기고 true. 이미 셌거나 IP 상한을 넘으면 false.
create or replace function public.claim_count_mark(
  p_target text, p_visitor text, p_network text, p_window interval
)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_visitor text;
  v_network text;
  v_claimed boolean;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if p_target is null or p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' or p_network !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  v_visitor := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to('visitor|' || p_visitor || '|' || p_target, 'UTF8')), 'hex');
  v_network := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to('network|' || p_network || '|' || p_target, 'UTF8')), 'hex');
  -- 같은 IP(로그인은 같은 사용자)의 동시 요청을 줄 세워 상한과 중복 확인이 어긋나지 않게 한다.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('count_dedup:' || coalesce(v_network, v_visitor), 0));
  if v_network is not null and (
    select count(*) from public.count_dedup_marks m
     where m.network_hash = v_network and m.visitor_hash <> v_visitor
       and m.expires_at > pg_catalog.clock_timestamp()
  ) >= 5 then
    return false;
  end if;
  insert into public.count_dedup_marks as m (visitor_hash, network_hash, expires_at)
  values (v_visitor, v_network, pg_catalog.clock_timestamp() + p_window)
  on conflict (visitor_hash) do update
    set expires_at = excluded.expires_at, network_hash = excluded.network_hash
    where m.expires_at <= pg_catalog.clock_timestamp();
  v_claimed := found;
  -- 예약 작업이 없으므로 지난 표시는 새 기록이 들어올 때마다 조금씩 지운다. 잠긴 행은 건너뛴다.
  if v_claimed then
    delete from public.count_dedup_marks d
     where d.visitor_hash in (
       select e.visitor_hash from public.count_dedup_marks e
        where e.expires_at <= pg_catalog.clock_timestamp()
        order by e.expires_at limit 100
        for update skip locked);
  end if;
  return v_claimed;
end;
$$;
revoke all on function public.claim_count_mark(text, text, text, interval) from public, anon, authenticated, service_role;

-- 조회수. 셀 수 있는 조건(공개 회차, 정지·탈퇴 계정 제외, 작가 본인 제외)은 0036·0039와 같다.
-- p_user_id는 앱이 세션에서 확인한 값이다.
drop function if exists public.increment_chapter_view(uuid);
create or replace function public.increment_chapter_view(
  p_chapter_id uuid, p_user_id uuid, p_visitor text, p_network text
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if p_user_id is not null and not public.user_can_write(p_user_id) then
    return false;
  end if;
  if not exists (
    select 1 from public.chapters c join public.works w on w.id = c.work_id
     where c.id = p_chapter_id and c.is_published and c.deleted_at is null and not c.admin_blinded
       and public.world_work_reader_visible(w.id)
       and (p_user_id is null or w.owner_id <> p_user_id)
  ) then
    return false;
  end if;
  if not public.claim_count_mark('view:' || p_chapter_id::text, p_visitor, p_network, interval '24 hours') then
    return false;
  end if;
  update public.chapters c set view_count = c.view_count + 1 where c.id = p_chapter_id;
  return true;
end;
$$;
revoke all on function public.increment_chapter_view(uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.increment_chapter_view(uuid, uuid, text, text) to service_role;

-- 검색어. 저장하는 값은 지금처럼 정규화한 검색어와 시각뿐이다.
drop function if exists public.record_search_query(text);
create or replace function public.record_search_query(p_term text, p_visitor text, p_network text)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_term text;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_term := public.search_safe_term(p_term);
  if p_term is null or v_term is null then
    return false;
  end if;
  if not public.claim_count_mark('search:' || v_term, p_visitor, p_network, interval '7 days') then
    return false;
  end if;
  insert into public.search_queries (term) values (v_term);
  return true;
end;
$$;
revoke all on function public.record_search_query(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.record_search_query(text, text, text) to service_role;

notify pgrst, 'reload schema';
commit;

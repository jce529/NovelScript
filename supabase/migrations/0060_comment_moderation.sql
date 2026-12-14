begin;

-- Phase 29-02: 댓글 신고·관리자 조치·댓글 정지 (CMT-04/05). 0059 위에 얹는다.
--
-- 경계
--   * 댓글 신고는 작품·회차 신고(reports, Phase 7 큐)와 분리된 comment_reports에 쌓는다(D-09).
--     reports·list_report_groups·moderate_report_group 등 Phase 7 객체는 바꾸지 않는다.
--   * 댓글 정지(D-12)는 user_sanctions.kind의 comment_suspension / comment_permanent_suspension과
--     profiles.comment_sanction_kind / comment_sanctioned_until 캐시다. 캐시는 apply_user_sanction()
--     단일 쓰기 경로로만 바뀐다(guard_profile_sanction_cache가 직접 변경을 막는다).
--     댓글 정지는 댓글·답글 작성(작성·수정)만 막고 user_can_write에는 영향이 없다. 계정 정지는
--     user_can_write를 통해 계속 댓글 작성도 막는다. 만료는 조회 시점 DB now()로 판정한다.
--   * 관리자 조치는 service_role 전용 RPC 한 번(한 트랜잭션)으로 댓글 숨김·감사·제재·알림·신고
--     상태를 함께 바꾼다. Phase 7 moderate_report_group의 잠금·멱등·기대 버전 규칙을 따른다.
--   * 댓글 조치 감사 행은 admin_actions.target_comment_id에 대상을 두고 target_work_id /
--     target_chapter_id는 비운다(작품·회차 큐의 moderation_target_version과 작가 이력에 섞이지 않게).
--   * MCP OAuth 경계(0039 D-17): 새 테이블은 oauth_browser_only, 모든 definer 함수는 첫 문장이
--     public.mcp_reject_oauth_caller()다(service_role 전용 함수 포함).
--
-- 재정의 기준(마지막 정의를 grep으로 확인):
--   * guard_profile_sanction_cache: 0006이 유일한 정의(0039 가드 주입 대상 아님, 0051·0052 재정의 없음).
--     0006 본문 + 댓글 캐시 두 컬럼.
--   * apply_user_sanction: 0006이 유일한 정의(0007·0029는 호출만, 0039는 service_role 전용이라 주입 안 함).
--     0006 본문 + OAuth 가드 + 댓글 정지 두 종류. 경고·계정 정지·lift 의미는 그대로다.
--   * comment_write_blocker: 0059 정의 + comment_suspended. 작성·수정 RPC와 get_chapter_comments의
--     viewer_blocker가 이 함수를 쓰므로 RPC 본문은 다시 만들지 않는다.
--   * admin_actions / user_sanctions CHECK: 0006 인라인 CHECK(0007·0029는 바꾸지 않음)를 같은 이름으로
--     다시 만들며 기존 값을 모두 유지한다.
--   * user_can_write(0008)·user_is_verified(0052)·refresh_sanction_cache(0006)는 바꾸지 않는다.
--
-- 잠금 순서(0006/0007과 같음): advisory xact lock(actor, key) -> admin_users(actor, FOR SHARE)
--   -> profiles(제재 대상, FOR UPDATE) -> comments(대상, FOR UPDATE) -> comment_reports(ORDER BY id, FOR UPDATE)

-- ---------------------------------------------------------------------------
-- 1. 제재 이력·감사 로그 확장
-- ---------------------------------------------------------------------------
alter table public.user_sanctions drop constraint user_sanctions_kind_check;
alter table public.user_sanctions add constraint user_sanctions_kind_check check (kind in (
  'warning', 'suspension', 'permanent_suspension', 'lift',
  'comment_suspension', 'comment_permanent_suspension'
));
alter table public.user_sanctions drop constraint user_sanctions_check;
-- 기간 정지(계정·댓글)만 종료 시각을 가진다. 영구는 명시적 종류이고 null 종료 시각으로 추론하지 않는다.
alter table public.user_sanctions add constraint user_sanctions_check
  check ((kind in ('suspension', 'comment_suspension')) = (ends_at is not null));

alter table public.admin_actions add column target_comment_id uuid references public.comments(id);
alter table public.admin_actions drop constraint admin_actions_action_type_check;
alter table public.admin_actions add constraint admin_actions_action_type_check check (action_type in (
  'report_resolve', 'report_dismiss',
  'work_blind', 'work_unblind', 'chapter_blind', 'chapter_unblind',
  'user_warn', 'user_suspend', 'user_permanent_suspend', 'user_sanction_lift',
  'review_maintain', 'review_unblind',
  'admin_grant', 'admin_revoke',
  'comment_hide', 'comment_report_dismiss', 'user_comment_suspend', 'user_comment_permanent_suspend'
));
-- 댓글 대상 행은 작품·회차·재검토 대상을 함께 갖지 않는다. 숨김·기각은 댓글 대상이 필수다.
alter table public.admin_actions add constraint admin_actions_comment_target_shape check (
  (target_comment_id is null
    or (target_work_id is null and target_chapter_id is null and target_review_request_id is null))
  and (action_type not in ('comment_hide', 'comment_report_dismiss') or target_comment_id is not null)
);
create index admin_actions_target_comment_idx
  on public.admin_actions (target_comment_id, created_at desc) where target_comment_id is not null;

-- ---------------------------------------------------------------------------
-- 2. 댓글 정지 캐시 (D-12)
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column comment_sanction_kind text not null default 'none'
    constraint profiles_comment_sanction_kind_check
    check (comment_sanction_kind in ('none', 'comment_suspension', 'comment_permanent_suspension')),
  add column comment_sanctioned_until timestamptz,
  add constraint profiles_comment_sanction_cache_shape
    check ((comment_sanction_kind = 'comment_suspension') = (comment_sanctioned_until is not null));
-- 브라우저 역할은 0006의 컬럼 UPDATE 목록에 없으므로 이 컬럼을 쓸 수 없다(SELECT는 본인 행만).

-- 0006 본문 + 댓글 캐시 두 컬럼. app.sanction_cache_writer 플래그(apply 경로)만 캐시를 바꾼다.
create or replace function public.guard_profile_sanction_cache() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('app.sanction_cache_writer', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.sanction_kind <> 'none' or new.sanctioned_until is not null
      or new.comment_sanction_kind <> 'none' or new.comment_sanctioned_until is not null then
      raise exception 'sanction_cache_protected';
    end if;
  elsif new.sanction_kind is distinct from old.sanction_kind
    or new.sanctioned_until is distinct from old.sanctioned_until
    or new.comment_sanction_kind is distinct from old.comment_sanction_kind
    or new.comment_sanctioned_until is distinct from old.comment_sanctioned_until then
    raise exception 'sanction_cache_protected';
  end if;
  return new;
end;
$$;

-- 댓글 정지 캐시 재계산(apply_user_sanction 본문에서만 호출). 영구가 우선하고, 아니면 가장 늦은 종료
-- 시각을 쓴다(나중의 짧은 정지가 기존 정지를 줄이지 못한다). 계정 'lift'는 댓글 정지에 영향이 없다
-- (댓글 정지 조기 해제는 Phase 35).
create or replace function public.refresh_comment_sanction_cache(p_user_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_kind text := 'none';
  v_until timestamptz;
begin
  if exists (select 1 from public.user_sanctions s
      where s.user_id = p_user_id and s.kind = 'comment_permanent_suspension') then
    v_kind := 'comment_permanent_suspension';
  else
    select max(s.ends_at) into v_until from public.user_sanctions s
      where s.user_id = p_user_id and s.kind = 'comment_suspension';
    if v_until is not null then
      v_kind := 'comment_suspension';
    end if;
  end if;
  perform pg_catalog.set_config('app.sanction_cache_writer', 'on', true);
  update public.profiles set comment_sanction_kind = v_kind, comment_sanctioned_until = v_until
    where id = p_user_id;
  perform pg_catalog.set_config('app.sanction_cache_writer', '', true);
end;
$$;

-- 0006 본문 + 첫 문장 OAuth 가드 + 댓글 정지 두 종류. 시그니처·EXECUTE(service_role)는 그대로다.
create or replace function public.apply_user_sanction(p_actor_id uuid, p_user_id uuid, p_kind text,
  p_public_reason text, p_internal_note text, p_ends_at timestamptz, p_admin_action_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_expected_action text;
begin
  perform public.mcp_reject_oauth_caller();
  if p_kind not in ('warning', 'suspension', 'permanent_suspension', 'lift',
      'comment_suspension', 'comment_permanent_suspension') then
    raise exception 'invalid_sanction_kind';
  end if;
  if char_length(trim(coalesce(p_public_reason, ''))) = 0 then raise exception 'reason_required'; end if;
  if (p_kind in ('suspension', 'comment_suspension')) <> (p_ends_at is not null) then
    raise exception 'invalid_sanction_expiry';
  end if;
  if p_kind in ('suspension', 'comment_suspension') and p_ends_at <= now() then
    raise exception 'invalid_sanction_expiry';
  end if;
  if p_actor_id is not distinct from p_user_id then raise exception 'self_sanction_forbidden'; end if;

  perform 1 from admin_users where user_id = p_actor_id and revoked_at is null for share;
  if not found then raise exception 'actor_not_admin'; end if;
  perform 1 from profiles where id = p_user_id and deleted_at is null for update;
  if not found then raise exception 'profile_not_found'; end if;

  v_expected_action := case p_kind
    when 'warning' then 'user_warn'
    when 'suspension' then 'user_suspend'
    when 'permanent_suspension' then 'user_permanent_suspend'
    when 'comment_suspension' then 'user_comment_suspend'
    when 'comment_permanent_suspension' then 'user_comment_permanent_suspend'
    else 'user_sanction_lift' end;
  perform 1 from admin_actions where id = p_admin_action_id and actor_id = p_actor_id
    and target_user_id = p_user_id and action_type = v_expected_action;
  if not found then raise exception 'audit_action_mismatch'; end if;

  insert into user_sanctions(user_id, kind, public_reason, internal_note, ends_at, created_by, admin_action_id)
    values (p_user_id, p_kind, trim(p_public_reason), nullif(trim(coalesce(p_internal_note, '')), ''),
      p_ends_at, p_actor_id, p_admin_action_id)
    returning id into v_id;
  if p_kind in ('comment_suspension', 'comment_permanent_suspension') then
    perform public.refresh_comment_sanction_cache(p_user_id);
  elsif p_kind <> 'warning' then
    perform refresh_sanction_cache(p_user_id);
  end if;
  return v_id;
end;
$$;

-- 댓글 작성 가능 여부: 계정 쓰기 가능(user_can_write)이고 댓글 정지가 없거나 만료됐다(DB now()).
create or replace function public.user_can_comment(p_user_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select public.user_can_write(p_user_id) and exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.deleted_at is null
      and (p.comment_sanction_kind = 'none'
        or (p.comment_sanction_kind = 'comment_suspension' and p.comment_sanctioned_until <= pg_catalog.now()))
  );
$$;

-- 0059 정의 + comment_suspended. 순서: auth_required -> write_suspended -> comment_suspended
--   -> verification_required -> comments_closed. create_comment / edit_comment /
--   get_chapter_comments(viewer_blocker)가 이 함수로 판정한다.
create or replace function public.comment_write_blocker(p_user uuid, p_work_id uuid) returns text
language plpgsql stable set search_path = '' as $$
begin
  if p_user is null then
    return 'auth_required';
  end if;
  if not public.user_can_write(p_user) then
    return 'write_suspended';
  end if;
  if not public.user_can_comment(p_user) then
    return 'comment_suspended';
  end if;
  if not public.user_is_verified(p_user) then
    return 'verification_required';
  end if;
  if p_work_id is not null and not exists (
    select 1 from public.works w where w.id = p_work_id and w.comments_enabled
  ) then
    return 'comments_closed';
  end if;
  return null;
end;
$$;

revoke all on function public.refresh_comment_sanction_cache(uuid) from public, anon, authenticated, service_role;
revoke all on function public.user_can_comment(uuid) from public, anon, authenticated, service_role;
revoke all on function public.comment_write_blocker(uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. 댓글 신고 (D-08/D-09)
-- ---------------------------------------------------------------------------
-- 사유 4종은 UI-SPEC 문구 그대로다. 작품·회차 신고의 REPORT_CATEGORIES
-- ('내용 불일치/표절', '혐오·유해 콘텐츠', '스팸/광고', '기타')와 별개이며 대응은
-- 욕설·비하·혐오 ~ 혐오·유해 콘텐츠, 광고·도배 ~ 스팸/광고, 기타 ~ 기타이고 스포일러는 대응이 없다.
create table public.comment_reports (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments(id),
  reporter_id uuid not null references public.profiles(id),
  reason_category text not null
    constraint comment_reports_reason_category_check
    check (reason_category in ('욕설·비하·혐오', '스포일러', '광고·도배', '기타')),
  status text not null default 'open'
    constraint comment_reports_status_check check (status in ('open', 'resolved', 'dismissed')),
  resolution_note text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  -- 한 신고자는 한 댓글을 한 번만 신고한다(처리된 뒤에도).
  constraint comment_reports_one_per_reporter unique (comment_id, reporter_id),
  constraint comment_reports_resolution_shape check (
    ((status = 'open') = (resolved_at is null)) and ((status = 'open') = (resolved_by is null))
  )
);
create index comment_reports_status_created_idx on public.comment_reports (status, created_at, comment_id);
create index comment_reports_reporter_idx on public.comment_reports (reporter_id);

-- 작성자 전용 알림 원천: 댓글 숨김과 댓글 정지(D-13). 경고는 기존 user_sanctions +
-- warning_acknowledgements를 쓴다. 내용은 추가만 되고, 확인 시각을 한 번 찍는 것만 허용한다.
create table public.comment_moderation_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  kind text not null
    constraint comment_moderation_notices_kind_check
    check (kind in ('comment_hidden', 'comment_suspension', 'comment_permanent_suspension')),
  public_reason text not null check (char_length(trim(public_reason)) between 1 and 500),
  ends_at timestamptz,
  comment_id uuid not null references public.comments(id),
  admin_action_id uuid not null references public.admin_actions(id),
  sanction_id uuid references public.user_sanctions(id),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  check ((kind = 'comment_suspension') = (ends_at is not null)),
  check ((kind = 'comment_hidden') = (sanction_id is null)),
  unique (admin_action_id, user_id)
);
create index comment_moderation_notices_open_idx
  on public.comment_moderation_notices (user_id, created_at desc) where acknowledged_at is null;

create or replace function public.guard_comment_moderation_notices() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.acknowledged_at is not null or new.acknowledged_at is null
    or (pg_catalog.to_jsonb(new) - 'acknowledged_at') is distinct from (pg_catalog.to_jsonb(old) - 'acknowledged_at')
  then
    raise exception 'comment_moderation_notices_append_only';
  end if;
  return new;
end;
$$;
create trigger comment_moderation_notices_append_only before update or delete on public.comment_moderation_notices
  for each row execute function public.guard_comment_moderation_notices();
revoke all on function public.guard_comment_moderation_notices() from public, anon, authenticated, service_role;

alter table public.comment_reports enable row level security;
alter table public.comment_moderation_notices enable row level security;
-- 정책 없이 권한까지 회수: 신고자 신원과 내부 사유는 RPC 밖에서 닿지 않는다.
revoke all on table public.comment_reports from public, anon, authenticated, service_role;
revoke all on table public.comment_moderation_notices from public, anon, authenticated, service_role;

drop policy if exists oauth_browser_only on public.comment_reports;
create policy oauth_browser_only on public.comment_reports as restrictive for all to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);
drop policy if exists oauth_browser_only on public.comment_moderation_notices;
create policy oauth_browser_only on public.comment_moderation_notices as restrictive for all to authenticated using ((select auth.jwt() ->> 'client_id') is null) with check ((select auth.jwt() ->> 'client_id') is null);

-- ---------------------------------------------------------------------------
-- 4. 사용자 RPC (authenticated)
--    오류: auth_required, write_suspended, invalid_report_reason, comment_not_found, own_comment,
--    comment_unavailable, chapter_unavailable, comments_closed, already_reported,
--    authentication_required, notice_not_found
-- ---------------------------------------------------------------------------

-- 댓글·답글 신고. 로그인 필수, 본인 확인 불필요, 댓글 정지 중에도 가능, 계정 정지·작품 닫힘은 거부.
create or replace function public.report_comment(p_comment_id uuid, p_reason_category text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_row public.comments;
  v_report public.comment_reports;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'auth_required';
  end if;
  if not public.user_can_write(v_uid) then
    raise exception 'write_suspended';
  end if;
  if p_reason_category is null
    or p_reason_category not in ('욕설·비하·혐오', '스포일러', '광고·도배', '기타') then
    raise exception 'invalid_report_reason';
  end if;
  -- FOR SHARE: moderate_comment_reports가 댓글 행을 FOR UPDATE로 잡는 동안 기다렸다가 숨김 결과를
  -- 보고 판단한다(숨김 처리 직후 숨겨진 댓글에 open 신고가 남는 경합 방지).
  select * into v_row from public.comments c where c.id = p_comment_id for share;
  if not found then
    raise exception 'comment_not_found';
  end if;
  if v_row.author_id = v_uid then
    raise exception 'own_comment';
  end if;
  if v_row.deleted_at is not null or v_row.admin_hidden then
    raise exception 'comment_unavailable';
  end if;
  if not public.comment_chapter_available(v_row.work_id, v_row.chapter_id, v_uid) then
    raise exception 'chapter_unavailable';
  end if;
  if not exists (select 1 from public.works w where w.id = v_row.work_id and w.comments_enabled) then
    raise exception 'comments_closed';
  end if;

  insert into public.comment_reports (comment_id, reporter_id, reason_category)
    values (p_comment_id, v_uid, p_reason_category)
    on conflict (comment_id, reporter_id) do nothing
    returning * into v_report;
  if v_report.id is null then
    raise exception 'already_reported';
  end if;
  return jsonb_build_object('id', v_report.id, 'created_at', v_report.created_at);
end;
$$;

-- 호출자의 현재 댓글 정지 상태(만료는 DB now()). {kind: none|comment_suspension|comment_permanent_suspension, ends_at}
create or replace function public.get_my_comment_restriction() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_kind text;
  v_until timestamptz;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  select p.comment_sanction_kind, p.comment_sanctioned_until into v_kind, v_until
    from public.profiles p where p.id = v_uid and p.deleted_at is null;
  if not found then
    raise exception 'auth_required';
  end if;
  if v_kind = 'comment_permanent_suspension' then
    return jsonb_build_object('kind', v_kind, 'ends_at', null);
  end if;
  if v_kind = 'comment_suspension' and v_until > pg_catalog.now() then
    return jsonb_build_object('kind', v_kind, 'ends_at', v_until);
  end if;
  return jsonb_build_object('kind', 'none', 'ends_at', null);
end;
$$;

-- 확인하지 않은 본인 알림(최신순). 공개 사유·종류·종료 시각·시각만 돌려준다(내부 사유·관리자·신고자 없음).
-- 계정 정지 중에도 부를 수 있다(acknowledge_warning과 같은 계정 제어 예외).
create or replace function public.list_my_comment_notices() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid and p.deleted_at is null) then
    raise exception 'authentication_required';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'public_reason', n.public_reason,
        'ends_at', n.ends_at, 'created_at', n.created_at) order by n.created_at desc, n.id)
    from public.comment_moderation_notices n
    where n.user_id = v_uid and n.acknowledged_at is null
  ), '[]'::jsonb);
end;
$$;

-- 본인 알림 확인(멱등). 다른 사람의 알림이나 없는 알림은 notice_not_found.
create or replace function public.acknowledge_comment_notice(p_notice_id uuid) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := auth.uid();
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid and p.deleted_at is null) then
    raise exception 'authentication_required';
  end if;
  update public.comment_moderation_notices n set acknowledged_at = pg_catalog.now()
    where n.id = p_notice_id and n.user_id = v_uid and n.acknowledged_at is null;
  if not found and not exists (
    select 1 from public.comment_moderation_notices n where n.id = p_notice_id and n.user_id = v_uid
  ) then
    raise exception 'notice_not_found';
  end if;
  return true;
end;
$$;

revoke all on function public.report_comment(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.get_my_comment_restriction() from public, anon, authenticated, service_role;
revoke all on function public.list_my_comment_notices() from public, anon, authenticated, service_role;
revoke all on function public.acknowledge_comment_notice(uuid) from public, anon, authenticated, service_role;
grant execute on function public.report_comment(uuid, text) to authenticated;
grant execute on function public.get_my_comment_restriction() to authenticated;
grant execute on function public.list_my_comment_notices() to authenticated;
grant execute on function public.acknowledge_comment_notice(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. 관리자 내부 헬퍼 (definer 본문에서만 호출, EXECUTE 없음)
-- ---------------------------------------------------------------------------

-- 읽기 RPC용 관리자 확인(잠금 없음). 명령 RPC는 0007 moderation_lock_actor로 FOR SHARE 잠근다.
create or replace function public.comment_moderation_assert_admin(p_actor_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_actor_id is null or not exists (
    select 1 from public.admin_users a join public.profiles p on p.id = a.user_id
    where a.user_id = p_actor_id and a.revoked_at is null and p.deleted_at is null
  ) then
    raise exception 'actor_not_admin';
  end if;
end;
$$;

-- 관리자가 본 댓글 대상의 버전: 숨김 상태 + 이 댓글 대상 감사 행. 새 신고는 버전을 바꾸지 않는다.
create or replace function public.comment_moderation_version(p_comment_id uuid) returns text
language sql stable set search_path = '' as $$
  select pg_catalog.md5(pg_catalog.concat_ws('|',
    (select c.admin_hidden::text || ':' || coalesce(c.admin_hidden_at::text, '')
       from public.comments c where c.id = p_comment_id),
    (select count(*)::text || ':' || coalesce(max(a.created_at)::text, '')
       from public.admin_actions a where a.target_comment_id = p_comment_id)
  ));
$$;

-- 조치 결과 JSON. 첫 실행과 멱등 재요청이 같은 감사 행에서 같은 값을 만든다.
create or replace function public.comment_moderation_outcome(p_action public.admin_actions) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'action_id', p_action.id,
    'action_type', p_action.action_type,
    'command', p_action.metadata ->> 'command',
    'comment_id', p_action.target_comment_id,
    'report_ids', pg_catalog.to_jsonb(p_action.report_ids),
    'status', case when p_action.action_type = 'comment_report_dismiss' then 'dismissed' else 'resolved' end,
    'ends_at', p_action.metadata -> 'ends_at');
$$;

revoke all on function public.comment_moderation_assert_admin(uuid) from public, anon, authenticated, service_role;
revoke all on function public.comment_moderation_version(uuid) from public, anon, authenticated, service_role;
revoke all on function public.comment_moderation_outcome(public.admin_actions) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. 관리자 읽기 RPC (service_role 전용, 매 호출마다 관리자 자격 재확인)
--    신고자 ID·닉네임은 결과에 없다(D-09/D-10).
-- ---------------------------------------------------------------------------

-- 댓글 단위 묶음 목록. p_status: open | resolved | dismissed | all. 오래된 신고 순, 동점은 comment_id.
-- open/resolved/dismissed는 그 상태의 신고만 세고, all은 모든 신고를 한 묶음으로 센다.
-- limit/offset은 묶음 단위(1~101, 0 이상). total_groups는 필터 전체 묶음 수.
create or replace function public.list_comment_report_groups(
  p_actor_id uuid, p_status text, p_limit integer, p_offset integer
) returns table (
  comment_id uuid,
  work_id uuid,
  chapter_id uuid,
  work_title text,
  chapter_title text,
  chapter_order_index integer,
  is_reply boolean,
  comment_state text,
  body_excerpt text,
  author_id uuid,
  author_name text,
  author_role text,
  report_count integer,
  categories text[],
  statuses text[],
  oldest_reported_at timestamptz,
  anchor_report_id uuid,
  total_groups integer
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.mcp_reject_oauth_caller();
  perform public.comment_moderation_assert_admin(p_actor_id);
  if p_status is null or p_status not in ('open', 'resolved', 'dismissed', 'all') then
    raise exception 'invalid_status';
  end if;
  if p_limit is null or p_limit not between 1 and 101 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_page';
  end if;
  return query
    with g as (
      select r.comment_id as gid,
        count(*)::integer as n,
        array_agg(distinct r.reason_category order by r.reason_category) as cats,
        array_agg(distinct r.status order by r.status) as sts,
        min(r.created_at) as oldest,
        (array_agg(r.id order by r.created_at, r.id))[1] as anchor
      from public.comment_reports r
      where p_status = 'all' or r.status = p_status
      group by r.comment_id
    )
    select g.gid, c.work_id, c.chapter_id, w.title, ch.title, ch.order_index, c.parent_id is not null,
      case when c.admin_hidden then 'hidden' when c.deleted_at is not null then 'deleted' else 'visible' end,
      left(c.body, 120),
      c.author_id,
      case when p.role = 'writer' and p.pen_name is not null then p.pen_name else p.reader_nickname end,
      case when p.role = 'writer' and p.pen_name is not null then 'writer' else 'reader' end,
      g.n, g.cats, g.sts, g.oldest, g.anchor,
      (count(*) over ())::integer
    from g
    join public.comments c on c.id = g.gid
    join public.works w on w.id = c.work_id
    join public.chapters ch on ch.id = c.chapter_id
    join public.profiles p on p.id = c.author_id
    order by g.oldest, g.gid
    limit p_limit offset p_offset;
end;
$$;

-- 신고 묶음 상세(앵커는 그 댓글의 아무 신고 ID). 없으면 null.
create or replace function public.get_comment_report_detail(p_actor_id uuid, p_anchor_report_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_comment public.comments;
  v_result jsonb;
begin
  perform public.mcp_reject_oauth_caller();
  perform public.comment_moderation_assert_admin(p_actor_id);
  select c.* into v_comment from public.comment_reports r join public.comments c on c.id = r.comment_id
    where r.id = p_anchor_report_id;
  if not found then
    return null;
  end if;

  select jsonb_build_object(
    'comment', jsonb_build_object(
      'id', v_comment.id, 'work_id', v_comment.work_id, 'chapter_id', v_comment.chapter_id,
      'work_title', w.title, 'chapter_title', ch.title, 'chapter_order_index', ch.order_index,
      'body', v_comment.body,
      'state', case when v_comment.admin_hidden then 'hidden'
                    when v_comment.deleted_at is not null then 'deleted' else 'visible' end,
      'is_reply', v_comment.parent_id is not null,
      'created_at', v_comment.created_at, 'edited_at', v_comment.edited_at,
      'author_id', v_comment.author_id,
      'author_name', case when p.role = 'writer' and p.pen_name is not null then p.pen_name else p.reader_nickname end,
      'author_role', case when p.role = 'writer' and p.pen_name is not null then 'writer' else 'reader' end),
    'parent', (
      select jsonb_build_object('id', pc.id, 'body', pc.body,
        'state', case when pc.admin_hidden then 'hidden' when pc.deleted_at is not null then 'deleted' else 'visible' end,
        'author_name', case when pp.role = 'writer' and pp.pen_name is not null then pp.pen_name else pp.reader_nickname end,
        'created_at', pc.created_at)
      from public.comments pc join public.profiles pp on pp.id = pc.author_id
      where pc.id = v_comment.parent_id),
    'reason_counts', (
      select coalesce(jsonb_agg(jsonb_build_object('reason_category', x.reason_category,
          'count', x.n, 'open_count', x.open_n) order by x.reason_category), '[]'::jsonb)
      from (
        select r.reason_category, count(*)::integer as n,
          (count(*) filter (where r.status = 'open'))::integer as open_n
        from public.comment_reports r where r.comment_id = v_comment.id
        group by r.reason_category
      ) x),
    'report_count', (select count(*)::integer from public.comment_reports r where r.comment_id = v_comment.id),
    'open_report_count', (select count(*)::integer from public.comment_reports r
      where r.comment_id = v_comment.id and r.status = 'open'),
    'first_reported_at', (select min(r.created_at) from public.comment_reports r where r.comment_id = v_comment.id),
    'reviewed_report_ids', (
      select coalesce(jsonb_agg(r.id order by r.id), '[]'::jsonb)
      from public.comment_reports r where r.comment_id = v_comment.id and r.status = 'open'),
    'target_version', public.comment_moderation_version(v_comment.id),
    'author_history', (
      select jsonb_build_object(
        'warnings', (count(*) filter (where s.kind = 'warning'))::integer,
        'comment_suspensions', (count(*) filter (where s.kind in ('comment_suspension', 'comment_permanent_suspension')))::integer,
        'account_suspensions', (count(*) filter (where s.kind in ('suspension', 'permanent_suspension')))::integer)
      from public.user_sanctions s where s.user_id = v_comment.author_id),
    'author_current', jsonb_build_object(
      'account_kind', case when p.sanction_kind = 'permanent_suspension' then 'permanent_suspension'
                           when p.sanction_kind = 'suspension' and p.sanctioned_until > pg_catalog.now() then 'suspension'
                           else 'none' end,
      'account_until', case when p.sanction_kind = 'suspension' and p.sanctioned_until > pg_catalog.now()
                            then p.sanctioned_until end,
      'comment_kind', case when p.comment_sanction_kind = 'comment_permanent_suspension' then 'comment_permanent_suspension'
                           when p.comment_sanction_kind = 'comment_suspension'
                             and p.comment_sanctioned_until > pg_catalog.now() then 'comment_suspension'
                           else 'none' end,
      'comment_until', case when p.comment_sanction_kind = 'comment_suspension'
                              and p.comment_sanctioned_until > pg_catalog.now() then p.comment_sanctioned_until end),
    'actions', (
      select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'action_type', a.action_type,
          'command', a.metadata ->> 'command', 'reason', a.reason, 'public_reason', a.public_reason,
          'ends_at', a.metadata -> 'ends_at', 'created_at', a.created_at)
        order by a.created_at desc, a.id), '[]'::jsonb)
      from public.admin_actions a where a.target_comment_id = v_comment.id)
  ) into v_result
  from public.works w, public.chapters ch, public.profiles p
  where w.id = v_comment.work_id and ch.id = v_comment.chapter_id and p.id = v_comment.author_id;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. 원자적 댓글 조치 (service_role 전용, D-11/D-13)
-- ---------------------------------------------------------------------------
-- p_action / p_duration_days:
--   hide                       댓글 숨김(admin_hidden)          기간 없음   감사 comment_hide
--   warn                       경고(user_sanctions warning)      기간 없음   감사 user_warn
--   comment_suspend            댓글 정지                         1|7|30      감사 user_comment_suspend
--   comment_permanent_suspend  댓글 영구 정지                    없음        감사 user_comment_permanent_suspend
--   account_suspend            계정 정지(기존 suspension)        7|30        감사 user_suspend
--   account_permanent_suspend  계정 영구 정지                    없음        감사 user_permanent_suspend
--   dismiss                    기각                              없음        감사 comment_report_dismiss
-- 종료 시각은 DB가 now() + 기간으로 계산하고 결과 ends_at으로 돌려준다.
-- 기각 외에는 내부 사유(trim 1~2000)·공개 사유(trim 1~500) 필수. 기각은 메모(내부, 최대 2000) 선택,
-- 공개 사유는 무시한다. 검토한 open 신고 ID 집합과 target_version을 잠금 뒤 재확인하고, 숨김·감사·
-- 제재·알림·신고 상태를 한 트랜잭션에서 바꾼다. 같은 (actor, key) 재요청은 같은 결과, 다른 명령은
-- idempotency_conflict.
-- 반환: {action_id, action_type, command, comment_id, report_ids, status: resolved|dismissed, ends_at}
-- 오류: invalid_arguments, invalid_action, invalid_report_ids, invalid_duration, reason_required,
--   reason_too_long, actor_not_admin, idempotency_conflict, target_not_found, self_sanction_forbidden,
--   profile_not_found, report_target_mismatch, stale_target
create or replace function public.moderate_comment_reports(
  p_actor_id uuid,
  p_idempotency_key uuid,
  p_comment_id uuid,
  p_report_ids uuid[],
  p_expected_version text,
  p_action text,
  p_reason text,
  p_public_reason text,
  p_duration_days integer
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reason text;
  v_public text;
  v_type text;
  v_kind text;
  v_ids uuid[];
  v_row public.admin_actions;
  v_comment public.comments;
  v_ends timestamptz;
  v_sanction uuid;
begin
  perform public.mcp_reject_oauth_caller();
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  v_public := nullif(trim(coalesce(p_public_reason, '')), '');

  if p_idempotency_key is null or p_comment_id is null then
    raise exception 'invalid_arguments';
  end if;
  if p_action is null or p_action not in ('hide', 'warn', 'comment_suspend', 'comment_permanent_suspend',
      'account_suspend', 'account_permanent_suspend', 'dismiss') then
    raise exception 'invalid_action';
  end if;
  if p_report_ids is null or cardinality(p_report_ids) not between 1 and 500
    or exists (select 1 from unnest(p_report_ids) x where x is null)
    or cardinality(p_report_ids) <> (select count(distinct x) from unnest(p_report_ids) x)
  then
    raise exception 'invalid_report_ids';
  end if;
  if (p_action = 'comment_suspend' and (p_duration_days is null or p_duration_days not in (1, 7, 30)))
    or (p_action = 'account_suspend' and (p_duration_days is null or p_duration_days not in (7, 30)))
    or (p_action not in ('comment_suspend', 'account_suspend') and p_duration_days is not null)
  then
    raise exception 'invalid_duration';
  end if;
  if p_action = 'dismiss' then
    v_public := null;
  elsif v_reason is null or v_public is null then
    raise exception 'reason_required';
  end if;
  if char_length(coalesce(v_reason, '')) > 2000 or char_length(coalesce(v_public, '')) > 500 then
    raise exception 'reason_too_long';
  end if;

  v_type := case p_action
    when 'hide' then 'comment_hide'
    when 'warn' then 'user_warn'
    when 'comment_suspend' then 'user_comment_suspend'
    when 'comment_permanent_suspend' then 'user_comment_permanent_suspend'
    when 'account_suspend' then 'user_suspend'
    when 'account_permanent_suspend' then 'user_permanent_suspend'
    else 'comment_report_dismiss' end;
  v_kind := case p_action
    when 'warn' then 'warning'
    when 'comment_suspend' then 'comment_suspension'
    when 'comment_permanent_suspend' then 'comment_permanent_suspension'
    when 'account_suspend' then 'suspension'
    when 'account_permanent_suspend' then 'permanent_suspension'
    else null end;
  select array_agg(x order by x) into v_ids from unnest(p_report_ids) x;

  -- Phase 7과 같은 (actor, key) advisory 잠금: 같은 키의 모든 관리자 명령이 직렬화된다.
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_actor_id::text, '') || ':' || p_idempotency_key::text, 0));
  perform public.moderation_lock_actor(p_actor_id);

  select * into v_row from public.admin_actions a
    where a.actor_id = p_actor_id and a.idempotency_key = p_idempotency_key;
  if found then
    if v_row.action_type = v_type
      and v_row.target_comment_id is not distinct from p_comment_id
      and v_row.report_ids = v_ids
      and v_row.metadata ->> 'command' = p_action
      and (v_row.metadata ->> 'duration_days') is not distinct from p_duration_days::text
      and v_row.reason is not distinct from v_reason
      and v_row.public_reason is not distinct from v_public
    then
      return public.comment_moderation_outcome(v_row);
    end if;
    raise exception 'idempotency_conflict';
  end if;

  -- comments.author_id는 어떤 역할도 바꿀 수 없으므로 잠금 전에 읽어도 안전하다.
  select * into v_comment from public.comments c where c.id = p_comment_id;
  if not found then
    raise exception 'target_not_found';
  end if;
  if v_kind is not null then
    if v_comment.author_id = p_actor_id then
      raise exception 'self_sanction_forbidden';
    end if;
    perform 1 from public.profiles p where p.id = v_comment.author_id and p.deleted_at is null for update;
    if not found then
      raise exception 'profile_not_found';
    end if;
  end if;

  select * into v_comment from public.comments c where c.id = p_comment_id for update;
  perform 1 from public.comment_reports r where r.id = any(v_ids) order by r.id for update;
  if exists (
    select 1 from unnest(v_ids) x left join public.comment_reports r on r.id = x
    where r.id is null or r.comment_id <> p_comment_id
  ) then
    raise exception 'report_target_mismatch';
  end if;
  if exists (select 1 from public.comment_reports r where r.id = any(v_ids) and r.status <> 'open') then
    raise exception 'stale_target';
  end if;
  if p_expected_version is distinct from public.comment_moderation_version(p_comment_id) then
    raise exception 'stale_target';
  end if;

  if p_action = 'hide' then
    if v_comment.admin_hidden then
      raise exception 'stale_target';
    end if;
    update public.comments c set admin_hidden = true, admin_hidden_at = pg_catalog.now()
      where c.id = p_comment_id;
  end if;
  if v_kind in ('comment_suspension', 'suspension') then
    v_ends := pg_catalog.now() + pg_catalog.make_interval(days => p_duration_days);
  end if;

  insert into public.admin_actions (actor_id, action_type, target_user_id, target_comment_id, report_ids,
      reason, public_reason, metadata, idempotency_key)
    values (p_actor_id, v_type, case when p_action = 'dismiss' then null else v_comment.author_id end,
      p_comment_id, v_ids, v_reason, v_public,
      jsonb_build_object('command', p_action, 'duration_days', p_duration_days, 'ends_at', v_ends,
        'work_id', v_comment.work_id, 'chapter_id', v_comment.chapter_id,
        'comment_author_id', v_comment.author_id),
      p_idempotency_key)
    returning * into v_row;

  if v_kind is not null then
    v_sanction := public.apply_user_sanction(p_actor_id, v_comment.author_id, v_kind, v_public, v_reason,
      v_ends, v_row.id);
  end if;
  if p_action = 'hide' or v_kind in ('comment_suspension', 'comment_permanent_suspension') then
    insert into public.comment_moderation_notices (user_id, kind, public_reason, ends_at, comment_id,
        admin_action_id, sanction_id)
      values (v_comment.author_id, case when p_action = 'hide' then 'comment_hidden' else v_kind end,
        v_public, v_ends, p_comment_id, v_row.id, v_sanction);
  end if;

  update public.comment_reports r
    set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
        resolution_note = v_reason,
        resolved_by = p_actor_id,
        resolved_at = pg_catalog.now()
    where r.id = any(v_ids);

  return public.comment_moderation_outcome(v_row);
end;
$$;

revoke all on function public.list_comment_report_groups(uuid, text, integer, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.get_comment_report_detail(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.moderate_comment_reports(uuid, uuid, uuid, uuid[], text, text, text, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.list_comment_report_groups(uuid, text, integer, integer) to service_role;
grant execute on function public.get_comment_report_detail(uuid, uuid) to service_role;
grant execute on function public.moderate_comment_reports(uuid, uuid, uuid, uuid[], text, text, text, text, integer)
  to service_role;

notify pgrst, 'reload schema';
commit;

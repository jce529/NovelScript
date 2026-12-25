-- A-16 (2026-12-25 사용자 결정): 작품 표지 올리기·기본 표지로 되돌리기·부적절한 표지 내리기.
--   * 파일은 서버(service_role)만 work-covers 버킷에 올린다. 브라우저 역할용 저장소 정책은 일부러 만들지 않는다.
--   * works.cover_image_url은 set_work_cover만 바꾼다. 소유자와 우리 버킷의 그 작품 폴더인지를 DB가 다시 확인한다.
--   * 작품 신고 사유에 '부적절한 표지'를, 관리자 처리에 'remove_cover'(표지만 내리기)를 더한다.
-- 0080 다음, 0082 앞에 적용한다. 함수 본문은 현재 정의(0029·0060 이후)에서 표지 부분만 더했다.
begin;

-- ---------------------------------------------------------------------------
-- 1. 저장소와 권한
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-covers', 'work-covers', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

revoke insert (cover_image_url), update (cover_image_url) on public.works from authenticated;

-- 관리자가 표지를 내린 이유. 작가 설정 화면에 보여 주고, 새 표지를 올리면 지운다.
alter table public.works add column cover_removed_reason text;

-- 이전 표지 주소를 돌려준다. 앱이 그 파일을 저장소에서 지운다. null이면 기본 표지로 되돌린다.
create or replace function public.set_work_cover(p_owner_id uuid, p_work_id uuid, p_cover_url text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_previous text;
begin
  perform public.mcp_reject_oauth_caller();
  if p_owner_id is null or not public.user_can_write(p_owner_id) then
    raise exception 'write_access_denied' using errcode = '42501';
  end if;
  if p_cover_url is not null and p_cover_url !~ ('^https?://[^/?#]+/storage/v1/object/public/work-covers/'
      || p_work_id::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'invalid_cover_url' using errcode = '22023';
  end if;
  select w.cover_image_url into v_previous from public.works w
   where w.id = p_work_id and w.owner_id = p_owner_id and w.deleted_at is null for update;
  if not found then raise exception 'work_not_found' using errcode = 'P0002'; end if;
  update public.works
     set cover_image_url = p_cover_url,
         cover_removed_reason = case when p_cover_url is null then cover_removed_reason end
   where id = p_work_id;
  return v_previous;
end;
$$;
revoke all on function public.set_work_cover(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.set_work_cover(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. 신고 사유와 관리자 조치 종류
-- ---------------------------------------------------------------------------
alter table public.reports drop constraint reports_reason_category_check;
alter table public.reports add constraint reports_reason_category_check check (
  reason_category in ('내용 불일치/표절', '혐오·유해 콘텐츠', '부적절한 표지', '스팸/광고', '기타')
  and (reason_category <> '부적절한 표지' or chapter_id is null));

alter table public.admin_actions drop constraint admin_actions_action_type_check;
alter table public.admin_actions add constraint admin_actions_action_type_check check (action_type in (
  'report_resolve', 'report_dismiss', 'work_blind', 'work_unblind', 'chapter_blind', 'chapter_unblind',
  'user_warn', 'user_suspend', 'user_permanent_suspend', 'user_sanction_lift', 'review_maintain', 'review_unblind',
  'admin_grant', 'admin_revoke', 'comment_hide', 'comment_report_dismiss', 'user_comment_suspend',
  'user_comment_permanent_suspend', 'work_cover_remove'));

-- ---------------------------------------------------------------------------
-- 3. 관리자 함수. 심사 중에 작가가 표지를 바꾸면 버전이 달라져 stale_target으로 다시 보게 한다.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.moderation_target_version(p_work_id uuid, p_chapter_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select md5(concat_ws('|',
    case when p_chapter_id is null then
      (select w.admin_blinded::text || ':' || coalesce(w.admin_blinded_at::text, '') || ':' || coalesce(w.cover_image_url, '')
         from works w where w.id = p_work_id)
    else
      (select c.admin_blinded::text || ':' || coalesce(c.admin_blinded_at::text, '')
         from chapters c where c.id = p_chapter_id and c.work_id = p_work_id)
    end,
    (select count(*)::text || ':' || coalesce(max(a.created_at)::text, '')
       from admin_actions a
       where a.target_work_id = p_work_id and a.target_chapter_id is not distinct from p_chapter_id)
  ));
$function$;

CREATE OR REPLACE FUNCTION public.moderate_report_group(p_actor_id uuid, p_idempotency_key uuid, p_work_id uuid, p_chapter_id uuid, p_report_ids uuid[], p_expected_version text, p_action text, p_reason text, p_public_reason text, p_ends_at timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_public text := nullif(trim(coalesce(p_public_reason, '')), '');
  v_is_sanction boolean := p_action in ('warn', 'suspend', 'permanent_suspend');
  v_ids uuid[];
  v_type text;
  v_existing admin_actions%rowtype;
  v_owner uuid;
  v_action uuid;
  v_cover text;
begin
  perform public.mcp_reject_oauth_caller();
  if p_idempotency_key is null or p_work_id is null then raise exception 'invalid_arguments'; end if;
  if p_action is null or p_action not in ('resolve', 'dismiss', 'blind', 'remove_cover', 'warn', 'suspend', 'permanent_suspend') then
    raise exception 'invalid_action';
  end if;
  if p_action = 'remove_cover' and p_chapter_id is not null then raise exception 'invalid_action'; end if;
  if p_report_ids is null or cardinality(p_report_ids) is null
    or cardinality(p_report_ids) not between 1 and 500
    or exists (select 1 from unnest(p_report_ids) x where x is null)
    or cardinality(p_report_ids) <> (select count(distinct x) from unnest(p_report_ids) x)
  then raise exception 'invalid_report_ids'; end if;
  if (p_action in ('blind', 'remove_cover') or v_is_sanction) and (v_reason is null or v_public is null) then
    raise exception 'reason_required';
  end if;
  if (p_action = 'suspend') <> (p_ends_at is not null) then raise exception 'invalid_sanction_expiry'; end if;

  select array_agg(x order by x) into v_ids from unnest(p_report_ids) x;
  v_type := case p_action
    when 'resolve' then 'report_resolve'
    when 'dismiss' then 'report_dismiss'
    when 'blind' then case when p_chapter_id is null then 'work_blind' else 'chapter_blind' end
    when 'remove_cover' then 'work_cover_remove'
    when 'warn' then 'user_warn'
    when 'suspend' then 'user_suspend'
    else 'user_permanent_suspend' end;

  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_actor_id::text, '') || ':' || p_idempotency_key::text, 0));
  perform moderation_lock_actor(p_actor_id);

  select * into v_existing from admin_actions
    where actor_id = p_actor_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.action_type = v_type
      and v_existing.target_work_id = p_work_id
      and v_existing.target_chapter_id is not distinct from p_chapter_id
      and v_existing.report_ids = v_ids
    then
      return v_existing.id;
    end if;
    raise exception 'idempotency_conflict';
  end if;

  -- works.owner_id is not writable by browser roles, so reading it before the lock is safe.
  select owner_id into v_owner from works where id = p_work_id;
  if not found then raise exception 'target_not_found'; end if;

  if v_is_sanction then
    if v_owner = p_actor_id then raise exception 'self_sanction_forbidden'; end if;
    perform 1 from profiles where id = v_owner and deleted_at is null for update;
    if not found then raise exception 'profile_not_found'; end if;
  end if;

  perform moderation_lock_target(p_work_id, p_chapter_id);

  perform 1 from reports where id = any(v_ids) order by id for update;
  if exists (
    select 1 from unnest(v_ids) x left join reports r on r.id = x
    where r.id is null or r.work_id <> p_work_id or r.chapter_id is distinct from p_chapter_id
  ) then raise exception 'report_target_mismatch'; end if;
  if exists (select 1 from reports where id = any(v_ids) and status <> 'open') then
    raise exception 'stale_target';
  end if;
  if p_expected_version is distinct from moderation_target_version(p_work_id, p_chapter_id) then
    raise exception 'stale_target';
  end if;

  if p_action = 'blind' then
    if moderation_target_blinded(p_work_id, p_chapter_id) then raise exception 'stale_target'; end if;
    perform moderation_set_blind(p_work_id, p_chapter_id, v_public);
  end if;

  if p_action = 'remove_cover' then
    select cover_image_url into v_cover from works where id = p_work_id;
    if v_cover is null then raise exception 'stale_target'; end if;
    update works set cover_image_url = null, cover_removed_reason = v_public where id = p_work_id;
  end if;

  insert into admin_actions(actor_id, action_type, target_work_id, target_chapter_id, target_user_id,
      report_ids, reason, public_reason, metadata, idempotency_key)
    values (p_actor_id, v_type, p_work_id, p_chapter_id,
      case when v_is_sanction then v_owner end,
      v_ids, v_reason, case when p_action in ('resolve', 'dismiss') then null else v_public end,
      jsonb_strip_nulls(jsonb_build_object('ends_at', p_ends_at, 'author_id', v_owner, 'removed_cover_url', v_cover)),
      p_idempotency_key)
    returning id into v_action;

  if v_is_sanction then
    perform apply_user_sanction(p_actor_id, v_owner,
      case p_action when 'warn' then 'warning' when 'suspend' then 'suspension' else 'permanent_suspension' end,
      v_public, v_reason, p_ends_at, v_action);
  end if;

  update reports
    set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
        resolution_note = v_reason,
        resolved_by = p_actor_id,
        resolved_at = now()
    where id = any(v_ids);

  return v_action;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_report_group_detail(p_anchor_report_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_work uuid;
  v_chapter uuid;
  v_owner uuid;
  v_result jsonb;
begin
  perform public.mcp_reject_oauth_caller();
  select r.work_id, r.chapter_id into v_work, v_chapter from reports r where r.id = p_anchor_report_id;
  if not found then return null; end if;
  select w.owner_id into v_owner from works w where w.id = v_work;

  select jsonb_build_object(
    'work_id', w.id,
    'chapter_id', c.id,
    'work_title', w.title,
    'chapter_title', c.title,
    'author_id', w.owner_id,
    'author_pen_name', p.pen_name,
    'target_body', case when v_chapter is null then w.synopsis else c.content end,
    'cover_image_url', w.cover_image_url,
    'work_genre', w.genre,
    'blinded', case when v_chapter is null then w.admin_blinded else c.admin_blinded end,
    'public_blind_reason', case when v_chapter is null then w.admin_blind_reason else c.admin_blind_reason end,
    'target_version', moderation_target_version(v_work, v_chapter),
    'reports', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'reporter_id', r.reporter_id, 'work_id', r.work_id, 'chapter_id', r.chapter_id,
          'reason_category', r.reason_category, 'detail', r.detail, 'status', r.status,
          'created_at', r.created_at, 'resolved_at', r.resolved_at, 'resolution_note', r.resolution_note)
        order by r.created_at, r.id), '[]'::jsonb)
      from reports r where r.work_id = v_work and r.chapter_id is not distinct from v_chapter),
    'reviewed_report_ids', (
      select coalesce(jsonb_agg(r.id order by r.id), '[]'::jsonb)
      from reports r
      where r.work_id = v_work and r.chapter_id is not distinct from v_chapter and r.status = 'open'),
    'author_report_history', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', h.id, 'reporter_id', h.reporter_id, 'work_id', h.work_id, 'chapter_id', h.chapter_id,
          'reason_category', h.reason_category, 'detail', h.detail, 'status', h.status,
          'created_at', h.created_at, 'resolved_at', h.resolved_at, 'resolution_note', h.resolution_note)
        order by h.created_at desc, h.id), '[]'::jsonb)
      from (
        select r.* from reports r join works ow on ow.id = r.work_id
        where ow.owner_id = v_owner
          and not (r.work_id = v_work and r.chapter_id is not distinct from v_chapter)
        order by r.created_at desc, r.id limit 50
      ) h),
    'author_action_history', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', a.id, 'actor_id', a.actor_id, 'action_type', a.action_type,
          'work_id', a.target_work_id, 'chapter_id', a.target_chapter_id,
          'target_user_id', a.target_user_id, 'reason', a.reason,
          'public_reason', a.public_reason, 'created_at', a.created_at)
        order by a.created_at desc, a.id), '[]'::jsonb)
      from (
        select x.* from admin_actions x
        where x.action_type not in ('admin_grant', 'admin_revoke')
          and (x.target_user_id = v_owner
            or x.target_work_id in (select ow.id from works ow where ow.owner_id = v_owner))
        order by x.created_at desc, x.id limit 50
      ) a)
  ) into v_result
  from works w
  left join chapters c on c.id = v_chapter
  left join profiles p on p.id = w.owner_id
  where w.id = v_work;
  return v_result;
end;
$function$;

-- 실행 권한은 이전과 같다: 버전 계산은 다른 함수 안에서만, 나머지 둘은 service_role만.
revoke all on function public.moderation_target_version(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.moderate_report_group(uuid, uuid, uuid, uuid, uuid[], text, text, text, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.get_report_group_detail(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;

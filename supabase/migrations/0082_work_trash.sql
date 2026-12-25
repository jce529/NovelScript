-- A-16 (2026-12-25 사용자 결정): 작품·회차 삭제와 30일 휴지통.
--   * 지우면 독자 화면에서 바로 사라진다. 소장한 독자는 0072(chapter_retained)로 계속 읽는다.
--   * 30일 안에는 되살릴 수 있고, 되살리면 비공개(미발행)로 돌아온다. 30일이 지나면 되살릴 수 없다.
--   * 본문을 영구 삭제하는 작업은 없다. 휴지통에서 빠질 뿐 행은 남는다.
--   * 하위 가지가 있는 작품은 0032의 world_branch_has_children 규칙 그대로 지울 수 없다(세계수 규칙 17).
begin;

-- ---------------------------------------------------------------------------
-- 1. 직접 수정 차단: deleted_at은 아래 함수만 바꾼다(30일 제한과 비공개 복귀를 건너뛰지 못하게).
-- ---------------------------------------------------------------------------
revoke update (deleted_at) on public.works from authenticated;
revoke update (deleted_at) on public.chapters from authenticated;

-- ---------------------------------------------------------------------------
-- 2. 공통: 로그인한 작가 본인인지 확인하고 사용자 id를 돌려준다.
-- ---------------------------------------------------------------------------
create or replace function public.trash_require_writer() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if v_uid is null or not public.user_can_write(v_uid) then
    raise exception 'write_access_denied' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;
revoke all on function public.trash_require_writer() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. 작품 삭제 확인 창에 보여 줄 숫자. 본인의 살아 있는 작품이 아니면 빈 결과다.
-- ---------------------------------------------------------------------------
create or replace function public.work_delete_summary(p_work_id uuid)
returns table(chapter_count integer, published_count integer, holder_count integer, has_child_branches boolean)
language sql stable security definer set search_path = '' as $$
  select (select count(*)::integer from public.chapters c where c.work_id = w.id and c.deleted_at is null),
    (select count(*)::integer from public.chapters c where c.work_id = w.id and c.deleted_at is null and c.is_published),
    (select count(distinct e.user_id)::integer
       from public.entitlements e join public.profiles p on p.id = e.user_id and p.deleted_at is null
      where e.work_id = w.id and e.revoked_at is null and e.starts_at <= pg_catalog.now()
        and (e.expires_at is null or e.expires_at > pg_catalog.now())),
    exists (select 1 from public.world_branches b
             where b.work_id = w.id and public.world_tree_branch_has_live_children(b.id))
  from public.works w
  where public.mcp_reject_oauth_caller()
    and w.id = p_work_id and w.owner_id = auth.uid() and w.deleted_at is null
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.deleted_at is null);
$$;

-- ---------------------------------------------------------------------------
-- 4. 삭제
-- ---------------------------------------------------------------------------
create or replace function public.delete_chapter(p_chapter_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := public.trash_require_writer();
  perform 1 from public.chapters c join public.works w on w.id = c.work_id
   where c.id = p_chapter_id and w.owner_id = v_uid and c.deleted_at is null and w.deleted_at is null
   for update of w, c;
  if not found then raise exception 'chapter_not_found' using errcode = 'P0002'; end if;
  update public.chapters set deleted_at = pg_catalog.now(), is_published = false where id = p_chapter_id;
end;
$$;

create or replace function public.delete_work(p_work_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := public.trash_require_writer();
  perform 1 from public.works w where w.id = p_work_id and w.owner_id = v_uid and w.deleted_at is null;
  if not found then raise exception 'work_not_found' using errcode = 'P0002'; end if;

  -- 잠금 순서는 save_world_timeline과 같다: 이 작품이 놓인 연표의 뿌리 -> 이 작품의 뿌리 -> 이 작품.
  perform 1 from public.works w
   where w.id in (select b.root_work_id from public.world_era_placements pl
                    join public.world_branches b on b.id = pl.branch_id
                   where pl.work_id = p_work_id and pl.deleted_at is null)
   order by w.id for update of w;
  perform public.world_tree_lock_root_then(p_work_id);
  perform 1 from public.works w where w.id = p_work_id and w.deleted_at is null;
  if not found then raise exception 'work_not_found' using errcode = 'P0002'; end if;

  -- 하위 가지가 있으면 0032 트리거가 world_branch_has_children으로 막는다. 가지 행은 트리거가 함께 숨긴다.
  update public.works set deleted_at = pg_catalog.now() where id = p_work_id;
  update public.chapters set is_published = false where work_id = p_work_id and is_published;

  -- 다른 작품의 연표에 놓인 자리를 비우고 그 시대의 순서를 다시 채운다. 남겨 두면 그 연표를 저장할 수 없다.
  -- 물려받은 시대의 사본은 바꿀 수 없는 기록이라 그대로 둔다.
  with removed as (
    update public.world_era_placements pl set deleted_at = pg_catalog.now()
      from public.world_branches b, public.world_eras e
     where pl.work_id = p_work_id and pl.deleted_at is null
       and b.id = pl.branch_id and b.work_id <> p_work_id
       and e.id = pl.era_id and not e.inherited
    returning pl.id, pl.era_id
  ), dense as (
    select pl.id, (row_number() over (partition by pl.era_id order by pl.order_index, pl.id) - 1)::integer as idx
      from public.world_era_placements pl
     where pl.deleted_at is null and pl.era_id in (select r.era_id from removed r)
       and pl.id not in (select r.id from removed r)
  )
  update public.world_era_placements pl
     set order_index = d.idx, concurrent_with_prev = pl.concurrent_with_prev and d.idx > 0
    from dense d where d.id = pl.id and pl.order_index <> d.idx;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. 휴지통 목록. 30일이 지난 것은 나오지 않는다. 작품이 휴지통에 있으면 그 작품의 회차는 따로 나오지 않는다.
-- ---------------------------------------------------------------------------
create or replace function public.list_trash()
returns table(kind text, work_id uuid, chapter_id uuid, work_title text, chapter_title text,
              chapter_count integer, deleted_at timestamptz, days_left integer)
language sql stable security definer set search_path = '' as $$
  select t.kind, t.work_id, t.chapter_id, t.work_title, t.chapter_title, t.chapter_count, t.deleted_at,
    ceil(30 - extract(epoch from pg_catalog.now() - t.deleted_at) / 86400)::integer
  from (
    select 'work'::text as kind, w.id as work_id, null::uuid as chapter_id, w.title as work_title,
           null::text as chapter_title,
           (select count(*)::integer from public.chapters c where c.work_id = w.id and c.deleted_at is null) as chapter_count,
           w.deleted_at
      from public.works w
     where w.owner_id = auth.uid() and w.deleted_at is not null and not w.is_branch_draft
    union all
    select 'chapter', w.id, c.id, w.title, c.title, null, c.deleted_at
      from public.chapters c join public.works w on w.id = c.work_id
     where w.owner_id = auth.uid() and w.deleted_at is null and c.deleted_at is not null
  ) t
  where public.mcp_reject_oauth_caller()
    and t.deleted_at > pg_catalog.now() - interval '30 days'
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.deleted_at is null)
  order by t.deleted_at desc, t.work_id, t.chapter_id;
$$;

-- ---------------------------------------------------------------------------
-- 6. 되살리기. 늘 미발행으로 돌아온다. 관리자 블라인드는 그대로 남는다.
-- ---------------------------------------------------------------------------
create or replace function public.restore_chapter(p_chapter_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_deleted timestamptz;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := public.trash_require_writer();
  select c.deleted_at into v_deleted from public.chapters c join public.works w on w.id = c.work_id
   where c.id = p_chapter_id and w.owner_id = v_uid and w.deleted_at is null and c.deleted_at is not null
   for update of w, c;
  if not found then raise exception 'trash_not_found' using errcode = 'P0002'; end if;
  if v_deleted <= pg_catalog.now() - interval '30 days' then raise exception 'trash_expired' using errcode = 'P0001'; end if;
  update public.chapters set deleted_at = null, is_published = false where id = p_chapter_id;
end;
$$;

create or replace function public.restore_work(p_work_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_deleted timestamptz;
  v_branch public.world_branches%rowtype;
begin
  perform public.mcp_reject_oauth_caller();
  v_uid := public.trash_require_writer();
  perform 1 from public.works w where w.id = p_work_id and w.owner_id = v_uid;
  if not found then raise exception 'trash_not_found' using errcode = 'P0002'; end if;
  perform public.world_tree_lock_root_then(p_work_id);
  select w.deleted_at into v_deleted from public.works w
   where w.id = p_work_id and w.deleted_at is not null and not w.is_branch_draft;
  if not found then raise exception 'trash_not_found' using errcode = 'P0002'; end if;
  if v_deleted <= pg_catalog.now() - interval '30 days' then raise exception 'trash_expired' using errcode = 'P0001'; end if;

  -- 가지 작품은 갈라져 나온 작품이 살아 있어야 제자리로 돌아온다.
  select * into v_branch from public.world_branches b where b.work_id = p_work_id;
  if v_branch.parent_branch_id is not null
     and exists (select 1 from public.world_branches p where p.id = v_branch.parent_branch_id and p.deleted_at is not null) then
    raise exception 'trash_parent_deleted' using errcode = 'P0001';
  end if;

  update public.works set deleted_at = null where id = p_work_id;
  update public.chapters set is_published = false where work_id = p_work_id and is_published;
  -- 그사이 갈라진 시점(시대)이 지워졌으면 가지는 되돌리지 않고 작품만 되살린다.
  if v_branch.deleted_at is not null and (v_branch.fork_era_id is null
      or exists (select 1 from public.world_eras e where e.id = v_branch.fork_era_id and e.deleted_at is null)) then
    update public.world_branches set deleted_at = null where id = v_branch.id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. 회차 순서 바꾸기: 지운 회차도 (work_id, order_index) 자리를 차지하므로 함께 다시 매긴다.
--    보낸 목록에 없는 회차(지운 회차)는 원래 바로 앞에 있던 회차 뒤에 붙는다.
-- ---------------------------------------------------------------------------
create or replace function public.reorder_chapters(p_work_id uuid, p_ordered_ids uuid[]) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  with listed as (
    select u.id, min(u.ord) as ord from unnest(p_ordered_ids) with ordinality u(id, ord) group by u.id
  ), keyed as (
    select c.id, c.order_index, l.ord is null as extra,
      coalesce(l.ord, (select pl.ord from chapters p join listed pl on pl.id = p.id
                        where p.work_id = p_work_id and p.order_index < c.order_index
                        order by p.order_index desc limit 1), 0) as anchor
    from chapters c left join listed l on l.id = c.id
    where c.work_id = p_work_id
  ), numbered as (
    select k.id, (row_number() over (order by k.anchor, k.extra, k.order_index, k.id) - 1)::integer as idx from keyed k
  )
  update chapters c set order_index = n.idx from numbered n
   where c.id = n.id and c.order_index <> n.idx;
end;
$$;

revoke all on function public.work_delete_summary(uuid) from public, anon, authenticated, service_role;
revoke all on function public.delete_chapter(uuid) from public, anon, authenticated, service_role;
revoke all on function public.delete_work(uuid) from public, anon, authenticated, service_role;
revoke all on function public.list_trash() from public, anon, authenticated, service_role;
revoke all on function public.restore_chapter(uuid) from public, anon, authenticated, service_role;
revoke all on function public.restore_work(uuid) from public, anon, authenticated, service_role;
grant execute on function public.work_delete_summary(uuid) to authenticated;
grant execute on function public.delete_chapter(uuid) to authenticated;
grant execute on function public.delete_work(uuid) to authenticated;
grant execute on function public.list_trash() to authenticated;
grant execute on function public.restore_chapter(uuid) to authenticated;
grant execute on function public.restore_work(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;

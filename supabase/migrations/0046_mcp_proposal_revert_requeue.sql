begin;

-- Phase 14 BUG-05 (2026-12-13, user decision "다시 검토 대기로"): undoing an accepted proposal
-- puts it back in the review queue instead of ending it as 'reverted', so the writer can pick
-- the chunks again. Only one undo per proposal (D-P14-05): reverted_at marks it, and the accept
-- RPCs give no undo window to a proposal that has been reverted once.
--   1) mcp_proposals.reverted_at
--   2-4) accept_* : 0042 bodies verbatim except v_undo_until / undo_content (null after a revert)
--   5) revert_mcp_proposal : 0042 body verbatim up to the final update; then requeue
--      (pending, decision / undo / created node cleared, expiry kept) unless the proposal has
--      expired or an identical pending draft exists, in which case it ends as 'reverted' as before.
-- The pending caps (0043) are not re-checked for a requeued row (it was counted when proposed).
-- Re-runnable: add column if not exists, create or replace. Grants are unchanged (same signatures).

-- 1) One-undo marker.
alter table public.mcp_proposals add column if not exists reverted_at timestamptz;

-- 2) accept_mcp_chapter_draft (0042 body; only the undo window changed): the server action re-computed the paragraph
--    merge and sends the final text plus the hash of the original it merged
--    against. Chapter publication state is irrelevant (D-P14-01).
create or replace function public.accept_mcp_chapter_draft(
  p_proposal_id uuid, p_expected_hash text, p_new_content text, p_decision jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_decision jsonb;
  v_proposal public.mcp_proposals%rowtype;
  v_current text;
  v_applied text;
  v_undo_until timestamptz;
begin
  perform public.mcp_reject_oauth_caller();
  v_user_id := public.mcp_decision_caller(true);
  -- D-P14-07: suspended writers may only reject.
  if not public.user_can_write(auth.uid()) then
    raise exception 'mcp_suspended' using errcode = '42501';
  end if;
  perform public.mcp_decision_check_content(p_new_content, 100000);
  v_decision := public.mcp_decision_check_decision(p_decision);

  select * into v_proposal from public.mcp_proposals as p
  where p.id = p_proposal_id and p.owner_id = v_user_id and p.kind = 'chapter_draft'
  for update;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;
  perform public.mcp_decision_check_pending(v_proposal.status, v_proposal.expires_at);

  select c.content into v_current
  from public.chapters as c
  join public.works as w on w.id = c.work_id
  where c.id = v_proposal.chapter_id and c.work_id = v_proposal.work_id
    and w.owner_id = v_user_id and c.deleted_at is null and w.deleted_at is null
  for update of c;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;
  v_current := coalesce(v_current, '');
  -- D-P14-04: the original changed after the writer looked -> nothing changes.
  if p_expected_hash is null or public.mcp_proposal_sha256(v_current) <> p_expected_hash then
    raise exception 'mcp_stale' using errcode = 'P0001';
  end if;

  v_applied := public.mcp_proposal_sha256(p_new_content);
  -- 0046: a proposal that was reverted once gets no second undo (D-P14-05, BUG-05).
  v_undo_until := case when v_proposal.reverted_at is null then pg_catalog.now() + interval '7 days' end;
  update public.chapters as c
     set content = p_new_content, updated_at = pg_catalog.now()
   where c.id = v_proposal.chapter_id;
  update public.mcp_proposals as p
     set status = 'accepted', decided_at = pg_catalog.now(), decision = v_decision,
         undo_content = case when v_undo_until is null then null else v_current end, undo_until = v_undo_until, applied_hash = v_applied
   where p.id = v_proposal.id;

  return pg_catalog.jsonb_build_object('id', v_proposal.id, 'status', 'accepted',
    'undo_until', v_undo_until, 'created_node_id', null);
end;
$$;

-- 3) accept_mcp_kb_edit (0042 body; only the undo window changed): same shape for an existing work-scope document. The
--    target must still be a live, unlocked file of this work in 인물..아이템 or
--    custom (never template / 회차 / account_template / folders), as in 0041.
--    search_path: the kb_nodes guard triggers (0004 guard_chapter_folder_no_kb_files,
--    0002/0023 guard_locked_kb_node) reference kb_nodes unqualified and inherit the
--    caller's search_path, so kb-writing RPCs use "public, pg_temp" (pg_temp last
--    blocks temp-object shadowing). Every reference here is still schema-qualified.
create or replace function public.accept_mcp_kb_edit(
  p_proposal_id uuid, p_expected_hash text, p_new_content text, p_decision jsonb)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid;
  v_decision jsonb;
  v_proposal public.mcp_proposals%rowtype;
  v_current text;
  v_applied text;
  v_undo_until timestamptz;
begin
  perform public.mcp_reject_oauth_caller();
  v_user_id := public.mcp_decision_caller(true);
  if not public.user_can_write(auth.uid()) then
    raise exception 'mcp_suspended' using errcode = '42501';
  end if;
  perform public.mcp_decision_check_content(p_new_content, 50000);
  v_decision := public.mcp_decision_check_decision(p_decision);

  select * into v_proposal from public.mcp_proposals as p
  where p.id = p_proposal_id and p.owner_id = v_user_id and p.kind = 'kb_edit'
  for update;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;
  perform public.mcp_decision_check_pending(v_proposal.status, v_proposal.expires_at);

  select n.content into v_current
  from public.kb_nodes as n
  join public.works as w on w.id = n.work_id
  where n.id = v_proposal.node_id and n.work_id = v_proposal.work_id
    and n.owner_id = v_user_id and w.owner_id = v_user_id
    and n.scope = 'work' and n.node_type = 'file'
    and n.category in ('인물', '장소', '사건', '세력', '아이템', 'custom')
    and not n.is_locked
    and n.deleted_at is null and w.deleted_at is null
  for update of n;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;
  v_current := coalesce(v_current, '');
  if p_expected_hash is null or public.mcp_proposal_sha256(v_current) <> p_expected_hash then
    raise exception 'mcp_stale' using errcode = 'P0001';
  end if;

  v_applied := public.mcp_proposal_sha256(p_new_content);
  -- 0046: a proposal that was reverted once gets no second undo (D-P14-05, BUG-05).
  v_undo_until := case when v_proposal.reverted_at is null then pg_catalog.now() + interval '7 days' end;
  update public.kb_nodes as n
     set content = p_new_content, updated_at = pg_catalog.now()
   where n.id = v_proposal.node_id;
  update public.mcp_proposals as p
     set status = 'accepted', decided_at = pg_catalog.now(), decision = v_decision,
         undo_content = case when v_undo_until is null then null else v_current end, undo_until = v_undo_until, applied_hash = v_applied
   where p.id = v_proposal.id;

  return pg_catalog.jsonb_build_object('id', v_proposal.id, 'status', 'accepted',
    'undo_until', v_undo_until, 'created_node_id', null);
end;
$$;

-- 4) accept_mcp_kb_create (0042 body; only the undo window changed): the writer picked the folder (D-P14-03). The folder
--    is re-validated here like lib/kb/actions.ts validateTargetFolder: owned,
--    this work, scope 'work', a live folder of the proposal's category, whose
--    parent chain reaches the single live category root (depth <= 32, no
--    cycle), and whose root->folder 'id:name' chain equals p_folder_version.
--    Any mismatch is an error; the file is never saved to another folder.
create or replace function public.accept_mcp_kb_create(
  p_proposal_id uuid, p_folder_id uuid, p_folder_version text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid;
  v_proposal public.mcp_proposals%rowtype;
  v_folder record;
  v_chain text := '';
  v_cursor uuid;
  v_seen uuid[] := array[]::uuid[];
  v_depth int := 0;
  v_root uuid;
  v_node_id uuid;
  v_applied text;
  v_undo_until timestamptz;
begin
  perform public.mcp_reject_oauth_caller();
  v_user_id := public.mcp_decision_caller(true);
  if not public.user_can_write(auth.uid()) then
    raise exception 'mcp_suspended' using errcode = '42501';
  end if;

  select * into v_proposal from public.mcp_proposals as p
  where p.id = p_proposal_id and p.owner_id = v_user_id and p.kind = 'kb_create'
  for update;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;
  perform public.mcp_decision_check_pending(v_proposal.status, v_proposal.expires_at);
  if not exists (select 1 from public.works as w
                 where w.id = v_proposal.work_id and w.owner_id = v_user_id and w.deleted_at is null) then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;

  -- Walk folder -> root; every hop must satisfy the same predicate. Rows are
  -- locked FOR SHARE so a concurrent rename / move / delete waits for us.
  v_cursor := p_folder_id;
  loop
    select n.id, n.name, n.parent_id into v_folder
    from public.kb_nodes as n
    where n.id = v_cursor and n.owner_id = v_user_id and n.work_id = v_proposal.work_id
      and n.scope = 'work' and n.node_type = 'folder' and n.category = v_proposal.proposed_category
      and n.deleted_at is null
    for share;
    if not found or v_cursor = any (v_seen) or v_depth > 32 then
      raise exception 'mcp_folder_invalid' using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_cursor;
    v_chain := case when v_chain = '' then v_folder.id::text || ':' || v_folder.name
                    else v_folder.id::text || ':' || v_folder.name || '/' || v_chain end;
    exit when v_folder.parent_id is null;
    v_cursor := v_folder.parent_id;
    v_depth := v_depth + 1;
  end loop;
  v_root := v_folder.id;
  -- The single structural root (0010 unique index) must be this one.
  if (select pg_catalog.count(*) from public.kb_nodes as n
      where n.work_id = v_proposal.work_id and n.owner_id = v_user_id and n.scope = 'work'
        and n.node_type = 'folder' and n.parent_id is null and n.deleted_at is null
        and n.category = v_proposal.proposed_category) <> 1 then
    raise exception 'mcp_folder_invalid' using errcode = 'P0001';
  end if;
  if p_folder_version is null or v_chain <> p_folder_version then
    raise exception 'mcp_folder_changed' using errcode = 'P0001';
  end if;

  begin
    insert into public.kb_nodes as n
      (owner_id, work_id, scope, parent_id, node_type, category, is_locked, name, content)
    values (v_user_id, v_proposal.work_id, 'work', p_folder_id, 'file', v_proposal.proposed_category,
      false, v_proposal.proposed_name, v_proposal.content)
    returning n.id into v_node_id;
  exception when unique_violation then
    -- Sibling name taken: the UI offers another folder or rejecting (no rename).
    raise exception 'mcp_name_collision' using errcode = 'P0001';
  end;

  v_applied := public.mcp_proposal_sha256(v_proposal.content);
  -- 0046: a proposal that was reverted once gets no second undo (D-P14-05, BUG-05).
  v_undo_until := case when v_proposal.reverted_at is null then pg_catalog.now() + interval '7 days' end;
  update public.mcp_proposals as p
     set status = 'accepted', decided_at = pg_catalog.now(),
         decision = pg_catalog.jsonb_build_object('folder_id', p_folder_id, 'folder_version', v_chain,
           'root_id', v_root),
         undo_content = null, undo_until = v_undo_until, applied_hash = v_applied,
         created_node_id = v_node_id
   where p.id = v_proposal.id;

  return pg_catalog.jsonb_build_object('id', v_proposal.id, 'status', 'accepted',
    'undo_until', v_undo_until, 'created_node_id', v_node_id);
end;
$$;

-- 5) revert_mcp_proposal: undo once, then back to review (BUG-05).
create or replace function public.revert_mcp_proposal(
  p_proposal_id uuid, p_confirm boolean default false, p_seen_hash text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid;
  v_proposal public.mcp_proposals%rowtype;
  v_current text;
  v_name text;
  v_parent uuid;
  v_category text;
  v_locked boolean;
  v_changed boolean;
  v_state_hash text;
  v_requeue boolean;
begin
  perform public.mcp_reject_oauth_caller();
  v_user_id := public.mcp_decision_caller(true);
  if not public.user_can_write(auth.uid()) then
    raise exception 'mcp_suspended' using errcode = '42501';
  end if;
  if coalesce(p_confirm, false) and p_seen_hash is null then
    raise exception 'mcp_invalid_decision' using errcode = '22023';
  end if;

  select * into v_proposal from public.mcp_proposals as p
  where p.id = p_proposal_id and p.owner_id = v_user_id
  for update;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;
  if v_proposal.status <> 'accepted' then
    raise exception 'mcp_not_revertible' using errcode = 'P0001';
  end if;
  if v_proposal.undo_until is null or v_proposal.undo_until <= pg_catalog.now()
     or (v_proposal.kind <> 'kb_create' and v_proposal.undo_content is null) then
    raise exception 'mcp_undo_expired' using errcode = 'P0001';
  end if;

  if v_proposal.kind = 'chapter_draft' then
    select c.content into v_current
    from public.chapters as c
    join public.works as w on w.id = c.work_id
    where c.id = v_proposal.chapter_id and c.work_id = v_proposal.work_id
      and w.owner_id = v_user_id and c.deleted_at is null and w.deleted_at is null
    for update of c;
  elsif v_proposal.kind = 'kb_edit' then
    select n.content into v_current
    from public.kb_nodes as n
    join public.works as w on w.id = n.work_id
    where n.id = v_proposal.node_id and n.work_id = v_proposal.work_id
      and n.owner_id = v_user_id and w.owner_id = v_user_id
      and n.scope = 'work' and n.node_type = 'file' and not n.is_locked
      and n.deleted_at is null and w.deleted_at is null
    for update of n;
  else
    select n.content, n.name, n.parent_id, n.category, n.is_locked
      into v_current, v_name, v_parent, v_category, v_locked
    from public.kb_nodes as n
    join public.works as w on w.id = n.work_id
    where n.id = v_proposal.created_node_id and n.work_id = v_proposal.work_id
      and n.owner_id = v_user_id and w.owner_id = v_user_id
      and n.node_type = 'file'
      and n.deleted_at is null and w.deleted_at is null
    for update of n;
  end if;
  if not found then
    raise exception 'mcp_not_found' using errcode = 'P0001';
  end if;

  -- Re-check the window with the wall clock now that the target row is locked.
  if v_proposal.undo_until <= pg_catalog.clock_timestamp() then
    raise exception 'mcp_undo_expired' using errcode = 'P0001';
  end if;
  -- Locked nodes cannot be soft-deleted (locked_node_immutable): refuse up front
  -- instead of sending the writer through a confirmation that can never succeed.
  if v_proposal.kind = 'kb_create' and v_locked then
    raise exception 'mcp_not_revertible' using errcode = 'P0001';
  end if;

  v_changed := public.mcp_proposal_sha256(coalesce(v_current, '')) is distinct from v_proposal.applied_hash;
  if v_proposal.kind = 'kb_create' then
    v_changed := v_changed
      or v_name is distinct from v_proposal.proposed_name
      or v_parent is distinct from (v_proposal.decision ->> 'folder_id')::uuid
      or v_category is distinct from v_proposal.proposed_category;
    v_state_hash := public.mcp_proposal_sha256(
      pg_catalog.jsonb_build_array(v_name, v_parent, v_category, coalesce(v_current, ''))::text);
  else
    v_state_hash := public.mcp_proposal_sha256(coalesce(v_current, ''));
  end if;

  if v_changed and (not coalesce(p_confirm, false) or p_seen_hash is distinct from v_state_hash) then
    return pg_catalog.jsonb_build_object('id', v_proposal.id, 'status', 'accepted',
      'confirm_required', true, 'changed_since_accept', true, 'current_hash', v_state_hash);
  end if;

  if v_proposal.kind = 'chapter_draft' then
    update public.chapters as c
       set content = v_proposal.undo_content, updated_at = pg_catalog.now()
     where c.id = v_proposal.chapter_id;
  elsif v_proposal.kind = 'kb_edit' then
    update public.kb_nodes as n
       set content = v_proposal.undo_content, updated_at = pg_catalog.now()
     where n.id = v_proposal.node_id;
  else
    update public.kb_nodes as n
       set deleted_at = pg_catalog.now(), updated_at = pg_catalog.now()
     where n.id = v_proposal.created_node_id;
  end if;

  -- 0046 (BUG-05): back to review unless it has expired or an identical pending draft exists
  -- (0043 mcp_proposals_pending_draft_dedupe). Source, arrival and expiry stay; the
  -- decision, undo snapshot and created node are cleared; reverted_at blocks a second undo.
  v_requeue := v_proposal.expires_at > pg_catalog.now()
    and not (v_proposal.kind = 'chapter_draft' and exists (
      select 1 from public.mcp_proposals as q
      where q.chapter_id = v_proposal.chapter_id and q.kind = 'chapter_draft' and q.status = 'pending'
        and q.content_hash = v_proposal.content_hash and q.id <> v_proposal.id));

  if v_requeue then
    update public.mcp_proposals as p
       set status = 'pending', decided_at = null, decision = null, undo_content = null,
           undo_until = null, applied_hash = null, created_node_id = null,
           reverted_at = pg_catalog.now()
     where p.id = v_proposal.id;
  else
    update public.mcp_proposals as p
       set status = 'reverted', undo_content = null, reverted_at = pg_catalog.now(),
           decision = coalesce(p.decision, '{}'::jsonb)
             || pg_catalog.jsonb_build_object('reverted_at', pg_catalog.now(), 'changed_since_accept', v_changed)
     where p.id = v_proposal.id;
  end if;
  return pg_catalog.jsonb_build_object('id', v_proposal.id,
    'status', case when v_requeue then 'pending' else 'reverted' end, 'requeued', v_requeue,
    'confirm_required', false, 'changed_since_accept', v_changed, 'current_hash', null);
end;
$$;

-- 6) Same EXECUTE grants as 0042 (create or replace keeps them; restated for a clean apply).
revoke all on function public.accept_mcp_chapter_draft(uuid, text, text, jsonb) from public, anon, service_role;
revoke all on function public.accept_mcp_kb_edit(uuid, text, text, jsonb) from public, anon, service_role;
revoke all on function public.accept_mcp_kb_create(uuid, uuid, text) from public, anon, service_role;
revoke all on function public.revert_mcp_proposal(uuid, boolean, text) from public, anon, service_role;
grant execute on function public.accept_mcp_chapter_draft(uuid, text, text, jsonb) to authenticated;
grant execute on function public.accept_mcp_kb_edit(uuid, text, text, jsonb) to authenticated;
grant execute on function public.accept_mcp_kb_create(uuid, uuid, text) to authenticated;
grant execute on function public.revert_mcp_proposal(uuid, boolean, text) to authenticated;

notify pgrst, 'reload schema';
commit;

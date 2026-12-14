-- Phase 22-01 / LIB-02 · LIB-04 (D-02 · D-06): reader library storage contract.
-- * work_subscriptions.notify: turning a work alert off keeps the row (listed as "알림 꺼짐").
--   Existing rows were real subscriptions, so the column defaults to true for them.
-- * reading_progress.hidden_at: X in "이어 읽기" only hides the row. chapter_id, updated_at and
--   chapter_reading_state (completion) are untouched; the next progress write clears it.
-- Both RPCs follow 0039 D-17 (OAuth guard first) and 0008/0019 (explicit write-access check).
-- Idempotent (add column if not exists / create or replace / drop trigger if exists).
begin;

alter table public.work_subscriptions add column if not exists notify boolean not null default true;
alter table public.reading_progress add column if not exists hidden_at timestamptz;

-- "이어 읽기" lists (library + home) read visible rows newest first.
create index if not exists reading_progress_visible_user_idx
  on public.reading_progress (user_id, updated_at desc, work_id) where hidden_at is null;

-- D-02: replaces 0019 (+ 0039 guard injection). Same advisory-lock key as 0019 so a toggle that
-- started before the deploy still serializes with the new one. Returns the resulting notify.
create or replace function public.toggle_work_subscriptions(p_work_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_notify boolean;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_uid := auth.uid();
  if v_uid is null or not public.user_can_write(v_uid) then
    raise exception 'write_access_denied';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'work_subscriptions:' || p_work_id::text || ':' || v_uid::text, 0));
  update public.work_subscriptions s
    set notify = not s.notify
    where s.work_id = p_work_id and s.user_id = v_uid
    returning s.notify into v_notify;
  if not found then
    insert into public.work_subscriptions (work_id, user_id, notify) values (p_work_id, v_uid, true);
    v_notify := true;
  end if;
  return v_notify;
end;
$$;
revoke all on function public.toggle_work_subscriptions(uuid) from public, anon, authenticated, service_role;
grant execute on function public.toggle_work_subscriptions(uuid) to authenticated;

-- D-06: hide / undo for the caller's own row only. Returns whether a row was found.
create or replace function public.set_reading_progress_hidden(p_work_id uuid, p_hidden boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_uid := auth.uid();
  if v_uid is null or not public.user_can_write(v_uid) then
    raise exception 'write_access_denied';
  end if;
  if p_work_id is null or p_hidden is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  update public.reading_progress r
    set hidden_at = case when p_hidden then coalesce(r.hidden_at, pg_catalog.now()) else null end
    where r.user_id = v_uid and r.work_id = p_work_id;
  return found;
end;
$$;
revoke all on function public.set_reading_progress_hidden(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_reading_progress_hidden(uuid, boolean) to authenticated;

-- D-06: any progress write (upsertReadingProgress, open_chapter_reading) that moves chapter_id or
-- updated_at without setting hidden_at itself brings the work back to the list. A hidden_at-only
-- update (the RPC above) is left alone. Invoker trigger: no privilege of its own.
create or replace function public.reading_progress_unhide_on_progress() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.hidden_at is not distinct from old.hidden_at
     and (new.chapter_id is distinct from old.chapter_id or new.updated_at is distinct from old.updated_at) then
    new.hidden_at := null;
  end if;
  return new;
end;
$$;
revoke all on function public.reading_progress_unhide_on_progress() from public, anon, authenticated, service_role;

drop trigger if exists reading_progress_unhide_on_progress on public.reading_progress;
create trigger reading_progress_unhide_on_progress before update on public.reading_progress
  for each row execute function public.reading_progress_unhide_on_progress();

notify pgrst, 'reload schema';
commit;

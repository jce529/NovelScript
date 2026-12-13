begin;

-- Phase 14 BUG-04: whoami returns the connected writer's pen name next to the user id.
-- profiles stays blocked for OAuth claims (0038/0039 deny-by-default); this definer RPC is the
-- only bearer path to it and returns exactly one column of the caller's own row:
--   * requires an OAuth bearer (auth.uid() and a client_id claim) with a live grant
--     (public.mcp_grant_is_live(): connection not revoked, live profile, session, consent);
--   * takes no argument, so no other user's row can be asked for;
--   * never returns email or any other profile column.
-- A browser session (no client_id) or a dead grant gets 42501 'live MCP grant required'.
-- Re-runnable: create or replace.

create or replace function public.mcp_whoami()
returns table(user_id uuid, pen_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_client_id text := (select auth.jwt() ->> 'client_id');
begin
  if v_user_id is null or nullif(v_client_id, '') is null or not public.mcp_grant_is_live() then
    raise exception 'live MCP grant required' using errcode = '42501';
  end if;
  return query
    select p.id, p.pen_name
    from public.profiles as p
    where p.id = v_user_id and p.deleted_at is null;
end;
$$;

revoke all on function public.mcp_whoami() from public, anon, service_role;
grant execute on function public.mcp_whoami() to authenticated;

commit;

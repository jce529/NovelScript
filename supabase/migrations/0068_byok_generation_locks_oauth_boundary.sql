-- Phase 11 BUG-04: 0067 (BUG-02 BYOK generation lease) shipped without the 0039 D-17 OAuth boundary.
-- 0067 is already applied to the shared DB, so it stays as is and this migration adds the boundary:
--   - restrictive oauth_browser_only on byok_generation_locks (same shape as 0057), and
--   - mcp_reject_oauth_caller() as the first statement of both lease RPCs.
-- Nothing was actually exposed: 0067 revoked the table and both RPCs from public/anon/authenticated
-- (service_role only), and the app still calls them through the admin client. A service_role JWT
-- has no client_id, so the guard is a no-op for the app; it only keeps the boundary if a grant is
-- ever re-added.

-- 0039 D-17: OAuth bearers (JWT client_id) are blocked on every table outside the four MCP read tables.
drop policy if exists oauth_browser_only on public.byok_generation_locks;
create policy oauth_browser_only on public.byok_generation_locks
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- Bodies are unchanged from 0067 apart from the guard.
create or replace function public.acquire_byok_generation_lock(
  p_owner_id uuid,
  p_idempotency_key text,
  p_owner_token uuid,
  p_ttl_seconds integer
)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_token uuid;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if p_owner_id is null
     or p_idempotency_key is null
     or char_length(p_idempotency_key) not between 1 and 200
     or p_owner_token is null
     or p_ttl_seconds is null
     or p_ttl_seconds <= 0 then
    raise exception 'invalid_lock_arguments';
  end if;
  insert into byok_generation_locks (owner_id, idempotency_key, owner_token, expires_at)
  values (p_owner_id, p_idempotency_key, p_owner_token, now() + make_interval(secs => p_ttl_seconds))
  on conflict (owner_id, idempotency_key) do update
    set owner_token = excluded.owner_token, expires_at = excluded.expires_at
    where byok_generation_locks.expires_at <= now()
  returning owner_token into v_token;
  return v_token is not distinct from p_owner_token;
end;
$$;

create or replace function public.release_byok_generation_lock(
  p_owner_id uuid,
  p_idempotency_key text,
  p_owner_token uuid
)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  delete from byok_generation_locks
   where owner_id = p_owner_id
     and idempotency_key = p_idempotency_key
     and owner_token = p_owner_token;
  return found;
end;
$$;

-- create or replace keeps existing privileges; restate them so this file is correct on its own.
revoke all on function public.acquire_byok_generation_lock(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_byok_generation_lock(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.acquire_byok_generation_lock(uuid, text, uuid, integer) to service_role;
grant execute on function public.release_byok_generation_lock(uuid, text, uuid) to service_role;
notify pgrst, 'reload schema';

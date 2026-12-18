-- Phase 11 BUG-02: per-(owner, idempotency_key) lease for BYOK AI generations.
-- Service generations serialize per wallet via ai_generation_locks (0021). BYOK must never touch
-- wallets (BYOK-06, Phase 11 D-07), so concurrent duplicate BYOK sends need a separate key-scoped
-- lease: same (owner_id, idempotency_key) is blocked while in flight, while different BYOK keys
-- and service-key generations remain independent.
-- PostgREST requests do not share a DB session, so this is a row lease (not an advisory lock):
-- owner_token identifies the holder, expires_at (DB clock) recovers from crashed requests.
-- Service-role only; the app calls these RPCs through the admin client.

create table if not exists byok_generation_locks (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  owner_token uuid not null,
  expires_at timestamptz not null,
  primary key (owner_id, idempotency_key)
);
alter table byok_generation_locks enable row level security;
revoke all on table byok_generation_locks from public, anon, authenticated;

-- true = lease acquired (free or expired lease taken over); false = another live lease holds it.
create or replace function acquire_byok_generation_lock(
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

-- Releases only the caller's own lease, so an expired owner can never free a newer holder's lease.
create or replace function release_byok_generation_lock(
  p_owner_id uuid,
  p_idempotency_key text,
  p_owner_token uuid
)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from byok_generation_locks
   where owner_id = p_owner_id
     and idempotency_key = p_idempotency_key
     and owner_token = p_owner_token;
  return found;
end;
$$;

revoke all on function acquire_byok_generation_lock(uuid, text, uuid, integer) from public, anon, authenticated;
revoke all on function release_byok_generation_lock(uuid, text, uuid) from public, anon, authenticated;
grant execute on function acquire_byok_generation_lock(uuid, text, uuid, integer) to service_role;
grant execute on function release_byok_generation_lock(uuid, text, uuid) to service_role;
notify pgrst, 'reload schema';

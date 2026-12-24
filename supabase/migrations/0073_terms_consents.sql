-- A-02 (2026-12-24 사용자 결정): 가입 동의 기록. 첫 로그인 뒤 동의 화면에서 남긴다.
-- * 추가 전용이다. 사용자는 본인 기록만 읽고, 쓰기는 accept_terms RPC로만 한다.
-- * 문서 버전은 앱(lib/legal/consent.ts)이 정한다. 같은 버전에 다시 동의하면 처음 기록을 유지한다.
-- * 탈퇴(purge_account_data, 0028)는 이 기록을 지우지 않는다. 이름·이메일은 저장하지 않는다.
begin;

create table public.terms_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  terms_version text not null check (char_length(terms_version) between 1 and 64),
  privacy_version text not null check (char_length(privacy_version) between 1 and 64),
  age_confirmed boolean not null check (age_confirmed),
  accepted_at timestamptz not null default now(),
  unique (user_id, terms_version, privacy_version)
);

alter table public.terms_consents enable row level security;
create policy terms_consents_select_own on public.terms_consents
  for select to authenticated using (user_id = (select auth.uid()));
-- Supabase 기본 권한도 거둔다. service_role도 읽기만 한다.
revoke all on table public.terms_consents from public, anon, authenticated, service_role;
grant select on table public.terms_consents to authenticated, service_role;
-- 0039 D-17: OAuth bearer(JWT client_id)는 MCP 읽기 표 4개 밖에서는 막는다.
create policy oauth_browser_only on public.terms_consents
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- 정지된 계정도 동의는 할 수 있어야 하므로 user_can_write를 확인하지 않는다.
create or replace function public.accept_terms(p_terms_version text, p_privacy_version text, p_age_confirmed boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_uid := auth.uid();
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.deleted_at is null
  ) then
    raise exception 'auth_required' using errcode = '42501';
  end if;
  if p_age_confirmed is not true
     or p_terms_version is null or pg_catalog.char_length(p_terms_version) not between 1 and 64
     or p_privacy_version is null or pg_catalog.char_length(p_privacy_version) not between 1 and 64 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into public.terms_consents (user_id, terms_version, privacy_version, age_confirmed)
  values (v_uid, p_terms_version, p_privacy_version, true)
  on conflict (user_id, terms_version, privacy_version) do nothing;
end;
$$;
revoke all on function public.accept_terms(text, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.accept_terms(text, text, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;

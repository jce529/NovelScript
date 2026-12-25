-- A-20 (2026-12-25, 배포 전 점검): 그 밖의 보안 보강.
--   1. anon·authenticated에 남아 있던, 앱이 쓰지 않는 쓰기 권한을 회수한다.
--   2. search_path가 고정되지 않은 함수 8개를 고정한다(본문은 그대로).
--   3. 비밀번호를 바꿀 때 현재 비밀번호를 확인하기 위한 함수와 시도 횟수 기록을 만든다.
-- 적용 순서: 이 파일을 먼저 적용하고 앱을 배포한다. 이전 앱은 회수한 권한을 쓰지 않아 그대로 동작한다.
-- 새 앱은 3번 함수가 없으면 현재 비밀번호를 쓰는 변경만 막힌다(재설정 메일로 바꾸는 길은 동작한다).
begin;

-- ---------------------------------------------------------------------------
-- 1. 쓰기 권한 회수
-- Supabase 기본 권한이 새 표마다 전체 권한을 준다. RLS가 막고 있지만 TRUNCATE에는 RLS가 적용되지 않는다.
-- SELECT는 건드리지 않는다. chapters·works·profiles의 열 단위 INSERT/UPDATE(0006 등)도 그대로다.
-- ---------------------------------------------------------------------------

-- 1a. API 역할이 직접 쓰지 않는 표. 쓰기는 SECURITY DEFINER 함수나 service_role만 한다.
revoke insert, update, delete, truncate, references, trigger, maintain on table
  public.wallets, public.ledger_entries,
  public.work_likes, public.work_bookmarks, public.work_subscriptions,
  public.ai_doc_activation_approvals, public.ai_doc_activation_evidence,
  public.ai_doc_plan_decision_log, public.ai_doc_plan_shadow_log
  from anon, authenticated;

-- 1b. 로그인 사용자가 직접 쓰는 표. 남기는 권한: kb_nodes INSERT·UPDATE(삭제는 soft_delete_kb_node),
--     reading_progress INSERT·UPDATE(upsert), reports INSERT.
revoke insert, update, delete, truncate, references, trigger, maintain on table
  public.kb_nodes, public.reading_progress, public.reports
  from anon;
revoke delete, truncate, references, trigger, maintain on table
  public.kb_nodes, public.reading_progress
  from authenticated;
revoke update, delete, truncate, references, trigger, maintain on table public.reports from authenticated;

-- 1c. 0006이 나머지를 이미 회수한 표.
revoke maintain on table public.chapters, public.works, public.profiles from anon, authenticated;

-- 1d. 번호는 표 소유자 권한의 함수나 service_role만 매긴다.
revoke all on sequence
  public.ledger_entries_id_seq, public.search_queries_id_seq, public.user_sanctions_seq_seq
  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. search_path 고정
-- 본문이 public 표를 스키마 없이 부르므로 public으로 고정한다. pg_temp를 마지막에 적어 임시 표가 끼어들지 못하게 한다.
-- ---------------------------------------------------------------------------
alter function public.apply_wallet_delta(uuid, bigint, text, text, text) set search_path = public, pg_temp;
alter function public.create_work(uuid, text, text, text, text) set search_path = public, pg_temp;
alter function public.ensure_account_template_root(uuid) set search_path = public, pg_temp;
alter function public.guard_chapter_folder_no_kb_files() set search_path = public, pg_temp;
alter function public.guard_locked_kb_node() set search_path = public, pg_temp;
alter function public.reorder_chapters(uuid, uuid[]) set search_path = public, pg_temp;
-- 상수만 돌려주는 함수.
alter function public.settlement_author_rate_bps() set search_path = '';
alter function public.world_tree_author_view_cutoff() set search_path = '';

-- ---------------------------------------------------------------------------
-- 3. 현재 비밀번호 확인
-- ---------------------------------------------------------------------------
-- 비밀번호 값은 DB 함수로 보내지 않는다. 확인은 Auth 서버가 하고 여기에는 시도한 시각만 남는다.
create table public.password_check_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index password_check_attempts_user_idx on public.password_check_attempts (user_id, created_at);

-- API 정책과 권한이 없다. 아래 SECURITY DEFINER 함수만 읽고 쓴다.
alter table public.password_check_attempts enable row level security;
revoke all on table public.password_check_attempts from public, anon, authenticated, service_role;
revoke all on sequence public.password_check_attempts_id_seq from public, anon, authenticated, service_role;
-- 0039 D-17: OAuth bearer(JWT client_id)는 MCP 읽기 표 4개 밖에서는 막는다.
create policy oauth_browser_only on public.password_check_attempts
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);

-- 비밀번호가 있는 계정인지. 카카오·구글로만 가입한 계정은 false. 사용자가 없으면 null.
create or replace function public.account_has_password(p_user_id uuid)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  return (select coalesce(u.encrypted_password, '') <> '' from auth.users u where u.id = p_user_id);
end;
$$;

-- 현재 비밀번호를 한 번 확인해도 되면 기록을 남기고 true. 한 계정에서 1시간에 10번까지.
create or replace function public.claim_password_check(p_user_id uuid)
returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if p_user_id is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- 같은 계정의 동시 요청을 줄 세워 한도를 넘지 못하게 한다.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('password_check:' || p_user_id::text, 0));
  delete from public.password_check_attempts a
   where a.user_id = p_user_id and a.created_at <= pg_catalog.now() - interval '1 hour';
  if (select count(*) from public.password_check_attempts a where a.user_id = p_user_id) >= 10 then
    return false;
  end if;
  insert into public.password_check_attempts (user_id) values (p_user_id);
  return true;
end;
$$;

revoke all on function public.account_has_password(uuid) from public, anon, authenticated, service_role;
revoke all on function public.claim_password_check(uuid) from public, anon, authenticated, service_role;
grant execute on function public.account_has_password(uuid) to service_role;
grant execute on function public.claim_password_check(uuid) to service_role;

notify pgrst, 'reload schema';

commit;

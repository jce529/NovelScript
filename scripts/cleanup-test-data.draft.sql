-- A-03 시험 데이터 삭제 초안: 계정 3개만 남기고 나머지 계정과 모든 작품을 지운다.
-- 절차: .planning/gaps/2026-12-24-shared-db-cleanup-plan.md 4절. 마이그레이션이 아니므로 supabase/migrations에 넣지 않는다.
--
-- * 마지막 줄이 rollback이라 그대로 실행하면 데이터는 바뀌지 않는다. 도는 동안 쓰기가 막히고, 끝에서 잠깐 읽기도 막힌다.
-- * 전체 백업이 없다. commit으로 바꿔 실행하면 되돌릴 수 없다.
-- * 남길 계정을 파일로 저장하고 확인한 뒤에만, 같은 접속에서 먼저 아래를 실행해야 진행된다.
--     set cleanup.export_confirmed = 'yes';
-- * 실행 전 대조(SELECT만):
--     node --env-file=<파일> scripts/preview-test-data-cleanup.mjs --expect-ref <ref> --check-sql scripts/cleanup-test-data.draft.sql
-- * delete 문은 한 줄에 하나씩 쓴다. 대조 도구가 줄 단위로 읽는다.

begin isolation level repeatable read;
set local lock_timeout = '3s';
set local statement_timeout = '45s';
set local transaction_timeout = '120s';

do $$
begin
  if current_setting('cleanup.export_confirmed', true) is distinct from 'yes' then
    raise exception '남길 계정의 파일 저장을 확인하기 전입니다. 중단합니다.';
  end if;
end $$;

-- 1. 대상 집합 ---------------------------------------------------------------

create temp table t_users on commit drop as
select u.id from auth.users u
 where (lower(split_part(u.email, '@', 2)) = 'novelscript.test'
        or u.id in ('67e73c87-1fe4-4d52-a087-935182e83e24', '01ec300e-d865-4623-a634-40815e520ccd', '6cd131cf-d76e-4740-91a0-d1da9859fbbd',
                    '604cf70e-c3a3-4de5-982e-f20ca435c46c', '96ca4087-842a-4979-8630-b7b18aad839a', 'e279a272-c341-46cb-b588-5ec90f9eb71a',
                    '244d2e80-8fe2-4ed1-a4af-3d3b549d6bed'))
   and u.id not in ('ded56b8a-c145-437d-89f7-7470d40b13e8', '70830afd-f85b-4810-a568-3abb6327ac4a');

create temp table t_works on commit drop as
select w.id from public.works w;

-- 하위 노드도 소유자·작품이 같아 재귀가 필요 없다(미리보기와 개수 일치). 다른 계정이 물려 있으면 외래 키 오류로 취소된다.
create temp table t_nodes on commit drop as
select k.id from public.kb_nodes k
 where k.owner_id in (select id from t_users) or k.work_id in (select id from t_works);

create temp table t_chapters on commit drop as
select c.id from public.chapters c
 where c.work_id in (select id from t_works) or c.folder_id in (select id from t_nodes);

create temp table t_comments on commit drop as
with recursive c as (
  select x.id from public.comments x
   where x.author_id in (select id from t_users) or x.work_id in (select id from t_works) or x.chapter_id in (select id from t_chapters)
  union
  select x.id from public.comments x join c on x.parent_id = c.id
)
select id from c;

create temp table t_actions on commit drop as
select a.id from public.admin_actions a
 where a.actor_id in (select id from t_users) or a.target_user_id in (select id from t_users)
    or a.target_work_id in (select id from t_works) or a.target_chapter_id in (select id from t_chapters)
    or a.target_comment_id in (select id from t_comments);

create temp table t_sanctions on commit drop as
select s.id from public.user_sanctions s
 where s.user_id in (select id from t_users) or s.created_by in (select id from t_users) or s.admin_action_id in (select id from t_actions);

create temp table t_orders on commit drop as
select o.id from public.orders o where o.user_id in (select id from t_users);

create temp table t_order_items on commit drop as
select i.id from public.order_items i
 where i.order_id in (select id from t_orders) or i.author_id in (select id from t_users)
    or i.work_id in (select id from t_works) or i.chapter_id in (select id from t_chapters);

create temp table t_branches on commit drop as
with recursive b as (
  select x.id from public.world_branches x
   where x.owner_id in (select id from t_users) or x.work_id in (select id from t_works) or x.root_work_id in (select id from t_works)
  union
  select x.id from public.world_branches x join b on x.parent_branch_id = b.id
)
select id from b;

create temp table t_eras on commit drop as
with recursive e as (
  select x.id from public.world_eras x where x.branch_id in (select id from t_branches)
  union
  select x.id from public.world_eras x join e on x.source_era_id = e.id
)
select id from e;

-- 2. 예상 개수(2026-12-24 미리보기). 실행 직전에 다시 세어 고친다 ---------------

create temp table cleanup_expected (tbl text primary key, n bigint not null) on commit drop;
insert into cleanup_expected (tbl, n) values
  ('auth.users', 3635),
  ('public.admin_actions', 23),
  ('public.admin_users', 1),
  ('public.ai_doc_plan_shadow_log', 5),
  ('public.ai_usage', 356),
  ('public.author_subscriptions', 1),
  ('public.chapter_reading_state', 9),
  ('public.chapters', 1701),
  ('public.comments', 1),
  ('public.entitlements', 5),
  ('public.kb_nodes', 40483),
  ('public.kb_template_backfill_copies', 72),
  ('public.ledger_entries', 3633),
  ('public.moderation_review_requests', 1),
  ('public.order_items', 5),
  ('public.orders', 1),
  ('public.profiles', 3635),
  ('public.publication_notifications', 1),
  ('public.reading_progress', 152),
  ('public.reports', 5),
  ('public.user_sanctions', 12),
  ('public.wallets', 3635),
  ('public.warning_acknowledgements', 1),
  ('public.work_ai_instructions', 1),
  ('public.work_bookmarks', 117),
  ('public.work_likes', 347),
  ('public.work_subscriptions', 125),
  ('public.works', 2330),
  ('public.world_branch_docs', 21),
  ('public.world_branches', 2),
  ('public.world_era_placements', 3),
  ('public.world_eras', 5);

create temp table cleanup_before (tbl text primary key, n bigint not null) on commit drop;
do $$
declare
  r record;
  v_n bigint;
begin
  if exists (select 1 from t_users where id in ('ded56b8a-c145-437d-89f7-7470d40b13e8', '70830afd-f85b-4810-a568-3abb6327ac4a')) then
    raise exception '보호 계정이 대상에 있습니다. 중단합니다.';
  end if;
  if (select count(*) from public.profiles where deleted_at is not null
        and id in ('67e73c87-1fe4-4d52-a087-935182e83e24', '01ec300e-d865-4623-a634-40815e520ccd', '6cd131cf-d76e-4740-91a0-d1da9859fbbd',
                   '604cf70e-c3a3-4de5-982e-f20ca435c46c', '96ca4087-842a-4979-8630-b7b18aad839a', 'e279a272-c341-46cb-b588-5ec90f9eb71a')) <> 6 then
    raise exception '탈퇴 계정 6개의 상태가 달라졌습니다. 중단합니다.';
  end if;
  if (select count(*) from t_users) <> (select n from cleanup_expected where tbl = 'auth.users') then
    raise exception '대상 계정 수가 예상과 다릅니다: %', (select count(*) from t_users);
  end if;
  for r in select 'public.' || tablename as tbl from pg_tables where schemaname = 'public' union all select 'auth.users' loop
    execute 'select count(*) from ' || r.tbl into v_n;
    insert into cleanup_before values (r.tbl, v_n);
  end loop;
end $$;

-- 3. 외래 키 검사용 임시 인덱스와 삭제 방지 트리거 끄기 ---------------------------

create index tmp_cleanup_kb_owner on public.kb_nodes (owner_id);
create index tmp_cleanup_kb_work on public.kb_nodes (work_id);
create index tmp_cleanup_kb_parent on public.kb_nodes (parent_id);
create index tmp_cleanup_kb_inherited on public.kb_nodes (inherited_from_node_id);
create index tmp_cleanup_works_owner on public.works (owner_id);
create index tmp_cleanup_chapters_folder on public.chapters (folder_id);
analyze t_users;
analyze t_works;
analyze t_nodes;
analyze t_chapters;

alter table public.admin_actions disable trigger admin_actions_append_only;
alter table public.admin_users disable trigger admin_users_history_guard;
alter table public.user_sanctions disable trigger user_sanctions_append_only;
alter table public.warning_acknowledgements disable trigger warning_acknowledgements_append_only;
alter table public.kb_nodes disable trigger kb_nodes_guard_template_policy;
alter table public.kb_nodes disable trigger kb_nodes_guard_world_branch;
alter table public.kb_nodes disable trigger kb_nodes_notify_world_branch_source;
alter table public.works disable trigger works_guard_world_children;
alter table public.world_branches disable trigger world_branches_guard_children;
alter table public.world_branch_docs disable trigger world_branch_docs_guard_immutable;
alter table public.world_era_placements disable trigger world_era_placements_guard_timeline;
alter table public.world_eras disable trigger world_eras_guard_timeline;

-- 4. 삭제(자식 먼저). 빠진 참조가 있으면 외래 키 오류로 전체가 취소된다 ------------

delete from public.world_era_placements where branch_id in (select id from t_branches) or era_id in (select id from t_eras) or work_id in (select id from t_works);
delete from public.world_branch_docs where branch_id in (select id from t_branches) or source_node_id in (select id from t_nodes) or copied_node_id in (select id from t_nodes);
-- 두 테이블이 서로를 가리키므로 한 문장으로 지운다.
with gone_eras as (
  delete from public.world_eras where id in (select id from t_eras)
)
delete from public.world_branches where id in (select id from t_branches);
delete from public.warning_acknowledgements where user_id in (select id from t_users) or sanction_id in (select id from t_sanctions);
delete from public.user_sanctions where id in (select id from t_sanctions);
delete from public.publication_notifications where user_id in (select id from t_users) or work_id in (select id from t_works) or chapter_id in (select id from t_chapters) or admin_action_id in (select id from t_actions);
delete from public.reports where reporter_id in (select id from t_users) or resolved_by in (select id from t_users) or work_id in (select id from t_works) or chapter_id in (select id from t_chapters);
delete from public.moderation_review_requests where requester_id in (select id from t_users) or resolved_by in (select id from t_users) or work_id in (select id from t_works) or chapter_id in (select id from t_chapters);
delete from public.admin_actions where id in (select id from t_actions);
delete from public.admin_users where user_id in (select id from t_users) or granted_by in (select id from t_users) or revoked_by in (select id from t_users);
delete from public.comments where id in (select id from t_comments);
delete from public.work_likes where user_id in (select id from t_users) or work_id in (select id from t_works);
delete from public.work_bookmarks where user_id in (select id from t_users) or work_id in (select id from t_works);
delete from public.work_subscriptions where user_id in (select id from t_users) or work_id in (select id from t_works);
delete from public.author_subscriptions where user_id in (select id from t_users) or author_id in (select id from t_users);
delete from public.reading_progress where user_id in (select id from t_users) or work_id in (select id from t_works) or chapter_id in (select id from t_chapters);
delete from public.chapter_reading_state where user_id in (select id from t_users) or work_id in (select id from t_works) or chapter_id in (select id from t_chapters);
delete from public.entitlements where user_id in (select id from t_users) or work_id in (select id from t_works) or chapter_id in (select id from t_chapters) or order_item_id in (select id from t_order_items);
delete from public.order_items where id in (select id from t_order_items);
delete from public.orders where id in (select id from t_orders);
delete from public.terms_consents where user_id in (select id from t_users);
delete from public.payment_orders where user_id in (select id from t_users);
delete from public.ai_usage where owner_id in (select id from t_users);
delete from public.ai_doc_plan_shadow_log where owner_id in (select id from t_users) or work_id in (select id from t_works);
delete from public.byok_validation_log where owner_id in (select id from t_users);
delete from public.byok_keys where owner_id in (select id from t_users);
delete from public.work_ai_instructions where work_id in (select id from t_works);
delete from public.kb_template_backfill_copies where original_id in (select id from t_nodes) or copy_id in (select id from t_nodes);
delete from public.chapters where id in (select id from t_chapters);
delete from public.kb_nodes where id in (select id from t_nodes);
delete from public.works where id in (select id from t_works);
delete from public.ledger_entries where wallet_id in (select id from t_users);
delete from public.wallets where id in (select id from t_users);
delete from public.profiles where id in (select id from t_users);
delete from auth.users where id in (select id from t_users);

-- 5. 트리거 다시 켜기 --------------------------------------------------

alter table public.admin_actions enable trigger admin_actions_append_only;
alter table public.admin_users enable trigger admin_users_history_guard;
alter table public.user_sanctions enable trigger user_sanctions_append_only;
alter table public.warning_acknowledgements enable trigger warning_acknowledgements_append_only;
alter table public.kb_nodes enable trigger kb_nodes_guard_template_policy;
alter table public.kb_nodes enable trigger kb_nodes_guard_world_branch;
alter table public.kb_nodes enable trigger kb_nodes_notify_world_branch_source;
alter table public.works enable trigger works_guard_world_children;
alter table public.world_branches enable trigger world_branches_guard_children;
alter table public.world_branch_docs enable trigger world_branch_docs_guard_immutable;
alter table public.world_era_placements enable trigger world_era_placements_guard_timeline;
alter table public.world_eras enable trigger world_eras_guard_timeline;

-- 6. 개수 확인. 모든 public 테이블에서 줄어든 수가 예상과 다르면 전체를 취소한다 -----

do $$
declare
  r record;
  v_n bigint;
begin
  for r in select b.tbl, b.n as before_n, coalesce(e.n, 0) as expected_n
             from cleanup_before b left join cleanup_expected e on e.tbl = b.tbl loop
    execute 'select count(*) from ' || r.tbl into v_n;
    if r.before_n <> v_n then
      raise notice '% : % -> % (삭제 %)', r.tbl, r.before_n, v_n, r.before_n - v_n;
    end if;
    if r.before_n - v_n <> r.expected_n then
      raise exception '%: 삭제 % 건, 예상 % 건. 전체를 취소합니다.', r.tbl, r.before_n - v_n, r.expected_n;
    end if;
  end loop;
  if exists (select 1 from public.works) then
    raise exception '작품이 남았습니다. 전체를 취소합니다.';
  end if;
  if exists (select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
              where c.relnamespace = 'public'::regnamespace and t.tgenabled = 'D') then
    raise exception '꺼진 트리거가 남아 있습니다. 전체를 취소합니다.';
  end if;
end $$;

-- 7. 남는 계정의 시험 토큰을 0으로. 원장 행은 지우지 않고 조정 기록을 추가한다 --------

do $$
declare
  r record;
begin
  for r in select id, balance from public.wallets where balance > 0 order by id loop
    perform public.apply_wallet_delta(r.id, -r.balance, 'prelaunch_reset', '2026-12-24', '공개 전 시험 토큰 정리');
  end loop;
  if exists (select 1 from public.wallets where balance <> 0) then
    raise exception '0이 아닌 지갑이 남았습니다. 전체를 취소합니다.';
  end if;
  if exists (select 1 from public.wallets w where w.balance <> (select coalesce(sum(l.delta), 0) from public.ledger_entries l where l.wallet_id = w.id)) then
    raise exception '지갑 잔액과 원장 합계가 다릅니다. 전체를 취소합니다.';
  end if;
  raise notice '모든 확인을 통과했습니다. 남은 계정 %개', (select count(*) from auth.users);
end $$;

-- 8. 임시 인덱스 삭제. 읽기까지 막는 잠금이라 맨 끝에 둔다 ------------------------

drop index public.tmp_cleanup_kb_owner;
drop index public.tmp_cleanup_kb_work;
drop index public.tmp_cleanup_kb_parent;
drop index public.tmp_cleanup_kb_inherited;
drop index public.tmp_cleanup_works_owner;
drop index public.tmp_cleanup_chapters_folder;

-- 기본은 되돌리기. 연습 결과를 본 사용자의 최종 확인이 끝난 뒤에만 commit으로 바꾼다.
rollback;

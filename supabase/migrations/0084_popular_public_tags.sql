-- 장르·태그 고르기(2026-12-25 사용자 결정)의 "많이 쓰는 태그" 목록.
-- 태그로 거르는 조회 자체는 새 함수 없이 work_tags(0058)를 붙여 읽는다. 그 표의 읽기 정책과 works·
-- ranking_snapshot_entries(0062) 정책이 비공개·블라인드·삭제 작품을 막는다.
--
-- 공개 조건은 world_work_reader_visible(0033)과 같다. 태그 행마다 그 함수를 부르지 않도록 0058의
-- search_public_work_baseline처럼 풀어 썼고, tests/discovery/genre-tag-preview.database.test.ts가 두 조건이
-- 같은지 확인한다. 0033의 조건을 바꾸면 여기도 함께 바꾼다.
--
-- 적용 순서: 이 파일을 먼저 적용한다. 새 앱은 함수가 없으면 "많이 쓰는 태그"만 비워 두고 동작한다.
begin;

create or replace function public.list_popular_public_tags(p_limit integer default 15)
returns table (tag text, work_count bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  return query
  select t.tag, count(*)::bigint
  from public.work_tags t
  join public.works w on w.id = t.work_id
  where w.deleted_at is null and not w.is_branch_draft and not w.admin_blinded
    and exists (select 1 from public.chapters c
                 where c.work_id = w.id and c.is_published and c.deleted_at is null)
  group by t.tag
  order by count(*) desc, t.tag
  limit least(greatest(coalesce(p_limit, 15), 0), 50);
end;
$$;

revoke all on function public.list_popular_public_tags(integer) from public, anon, authenticated, service_role;
grant execute on function public.list_popular_public_tags(integer) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

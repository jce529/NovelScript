begin;

-- 30-01 (HUB-02, D-10): 작가 대시보드의 선택 작품 선호작 수.
--
-- work_bookmarks RLS는 독자 본인 행만 보이므로(0003 work_bookmarks_owner_all) 작가는 자기 작품의
-- 선호작 수를 직접 셀 수 없다. 이 definer RPC가 그 RLS를 우회하므로 다음 계약을 지킨다.
--   * 0039 D-17: 본문 첫 문장에서 OAuth bearer(JWT client_id)를 42501로 거절한다.
--   * auth.uid() = works.owner_id인 미삭제 작품만 센다. 없는 작품·삭제 작품·타인 작품·null id는
--     같은 'forbidden'(42501)으로 거절해 작품 존재 여부도 드러내지 않는다.
--   * 반환값은 count(bigint) 하나뿐이다. 독자 user_id 등 식별자는 반환하지 않는다.
--   * 새 테이블 없음. anon/PUBLIC EXECUTE 회수, authenticated만 허용.

create or replace function public.author_work_bookmark_count(p_work_id uuid)
returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  v_count bigint;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  if auth.uid() is null
     or p_work_id is null
     or not exists (
       select 1 from public.works w
        where w.id = p_work_id
          and w.deleted_at is null
          and w.owner_id = auth.uid()
     )
  then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select count(*) into v_count
    from public.work_bookmarks b
   where b.work_id = p_work_id;
  return v_count;
end;
$$;

revoke all on function public.author_work_bookmark_count(uuid) from public, anon, authenticated, service_role;
grant execute on function public.author_work_bookmark_count(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

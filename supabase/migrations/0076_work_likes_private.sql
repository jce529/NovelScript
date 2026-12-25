begin;

-- A-08 (2026-12-25, 배포 전 점검): 좋아요 기록은 본인만 읽는다.
--
-- 0003의 work_likes_public_read(using true)가 work_likes 전체 행을 공개해, 비로그인으로도 사용자 ID별
-- 좋아한 작품 목록을 뽑을 수 있었다. 공개 읽기 정책을 없애고 작품별 개수만 함수로 내보낸다.
--   * 본인 행 읽기·쓰기는 0003 work_likes_owner_write(for all, user_id = auth.uid())가 그대로 맡는다.
--   * 작가 페이지·검색·랭킹·세계수의 집계 함수는 SECURITY DEFINER 또는 service_role이라 영향이 없다.
--   * SELECT 권한(grant)은 남긴다: 이전 앱 코드가 돌고 있어도 오류 없이 본인 행만 보인다(개수는 0 또는 1).
-- 적용 순서: 이 파일을 먼저 적용하고 곧바로 앱을 배포한다. 새 앱은 이 함수가 없으면 목록을 열지 못한다.

create or replace function public.get_work_like_counts(p_work_ids uuid[])
returns table (work_id uuid, like_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  -- 조용히 잘라 내면 개수가 0으로 보이므로 한도를 넘으면 오류로 알린다.
  if coalesce(pg_catalog.cardinality(p_work_ids), 0) > 500 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return query
    select l.work_id, count(*)
    from public.work_likes l
    where l.work_id = any (p_work_ids)
    group by l.work_id;
end;
$$;
revoke all on function public.get_work_like_counts(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.get_work_like_counts(uuid[]) to anon, authenticated, service_role;

drop policy if exists "work_likes_public_read" on public.work_likes;

notify pgrst, 'reload schema';

commit;

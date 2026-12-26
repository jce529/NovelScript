-- 첫 화 미리보기(2026-12-25 사용자 결정): 작품 소개 아래에 보여 줄 첫 화 앞부분.
--   * 첫 화 = 삭제되지 않은 회차 중 순서가 가장 앞인 회차. 그 회차가 비공개이면 다음 공개 회차로 넘어가지
--     않고 아무것도 주지 않는다.
--   * 작품이 독자에게 공개 중이고(world_work_reader_visible), 첫 화가 무료·발행 중·블라인드 아님일 때만 준다.
--     부르는 사람이 작가 본인이거나 그 회차를 소장했어도 결과는 같다. 그래서 read_chapter_content를 쓰지 않는다.
--   * 본문은 앞 600자까지만 나간다. 화면에 맞춰 400자쯤에서 자연스럽게 끊는 일은 앱이 한다.
--   * 읽기만 한다. 조회수·읽기 진도는 바뀌지 않는다.
--
-- 적용 순서: 이 파일을 먼저 적용한다. 새 앱은 함수가 없으면 미리보기만 보여 주지 않는다.
begin;

create or replace function public.get_first_chapter_preview(p_work_id uuid)
returns table (chapter_id uuid, title text, order_index integer, excerpt text, truncated boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  return query
  select f.id, f.title, f.order_index, pg_catalog.left(b.body, 600), pg_catalog.char_length(b.body) > 600
  from (
    select c.id, c.title, c.order_index, c.content, c.is_published, c.price_tier, c.admin_blinded
    from public.chapters c
    where c.work_id = p_work_id and c.deleted_at is null
    order by c.order_index, c.id
    limit 1
  ) f
  cross join lateral (select pg_catalog.btrim(f.content, E' \t\r\n　') as body) b
  where f.is_published and f.price_tier is null and not f.admin_blinded
    and b.body <> ''
    and public.world_work_reader_visible(p_work_id);
end;
$$;

revoke all on function public.get_first_chapter_preview(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_first_chapter_preview(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

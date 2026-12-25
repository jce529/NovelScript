begin;

-- A-09 (2026-12-25, 배포 전 점검): 회차 발행일은 DB가 정한다.
--
-- 0006이 authenticated에 published_at·unpublished_at 직접 INSERT/UPDATE를 열어 두어, 작가가 API로 발행일을
-- 바꿔 최신순과 신인 조건(90일, 0062)을 속일 수 있었다. 0069의 트리거 함수를 넓혀 로그인 사용자가 보낸
-- 값은 무시하고 DB가 채운다. 거부 대신 무시하므로 published_at을 함께 보내는 이전 앱 코드도 그대로 동작한다.
--
-- 로그인 사용자(auth.uid() 있음):
--   * 새 회차: 발행 상태면 지금, 아니면 null. unpublished_at은 null.
--   * 발행: 처음이면 지금. 다시 발행하면 처음 발행일을 유지한다(2026-12-25 사용자 결정: 취소·재발행으로
--     최신순 위에 올리는 것을 막는다).
--   * 발행 취소: unpublished_at = 지금. published_at은 그대로다(0072 소장 판정이 쓴다).
--   * 그 밖의 수정: 두 열 모두 기존 값 유지.
-- auth.uid()가 없는 service_role·운영 SQL은 값을 직접 정할 수 있고, 정하지 않으면 DB가 채운다(발행일은 0069와 같이
-- 비어 있을 때만, 취소 시각은 새 값을 함께 보내지 않았을 때).
-- 이미 저장된 발행일은 바꾸지 않는다(데이터 변경 없음).

create or replace function public.fill_chapter_published_at()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.published_at := null; -- 발행 상태면 아래에서 now()로 채운다.
      new.unpublished_at := null;
    else
      new.published_at := old.published_at;
      new.unpublished_at := old.unpublished_at;
    end if;
  end if;
  if tg_op = 'UPDATE' and old.is_published and not new.is_published
     and new.unpublished_at is not distinct from old.unpublished_at then
    new.unpublished_at := now();
  end if;
  if new.is_published and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.fill_chapter_published_at() from public, anon, authenticated;

drop trigger if exists chapters_fill_published_at on public.chapters;
create trigger chapters_fill_published_at
  before insert or update of is_published, published_at, unpublished_at on public.chapters
  for each row execute function public.fill_chapter_published_at();

commit;

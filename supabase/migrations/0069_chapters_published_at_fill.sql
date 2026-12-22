begin;

-- BUG 21-02 (2026-12-22): 발행된 회차에는 항상 발행 시각이 있다.
--
-- 앱의 발행 경로(lib/chapters/actions.ts publishChapterAction)는 is_published=true와 함께
-- published_at을 찍지만, 0006이 연 직접 INSERT/UPDATE 경로(테스트 시드·운영 SQL)는 published_at
-- 없이 is_published=true를 남길 수 있었다. 연재 목록(Phase 21)은 published_at이 있는 회차만
-- 공개 회차로 세고, 상세·뷰어는 is_published만 보므로 같은 회차가 화면마다 다르게 판정됐다
-- (유료 회차가 빠져 유료 작품이 무료 연재에 뜨는 등).
--
-- 1. 보정: is_published=true이고 published_at이 비어 있는 회차는 created_at으로 채운다.
-- 2. 규칙: BEFORE INSERT/UPDATE 트리거가 is_published=true인데 published_at이 null이면 DB now()로
--    채운다. 거부(CHECK) 대신 채우기를 택한 것은 기존 직접 INSERT 경로(DB 테스트 픽스처 포함)를
--    깨지 않으면서 같은 불변식을 보장하기 위해서다. 이미 값이 있으면 건드리지 않는다(재발행 시
--    앱이 새 시각을 넣는 동작은 그대로).
--
-- 트리거 함수는 SECURITY INVOKER이고 EXECUTE를 API 역할에서 회수한다(트리거 발화에는 필요 없음).
-- 새 SECURITY DEFINER 함수·테이블이 없으므로 0039 OAuth 경계 추가 항목은 없다.

update public.chapters
   set published_at = created_at
 where is_published
   and published_at is null;

create or replace function public.fill_chapter_published_at()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.is_published and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.fill_chapter_published_at() from public, anon, authenticated;

drop trigger if exists chapters_fill_published_at on public.chapters;
create trigger chapters_fill_published_at
  before insert or update of is_published, published_at on public.chapters
  for each row execute function public.fill_chapter_published_at();

commit;

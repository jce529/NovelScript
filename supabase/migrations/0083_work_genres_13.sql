-- 장르 13개 (2026-12-25 사용자 결정): 기존 8개에 대체역사·SF·스포츠·공포·드라마를 더한다.
-- 목록 원본은 lib/works/genres.ts이고, 두 목록이 같은지 tests/works/genres.test.ts가 확인한다.
-- 작품 하나의 장르는 지금처럼 1개다. 기존 값은 모두 그대로 유효해 데이터는 바꾸지 않는다.
-- 랭킹 집계(ranking_snapshot_entries.genre)와 검색 함수는 works.genre를 그대로 옮기므로 고칠 것이 없다.
--
-- 적용 순서: 이 파일을 먼저 적용하고 앱을 배포한다. 이전 앱은 새 장르를 고를 수 없을 뿐 그대로 동작하고,
-- 새 앱을 먼저 배포하면 새 장르로 작품을 만들 때만 실패한다.
begin;

set local lock_timeout = '10s';

alter table public.works
  drop constraint if exists works_genre_check,
  add constraint works_genre_check check (genre is null or genre in (
    '로맨스','로맨스판타지','판타지','현대판타지','무협','미스터리/스릴러','라이트노벨',
    '대체역사','SF','스포츠','공포','드라마','기타'));

notify pgrst, 'reload schema';
commit;

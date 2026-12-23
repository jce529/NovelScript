begin;

-- AUTH-08 (2026-12-23): 본인 확인(카카오·구글 연결 또는 번호 인증)이 없는 계정의 유료 발행을 DB에서도 막는다.
--
-- 서버 액션(publishChapterAction)은 이미 막지만, authenticated 역할은 chapters의 is_published·
-- price_tier를 직접 UPDATE할 수 있어 DB API를 직접 부르면 우회할 수 있었다.
--
-- 0051의 유료 발행 차단 부분만 떼어 낸 것이다. 0051은 공유 DB에 적용하지 않는다: 0051의
-- complete_chapter는 0052·0053이 다시 정의한 최신본보다 오래된 버전이라 뒤늦게 적용하면 되돌아간다.
-- 함수·트리거 이름을 0051과 같게 두어, 0051이 이미 적용된 DB(새 환경, 일회용 DB)에서는 교체된다.
--
-- 막는 경우: 유료 상태로 새로 넣기, 비공개 -> 유료 발행, 발행 중인 회차의 유료 가격 변경.
-- 막지 않는 경우: 무료 발행, 발행 취소, 비공개 회차의 가격 저장, 이미 유료로 발행된 회차의 본문·제목 수정.
-- 이미 유료로 발행된 회차는 바꾸지 않는다(데이터 변경 없음).
-- auth.uid()가 없는 service_role·운영 SQL은 통과한다.

create or replace function public.enforce_verified_for_paid_chapter()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null
     and new.is_published and new.price_tier is not null
     and (tg_op = 'INSERT' or not old.is_published or old.price_tier is distinct from new.price_tier)
     and not public.user_is_verified(auth.uid()) -- 0052
  then
    raise exception 'verification_required_for_paid' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_verified_for_paid_chapter() from public, anon, authenticated;

drop trigger if exists chapters_verified_paid_gate on public.chapters;
create trigger chapters_verified_paid_gate
  before insert or update of is_published, price_tier on public.chapters
  for each row execute function public.enforce_verified_for_paid_chapter();

commit;

begin;

-- 06 BUG-02 (2026-12-24 사용자 결정): 독자가 소장한 회차는 작가가 발행을 취소하거나 회차·작품을
-- 삭제해도 계속 읽을 수 있다. 작가 탈퇴(0028)는 작품을 건드리지 않으므로 그대로 유지된다.
--   * 관리자 블라인드는 소장권보다 우선한다(0009 D-13). 발행 취소·삭제와 겹쳐도 막는다.
--   * 비공개 회차의 제목·본문은 유효한 소장권이 있는 본인에게만 보인다. works/chapters RLS는 넓히지
--     않고 SECURITY DEFINER RPC로만 내보낸다. OAuth(MCP) 호출자는 0039 가드가 42501로 막는다.
--   * 구매(create_purchase_order·pay_purchase_order)와 댓글(comment_chapter_available)은 지금처럼
--     발행 중인 회차만 허용한다.

-- ---------------------------------------------------------------------------
-- 1. 내부 판정: 공개 상태가 아니지만 호출자가 소장권으로 계속 볼 수 있는 회차
-- ---------------------------------------------------------------------------
-- 작품 전체 소장권(chapter_id null)은 한 번이라도 발행된 회차(published_at, 0069 트리거가 채움)에만
-- 적용해 미발행 초고가 새지 않게 한다. 블라인드는 여기서 보지 않고 호출하는 쪽이 먼저 판정한다.
create or replace function public.chapter_retained(p_work_id uuid, p_chapter_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from chapters c join works w on w.id = c.work_id
    where c.id = p_chapter_id and w.id = p_work_id and not w.is_branch_draft
      and (not c.is_published or c.deleted_at is not null or w.deleted_at is not null)
      and exists (select 1 from profiles p where p.id = auth.uid() and p.deleted_at is null)
      and exists (select 1 from entitlements e
        where e.user_id = auth.uid() and e.work_id = w.id
          and (e.chapter_id = c.id or (e.chapter_id is null and c.published_at is not null))
          and e.revoked_at is null and e.starts_at <= now()
          and (e.expires_at is null or e.expires_at > now()))
  );
$$;
revoke all on function public.chapter_retained(uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. 열람 판정 (0039 정의 + 소장 유지)
-- ---------------------------------------------------------------------------
create or replace function public.can_view(p_work_id uuid, p_chapter_id uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select (exists (
    select 1 from works w where w.id = p_work_id and w.deleted_at is null and not w.admin_blinded
    and world_work_reader_visible(w.id)
    and (p_chapter_id is null or exists (
      select 1 from chapters c where c.id = p_chapter_id and c.work_id = w.id
        and c.is_published and c.deleted_at is null and not c.admin_blinded
    ))
    and (
      (p_chapter_id is not null and exists (
        select 1 from chapters c where c.id = p_chapter_id and c.work_id = w.id and c.price_tier is null
      ))
      or chapter_entitled(w.id, p_chapter_id)
    )
  ) or exists (
    select 1 from chapters c join works w on w.id = c.work_id
    where c.id = p_chapter_id and w.id = p_work_id
      and not w.admin_blinded and not c.admin_blinded
      and chapter_retained(w.id, c.id)
  ))
  where public.mcp_reject_oauth_caller();
$$;

-- 삭제 조건은 작가 경로에만 남긴다. 독자 경로의 삭제 판정은 can_view가 한다.
create or replace function public.read_chapter_content(p_chapter_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select c.content from chapters c join works w on w.id = c.work_id
  where public.mcp_reject_oauth_caller()
    and c.id = p_chapter_id
    and (can_view(c.work_id, c.id) or (
      c.deleted_at is null and w.deleted_at is null
      and auth.uid() is not null and w.owner_id = auth.uid() and exists (
        select 1 from profiles p where p.id = auth.uid() and p.deleted_at is null
      )
    ));
$$;

create or replace function public.get_chapter_access_state(p_work_id uuid, p_chapter_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_build_object(
      'state', case
        when w.admin_blinded or c.admin_blinded then 'blinded'
        when can_view(w.id, c.id) then 'readable'
        when auth.uid() is not null and w.owner_id = auth.uid()
          and exists(select 1 from profiles p where p.id = auth.uid() and p.deleted_at is null) then 'readable'
        else 'purchase_required' end,
      'blind_scope', case when w.admin_blinded then 'work' when c.admin_blinded then 'chapter' end,
      'blind_reason', case when w.admin_blinded then w.admin_blind_reason
        when c.admin_blinded then c.admin_blind_reason end,
      'entitled', chapter_entitled(w.id, c.id))
    from chapters c join works w on w.id = c.work_id
    where c.id = p_chapter_id and w.id = p_work_id
      and ((c.is_published and c.deleted_at is null and w.deleted_at is null
          and (world_work_public_meta_visible(w.id)
            or (auth.uid() is not null and w.owner_id = auth.uid()
              and exists (select 1 from profiles p where p.id = auth.uid() and p.deleted_at is null))))
        or chapter_retained(w.id, c.id))
  ), jsonb_build_object('state', 'unavailable', 'blind_scope', null, 'blind_reason', null, 'entitled', false))
  where public.mcp_reject_oauth_caller();
$$;

-- ---------------------------------------------------------------------------
-- 3. 본인이 소장한 비공개 회차 목록 (목차·이전/다음·소장함·이어 읽기용 메타데이터)
-- ---------------------------------------------------------------------------
-- 본문은 없다. 비로그인·비구매자는 빈 목록이다. work_hidden = 작품 자체가 독자에게 공개되지 않음.
create or replace function public.list_retained_chapters(
  p_work_id uuid default null, p_chapter_id uuid default null
) returns table(
  work_id uuid, work_title text, cover_image_url text, work_hidden boolean, work_blinded boolean,
  chapter_id uuid, title text, order_index integer, price_tier integer, view_count bigint,
  blinded boolean, blind_reason text
)
language sql stable security definer set search_path = public as $$
  with mine as (
    select distinct c.id
    from entitlements e join chapters c on c.work_id = e.work_id
      and (e.chapter_id is null or e.chapter_id = c.id)
    where e.user_id = auth.uid() and e.revoked_at is null
      and (p_work_id is null or e.work_id = p_work_id)
      and (p_chapter_id is null or c.id = p_chapter_id)
  )
  select w.id, w.title, case when w.admin_blinded then null else w.cover_image_url end,
    not world_work_public_meta_visible(w.id), w.admin_blinded,
    c.id, c.title, c.order_index::integer, c.price_tier::integer, c.view_count::bigint,
    w.admin_blinded or c.admin_blinded,
    case when w.admin_blinded then w.admin_blind_reason when c.admin_blinded then c.admin_blind_reason end
  from mine join chapters c on c.id = mine.id join works w on w.id = c.work_id
  where public.mcp_reject_oauth_caller() and chapter_retained(w.id, c.id)
  order by w.id, c.order_index, c.id;
$$;
revoke all on function public.list_retained_chapters(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.list_retained_chapters(uuid, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. 발행 취소 창: 작가 본인 회차를 지금 소장한 독자 수. 숫자만 돌려주고, 본인 회차가 아니면 null.
-- ---------------------------------------------------------------------------
create or replace function public.count_chapter_holders(p_chapter_id uuid) returns integer
language sql stable security definer set search_path = public as $$
  select (select count(distinct e.user_id)::integer
      from entitlements e join profiles p on p.id = e.user_id and p.deleted_at is null
      where e.work_id = c.work_id and (e.chapter_id is null or e.chapter_id = c.id)
        and e.revoked_at is null and e.starts_at <= now()
        and (e.expires_at is null or e.expires_at > now()))
  from chapters c join works w on w.id = c.work_id
  where public.mcp_reject_oauth_caller()
    and c.id = p_chapter_id and c.deleted_at is null and w.deleted_at is null
    and w.owner_id = auth.uid()
    and exists (select 1 from profiles p where p.id = auth.uid() and p.deleted_at is null);
$$;
revoke all on function public.count_chapter_holders(uuid) from public, anon, authenticated, service_role;
grant execute on function public.count_chapter_holders(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. 블라인드된 소장 회차의 구매 건 (2026-12-24 사용자 결정: 블라인드분은 A-04 환불과 연계해 환불·보상)
-- ---------------------------------------------------------------------------
-- 읽기 전용 대상 목록이다. 토큰 반환·정산 회수·소장권 취소는 환불 쪽(A-04)이 맡는다. service_role 전용.
-- 회차 단위 주문으로 산 유효한 소장권만 돌려준다. 환불로 revoked_at이 채워지면 목록에서 빠진다.
create or replace function public.list_blinded_chapter_purchases(
  p_work_id uuid default null, p_chapter_id uuid default null
) returns table(
  entitlement_id uuid, user_id uuid, work_id uuid, chapter_id uuid,
  order_id uuid, order_item_id uuid, price bigint, paid_at timestamptz, blind_scope text
)
language sql stable security definer set search_path = public as $$
  select e.id, e.user_id, w.id, c.id, o.id, i.id, i.price, o.paid_at,
    case when w.admin_blinded then 'work' else 'chapter' end
  from entitlements e
    join order_items i on i.id = e.order_item_id
    join orders o on o.id = i.order_id and o.status = 'PAID'
    join chapters c on c.id = e.chapter_id
    join works w on w.id = c.work_id
  where public.mcp_reject_oauth_caller()
    and (w.admin_blinded or c.admin_blinded) and e.revoked_at is null
    and (e.expires_at is null or e.expires_at > now())
    and (p_work_id is null or w.id = p_work_id)
    and (p_chapter_id is null or c.id = p_chapter_id)
  order by o.paid_at, e.id;
$$;
revoke all on function public.list_blinded_chapter_purchases(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.list_blinded_chapter_purchases(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
commit;

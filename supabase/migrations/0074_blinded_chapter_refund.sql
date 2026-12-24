begin;

-- Phase 05 BUG-03 (2026-12-24 사용자 결정): 관리자가 블라인드한 소장 회차의 환불.
--   * 관리자가 회차 단위로 실행한다. 독자가 낸 토큰 전액을 돌려주고 소장권을 끝낸다.
--   * 작가 크레딧은 남은 잔액만큼 회수하고 모자란 양은 기록만 한다(플랫폼 부담).
--   * 블라인드가 풀려도 환불받은 소장권은 되살아나지 않는다.
-- 0072의 list_blinded_chapter_purchases가 대상 목록이다. 0072 다음에 적용한다.
-- orders.status는 PAID로 둔다: 주문의 일부 회차만 환불될 수 있고 0065 정산이 PAID 주문으로 판매를 센다.
-- 작가 쪽 음수 CONTENT_SALE 행은 0065와 작가 화면이 이미 "환불 차감"으로 다룬다.

create table public.content_refunds (
  id uuid primary key default gen_random_uuid(),
  entitlement_id uuid not null unique references public.entitlements(id),
  order_item_id uuid not null unique references public.order_items(id),
  user_id uuid not null references public.profiles(id),
  work_id uuid not null references public.works(id),
  chapter_id uuid not null references public.chapters(id),
  -- 블라인드된 작품은 독자가 읽지 못하므로 지갑에 보여 줄 제목을 남긴다.
  work_title text not null,
  chapter_title text,
  chapter_number integer not null,
  tokens bigint not null check (tokens > 0),
  author_id uuid references public.profiles(id),
  author_reclaimed bigint not null default 0 check (author_reclaimed >= 0),
  author_shortfall bigint not null default 0 check (author_shortfall >= 0),
  refunded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index content_refunds_user_idx on public.content_refunds(user_id, created_at desc);

alter table public.content_refunds enable row level security;
create policy content_refunds_select_own on public.content_refunds
  for select using (auth.uid() = user_id);
create policy oauth_browser_only on public.content_refunds
  as restrictive for all to authenticated
  using ((select auth.jwt() ->> 'client_id') is null)
  with check ((select auth.jwt() ->> 'client_id') is null);
revoke all on public.content_refunds from public, anon, authenticated;
-- 작가 회수액과 관리자 ID는 독자에게 주지 않는다.
grant select (id, user_id, work_title, chapter_title, chapter_number, tokens, created_at)
  on public.content_refunds to authenticated;
grant select, insert on public.content_refunds to service_role;

create function public.list_blinded_refund_groups()
returns table(
  work_id uuid, chapter_id uuid, work_title text, chapter_title text, chapter_number integer,
  blind_scope text, blind_reason text, buyers bigint, tokens bigint, author_credit bigint
)
language sql stable set search_path = public as $$
  select w.id, c.id, w.title, c.title, (c.order_index + 1)::integer, p.blind_scope,
    case when p.blind_scope = 'work' then w.admin_blind_reason else c.admin_blind_reason end,
    count(*), sum(p.price)::bigint, coalesce(sum(i.author_amount), 0)::bigint
  from list_blinded_chapter_purchases() p
    join order_items i on i.id = p.order_item_id
    join works w on w.id = p.work_id
    join chapters c on c.id = p.chapter_id
  group by w.id, c.id, p.blind_scope
  order by min(p.paid_at), c.id;
$$;
revoke all on function public.list_blinded_refund_groups() from public, anon, authenticated;
grant execute on function public.list_blinded_refund_groups() to service_role;

-- 한 번에 p_limit명까지 처리하고 남은 수를 돌려준다. 소장권을 잠그고 다시 확인하므로 겹쳐 실행해도
-- 한 사람에게 한 번만 환불된다.
create function public.refund_blinded_chapter(p_admin_id uuid, p_chapter_id uuid, p_limit integer default 200)
returns jsonb
language plpgsql set search_path = public as $$
declare
  v_title record;
  v_ids uuid[];
  r record;
  v_balance bigint;
  v_due bigint;
  v_take bigint;
  v_count integer := 0;
  v_tokens bigint := 0;
  v_reclaimed bigint := 0;
  v_shortfall bigint := 0;
begin
  if p_admin_id is null or p_limit is null or p_limit < 1 then raise exception 'invalid_arguments'; end if;
  -- 실행 중에 블라인드가 풀리지 않게 잡아 둔다.
  select w.title as work_title, c.title as chapter_title, (c.order_index + 1)::integer as chapter_number,
      (w.admin_blinded or c.admin_blinded) as blinded
    into v_title
    from chapters c join works w on w.id = c.work_id
   where c.id = p_chapter_id for share of c, w;
  if not found or not v_title.blinded then raise exception 'chapter_not_blinded'; end if;

  select array_agg(t.entitlement_id) into v_ids from (
    select p.entitlement_id from list_blinded_chapter_purchases(null, p_chapter_id) p
     order by p.paid_at, p.entitlement_id limit p_limit) t;

  -- 구매자와 작가 지갑을 pay_purchase_order와 같은 순서(ID)로 잠가 교착을 막는다.
  perform 1 from wallets where id in (
    select e.user_id from entitlements e where e.id = any(v_ids)
    union
    select i.author_id from entitlements e join order_items i on i.id = e.order_item_id where e.id = any(v_ids)
  ) order by id for update;

  for r in
    select e.id as entitlement_id, e.user_id, e.work_id, i.id as item_id, i.price, i.author_id, i.author_amount
      from entitlements e join order_items i on i.id = e.order_item_id
     where e.id = any(v_ids) and e.revoked_at is null
     order by e.id for update of e
  loop
    v_due := case when r.author_id is null then 0 else coalesce(r.author_amount, 0) end;
    v_take := 0;
    if v_due > 0 then
      select balance into v_balance from wallets where id = r.author_id;
      v_take := least(coalesce(v_balance, 0), v_due);
    end if;

    update entitlements set revoked_at = now() where id = r.entitlement_id;
    insert into content_refunds(entitlement_id, order_item_id, user_id, work_id, chapter_id, work_title,
        chapter_title, chapter_number, tokens, author_id, author_reclaimed, author_shortfall, refunded_by)
      values (r.entitlement_id, r.item_id, r.user_id, r.work_id, p_chapter_id, v_title.work_title,
        v_title.chapter_title, v_title.chapter_number, r.price, r.author_id, v_take, v_due - v_take, p_admin_id);
    perform apply_wallet_delta(r.user_id, r.price, 'CONTENT_REFUND', r.item_id::text, '블라인드 회차 환불');
    if v_take > 0 then
      perform apply_wallet_delta(r.author_id, -v_take, 'CONTENT_SALE', r.item_id::text || ':refund', '블라인드 회차 환불 차감');
    end if;

    v_count := v_count + 1;
    v_tokens := v_tokens + r.price;
    v_reclaimed := v_reclaimed + v_take;
    v_shortfall := v_shortfall + v_due - v_take;
  end loop;

  return jsonb_build_object('refunded', v_count, 'tokens', v_tokens,
    'authorReclaimed', v_reclaimed, 'authorShortfall', v_shortfall,
    'remaining', (select count(*) from list_blinded_chapter_purchases(null, p_chapter_id)));
end;
$$;
revoke all on function public.refund_blinded_chapter(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.refund_blinded_chapter(uuid, uuid, integer) to service_role;

notify pgrst, 'reload schema';
commit;

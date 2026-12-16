begin;

-- 31-01 (HUB-06, D-10·D-12·D-13): 작가 정산·수익 화면의 회차별·KST 일자별 크레딧 집계.
--
-- 작가는 RLS(order_items_read_own: 구매자 본인)상 독자의 주문을 읽을 수 없으므로 이 definer RPC가
-- 본인 몫만 집계해 준다. 계약:
--   * 0039 D-17: 본문 첫 문장에서 OAuth bearer(JWT client_id)를 42501로 거절한다.
--   * 원장 주도: 호출자 본인 지갑(wallet_id = auth.uid())의 CONTENT_SALE 원장 행이 기준 집합이다.
--     필터 없는 조회의 totalCredit = 범위 [p_start_at, p_end_at) 원장 sum(delta) (순합계, 음수 가능).
--     0017 이전 판매는 CONTENT_SALE 원장이 없어 자연히 빠진다(D-12).
--   * 양수 원장 행은 order_items(order_id = reference_id, author_id = auth.uid(),
--     author_amount not null, orders.status = 'PAID')로 회차·KST 일자별로 나눈다. 원장 delta와 그 주문
--     author_amount 합의 차이, 그리고 이어지는 주문이 없는 행은 미귀속(unattributed)으로 남긴다.
--   * 음수 원장 행(향후 Phase 34 환불)은 회차에 귀속하지 않고 `환불 차감` 일자 그룹(refundDays)이다.
--   * 작품 필터(p_work_id)는 귀속된 양수 행에만 적용한다. 미귀속·환불 차감은 필터 없는 조회에만 있다.
--   * 반환은 집계뿐이다: 구매자 ID, 주문 ID, 개별 paid_at·원장 created_at, 원화는 내보내지 않는다.
--     distinctBuyers는 귀속 주문의 count(distinct orders.user_id) 정수 하나다.
--   * 빈 auth.uid(), null·역전 범위, 본인 소유가 아닌(없는·삭제된·타인) 작품은 데이터 없이 거절한다.
--   * 새 테이블 없음. anon/PUBLIC EXECUTE 회수, authenticated만 허용.

create or replace function public.author_settlement_breakdown(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_work_id uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid;
  v_rate integer;
  v_result jsonb;
begin
  perform public.mcp_reject_oauth_caller(); -- 0039 D-17: OAuth bearer -> 42501
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_start_at is null or p_end_at is null or p_start_at >= p_end_at then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  if p_work_id is not null and not exists (
    select 1 from public.works w
     where w.id = p_work_id and w.owner_id = v_uid and w.deleted_at is null
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_rate := public.settlement_author_rate_bps();

  with sale as (
    select l.id,
           l.delta,
           (l.created_at at time zone 'Asia/Seoul')::date as day,
           case when l.reference_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                then l.reference_id::uuid end as order_id
      from public.ledger_entries l
     where l.wallet_id = v_uid
       and l.reference_type = 'CONTENT_SALE'
       and l.created_at >= p_start_at
       and l.created_at < p_end_at
       and l.delta <> 0
  ),
  pos as (select * from sale where delta > 0),
  neg as (select * from sale where delta < 0),
  -- Every attributable order item of a positive sale row (all works: residuals need the full sum).
  item_all as (
    select p.id as ledger_id, p.day, i.work_id, i.chapter_id, i.price, i.author_amount, o.user_id as buyer
      from pos p
      join public.orders o on o.id = p.order_id and o.status = 'PAID'
      join public.order_items i on i.order_id = o.id
                               and i.author_id = v_uid
                               and i.author_amount is not null
  ),
  item as (
    select * from item_all where p_work_id is null or work_id = p_work_id
  ),
  residual as (
    select p.day, p.delta - coalesce(sum(a.author_amount), 0) as amount
      from pos p
      left join item_all a on a.ledger_id = p.id
     where p_work_id is null
     group by p.id, p.day, p.delta
  ),
  unattributed as (
    select day, sum(amount)::bigint as credit from residual group by day having sum(amount) <> 0
  ),
  refund as (
    select day, sum(delta)::bigint as credit from neg where p_work_id is null group by day
  ),
  chapter_rows as (
    select it.work_id,
           it.chapter_id,
           count(*)::bigint as cnt,
           sum(it.author_amount)::bigint as credit,
           (array_agg(it.price order by it.day desc, it.ledger_id desc))[1]::bigint as price
      from item it
     group by it.work_id, it.chapter_id
  ),
  day_chapter_rows as (
    select it.day, it.work_id, it.chapter_id,
           count(*)::bigint as cnt,
           sum(it.price)::bigint as paid,
           sum(it.author_amount)::bigint as credit
      from item it
     group by it.day, it.work_id, it.chapter_id
  ),
  day_rows as (
    select day, sum(credit)::bigint as credit from (
      select day, author_amount::bigint as credit from item
      union all select day, credit from unattributed
      union all select day, credit from refund
    ) d group by day
  )
  select jsonb_build_object(
    'rateBps', v_rate,
    'permanentCount', (select count(*) from item),
    'permanentCredit', (select coalesce(sum(author_amount), 0)::bigint from item),
    'unattributedCredit', (select coalesce(sum(credit), 0)::bigint from unattributed),
    'refundCredit', (select coalesce(sum(credit), 0)::bigint from refund),
    'totalCredit', (select coalesce(sum(credit), 0)::bigint from day_rows),
    'distinctBuyers', (select count(distinct buyer) from item),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'credit', d.credit) order by d.day)
        from day_rows d), '[]'::jsonb),
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object(
               'workId', c.work_id,
               'workTitle', w.title,
               'chapterId', c.chapter_id,
               'chapterNumber', ch.order_index + 1,
               'chapterTitle', ch.title,
               'price', c.price,
               'count', c.cnt,
               'credit', c.credit)
             order by c.credit desc, w.title, ch.order_index, c.chapter_id)
        from chapter_rows c
        join public.works w on w.id = c.work_id
        left join public.chapters ch on ch.id = c.chapter_id), '[]'::jsonb),
    'dayChapters', coalesce((
      select jsonb_agg(jsonb_build_object(
               'day', to_char(dc.day, 'YYYY-MM-DD'),
               'workId', dc.work_id,
               'workTitle', w.title,
               'chapterId', dc.chapter_id,
               'chapterNumber', ch.order_index + 1,
               'chapterTitle', ch.title,
               'count', dc.cnt,
               'paidTokens', dc.paid,
               'credit', dc.credit)
             order by dc.day desc, dc.credit desc, w.title, ch.order_index, dc.chapter_id)
        from day_chapter_rows dc
        join public.works w on w.id = dc.work_id
        left join public.chapters ch on ch.id = dc.chapter_id), '[]'::jsonb),
    'unattributedDays', coalesce((
      select jsonb_agg(jsonb_build_object('day', to_char(u.day, 'YYYY-MM-DD'), 'credit', u.credit) order by u.day desc)
        from unattributed u), '[]'::jsonb),
    'refundDays', coalesce((
      select jsonb_agg(jsonb_build_object('day', to_char(r.day, 'YYYY-MM-DD'), 'credit', r.credit) order by r.day desc)
        from refund r), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.author_settlement_breakdown(timestamptz, timestamptz, uuid) from public, anon, authenticated, service_role;
grant execute on function public.author_settlement_breakdown(timestamptz, timestamptz, uuid) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Customers: one row per phone number, built from the orders, for Admin > Customers.
-- security_invoker: the view runs as the signed-in person, so the existing staff-only row level security on orders decides who sees it.
create view public.customer_summary with (security_invoker = true) as
select
  o.cafe_id,
  public.norm_phone(o.guest_phone) as phone,
  (array_agg(o.guest_name order by o.placed_at desc) filter (where o.guest_name is not null))[1] as name,
  count(*)::int as orders,
  coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0) as spent,
  min(o.placed_at) as first_order,
  max(o.placed_at) as last_order
from public.orders o
where o.guest_phone is not null
group by o.cafe_id, public.norm_phone(o.guest_phone);

revoke all on public.customer_summary from public, anon;
grant select on public.customer_summary to authenticated;

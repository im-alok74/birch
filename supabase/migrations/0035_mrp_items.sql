-- "MRP" items (for example Diet Coke): the menu has no printed price, the staff enter the MRP of the bottle in hand.
-- The price must be set before the order can be confirmed, its KOT printed, or its payment taken, so a drink is never served at Rs 0.
--   * items.price_on_request marks the dish. Its price (and its sizes' prices) are stored as 0.
--   * an order line for it is born with price_pending = true; staff fix the price with set_mrp_price().
--   * a database trigger refuses to confirm / serve / print / mark paid an order that still has a pending line, whichever screen asks.

alter table public.items add column price_on_request boolean not null default false;
alter table public.order_items add column price_pending boolean not null default false;

create function public.flag_mrp_line() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.unit_price = 0 and new.item_id is not null
     and exists (select 1 from public.items i where i.id = new.item_id and i.price_on_request) then
    new.price_pending := true;
  end if;
  return new;
end $$;
revoke execute on function public.flag_mrp_line() from public, anon, authenticated;
create trigger flag_mrp_line before insert on public.order_items
  for each row execute function public.flag_mrp_line();

-- A staff-typed order is confirmed on insert (before its lines exist). If a line turns out to need an MRP, send it back to New.
create function public.hold_mrp_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.price_pending then
    update public.orders set status = 'received', confirmed_at = null
     where id = new.order_id and status = 'preparing' and kot_printed_at is null;
  end if;
  return new;
end $$;
revoke execute on function public.hold_mrp_order() from public, anon, authenticated;
create trigger hold_mrp_order after insert on public.order_items
  for each row execute function public.hold_mrp_order();

create function public.refuse_unpriced_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if ((new.status in ('preparing', 'ready', 'served') and new.status is distinct from old.status)
      or (new.payment_status = 'paid' and old.payment_status is distinct from 'paid')
      or (new.kot_printed_at is not null and old.kot_printed_at is null))
     and exists (select 1 from public.order_items where order_id = new.id and price_pending) then
    raise exception 'Enter the MRP of the drink first. The order cannot be confirmed, printed or paid until it has a price.';
  end if;
  return new;
end $$;
revoke execute on function public.refuse_unpriced_order() from public, anon, authenticated;
create trigger refuse_unpriced_order before update on public.orders
  for each row execute function public.refuse_unpriced_order();

-- Staff: set the MRP of one pending line and recompute the order's totals (same GST rule as place_order; the delivery charge stays as quoted).
create function public.set_mrp_price(p_line uuid, p_price numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare l record; o record; v_tax jsonb; pct numeric; sub numeric; tax_amt numeric; tot numeric;
begin
  select order_id into l from public.order_items where id = p_line;
  if not found then raise exception 'Item not found'; end if;
  select * into o from public.orders where id = l.order_id for update;
  if (select public.staff_role(o.cafe_id)) is null then raise exception 'Not allowed'; end if;
  if o.status = 'cancelled' then raise exception 'This order is cancelled'; end if;
  if p_price is null or p_price <= 0 or p_price > 100000 then raise exception 'Enter the MRP in rupees'; end if;
  update public.order_items set unit_price = round(p_price, 2), price_pending = false where id = p_line and price_pending;
  if not found then raise exception 'This item already has a price'; end if;

  select coalesce(sum((unit_price + coalesce((select sum((a ->> 'price')::numeric) from jsonb_array_elements(addons) a), 0)) * qty), 0)
    into sub from public.order_items where order_id = o.id;
  select value into v_tax from public.settings where cafe_id = o.cafe_id and key = 'tax';
  v_tax := coalesce(v_tax, '{}'); pct := coalesce((v_tax ->> 'gst_percent')::numeric, 0);
  if coalesce((v_tax ->> 'inclusive')::boolean, false) then
    tax_amt := round(sub - sub / (1 + pct / 100), 2); tot := sub;
  else
    tax_amt := round(sub * pct / 100, 2); tot := sub + tax_amt;
  end if;
  update public.orders set subtotal = sub, tax = tax_amt, total = tot + o.delivery_charge - o.discount where id = o.id;
end $$;
revoke execute on function public.set_mrp_price(uuid, numeric) from public, anon;
grant execute on function public.set_mrp_price(uuid, numeric) to authenticated;

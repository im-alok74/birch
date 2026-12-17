-- Counter bills: Card as a payment mode, and Petpooja-style round off (the bill total goes to the nearest rupee).
--
-- Round off is kept as its own amount on the order (round_off, between -0.99 and +0.99), so the checks on a counter bill still
-- hold: subtotal - discount + GST + round off = total. GST is worked out before the round off, as on the printed bill.
-- The counter only offers these once this update is in the database (it asks pos_features()), so the app can be deployed first.

alter table public.orders add column round_off numeric(4,2) not null default 0 check (round_off > -1 and round_off < 1);

-- What the counter may use. A device on an older database gets no answer and keeps to cash, UPI and exact totals.
create function public.pos_features() returns jsonb
language sql stable security definer set search_path = '' as $$ select jsonb_build_object('card', true, 'round_off', true) $$;
revoke execute on function public.pos_features() from public, anon;
grant execute on function public.pos_features() to authenticated;

-- The bill sync from 0040 stays as it is, under a new name, and this one goes in front of it.
alter function public.pos_sync_bill(jsonb) rename to pos_sync_bill_v40;
revoke execute on function public.pos_sync_bill_v40(jsonb) from public, anon, authenticated;

create function public.pos_sync_bill(p_bill jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_pay text := p_bill ->> 'pay';
  v_round numeric := round(coalesce((p_bill ->> 'round_off')::numeric, 0), 2);
  v_inner jsonb := p_bill;
  r jsonb; v_id uuid; v_total numeric;
begin
  if v_round <= -1 or v_round >= 1 then raise exception 'Bad round off'; end if;
  if v_pay = 'card' then v_inner := jsonb_set(v_inner, '{pay}', '"cash"'); end if; -- the older checks know cash; fixed below
  if v_round <> 0 then
    -- The older checks add up the bill without the round off; the split's UPI part carries it.
    v_inner := jsonb_set(v_inner, '{total}', to_jsonb((p_bill ->> 'total')::numeric - v_round));
    if v_pay = 'split' then v_inner := jsonb_set(v_inner, '{upi_amount}', to_jsonb(coalesce((p_bill ->> 'upi_amount')::numeric, 0) - v_round)); end if;
  end if;

  r := public.pos_sync_bill_v40(v_inner);
  if coalesce((r ->> 'duplicate')::boolean, false) then return r; end if;
  v_id := (r ->> 'id')::uuid;

  update public.orders set round_off = v_round, total = total + v_round where id = v_id returning total into v_total;
  update public.orders set
    paid_cash = case v_pay when 'cash' then v_total when 'split' then coalesce((p_bill ->> 'cash_amount')::numeric, 0) else 0 end,
    paid_upi = case v_pay when 'upi' then v_total when 'split' then coalesce((p_bill ->> 'upi_amount')::numeric, 0) else 0 end,
    paid_card = case v_pay when 'card' then v_total else 0 end,
    note = case when v_pay = 'card' then replace(note, 'paid by cash', 'paid by card') else note end
  where id = v_id and v_pay <> 'later';
  return r;
end $$;
revoke execute on function public.pos_sync_bill(jsonb) from public, anon;
grant execute on function public.pos_sync_bill(jsonb) to authenticated;

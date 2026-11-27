-- Counter billing (POS) that works without internet.
-- A counter bill is made and printed on the device, even offline, and sent here later. The bill has already been handed to
-- the guest, so it is stored exactly as printed (prices, GST, bill number); the server only checks that it is well formed
-- and that the totals add up. Sending the same bill twice is harmless: the device's key makes it idempotent.
--
-- Bill numbers: each counter prints its own series (A-000123). The tax invoice number stored here is
-- BR/<financial year>/<counter bill number>, so it never clashes with the online series BR/26-27/000001.
-- ACCOUNTANT: confirm that separate invoice series per counter is acceptable for your GST filing.

create function public.pos_sync_bill(p_bill jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_cafe uuid; v_role text;
  v_key text := p_bill ->> 'key';
  v_bill_no text := p_bill ->> 'bill_no';
  v_type text := p_bill ->> 'order_type';
  v_pay text := p_bill ->> 'pay';
  v_placed timestamptz;
  v_lines jsonb := p_bill -> 'lines';
  line jsonb; addon jsonb;
  v_sub numeric := 0; v_tax numeric; v_total numeric; qty int; unit numeric; asum numeric;
  v_inv text; fin text; ist timestamp; v_oid uuid; ono int; ex record; v_renumbered boolean := false;
begin
  select cafe_id, role into v_cafe, v_role from public.staff_roles where user_id = v_uid limit 1;
  if v_cafe is null then raise exception 'Only signed-in staff can send counter bills'; end if;

  if v_key is null or length(v_key) not between 8 and 80 then raise exception 'Missing bill key'; end if;
  if v_bill_no is null or v_bill_no !~ '^[A-Z]-[0-9]{6,9}$' then raise exception 'Bad bill number'; end if;
  if v_type not in ('dine_in', 'takeaway') then raise exception 'Bad order type'; end if;
  if v_pay not in ('cash', 'upi') then raise exception 'Bad payment mode'; end if;
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) not between 1 and 60 then
    raise exception 'The bill has no items';
  end if;
  if length(coalesce(p_bill ->> 'table', '')) > 20 or length(coalesce(p_bill ->> 'name', '')) > 60 then
    raise exception 'Something on the bill is too long';
  end if;

  v_placed := (p_bill ->> 'placed_at')::timestamptz;
  -- A device clock can be wrong: keep the time within a believable window, else use the server's time.
  if v_placed is null or v_placed > now() + interval '10 minutes' or v_placed < now() - interval '60 days' then v_placed := now(); end if;

  perform pg_advisory_xact_lock(hashtext(v_cafe::text));
  select id, order_no, total, invoice_no into ex from public.orders where cafe_id = v_cafe and idempotency_key = v_key;
  if found then
    return jsonb_build_object('id', ex.id, 'order_no', ex.order_no, 'invoice_no', ex.invoice_no, 'duplicate', true);
  end if;

  for line in select * from jsonb_array_elements(v_lines) loop
    qty := (line ->> 'qty')::int; unit := (line ->> 'unit_price')::numeric; asum := 0;
    if qty is null or qty not between 1 and 99 then raise exception 'Bad quantity'; end if;
    if unit is null or unit < 0 or unit > 100000 then raise exception 'Bad price'; end if;
    if coalesce(line ->> 'name', '') = '' or length(line ->> 'name') > 120 then raise exception 'Bad item name'; end if;
    for addon in select * from jsonb_array_elements(coalesce(line -> 'addons', '[]')) loop
      asum := asum + (addon ->> 'price')::numeric;
    end loop;
    v_sub := v_sub + (unit + asum) * qty;
  end loop;
  v_sub := round(v_sub, 2);
  v_tax := (p_bill ->> 'tax')::numeric; v_total := (p_bill ->> 'total')::numeric;
  if v_tax is null or v_tax < 0 or v_total is null then raise exception 'Bad totals'; end if;
  if abs(v_sub - (p_bill ->> 'subtotal')::numeric) > 0.01 then raise exception 'Bill subtotal does not match its items'; end if;
  -- Exclusive GST adds tax to the subtotal; inclusive GST keeps the total equal to the subtotal.
  if abs(v_total - (v_sub + v_tax)) > 0.01 and abs(v_total - v_sub) > 0.01 then raise exception 'Bill total does not add up'; end if;

  ist := v_placed at time zone 'Asia/Kolkata';
  fin := case when extract(month from ist) >= 4
              then lpad((extract(year from ist)::int % 100)::text, 2, '0') || '-' || lpad(((extract(year from ist)::int + 1) % 100)::text, 2, '0')
              else lpad(((extract(year from ist)::int - 1) % 100)::text, 2, '0') || '-' || lpad((extract(year from ist)::int % 100)::text, 2, '0') end;
  v_inv := 'BR/' || fin || '/' || v_bill_no;

  select coalesce(max(order_no), 0) + 1 into ono from public.orders
   where cafe_id = v_cafe and (placed_at at time zone 'Asia/Kolkata')::date = ist::date;

  begin
    insert into public.orders (cafe_id, order_no, order_type, payment_method, payment_status, status, guest_name, note, table_hint,
                               subtotal, tax, total, idempotency_key, invoice_no, placed_at, confirmed_at, kot_printed_at)
    values (v_cafe, ono, v_type, 'counter', 'paid', 'preparing', nullif(trim(p_bill ->> 'name'), ''),
            'Counter bill ' || v_bill_no || ', paid by ' || v_pay, nullif(trim(p_bill ->> 'table'), ''),
            v_sub, v_tax, v_total, v_key, v_inv, v_placed, v_placed, v_placed)
    returning id into v_oid;
  exception when unique_violation then
    -- Two counters were given the same letter, or a device lost its counter. The sale is never dropped: it is stored under a
    -- suffixed number and flagged, so the owner can see and fix it.
    v_inv := v_inv || '-DUP' || substr(replace(v_key, '-', ''), 1, 4);
    v_renumbered := true;
    insert into public.orders (cafe_id, order_no, order_type, payment_method, payment_status, status, guest_name, note, table_hint,
                               subtotal, tax, total, idempotency_key, invoice_no, placed_at, confirmed_at, kot_printed_at)
    values (v_cafe, ono, v_type, 'counter', 'paid', 'preparing', nullif(trim(p_bill ->> 'name'), ''),
            'Counter bill ' || v_bill_no || ' (duplicate number, check), paid by ' || v_pay, nullif(trim(p_bill ->> 'table'), ''),
            v_sub, v_tax, v_total, v_key, v_inv, v_placed, v_placed, v_placed)
    returning id into v_oid;
  end;

  -- The bill is already printed and handed over, so a size switched off since (the device menu can be stale) must not block it.
  perform set_config('birch.pos_sync', 'on', true);
  insert into public.order_items (order_id, item_id, name, variant_name, unit_price, qty, addons)
  select v_oid, nullif(l ->> 'item_id', '')::uuid, l ->> 'name', nullif(l ->> 'variant_name', ''), (l ->> 'unit_price')::numeric,
         (l ->> 'qty')::int, coalesce(l -> 'addons', '[]')
  from jsonb_array_elements(v_lines) l;

  -- The log_status trigger writes the 'served' event itself.
  update public.orders set status = 'served' where id = v_oid;

  return jsonb_build_object('id', v_oid, 'order_no', ono, 'invoice_no', v_inv, 'duplicate', false, 'renumbered', v_renumbered);
end $$;

revoke execute on function public.pos_sync_bill(jsonb) from public, anon;
grant execute on function public.pos_sync_bill(jsonb) to authenticated;

-- Sizes switched off in the kitchen still block guest orders, but not a counter bill that is already printed.
create or replace function public.refuse_unavailable_variant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('birch.pos_sync', true), '') = 'on' then return new; end if;
  if new.variant_name is not null and exists (
    select 1 from public.item_variants v where v.item_id = new.item_id and v.name = new.variant_name and not v.available
  ) then
    raise exception '% (%) is currently not available', new.name, new.variant_name;
  end if;
  return new;
end $$;

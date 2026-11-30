-- Counter options: pay later, split payment, who made the bill, and a manager PIN for big discounts.
-- The PIN never leaves the database: it is stored hashed in a staff-only setting, and the counter asks verify_manager_pin().
create or replace function public.has_manager_pin() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_cafe uuid;
begin
  select cafe_id into v_cafe from public.staff_roles where user_id = (select auth.uid()) limit 1;
  if v_cafe is null then return false; end if;
  return exists (select 1 from public.settings where cafe_id = v_cafe and key = 'private_counter_pin' and coalesce(value ->> 'hash', '') <> '');
end $$;

create or replace function public.set_manager_pin(p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cafe uuid; v_role text;
begin
  select cafe_id, role into v_cafe, v_role from public.staff_roles where user_id = (select auth.uid()) limit 1;
  if v_cafe is null or v_role not in ('owner', 'manager') then raise exception 'Only the owner or a manager can set the PIN'; end if;
  if coalesce(p_pin, '') = '' then
    delete from public.settings where cafe_id = v_cafe and key = 'private_counter_pin';
    return;
  end if;
  if p_pin !~ '^[0-9]{4,8}$' then raise exception 'The PIN must be 4 to 8 digits'; end if;
  insert into public.settings (cafe_id, key, value) values (v_cafe, 'private_counter_pin', jsonb_build_object('hash', extensions.crypt(p_pin, extensions.gen_salt('bf')), 'fails', 0))
  on conflict (cafe_id, key) do update set value = excluded.value;
end $$;

create or replace function public.verify_manager_pin(p_pin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_cafe uuid; v jsonb; ok boolean; fails int;
begin
  select cafe_id into v_cafe from public.staff_roles where user_id = (select auth.uid()) limit 1;
  if v_cafe is null then raise exception 'Only signed-in staff can do that'; end if;
  select value into v from public.settings where cafe_id = v_cafe and key = 'private_counter_pin' for update;
  if v is null or coalesce(v ->> 'hash', '') = '' then return false; end if;
  if (v ->> 'until') is not null and (v ->> 'until')::timestamptz > now() then raise exception 'Too many wrong tries. Please wait a few minutes.'; end if;
  ok := extensions.crypt(coalesce(p_pin, ''), v ->> 'hash') = v ->> 'hash';
  fails := case when ok then 0 else coalesce((v ->> 'fails')::int, 0) + 1 end;
  update public.settings set value = jsonb_build_object('hash', v ->> 'hash', 'fails', case when fails >= 5 then 0 else fails end,
      'until', case when fails >= 5 then to_jsonb((now() + interval '5 minutes')::text) else null end)
   where cafe_id = v_cafe and key = 'private_counter_pin';
  return ok;
end $$;

revoke execute on function public.has_manager_pin() from public, anon;
revoke execute on function public.set_manager_pin(text) from public, anon;
revoke execute on function public.verify_manager_pin(text) from public, anon;
grant execute on function public.has_manager_pin() to authenticated;
grant execute on function public.set_manager_pin(text) to authenticated;
grant execute on function public.verify_manager_pin(text) to authenticated;

create or replace function public.pos_sync_bill(p_bill jsonb) returns jsonb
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
  v_disc numeric := coalesce((p_bill ->> 'discount')::numeric, 0); v_note text;
  v_cash numeric := coalesce((p_bill ->> 'cash_amount')::numeric, 0); v_upi numeric := coalesce((p_bill ->> 'upi_amount')::numeric, 0);
  v_paystat text := case when (p_bill ->> 'pay') = 'later' then 'unpaid' else 'paid' end;
  v_inv text; fin text; ist timestamp; v_oid uuid; ono int; ex record; v_renumbered boolean := false;
begin
  select cafe_id, role into v_cafe, v_role from public.staff_roles where user_id = v_uid limit 1;
  if v_cafe is null then raise exception 'Only signed-in staff can send counter bills'; end if;

  if v_key is null or length(v_key) not between 8 and 80 then raise exception 'Missing bill key'; end if;
  if v_bill_no is null or v_bill_no !~ '^[A-Z]-[0-9]{6,9}$' then raise exception 'Bad bill number'; end if;
  if v_type not in ('dine_in', 'takeaway') then raise exception 'Bad order type'; end if;
  if v_pay not in ('cash', 'upi', 'split', 'later') then raise exception 'Bad payment mode'; end if;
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
  if v_disc < 0 or v_disc > v_sub then raise exception 'Bad discount'; end if;
  -- Exclusive GST adds tax to the subtotal; inclusive GST keeps the total equal to the subtotal.
  -- GST is worked out after the discount: exclusive GST adds the tax to (subtotal - discount); inclusive GST keeps the total equal to it.
  if abs(v_total - (v_sub - v_disc + v_tax)) > 0.01 and abs(v_total - (v_sub - v_disc)) > 0.01 then raise exception 'Bill total does not add up'; end if;
  -- A split bill must be paid in full between cash and UPI.
  if v_pay = 'split' and (v_cash < 0 or v_upi < 0 or abs(v_cash + v_upi - v_total) > 0.01) then raise exception 'Cash and UPI do not add up to the total'; end if;
  v_note := 'Counter bill ' || v_bill_no
    || case v_pay when 'split' then ', paid cash Rs ' || v_cash || ' and UPI Rs ' || v_upi when 'later' then ', PAY LATER (not paid yet)' else ', paid by ' || v_pay end
    || case when nullif(trim(p_bill ->> 'cashier'), '') is not null then '. Billed by ' || trim(p_bill ->> 'cashier') else '' end
    || case when nullif(trim(p_bill ->> 'note'), '') is not null then '. Kitchen note: ' || trim(p_bill ->> 'note') else '' end
    || case when nullif(trim(p_bill ->> 'edits'), '') is not null then '. Changed at the counter: ' || trim(p_bill ->> 'edits') else '' end;

  ist := v_placed at time zone 'Asia/Kolkata';
  fin := case when extract(month from ist) >= 4
              then lpad((extract(year from ist)::int % 100)::text, 2, '0') || '-' || lpad(((extract(year from ist)::int + 1) % 100)::text, 2, '0')
              else lpad(((extract(year from ist)::int - 1) % 100)::text, 2, '0') || '-' || lpad((extract(year from ist)::int % 100)::text, 2, '0') end;
  -- A bill left to pay later gets its tax invoice number when it is paid (the usual numbering takes over then).
  v_inv := case when v_pay = 'later' then null else 'BR/' || fin || '/' || v_bill_no end;

  select coalesce(max(order_no), 0) + 1 into ono from public.orders
   where cafe_id = v_cafe and (placed_at at time zone 'Asia/Kolkata')::date = ist::date;

  begin
    insert into public.orders (cafe_id, order_no, order_type, payment_method, payment_status, status, guest_name, note, table_hint,
                               subtotal, discount, tax, total, idempotency_key, invoice_no, placed_at, confirmed_at, kot_printed_at)
    values (v_cafe, ono, v_type, 'counter', v_paystat, 'preparing', nullif(trim(p_bill ->> 'name'), ''),
            left(v_note, 600), nullif(trim(p_bill ->> 'table'), ''),
            v_sub, v_disc, v_tax, v_total, v_key, v_inv, v_placed, v_placed, v_placed)
    returning id into v_oid;
  exception when unique_violation then
    -- Two counters were given the same letter, or a device lost its counter. The sale is never dropped: it is stored under a
    -- suffixed number and flagged, so the owner can see and fix it.
    v_inv := coalesce(v_inv, 'BR/' || fin || '/' || v_bill_no) || '-DUP' || substr(replace(v_key, '-', ''), 1, 4);
    v_renumbered := true;
    insert into public.orders (cafe_id, order_no, order_type, payment_method, payment_status, status, guest_name, note, table_hint,
                               subtotal, discount, tax, total, idempotency_key, invoice_no, placed_at, confirmed_at, kot_printed_at)
    values (v_cafe, ono, v_type, 'counter', v_paystat, 'preparing', nullif(trim(p_bill ->> 'name'), ''),
            left('(duplicate number, check) ' || v_note, 600), nullif(trim(p_bill ->> 'table'), ''),
            v_sub, v_disc, v_tax, v_total, v_key, v_inv, v_placed, v_placed, v_placed)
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

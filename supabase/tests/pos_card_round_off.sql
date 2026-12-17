-- Counter bills with Card and a round off (0043): the round off is its own amount, and the money adds up to the rounded total.
\set ON_ERROR_STOP 1
create function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; end $$;
create function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'FAIL expected "%", got "%"', msg, sqlerrm; end if; return; end;
  raise exception 'FAIL expected an error "%": %', msg, q;
end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d4', 'round-counter@test') on conflict do nothing;
insert into public.staff_roles (user_id, cafe_id, role) select '00000000-0000-0000-0000-0000000000d4', id, 'kitchen' from public.cafes limit 1 on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d4', false);

select pg_temp.eq(public.pos_features() ->> 'card', 'true', 'counter is told card works');

-- Rs 206.85 rounds up to Rs 207, paid part cash, part UPI.
select public.pos_sync_bill(jsonb_build_object('key', 'round-0001', 'bill_no', 'C-000001', 'order_type', 'dine_in', 'table', '4', 'pay', 'split',
  'cash_amount', 100, 'upi_amount', 107, 'placed_at', now()::text, 'subtotal', 197, 'discount', 0, 'tax', 9.85, 'round_off', 0.15, 'total', 207,
  'lines', jsonb_build_array(jsonb_build_object('name', 'Thali', 'unit_price', 197, 'qty', 1))));
select pg_temp.eq((select total::text || ' ' || round_off::text || ' ' || paid_cash::text || ' ' || paid_upi::text from public.orders where idempotency_key = 'round-0001'),
  '207.00 0.15 100.00 107.00', 'rounded split bill');

-- Rs 220.50 by card, rounded to Rs 221.
select public.pos_sync_bill(jsonb_build_object('key', 'round-0002', 'bill_no', 'C-000002', 'order_type', 'takeaway', 'pay', 'card',
  'placed_at', now()::text, 'subtotal', 210, 'tax', 10.5, 'round_off', 0.5, 'total', 221,
  'lines', jsonb_build_array(jsonb_build_object('name', 'Biryani', 'unit_price', 210, 'qty', 1))));
select pg_temp.eq((select total::text || ' ' || paid_card::text || ' ' || paid_cash::text || ' ' || (note like '%paid by card%')::text from public.orders where idempotency_key = 'round-0002'),
  '221.00 221.00 0.00 true', 'card bill');

-- Sent twice: stored once, still rounded.
select public.pos_sync_bill(jsonb_build_object('key', 'round-0002', 'bill_no', 'C-000002', 'order_type', 'takeaway', 'pay', 'card',
  'placed_at', now()::text, 'subtotal', 210, 'tax', 10.5, 'round_off', 0.5, 'total', 221,
  'lines', jsonb_build_array(jsonb_build_object('name', 'Biryani', 'unit_price', 210, 'qty', 1))));
select pg_temp.eq((select count(*)::text || ' ' || max(total)::text from public.orders where idempotency_key = 'round-0002'), '1 221.00', 'no duplicate');

select pg_temp.fails($q$select public.pos_sync_bill('{"key":"round-0003","bill_no":"C-000003","order_type":"takeaway","pay":"cash","subtotal":100,"tax":0,"round_off":1.5,"total":101.5,"lines":[{"name":"Tea","unit_price":100,"qty":1}]}')$q$, 'Bad round off');
select pg_temp.fails($q$select public.pos_sync_bill('{"key":"round-0004","bill_no":"C-000004","order_type":"takeaway","pay":"cash","subtotal":100,"tax":0,"round_off":0.4,"total":101,"lines":[{"name":"Tea","unit_price":100,"qty":1}]}')$q$, 'does not add up');
reset role;
\echo POS CARD AND ROUND OFF TESTS PASSED

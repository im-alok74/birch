-- Billing checks: hotel front desk, restaurant settlement, counter sync, day close, quotations.
-- Run with scripts/db-test.sh (plain Postgres 16). Every check raises an error when a figure is wrong.
\set ON_ERROR_STOP 1
create function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; end $$;
create function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'FAIL expected "%", got "%"', msg, sqlerrm; end if; return; end;
  raise exception 'FAIL expected an error "%": %', msg, q;
end $$;

select pg_temp.eq(public.gstin_ok('10AAOCB1451F1Z7'), true, 'Birch GSTIN valid');
select pg_temp.eq(public.gstin_ok('10AAOCB1451F1Z8'), false, 'wrong check character');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'manager@test'), ('00000000-0000-0000-0000-0000000000b2', 'kitchen@test');
insert into public.staff_roles (user_id, cafe_id, role) select '00000000-0000-0000-0000-0000000000a1', id, 'manager' from public.cafes limit 1;
insert into public.staff_roles (user_id, cafe_id, role) select '00000000-0000-0000-0000-0000000000b2', id, 'kitchen' from public.cafes limit 1;
select pg_temp.eq((select count(*) from public.hotel_rooms), 15::bigint, 'rooms seeded from the room count');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '101'), 'guest_name', 'Ravi Kumar',
  'company_name', 'Acme Pvt Ltd', 'company_gstin', '10aaocb1451f1z7')) as stay \gset
reset role;
update public.hotel_stays set check_in_at = now() - interval '2 days' where id = :'stay';
insert into public.orders (cafe_id, order_no, order_type, payment_method, payment_status, status, subtotal, tax, total, idempotency_key)
select id, 900, 'dine_in', 'counter', 'unpaid', 'served', 400, 20, 420, 'test-room' from public.cafes limit 1 returning id as room_order \gset
insert into public.orders (cafe_id, order_no, order_type, payment_method, payment_status, status, subtotal, tax, total, idempotency_key)
select id, 901, 'takeaway', 'counter', 'unpaid', 'served', 1000, 50, 1050, 'test-split' from public.cafes limit 1 returning id as split_order \gset
set role authenticated;

select public.add_folio_charge(:'stay', 'Laundry', 3, 50, 18, '999712');
select public.add_folio_payment(:'stay', 'upi', 2000, 'advance');
select public.settle_order(:'room_order', p_stay => :'stay');
select pg_temp.fails(format('select public.settle_order(%L, 500, 500, 0)', :'split_order'), 'must add up');
select public.settle_order(:'split_order', 500, 550, 0, null, 'Acme Pvt Ltd', '10AAOCB1451F1Z7', 'Patna');
select pg_temp.eq((select paid_room from public.orders where id = :'room_order'), 420.00, 'bill sent to room');
select pg_temp.eq((select paid_cash + paid_upi from public.orders where id = :'split_order'), 1050.00, 'split settled');
select pg_temp.eq((select buyer_gstin from public.orders where id = :'split_order'), '10AAOCB1451F1Z7', 'company GSTIN on the bill');

-- 2 nights x 2,500 at 5% + laundry 150 at 18% + restaurant 420 = 5,000 + 250 + 150 + 27 + 420.
select pg_temp.eq((public.stay_bill(:'stay') ->> 'total')::numeric, 5847.00, 'stay total');
select pg_temp.fails(format('select public.check_out_guest(%L)', :'stay'), 'balance due Rs 3847.00');
select public.check_out_guest(:'stay', jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 3847)));
select pg_temp.eq((select invoice_no from public.hotel_stays where id = :'stay'), 'BH/' || public.fin_year(now()) || '/000001', 'hotel invoice number');
select pg_temp.eq((select tax from public.folio_charges where stay_id = :'stay' and kind = 'room'), 250.00, 'room GST at 5%');

-- Room slab: above Rs 7,500 a night is 18%; the price after discount decides.
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '102'), 'guest_name', 'Big Spender', 'rate', 9000)) as stay2 \gset
select pg_temp.eq((public.stay_bill(:'stay2') ->> 'room_gst_percent')::numeric, 18::numeric, '18% above 7,500');
select public.update_stay(:'stay2', jsonb_build_object('rate', 9000, 'discount', 2000));
select pg_temp.eq((public.stay_bill(:'stay2') ->> 'room_gst_percent')::numeric, 5::numeric, '5% after discount to 7,000');
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '102'), 'guest_name', 'Someone')), 'already has a guest');
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '103'), 'guest_name', 'Xavier', 'company_name', 'Y', 'company_gstin', '10AAOCB1451F1Z8')), 'GSTIN is not valid');

-- Counter bill made offline: split payment and company details are stored; a bad GSTIN never blocks a printed bill.
select public.pos_sync_bill(jsonb_build_object('key', 'posbill-0001', 'bill_no', 'A-000001', 'order_type', 'takeaway', 'pay', 'split', 'cash_amount', 100, 'upi_amount', 110,
  'placed_at', now()::text, 'subtotal', 200, 'discount', 0, 'tax', 10, 'total', 210, 'buyer_name', 'Acme Pvt Ltd', 'buyer_gstin', '10AAOCB1451F1Z7',
  'lines', jsonb_build_array(jsonb_build_object('name', 'Paneer', 'unit_price', 200, 'qty', 1))));
select pg_temp.eq((select paid_cash::text || '/' || paid_upi::text || '/' || buyer_gstin from public.orders where idempotency_key = 'posbill-0001'), '100.00/110.00/10AAOCB1451F1Z7', 'counter split');
select public.pos_sync_bill(jsonb_build_object('key', 'posbill-0002', 'bill_no', 'A-000002', 'order_type', 'dine_in', 'pay', 'later', 'table', '5',
  'placed_at', now()::text, 'subtotal', 100, 'tax', 5, 'total', 105, 'buyer_name', 'X Co', 'buyer_gstin', 'BADGSTIN',
  'lines', jsonb_build_array(jsonb_build_object('name', 'Tea', 'unit_price', 100, 'qty', 1))));
select pg_temp.eq((select buyer_gstin is null and payment_status = 'unpaid' and settled_at is null from public.orders where idempotency_key = 'posbill-0002'), true, 'pay later, bad GSTIN dropped');

-- Day close: restaurant cash 500 + 100, hotel cash 3,847.
select pg_temp.eq((public.day_report((now() at time zone 'Asia/Kolkata')::date) ->> 'expected_cash')::numeric, 4447.00, 'expected cash');
select public.close_day((now() at time zone 'Asia/Kolkata')::date, 4400, 'test');
select pg_temp.eq((select counted_cash from public.day_closings), 4400.00, 'day closed');

-- Quotation: the same figures as src/lib/gst.test.ts.
select public.save_quotation(jsonb_build_object('client_name', 'Sunita Devi', 'lines', jsonb_build_array(
  jsonb_build_object('description', 'Banquet hall rent', 'qty', 1, 'rate', 25000, 'gst_percent', 18),
  jsonb_build_object('description', 'Veg buffet', 'qty', 250, 'rate', 450, 'discount_pct', 10, 'gst_percent', 5),
  jsonb_build_object('description', 'Room', 'qty', 4, 'rate', 2500, 'gst_percent', 5))));
select pg_temp.eq((select number || ' ' || total::text || ' ' || tax::text from public.quotations), 'BIRCH/QT/' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '/001 146312.50 10062.50', 'quotation');

-- The manager edits rooms straight in the table (RLS), as the Rooms and rates page does.
insert into public.hotel_rooms (cafe_id, number, kind, rate) select cafe_id, '201', 'Suite', 6000 from public.staff_roles where user_id = auth.uid();
update public.hotel_rooms set rate = 2800 where number = '115';
select pg_temp.eq((select count(*) from public.hotel_rooms), 16::bigint, 'manager adds a room');

-- The kitchen settles bills but cannot open the front desk, the stays or the day close.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq((select count(*) from public.occupied_rooms()), 1::bigint, 'kitchen sees occupied rooms');
select pg_temp.eq((select count(*) from public.hotel_stays), 0::bigint, 'kitchen cannot read stays');
select pg_temp.fails(format('select public.add_folio_payment(%L, %L, 100)', :'stay2', 'cash'), 'Only the owner or a manager');
select pg_temp.fails('select public.day_report(current_date)', 'Only the owner or a manager');
reset role;
set role anon;
select pg_temp.fails(format('select public.settle_order(%L)', :'split_order'), 'permission denied');
reset role;
\echo BILLING TESTS PASSED

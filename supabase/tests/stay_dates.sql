-- Front desk: back-dated stays and invoices, and changing the room rate. Runs after billing.sql on the same database
-- (room 101 was checked out there, room 102 still has a guest who came in "now").
\set ON_ERROR_STOP 1
create function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; end $$;
create function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'FAIL expected "%", got "%"', msg, sqlerrm; end if; return; end;
  raise exception 'FAIL expected an error "%": %', msg, q;
end $$;
create function pg_temp.at(days int, hhmm text) returns timestamptz language sql as $$
  select (((now() at time zone 'Asia/Kolkata')::date - days)::text || ' ' || hhmm || '+05:30')::timestamptz $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);

-- A guest who stayed in room 102 five to three days ago, entered today. Room 102 has another guest in it now.
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '102'), 'guest_name', 'Past Guest',
  'check_in_at', pg_temp.at(5, '14:00'), 'out_at', pg_temp.at(3, '11:00'))) as past \gset
select pg_temp.eq((public.stay_bill(:'past') ->> 'nights')::int, 2, 'past stay: nights to the day the guest left');
select pg_temp.eq((public.stay_bill(:'past') ->> 'total')::numeric, 5250.00, 'past stay: 2 x 2,500 + 5%');

-- The rate changes after the room and price were chosen; the GST slab follows the new price.
select public.set_stay_rate(:'past', 8000);
select pg_temp.eq((public.stay_bill(:'past') ->> 'room_gst_percent')::numeric, 18::numeric, '18% at 8,000 a night');
select public.set_stay_rate(:'past', 3000);
select pg_temp.eq((public.stay_bill(:'past') ->> 'total')::numeric, 6300.00, 'past stay: 2 x 3,000 + 5%');
select pg_temp.fails(format('select public.set_stay_rate(%L, -5)', :'past'), 'Enter the price per night');

-- No two stays of one room at the same time; dates must make sense and stay inside the back-dating limit.
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '102'), 'guest_name', 'Clash',
  'check_in_at', pg_temp.at(4, '12:00'), 'out_at', pg_temp.at(2, '10:00'))), 'had another guest then: Past Guest');
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '103'), 'guest_name', 'Too Old',
  'check_in_at', pg_temp.at(42, '12:00'), 'out_at', pg_temp.at(40, '10:00'))), 'at most 30 days back');
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '103'), 'guest_name', 'Backwards',
  'check_in_at', pg_temp.at(2, '12:00'), 'out_at', pg_temp.at(3, '10:00'))), 'must be after the check-in');
select pg_temp.fails(format('select public.check_in_guest(%L::jsonb)', jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '103'), 'guest_name', 'Future',
  'check_in_at', now() + interval '1 day')), 'check-in time is in the future');
select pg_temp.fails(format('select public.set_stay_times(%L, %L, null)', :'past', pg_temp.at(5, '14:00')), 'Another guest is in this room now');

-- A past stay does not hold the room: room 104 can take a guest now while last week's stay there is still being billed.
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '104'), 'guest_name', 'Earlier Guest',
  'check_in_at', pg_temp.at(8, '13:00'), 'out_at', pg_temp.at(6, '10:30'))) as past2 \gset
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '104'), 'guest_name', 'Guest Now')) as now104 \gset

-- A guest who came in last night and is still here: nights count from the real check-in.
select public.check_in_guest(jsonb_build_object('room_id', (select id from public.hotel_rooms where number = '105'), 'guest_name', 'Late Entry',
  'check_in_at', pg_temp.at(1, '22:00'))) as inhouse \gset
select pg_temp.eq((public.stay_bill(:'inhouse') ->> 'nights')::int, 1, 'in-house guest from last night: 1 night');
-- The guest actually left this morning; the desk enters that time.
select public.set_stay_times(:'inhouse', pg_temp.at(1, '22:00'), pg_temp.at(0, '00:05'));
select pg_temp.eq((select out_at is not null from public.hotel_stays where id = :'inhouse'), true, 'left time saved');

-- Check the past guest out: the invoice is dated on the day they left, in that day's financial-year series.
select public.check_out_guest(:'past', jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 6300)));
select pg_temp.eq((select checked_out_at from public.hotel_stays where id = :'past'), pg_temp.at(3, '11:00'), 'invoice dated when the guest left');
select pg_temp.eq((select invoice_no like 'BH/' || public.fin_year(pg_temp.at(3, '11:00')) || '/%' from public.hotel_stays where id = :'past'), true, 'number from that day''s series');
select pg_temp.eq((select count(distinct invoice_no) = count(invoice_no) from public.hotel_stays), true, 'no duplicate invoice numbers');
select pg_temp.eq((select qty::int || ' x ' || rate::text || ' tax ' || tax::text from public.folio_charges where stay_id = :'past' and kind = 'room'), '2 x 3000.00 tax 300.00', 'room line on the invoice');
select pg_temp.eq(((public.day_report((pg_temp.at(3, '11:00') at time zone 'Asia/Kolkata')::date) -> 'hotel_sales') ->> 'invoices')::int, 1, 'sale counted on the day the guest left');
select pg_temp.fails(format('select public.set_stay_rate(%L, 2000)', :'past'), 'already checked out');

-- The kitchen's "send to room" list shows guests in the rooms now, not past stays.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select pg_temp.eq((select string_agg(room || ' ' || guest, ', ' order by room) from public.occupied_rooms()), '102 Big Spender, 104 Guest Now', 'occupied rooms now');
select pg_temp.fails(format('select public.set_stay_rate(%L, 2000)', :'now104'), 'Only the owner or a manager');
reset role;
\echo STAY DATES AND RATE TESTS PASSED

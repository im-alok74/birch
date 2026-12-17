-- Kitchen tickets (KOT) from the counter's floor view: stored once per key, read by every staff role, marked ready by the kitchen.
\set ON_ERROR_STOP 1
create function pg_temp.eq(got anyelement, want anyelement, what text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if; end $$;
create function pg_temp.fails(q text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(msg in sqlerrm) = 0 then raise exception 'FAIL expected "%", got "%"', msg, sqlerrm; end if; return; end;
  raise exception 'FAIL expected an error "%": %', msg, q;
end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c3', 'kot-kitchen@test') on conflict do nothing;
insert into public.staff_roles (user_id, cafe_id, role) select '00000000-0000-0000-0000-0000000000c3', id, 'kitchen' from public.cafes limit 1 on conflict do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', false);
select pg_temp.eq(jsonb_array_length(public.push_kitchen_tickets(jsonb_build_array(
  jsonb_build_object('key', 'kot-test-0001', 'kot_no', 1, 'counter', 'A', 'table_no', '7', 'round', 1, 'placed_at', now(),
    'lines', jsonb_build_array(jsonb_build_object('name', 'Paneer Tikka', 'qty', 2, 'addons', '[]'::jsonb))),
  jsonb_build_object('key', 'kot-test-0002', 'kot_no', 2, 'counter', 'A', 'table_no', '7', 'round', 2, 'placed_at', now() + interval '2 days',
    'lines', jsonb_build_array(jsonb_build_object('name', 'Butter Naan', 'qty', 4)))))), 2, 'two tickets stored');
-- The same ticket sent again (the counter lost the answer) is not stored twice.
select public.push_kitchen_tickets(jsonb_build_array(jsonb_build_object('key', 'kot-test-0001', 'kot_no', 1, 'counter', 'A', 'table_no', '7',
  'placed_at', now(), 'lines', jsonb_build_array(jsonb_build_object('name', 'Paneer Tikka', 'qty', 2)))));
select pg_temp.eq((select count(*) from public.kitchen_tickets), 2::bigint, 'kitchen reads its tickets, no duplicate');
select pg_temp.eq((select placed_at < now() + interval '1 minute' from public.kitchen_tickets where key = 'kot-test-0002'), true, 'future device clock replaced');
select pg_temp.fails($q$select public.push_kitchen_tickets('[{"key":"kot-test-0003","kot_no":3,"counter":"A","lines":[]}]')$q$, 'no dishes');
select pg_temp.fails($q$select public.push_kitchen_tickets('[{"key":"kot-test-0004","kot_no":3,"counter":"A","lines":[{"name":"Tea","qty":0}]}]')$q$, 'Bad quantity');
select public.set_kitchen_ticket_ready('kot-test-0001', true);
select pg_temp.eq((select ready_at is not null from public.kitchen_tickets where key = 'kot-test-0001'), true, 'marked ready');
select pg_temp.fails($q$insert into public.kitchen_tickets (cafe_id, key, kot_no, counter, lines, placed_at) select id, 'direct-0001', 1, 'A', '[]', now() from public.cafes$q$, 'permission denied');
reset role;
set role anon;
select pg_temp.fails('select public.push_kitchen_tickets(''[]'')', 'permission denied');
reset role;
\echo KITCHEN TICKET TESTS PASSED

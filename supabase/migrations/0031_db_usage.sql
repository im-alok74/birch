-- Storage meter for the admin "Data and backup" page: how full the free 500 MB database is.
create or replace function public.db_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_roles where user_id = (select auth.uid()) and role in ('owner', 'manager')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'bytes', pg_database_size(current_database()),
    'orders', (select count(*) from orders),
    'room_bookings', (select count(*) from room_bookings),
    'banquet_enquiries', (select count(*) from banquet_enquiries),
    'audit_log', (select count(*) from audit_log)
  );
end $$;

revoke all on function public.db_usage() from public, anon;
grant execute on function public.db_usage() to authenticated;

-- Quotations from the admin panel: rooms, banquet hall, food packages, anything priced line by line with GST.
--   Numbers run per calendar year: BIRCH/QT/2026/001, the series already used on paper.
--   The database prices every quotation itself (same rule as src/lib/gst.ts): each line is qty x rate less its discount,
--   rounded to the paisa; GST is worked out per rate on the total of the lines at that rate. CGST and SGST are half each.
--   The bank details, terms and validity printed on a quotation are in the staff-only setting 'private_billing'.

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes on delete cascade,
  number text not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  client_name text not null check (length(client_name) between 2 and 100),
  client_company text check (length(client_company) <= 100),
  client_gstin text check (client_gstin is null or public.gstin_ok(client_gstin)),
  client_phone text check (length(client_phone) <= 16),
  client_email text check (length(client_email) <= 120),
  client_address text check (length(client_address) <= 200),
  subject text check (length(subject) <= 120),          -- "Wedding reception, 250 guests"
  event_date date,
  valid_until date,
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null,
  taxable numeric(12,2) not null,
  tax numeric(12,2) not null,
  total numeric(12,2) not null,
  tax_breakup jsonb not null default '[]',                -- [{gst_percent, taxable, tax}]
  notes text check (length(notes) <= 1000),
  terms text check (length(terms) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cafe_id, number)
);
create index on public.quotations (cafe_id, created_at desc);
create trigger touch before update on public.quotations for each row execute function public.touch_updated_at();
create trigger audit after insert or update or delete on public.quotations for each row execute function public.audit_trigger();
alter table public.quotations enable row level security;
create policy staff_read on public.quotations for select to authenticated using ((select public.staff_role(cafe_id)) in ('owner', 'manager'));

-- Default bank details and terms. The owner fills them in under Admin, Billing, Company and bank.
insert into public.settings (cafe_id, key, value)
select id, 'private_billing', jsonb_build_object(
  'bank_name', '', 'account_name', 'Birch Multibiz Private Limited', 'account_no', '', 'ifsc', '', 'branch', '', 'upi_id', '',
  'quote_valid_days', 15,
  'quote_terms', E'50% advance to confirm the booking, balance before the event.\nGST as applicable at the time of the event.\nRates are valid until the date shown on this quotation.\nCancellation: the advance is adjusted against a new date if informed 7 days before.',
  'invoice_note', 'Thank you for staying with Birch.')
from public.cafes
on conflict (cafe_id, key) do nothing;

-- Price a list of quotation lines. Returns the cleaned lines and the totals. Raises on anything out of range.
create function public.price_quote_lines(p_lines jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare l jsonb; out_lines jsonb := '[]'; qty numeric; rate numeric; disc numeric; pct numeric; amt numeric; gross numeric;
  sub numeric := 0; dsum numeric := 0; brk jsonb := '[]'; r record; tax numeric := 0; taxable numeric := 0;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 40 then raise exception 'Add between 1 and 40 lines'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    qty := (l ->> 'qty')::numeric; rate := (l ->> 'rate')::numeric; disc := coalesce((l ->> 'discount_pct')::numeric, 0); pct := coalesce((l ->> 'gst_percent')::numeric, 0);
    if length(trim(coalesce(l ->> 'description', ''))) < 1 or length(l ->> 'description') > 160 then raise exception 'Each line needs a description (up to 160 letters)'; end if;
    if qty is null or qty <= 0 or qty > 100000 then raise exception 'Check the quantity on "%"', l ->> 'description'; end if;
    if rate is null or rate < 0 or rate > 10000000 then raise exception 'Check the rate on "%"', l ->> 'description'; end if;
    if disc < 0 or disc > 100 then raise exception 'The discount on "%" must be 0 to 100 percent', l ->> 'description'; end if;
    if pct not in (0, 5, 18, 40) then raise exception 'GST on "%" must be 0, 5, 18 or 40 percent', l ->> 'description'; end if;
    if coalesce(l ->> 'sac', '') <> '' and (l ->> 'sac') !~ '^[0-9]{4,8}$' then raise exception 'The SAC/HSN code on "%" must be 4 to 8 digits', l ->> 'description'; end if;
    gross := round(qty * rate, 2);
    amt := round(qty * rate * (100 - disc) / 100, 2);
    sub := sub + gross; dsum := dsum + (gross - amt);
    out_lines := out_lines || jsonb_build_object('description', trim(l ->> 'description'), 'sac', nullif(trim(coalesce(l ->> 'sac', '')), ''),
      'qty', qty, 'unit', left(nullif(trim(coalesce(l ->> 'unit', '')), ''), 20), 'rate', rate, 'discount_pct', disc, 'gst_percent', pct, 'amount', amt);
  end loop;
  for r in select (e ->> 'gst_percent')::numeric as p, sum((e ->> 'amount')::numeric) as t from jsonb_array_elements(out_lines) e group by 1 order by 1 loop
    brk := brk || jsonb_build_object('gst_percent', r.p, 'taxable', r.t, 'tax', round(r.t * r.p / 100, 2));
    tax := tax + round(r.t * r.p / 100, 2); taxable := taxable + r.t;
  end loop;
  return jsonb_build_object('lines', out_lines, 'subtotal', sub, 'discount', dsum, 'taxable', taxable, 'tax', tax, 'total', taxable + tax, 'tax_breakup', brk);
end $$;

-- Create (p ->> 'id' empty) or update a quotation. Returns its id and number.
create function public.save_quotation(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c uuid; q jsonb; qid uuid := nullif(p ->> 'id', '')::uuid; k int; yr text := to_char(now() at time zone 'Asia/Kolkata', 'YYYY'); num text;
  g text := nullif(upper(trim(coalesce(p ->> 'client_gstin', ''))), ''); valid date := nullif(p ->> 'valid_until', '')::date;
begin
  select cafe_id into c from public.staff_roles where user_id = (select auth.uid()) and role in ('owner', 'manager') limit 1;
  if c is null then raise exception 'Only the owner or a manager can make quotations'; end if;
  if length(trim(coalesce(p ->> 'client_name', ''))) < 2 then raise exception 'Enter the client''s name'; end if;
  if g is not null and not public.gstin_ok(g) then raise exception 'That GSTIN is not valid. Check it on the client''s GST certificate.'; end if;
  if g is not null and nullif(trim(coalesce(p ->> 'client_company', '')), '') is null then raise exception 'Enter the company name that goes with the GSTIN'; end if;
  q := public.price_quote_lines(p -> 'lines');
  if valid is null then
    valid := (now() at time zone 'Asia/Kolkata')::date + coalesce((select (value ->> 'quote_valid_days')::int from public.settings where cafe_id = c and key = 'private_billing'), 15);
  end if;
  if qid is null then
    insert into public.invoice_counters (cafe_id, fy, last) values (c, 'QT-' || yr, 1)
      on conflict (cafe_id, fy) do update set last = public.invoice_counters.last + 1 returning last into k;
    num := 'BIRCH/QT/' || yr || '/' || lpad(k::text, 3, '0');
    insert into public.quotations (cafe_id, number, client_name, client_company, client_gstin, client_phone, client_email, client_address, subject, event_date, valid_until,
                                   lines, subtotal, discount, taxable, tax, total, tax_breakup, notes, terms)
    values (c, num, trim(p ->> 'client_name'), nullif(trim(coalesce(p ->> 'client_company', '')), ''), g, nullif(trim(coalesce(p ->> 'client_phone', '')), ''),
            nullif(trim(coalesce(p ->> 'client_email', '')), ''), nullif(trim(coalesce(p ->> 'client_address', '')), ''), nullif(trim(coalesce(p ->> 'subject', '')), ''),
            nullif(p ->> 'event_date', '')::date, valid, q -> 'lines', (q ->> 'subtotal')::numeric, (q ->> 'discount')::numeric, (q ->> 'taxable')::numeric,
            (q ->> 'tax')::numeric, (q ->> 'total')::numeric, q -> 'tax_breakup', nullif(trim(coalesce(p ->> 'notes', '')), ''), nullif(trim(coalesce(p ->> 'terms', '')), ''))
    returning id into qid;
  else
    update public.quotations set client_name = trim(p ->> 'client_name'), client_company = nullif(trim(coalesce(p ->> 'client_company', '')), ''), client_gstin = g,
      client_phone = nullif(trim(coalesce(p ->> 'client_phone', '')), ''), client_email = nullif(trim(coalesce(p ->> 'client_email', '')), ''),
      client_address = nullif(trim(coalesce(p ->> 'client_address', '')), ''), subject = nullif(trim(coalesce(p ->> 'subject', '')), ''),
      event_date = nullif(p ->> 'event_date', '')::date, valid_until = valid, lines = q -> 'lines', subtotal = (q ->> 'subtotal')::numeric,
      discount = (q ->> 'discount')::numeric, taxable = (q ->> 'taxable')::numeric, tax = (q ->> 'tax')::numeric, total = (q ->> 'total')::numeric,
      tax_breakup = q -> 'tax_breakup', notes = nullif(trim(coalesce(p ->> 'notes', '')), ''), terms = nullif(trim(coalesce(p ->> 'terms', '')), '')
    where id = qid and cafe_id = c returning number into num;
    if num is null then raise exception 'Quotation not found'; end if;
  end if;
  select number into num from public.quotations where id = qid;
  return jsonb_build_object('id', qid, 'number', num);
end $$;

create function public.set_quotation_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare q record;
begin
  select * into q from public.quotations where id = p_id for update;
  if not found then raise exception 'Quotation not found'; end if;
  if coalesce((select public.staff_role(q.cafe_id)), '') not in ('owner', 'manager') then raise exception 'Not allowed'; end if;
  if p_status not in ('draft', 'sent', 'accepted', 'declined') then raise exception 'Unknown status'; end if;
  update public.quotations set status = p_status where id = p_id;
end $$;

revoke execute on function public.price_quote_lines(jsonb), public.save_quotation(jsonb), public.set_quotation_status(uuid, text) from public, anon;
grant execute on function public.price_quote_lines(jsonb), public.save_quotation(jsonb), public.set_quotation_status(uuid, text) to authenticated;

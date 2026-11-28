-- The kitchen screens ask "what changed last?" every few seconds: this keeps that question instant as orders pile up.
create index if not exists orders_updated_at_idx on public.orders (updated_at desc);

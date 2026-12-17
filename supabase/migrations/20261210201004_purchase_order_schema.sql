create type public.purchase_order_status as enum ('draft', 'ordered', 'partly_received', 'received', 'cancelled');

create table public.purchase_orders (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  number integer generated always as identity unique,
  supplier_id uuid not null references public.suppliers (id),
  status public.purchase_order_status not null default 'draft',
  expected_on date,
  notes varchar(500),
  created_by uuid not null references public.employees (id),
  ordered_at timestamptz(3),
  closed_at timestamptz(3)
);

create index purchase_orders_updated_at_index on public.purchase_orders (updated_at);
create index purchase_orders_supplier_id_index on public.purchase_orders (supplier_id);
create index purchase_orders_created_by_index on public.purchase_orders (created_by);
create index purchase_orders_status_index on public.purchase_orders (status);

create table public.purchase_order_lines (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  purchase_order_id uuid not null references public.purchase_orders (id),
  position integer not null check (position >= 1),
  product_id uuid references public.products (id),
  consumable_id uuid references public.consumables (id),
  qty numeric(10, 3) not null check (qty > 0),
  unit_cost integer not null check (unit_cost >= 0),
  unique (purchase_order_id, position),
  check ((product_id is null) <> (consumable_id is null))
);

create index purchase_order_lines_updated_at_index on public.purchase_order_lines (updated_at);
create index purchase_order_lines_product_id_index on public.purchase_order_lines (product_id);
create index purchase_order_lines_consumable_id_index on public.purchase_order_lines (consumable_id);

create table public.purchase_receipts (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  purchase_order_id uuid not null references public.purchase_orders (id),
  received_by uuid not null references public.employees (id),
  notes varchar(500)
);

create index purchase_receipts_updated_at_index on public.purchase_receipts (updated_at);
create index purchase_receipts_purchase_order_id_index on public.purchase_receipts (purchase_order_id);
create index purchase_receipts_received_by_index on public.purchase_receipts (received_by);

create table public.purchase_receipt_lines (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  purchase_receipt_id uuid not null references public.purchase_receipts (id),
  purchase_order_line_id uuid not null references public.purchase_order_lines (id),
  qty numeric(10, 3) not null check (qty > 0),
  unit_cost integer not null check (unit_cost >= 0)
);

create index purchase_receipt_lines_updated_at_index on public.purchase_receipt_lines (updated_at);
create index purchase_receipt_lines_purchase_receipt_id_index on public.purchase_receipt_lines (purchase_receipt_id);
create index purchase_receipt_lines_purchase_order_line_id_index on public.purchase_receipt_lines (purchase_order_line_id);

create trigger touch_updated_at before update on public.purchase_orders for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.purchase_order_lines for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.purchase_receipts for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.purchase_receipt_lines for each row execute function app.touch_updated_at();

alter table public.purchase_orders enable row level security;
revoke all on public.purchase_orders from anon, authenticated;
grant select on public.purchase_orders to authenticated;
create policy purchase_orders_select on public.purchase_orders
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.purchase_order_lines enable row level security;
revoke all on public.purchase_order_lines from anon, authenticated;
grant select on public.purchase_order_lines to authenticated;
create policy purchase_order_lines_select on public.purchase_order_lines
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.purchase_receipts enable row level security;
revoke all on public.purchase_receipts from anon, authenticated;
grant select on public.purchase_receipts to authenticated;
create policy purchase_receipts_select on public.purchase_receipts
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.purchase_receipt_lines enable row level security;
revoke all on public.purchase_receipt_lines from anon, authenticated;
grant select on public.purchase_receipt_lines to authenticated;
create policy purchase_receipt_lines_select on public.purchase_receipt_lines
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

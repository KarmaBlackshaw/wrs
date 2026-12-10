create table public.deliveries (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  trip_id uuid not null references public.trips (id),
  customer_id uuid not null references public.customers (id),
  amount integer not null,
  payment_type public.payment_type not null,
  voided_at timestamptz(3)
);

create index deliveries_updated_at_index on public.deliveries (updated_at);
create index deliveries_customer_id_created_at_index on public.deliveries (customer_id, created_at);
create index deliveries_trip_id_customer_id_index on public.deliveries (trip_id, customer_id);

create table public.delivery_lines (
  delivery_id uuid not null references public.deliveries (id) on delete cascade,
  product_id uuid not null references public.products (id),
  qty integer not null,
  unit_price integer not null,
  empties_collected integer not null default 0,
  primary key (delivery_id, product_id)
);

create index delivery_lines_product_id_index on public.delivery_lines (product_id);

create table public.walk_in_sales (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  drawer_session_id uuid not null references public.drawer_sessions (id),
  customer_id uuid references public.customers (id),
  amount integer not null,
  payment_type public.payment_type not null,
  voided_at timestamptz(3)
);

create index walk_in_sales_updated_at_index on public.walk_in_sales (updated_at);
create index walk_in_sales_drawer_session_id_index on public.walk_in_sales (drawer_session_id);
create index walk_in_sales_customer_id_index on public.walk_in_sales (customer_id);

create table public.walk_in_sale_lines (
  sale_id uuid not null references public.walk_in_sales (id),
  product_id uuid not null references public.products (id),
  qty integer not null,
  unit_price integer not null,
  borrowed integer not null default 0,
  returned integer not null default 0,
  primary key (sale_id, product_id)
);

create index walk_in_sale_lines_product_id_index on public.walk_in_sale_lines (product_id);

create table public.payments (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  customer_id uuid not null references public.customers (id),
  amount integer not null,
  collected_by uuid not null references public.employees (id),
  source public.cash_source not null,
  trip_id uuid references public.trips (id),
  drawer_session_id uuid references public.drawer_sessions (id),
  method public.payment_method not null default 'cash',
  voided_at timestamptz(3)
);

create index payments_updated_at_index on public.payments (updated_at);
create index payments_customer_id_index on public.payments (customer_id);
create index payments_collected_by_index on public.payments (collected_by);
create index payments_trip_id_index on public.payments (trip_id);
create index payments_drawer_session_id_index on public.payments (drawer_session_id);

create table public.deposit_entries (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  customer_id uuid not null references public.customers (id),
  container_type varchar(16) not null references public.container_types (code),
  qty integer not null,
  amount integer not null,
  kind public.deposit_entry_kind not null,
  created_by uuid not null references public.employees (id),
  method public.payment_method,
  trip_id uuid references public.trips (id),
  drawer_session_id uuid references public.drawer_sessions (id),
  ref_type varchar(32),
  ref_id uuid
);

create index deposit_entries_updated_at_index on public.deposit_entries (updated_at);
create index deposit_entries_customer_id_index on public.deposit_entries (customer_id);
create index deposit_entries_container_type_index on public.deposit_entries (container_type);
create index deposit_entries_created_by_index on public.deposit_entries (created_by);
create index deposit_entries_trip_id_index on public.deposit_entries (trip_id);
create index deposit_entries_drawer_session_id_index on public.deposit_entries (drawer_session_id);
create index deposit_entries_ref_type_ref_id_index on public.deposit_entries (ref_type, ref_id);

create table public.container_movements (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  type public.container_movement_type not null,
  container_type varchar(16) not null references public.container_types (code),
  qty integer not null,
  "full" boolean not null,
  from_location public.container_location not null,
  to_location public.container_location not null,
  rider_id uuid references public.employees (id),
  customer_id uuid references public.customers (id),
  reason varchar(255),
  ref_type varchar(32),
  ref_id uuid,
  created_by uuid not null references public.employees (id)
);

create index container_movements_updated_at_index on public.container_movements (updated_at);
create index container_movements_container_type_index on public.container_movements (container_type);
create index container_movements_rider_id_index on public.container_movements (rider_id);
create index container_movements_customer_id_index on public.container_movements (customer_id);
create index container_movements_created_by_index on public.container_movements (created_by);
create index container_movements_ref_type_ref_id_index on public.container_movements (ref_type, ref_id);

create table public.container_counts (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  date date not null,
  container_type varchar(16) not null references public.container_types (code),
  "full" integer not null,
  empty integer not null,
  expected_full integer not null,
  expected_empty integer not null,
  created_by uuid not null references public.employees (id),
  constraint container_counts_date_container_type_unique unique (date, container_type)
);

create index container_counts_updated_at_index on public.container_counts (updated_at);
create index container_counts_container_type_index on public.container_counts (container_type);
create index container_counts_created_by_index on public.container_counts (created_by);

create table public.shortages (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  employee_id uuid not null references public.employees (id),
  source public.cash_source not null,
  ref_id uuid not null,
  cash integer not null default 0,
  containers integer not null default 0,
  excluded_run_id uuid,
  exclusion_reason varchar(255),
  deducted_run_id uuid,
  dismissed_at timestamptz(3),
  dismiss_reason varchar(255),
  dismissed_by uuid references public.employees (id)
);

create index shortages_updated_at_index on public.shortages (updated_at);
create index shortages_employee_id_index on public.shortages (employee_id);
create index shortages_excluded_run_id_index on public.shortages (excluded_run_id);
create index shortages_deducted_run_id_index on public.shortages (deducted_run_id);
create index shortages_dismissed_by_index on public.shortages (dismissed_by);

create table public.consumables (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(255) not null,
  unit varchar(16) not null,
  kind public.consumable_kind not null,
  reorder_level numeric(10, 3) not null default 0,
  interval_liters integer,
  interval_days integer
);

create index consumables_updated_at_index on public.consumables (updated_at);

create table public.product_usages (
  product_id uuid not null references public.products (id),
  consumable_id uuid not null references public.consumables (id),
  qty_per_unit numeric(10, 3) not null,
  primary key (product_id, consumable_id)
);

create index product_usages_consumable_id_index on public.product_usages (consumable_id);

create table public.stock_entries (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  consumable_id uuid not null references public.consumables (id),
  qty numeric(10, 3) not null,
  reason varchar(255),
  ref_id uuid,
  created_by uuid not null references public.employees (id),
  kind public.stock_entry_kind not null,
  ref_type varchar(32)
);

create index stock_entries_updated_at_index on public.stock_entries (updated_at);
create index stock_entries_consumable_id_index on public.stock_entries (consumable_id);
create index stock_entries_created_by_index on public.stock_entries (created_by);

create table public.meter_readings (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  liters integer not null check (liters >= 0),
  at timestamptz(3) not null,
  logged_by uuid not null references public.employees (id)
);

create index meter_readings_updated_at_index on public.meter_readings (updated_at);
create index meter_readings_logged_by_index on public.meter_readings (logged_by);

create table public.maintenance_logs (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  consumable_id uuid not null references public.consumables (id),
  at timestamptz(3) not null,
  meter_liters integer not null check (meter_liters >= 0),
  logged_by uuid not null references public.employees (id)
);

create index maintenance_logs_updated_at_index on public.maintenance_logs (updated_at);
create index maintenance_logs_consumable_id_index on public.maintenance_logs (consumable_id);
create index maintenance_logs_logged_by_index on public.maintenance_logs (logged_by);

create table public.water_readings (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  tds numeric(8, 2) not null,
  ph numeric(4, 2),
  at timestamptz(3) not null,
  logged_by uuid not null references public.employees (id)
);

create index water_readings_updated_at_index on public.water_readings (updated_at);
create index water_readings_logged_by_index on public.water_readings (logged_by);

create table public.lab_tests (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  type varchar(255) not null,
  date date not null,
  result varchar(255) not null,
  next_due date not null,
  created_by uuid not null references public.employees (id),
  file_id uuid not null
);

create index lab_tests_updated_at_index on public.lab_tests (updated_at);
create index lab_tests_created_by_index on public.lab_tests (created_by);
create index lab_tests_file_id_index on public.lab_tests (file_id);

create trigger touch_updated_at before update on public.deliveries for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.walk_in_sales for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.payments for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.deposit_entries for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.container_movements for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.container_counts for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.shortages for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.consumables for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.stock_entries for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.meter_readings for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.maintenance_logs for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.water_readings for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.lab_tests for each row execute function app.touch_updated_at();

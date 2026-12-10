create schema if not exists app;
create schema if not exists api;

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

create type public.role as enum ('owner', 'cashier', 'rider', 'washer', 'helper');
create type public.payment_type as enum ('cash', 'e_wallet', 'credit');
create type public.pay_frequency as enum ('daily', 'weekly', 'semi_monthly', 'monthly');
create type public.container_location as enum ('station', 'rider', 'customer', 'external');
create type public.customer_ownership_event as enum ('created', 'claimed_by_delivery', 'released', 'released_early', 'reassigned', 'assigned');
create type public.pay_plan_rate_basis as enum ('per_day', 'per_period');
create type public.customer_status as enum ('pending', 'active');
create type public.product_kind as enum ('refill', 'container', 'bottled', 'other');
create type public.trip_status as enum ('open', 'returning', 'returned', 'reconciled');
create type public.cash_source as enum ('trip', 'drawer');
create type public.deposit_entry_kind as enum ('collected', 'refunded', 'forfeited', 'waived');
create type public.container_movement_type as enum ('purchased', 'to_rider', 'to_customer', 'collected', 'returned', 'damaged', 'lost', 'retired', 'filled');
create type public.consumable_kind as enum ('per_unit', 'maintenance', 'general');
create type public.expense_source as enum ('drawer', 'owner');
create type public.pay_run_status as enum ('draft', 'finalized');
create type public.loan_type as enum ('advance', 'loan');
create type public.loan_method as enum ('flat', 'diminishing');
create type public.loan_status as enum ('requested', 'approved', 'rejected', 'released', 'paid');
create type public.approval_status as enum ('pending', 'approved', 'rejected');
create type public.approval_request_kind as enum ('waiver');
create type public.client_op_status as enum ('applied', 'conflict');
create type public.sync_conflict_status as enum ('pending', 'accepted', 'voided');
create type public.payment_method as enum ('cash', 'e_wallet');
create type public.stock_entry_kind as enum ('restock', 'stock_take', 'usage', 'maintenance', 'void', 'expense_reversal');

create function app.now()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(current_setting('wrs.now', true), '')::timestamptz, now())
$$;

create function app.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new is distinct from old then
    new.updated_at := now();
  end if;

  return new;
end;
$$;

revoke execute on function app.now() from public, anon;
revoke execute on function app.touch_updated_at() from public, anon;

create table public.settings (
  key varchar(64) not null,
  value jsonb not null,
  effective_from timestamptz(3) not null,
  primary key (key, effective_from)
);

create table public.employees (
  id uuid primary key references auth.users (id) on delete restrict,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  username varchar(64) not null,
  phone varchar(32),
  active boolean not null default true,
  hire_date date not null,
  first_name varchar(255) not null,
  last_name varchar(255) not null
);

create unique index employees_username_unique on public.employees (lower(username));
create index employees_updated_at_index on public.employees (updated_at);
create index employees_last_name_first_name_index on public.employees (last_name, first_name);

create table public.employee_roles (
  employee_id uuid not null references public.employees (id) on delete cascade,
  role public.role not null,
  primary key (employee_id, role)
);

create table public.pay_plans (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  employee_id uuid not null references public.employees (id),
  frequency public.pay_frequency not null,
  rate_basis public.pay_plan_rate_basis not null,
  base_rate integer not null,
  quota integer,
  incentive_per_container integer,
  deduction_cap_pct numeric(5, 2),
  effective_from date not null,
  effective_to date,
  rest_weekday smallint check (rest_weekday between 0 and 255),
  pto_days_override smallint,
  max_loan_amount_override integer
);

create index pay_plans_updated_at_index on public.pay_plans (updated_at);
create index pay_plans_employee_id_index on public.pay_plans (employee_id);

create table public.customers (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  first_name varchar(255) not null,
  last_name varchar(255) not null,
  phone varchar(32) not null constraint customers_phone_unique unique,
  address text not null,
  rider_id uuid references public.employees (id),
  status public.customer_status not null default 'active',
  delivery_interval_days integer check (delivery_interval_days between 0 and 65535),
  credit_enabled boolean not null default false,
  credit_limit integer,
  deposit_waived boolean not null default false
);

create index customers_updated_at_index on public.customers (updated_at);
create index customers_rider_id_index on public.customers (rider_id);
create index customers_last_name_first_name_index on public.customers (last_name, first_name);

create table public.customer_ownerships (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  customer_id uuid not null references public.customers (id),
  rider_id uuid references public.employees (id),
  event public.customer_ownership_event not null,
  by_employee_id uuid not null references public.employees (id)
);

create index customer_ownerships_updated_at_index on public.customer_ownerships (updated_at);
create index customer_ownerships_customer_id_index on public.customer_ownerships (customer_id);
create index customer_ownerships_rider_id_index on public.customer_ownerships (rider_id);
create index customer_ownerships_by_employee_id_index on public.customer_ownerships (by_employee_id);

create table public.container_types (
  code varchar(16) primary key,
  deliverable boolean not null,
  deposit_amount integer not null
);

create table public.products (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(255) not null,
  kind public.product_kind not null,
  container_type varchar(16) references public.container_types (code),
  active boolean not null default true
);

create index products_updated_at_index on public.products (updated_at);
create index products_container_type_index on public.products (container_type);

create table public.prices (
  product_id uuid not null references public.products (id),
  amount integer not null,
  effective_from timestamptz(3) not null,
  primary key (product_id, effective_from)
);

create table public.drawer_sessions (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  cashier_id uuid not null references public.employees (id),
  opened_at timestamptz(3) not null,
  opening_cash integer not null,
  closed_at timestamptz(3),
  counted_cash integer,
  expected_cash integer,
  variance integer
);

create index drawer_sessions_updated_at_index on public.drawer_sessions (updated_at);
create index drawer_sessions_cashier_id_index on public.drawer_sessions (cashier_id);

create table public.trips (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  rider_id uuid not null references public.employees (id),
  created_by uuid not null references public.employees (id),
  status public.trip_status not null default 'open',
  loaded_at timestamptz(3) not null,
  returned_at timestamptz(3),
  cash_remitted integer,
  reconciled_by uuid references public.employees (id),
  reconciled_at timestamptz(3),
  ended_at timestamptz(3),
  received_by uuid references public.employees (id),
  received_drawer_session_id uuid references public.drawer_sessions (id)
);

create index trips_updated_at_index on public.trips (updated_at);
create index trips_rider_id_index on public.trips (rider_id);
create index trips_created_by_index on public.trips (created_by);
create index trips_reconciled_by_index on public.trips (reconciled_by);
create index trips_received_by_index on public.trips (received_by);
create index trips_received_drawer_session_id_index on public.trips (received_drawer_session_id);

create table public.trip_lines (
  trip_id uuid not null references public.trips (id),
  product_id uuid not null references public.products (id),
  loaded integer not null,
  returned_full integer,
  returned_empty integer,
  primary key (trip_id, product_id)
);

create index trip_lines_product_id_index on public.trip_lines (product_id);

create trigger touch_updated_at before update on public.employees for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.pay_plans for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.customers for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.customer_ownerships for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.products for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.drawer_sessions for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.trips for each row execute function app.touch_updated_at();

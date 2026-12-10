create type public.price_audience as enum ('retail', 'wholesale');

alter table public.customers
  add column customer_type public.price_audience not null default 'retail';

alter table public.products
  add column parent_id uuid references public.products (id),
  add column variation_label varchar(255),
  add constraint products_variation_check check ((parent_id is null) = (variation_label is null)),
  add constraint products_parent_not_self check (parent_id is distinct from id);

create index products_parent_id_index on public.products (parent_id);
create unique index products_variation_label_unique on public.products (parent_id, lower(variation_label)) where parent_id is not null;

create table public.price_tiers (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  customer_type public.price_audience,
  min_qty integer not null check (min_qty >= 1),
  amount integer check (amount >= 0),
  effective_from timestamptz(3) not null,
  constraint price_tiers_scope_check check (customer_type is not null or min_qty >= 2),
  constraint price_tiers_version_unique unique nulls not distinct (product_id, customer_type, min_qty, effective_from)
);

create table public.customer_prices (
  customer_id uuid not null references public.customers (id),
  product_id uuid not null references public.products (id),
  amount integer check (amount >= 0),
  effective_from timestamptz(3) not null,
  primary key (customer_id, product_id, effective_from)
);

create index customer_prices_product_id_index on public.customer_prices (product_id);

alter table public.price_tiers enable row level security;
revoke all on public.price_tiers from anon, authenticated;
grant select on public.price_tiers to authenticated;
create policy price_tiers_select on public.price_tiers
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

alter table public.customer_prices enable row level security;
revoke all on public.customer_prices from anon, authenticated;
grant select on public.customer_prices to authenticated;
create policy customer_prices_select on public.customer_prices
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

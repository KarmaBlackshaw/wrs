begin;
create extension if not exists pgtap with schema extensions;

select plan(46);

create temp table pr_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into pr_ids (label) values (did.label) on conflict do nothing;
  select i.id from pr_ids i where i.label = did.label;
$$;

create function pg_temp.rpc(persona text, active_role text, statement text, is_internal boolean default false)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  elsif persona = 'postgres' then
    perform pg_temp.as_postgres();
  else
    perform pg_temp.as_employee(pg_temp.did(persona), active_role);
  end if;

  if is_internal then
    set local role postgres;
  end if;

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_strip_nulls(jsonb_build_object(
          'error', error_message::jsonb ->> 'code',
          'status', (error_detail::jsonb ->> 'status')::int,
          'message', error_message::jsonb ->> 'message',
          'details', (error_message::jsonb ->> 'details')::jsonb
        ))
        else jsonb_build_object('error', error_state)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.api(persona text, active_role text, fn text, variadic args text[])
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    api.persona,
    api.active_role,
    format('select api.%s(%s)', api.fn, (select coalesce(string_agg(quote_literal(a), ', ' order by n), '') from unnest(api.args) with ordinality as t (a, n)))
  )
$$;

create function pg_temp.err(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')
$$;

create temp table pr_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into pr_people (label, role, username)
select p.label, p.role::public.role, 'Prc_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('boss', 'owner'), ('cash', 'cashier'), ('rider', 'rider')) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from pr_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from pr_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from pr_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('round', true, 20000)
on conflict (code) do update set deliverable = true;

insert into public.products (id, name, kind, container_type, active)
values (pg_temp.did('bt'), 'PRC Bottled', 'refill', 'round', true);

insert into public.prices (product_id, amount, effective_from)
values (pg_temp.did('bt'), 1500, '2026-01-01T00:00:00Z');

insert into public.consumables (id, name, unit, kind)
values (pg_temp.did('cap'), 'PRC Cap', 'pc', 'per_unit');

insert into public.product_usages (product_id, consumable_id, qty_per_unit)
values (pg_temp.did('bt'), pg_temp.did('cap'), 0.5);

insert into public.customers (id, first_name, last_name, phone, address)
select pg_temp.did(c.label), initcap(c.label), 'Buyer', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address'
from (values ('plain'), ('whole'), ('vip')) as c (label);

insert into public.trips (id, rider_id, created_by, status, loaded_at, created_at)
values (pg_temp.did('trip'), pg_temp.did('rider'), pg_temp.did('cash'), 'open', '2031-03-01T00:00:00Z', '2031-03-01T00:00:00Z');

insert into public.trip_lines (trip_id, product_id, loaded)
values (pg_temp.did('trip'), pg_temp.did('bt'), 20);

select set_config('wrs.now', '2031-03-01T02:00:00.000Z', true);
select pg_temp.as_postgres();

select is(
  pg_temp.api('boss', 'owner', 'create_variation', pg_temp.did('bt')::text, '{"label":"1L","price":2500}')
    - 'id' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'name', 'PRC Bottled - 1L',
    'kind', 'refill',
    'containerType', 'round',
    'parentId', pg_temp.did('bt'),
    'variationLabel', '1L',
    'active', true,
    'currentPrice', 2500,
    'upcomingPrices', '[]'::jsonb
  ),
  'create_variation: a child product named "<parent> - <label>", the parent''s kind, its own price'
);

select pg_temp.as_postgres();

select is(
  (select jsonb_agg(u.qty_per_unit) from public.product_usages u join public.products p on p.id = u.product_id where p.parent_id = pg_temp.did('bt')),
  '[0.500]'::jsonb,
  'create_variation copies the parent''s consumable usage so the variation draws down stock'
);

select is(
  pg_temp.api('boss', 'owner', 'create_variation', pg_temp.did('bt')::text, '{"label":" 1l ","price":2500}'),
  pg_temp.err(422, 'validation', 'This product already has a variation with that label.', jsonb_build_object('field', 'label')),
  'create_variation: a label already used by a sibling, compared case-insensitively, is refused'
);

select is(
  pg_temp.api('boss', 'owner', 'create_variation', (select p.id::text from public.products p where p.parent_id = pg_temp.did('bt')), '{"label":"2L","price":4000}'),
  pg_temp.err(422, 'validation', 'A variation can''t have its own variations.', jsonb_build_object('field', 'productId')),
  'create_variation: a variation can''t be a parent'
);

select is(
  pg_temp.api('boss', 'owner', 'create_variation', pg_temp.did('bt')::text, '{"label":"","price":2500}'),
  pg_temp.invalid('label'),
  'create_variation: empty label -> validation'
);

select is(
  pg_temp.api('boss', 'owner', 'create_variation', pg_temp.did('bt')::text, '{"label":"2L","price":"x"}'),
  pg_temp.invalid('price'),
  'create_variation: non-numeric price -> validation'
);

select is(
  pg_temp.api('boss', 'owner', 'create_variation', gen_random_uuid()::text, '{"label":"2L","price":1}') ->> 'error',
  'not_found',
  'create_variation: unknown product -> not_found'
);

select is(
  pg_temp.api('cash', 'cashier', 'create_variation', pg_temp.did('bt')::text, '{"label":"2L","price":1}'),
  pg_temp.forbidden(),
  'create_variation is owner-only'
);

select is(
  pg_temp.api('boss', 'owner', 'update_product', (select p.id::text from public.products p where p.parent_id = pg_temp.did('bt')), '{"variationLabel":"1.5L"}') ->> 'name',
  'PRC Bottled - 1.5L',
  'update_product: changing a variation''s label rewrites its composed name'
);

select is(
  pg_temp.api('boss', 'owner', 'update_product', (select p.id::text from public.products p where p.parent_id = pg_temp.did('bt')), '{"name":"Other"}'),
  pg_temp.err(400, 'validation', 'Rename a variation through its label.', jsonb_build_object('field', 'name')),
  'update_product: a variation is renamed through its label, not its name'
);

select is(
  pg_temp.api('boss', 'owner', 'update_product', pg_temp.did('bt')::text, '{"variationLabel":"1L"}'),
  pg_temp.err(400, 'validation', 'Only a variation has a label.', jsonb_build_object('field', 'variationLabel')),
  'update_product: a plain product can''t take a variation label'
);

select is(
  pg_temp.api('boss', 'owner', 'update_product', pg_temp.did('bt')::text, '{"name":"PRC Water"}') ->> 'name',
  'PRC Water',
  'update_product: renames a parent'
);

select is(
  (select p.name from public.products p where p.parent_id = pg_temp.did('bt')),
  'PRC Water - 1.5L',
  'update_product: renaming a parent renames its variations'
);

select is(
  (
    select jsonb_build_object('parentId', i ->> 'parentId', 'label', i ->> 'variationLabel')
    from jsonb_array_elements(pg_temp.api('boss', 'owner', 'list_products', '{"includeInactive":"yes"}')) as i
    where i ->> 'name' = 'PRC Water - 1.5L'
  ),
  jsonb_build_object('parentId', pg_temp.did('bt')::text, 'label', '1.5L'),
  'list_products exposes parentId and variationLabel'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"minQty":10,"amount":1200}') - 'id',
  jsonb_build_object('productId', pg_temp.did('bt'), 'customerType', null, 'minQty', 10, 'amount', 1200, 'effectiveFrom', '2031-03-01T02:00:00.000Z'),
  'set_price_tier: a quantity tier for everyone, effective now by default'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"customerType":"wholesale","minQty":1,"amount":1000}') ->> 'customerType',
  'wholesale',
  'set_price_tier: a tier for wholesale customers from qty 1'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"minQty":1,"amount":1000}'),
  pg_temp.invalid('minQty'),
  'set_price_tier: an everyone tier must start at 2 or more'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"minQty":5,"amount":-1}'),
  pg_temp.invalid('amount'),
  'set_price_tier: negative amount -> validation'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"customerType":"vip","minQty":5,"amount":900}'),
  pg_temp.invalid('customerType'),
  'set_price_tier: unknown customer type -> validation'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"minQty":5,"amount":900,"effectiveFrom":"tomorrow"}'),
  pg_temp.invalid('effectiveFrom'),
  'set_price_tier: effectiveFrom must be an ISO instant'
);

select is(
  pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"minQty":10,"amount":1100}') ->> 'amount',
  '1100',
  'set_price_tier: the same tier at the same instant is updated in place'
);

select is(
  (select jsonb_agg(jsonb_build_array(t ->> 'customerType', t -> 'minQty', t -> 'amount')) from jsonb_array_elements(pg_temp.api('boss', 'owner', 'list_price_tiers', pg_temp.did('bt')::text)) as t),
  '[[null, 10, 1100], ["wholesale", 1, 1000]]'::jsonb,
  'list_price_tiers: current tiers, the everyone tier first'
);

select is(
  pg_temp.api('boss', 'owner', 'remove_price_tier', pg_temp.did('bt')::text, '{"customerType":"retail","minQty":5}') ->> 'error',
  'not_found',
  'remove_price_tier: a tier that never existed -> not_found'
);

select is(
  pg_temp.api('boss', 'owner', 'remove_price_tier', pg_temp.did('bt')::text, '{"customerType":"wholesale","minQty":1}'),
  jsonb_build_object('productId', pg_temp.did('bt'), 'customerType', 'wholesale', 'minQty', 1),
  'remove_price_tier: withdraws the tier'
);

select is(
  (select count(*) from jsonb_array_elements(pg_temp.api('boss', 'owner', 'list_price_tiers', pg_temp.did('bt')::text))),
  1::bigint,
  'list_price_tiers: a withdrawn tier is no longer listed'
);

select is(
  array[
    pg_temp.api('cash', 'cashier', 'set_price_tier', pg_temp.did('bt')::text, '{"minQty":5,"amount":900}'),
    pg_temp.api('cash', 'cashier', 'list_price_tiers', pg_temp.did('bt')::text),
    pg_temp.api('rider', 'rider', 'remove_price_tier', pg_temp.did('bt')::text, '{"minQty":10}')
  ],
  array[pg_temp.forbidden(), pg_temp.forbidden(), pg_temp.forbidden()],
  'price tier functions are owner-only'
);

select is(
  pg_temp.api('boss', 'owner', 'set_customer_type', pg_temp.did('whole')::text, '{"customerType":"wholesale"}'),
  jsonb_build_object('customerId', pg_temp.did('whole'), 'customerType', 'wholesale'),
  'set_customer_type: marks a customer wholesale'
);

select is(
  pg_temp.api('boss', 'owner', 'set_customer_type', pg_temp.did('whole')::text, '{"customerType":null}'),
  pg_temp.invalid('customerType'),
  'set_customer_type: the type is required'
);

select is(
  pg_temp.api('boss', 'owner', 'set_customer_type', gen_random_uuid()::text, '{"customerType":"retail"}') ->> 'error',
  'not_found',
  'set_customer_type: unknown customer -> not_found'
);

select is(
  pg_temp.api('boss', 'owner', 'set_customer_price', pg_temp.did('vip')::text, jsonb_build_object('productId', pg_temp.did('bt'), 'amount', 1300)::text) - 'effectiveFrom',
  jsonb_build_object('customerId', pg_temp.did('vip'), 'productId', pg_temp.did('bt'), 'productName', 'PRC Water', 'amount', 1300),
  'set_customer_price: a special price for one customer and product'
);

select is(
  pg_temp.api('boss', 'owner', 'set_customer_price', pg_temp.did('vip')::text, jsonb_build_object('productId', gen_random_uuid(), 'amount', 1300)::text) ->> 'error',
  'not_found',
  'set_customer_price: unknown product -> not_found'
);

select is(
  pg_temp.api('boss', 'owner', 'set_customer_price', pg_temp.did('vip')::text, jsonb_build_object('productId', pg_temp.did('bt'), 'amount', -5)::text),
  pg_temp.invalid('amount'),
  'set_customer_price: negative amount -> validation'
);

select is(
  pg_temp.api('boss', 'owner', 'get_customer_pricing', pg_temp.did('vip')::text) #- '{prices,0,effectiveFrom}',
  jsonb_build_object(
    'customerType', 'retail',
    'prices', jsonb_build_array(jsonb_build_object('customerId', pg_temp.did('vip'), 'productId', pg_temp.did('bt'), 'productName', 'PRC Water', 'amount', 1300))
  ),
  'get_customer_pricing: the customer''s type and current special prices'
);

select is(
  array[
    pg_temp.api('cash', 'cashier', 'get_customer_pricing', pg_temp.did('vip')::text),
    pg_temp.api('cash', 'cashier', 'set_customer_type', pg_temp.did('vip')::text, '{"customerType":"wholesale"}'),
    pg_temp.api('rider', 'rider', 'set_customer_price', pg_temp.did('vip')::text, jsonb_build_object('productId', pg_temp.did('bt'), 'amount', 1)::text)
  ],
  array[pg_temp.forbidden(), pg_temp.forbidden(), pg_temp.forbidden()],
  'customer pricing functions are owner-only'
);

select is(
  array[
    pg_temp.api('cash', 'cashier', 'quote_walk_in_sale', jsonb_build_object('customerId', pg_temp.did('plain'), 'paymentType', 'cash', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 1, 'borrowed', 0, 'returned', 0)))::text) -> 'lines' -> 0 -> 'unitPrice',
    pg_temp.api('cash', 'cashier', 'quote_walk_in_sale', jsonb_build_object('customerId', pg_temp.did('plain'), 'paymentType', 'cash', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 10, 'borrowed', 0, 'returned', 0)))::text) -> 'lines' -> 0 -> 'unitPrice',
    pg_temp.api('cash', 'cashier', 'quote_walk_in_sale', jsonb_build_object('customerId', pg_temp.did('vip'), 'paymentType', 'cash', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 10, 'borrowed', 0, 'returned', 0)))::text) -> 'lines' -> 0 -> 'unitPrice',
    pg_temp.api('cash', 'cashier', 'quote_walk_in_sale', jsonb_build_object('paymentType', 'cash', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 10, 'borrowed', 0, 'returned', 0)))::text) -> 'lines' -> 0 -> 'unitPrice'
  ],
  array['1500'::jsonb, '1100'::jsonb, '1300'::jsonb, '1100'::jsonb],
  'walk-in quote: base price, then the quantity tier, then the customer''s special price beating the tier; anonymous buyers get the everyone tier'
);

select pg_temp.api('boss', 'owner', 'set_price_tier', pg_temp.did('bt')::text, '{"customerType":"wholesale","minQty":1,"amount":1000,"effectiveFrom":"2031-03-01T02:00:00.001Z"}');
select set_config('wrs.now', '2031-03-01T02:00:00.001Z', true);

select is(
  pg_temp.api('cash', 'cashier', 'quote_walk_in_sale', jsonb_build_object('customerId', pg_temp.did('whole'), 'paymentType', 'cash', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 1, 'borrowed', 0, 'returned', 0)))::text) -> 'lines' -> 0 -> 'unitPrice',
  '1000'::jsonb,
  'walk-in quote: a wholesale customer gets the wholesale tier from the first unit'
);

select is(
  pg_temp.rpc(
    'rider',
    'rider',
    format(
      'select app.record_delivery(%L::jsonb)',
      jsonb_build_object(
        'id', pg_temp.did('d_base'),
        'tripId', pg_temp.did('trip'),
        'customerId', pg_temp.did('vip'),
        'paymentType', 'cash',
        'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 1, 'emptiesCollected', 1, 'unitPrice', 1500))
      )
    ),
    true
  ),
  pg_temp.err(422, 'price.changed', 'The price of PRC Water has changed.', jsonb_build_object('productId', pg_temp.did('bt'), 'unitPrice', 1500, 'price', 1300)),
  'record_delivery: the base price sent for a customer with a special price -> price.changed carrying the special price'
);

select is(
  pg_temp.rpc(
    'rider',
    'rider',
    format(
      'select app.record_delivery(%L::jsonb) -> ''lines'' -> 0 -> ''unitPrice''',
      jsonb_build_object(
        'id', pg_temp.did('d_special'),
        'tripId', pg_temp.did('trip'),
        'customerId', pg_temp.did('vip'),
        'paymentType', 'cash',
        'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 1, 'emptiesCollected', 1, 'unitPrice', 1300))
      )
    ),
    true
  ),
  '1300'::jsonb,
  'record_delivery: the special price is accepted and recorded as the line''s unit price'
);

select is(
  (select count(*) from jsonb_array_elements(pg_temp.api('rider', 'rider', 'pull_snapshot', '{}') -> 'pricing' -> 'tiers') as t where t ->> 'productId' = pg_temp.did('bt')::text),
  2::bigint,
  'pull_snapshot carries the current tiers for the offline price preview'
);

select is(
  pg_temp.api('rider', 'rider', 'pull_snapshot', '{}') -> 'pricing' -> 'customerTypes' ->> pg_temp.did('whole')::text,
  'wholesale',
  'pull_snapshot carries each non-retail customer''s type'
);

select is(
  (select count(*) from jsonb_array_elements(pg_temp.api('rider', 'rider', 'pull_snapshot', '{}') -> 'pricing' -> 'customerPrices') as c where c ->> 'customerId' = pg_temp.did('vip')::text),
  1::bigint,
  'pull_snapshot carries current special prices'
);

select is(
  pg_temp.api('boss', 'owner', 'remove_customer_price', pg_temp.did('vip')::text, jsonb_build_object('productId', pg_temp.did('bt'))::text),
  jsonb_build_object('customerId', pg_temp.did('vip'), 'productId', pg_temp.did('bt')),
  'remove_customer_price: withdraws the special price'
);

select is(
  pg_temp.api('cash', 'cashier', 'quote_walk_in_sale', jsonb_build_object('customerId', pg_temp.did('vip'), 'paymentType', 'cash', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('bt'), 'qty', 1, 'borrowed', 0, 'returned', 0)))::text) -> 'lines' -> 0 -> 'unitPrice',
  '1500'::jsonb,
  'a withdrawn special price falls back to the normal price'
);

select is(
  (select count(*) from public.prices where product_id = pg_temp.did('bt')),
  1::bigint,
  'price history is untouched by tiers and special prices'
);

select pg_temp.as_employee(pg_temp.did('boss'), 'owner');

select is(
  (select count(*) from public.price_tiers) > 0 and (select count(*) from public.customer_prices) > 0,
  true,
  'RLS: an owner reads price tiers and customer prices'
);

select pg_temp.as_postgres();
select pg_temp.as_employee(pg_temp.did('cash'), 'cashier');

select is(
  (select count(*) from public.price_tiers) + (select count(*) from public.customer_prices),
  0::bigint,
  'RLS: a cashier reads neither price tiers nor customer prices'
);

select pg_temp.as_postgres();

select * from finish();
rollback;

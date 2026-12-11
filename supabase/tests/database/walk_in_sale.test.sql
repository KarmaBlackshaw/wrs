begin;
create extension if not exists pgtap with schema extensions;

select plan(129);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table ws_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into ws_ids (label) values (did.label) on conflict do nothing;
  select i.id from ws_ids i where i.label = did.label;
$$;

create temp table ws_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from ws_results r where r.label = res.label
$$;

create function pg_temp.rpc(persona text, active_role text, statement text)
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

create function pg_temp.call(fn text, body jsonb, persona text default 'cash', active_role text default 'cashier')
returns jsonb
language sql
as $$
  select pg_temp.rpc(call.persona, call.active_role, format('select api.%s(%L)', call.fn, call.body))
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

create function pg_temp.line(product text, qty integer, borrowed integer default 0, returned integer default 0)
returns jsonb
language sql
as $$
  select jsonb_build_object('productId', pg_temp.did(line.product), 'qty', line.qty, 'borrowed', line.borrowed, 'returned', line.returned)
$$;

create function pg_temp.sale(customer text, lines jsonb, payment_type text)
returns jsonb
language sql
as $$
  select jsonb_build_object('lines', sale.lines, 'paymentType', sale.payment_type)
    || case when sale.customer is null then '{}'::jsonb else jsonb_build_object('customerId', pg_temp.did(sale.customer)) end
$$;

create function pg_temp.quote_line(product text, name text, qty integer, unit_price integer, borrowed integer, returned integer, line_total integer)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'productId', pg_temp.did(quote_line.product),
    'productName', quote_line.name,
    'qty', quote_line.qty,
    'unitPrice', quote_line.unit_price,
    'borrowed', quote_line.borrowed,
    'returned', quote_line.returned,
    'lineTotal', quote_line.line_total
  )
$$;

create function pg_temp.sale_line(product text, name text, qty integer, unit_price integer, borrowed integer, returned integer)
returns jsonb
language sql
as $$
  select pg_temp.quote_line(sale_line.product, sale_line.name, sale_line.qty, sale_line.unit_price, sale_line.borrowed, sale_line.returned, 0) - 'lineTotal'
$$;

create function pg_temp.feed_line(product text, name text, qty integer)
returns jsonb
language sql
as $$
  select jsonb_build_object('productId', pg_temp.did(feed_line.product), 'productName', feed_line.name, 'qty', feed_line.qty)
$$;

create function pg_temp.ids(page jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(i.value -> 'id' order by i.n), '[]'::jsonb)
  from jsonb_array_elements(page -> 'items') with ordinality as i (value, n)
$$;

create temp table ws_existing_sales as
select w.id from public.walk_in_sales w;

select seed.run_history(2, array[2]);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

create temp table ws_history as
select w.*, app.manila_date(w.created_at) as day
from public.walk_in_sales w
where w.id not in (select e.id from ws_existing_sales e);

select ok(
  exists (
    select 1
    from seed.hooks h
    where h.idx = 2
      and h.name = 'walk_in_sales'
      and h.day_fn::regprocedure = 'seed.hook_walk_in_sales_day(date, boolean, uuid)'::regprocedure
      and h.after_fn is null
  ),
  'hook 20 is registered at fixed PRNG index 2 as walk_in_sales with a day function and no after function'
);

select is(
  (select count(*) from ws_history h where h.day = (seed.window(2))[1]),
  11::bigint,
  'oldest seeded day: the first draw of stream 2 (mulberry32(2) -> 0.73425) gives between(6, 12) = 6 + floor(0.73425 * 7) = 11 sales'
);

select is(
  (select min(h.created_at) from ws_history h where h.day = (seed.window(2))[1]),
  seed.at((seed.window(2))[1], '09:08'),
  'oldest seeded day: the 11 sorted times start at between(480, 1080) = 480 + floor(0.11403 * 601) = 548 min, so the first sale is at 09:08 Manila'
);

select ok(
  (select bool_and(d.n between 6 and 12) and count(*) = 3 from (select h.day, count(*) as n from ws_history h group by h.day) d),
  'each of the 3 seeded days (today - 2 .. today) gets between 6 and 12 walk-in sales'
);

select ok(
  (
    select bool_and(
      ds.cashier_id = seed.scoped_id(1, 2)
      and exists (select 1 from public.walk_in_sale_lines l where l.sale_id = h.id)
      and h.amount = (select sum(l.qty * l.unit_price) from public.walk_in_sale_lines l where l.sale_id = h.id)
    )
    from ws_history h
    join public.drawer_sessions ds on ds.id = h.drawer_session_id
  ),
  'every seeded sale is rung by SEED_ACTOR.cashier in her drawer, has lines, and amount = sum(qty * unitPrice)'
);

select ok(
  (
    select coalesce(bool_and(
      case when h.customer_id is null then
        h.payment_type in ('cash', 'e_wallet')
        and not exists (select 1 from public.walk_in_sale_lines l where l.sale_id = h.id and (l.borrowed > 0 or l.returned > 0))
      else
        h.payment_type in ('cash', 'credit')
        and (select count(*) from public.walk_in_sale_lines l where l.sale_id = h.id and l.product_id = seed.id(4, 1) and l.borrowed = l.qty) = 1
        and (select count(*) from public.walk_in_sale_lines l where l.sale_id = h.id) = 1
        and (
          select coalesce(sum(m.qty), 0)
          from public.container_movements m
          where m.ref_type = 'walk_in_sale' and m.ref_id = h.id and m.type = 'to_customer'
        ) = (select sum(l.borrowed) from public.walk_in_sale_lines l where l.sale_id = h.id)
      end
    ), true)
    from ws_history h
  ),
  'anonymous seeded sales are cash/e_wallet with no containers; customer sales are one round-refill line lending qty, with matching to_customer movements'
);

select ok(
  not exists (
    select 1
    from public.deposit_entries d
    join ws_history h on h.id = d.ref_id
    where d.ref_type = 'walk_in_sale' and (d.kind <> 'collected' or d.method is distinct from 'cash' or d.customer_id is distinct from h.customer_id)
  ),
  'every deposit a seeded sale records is collected in cash from that sale''s customer'
);

select ok(
  (select bool_and(app.get_sale(h.id)::text not like '%+00:00%') from ws_history h),
  'no seeded sale renders a +00:00 timestamp through app.get_sale'
);

create temp table ws_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into ws_people (label, role, username)
select p.label, p.role::public.role, 'Wis_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('cash', 'cashier'),
  ('cash2', 'cashier'),
  ('boss', 'owner'),
  ('rider', 'rider')
) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from ws_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from ws_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from ws_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('round', true, 20000), ('slim', false, 15000)
on conflict (code) do update set deposit_amount = excluded.deposit_amount;

insert into public.products (id, name, kind, container_type, active)
values
  (pg_temp.did('rr'), 'WIS Round Refill', 'refill', 'round', true),
  (pg_temp.did('sr'), 'WIS Slim Refill', 'refill', 'slim', true),
  (pg_temp.did('bt'), 'WIS Bottled', 'bottled', null, true),
  (pg_temp.did('np'), 'WIS Unpriced', 'other', null, true),
  (pg_temp.did('ia'), 'WIS Inactive', 'other', null, false);

insert into public.prices (product_id, amount, effective_from)
values
  (pg_temp.did('rr'), 3000, '2025-06-01T00:00:00Z'),
  (pg_temp.did('rr'), 3500, '2026-01-01T00:00:00Z'),
  (pg_temp.did('rr'), 9999, '2099-01-01T00:00:00Z'),
  (pg_temp.did('sr'), 3000, '2026-01-01T00:00:00Z'),
  (pg_temp.did('bt'), 1500, '2026-01-01T00:00:00Z'),
  (pg_temp.did('ia'), 1000, '2026-01-01T00:00:00Z');

insert into public.consumables (id, name, unit, kind)
values (pg_temp.did('cap'), 'WIS Cap', 'pc', 'per_unit');

insert into public.product_usages (product_id, consumable_id, qty_per_unit)
values (pg_temp.did('rr'), pg_temp.did('cap'), 0.5);

insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit, deposit_waived)
select pg_temp.did(c.label), initcap(c.label), 'Buyer', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address', c.is_credit, c.credit_limit, c.is_waived
from (values
  ('plain', false, null::integer, false),
  ('credit', true, 10000, false),
  ('holder', false, null, false),
  ('multi', false, null, false),
  ('waived', false, null, true)
) as c (label, is_credit, credit_limit, is_waived);

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.did('drawer'), pg_temp.did('cash'), '2026-11-01T00:00:00Z', 100000);

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, customer_id, ref_type, ref_id, created_by)
values
  (gen_random_uuid(), 'purchased', 'round', 500, true, 'external', 'station', null, 'pgtap', gen_random_uuid(), pg_temp.did('cash')),
  (gen_random_uuid(), 'purchased', 'slim', 500, true, 'external', 'station', null, 'pgtap', gen_random_uuid(), pg_temp.did('cash')),
  (gen_random_uuid(), 'to_customer', 'round', 3, true, 'station', 'customer', pg_temp.did('holder'), 'pgtap', gen_random_uuid(), pg_temp.did('cash')),
  (gen_random_uuid(), 'to_customer', 'round', 1, true, 'station', 'customer', pg_temp.did('multi'), 'pgtap', gen_random_uuid(), pg_temp.did('cash')),
  (gen_random_uuid(), 'to_customer', 'slim', 1, true, 'station', 'customer', pg_temp.did('multi'), 'pgtap', gen_random_uuid(), pg_temp.did('cash'));

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by, ref_type, ref_id)
values
  (gen_random_uuid(), pg_temp.did('holder'), 'round', 2, 40000, 'collected', pg_temp.did('cash'), 'pgtap', gen_random_uuid()),
  (gen_random_uuid(), pg_temp.did('multi'), 'round', 1, 30000, 'collected', pg_temp.did('cash'), 'pgtap', gen_random_uuid());

insert into public.walk_in_sales (id, created_at, drawer_session_id, customer_id, amount, payment_type)
values (gen_random_uuid(), '2026-11-01T02:00:00Z', pg_temp.did('drawer'), pg_temp.did('credit'), 6000, 'credit');

select set_config('wrs.now', '2031-03-01T02:00:00.000Z', true);

select is(
  pg_temp.rpc('anon', null, format('select api.%s(%L)', f.fn, '{}')),
  '{"error":"42501"}'::jsonb,
  format('anon cannot execute api.%s: execute is granted to authenticated only', f.fn)
)
from (values ('quote_walk_in_sale'), ('create_walk_in_sale'), ('list_sales')) as f (fn);

select is(
  pg_temp.rpc('cash', 'cashier', s.statement),
  '{"error":"42501"}'::jsonb,
  format('authenticated cannot run the internal helper behind: %s', s.statement)
)
from (values
  ('select app.prepare_sale(''{}'')'),
  ('select app.quote_sale(''{}'')'),
  ('select app.record_sale(''{}'')'),
  ('select app.get_sale(gen_random_uuid())'),
  ('select to_jsonb(app.validate_walk_in_sale(''{}'', true))'),
  ('select to_jsonb(count(*)) from app.sale_v')
) as s (statement);

select is(
  pg_temp.call(f.fn, '{}', 'cash', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  format('%s: a cashier sending x-active-role owner gets 403 auth.role_not_held', f.fn)
)
from (values ('quote_walk_in_sale'), ('create_walk_in_sale'), ('list_sales')) as f (fn);

select is(
  pg_temp.call(f.fn, '{}', 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  format('%s: routes/sale.ts allows cashier only, so an active owner gets 403 auth.role_forbidden before body validation', f.fn)
)
from (values ('quote_walk_in_sale'), ('create_walk_in_sale')) as f (fn);

select is(
  pg_temp.call('list_sales', '{}', 'cash', 'cashier'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'list_sales: routes/sale.ts allows owner only, so an active cashier gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call(f.fn, replace(c.body, 'P', '11111111-1111-4111-8111-111111111111')::jsonb),
  pg_temp.invalid(c.field),
  format('%s with body %s fails walkInSaleBodySchema with 400 field %s', f.fn, c.body, c.field)
)
from (values
  ('[]', 'lines'),
  ('{}', 'lines'),
  ('{"customerId":5,"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash"}', 'customerId'),
  ('{"customerId":"x","lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash"}', 'customerId'),
  ('{"customerId":null,"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash"}', 'customerId'),
  ('{"lines":"x","paymentType":"cash"}', 'lines'),
  ('{"lines":[],"paymentType":"cash"}', 'lines'),
  ('{"lines":[1],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"x","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"P","qty":0,"borrowed":0,"returned":0}],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"P","qty":1.5,"borrowed":0,"returned":0}],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":-1,"returned":0}],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":"1"}],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0}],"paymentType":"cash"}', 'lines'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}]}', 'paymentType'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"card"}', 'paymentType'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":"x"}', 'deposit'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":{"method":"credit","lines":[{"containerType":"round","qty":1,"amount":0}]}}', 'deposit'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":{"method":"cash","lines":[]}}', 'deposit'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":{"method":"cash","lines":[{"containerType":"big","qty":1,"amount":0}]}}', 'deposit'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":{"method":"cash","lines":[{"containerType":"round","qty":0,"amount":0}]}}', 'deposit'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":{"method":"cash","lines":[{"containerType":"round","qty":1,"amount":-1}]}}', 'deposit'),
  ('{"lines":[{"productId":"P","qty":1,"borrowed":0,"returned":0}],"paymentType":"cash","deposit":{"method":"cash","lines":[{"containerType":"round","qty":1,"amount":2147483648}]}}', 'deposit')
) as c (body, field)
cross join (values ('quote_walk_in_sale'), ('create_walk_in_sale')) as f (fn);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1)), 'cash') || jsonb_build_object('depositMethod', d.method)),
  pg_temp.invalid('depositMethod'),
  format('quote: depositMethod %s is not a payment method (cash | e_wallet), 400 field depositMethod', d.method)
)
from (values ('"credit"'::jsonb), ('5'::jsonb)) as d (method);


insert into ws_results (label, body)
values (
  'quote_a_expected',
  jsonb_build_object(
    'lines', jsonb_build_array(
      pg_temp.quote_line('bt', 'WIS Bottled', 3, 1500, 0, 0, 4500),
      pg_temp.quote_line('sr', 'WIS Slim Refill', 2, 3000, 0, 0, 6000)
    ),
    'amount', 10500,
    'depositDue', 0,
    'depositLines', '[]'::jsonb,
    'blockReason', null
  )
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 3), pg_temp.line('sr', 2)), 'cash')),
  pg_temp.res('quote_a_expected'),
  'quote anonymous cash: bottled 3 x 1500 = 4500, slim refill 2 x 3000 = 6000, amount 10500; no customer so depositLines [] and no block'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 3), pg_temp.line('sr', 2)), 'cash'), 'cash2'),
  pg_temp.res('quote_a_expected'),
  'quote needs no open drawer (quoteSale never calls requireOpen): cash2 with no drawer gets the same quote'
);

insert into ws_results (label, body)
values ('sale_b', pg_temp.call(
  'create_walk_in_sale',
  pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 3), pg_temp.line('sr', 2)), 'cash') || '{"depositMethod":"bogus"}'
));

select is(
  pg_temp.res('sale_b') - 'id' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'drawerSessionId', pg_temp.did('drawer'),
    'customerId', null,
    'customerName', null,
    'byName', 'Cash Tester',
    'lines', jsonb_build_array(
      pg_temp.sale_line('bt', 'WIS Bottled', 3, 1500, 0, 0),
      pg_temp.sale_line('sr', 'WIS Slim Refill', 2, 3000, 0, 0)
    ),
    'amount', 10500,
    'paymentType', 'cash',
    'voidedAt', null
  ),
  'create anonymous cash: amount 10500 equals the quote, by the drawer''s cashier, no customer; depositMethod is not in walkInSaleBodySchema so it is ignored'
);

select is(
  pg_temp.res('sale_b') ->> 'createdAt',
  '2031-03-01T02:00:00.000Z',
  'create: createdAt is app.now() (wrs.now 2031-03-01T02:00Z) rendered by app.iso'
);

select is(
  (select count(*) from public.stock_entries e where e.ref_type = 'walk_in_sale' and e.ref_id = (pg_temp.res('sale_b') ->> 'id')::uuid),
  0::bigint,
  'create: bottled and slim refill have no product usages, so deductUsage writes no stock entry'
);

select is(
  pg_temp.call('create_walk_in_sale', b.body, 'cash2'),
  pg_temp.err(409, 'drawer.not_open', 'Open your drawer first.'),
  b.description
)
from (values
  (pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1)), 'cash'), 'create: cash2 has no open drawer, 409 drawer.not_open'),
  (pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1), pg_temp.line('bt', 2)), 'cash'), 'create: requireOpen runs before prepareSale, so a duplicate-product body from cash2 is still 409 drawer.not_open')
) as b (body, description);

select is(
  pg_temp.call('quote_walk_in_sale', c.body),
  c.expected,
  c.description
)
from (values
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1), pg_temp.line('bt', 2)), 'cash'),
    pg_temp.err(422, 'validation', 'Each product can appear only once in a sale.', '{"field":"lines"}'),
    'prepareLines: the same product twice gives 422 validation field lines'
  ),
  (
    jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', '11111111-1111-4111-8111-111111111111', 'qty', 1, 'borrowed', 0, 'returned', 0)), 'paymentType', 'cash'),
    pg_temp.err(422, 'reference.not_found', 'Product not found.', '{"field":"productId","productId":"11111111-1111-4111-8111-111111111111"}'),
    'prepareLines: an unknown product gives 422 reference.not_found with field productId and the id'
  ),
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('ia', 1)), 'cash'),
    pg_temp.err(422, 'reference.not_found', 'Product not found.', jsonb_build_object('field', 'productId', 'productId', pg_temp.did('ia'))),
    'prepareLines: an inactive product is filtered out (where active), so it is not found'
  ),
  (
    pg_temp.sale('plain', jsonb_build_array(pg_temp.line('bt', 1, 1, 0)), 'cash'),
    pg_temp.err(422, 'validation', 'WIS Bottled has no container to lend or return.', '{"field":"lines"}'),
    'prepareLines: lending a container on a product with no container type gives 422 validation'
  ),
  (
    pg_temp.sale('plain', jsonb_build_array(pg_temp.line('bt', 1, 0, 1)), 'cash'),
    pg_temp.err(422, 'validation', 'WIS Bottled has no container to lend or return.', '{"field":"lines"}'),
    'prepareLines: returning a container on a product with no container type gives the same 422'
  ),
  (
    pg_temp.sale('plain', jsonb_build_array(pg_temp.line('rr', 1, 2, 0)), 'cash'),
    pg_temp.err(422, 'validation', 'Borrowed WIS Round Refill containers can''t exceed the quantity sold.', '{"field":"lines"}'),
    'prepareLines: borrowed 2 > qty 1 gives 422 validation'
  ),
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('np', 1)), 'cash'),
    pg_temp.err(422, 'reference.not_found', 'WIS Unpriced has no price yet.', jsonb_build_object('field', 'productId', 'productId', pg_temp.did('np'))),
    'prepareLines: priceAt null gives 422 reference.not_found with the product id'
  ),
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('np', 1), pg_temp.line('bt', 1, 1, 0)), 'cash'),
    pg_temp.err(422, 'validation', 'WIS Bottled has no container to lend or return.', '{"field":"lines"}'),
    'prepareLines (Promise.all): every line''s sync checks run before any awaited price, so line 2''s container error beats line 1''s missing price'
  ),
  (
    jsonb_build_object('customerId', '11111111-1111-4111-8111-111111111111', 'lines', jsonb_build_array(pg_temp.line('bt', 1)), 'paymentType', 'cash'),
    pg_temp.err(422, 'reference.not_found', 'Customer not found.', '{"field":"customerId"}'),
    'requireSaleCustomer: an unknown customer gives 422 reference.not_found field customerId'
  ),
  (
    jsonb_build_object('customerId', '11111111-1111-4111-8111-111111111111', 'lines', jsonb_build_array(jsonb_build_object('productId', '22222222-2222-4222-8222-222222222222', 'qty', 1, 'borrowed', 0, 'returned', 0)), 'paymentType', 'cash'),
    pg_temp.err(422, 'reference.not_found', 'Product not found.', '{"field":"productId","productId":"22222222-2222-4222-8222-222222222222"}'),
    'prepareSale: lines are prepared before the customer, so an unknown product wins over an unknown customer'
  ),
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1)), 'credit'),
    pg_temp.err(422, 'validation', 'Pick a customer for a credit sale, a deposit or containers.', '{"field":"customerId"}'),
    'requireSaleCustomer: credit with no customer gives 422 validation field customerId'
  ),
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1)), 'cash') || '{"deposit":{"method":"cash","lines":[{"containerType":"round","qty":1,"amount":20000}]}}',
    pg_temp.err(422, 'validation', 'Pick a customer for a credit sale, a deposit or containers.', '{"field":"customerId"}'),
    'requireSaleCustomer: a deposit with no customer gives the same 422'
  ),
  (
    pg_temp.sale(null, jsonb_build_array(pg_temp.line('rr', 1, 0, 1)), 'cash'),
    pg_temp.err(422, 'validation', 'Pick a customer for a credit sale, a deposit or containers.', '{"field":"customerId"}'),
    'requireSaleCustomer: returned containers (borrowed + returned > 0) with no customer give the same 422'
  )
) as c (body, expected, description);

insert into ws_results (label, body)
values ('quote_c', pg_temp.call('quote_walk_in_sale', pg_temp.sale('holder', jsonb_build_array(pg_temp.line('rr', 2, 2, 1)), 'cash')));

select is(
  pg_temp.res('quote_c'),
  jsonb_build_object(
    'lines', jsonb_build_array(pg_temp.quote_line('rr', 'WIS Round Refill', 2, 3500, 2, 1, 7000)),
    'amount', 7000,
    'depositDue', 40000,
    'depositLines', '[{"containerType":"round","qty":2,"amount":40000}]'::jsonb,
    'blockReason', '{"code":"deposit.required","message":"Collect the container deposit first."}'::jsonb
  ),
  'quote holder (holds round 3, 40000 on file): unit price is the 2026-01-01 price 3500 (the 2099 one is not yet effective), 2 x 3500 = 7000; net borrowed round 2 - 1 = 1, required (3 + 1) x 20000 = 80000, due 80000 - 40000 = 40000 = ceil(40000 / 20000) = 2 round; nothing collected so the first violation deposit.required is the block reason'
);

select is(
  coalesce(current_setting('wrs.mode', true), '') || '|' || coalesce(current_setting('wrs.violations', true), ''),
  '|',
  'quote ran prepareSale in record mode on its own check context, then restored strict mode and an empty violation list'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale('holder', jsonb_build_array(pg_temp.line('rr', 2, 2, 1)), 'cash') || '{"depositMethod":"cash"}'),
  pg_temp.res('quote_c') || '{"blockReason":null}',
  'quote with depositMethod cash: the deposit becomes {cash, depositLines}, collected 40000 = due 40000, so no block reason'
);

select is(
  pg_temp.call('create_walk_in_sale', pg_temp.sale('holder', jsonb_build_array(pg_temp.line('rr', 2, 2, 1)), 'cash')),
  pg_temp.err(422, 'deposit.required', 'Collect the container deposit first.', '{"depositDue":40000,"collected":0}'),
  'create holder with no deposit: strict mode turns the violation into 422 deposit.required with depositDue 40000, collected 0'
);

insert into ws_results (label, body)
values ('sale_c', pg_temp.call(
  'create_walk_in_sale',
  pg_temp.sale('holder', jsonb_build_array(pg_temp.line('rr', 2, 2, 1)), 'cash') || '{"deposit":{"method":"cash","lines":[{"containerType":"round","qty":2,"amount":40000}]}}'
));

select is(
  pg_temp.res('sale_c') - 'id' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'drawerSessionId', pg_temp.did('drawer'),
    'customerId', pg_temp.did('holder'),
    'customerName', 'Holder Buyer',
    'byName', 'Cash Tester',
    'lines', jsonb_build_array(pg_temp.sale_line('rr', 'WIS Round Refill', 2, 3500, 2, 1)),
    'amount', 7000,
    'paymentType', 'cash',
    'voidedAt', null
  ),
  'create holder cash with the quoted deposit: one line 2 x 3500, borrowed 2, returned 1'
);

select is(
  pg_temp.res('sale_c') -> 'amount',
  pg_temp.res('quote_c') -> 'amount',
  'cash worked case: create amount 7000 equals the quote amount'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(m.type, m.container_type, m.qty, m."full", m.from_location, m.to_location, m.customer_id = pg_temp.did('holder')) order by m.type::text)
    from public.container_movements m
    where m.ref_type = 'walk_in_sale' and m.ref_id = (pg_temp.res('sale_c') ->> 'id')::uuid
  ),
  '[["returned","round",1,false,"customer","station",true],["to_customer","round",2,true,"station","customer",true]]'::jsonb,
  'create: returned 1 empty round customer -> station, then drawFull lends 2 full round station -> customer (station holds 500 full, so no filled move)'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(d.container_type, d.qty, d.amount, d.kind, d.method, d.drawer_session_id = pg_temp.did('drawer'), d.trip_id))
    from public.deposit_entries d
    where d.ref_type = 'walk_in_sale' and d.ref_id = (pg_temp.res('sale_c') ->> 'id')::uuid
  ),
  '[["round",2,40000,"collected","cash",true,null]]'::jsonb,
  'create: the body deposit is recorded as collected cash in the cashier''s drawer, no trip'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(e.consumable_id = pg_temp.did('cap'), e.qty, e.kind))
    from public.stock_entries e
    where e.ref_type = 'walk_in_sale' and e.ref_id = (pg_temp.res('sale_c') ->> 'id')::uuid
  ),
  '[[true,-1.000,"usage"]]'::jsonb,
  'create: deductUsage writes cap usage -(0.5 per unit x 2) = -1.000'
);

select is(
  pg_temp.rpc('cash', 'cashier', format('select jsonb_build_object(''heldByType'', c -> ''heldByType'', ''depositOnFile'', c -> ''depositOnFile'') from api.get_customer(%L) as c', pg_temp.did('holder'))),
  '{"heldByType":{"round":4,"slim":0},"depositOnFile":80000}'::jsonb,
  'create: holder now holds 3 - 1 + 2 = 4 round with 40000 + 40000 = 80000 on file'
);

insert into ws_results (label, body)
values ('quote_d', pg_temp.call('quote_walk_in_sale', pg_temp.sale('credit', jsonb_build_array(pg_temp.line('bt', 2)), 'credit')));

select is(
  pg_temp.res('quote_d'),
  jsonb_build_object(
    'lines', jsonb_build_array(pg_temp.quote_line('bt', 'WIS Bottled', 2, 1500, 0, 0, 3000)),
    'amount', 3000,
    'depositDue', 0,
    'depositLines', '[]'::jsonb,
    'blockReason', null
  ),
  'quote credit: balance 6000 + 2 x 1500 = 9000 <= limit override 10000, so assertCredit passes; no containers, no deposit'
);

insert into ws_results (label, body)
values ('sale_d', pg_temp.call('create_walk_in_sale', pg_temp.sale('credit', jsonb_build_array(pg_temp.line('bt', 2)), 'credit')));

select is(
  pg_temp.res('sale_d') - 'id' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'drawerSessionId', pg_temp.did('drawer'),
    'customerId', pg_temp.did('credit'),
    'customerName', 'Credit Buyer',
    'byName', 'Cash Tester',
    'lines', jsonb_build_array(pg_temp.sale_line('bt', 'WIS Bottled', 2, 1500, 0, 0)),
    'amount', 3000,
    'paymentType', 'credit',
    'voidedAt', null
  ),
  'create credit: 2 x 1500 = 3000 on credit for the credit customer'
);

select is(
  pg_temp.res('sale_d') -> 'amount',
  pg_temp.res('quote_d') -> 'amount',
  'credit worked case: create amount 3000 equals the quote amount'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale('credit', jsonb_build_array(pg_temp.line('bt', 1)), 'credit')) -> 'blockReason',
  '{"code":"credit.over_limit","message":"This would put the customer over their credit limit."}'::jsonb,
  'quote credit after the sale: balance 9000 + 1500 = 10500 > 10000, block reason credit.over_limit'
);

select is(
  pg_temp.call('create_walk_in_sale', pg_temp.sale('credit', jsonb_build_array(pg_temp.line('bt', 1)), 'credit')),
  pg_temp.err(
    422,
    'credit.over_limit',
    'This would put the customer over their credit limit.',
    jsonb_build_object('customerId', pg_temp.did('credit'), 'amount', 1500, 'creditBalance', 9000, 'creditLimit', 10000)
  ),
  'create credit over the limit: 422 credit.over_limit with amount 1500, balance 9000, limit 10000'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale('plain', jsonb_build_array(pg_temp.line('rr', 1, 1, 0)), 'credit')) -> 'blockReason',
  '{"code":"credit.not_enabled","message":"Credit is not enabled for this customer."}'::jsonb,
  'quote credit for a customer without credit who also lends a container with no deposit: assertCredit runs first, so credit.not_enabled is the block reason'
);

select is(
  pg_temp.call('create_walk_in_sale', pg_temp.sale('plain', jsonb_build_array(pg_temp.line('bt', 1)), 'credit')) - 'details',
  pg_temp.err(422, 'credit.not_enabled', 'Credit is not enabled for this customer.'),
  'create credit for a customer without credit: 422 credit.not_enabled'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale('multi', jsonb_build_array(pg_temp.line('sr', 1, 1, 0), pg_temp.line('rr', 1, 1, 0)), 'cash')),
  jsonb_build_object(
    'lines', jsonb_build_array(
      pg_temp.quote_line('sr', 'WIS Slim Refill', 1, 3000, 1, 0, 3000),
      pg_temp.quote_line('rr', 'WIS Round Refill', 1, 3500, 1, 0, 3500)
    ),
    'amount', 6500,
    'depositDue', 40000,
    'depositLines', '[{"containerType":"round","qty":1,"amount":10000},{"containerType":"slim","qty":2,"amount":30000}]'::jsonb,
    'blockReason', '{"code":"deposit.required","message":"Collect the container deposit first."}'::jsonb
  ),
  'saleDepositLines (types by code, on-file carried over): round required (1 + 1) x 20000 = 40000, due 40000 - 30000 = 10000 = ceil(0.5) = 1 round, on file left 0; slim required (1 + 1) x 15000 = 30000, due 30000 = 2 slim; total 40000; lines keep input order'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale('waived', jsonb_build_array(pg_temp.line('rr', 1, 1, 0)), 'cash')),
  jsonb_build_object(
    'lines', jsonb_build_array(pg_temp.quote_line('rr', 'WIS Round Refill', 1, 3500, 1, 0, 3500)),
    'amount', 3500,
    'depositDue', 0,
    'depositLines', '[]'::jsonb,
    'blockReason', null
  ),
  'deposit-waived customer: depositDue is 0 for every type, so lending needs no deposit'
);

select is(
  pg_temp.call('quote_walk_in_sale', pg_temp.sale('plain', jsonb_build_array(pg_temp.line('rr', 1, 0, 1)), 'cash')) - 'lines',
  '{"amount":3500,"depositDue":0,"depositLines":[],"blockReason":null}'::jsonb,
  'returning more than held: round required max(0, 0 + (0 - 1)) x 20000 = 0, nothing borrowed, so no deposit and no block'
);

select set_config('wrs.mode', 'record', true);
select set_config('wrs.violations', '[{"code":"outer"}]', true);
select app.quote_sale(pg_temp.sale(null, jsonb_build_array(pg_temp.line('bt', 1)), 'cash'));

select is(
  current_setting('wrs.mode') || '|' || current_setting('wrs.violations'),
  'record|[{"code":"outer"}]',
  'quote_sale keeps an outer record-mode context: mode and the outer violation list are restored after its own check'
);

select set_config('wrs.mode', '', true);
select set_config('wrs.violations', '', true);

insert into public.trips (id, rider_id, created_by, loaded_at)
values (pg_temp.did('trip'), pg_temp.did('rider'), pg_temp.did('cash'), '2031-06-01T00:00:00Z');

insert into public.deliveries (id, created_at, trip_id, customer_id, amount, payment_type)
values (pg_temp.did('L3'), '2031-06-01T05:00:00Z', pg_temp.did('trip'), pg_temp.did('plain'), 3000, 'cash');

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
values (pg_temp.did('L3'), pg_temp.did('rr'), 2, 1500);

insert into public.walk_in_sales (id, created_at, drawer_session_id, customer_id, amount, payment_type, voided_at)
values
  (pg_temp.did('L1'), '2031-05-31T16:00:00.000Z', pg_temp.did('drawer'), null, 1000, 'cash', null),
  (pg_temp.did('L2'), '2031-06-01T03:00:00.000Z', pg_temp.did('drawer'), pg_temp.did('plain'), 2000, 'e_wallet', '2031-06-01T04:00:00Z'),
  (pg_temp.did('L4'), '2031-06-02T15:59:59.999Z', pg_temp.did('drawer'), pg_temp.did('plain'), 4000, 'cash', null),
  (pg_temp.did('L7'), '2031-06-02T15:59:59.999Z', pg_temp.did('drawer'), null, 7000, 'cash', null),
  (pg_temp.did('L5'), '2031-06-02T16:00:00.000Z', pg_temp.did('drawer'), null, 5000, 'cash', null),
  (pg_temp.did('L6'), '2031-05-31T15:59:59.999Z', pg_temp.did('drawer'), null, 6000, 'cash', null);

insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
values
  (pg_temp.did('L1'), pg_temp.did('rr'), 1, 500),
  (pg_temp.did('L1'), pg_temp.did('bt'), 2, 250),
  (pg_temp.did('L2'), pg_temp.did('sr'), 1, 2000);

insert into public.voids (id, ref_type, ref_id, reason, requested_by, status, amount)
values
  (gen_random_uuid(), 'delivery', pg_temp.did('L1'), 'pgtap', pg_temp.did('cash'), 'pending', 1000),
  (gen_random_uuid(), 'walk_in_sale', pg_temp.did('L2'), 'pgtap', pg_temp.did('cash'), 'pending', 2000),
  (gen_random_uuid(), 'delivery', pg_temp.did('L3'), 'pgtap', pg_temp.did('cash'), 'pending', 3000),
  (gen_random_uuid(), 'walk_in_sale', pg_temp.did('L4'), 'pgtap', pg_temp.did('cash'), 'rejected', 4000);

create temp table ws_rows (
  label text primary key,
  body jsonb
);

insert into ws_rows (label, body)
select r.label, jsonb_build_object(
  'id', pg_temp.did(r.label),
  'source', r.source,
  'createdAt', r.created_at,
  'customerName', r.customer_name,
  'byName', r.by_name,
  'lines', r.lines,
  'amount', r.amount,
  'paymentType', r.payment_type,
  'voidStatus', r.void_status
)
from (values
  ('L1', 'walk_in', '2031-05-31T16:00:00.000Z', null, 'Cash Tester', jsonb_build_array(pg_temp.feed_line('bt', 'WIS Bottled', 2), pg_temp.feed_line('rr', 'WIS Round Refill', 1)), 1000, 'cash', 'none'),
  ('L2', 'walk_in', '2031-06-01T03:00:00.000Z', 'Plain Buyer', 'Cash Tester', jsonb_build_array(pg_temp.feed_line('sr', 'WIS Slim Refill', 1)), 2000, 'e_wallet', 'voided'),
  ('L3', 'delivery', '2031-06-01T05:00:00.000Z', 'Plain Buyer', 'Rider Tester', jsonb_build_array(pg_temp.feed_line('rr', 'WIS Round Refill', 2)), 3000, 'cash', 'pending'),
  ('L4', 'walk_in', '2031-06-02T15:59:59.999Z', 'Plain Buyer', 'Cash Tester', '[]'::jsonb, 4000, 'cash', 'none'),
  ('L7', 'walk_in', '2031-06-02T15:59:59.999Z', null, 'Cash Tester', '[]'::jsonb, 7000, 'cash', 'none'),
  ('L5', 'walk_in', '2031-06-02T16:00:00.000Z', null, 'Cash Tester', '[]'::jsonb, 5000, 'cash', 'none')
) as r (label, source, created_at, customer_name, by_name, lines, amount, payment_type, void_status);

create function pg_temp.row_of(label text)
returns jsonb
language sql
stable
as $$
  select r.body from ws_rows r where r.label = row_of.label
$$;

create function pg_temp.tie(slot integer)
returns text
language sql
as $$
  select case when (pg_temp.did('L4') > pg_temp.did('L7')) = (tie.slot = 1) then 'L4' else 'L7' end
$$;

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","page":1,"pageSize":"2"}', 'boss', 'owner'),
  jsonb_build_object(
    'items', jsonb_build_array(pg_temp.row_of(pg_temp.tie(1)), pg_temp.row_of(pg_temp.tie(2))),
    'total', 5,
    'page', 1,
    'pageSize', 2,
    'totals', '{"amount":15000,"count":4}'::jsonb
  ),
  'list window Manila 06-01..06-02 (pageSize as a string): L1, L2, L3, L4, L7 match (L6 at 05-31 23:59 and L5 at 06-03 00:00 Manila do not); newest first, the L4/L7 tie broken by id desc; totals skip voided L2: 1000 + 3000 + 4000 + 7000 = 15000 over 4'
);

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","page":2,"pageSize":2}', 'boss', 'owner'),
  jsonb_build_object(
    'items', jsonb_build_array(pg_temp.row_of('L3'), pg_temp.row_of('L2')),
    'total', 5,
    'page', 2,
    'pageSize', 2,
    'totals', '{"amount":15000,"count":4}'::jsonb
  ),
  'list page 2: delivery L3 (rider name, pending delivery void) then walk-in L2 (voided wins over its pending void)'
);

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","page":3,"pageSize":2}', 'boss', 'owner'),
  jsonb_build_object(
    'items', jsonb_build_array(pg_temp.row_of('L1')),
    'total', 5,
    'page', 3,
    'pageSize', 2,
    'totals', '{"amount":15000,"count":4}'::jsonb
  ),
  'list page 3: L1 at Manila 06-01 00:00 (from bound inclusive), no customer, lines by product name, a pending void with ref_type delivery does not match a walk-in'
);

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","page":4,"pageSize":2}', 'boss', 'owner'),
  '{"items":[],"total":5,"page":4,"pageSize":2,"totals":{"amount":15000,"count":4}}'::jsonb,
  'list page past the end: empty items, total still 5'
);

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","source":"delivery"}', 'boss', 'owner'),
  jsonb_build_object('items', jsonb_build_array(pg_temp.row_of('L3')), 'total', 1, 'page', 1, 'pageSize', 25, 'totals', '{"amount":3000,"count":1}'::jsonb),
  'list source delivery: only L3; default page 1, pageSize 25'
);

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","paymentType":"e_wallet"}', 'boss', 'owner'),
  jsonb_build_object('items', jsonb_build_array(pg_temp.row_of('L2')), 'total', 1, 'page', 1, 'pageSize', 25, 'totals', '{"amount":0,"count":0}'::jsonb),
  'list paymentType e_wallet: only voided L2, so totals are 0 over 0'
);

select is(
  pg_temp.call('list_sales', '{"from":"2031-06-01","to":"2031-06-02","source":"","paymentType":"","page":"","pageSize":"","q":""}', 'boss', 'owner') - 'items',
  '{"total":5,"page":1,"pageSize":25,"totals":{"amount":15000,"count":4}}'::jsonb,
  'list: empty-string query values mean absent'
);

select is(
  pg_temp.ids(pg_temp.call('list_sales', '{"from":"2031-06-02"}', 'boss', 'owner')),
  jsonb_build_array(pg_temp.did('L5'), pg_temp.did(pg_temp.tie(1)), pg_temp.did(pg_temp.tie(2))),
  'list from 06-02 only: L5 (Manila 06-03) then the L4/L7 tie'
);

select is(
  pg_temp.call('list_sales', q.query, 'boss', 'owner'),
  pg_temp.invalid(q.field),
  format('list_sales with query %s fails salesListQuerySchema with 400 field %s', q.query, q.field)
)
from (values
  ('{"page":0}'::jsonb, 'page'),
  ('{"page":"1.5"}'::jsonb, 'page'),
  ('{"pageSize":101}'::jsonb, 'pageSize'),
  ('{"pageSize":"abc"}'::jsonb, 'pageSize'),
  (jsonb_build_object('q', repeat('x', 101)), 'q'),
  ('{"from":"2031-02-30"}'::jsonb, 'from'),
  ('{"to":"June 1"}'::jsonb, 'to'),
  ('{"paymentType":"card"}'::jsonb, 'paymentType'),
  ('{"source":"shop"}'::jsonb, 'source')
) as q (query, field);

select * from finish();
rollback;

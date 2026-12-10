begin;
create extension if not exists pgtap with schema extensions;

select plan(77);

create temp table trt_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into trt_ids (label) values (cid.label) on conflict do nothing;
  select i.id from trt_ids i where i.label = cid.label;
$$;

create temp table trt_tokens (
  label text primary key,
  value text not null
);

insert into trt_tokens (label, value)
values ('tok', 'trt' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok()
returns text
language sql
stable
as $$
  select t.value from trt_tokens t where t.label = 'tok'
$$;

create function pg_temp.call(persona text, active_role text, statement text, is_internal boolean default false)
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
  else
    perform pg_temp.as_employee(pg_temp.cid(persona), active_role);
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

create function pg_temp.trips(persona text, active_role text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.call(trips.persona, trips.active_role, format('select api.list_trips(%L::jsonb)', trips.query))
$$;

create function pg_temp.trip(persona text, active_role text, trip_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.call(trip.persona, trip.active_role, format('select api.get_trip(%L::uuid)', trip.trip_id))
$$;

create function pg_temp.deliveries(persona text, active_role text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.call(deliveries.persona, deliveries.active_role, format('select api.list_deliveries(%L::jsonb)', deliveries.query))
$$;

create function pg_temp.lock(persona text, trip_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.call(lock.persona, 'rider', format('select jsonb_build_object(''id'', t.id, ''status'', t.status) from app.lock_open_trip(%L::uuid) t', lock.trip_id), true)
$$;

create function pg_temp.ids(body jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(item -> 'id' order by n), '[]'::jsonb)
  from jsonb_array_elements(body -> 'items') with ordinality as e (item, n)
$$;

create function pg_temp.page(body jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_array(body -> 'total', body -> 'page', body -> 'pageSize')
$$;

create function pg_temp.uids(variadic labels text[])
returns jsonb
language sql
as $$
  select jsonb_agg(to_jsonb(pg_temp.cid(l)) order by n) from unnest(labels) with ordinality as u (l, n)
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'auth.role_forbidden', 'status', 403, 'message', 'Your role can''t do this.')
$$;

create function pg_temp.not_held()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.')
$$;

create function pg_temp.not_owner()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'trip.not_owner', 'status', 403, 'message', 'This trip belongs to another rider.')
$$;

create function pg_temp.empty_page()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'page', 1, 'pageSize', 25)
$$;

create temp table trt_people (
  label text primary key,
  role public.role not null,
  first_name text not null,
  last_name text not null
);

insert into trt_people (label, role, first_name, last_name)
values
  ('owner', 'owner', 'Olive', 'Tester'),
  ('cashier', 'cashier', 'Cass', 'Tester'),
  ('rider_a', 'rider', 'Ramon', 'Tester'),
  ('rider_b', 'rider', 'Rita', 'Tester'),
  ('washer', 'washer', 'Wade', 'Tester');

do $$
declare
  person record;
begin
  for person in select p.label from trt_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Trt_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.cid(p.label), 'Trt_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, p.last_name
from trt_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from trt_people p;

insert into public.products (id, name, kind)
values
  (pg_temp.cid('p1'), 'Alpha ' || pg_temp.tok(), 'refill'),
  (pg_temp.cid('p2'), 'bravo ' || pg_temp.tok(), 'refill'),
  (pg_temp.cid('p3'), 'Charlie ' || pg_temp.tok(), 'refill');

insert into public.prices (product_id, amount, effective_from)
values
  (pg_temp.cid('p1'), 2500, '2030-01-01T00:00:00.000Z'),
  (pg_temp.cid('p1'), 3000, '2030-07-01T00:00:00.000Z'),
  (pg_temp.cid('p3'), 1200, '2030-06-15T04:00:00.000Z');

insert into public.customers (id, first_name, last_name, phone, address)
values
  (pg_temp.cid('c1'), 'Cleo', pg_temp.tok(), pg_temp.tok() || '-1', 'Purok 1'),
  (pg_temp.cid('c2'), 'Dina', pg_temp.tok(), pg_temp.tok() || '-2', 'Purok 2');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.cid('session'), pg_temp.cid('cashier'), '2030-06-15T00:00:00.000Z', 0);

insert into public.trips (id, rider_id, created_by, status, loaded_at, ended_at, returned_at, cash_remitted, received_by, received_drawer_session_id, reconciled_by, reconciled_at, created_at, updated_at)
values
  (pg_temp.cid('trip_a'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), 'returned', '2030-06-14T23:30:00.000Z', '2030-06-15T08:00:00.000Z', '2030-06-15T09:00:00.000Z', 3000, pg_temp.cid('cashier'), pg_temp.cid('session'), null, null, '2030-06-14T23:30:00.000Z', '2030-06-15T09:00:00.123Z'),
  (pg_temp.cid('trip_b'), pg_temp.cid('rider_b'), pg_temp.cid('cashier'), 'open', '2030-06-15T00:00:00.000Z', null, null, null, null, null, null, null, '2030-06-15T00:00:00.000Z', '2030-06-15T00:00:00.000Z'),
  (pg_temp.cid('trip_c'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), 'reconciled', '2030-06-13T16:00:00.000Z', null, null, 0, pg_temp.cid('cashier'), null, pg_temp.cid('owner'), '2030-06-14T10:00:00.000Z', '2030-06-13T16:00:00.000Z', '2030-06-14T10:00:00.000Z'),
  (pg_temp.cid('trip_d'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), 'reconciled', '2030-06-14T15:59:59.999Z', null, null, 0, pg_temp.cid('cashier'), null, pg_temp.cid('owner'), '2030-06-14T18:00:00.000Z', '2030-06-14T15:59:59.999Z', '2030-06-14T18:00:00.000Z'),
  (pg_temp.cid('trip_e'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), 'returned', '2030-06-14T15:59:59.999Z', null, null, 0, pg_temp.cid('cashier'), null, null, null, '2030-06-14T15:59:59.999Z', '2030-06-14T15:59:59.999Z');

insert into public.trip_lines (trip_id, product_id, loaded, returned_full, returned_empty)
values
  (pg_temp.cid('trip_a'), pg_temp.cid('p1'), 10, 3, 4),
  (pg_temp.cid('trip_a'), pg_temp.cid('p2'), 5, null, null),
  (pg_temp.cid('trip_a'), pg_temp.cid('p3'), 1, 0, 0),
  (pg_temp.cid('trip_b'), pg_temp.cid('p1'), 2, null, null);

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, voided_at, created_at, updated_at)
values
  (pg_temp.cid('d1'), pg_temp.cid('trip_a'), pg_temp.cid('c1'), 1500, 'cash', null, '2030-06-15T00:00:00.000Z', '2030-06-15T00:00:00.000Z'),
  (pg_temp.cid('d2'), pg_temp.cid('trip_a'), pg_temp.cid('c1'), 2000, 'credit', null, '2030-06-15T01:00:00.000Z', '2030-06-15T01:00:00.000Z'),
  (pg_temp.cid('d3'), pg_temp.cid('trip_a'), pg_temp.cid('c1'), 999, 'cash', '2030-06-15T02:30:00.000Z', '2030-06-15T02:00:00.000Z', '2030-06-15T02:30:00.000Z'),
  (pg_temp.cid('d4'), pg_temp.cid('trip_a'), pg_temp.cid('c2'), 700, 'e_wallet', null, '2030-06-15T03:00:00.000Z', '2030-06-15T03:00:00.000Z'),
  (pg_temp.cid('d5'), pg_temp.cid('trip_b'), pg_temp.cid('c2'), 400, 'cash', null, '2030-06-15T01:30:00.000Z', '2030-06-15T01:30:00.000Z');

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price, empties_collected)
values
  (pg_temp.cid('d1'), pg_temp.cid('p1'), 3, 500, 2),
  (pg_temp.cid('d1'), pg_temp.cid('p2'), 1, 0, 0),
  (pg_temp.cid('d2'), pg_temp.cid('p3'), 2, 100, 0),
  (pg_temp.cid('d2'), pg_temp.cid('p1'), 4, 500, 1),
  (pg_temp.cid('d3'), pg_temp.cid('p1'), 2, 500, 5),
  (pg_temp.cid('d4'), pg_temp.cid('p2'), 2, 350, 0);

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by, method, trip_id, drawer_session_id, ref_type, ref_id)
values
  (pg_temp.cid('e1'), pg_temp.cid('c1'), 'round', 2, 400, 'collected', pg_temp.cid('rider_a'), 'cash', pg_temp.cid('trip_a'), null, 'delivery', pg_temp.cid('d1')),
  (pg_temp.cid('e2'), pg_temp.cid('c1'), 'round', 1, 300, 'collected', pg_temp.cid('rider_a'), 'e_wallet', pg_temp.cid('trip_a'), null, 'delivery', pg_temp.cid('d1')),
  (pg_temp.cid('e3'), pg_temp.cid('c1'), 'round', 1, 100, 'refunded', pg_temp.cid('rider_a'), 'cash', pg_temp.cid('trip_a'), null, null, null),
  (pg_temp.cid('e4'), pg_temp.cid('c1'), 'round', 1, 50, 'refunded', pg_temp.cid('cashier'), 'cash', pg_temp.cid('trip_a'), pg_temp.cid('session'), null, null),
  (pg_temp.cid('e5'), pg_temp.cid('c2'), 'round', 1, 250, 'collected', pg_temp.cid('rider_a'), 'cash', pg_temp.cid('trip_a'), null, null, null);

insert into public.payments (id, customer_id, amount, collected_by, source, trip_id, method, voided_at)
values
  (pg_temp.cid('pm1'), pg_temp.cid('c1'), 800, pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip_a'), 'cash', null),
  (pg_temp.cid('pm2'), pg_temp.cid('c1'), 1000, pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip_a'), 'cash', '2030-06-15T02:00:00.000Z'),
  (pg_temp.cid('pm3'), pg_temp.cid('c1'), 600, pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip_a'), 'e_wallet', null);

insert into public.shortages (id, employee_id, source, ref_id, cash, dismissed_at)
values
  (pg_temp.cid('s1'), pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip_a'), 150, null),
  (pg_temp.cid('s2'), pg_temp.cid('rider_b'), 'trip', pg_temp.cid('trip_b'), 100, '2030-06-15T02:00:00.000Z');

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

create temp table trt_expected (
  label text primary key,
  value jsonb not null
);

insert into trt_expected (label, value)
values
  ('trip_a', jsonb_build_object(
    'id', pg_temp.cid('trip_a'),
    'riderId', pg_temp.cid('rider_a'),
    'riderName', 'Ramon Tester',
    'createdBy', pg_temp.cid('cashier'),
    'createdByName', 'Cass Tester',
    'status', 'returned',
    'loadedAt', '2030-06-14T23:30:00.000Z',
    'endedAt', '2030-06-15T08:00:00.000Z',
    'returnedAt', '2030-06-15T09:00:00.000Z',
    'receivedBy', pg_temp.cid('cashier'),
    'receivedByName', 'Cass Tester',
    'receivedDrawerSessionId', pg_temp.cid('session'),
    'reconciledBy', null,
    'reconciledByName', null,
    'reconciledAt', null,
    'expectedCash', 2850,
    'cashRemitted', 3000,
    'cashVariance', 150,
    'createdAt', '2030-06-14T23:30:00.000Z',
    'updatedAt', '2030-06-15T09:00:00.123Z'
  )),
  ('trip_a_lines', jsonb_build_array(
    jsonb_build_object('productId', pg_temp.cid('p1'), 'productName', 'Alpha ' || pg_temp.tok(), 'unitPrice', 2500, 'loaded', 10, 'delivered', 7, 'remaining', 3, 'expectedFull', 3, 'returnedFull', 3, 'emptiesCollected', 3, 'returnedEmpty', 4, 'varianceFull', 0, 'varianceEmpty', 1),
    jsonb_build_object('productId', pg_temp.cid('p2'), 'productName', 'bravo ' || pg_temp.tok(), 'unitPrice', 0, 'loaded', 5, 'delivered', 3, 'remaining', 2, 'expectedFull', 2, 'returnedFull', null, 'emptiesCollected', 0, 'returnedEmpty', null, 'varianceFull', null, 'varianceEmpty', null),
    jsonb_build_object('productId', pg_temp.cid('p3'), 'productName', 'Charlie ' || pg_temp.tok(), 'unitPrice', 1200, 'loaded', 1, 'delivered', 2, 'remaining', -1, 'expectedFull', 0, 'returnedFull', 0, 'emptiesCollected', 0, 'returnedEmpty', 0, 'varianceFull', 0, 'varianceEmpty', 0)
  )),
  ('d1', jsonb_build_object(
    'id', pg_temp.cid('d1'),
    'tripId', pg_temp.cid('trip_a'),
    'customerId', pg_temp.cid('c1'),
    'customerName', 'Cleo ' || pg_temp.tok(),
    'riderName', 'Ramon Tester',
    'amount', 1500,
    'paymentType', 'cash',
    'depositCollected', 700,
    'voidedAt', null,
    'createdAt', '2030-06-15T00:00:00.000Z',
    'updatedAt', '2030-06-15T00:00:00.000Z',
    'lines', jsonb_build_array(
      jsonb_build_object('productId', pg_temp.cid('p1'), 'productName', 'Alpha ' || pg_temp.tok(), 'qty', 3, 'unitPrice', 500, 'emptiesCollected', 2),
      jsonb_build_object('productId', pg_temp.cid('p2'), 'productName', 'bravo ' || pg_temp.tok(), 'qty', 1, 'unitPrice', 0, 'emptiesCollected', 0)
    )
  ));

create function pg_temp.expected(label text)
returns jsonb
language sql
stable
as $$
  select e.value from trt_expected e where e.label = expected.label
$$;

create function pg_temp.mid(a text, b text)
returns jsonb
language sql
as $$
  select jsonb_build_array(greatest(pg_temp.cid(a), pg_temp.cid(b)), least(pg_temp.cid(a), pg_temp.cid(b)))
$$;

select is(
  (select relname || ':' || array_to_string(reloptions, ',') from pg_class where oid = 'app.trip_v'::regclass),
  'trip_v:security_invoker=true',
  'trip_v is security_invoker'
);

select is(
  (select relname || ':' || array_to_string(reloptions, ',') from pg_class where oid = 'app.delivery_v'::regclass),
  'delivery_v:security_invoker=true',
  'delivery_v is security_invoker'
);

select is(
  array[
    has_table_privilege('authenticated', 'app.trip_v', 'select'),
    has_table_privilege('authenticated', 'app.delivery_v', 'select'),
    has_table_privilege('anon', 'app.trip_v', 'select'),
    has_function_privilege('authenticated', 'app.lock_open_trip(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.get_trip_detail(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.delivered_by_product(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.with_lines(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.trip_json(app.trip_v)', 'execute'),
    has_function_privilege('authenticated', 'app.delivery_json(app.delivery_v)', 'execute'),
    has_function_privilege('anon', 'api.list_trips(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.get_trip(uuid)', 'execute'),
    has_function_privilege('anon', 'api.list_deliveries(jsonb)', 'execute')
  ],
  array[false, false, false, false, false, false, false, false, false, false, false, false],
  'grants: views and internal helpers closed to anon/authenticated; wrappers closed to anon'
);

select is(
  array[
    has_function_privilege('authenticated', 'api.list_trips(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.get_trip(uuid)', 'execute'),
    has_function_privilege('authenticated', 'api.list_deliveries(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.list_trips(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.get_trip(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.list_deliveries(jsonb)', 'execute')
  ],
  array[true, true, true, true, true, true],
  'grants: authenticated executes the three wrappers and the app functions they call'
);

select is(
  (select array_agg(n.nspname || '.' || p.proname || ':' || p.prosecdef || ':' || p.provolatile::text order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (('app', 'get_trip'), ('app', 'list_trips'), ('app', 'list_deliveries'), ('app', 'get_trip_detail'), ('app', 'lock_open_trip'), ('api', 'get_trip'), ('api', 'list_trips'), ('api', 'list_deliveries'))),
  array['api.get_trip:false:s', 'api.list_deliveries:false:s', 'api.list_trips:false:s', 'app.get_trip:true:s', 'app.get_trip_detail:true:s', 'app.list_deliveries:true:s', 'app.list_trips:true:s', 'app.lock_open_trip:true:v'],
  'app functions are security definer, api wrappers invoker; reads stable, lock_open_trip volatile (for update)'
);

select is(
  (select jsonb_object_agg(x.product_id, jsonb_build_array(x.delivered, x.empties_collected)) from app.delivered_by_product(pg_temp.cid('trip_a')) x),
  jsonb_build_object(pg_temp.cid('p1')::text, jsonb_build_array(7, 3), pg_temp.cid('p2')::text, jsonb_build_array(3, 0), pg_temp.cid('p3')::text, jsonb_build_array(2, 0)),
  'delivered_by_product trip_a: p1 = d1 3 + d2 4 = 7 (voided d3 2 excluded), empties 2 + 1 = 3 (d3 5 excluded); p2 = d1 1 + d4 2 = 3, empties 0; p3 = d2 2, empties 0'
);

select is(
  (select count(*)::int from app.delivered_by_product(pg_temp.cid('trip_c'))),
  0,
  'delivered_by_product: trip with no deliveries returns no rows'
);

select is(
  (select jsonb_build_array(v.expected_cash, v.cash_remitted, v.cash_variance) from app.trip_v v where v.id = pg_temp.cid('trip_a')),
  jsonb_build_array(2850, 3000, 150),
  'trip_v trip_a expected cash = cash deliveries 1500 (d3 voided, d2 credit, d4 e_wallet out) + cash deposits collected 400 + 250 (e2 e_wallet out) - cash refunds with no drawer 100 (e4 drawer refund out) + cash payments 800 (pm2 voided, pm3 e_wallet out) = 2850; variance 3000 - 2850 = 150'
);

select is(
  (select jsonb_build_array(v.expected_cash, v.cash_remitted, v.cash_variance) from app.trip_v v where v.id = pg_temp.cid('trip_b')),
  jsonb_build_array(400, null, null),
  'trip_v trip_b: expected 400 (d5 cash); remitted null -> variance null'
);

select is(
  (select jsonb_build_array(v.expected_cash, v.cash_variance, v.reconciled_by_name, v.received_by_name) from app.trip_v v where v.id = pg_temp.cid('trip_c')),
  jsonb_build_array(0, 0, 'Olive Tester', 'Cass Tester'),
  'trip_v trip_c: nothing collected -> expected 0, remitted 0 -> variance 0; reconciled/received names joined'
);

select is(
  (select v.deposit_collected from app.delivery_v v where v.id = pg_temp.cid('d1')),
  700::bigint,
  'delivery_v d1 deposit_collected = collected entries referencing d1 of any method: 400 cash + 300 e_wallet = 700'
);

select is(
  jsonb_build_array(app.with_lines('[]'::jsonb), app.with_lines(null)),
  jsonb_build_array('[]'::jsonb, '[]'::jsonb),
  'with_lines: empty and null input -> []'
);

select is(
  app.with_lines(jsonb_build_array(jsonb_build_object('id', pg_temp.cid('d5'), 'marker', 1), jsonb_build_object('id', pg_temp.cid('d2'), 'marker', 2))),
  jsonb_build_array(
    jsonb_build_object('id', pg_temp.cid('d5'), 'marker', 1, 'lines', '[]'::jsonb),
    jsonb_build_object('id', pg_temp.cid('d2'), 'marker', 2, 'lines', jsonb_build_array(
      jsonb_build_object('productId', pg_temp.cid('p1'), 'productName', 'Alpha ' || pg_temp.tok(), 'qty', 4, 'unitPrice', 500, 'emptiesCollected', 1),
      jsonb_build_object('productId', pg_temp.cid('p3'), 'productName', 'Charlie ' || pg_temp.tok(), 'qty', 2, 'unitPrice', 100, 'emptiesCollected', 0)
    ))
  ),
  'with_lines keeps input order and row keys; d5 has no lines -> []; d2 lines by product name (Alpha before Charlie, inserted p3 first)'
);

select is(
  (select r - 'lines' - 'deliveries' - 'hasShortage' from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  pg_temp.expected('trip_a'),
  'get_trip trip_a as owner: trip fields with every timestamp in .000Z form, expectedCash 2850, cashVariance 150, reconciled* null'
);

select is(
  (select r -> 'lines' from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  pg_temp.expected('trip_a_lines'),
  'get_trip trip_a lines (order Alpha, bravo, Charlie case-insensitive): p1 unitPrice 2500 (06-15 now < 3000 at 07-01), delivered 7, remaining 10-7 = 3, expectedFull 3, varianceFull 3-3 = 0, varianceEmpty 4-3 = 1; p2 no price -> 0, returned null -> variances null; p3 price effective exactly now -> 1200, delivered 2 > loaded 1 -> remaining -1, expectedFull greatest(0,-1) = 0'
);

select is(
  (select pg_temp.ids(jsonb_build_object('items', r -> 'deliveries')) from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  pg_temp.uids('d1', 'd2', 'd3', 'd4'),
  'get_trip trip_a deliveries ordered by createdAt asc, voided d3 included'
);

select is(
  (select r -> 'deliveries' -> 0 from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  pg_temp.expected('d1'),
  'get_trip trip_a first delivery d1 has the full delivery shape with its lines'
);

select is(
  (select r -> 'hasShortage' from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  'true'::jsonb,
  'get_trip trip_a hasShortage true (s1 source trip, not dismissed)'
);

select is(
  (select jsonb_build_array(r -> 'hasShortage', r -> 'expectedCash', r -> 'cashRemitted', r -> 'cashVariance', r -> 'endedAt', r -> 'receivedByName') from pg_temp.trip('cashier', 'cashier', pg_temp.cid('trip_b')) r),
  jsonb_build_array(false, 400, null, null, null, null),
  'get_trip trip_b as cashier (another rider''s trip allowed): only shortage s2 dismissed -> hasShortage false; expected 400; open trip nulls'
);

select is(
  (select jsonb_build_array(r -> 'lines', r -> 'deliveries') from pg_temp.trip('cashier', 'cashier', pg_temp.cid('trip_b')) r),
  jsonb_build_array(
    jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p1'), 'productName', 'Alpha ' || pg_temp.tok(), 'unitPrice', 2500, 'loaded', 2, 'delivered', 0, 'remaining', 2, 'expectedFull', 2, 'returnedFull', null, 'emptiesCollected', 0, 'returnedEmpty', null, 'varianceFull', null, 'varianceEmpty', null)),
    jsonb_build_array(jsonb_build_object(
      'id', pg_temp.cid('d5'), 'tripId', pg_temp.cid('trip_b'), 'customerId', pg_temp.cid('c2'), 'customerName', 'Dina ' || pg_temp.tok(), 'riderName', 'Rita Tester',
      'amount', 400, 'paymentType', 'cash', 'depositCollected', 0, 'voidedAt', null, 'createdAt', '2030-06-15T01:30:00.000Z', 'updatedAt', '2030-06-15T01:30:00.000Z', 'lines', '[]'::jsonb
    ))
  ),
  'get_trip trip_b lines: no deliveries on p1 -> delivered 0, remaining 2; d5 without lines -> lines [] and depositCollected 0'
);

select is(
  (select r -> 'id' from pg_temp.trip('rider_a', 'rider', pg_temp.cid('trip_a')) r),
  to_jsonb(pg_temp.cid('trip_a')),
  '★ get_trip (trip.ts:157): rider sees own trip'
);

select is(
  pg_temp.trip('rider_b', 'rider', pg_temp.cid('trip_a')),
  pg_temp.not_owner(),
  '★ get_trip (trip.ts:157): rider on another rider''s trip -> 403 trip.not_owner'
);

select is(
  pg_temp.trip('owner', 'owner', gen_random_uuid()),
  jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Trip not found.'),
  'get_trip unknown id -> 404 not_found "Trip not found."'
);

select is(
  pg_temp.trip('rider_b', 'rider', gen_random_uuid()),
  jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Trip not found.'),
  'get_trip unknown id as rider -> 404 before the owner check'
);

select is(pg_temp.trip('washer', 'washer', pg_temp.cid('trip_a')), pg_temp.forbidden(), 'get_trip gate: washer -> 403 auth.role_forbidden');

select is(pg_temp.trip('cashier', 'owner', pg_temp.cid('trip_a')), pg_temp.not_held(), 'get_trip gate: cashier claiming owner -> 403 auth.role_not_held');

select is(pg_temp.trip('anon', null, pg_temp.cid('trip_a')), jsonb_build_object('error', '42501'), 'get_trip: anon has no execute -> 42501');

select is(
  (select r - 'lines' - 'deliveries' - 'hasShortage' from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  (select r -> 'items' -> 0 from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'))) r),
  'list_trips item equals the get_trip header (no lines, deliveries or hasShortage)'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'))) r),
  jsonb_build_array(pg_temp.cid('trip_a')) || pg_temp.mid('trip_d', 'trip_e') || pg_temp.uids('trip_c') || jsonb_build_array(4, 1, 25),
  'list_trips owner riderId=rider_a: loadedAt desc, trip_d/trip_e tie broken by id desc; total 4, defaults page 1 pageSize 25'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('rider_a', 'rider', '{}'::jsonb) r),
  jsonb_build_array(pg_temp.cid('trip_a')) || pg_temp.mid('trip_d', 'trip_e') || pg_temp.uids('trip_c'),
  '★ list_trips (trip.ts:170): rider with no filter sees only own trips'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('rider_a', 'rider', jsonb_build_object('riderId', pg_temp.cid('rider_b'))) r),
  jsonb_build_array(pg_temp.cid('trip_a')) || pg_temp.mid('trip_d', 'trip_e') || pg_temp.uids('trip_c'),
  '★ list_trips (trip.ts:170): rider asking for riderId=rider_b is forced back to own trips'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.trips('rider_b', 'rider', '{}'::jsonb) r),
  pg_temp.uids('trip_b') || jsonb_build_array(1, 1, 25),
  '★ list_trips: rider_b sees only trip_b'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_b'))) r),
  pg_temp.uids('trip_b'),
  'list_trips cashier honours riderId filter (non-rider branch)'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'status', 'reconciled')) r),
  pg_temp.uids('trip_d', 'trip_c'),
  'list_trips status=reconciled: trip_d (06-14T15:59:59.999Z) before trip_c (06-13T16:00Z)'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'from', '2030-06-15')) r),
  pg_temp.uids('trip_a'),
  'list_trips from=2030-06-15: loadedAt >= Manila 06-15 00:00 = 2030-06-14T16:00Z keeps trip_a (23:30Z), drops trip_d/e (15:59:59.999Z)'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'from', '2030-06-14', 'to', '2030-06-14')) r),
  pg_temp.mid('trip_d', 'trip_e') || pg_temp.uids('trip_c'),
  'list_trips from=to=2030-06-14: [06-13T16:00Z, 06-14T16:00Z) keeps trip_c at the inclusive start and trip_d/e 1 ms before the exclusive end'
);

select is(
  (select pg_temp.ids(r) from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'to', '2030-06-13')) r),
  '[]'::jsonb,
  'list_trips to=2030-06-13: loadedAt < 2030-06-13T16:00Z excludes trip_c loaded exactly at that instant'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.trips('rider_a', 'rider', jsonb_build_object('page', 2, 'pageSize', 2)) r),
  pg_temp.mid('trip_d', 'trip_e') -> 1 || pg_temp.uids('trip_c') || jsonb_build_array(4, 2, 2),
  'list_trips page 2 of size 2: items 3-4 (lower-id tie, trip_c); total stays 4'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.trips('rider_a', 'rider', jsonb_build_object('page', '2', 'pageSize', '3')) r),
  pg_temp.uids('trip_c') || jsonb_build_array(4, 2, 3),
  'list_trips page/pageSize as strings "2"/"3" (zod coerce): item 4 only'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.trips('rider_a', 'rider', jsonb_build_object('page', 3, 'pageSize', 2)) r),
  jsonb_build_array(4, 3, 2),
  'list_trips page past the end: items [] with total 4'
);

select is(
  (select pg_temp.page(r) from pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'page', '', 'pageSize', '', 'status', '', 'from', '', 'to', '', 'q', ' ' || repeat('x', 100) || ' ')) r),
  jsonb_build_array(4, 1, 25),
  'list_trips: empty strings mean absent; q of 100 chars after btrim is valid and ignored by the filter'
);

select is(
  pg_temp.trips('rider_b', 'rider', jsonb_build_object('status', 'reconciled')),
  pg_temp.empty_page(),
  'list_trips empty result: {items: [], total: 0, page: 1, pageSize: 25}'
);

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('pageSize', 101)), pg_temp.invalid('pageSize'), 'list_trips pageSize 101 -> 400 pageSize');

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('page', 0)), pg_temp.invalid('page'), 'list_trips page 0 -> 400 page');

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('q', repeat('x', 101))), pg_temp.invalid('q'), 'list_trips q of 101 chars -> 400 q');

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('from', '2030-02-30')), pg_temp.invalid('from'), 'list_trips from 2030-02-30 (not a date) -> 400 from');

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('to', '2030-6-01')), pg_temp.invalid('to'), 'list_trips to 2030-6-01 (not YYYY-MM-DD) -> 400 to');

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('status', 'closed')), pg_temp.invalid('status'), 'list_trips status outside the trip_status enum -> 400 status');

select is(pg_temp.trips('owner', 'owner', jsonb_build_object('riderId', 'nope')), pg_temp.invalid('riderId'), 'list_trips riderId not a uuid -> 400 riderId');

select is(pg_temp.trips('washer', 'washer', '{}'::jsonb), pg_temp.forbidden(), 'list_trips gate: washer -> 403 auth.role_forbidden');

select is(pg_temp.trips('cashier', 'owner', '{}'::jsonb), pg_temp.not_held(), 'list_trips gate: cashier claiming owner -> 403 auth.role_not_held');

select is(pg_temp.trips('anon', null, '{}'::jsonb), jsonb_build_object('error', '42501'), 'list_trips: anon has no execute -> 42501');

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.deliveries('owner', 'owner', jsonb_build_object('tripId', pg_temp.cid('trip_a'))) r),
  pg_temp.uids('d4', 'd3', 'd2', 'd1') || jsonb_build_array(4, 1, 25),
  'list_deliveries owner tripId=trip_a: createdAt desc, voided d3 included; total 4'
);

select is(
  (select r -> 'items' -> 3 from pg_temp.deliveries('owner', 'owner', jsonb_build_object('tripId', pg_temp.cid('trip_a'))) r),
  pg_temp.expected('d1'),
  'list_deliveries item d1: full delivery shape, depositCollected 700, lines Alpha then bravo'
);

select is(
  (select jsonb_build_array(r -> 'items' -> 1 -> 'voidedAt', r -> 'items' -> 1 -> 'lines' -> 0 -> 'emptiesCollected', r -> 'items' -> 0 -> 'paymentType', r -> 'items' -> 2 -> 'depositCollected') from pg_temp.deliveries('owner', 'owner', jsonb_build_object('tripId', pg_temp.cid('trip_a'))) r),
  jsonb_build_array('2030-06-15T02:30:00.000Z', 5, 'e_wallet', 0),
  'list_deliveries: d3 voidedAt in .000Z form with its own lines; d4 e_wallet; d2 no deposit -> 0'
);

select is(
  (select pg_temp.ids(r) from pg_temp.deliveries('owner', 'owner', jsonb_build_object('customerId', pg_temp.cid('c2'))) r),
  pg_temp.uids('d4', 'd5'),
  'list_deliveries owner customerId=c2 across riders: d4 (03:00) then d5 (01:30)'
);

select is(
  (select pg_temp.ids(r) from pg_temp.deliveries('cashier', 'cashier', jsonb_build_object('tripId', pg_temp.cid('trip_b'))) r),
  pg_temp.uids('d5'),
  'list_deliveries cashier may filter on another rider''s trip'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) from pg_temp.deliveries('rider_a', 'rider', '{}'::jsonb) r),
  pg_temp.uids('d4', 'd3', 'd2', 'd1') || jsonb_build_array(4, 1, 25),
  '★ list_deliveries (delivery.ts:200): rider sees only deliveries on own trips'
);

select is(
  (select pg_temp.ids(r) from pg_temp.deliveries('rider_b', 'rider', '{}'::jsonb) r),
  pg_temp.uids('d5'),
  '★ list_deliveries: rider_b sees only d5'
);

select is(
  (select pg_temp.ids(r) from pg_temp.deliveries('rider_a', 'rider', jsonb_build_object('customerId', pg_temp.cid('c2'))) r),
  pg_temp.uids('d4'),
  '★ list_deliveries: rider customerId=c2 still limited to own trips (d5 is rider_b''s)'
);

select is(
  pg_temp.deliveries('rider_a', 'rider', jsonb_build_object('tripId', pg_temp.cid('trip_b'))),
  pg_temp.not_owner(),
  '★ list_deliveries (delivery.ts:202-206): rider tripId of another rider -> 403 trip.not_owner'
);

select is(
  pg_temp.deliveries('rider_a', 'rider', jsonb_build_object('tripId', gen_random_uuid())),
  pg_temp.empty_page(),
  '★ list_deliveries: rider tripId of no trip -> no 403, empty page'
);

select is(
  pg_temp.deliveries('owner', 'owner', jsonb_build_object('tripId', pg_temp.cid('trip_c'))),
  pg_temp.empty_page(),
  'list_deliveries trip with no deliveries -> {items: [], total: 0, page: 1, pageSize: 25}'
);

select is(
  (select pg_temp.ids(r) || pg_temp.page(r) || jsonb_build_array(jsonb_array_length(r -> 'items' -> 0 -> 'lines')) from pg_temp.deliveries('owner', 'owner', jsonb_build_object('tripId', pg_temp.cid('trip_a'), 'page', 2, 'pageSize', 3)) r),
  pg_temp.uids('d1') || jsonb_build_array(4, 2, 3, 2),
  'list_deliveries page 2 of size 3: d1 alone, lines attached after paging (2 lines), total 4'
);

select is(pg_temp.deliveries('owner', 'owner', jsonb_build_object('customerId', 'bad')), pg_temp.invalid('customerId'), 'list_deliveries customerId not a uuid -> 400 customerId');

select is(pg_temp.deliveries('owner', 'owner', jsonb_build_object('tripId', 'bad')), pg_temp.invalid('tripId'), 'list_deliveries tripId not a uuid -> 400 tripId');

select is(pg_temp.deliveries('owner', 'owner', jsonb_build_object('pageSize', 0)), pg_temp.invalid('pageSize'), 'list_deliveries pageSize 0 -> 400 pageSize');

select is(pg_temp.deliveries('washer', 'washer', '{}'::jsonb), pg_temp.forbidden(), 'list_deliveries gate: washer -> 403 auth.role_forbidden');

select is(pg_temp.deliveries('rider_a', 'owner', '{}'::jsonb), pg_temp.not_held(), 'list_deliveries gate: rider claiming owner -> 403 auth.role_not_held');

select is(pg_temp.deliveries('anon', null, '{}'::jsonb), jsonb_build_object('error', '42501'), 'list_deliveries: anon has no execute -> 42501');

select is(
  pg_temp.lock('rider_b', pg_temp.cid('trip_b')),
  jsonb_build_object('id', pg_temp.cid('trip_b'), 'status', 'open'),
  'lock_open_trip: own open trip -> returns the trips row'
);

select is(
  pg_temp.lock('rider_a', pg_temp.cid('trip_b')),
  pg_temp.not_owner(),
  'lock_open_trip: another rider''s trip -> 403 trip.not_owner'
);

select is(
  pg_temp.lock('rider_a', gen_random_uuid()),
  jsonb_build_object('error', 'reference.not_found', 'status', 422, 'message', 'Trip not found.', 'details', jsonb_build_object('field', 'tripId')),
  'lock_open_trip: unknown trip -> 422 reference.not_found {field: tripId}'
);

select is(
  pg_temp.lock('rider_a', pg_temp.cid('trip_a')),
  jsonb_build_object('error', 'trip.not_open', 'status', 409, 'message', 'This trip is no longer open.', 'details', jsonb_build_object('tripId', pg_temp.cid('trip_a'), 'status', 'returned')),
  'lock_open_trip strict mode: own returned trip -> 409 trip.not_open {tripId, status}'
);

select set_config('wrs.mode', 'record', true), set_config('wrs.violations', '[]', true);

select is(
  pg_temp.lock('rider_a', pg_temp.cid('trip_a')),
  jsonb_build_object('id', pg_temp.cid('trip_a'), 'status', 'returned'),
  'lock_open_trip record mode: own returned trip -> no raise, returns the row'
);

select is(
  current_setting('wrs.violations')::jsonb,
  jsonb_build_array(jsonb_build_object('code', 'trip.not_open', 'message', 'This trip is no longer open.', 'details', jsonb_build_object('tripId', pg_temp.cid('trip_a'), 'status', 'returned'))),
  'lock_open_trip record mode: trip.not_open {tripId, status} appended to wrs.violations'
);

select set_config('wrs.mode', '', true), set_config('wrs.violations', '', true);

select is(
  (select position('+00:00' in r::text) from pg_temp.trip('owner', 'owner', pg_temp.cid('trip_a')) r),
  0,
  'get_trip output carries no +00:00 timestamps'
);

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;

select plan(71);

create temp table tlc_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into tlc_ids (label) values (cid.label) on conflict do nothing;
  select i.id from tlc_ids i where i.label = cid.label;
$$;

create temp table tlc_tokens (
  label text primary key,
  value text not null
);

insert into tlc_tokens (label, value)
values
  ('tok', 'tlc' || substr(md5(random()::text), 1, 10)),
  ('ct_a', 'tla' || substr(md5(random()::text), 1, 10)),
  ('ct_b', 'tlb' || substr(md5(random()::text), 1, 10)),
  ('ct_nd', 'tln' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok(label text default 'tok')
returns text
language sql
stable
as $$
  select t.value from tlc_tokens t where t.label = tok.label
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
        when error_state = 'PGRST' then
          jsonb_build_object(
            'error', error_message::jsonb ->> 'code',
            'status', (error_detail::jsonb ->> 'status')::int,
            'message', error_message::jsonb ->> 'message'
          ) || case
            when error_message::jsonb ->> 'details' is null then '{}'::jsonb
            else jsonb_build_object('details', (error_message::jsonb ->> 'details')::jsonb)
          end
        when error_detail like '{%' then jsonb_build_object('error', error_state, 'details', error_detail::jsonb)
        else jsonb_build_object('error', error_state)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.err(code text, status int, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', code, 'status', status, 'message', message)
    || case when details is null then '{}'::jsonb else jsonb_build_object('details', details) end
$$;

create function pg_temp.load(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.call(load.persona, load.active_role, format('select api.load_out_trip(%L::jsonb)', load.body))
$$;

create function pg_temp.receive(persona text, active_role text, trip_id uuid, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.call(receive.persona, receive.active_role, format('select api.receive_trip(%L::uuid, %L::jsonb)', receive.trip_id, receive.body))
$$;

create function pg_temp.reconcile(persona text, active_role text, trip_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.call(reconcile.persona, reconcile.active_role, format('select api.reconcile_trip(%L::uuid)', reconcile.trip_id))
$$;

create function pg_temp.end_trip(persona text, trip_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.call(end_trip.persona, 'rider', format('select jsonb_build_object(''ended'', true) from (select app.end_trip(%L::uuid)) s', end_trip.trip_id), true)
$$;

create function pg_temp.deliver(persona text, input jsonb)
returns jsonb
language sql
as $$
  select pg_temp.call(deliver.persona, 'rider', format('select app.record_delivery(%L::jsonb)', deliver.input), true)
$$;

create function pg_temp.dl(delivery text, trip text, customer text, lines jsonb, payment_type text default 'cash', deposit jsonb default null)
returns jsonb
language sql
as $$
  select jsonb_build_object('id', pg_temp.cid(dl.delivery), 'tripId', pg_temp.cid(dl.trip), 'customerId', pg_temp.cid(dl.customer), 'lines', dl.lines, 'paymentType', dl.payment_type)
    || case when dl.deposit is null then '{}'::jsonb else jsonb_build_object('deposit', dl.deposit) end
$$;

create function pg_temp.line(product text, qty int, empties int, unit_price int)
returns jsonb
language sql
as $$
  select jsonb_build_array(jsonb_build_object('productId', pg_temp.cid(line.product), 'qty', line.qty, 'emptiesCollected', line.empties, 'unitPrice', line.unit_price))
$$;

create function pg_temp.moves(ref_type text, ref_id uuid)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(
    jsonb_build_array(ct.label, m.type, m.qty, m."full", m.from_location, m.to_location, ri.label, cu.label)
    order by ct.label, m.type::text, m."full" desc
  ), '[]'::jsonb)
  from public.container_movements m
  join tlc_tokens ct on ct.value = m.container_type
  left join tlc_ids ri on ri.id = m.rider_id
  left join tlc_ids cu on cu.id = m.customer_id
  where m.ref_type = moves.ref_type and m.ref_id = moves.ref_id
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select pg_temp.err('validation', 400, 'Some fields are invalid.', jsonb_build_object('field', invalid.field))
$$;

create temp table tlc_people (
  label text primary key,
  role public.role not null,
  first_name text not null,
  is_active boolean not null
);

insert into tlc_people (label, role, first_name, is_active)
values
  ('owner', 'owner', 'Olive', true),
  ('cashier', 'cashier', 'Cass', true),
  ('cashier_b', 'cashier', 'Cora', true),
  ('rider_a', 'rider', 'Ramon', true),
  ('rider_b', 'rider', 'Rita', true),
  ('rider_c', 'rider', 'Rico', true),
  ('rider_off', 'rider', 'Remy', false),
  ('washer', 'washer', 'Wade', true);

do $$
declare
  person record;
begin
  for person in select p.label from tlc_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Tlc_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select pg_temp.cid(p.label), 'Tlc_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, 'Tester', p.is_active
from tlc_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from tlc_people p;

select set_config('wrs.now', '2030-06-15T00:00:00.000Z', true);

insert into public.container_types (code, deliverable, deposit_amount)
values
  (pg_temp.tok('ct_a'), true, 100),
  (pg_temp.tok('ct_b'), true, 50),
  (pg_temp.tok('ct_nd'), false, 0);

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
values
  (gen_random_uuid(), 'purchased', pg_temp.tok('ct_a'), 10, false, 'external', 'station', null, null, pg_temp.cid('cashier')),
  (gen_random_uuid(), 'purchased', pg_temp.tok('ct_b'), 2, false, 'external', 'station', null, null, pg_temp.cid('cashier'));

insert into public.products (id, name, kind, container_type, active)
values
  (pg_temp.cid('p_a'), 'Alpha ' || pg_temp.tok(), 'refill', pg_temp.tok('ct_a'), true),
  (pg_temp.cid('p_b'), 'Bravo ' || pg_temp.tok(), 'refill', pg_temp.tok('ct_b'), true),
  (pg_temp.cid('p_nd'), 'Nodel ' || pg_temp.tok(), 'refill', pg_temp.tok('ct_nd'), true),
  (pg_temp.cid('p_null'), 'Nullc ' || pg_temp.tok(), 'other', null, true),
  (pg_temp.cid('p_off'), 'Offline ' || pg_temp.tok(), 'refill', pg_temp.tok('ct_a'), false),
  (pg_temp.cid('p_x'), 'Xtra ' || pg_temp.tok(), 'refill', pg_temp.tok('ct_a'), true),
  (pg_temp.cid('p_np'), 'Noprice ' || pg_temp.tok(), 'refill', pg_temp.tok('ct_a'), true);

insert into public.prices (product_id, amount, effective_from)
values
  (pg_temp.cid('p_a'), 2000, '2029-01-01T00:00:00.000Z'),
  (pg_temp.cid('p_a'), 2500, '2030-01-01T00:00:00.000Z'),
  (pg_temp.cid('p_b'), 800, '2030-01-01T00:00:00.000Z'),
  (pg_temp.cid('p_x'), 1000, '2030-01-01T00:00:00.000Z');

insert into public.consumables (id, name, unit, kind)
values (pg_temp.cid('cons'), 'Cap ' || pg_temp.tok(), 'pc', 'per_unit');

insert into public.product_usages (product_id, consumable_id, qty_per_unit)
values (pg_temp.cid('p_a'), pg_temp.cid('cons'), 0.5);

insert into public.customers (id, first_name, last_name, phone, address, rider_id)
values
  (pg_temp.cid('c1'), 'Cleo', pg_temp.tok(), pg_temp.tok() || '-1', 'Purok 1', null),
  (pg_temp.cid('c2'), 'Dina', pg_temp.tok(), pg_temp.tok() || '-2', 'Purok 2', pg_temp.cid('rider_a')),
  (pg_temp.cid('c3'), 'Ella', pg_temp.tok(), pg_temp.tok() || '-3', 'Purok 3', null),
  (pg_temp.cid('c4'), 'Faye', pg_temp.tok(), pg_temp.tok() || '-4', 'Purok 4', null);

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.cid('session'), pg_temp.cid('cashier'), '2030-06-15T00:00:00.000Z', 0);

insert into public.trips (id, rider_id, created_by, status, loaded_at, created_at)
values
  (pg_temp.cid('trip_open'), pg_temp.cid('rider_b'), pg_temp.cid('cashier'), 'open', '2030-06-15T00:00:00.000Z', '2030-06-15T00:00:00.000Z'),
  (pg_temp.cid('trip_closed'), pg_temp.cid('rider_b'), pg_temp.cid('cashier'), 'reconciled', '2030-06-14T00:00:00.000Z', '2030-06-14T00:00:00.000Z'),
  (pg_temp.cid('trip_ret2'), pg_temp.cid('rider_c'), pg_temp.cid('cashier'), 'returning', '2030-06-15T00:00:00.000Z', '2030-06-15T00:00:00.000Z');

insert into public.trip_lines (trip_id, product_id, loaded)
values
  (pg_temp.cid('trip_open'), pg_temp.cid('p_a'), 5),
  (pg_temp.cid('trip_open'), pg_temp.cid('p_np'), 1),
  (pg_temp.cid('trip_ret2'), pg_temp.cid('p_a'), 2),
  (pg_temp.cid('trip_ret2'), pg_temp.cid('p_null'), 1);

create temp table tlc_results (
  label text primary key,
  value jsonb
);

create function pg_temp.result(label text)
returns jsonb
language sql
stable
as $$
  select r.value from tlc_results r where r.label = result.label
$$;

create function pg_temp.t1()
returns uuid
language sql
stable
as $$
  select (pg_temp.result('load_ok') ->> 'id')::uuid
$$;

select set_config('wrs.now', '2030-06-15T02:00:00.000Z', true);

select is(
  pg_temp.load('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1)))),
  pg_temp.err('auth.role_forbidden', 403, 'Your role can''t do this.'),
  'load_out_trip gate: owner is not in config.roles [cashier] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.load('cashier', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1)))),
  pg_temp.err('auth.role_not_held', 403, 'You don''t hold that role.'),
  'load_out_trip gate: cashier sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.load('cashier', 'cashier', '[]'::jsonb),
  pg_temp.invalid('body'),
  'load_out_trip validation: body not an object -> 400 field body'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', 'nope', 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1)))),
  pg_temp.invalid('riderId'),
  'load_out_trip validation: riderId not a uuid -> 400 field riderId'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', '[]'::jsonb)),
  pg_temp.invalid('lines'),
  'load_out_trip validation: lines .min(1) -> 400 field lines'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 0)))),
  pg_temp.invalid('lines'),
  'load_out_trip validation: loaded 0 fails int().min(1) -> 400 field lines'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1.5)))),
  pg_temp.invalid('lines'),
  'load_out_trip validation: loaded 1.5 fails int() -> 400 field lines'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(
    jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1),
    jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 2)
  ))),
  pg_temp.err('validation', 422, 'Each product can appear only once.', jsonb_build_object('field', 'lines')),
  'load_out_trip trip.ts:194: p_a twice -> 422 validation "Each product can appear only once."'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('washer'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1)))),
  pg_temp.err('reference.not_found', 422, 'Rider not found.', jsonb_build_object('field', 'riderId')),
  'load_out_trip trip.ts:205: employee without the rider role -> 422 reference.not_found Rider not found.'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_off'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1)))),
  pg_temp.err('reference.not_found', 422, 'Rider not found.', jsonb_build_object('field', 'riderId')),
  'load_out_trip trip.ts:200: inactive rider -> 422 reference.not_found Rider not found.'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_off'), 'loaded', 1)))),
  pg_temp.err('reference.not_found', 422, 'Product not found.', jsonb_build_object('field', 'lines', 'productId', pg_temp.cid('p_off'))),
  'load_out_trip trip.ts:225: inactive product -> 422 reference.not_found {field lines, productId}'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_nd'), 'loaded', 1)))),
  pg_temp.err('product.not_deliverable', 422, 'Nodel ' || pg_temp.tok() || ' can''t go on a trip.', jsonb_build_object('productId', pg_temp.cid('p_nd'))),
  'load_out_trip trip.ts:231: container type deliverable=false -> 422 product.not_deliverable "<name> can''t go on a trip."'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_null'), 'loaded', 1)))),
  pg_temp.err('product.not_deliverable', 422, 'Nullc ' || pg_temp.tok() || ' can''t go on a trip.', jsonb_build_object('productId', pg_temp.cid('p_null'))),
  'load_out_trip trip.ts:231: product with no container type -> 422 product.not_deliverable'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_b'), 'loaded', 3)))),
  pg_temp.err('container.station_short', 422, 'Station holds only 2 ' || pg_temp.tok('ct_b') || ' container(s).', jsonb_build_object('containerType', pg_temp.tok('ct_b'), 'available', 2)),
  'load_out_trip -> draw_full: station holds 0 full + 2 empty ct_b, 3 requested -> 422 container.station_short available 2'
);

select is(
  (select count(*)::int from public.trips t where t.rider_id = pg_temp.cid('rider_a')),
  0,
  'load_out_trip: a failed load leaves no trip row for rider_a'
);

insert into tlc_results (label, value)
select 'load_ok', pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(
  jsonb_build_object('productId', pg_temp.cid('p_b'), 'loaded', 2),
  jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 4)
)));

select is(
  pg_temp.result('load_ok') - 'id' - 'updatedAt' - 'lines',
  jsonb_build_object(
    'riderId', pg_temp.cid('rider_a'),
    'riderName', 'Ramon Tester',
    'createdBy', pg_temp.cid('cashier'),
    'createdByName', 'Cass Tester',
    'status', 'open',
    'loadedAt', '2030-06-15T02:00:00.000Z',
    'endedAt', null,
    'returnedAt', null,
    'receivedBy', null,
    'receivedByName', null,
    'receivedDrawerSessionId', null,
    'reconciledBy', null,
    'reconciledByName', null,
    'reconciledAt', null,
    'expectedCash', 0,
    'cashRemitted', null,
    'cashVariance', null,
    'createdAt', '2030-06-15T02:00:00.000Z',
    'hasShortage', false,
    'deliveries', '[]'::jsonb
  ),
  'load_out_trip success: open trip for rider_a created by the cashier at wrs.now 02:00; expectedCash 0 (no deliveries), remitted/variance null'
);

select is(
  pg_temp.result('load_ok') -> 'lines',
  jsonb_build_array(
    jsonb_build_object('productId', pg_temp.cid('p_a'), 'productName', 'Alpha ' || pg_temp.tok(), 'unitPrice', 2500, 'loaded', 4, 'delivered', 0, 'remaining', 4, 'expectedFull', 4, 'returnedFull', null, 'emptiesCollected', 0, 'returnedEmpty', null, 'varianceFull', null, 'varianceEmpty', null),
    jsonb_build_object('productId', pg_temp.cid('p_b'), 'productName', 'Bravo ' || pg_temp.tok(), 'unitPrice', 800, 'loaded', 2, 'delivered', 0, 'remaining', 2, 'expectedFull', 2, 'returnedFull', null, 'emptiesCollected', 0, 'returnedEmpty', null, 'varianceFull', null, 'varianceEmpty', null)
  ),
  'load_out_trip success lines by name: Alpha loaded 4 (price 2500 = latest effective <= now), Bravo loaded 2 (800); remaining = loaded - 0 delivered'
);

select is(
  pg_temp.moves('trip', pg_temp.t1()),
  jsonb_build_array(
    jsonb_build_array('ct_a', 'filled', 4, true, 'station', 'station', null, null),
    jsonb_build_array('ct_a', 'to_rider', 4, true, 'station', 'rider', 'rider_a', null),
    jsonb_build_array('ct_b', 'filled', 2, true, 'station', 'station', null, null),
    jsonb_build_array('ct_b', 'to_rider', 2, true, 'station', 'rider', 'rider_a', null)
  ),
  'load_out_trip draws: station ct_a 0 full/10 empty, loaded 4 > 0 full -> filled 4 then to_rider 4; ct_b 0 full/2 empty -> filled 2 then to_rider 2'
);

select is(
  pg_temp.load('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'loaded', 1)))),
  pg_temp.err('trip.open_exists', 409, 'This rider already has a trip in progress.', jsonb_build_object('tripId', pg_temp.t1())),
  'load_out_trip trip.ts:211: rider_a already has the open trip -> 409 trip.open_exists {tripId}'
);

select set_config('wrs.now', '2030-06-15T08:00:00.000Z', true);

select is(
  pg_temp.end_trip('rider_a', gen_random_uuid()),
  pg_temp.err('reference.not_found', 422, 'Trip not found.', jsonb_build_object('field', 'tripId')),
  'end_trip trip.ts:252: unknown trip -> 422 reference.not_found {field tripId}'
);

select is(
  pg_temp.end_trip('rider_b', pg_temp.t1()),
  pg_temp.err('trip.not_owner', 403, 'This trip belongs to another rider.'),
  'end_trip trip.ts:256: rider_b ending rider_a''s trip -> 403 trip.not_owner'
);

select is(
  pg_temp.end_trip('rider_a', pg_temp.t1()),
  jsonb_build_object('ended', true),
  'end_trip: rider_a ends own open trip'
);

select is(
  (select jsonb_build_array(t.status, app.iso(t.ended_at)) from public.trips t where t.id = pg_temp.t1()),
  jsonb_build_array('returning', '2030-06-15T08:00:00.000Z'),
  'end_trip trip.ts:258: open -> returning, ended_at = wrs.now 08:00'
);

select set_config('wrs.now', '2030-06-15T09:00:00.000Z', true);

select is(
  pg_temp.end_trip('rider_a', pg_temp.t1()) || (select jsonb_build_object('status', t.status, 'endedAt', app.iso(t.ended_at)) from public.trips t where t.id = pg_temp.t1()),
  jsonb_build_object('ended', true, 'status', 'returning', 'endedAt', '2030-06-15T08:00:00.000Z'),
  'end_trip trip.ts:258: already returning -> no-op, ended_at stays 08:00 (not 09:00)'
);

select set_config('wrs.now', '2030-06-15T10:00:00.000Z', true);

select is(
  pg_temp.receive('rider_a', 'rider', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 0)),
  pg_temp.err('auth.role_forbidden', 403, 'Your role can''t do this.'),
  'receive_trip gate: rider -> 403 auth.role_forbidden'
);

select is(
  pg_temp.receive('owner', 'owner', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 0)),
  pg_temp.err('auth.role_forbidden', 403, 'Your role can''t do this.'),
  'receive_trip gate: owner is not in config.roles [cashier] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.receive('cashier', 'rider', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 0)),
  pg_temp.err('auth.role_not_held', 403, 'You don''t hold that role.'),
  'receive_trip gate: cashier sending x-active-role rider -> 403 auth.role_not_held'
);

select is(
  jsonb_build_array(
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), '"x"'::jsonb),
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', '[]'::jsonb, 'cashRemitted', 0)),
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', -1, 'returnedEmpty', 0)), 'cashRemitted', 0)),
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0)), 'cashRemitted', 0)),
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', -1)),
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 1.5)),
    pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0))))
  ),
  jsonb_build_array(pg_temp.invalid('body'), pg_temp.invalid('lines'), pg_temp.invalid('lines'), pg_temp.invalid('lines'), pg_temp.invalid('cashRemitted'), pg_temp.invalid('cashRemitted'), pg_temp.invalid('cashRemitted')),
  'receive_trip validation: body string; lines []; returnedFull -1 (min 0); returnedEmpty missing; cashRemitted -1 (min 0), 1.5 (int), missing -> 400 with the field'
);

select is(
  pg_temp.receive('cashier', 'cashier', gen_random_uuid(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 0)),
  pg_temp.err('not_found', 404, 'Trip not found.'),
  'receive_trip trip.ts:264 lockKnownTrip: unknown trip -> 404 not_found'
);

select is(
  pg_temp.receive('cashier', 'cashier', pg_temp.cid('trip_open'), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 0)),
  pg_temp.err('trip.not_returning', 409, 'Only a trip the rider has ended can be received.', jsonb_build_object('status', 'open')),
  'receive_trip trip.ts:266: open trip -> 409 trip.not_returning {status open}'
);

select is(
  pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_x'), 'returnedFull', 0, 'returnedEmpty', 0)), 'cashRemitted', 0)),
  pg_temp.err('reference.not_found', 422, 'Product is not on this trip.', jsonb_build_object('field', 'lines')),
  'receive_trip trip.ts:278: p_x was not loaded on the trip -> 422 reference.not_found {field lines}'
);

select is(
  pg_temp.receive('cashier_b', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 3, 'returnedEmpty', 1)), 'cashRemitted', 500)),
  pg_temp.err('drawer.not_open', 409, 'Open your drawer first.'),
  'receive_trip trip.ts:282: cashRemitted 500 > 0 and cashier_b has no open drawer -> 409 drawer.not_open'
);

insert into tlc_results (label, value)
select 'receive_ok', pg_temp.receive('cashier', 'cashier', pg_temp.t1(), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 3, 'returnedEmpty', 1)), 'cashRemitted', 500));

select is(
  (select jsonb_object_agg(k.key, pg_temp.result('receive_ok') -> k.key) from unnest(array['status', 'endedAt', 'returnedAt', 'cashRemitted', 'receivedBy', 'receivedByName', 'receivedDrawerSessionId', 'expectedCash', 'cashVariance']) as k (key)),
  jsonb_build_object(
    'status', 'returned',
    'endedAt', '2030-06-15T08:00:00.000Z',
    'returnedAt', '2030-06-15T10:00:00.000Z',
    'cashRemitted', 500,
    'receivedBy', pg_temp.cid('cashier'),
    'receivedByName', 'Cass Tester',
    'receivedDrawerSessionId', pg_temp.cid('session'),
    'expectedCash', 0,
    'cashVariance', 500
  ),
  'receive_trip trip.ts:287 success: returned at 10:00, remitted 500 into the cashier''s open session; variance = 500 - expected 0 = 500'
);

select is(
  pg_temp.result('receive_ok') -> 'lines',
  jsonb_build_array(
    jsonb_build_object('productId', pg_temp.cid('p_a'), 'productName', 'Alpha ' || pg_temp.tok(), 'unitPrice', 2500, 'loaded', 4, 'delivered', 0, 'remaining', 4, 'expectedFull', 4, 'returnedFull', 3, 'emptiesCollected', 0, 'returnedEmpty', 1, 'varianceFull', -1, 'varianceEmpty', 1),
    jsonb_build_object('productId', pg_temp.cid('p_b'), 'productName', 'Bravo ' || pg_temp.tok(), 'unitPrice', 800, 'loaded', 2, 'delivered', 0, 'remaining', 2, 'expectedFull', 2, 'returnedFull', null, 'emptiesCollected', 0, 'returnedEmpty', null, 'varianceFull', null, 'varianceEmpty', null)
  ),
  'receive_trip lines: Alpha returnedFull 3 / returnedEmpty 1 -> varianceFull 3 - expectedFull 4 = -1, varianceEmpty 1 - 0 empties = 1; Bravo not in the body stays null'
);

select is(
  pg_temp.moves('trip', pg_temp.t1()),
  jsonb_build_array(
    jsonb_build_array('ct_a', 'filled', 4, true, 'station', 'station', null, null),
    jsonb_build_array('ct_a', 'returned', 3, true, 'rider', 'station', 'rider_a', null),
    jsonb_build_array('ct_a', 'returned', 1, false, 'rider', 'station', 'rider_a', null),
    jsonb_build_array('ct_a', 'to_rider', 4, true, 'station', 'rider', 'rider_a', null),
    jsonb_build_array('ct_b', 'filled', 2, true, 'station', 'station', null, null),
    jsonb_build_array('ct_b', 'to_rider', 2, true, 'station', 'rider', 'rider_a', null)
  ),
  'receive_trip trip.ts:295 moves: returned 3 full and 1 empty rider_a -> station on ct_a, on top of the load-out draws'
);

insert into tlc_results (label, value)
select 'receive_zero', pg_temp.receive('cashier_b', 'cashier', pg_temp.cid('trip_ret2'), jsonb_build_object('lines', jsonb_build_array(
  jsonb_build_object('productId', pg_temp.cid('p_a'), 'returnedFull', 0, 'returnedEmpty', 2),
  jsonb_build_object('productId', pg_temp.cid('p_null'), 'returnedFull', 1, 'returnedEmpty', 0)
), 'cashRemitted', 0));

select is(
  (select jsonb_object_agg(k.key, pg_temp.result('receive_zero') -> k.key) from unnest(array['status', 'cashRemitted', 'receivedBy', 'receivedDrawerSessionId']) as k (key)),
  jsonb_build_object('status', 'returned', 'cashRemitted', 0, 'receivedBy', pg_temp.cid('cashier_b'), 'receivedDrawerSessionId', null),
  'receive_trip trip.ts:282: cashRemitted 0 -> no drawer needed (cashier_b has none), receivedDrawerSessionId null'
);

select is(
  pg_temp.moves('trip', pg_temp.cid('trip_ret2')) || (select jsonb_agg(jsonb_build_array(tl.returned_full, tl.returned_empty)) from public.trip_lines tl where tl.trip_id = pg_temp.cid('trip_ret2') and tl.product_id = pg_temp.cid('p_null')),
  jsonb_build_array(
    jsonb_build_array('ct_a', 'returned', 2, false, 'rider', 'station', 'rider_c', null),
    jsonb_build_array(1, 0)
  ),
  'receive_trip trip.ts:296: qty 0 moves nothing (p_a full 0), a product with no container type moves nothing (p_null) but its trip line still records 1/0'
);

select set_config('wrs.now', '2030-06-15T11:00:00.000Z', true);

select is(
  jsonb_build_array(
    pg_temp.reconcile('rider_a', 'rider', pg_temp.t1()),
    pg_temp.reconcile('washer', 'washer', pg_temp.t1()),
    pg_temp.reconcile('cashier', 'owner', pg_temp.t1())
  ),
  jsonb_build_array(
    pg_temp.err('auth.role_forbidden', 403, 'Your role can''t do this.'),
    pg_temp.err('auth.role_forbidden', 403, 'Your role can''t do this.'),
    pg_temp.err('auth.role_not_held', 403, 'You don''t hold that role.')
  ),
  'reconcile_trip gates [cashier, owner]: rider and washer forbidden; cashier sending owner not held'
);

select is(
  pg_temp.reconcile('owner', 'owner', gen_random_uuid()),
  pg_temp.err('not_found', 404, 'Trip not found.'),
  'reconcile_trip trip.ts:310: unknown trip -> 404 not_found'
);

select is(
  pg_temp.reconcile('owner', 'owner', pg_temp.cid('trip_open')),
  pg_temp.err('trip.not_returned', 409, 'Only a received trip can be reconciled.', jsonb_build_object('status', 'open')),
  'reconcile_trip trip.ts:312: open trip -> 409 trip.not_returned {status open}'
);

select is(
  (select jsonb_object_agg(k.key, r -> k.key) from pg_temp.reconcile('owner', 'owner', pg_temp.t1()) r, unnest(array['status', 'reconciledBy', 'reconciledByName', 'reconciledAt', 'returnedAt']) as k (key)),
  jsonb_build_object('status', 'reconciled', 'reconciledBy', pg_temp.cid('owner'), 'reconciledByName', 'Olive Tester', 'reconciledAt', '2030-06-15T11:00:00.000Z', 'returnedAt', '2030-06-15T10:00:00.000Z'),
  'reconcile_trip trip.ts:316 owner: returned -> reconciled by Olive at wrs.now 11:00'
);

select is(
  (select jsonb_build_array(r ->> 'status', r ->> 'reconciledBy') from pg_temp.reconcile('cashier_b', 'cashier', pg_temp.cid('trip_ret2')) r),
  jsonb_build_array('reconciled', pg_temp.cid('cashier_b')::text),
  'reconcile_trip cashier: trip_ret2 returned -> reconciled by cashier_b'
);

select is(
  pg_temp.reconcile('owner', 'owner', pg_temp.t1()),
  pg_temp.err('trip.not_returned', 409, 'Only a received trip can be reconciled.', jsonb_build_object('status', 'reconciled')),
  'reconcile_trip trip.ts:312: already reconciled -> 409 trip.not_returned {status reconciled}'
);

select set_config('wrs.now', '2030-06-15T12:00:00.000Z', true);

select is(
  jsonb_build_array(
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 0, 0, 2500))),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, -1, 2500))),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2500), 'card')),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2500)) || jsonb_build_object('deposit', null)),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2500), 'cash', jsonb_build_object('method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('containerType', 'square', 'qty', 1, 'amount', 100))))),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2500)) || jsonb_build_object('id', 'nope')),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', '[]'::jsonb))
  ),
  jsonb_build_array(
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'lines')),
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'lines')),
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'paymentType')),
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'deposit')),
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'deposit')),
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'id')),
    jsonb_build_object('error', '22023', 'details', jsonb_build_object('field', 'lines'))
  ),
  'record_delivery payload parity with deliveryCreateSchema: qty 0, emptiesCollected -1, paymentType card, deposit null, deposit containerType square, id not uuid, lines [] -> 22023 (non-PGRST, so apply_op fails the request as a 400)'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'nowhere', 'c1', pg_temp.line('p_a', 1, 0, 2500))),
  pg_temp.err('reference.not_found', 422, 'Trip not found.', jsonb_build_object('field', 'tripId')),
  'record_delivery delivery.ts:122 lockOpenTrip: unknown trip -> 422 reference.not_found {field tripId}'
);

select is(
  pg_temp.deliver('rider_a', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2500))),
  pg_temp.err('trip.not_owner', 403, 'This trip belongs to another rider.'),
  'record_delivery lockOpenTrip: rider_a on rider_b''s trip -> 403 trip.not_owner'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_closed', 'c1', pg_temp.line('p_a', 1, 0, 2500))),
  pg_temp.err('trip.not_open', 409, 'This trip is no longer open.', jsonb_build_object('tripId', pg_temp.cid('trip_closed'), 'status', 'reconciled')),
  'record_delivery lockOpenTrip strict mode: reconciled trip -> 409 trip.not_open {tripId, status}'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'nobody', pg_temp.line('p_a', 1, 0, 2500))),
  pg_temp.err('reference.not_found', 422, 'Customer not found.', jsonb_build_object('field', 'customerId')),
  'record_delivery delivery.ts:125: unknown customer -> 422 reference.not_found {field customerId}'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2500) || pg_temp.line('p_a', 2, 0, 2500))),
  pg_temp.err('validation', 422, 'Each product can appear only once in a delivery.', jsonb_build_object('field', 'lines')),
  'record_delivery delivery.ts:74: p_a twice -> 422 validation'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_ghost', 1, 0, 2500))),
  pg_temp.err('reference.not_found', 422, 'Product not found.', jsonb_build_object('field', 'productId', 'productId', pg_temp.cid('p_ghost'))),
  'record_delivery delivery.ts:87: unknown product -> 422 reference.not_found {field productId, productId}'
);

select is(
  jsonb_build_array(
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_nd', 1, 0, 0))),
    pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_null', 1, 0, 0)))
  ),
  jsonb_build_array(
    pg_temp.err('product.not_deliverable', 422, 'Nodel ' || pg_temp.tok() || ' can''t be delivered.', jsonb_build_object('productId', pg_temp.cid('p_nd'))),
    pg_temp.err('product.not_deliverable', 422, 'Nullc ' || pg_temp.tok() || ' can''t be delivered.', jsonb_build_object('productId', pg_temp.cid('p_null')))
  ),
  'record_delivery delivery.ts:98: deliverable=false and no container type -> 422 product.not_deliverable "<name> can''t be delivered."'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 6, 0, 2500))),
  pg_temp.err('trip.over_remaining', 422, 'Only 5 Alpha ' || pg_temp.tok() || ' left on this trip.', jsonb_build_object('productId', pg_temp.cid('p_a'), 'qty', 6, 'remaining', 5)),
  'record_delivery delivery.ts:142: loaded 5 - delivered 0 = 5 left, qty 6 -> 422 trip.over_remaining'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_x', 1, 0, 1000))),
  pg_temp.err('trip.over_remaining', 422, 'Only 0 Xtra ' || pg_temp.tok() || ' left on this trip.', jsonb_build_object('productId', pg_temp.cid('p_x'), 'qty', 1, 'remaining', 0)),
  'record_delivery delivery.ts:117: product not loaded on the trip -> remaining ?? 0 -> "Only 0 ... left"'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_a', 1, 0, 2000))),
  pg_temp.err('price.changed', 422, 'The price of Alpha ' || pg_temp.tok() || ' has changed.', jsonb_build_object('productId', pg_temp.cid('p_a'), 'unitPrice', 2000, 'price', 2500)),
  'record_delivery delivery.ts:148: sent 2000 (the 2029 price), price at 12:00 is 2500 (2030-01-01) -> 422 price.changed'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c1', pg_temp.line('p_np', 1, 0, 0))),
  pg_temp.err('price.changed', 422, 'The price of Noprice ' || pg_temp.tok() || ' has changed.', jsonb_build_object('productId', pg_temp.cid('p_np'), 'unitPrice', 0, 'price', null)),
  'record_delivery delivery.ts:149: product with no price -> price undefined !== 0 -> price.changed with price null'
);

select is(
  (select r - 'details' from pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c4', pg_temp.line('p_a', 1, 1, 2500), 'credit')) r),
  pg_temp.err('credit.not_enabled', 422, 'Credit is not enabled for this customer.'),
  'record_delivery delivery.ts:155: paymentType credit runs assert_credit; c4 has credit disabled -> 422 credit.not_enabled'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d_x', 'trip_open', 'c3', pg_temp.line('p_a', 3, 1, 2500))),
  pg_temp.err('deposit.required', 422, 'Collect the container deposit first.', jsonb_build_object('depositDue', 200, 'collected', 0)),
  'record_delivery delivery.ts:163: borrowed 3 - 1 empties = 2 ct_a x deposit 100 = due 200 (held 0, on file 0); no deposit -> collected 0 < 200 -> 422 deposit.required'
);

insert into tlc_results (label, value)
select 'deliver_ok', pg_temp.deliver('rider_b', pg_temp.dl('d1', 'trip_open', 'c1', pg_temp.line('p_a', 3, 1, 2500), 'cash',
  jsonb_build_object('method', 'cash', 'lines', jsonb_build_array(jsonb_build_object('containerType', 'round', 'qty', 2, 'amount', 200)))));

select is(
  pg_temp.result('deliver_ok') - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.cid('d1'),
    'tripId', pg_temp.cid('trip_open'),
    'customerId', pg_temp.cid('c1'),
    'customerName', 'Cleo ' || pg_temp.tok(),
    'riderName', 'Rita Tester',
    'amount', 7500,
    'paymentType', 'cash',
    'depositCollected', 200,
    'voidedAt', null,
    'createdAt', '2030-06-15T12:00:00.000Z',
    'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.cid('p_a'), 'productName', 'Alpha ' || pg_temp.tok(), 'qty', 3, 'unitPrice', 2500, 'emptiesCollected', 1))
  ),
  'record_delivery success: amount 3 x 2500 = 7500, deposit 200 collected (>= due 200), created at wrs.now 12:00, id from the payload'
);

select is(
  pg_temp.moves('delivery', pg_temp.cid('d1')),
  jsonb_build_array(
    jsonb_build_array('ct_a', 'collected', 1, false, 'customer', 'rider', 'rider_b', 'c1'),
    jsonb_build_array('ct_a', 'to_customer', 3, true, 'rider', 'customer', 'rider_b', 'c1')
  ),
  'record_delivery delivery.ts:178: to_customer 3 full rider_b -> c1, collected 1 empty c1 -> rider_b'
);

select is(
  (select jsonb_agg(jsonb_build_array(e.container_type, e.qty, e.amount, e.kind, e.method, e.trip_id, e.drawer_session_id, e.ref_type, e.created_by))
   from public.deposit_entries e where e.ref_id = pg_temp.cid('d1')),
  jsonb_build_array(jsonb_build_array('round', 2, 200, 'collected', 'cash', pg_temp.cid('trip_open'), null, 'delivery', pg_temp.cid('rider_b'))),
  'record_delivery delivery.ts:188: deposit entry round x2 = 200 collected in cash on the trip, no drawer session, ref delivery, by rider_b'
);

select is(
  (select jsonb_agg(jsonb_build_array(s.consumable_id, s.kind, s.qty, s.ref_type)) from public.stock_entries s where s.ref_id = pg_temp.cid('d1')),
  jsonb_build_array(jsonb_build_array(pg_temp.cid('cons'), 'usage', -1.5, 'delivery')),
  'record_delivery delivery.ts:184 deductUsage: 0.5 caps per unit x 3 = 1.500 deducted as usage'
);

select is(
  jsonb_build_array(
    (select c.rider_id from public.customers c where c.id = pg_temp.cid('c1')),
    (select jsonb_agg(jsonb_build_array(o.event, o.rider_id, o.by_employee_id)) from public.customer_ownerships o where o.customer_id = pg_temp.cid('c1'))
  ),
  jsonb_build_array(pg_temp.cid('rider_b'), jsonb_build_array(jsonb_build_array('claimed_by_delivery', pg_temp.cid('rider_b'), pg_temp.cid('rider_b')))),
  'record_delivery delivery.ts:191: unowned c1 is claimed by rider_b with one claimed_by_delivery ownership row'
);

select is(
  pg_temp.deliver('rider_b', pg_temp.dl('d2', 'trip_open', 'c1', pg_temp.line('p_a', 1, 1, 2500))),
  pg_temp.err('delivery.duplicate', 409, 'This customer already has a delivery on this trip.', jsonb_build_object('deliveryId', pg_temp.cid('d1'))),
  'record_delivery delivery.ts:133: c1 already has d1 on this trip -> 409 delivery.duplicate {deliveryId d1}'
);

select set_config('wrs.mode', 'record', true), set_config('wrs.violations', '[]', true);

select is(
  (select jsonb_build_array(r ->> 'id', r -> 'amount') from pg_temp.deliver('rider_b', pg_temp.dl('d3', 'trip_open', 'c2', pg_temp.line('p_a', 3, 3, 2000))) r),
  jsonb_build_array(pg_temp.cid('d3')::text, to_jsonb(6000)),
  'record_delivery record mode: violations do not raise; d3 is written with amount 3 x 2000 = 6000'
);

select is(
  current_setting('wrs.violations')::jsonb,
  jsonb_build_array(
    jsonb_build_object('code', 'trip.over_remaining', 'message', 'Only 2 Alpha ' || pg_temp.tok() || ' left on this trip.', 'details', jsonb_build_object('productId', pg_temp.cid('p_a'), 'qty', 3, 'remaining', 2)),
    jsonb_build_object('code', 'price.changed', 'message', 'The price of Alpha ' || pg_temp.tok() || ' has changed.', 'details', jsonb_build_object('productId', pg_temp.cid('p_a'), 'unitPrice', 2000, 'price', 2500))
  ),
  'record_delivery record mode: loaded 5 - d1 3 = 2 left, qty 3 -> over_remaining; 2000 vs 2500 -> price.changed; borrowed 3 - 3 = 0 -> no deposit.required'
);

select set_config('wrs.mode', '', true), set_config('wrs.violations', '', true);

select is(
  jsonb_build_array(
    (select c.rider_id from public.customers c where c.id = pg_temp.cid('c2')),
    (select count(*) from public.customer_ownerships o where o.customer_id = pg_temp.cid('c2'))
  ),
  jsonb_build_array(pg_temp.cid('rider_a'), 0),
  'record_delivery delivery.ts:191: c2 already belongs to rider_a -> rider unchanged, no ownership row'
);

select is(
  (select jsonb_build_array(x.delivered, x.empties_collected) from app.delivered_by_product(pg_temp.cid('trip_open')) x where x.product_id = pg_temp.cid('p_a')),
  jsonb_build_array(6, 4),
  'record_delivery: trip_open p_a delivered d1 3 + d3 3 = 6, empties 1 + 3 = 4'
);

select is(
  pg_temp.call('anon', null, format('select api.load_out_trip(%L::jsonb)', '{}')),
  jsonb_build_object('error', '42501'),
  'grants: anon calling api.load_out_trip -> 42501'
);

select is(
  array[
    has_function_privilege('authenticated', 'app.end_trip(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.record_delivery(jsonb)', 'execute'),
    has_function_privilege('anon', 'app.end_trip(uuid)', 'execute'),
    has_function_privilege('anon', 'app.record_delivery(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.load_out_trip(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.receive_trip(uuid, jsonb)', 'execute'),
    has_function_privilege('anon', 'api.reconcile_trip(uuid)', 'execute'),
    has_function_privilege('anon', 'app.load_out_trip(jsonb)', 'execute')
  ],
  array[false, false, false, false, false, false, false, false],
  'grants: end_trip/record_delivery are internal (no anon/authenticated); wrappers and app functions closed to anon'
);

select is(
  array[
    has_function_privilege('authenticated', 'api.load_out_trip(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.receive_trip(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.reconcile_trip(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.load_out_trip(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.receive_trip(uuid, jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.reconcile_trip(uuid)', 'execute')
  ],
  array[true, true, true, true, true, true],
  'grants: authenticated executes the three wrappers and the app functions they call'
);

select is(
  (select array_agg(n.nspname || '.' || p.proname || ':' || p.prosecdef || ':' || p.provolatile::text || ':' || coalesce(array_to_string(p.proconfig, ','), '') order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (('app', 'load_out_trip'), ('app', 'end_trip'), ('app', 'receive_trip'), ('app', 'reconcile_trip'), ('app', 'record_delivery'), ('api', 'load_out_trip'), ('api', 'receive_trip'), ('api', 'reconcile_trip'))),
  array[
    'api.load_out_trip:false:v:search_path=""',
    'api.receive_trip:false:v:search_path=""',
    'api.reconcile_trip:false:v:search_path=""',
    'app.end_trip:true:v:search_path=""',
    'app.load_out_trip:true:v:search_path=""',
    'app.receive_trip:true:v:search_path=""',
    'app.reconcile_trip:true:v:search_path=""',
    'app.record_delivery:true:v:search_path=""'
  ],
  'app functions are volatile security definer, api wrappers volatile invoker; all pin search_path'
);

select * from finish();
rollback;

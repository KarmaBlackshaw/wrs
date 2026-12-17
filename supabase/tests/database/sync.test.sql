begin;
create extension if not exists pgtap with schema extensions;

select plan(80);

create temp table sy_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into sy_ids (label) values (did.label) on conflict do nothing;
  select i.id from sy_ids i where i.label = did.label;
$$;

create temp table sy_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from sy_results r where r.label = res.label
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
  elsif persona like 'int:%' then
    perform pg_temp.as_postgres();
    perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.did(substr(persona, 5)), 'role', 'authenticated')::text, true);
    perform set_config('request.headers', jsonb_build_object('x-active-role', active_role)::text, true);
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

create function pg_temp.push(ops jsonb, persona text default 'rider', active_role text default 'rider')
returns jsonb
language sql
as $$
  select pg_temp.rpc(push.persona, push.active_role, format('select api.push_ops(%L)', jsonb_build_object('ops', push.ops)))
$$;

create function pg_temp.push_body(body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc('rider', 'rider', format('select api.push_ops(%L)', push_body.body))
$$;

create function pg_temp.snap(query jsonb, persona text default 'rider', active_role text default 'rider')
returns jsonb
language sql
as $$
  select pg_temp.rpc(snap.persona, snap.active_role, format('select api.pull_snapshot(%L)', snap.query))
$$;

create function pg_temp.op(label text, kind text, occurred_at text, payload jsonb)
returns jsonb
language sql
as $$
  select jsonb_build_object('opId', pg_temp.did(op.label), 'occurredAt', op.occurred_at, 'kind', op.kind, 'payload', op.payload)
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

create function pg_temp.applied(label text)
returns jsonb
language sql
as $$
  select jsonb_build_object('opId', pg_temp.did(applied.label), 'status', 'applied')
$$;

create function pg_temp.conflict_of(label text)
returns jsonb
language sql
as $$
  select jsonb_build_object('opId', o.id, 'status', 'conflict', 'conflictId', s.id, 'codes', s.codes)
  from public.client_ops o
  join public.sync_conflicts s on s.client_op_id = o.id
  where o.id = pg_temp.did(conflict_of.label)
$$;

create function pg_temp.op_row(label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'status', o.status,
    'ref_type', o.ref_type,
    'ref_id', o.ref_id,
    'customer_id', o.customer_id,
    'employee_id', o.employee_id,
    'kind', o.kind,
    'created_at', app.iso(o.created_at)
  )
  from public.client_ops o
  where o.id = pg_temp.did(op_row.label)
$$;

create function pg_temp.customer_ids(snapshot jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg((c.value ->> 'id')::uuid order by c.n), '{}')
  from jsonb_array_elements(snapshot -> 'customers') with ordinality as c (value, n)
$$;

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);
select set_config('wrs.mode', '', true);

create temp table sy_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into sy_people (label, role, username)
select p.label, p.role::public.role, 'Sync_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('rider', 'rider'),
  ('rider2', 'rider'),
  ('rider3', 'rider'),
  ('boss', 'owner')
) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from sy_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2025-01-05', initcap(p.label), 'Syncer'
from sy_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from sy_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('synct', true, 100);

insert into public.products (id, name, kind, container_type, active)
values
  (pg_temp.did('p_a'), 'Sync Alpha ' || substr(md5(random()::text), 1, 6), 'refill', 'synct', true),
  (pg_temp.did('p_b'), 'Sync Bravo ' || substr(md5(random()::text), 1, 6), 'refill', 'synct', true);

insert into public.prices (product_id, amount, effective_from)
values
  (pg_temp.did('p_a'), 2000, '2025-01-01T00:00:00.000Z'),
  (pg_temp.did('p_b'), 800, '2025-01-01T00:00:00.000Z');

insert into public.trips (id, rider_id, created_by, status, loaded_at)
values
  (pg_temp.did('trip_open'), pg_temp.did('rider'), pg_temp.did('boss'), 'open', '2026-01-01T00:00:00.000Z'),
  (pg_temp.did('trip_end'), pg_temp.did('rider'), pg_temp.did('boss'), 'open', '2026-01-02T00:00:00.000Z'),
  (pg_temp.did('trip_late'), pg_temp.did('rider'), pg_temp.did('boss'), 'reconciled', '2026-03-01T00:00:00.000Z'),
  (pg_temp.did('trip_r2'), pg_temp.did('rider2'), pg_temp.did('boss'), 'open', '2026-01-01T00:00:00.000Z');

insert into public.trip_lines (trip_id, product_id, loaded)
values
  (pg_temp.did('trip_open'), pg_temp.did('p_a'), 5),
  (pg_temp.did('trip_open'), pg_temp.did('p_b'), 1);

insert into public.customers (id, first_name, last_name, phone, address, rider_id, created_at, updated_at)
select
  pg_temp.did(c.label),
  initcap(c.label),
  'Syncer',
  '08' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
  'Sync address',
  case when c.rider is not null then pg_temp.did(c.rider) end,
  c.created_at::timestamptz,
  coalesce(c.updated_at::timestamptz, now())
from (values
  ('c_del', null, '2025-06-01T00:00:00Z', null),
  ('c_over', null, '2025-06-01T00:00:00Z', null),
  ('c_pay', null, '2025-06-01T00:00:00Z', null),
  ('c_held', 'rider', '2025-06-01T00:00:00Z', null),
  ('c_was', null, '2025-06-01T00:00:00Z', null),
  ('c_dup', null, '2025-06-01T00:00:00Z', null),
  ('c_older', null, '2026-01-15T00:00:00Z', null),
  ('c_newer', null, '2026-02-01T00:00:00Z', null),
  ('stale', null, '2020-01-01T00:00:00Z', '2020-01-01T00:00:00Z'),
  ('stale_child', null, '2020-01-01T00:00:00Z', '2020-01-01T00:00:00Z'),
  ('stale_cov', null, '2020-01-01T00:00:00Z', '2020-01-01T00:00:00Z')
) as c (label, rider, created_at, updated_at);

insert into public.customer_ownerships (id, customer_id, rider_id, event, by_employee_id, created_at)
values
  (gen_random_uuid(), pg_temp.did('c_was'), pg_temp.did('rider'), 'assigned', pg_temp.did('boss'), '2026-01-01T00:00:00Z'),
  (gen_random_uuid(), pg_temp.did('c_was'), null, 'released', pg_temp.did('boss'), '2026-05-01T00:00:00Z');

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname, p.prosecdef, p.provolatile) in (
      ('api', 'push_ops', false, 'v'),
      ('api', 'pull_snapshot', false, 's'),
      ('app', 'push_ops', true, 'v'),
      ('app', 'pull_snapshot', true, 's'),
      ('app', 'apply_op', true, 'v')
    )),
  5::bigint,
  'api wrappers are security invoker with their app function''s volatility (volatile push, stable pull); app push_ops, pull_snapshot and apply_op are security definer'
);

select is(
  array[
    pg_get_function_arguments('api.push_ops(jsonb)'::regprocedure),
    pg_get_function_arguments('api.pull_snapshot(jsonb)'::regprocedure),
    pg_get_function_arguments('app.apply_op(jsonb, timestamptz)'::regprocedure),
    pg_get_function_result('api.push_ops(jsonb)'::regprocedure),
    pg_get_function_result('api.pull_snapshot(jsonb)'::regprocedure)
  ],
  array['body jsonb', 'query jsonb DEFAULT ''{}''::jsonb', 'op jsonb, server_now timestamp with time zone', 'jsonb', 'jsonb'],
  'public API signatures: api.push_ops(body jsonb), api.pull_snapshot(query jsonb default ''{}''), app.apply_op(op jsonb, server_now timestamptz), all returning jsonb'
);

select ok(
  (
    select bool_and(p.proconfig @> array['search_path=""'])
    from pg_proc p
    where p.oid in (
      'app.require_uuid(jsonb, text)'::regprocedure,
      'app.is_iso_datetime(text)'::regprocedure,
      'app.resolve_customer_id(uuid)'::regprocedure,
      'app.assert_held_at_occurred_at(uuid)'::regprocedure,
      'app.dispatch_op(jsonb, timestamptz)'::regprocedure,
      'app.claim_op(jsonb, public.client_op_status)'::regprocedure,
      'app.write_conflict(jsonb, jsonb, text, uuid)'::regprocedure,
      'app.stored_outcome(uuid)'::regprocedure,
      'app.apply_op(jsonb, timestamptz)'::regprocedure,
      'app.push_ops(jsonb)'::regprocedure,
      'app.pull_snapshot(jsonb)'::regprocedure,
      'api.push_ops(jsonb)'::regprocedure,
      'api.pull_snapshot(jsonb)'::regprocedure
    )
  ),
  'every sync function pins search_path to empty'
);

select ok(
  (
    select bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'))
    from unnest(array[
      'app.push_ops(jsonb)'::regprocedure,
      'app.pull_snapshot(jsonb)'::regprocedure,
      'api.push_ops(jsonb)'::regprocedure,
      'api.pull_snapshot(jsonb)'::regprocedure
    ]) as f
  ),
  'authenticated (not anon) may execute the two api wrappers and the two app functions they call'
);

select ok(
  (
    select bool_and(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'))
    from unnest(array[
      'app.require_uuid(jsonb, text)'::regprocedure,
      'app.is_iso_datetime(text)'::regprocedure,
      'app.resolve_customer_id(uuid)'::regprocedure,
      'app.assert_held_at_occurred_at(uuid)'::regprocedure,
      'app.dispatch_op(jsonb, timestamptz)'::regprocedure,
      'app.claim_op(jsonb, public.client_op_status)'::regprocedure,
      'app.write_conflict(jsonb, jsonb, text, uuid)'::regprocedure,
      'app.stored_outcome(uuid)'::regprocedure,
      'app.apply_op(jsonb, timestamptz)'::regprocedure
    ]) as f
  ),
  'internal sync helpers (apply_op included) have no execute grant for authenticated or anon'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_gate', 'trip.end', '2026-06-01T01:00:00.000Z', jsonb_build_object('tripId', gen_random_uuid()))), 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'push_ops gate [rider]: an owner pushing a rider op -> 403 auth.role_forbidden'
);

select is(
  pg_temp.push('[]', 'rider', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'push_ops gate: a rider sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.snap('{}', 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'pull_snapshot gate [rider]: an owner acting as owner -> 403 auth.role_forbidden'
);

select is(
  pg_temp.snap('{}', 'rider', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'pull_snapshot gate: a rider sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.push('[]', 'anon', null),
  jsonb_build_object('error', '42501'),
  'anon cannot execute api.push_ops (42501)'
);

select is(
  pg_temp.push('[]'),
  '{"results": []}'::jsonb,
  'push_ops with an empty ops array returns {results: []}'
);

select is(pg_temp.push_body('{"ops": {}}'), pg_temp.invalid('ops'), 'push body: ops not an array -> 400 validation field ops');

select is(
  pg_temp.push((
    select jsonb_agg(pg_temp.op('bulk' || g, 'trip.end', '2026-06-01T00:00:00Z', jsonb_build_object('tripId', pg_temp.did('trip_open'))))
    from generate_series(1, 51) g
  )),
  pg_temp.invalid('ops'),
  'push body: 51 ops (max 50) -> 400 validation field ops'
);

select is(
  pg_temp.push(jsonb_build_array('"x"'::jsonb)),
  pg_temp.invalid('ops'),
  'push body: an op that is not an object -> 400 validation field ops'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('v1', 'trip.end', '2026-06-01T00:00:00Z', '{}') || '{"opId": "op-1"}')),
  pg_temp.invalid('opId'),
  'push body: opId "op-1" is not a uuid -> 400 validation field opId'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('v2', 'trip.start', '2026-06-01T00:00:00Z', '{}'))),
  pg_temp.invalid('kind'),
  'push body: kind trip.start is not one of the 6 kinds -> 400 validation field kind'
);

select is(
  array[
    pg_temp.push(jsonb_build_array(pg_temp.op('v3', 'trip.end', '2026-06-01T08:00Z', '{}'))),
    pg_temp.push(jsonb_build_array(pg_temp.op('v3', 'trip.end', '2026-02-30T08:00:00Z', '{}'))),
    pg_temp.push(jsonb_build_array(pg_temp.op('v3', 'trip.end', '2026-06-01T08:00:00+08:00', '{}'))),
    pg_temp.push(jsonb_build_array(pg_temp.op('v3', 'trip.end', '2026-06-01 08:00:00Z', '{}')))
  ],
  array_fill(pg_temp.invalid('occurredAt'), array[4]),
  'push body: occurredAt must match z.iso.datetime() (seconds required, Z only, real date, T separator): 08:00Z, Feb 30, +08:00 and a space separator -> 400 field occurredAt'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('v4', 'trip.end', '2026-06-01T00:00:00Z', '[]'))),
  pg_temp.invalid('payload'),
  'push body: payload not an object -> 400 validation field payload'
);

select is(
  pg_temp.push(jsonb_build_array(
    pg_temp.op('mal_ok', 'customer.create', '2026-06-01T00:00:00Z', jsonb_build_object(
      'id', pg_temp.did('c_mal'), 'firstName', 'Mal', 'lastName', 'Formed', 'phone', '0700000001', 'address', 'A', 'deliveryIntervalDays', 7
    )),
    pg_temp.op('mal_bad', 'delivery.create', '2026-06-01T00:00:00Z', jsonb_build_object(
      'id', pg_temp.did('d_mal'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_del'), 'lines', '[]'::jsonb, 'paymentType', 'cash'
    ))
  )),
  jsonb_build_object('error', '22023'),
  'malformed delivery payload (lines []) raises 22023 from record_delivery: not a domain error, so the whole request fails (PostgREST 400), as zod did'
);

select ok(
  not exists (select 1 from public.client_ops o where o.id in (pg_temp.did('mal_ok'), pg_temp.did('mal_bad')))
    and not exists (select 1 from public.customers c where c.id = pg_temp.did('c_mal')),
  'the failed request rolls back the earlier valid op in the same push: no client_ops row and no customer c_mal'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('mal_pay', 'payment.create', '2026-06-01T00:00:00Z', jsonb_build_object(
    'id', pg_temp.did('pay_mal'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_pay'), 'amount', 0, 'method', 'cash'
  )))),
  pg_temp.invalid('amount'),
  'a 400 validation PGRST from a dispatched function (record_payment amount 0) is re-raised, never a conflict: TS DomainError has no 400 status, zod rejected it'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('mal_wv', 'waiver_request.create', '2026-06-01T00:00:00Z', jsonb_build_object('customerId', 'x')))),
  pg_temp.invalid('customerId'),
  'waiver_request.create with customerId "x" -> 400 validation field customerId (idSchema)'
);

select ok(
  not exists (select 1 from public.client_ops o where o.id in (pg_temp.did('mal_pay'), pg_temp.did('mal_wv'))),
  'no client_ops row is left by a request that failed validation'
);

insert into sy_results (label, body)
select 'cc', pg_temp.push(jsonb_build_array(pg_temp.op('op_cc', 'customer.create', '2026-06-01T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('c_new'), 'firstName', 'Nova', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
  'address', 'New address', 'deliveryIntervalDays', 7
))));

select is(
  pg_temp.res('cc'),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_cc'))),
  'customer.create dispatches to app.create_customer: result {opId, status applied} with no conflictId/codes'
);

select is(
  pg_temp.op_row('op_cc'),
  jsonb_build_object(
    'status', 'applied', 'ref_type', 'customer', 'ref_id', pg_temp.did('c_new'), 'customer_id', pg_temp.did('c_new'),
    'employee_id', pg_temp.did('rider'), 'kind', 'customer.create', 'created_at', '2026-06-01T00:00:00.000Z'
  ),
  'client_ops claim for customer.create: status applied, ref customer/payload id, customerId = payload.id (sentCustomerId), business time = occurredAt 2026-06-01 (rider''s latest trip loaded 2026-03-01 is earlier)'
);

select is(
  (select jsonb_build_object('rider_id', c.rider_id, 'status', c.status, 'created_at', app.iso(c.created_at)) from public.customers c where c.id = pg_temp.did('c_new')),
  jsonb_build_object('rider_id', pg_temp.did('rider'), 'status', 'pending', 'created_at', '2026-06-01T00:00:00.000Z'),
  'the rider-created customer is pending, held by the rider, created at business time'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_cc', 'customer.create', '2026-06-01T00:00:00Z', jsonb_build_object(
    'id', pg_temp.did('c_new'), 'firstName', 'Nova', 'lastName', 'Syncer', 'phone', '0799999999', 'address', 'Changed', 'deliveryIntervalDays', 9
  )))),
  pg_temp.res('cc'),
  'duplicate opId (applied op re-sent) returns the stored outcome {opId, status applied} and dispatches nothing'
);

select is(
  (select array[count(*) filter (where o.id = pg_temp.did('op_cc')), count(*) filter (where o.customer_id = pg_temp.did('c_new'))] from public.client_ops o),
  array[1::bigint, 1::bigint],
  'the duplicate push left one client_ops row for op_cc'
);

select is(
  (select c.address from public.customers c where c.id = pg_temp.did('c_new')),
  'New address',
  'the duplicate push did not re-run create_customer (address unchanged)'
);

select is(
  pg_temp.push(jsonb_build_array(
    pg_temp.op('op_twice', 'customer.create', '2026-06-01T00:00:00Z', jsonb_build_object(
      'id', pg_temp.did('c_twice'), 'firstName', 'Twice', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
      'address', 'Twice address', 'deliveryIntervalDays', 7
    )),
    pg_temp.op('op_twice', 'customer.create', '2026-06-01T00:00:00Z', jsonb_build_object(
      'id', pg_temp.did('c_twice'), 'firstName', 'Twice', 'lastName', 'Syncer', 'phone', '0711111111', 'address', 'Twice address', 'deliveryIntervalDays', 7
    ))
  ))
  -> 'results',
  jsonb_build_array(pg_temp.applied('op_twice'), pg_temp.applied('op_twice')),
  'the same opId twice in one push: the second op hits client_ops_pkey and returns the first op''s stored outcome'
);

insert into sy_results (label, body)
select 'del', pg_temp.push(jsonb_build_array(pg_temp.op('op_del', 'delivery.create', '2026-06-01T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('d1'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_del'),
  'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.did('p_a'), 'qty', 1, 'emptiesCollected', 1, 'unitPrice', 2000)),
  'paymentType', 'cash'
))));

select is(
  pg_temp.res('del'),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_del'))),
  'delivery.create dispatches to app.record_delivery: 1 of 5 Alpha at the 2000 price, empties back, cash -> applied'
);

select is(
  (pg_temp.op_row('op_del') - 'employee_id' - 'kind'),
  jsonb_build_object('status', 'applied', 'ref_type', 'delivery', 'ref_id', pg_temp.did('d1'), 'customer_id', pg_temp.did('c_del'), 'created_at', '2026-06-01T00:00:00.000Z'),
  'client_ops for delivery.create: ref delivery/d1, customerId sent, business time = max(occurredAt 2026-06-01, trip_open loaded 2026-01-01) = 2026-06-01'
);

select is(
  (select jsonb_build_object('trip_id', d.trip_id, 'amount', d.amount, 'created_at', app.iso(d.created_at)) from public.deliveries d where d.id = pg_temp.did('d1')),
  jsonb_build_object('trip_id', pg_temp.did('trip_open'), 'amount', 2000, 'created_at', '2026-06-01T00:00:00.000Z'),
  'the delivery row is written at business time: amount 1 x 2000 = 2000'
);

insert into sy_results (label, body)
select 'over', pg_temp.push(jsonb_build_array(pg_temp.op('op_over', 'delivery.create', '2026-06-04T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('d2'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_over'),
  'lines', jsonb_build_array(
    jsonb_build_object('productId', pg_temp.did('p_a'), 'qty', 9, 'emptiesCollected', 9, 'unitPrice', 2000),
    jsonb_build_object('productId', pg_temp.did('p_b'), 'qty', 2, 'emptiesCollected', 2, 'unitPrice', 999)
  ),
  'paymentType', 'cash'
))));

select is(
  pg_temp.res('over') -> 'results' -> 0,
  pg_temp.conflict_of('op_over'),
  'violations become a conflict: result {opId, status conflict, conflictId, codes} matches the stored sync_conflicts row'
);

select is(
  pg_temp.res('over') #> '{results,0,codes}',
  '["trip.over_remaining", "price.changed"]'::jsonb,
  'violation codes are deduped in first-seen order: Alpha 9 > 4 left (5 - 1) -> over_remaining; Bravo 2 > 1 -> over_remaining again; Bravo 999 <> 800 -> price.changed => [over_remaining, price.changed]'
);

select is(
  (
    select jsonb_build_object('op_status', o.status, 'op_ref', o.ref_id, 'conf_ref_type', s.ref_type, 'conf_ref', s.ref_id, 'kind', s.op_kind, 'payload', s.payload, 'employee', s.employee_id, 'status', s.status, 'created_at', app.iso(s.created_at))
    from public.client_ops o
    join public.sync_conflicts s on s.client_op_id = o.id
    where o.id = pg_temp.did('op_over')
  ),
  jsonb_build_object(
    'op_status', 'conflict', 'op_ref', pg_temp.did('d2'), 'conf_ref_type', 'delivery', 'conf_ref', pg_temp.did('d2'), 'kind', 'delivery.create',
    'payload', pg_temp.op('op_over', 'delivery.create', '2026-06-04T00:00:00Z', jsonb_build_object(
      'id', pg_temp.did('d2'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_over'),
      'lines', jsonb_build_array(
        jsonb_build_object('productId', pg_temp.did('p_a'), 'qty', 9, 'emptiesCollected', 9, 'unitPrice', 2000),
        jsonb_build_object('productId', pg_temp.did('p_b'), 'qty', 2, 'emptiesCollected', 2, 'unitPrice', 999)
      ),
      'paymentType', 'cash'
    )),
    'employee', pg_temp.did('rider'), 'status', 'pending', 'created_at', '2026-06-04T00:00:00.000Z'
  ),
  'violation conflict keeps the recorded delivery: client_ops conflict with ref d2, sync_conflicts pending with the op payload, ref delivery/d2, at business time'
);

select ok(
  exists (select 1 from public.deliveries d where d.id = pg_temp.did('d2') and d.amount = 9 * 2000 + 2 * 999),
  'record mode still writes the violating delivery: amount 9 x 2000 + 2 x 999 = 19998'
);

insert into sy_results (label, body)
select 'pay', pg_temp.push(jsonb_build_array(pg_temp.op('op_pay', 'payment.create', '2026-06-03T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('pay1'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_pay'), 'amount', 500, 'method', 'cash'
))));

select is(
  pg_temp.res('pay') -> 'results' -> 0,
  pg_temp.conflict_of('op_pay') || '{"codes": ["payment.over_balance"]}',
  'payment.create dispatches to app.record_payment: 500 against a 0 balance -> payment.over_balance violation -> conflict'
);

select is(
  (
    select jsonb_build_object('ref_type', o.ref_type, 'ref_id', o.ref_id, 'source', p.source, 'trip_id', p.trip_id, 'collected_by', p.collected_by)
    from public.client_ops o
    join public.payments p on p.id = o.ref_id
    where o.id = pg_temp.did('op_pay')
  ),
  jsonb_build_object('ref_type', 'payment', 'ref_id', pg_temp.did('pay1'), 'source', 'trip', 'trip_id', pg_temp.did('trip_open'), 'collected_by', pg_temp.did('rider')),
  'the over-balance payment is still recorded on the trip and is the op''s ref'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_pay', 'payment.create', '2026-06-03T00:00:00Z', jsonb_build_object(
    'id', pg_temp.did('pay1'), 'tripId', pg_temp.did('trip_open'), 'customerId', pg_temp.did('c_pay'), 'amount', 500, 'method', 'cash'
  )))),
  pg_temp.res('pay'),
  'duplicate opId of a conflict op returns the stored outcome with the same conflictId and codes'
);

select is(
  (select array[(select count(*) from public.payments p where p.id = pg_temp.did('pay1')), (select count(*) from public.sync_conflicts s where s.client_op_id = pg_temp.did('op_pay'))]),
  array[1::bigint, 1::bigint],
  'the re-sent conflict op wrote no second payment and no second conflict'
);

insert into sy_results (label, body)
select 'rel', pg_temp.push(jsonb_build_array(pg_temp.op('op_rel', 'customer.release', '2026-06-02T00:00:00Z', jsonb_build_object(
  'customerId', pg_temp.did('c_held'), 'confirmEarly', true
))));

select is(
  pg_temp.res('rel'),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_rel'))),
  'customer.release dispatches to app.release_customer for a customer the rider holds now -> applied'
);

select is(
  (
    select jsonb_build_object('rider_id', c.rider_id, 'ref_type', o.ref_type, 'ref_id', o.ref_id, 'customer_id', o.customer_id)
    from public.customers c, public.client_ops o
    where c.id = pg_temp.did('c_held') and o.id = pg_temp.did('op_rel')
  ),
  jsonb_build_object('rider_id', null, 'ref_type', 'customer', 'ref_id', pg_temp.did('c_held'), 'customer_id', pg_temp.did('c_held')),
  'release clears the hold; the op refs the customer'
);

select ok(
  (
    select o.event = 'released' and o.rider_id is null and abs(extract(epoch from o.created_at - now())) < 0.001
    from public.customer_ownerships o
    where o.customer_id = pg_temp.did('c_held')
  ),
  'release ownership row is written at appliedAt = server now (not business time 2026-06-02); no nextDueOn -> event released'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_was', 'customer.release', '2026-04-01T00:00:00Z', jsonb_build_object('customerId', pg_temp.did('c_was'))))),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_was'))),
  'assertHeldAtOccurredAt: not held now, but the latest ownership at business time 2026-04-01 (assigned to rider 2026-01-01; released 2026-05-01 is later) is the rider -> applied'
);

select is(
  (select count(*) from public.customer_ownerships o where o.customer_id = pg_temp.did('c_was')),
  2::bigint,
  'releasing an already-unheld customer writes no ownership row (release_customer returns early)'
);

insert into sy_results (label, body)
select 'was_late', pg_temp.push(jsonb_build_array(pg_temp.op('op_was_late', 'customer.release', '2026-05-02T00:00:00Z', jsonb_build_object('customerId', pg_temp.did('c_was')))));

select is(
  pg_temp.res('was_late') -> 'results' -> 0,
  pg_temp.conflict_of('op_was_late') || '{"codes": ["customer.not_owner"]}',
  'assertHeldAtOccurredAt: at 2026-05-02 the latest ownership is the 2026-05-01 release (rider null) -> 403 customer.not_owner -> hard-error conflict'
);

select is(
  (
    select jsonb_build_object('op_status', o.status, 'op_ref_type', o.ref_type, 'conf_ref_type', s.ref_type, 'conf_ref', s.ref_id, 'customer_id', o.customer_id, 'created_at', app.iso(o.created_at))
    from public.client_ops o
    join public.sync_conflicts s on s.client_op_id = o.id
    where o.id = pg_temp.did('op_was_late')
  ),
  jsonb_build_object('op_status', 'conflict', 'op_ref_type', null, 'conf_ref_type', null, 'conf_ref', null, 'customer_id', pg_temp.did('c_was'), 'created_at', '2026-05-02T00:00:00.000Z'),
  'hard-error conflict: client_ops claimed as conflict with no ref, sync_conflicts without ref, still at business time'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_nocust', 'customer.release', '2026-06-08T00:00:00Z', jsonb_build_object('customerId', pg_temp.did('c_missing'))))) #> '{results,0,codes}',
  '["reference.not_found"]'::jsonb,
  'customer.release of an unknown customer -> 422 reference.not_found (Customer not found.) -> conflict'
);

insert into sy_results (label, body)
select 'end', pg_temp.push(jsonb_build_array(pg_temp.op('op_end', 'trip.end', '2025-06-01T00:00:00Z', jsonb_build_object('tripId', pg_temp.did('trip_end')))));

select is(
  pg_temp.res('end'),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_end'))),
  'trip.end dispatches to app.end_trip -> applied'
);

select is(
  (
    select jsonb_build_object('status', t.status, 'ended_at', app.iso(t.ended_at), 'ref_type', o.ref_type, 'ref_id', o.ref_id, 'customer_id', o.customer_id, 'created_at', app.iso(o.created_at))
    from public.trips t, public.client_ops o
    where t.id = pg_temp.did('trip_end') and o.id = pg_temp.did('op_end')
  ),
  jsonb_build_object('status', 'returning', 'ended_at', '2026-01-02T00:00:00.000Z', 'ref_type', 'trip', 'ref_id', pg_temp.did('trip_end'), 'customer_id', null, 'created_at', '2026-01-02T00:00:00.000Z'),
  'business time clamp up: occurredAt 2025-06-01 is before trip_end loaded 2026-01-02 -> business time 2026-01-02 (endedAt and createdAt); trip.end sends no customerId'
);

insert into sy_results (label, body)
select 'nown', pg_temp.push(jsonb_build_array(pg_temp.op('op_nown', 'trip.end', '2026-06-07T00:00:00Z', jsonb_build_object('tripId', pg_temp.did('trip_r2')))));

select is(
  pg_temp.res('nown') -> 'results' -> 0,
  pg_temp.conflict_of('op_nown') || '{"codes": ["trip.not_owner"]}',
  'hard error becomes a conflict: ending another rider''s trip -> 403 trip.not_owner -> conflict'
);

select is(
  (select t.status::text from public.trips t where t.id = pg_temp.did('trip_r2')),
  'open',
  'the hard-error op''s writes are rolled back with sub-block A: trip_r2 stays open'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_nown', 'trip.end', '2026-06-07T00:00:00Z', jsonb_build_object('tripId', pg_temp.did('trip_r2'))))),
  pg_temp.res('nown'),
  'duplicate opId of a hard-error conflict returns the stored outcome (codes [trip.not_owner])'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_pk', 'customer.create', '2026-06-09T00:00:00Z', jsonb_build_object(
    'id', pg_temp.did('c_del'), 'firstName', 'Clash', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
    'address', 'Clash address', 'deliveryIntervalDays', 7
  )))) #> '{results,0,codes}',
  '["conflict"]'::jsonb,
  'a 23505 other than client_ops_pkey (customers_pkey: payload id of an existing customer) -> conflict code "conflict"'
);

select is(
  (select c.first_name from public.customers c where c.id = pg_temp.did('c_del')),
  'C_del',
  'the clashing create changed nothing on the existing customer'
);

insert into sy_results (label, body)
select 'dupph', pg_temp.push(jsonb_build_array(pg_temp.op('op_dupph', 'customer.create', '2026-06-05T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('c_ghost'), 'firstName', 'Ghost', 'lastName', 'Syncer', 'phone', (select c.phone from public.customers c where c.id = pg_temp.did('c_dup')),
  'address', 'Ghost address', 'deliveryIntervalDays', 7
))));

select is(
  pg_temp.res('dupph') -> 'results' -> 0,
  pg_temp.conflict_of('op_dupph') || '{"codes": ["customer.duplicate_phone"]}',
  'customer.create with an existing phone in record mode -> customer.duplicate_phone violation -> conflict'
);

select is(
  (
    select jsonb_build_object('ref_id', o.ref_id, 'customer_id', o.customer_id, 'ghost', exists (select 1 from public.customers c where c.id = pg_temp.did('c_ghost')))
    from public.client_ops o
    where o.id = pg_temp.did('op_dupph')
  ),
  jsonb_build_object('ref_id', pg_temp.did('c_dup'), 'customer_id', pg_temp.did('c_ghost'), 'ghost', false),
  'the duplicate-phone create refs the existing customer c_dup, keeps the sent id c_ghost as customerId and creates no customer'
);

insert into sy_results (label, body)
select 'wv', pg_temp.push(jsonb_build_array(pg_temp.op('op_wv', 'waiver_request.create', '2026-06-06T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('wv1'), 'customerId', pg_temp.did('op_dupph')
))));

select is(
  pg_temp.res('wv'),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_wv'))),
  'waiver_request.create dispatches to app.request_waiver -> applied'
);

select is(
  (
    select jsonb_build_object('customer_id', a.customer_id, 'requested_by', a.requested_by, 'status', a.status, 'ref_type', o.ref_type, 'ref_id', o.ref_id, 'sent', o.customer_id)
    from public.approval_requests a, public.client_ops o
    where a.id = pg_temp.did('wv1') and o.id = pg_temp.did('op_wv')
  ),
  jsonb_build_object('customer_id', pg_temp.did('c_dup'), 'requested_by', pg_temp.did('rider'), 'status', 'pending', 'ref_type', 'waiver_request', 'ref_id', pg_temp.did('wv1'), 'sent', pg_temp.did('op_dupph')),
  'resolveCustomerId: customerId = the customer.create opId resolves to that op''s refId (c_dup); the claim keeps the sent id'
);

insert into sy_results (label, body)
select 'early', pg_temp.push(jsonb_build_array(pg_temp.op('op_early', 'customer.create', '2026-02-01T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('c_early'), 'firstName', 'Early', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
  'address', 'Early address', 'deliveryIntervalDays', 7
))));

select is(
  pg_temp.res('early') || jsonb_build_object('created_at', pg_temp.op_row('op_early') ->> 'created_at'),
  jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_early')), 'created_at', '2026-03-01T00:00:00.000Z'),
  'business time without tripId uses the rider''s latest trip by loadedAt (trip_late 2026-03-01, any status): occurredAt 2026-02-01 -> 2026-03-01'
);

insert into sy_results (label, body)
select 'future', pg_temp.push(jsonb_build_array(pg_temp.op('op_future', 'customer.create', '2099-01-01T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('c_future'), 'firstName', 'Future', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
  'address', 'Future address', 'deliveryIntervalDays', 7
))));

select ok(
  pg_temp.res('future') = jsonb_build_object('results', jsonb_build_array(pg_temp.applied('op_future')))
    and (select abs(extract(epoch from o.created_at - now())) < 0.001 from public.client_ops o where o.id = pg_temp.did('op_future'))
    and (select abs(extract(epoch from c.created_at - now())) < 0.001 from public.customers c where c.id = pg_temp.did('c_future')),
  'business time clamp down: occurredAt 2099-01-01 is after server now -> client_ops and customer createdAt = server now (ms precision)'
);

select set_config('wrs.now', '2031-01-01T00:00:00.000Z', true);

insert into sy_results (label, body)
select 'guc', pg_temp.push(jsonb_build_array(pg_temp.op('op_guc', 'customer.create', '2026-06-10T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('c_guc'), 'firstName', 'Guc', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
  'address', 'Guc address'
))));

select is(
  array[
    pg_temp.res('guc') #>> '{results,0,codes,0}',
    pg_temp.op_row('op_guc') ->> 'created_at',
    current_setting('wrs.now', true),
    current_setting('wrs.mode', true),
    current_setting('wrs.violations', true)
  ],
  array['customer.interval_required', '2026-06-10T00:00:00.000Z', '2031-01-01T00:00:00.000Z', '', ''],
  'apply_op sets wrs.now/mode/violations for the op (rider create without interval -> customer.interval_required at business time 2026-06-10, not the caller''s 2031) and restores the caller''s values afterwards'
);

select set_config('wrs.now', '', true);

insert into public.customer_ownerships (id, customer_id, rider_id, event, by_employee_id, created_at)
values (gen_random_uuid(), pg_temp.did('stale_child'), pg_temp.did('rider3'), 'assigned', pg_temp.did('boss'), '2020-01-01T00:00:00Z');

insert into public.absences (id, employee_id, "from", "to", created_by, created_at)
values (pg_temp.did('abs'), pg_temp.did('rider2'), date '2020-01-01', date '2020-01-02', pg_temp.did('boss'), '2020-01-01T00:00:00Z');

insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id)
values (pg_temp.did('abs'), pg_temp.did('stale_cov'), pg_temp.did('rider3'));

insert into sy_results (label, body)
values
  ('full', pg_temp.snap('{}')),
  ('blank', pg_temp.snap('{"cursor": ""}')),
  ('delta', pg_temp.snap(jsonb_build_object('cursor', app.iso(now() - interval '1 second')))),
  ('none', pg_temp.snap('{}', 'rider3'));

select is(
  pg_temp.res('full') ->> 'cursor',
  app.iso(now() - interval '30 seconds'),
  'snapshot cursor = server now - 30 seconds as ISO with ms and Z'
);

select is(
  array(select jsonb_object_keys(pg_temp.res('full')) order by 1),
  array['containerTypes', 'cursor', 'customers', 'pricing', 'products', 'trip'],
  'snapshot shape is TSyncSnapshot: cursor, trip, customers, products, containerTypes, pricing'
);

select is(
  pg_temp.res('full') -> 'trip',
  pg_temp.rpc('int:rider', 'rider', format('select app.get_trip_detail(%L)', pg_temp.did('trip_end'))),
  'current trip = the rider''s open/returning trip with the latest loadedAt (trip_end returning 2026-01-02 beats trip_open 2026-01-01; reconciled trip_late excluded), rendered by get_trip_detail'
);

select is(
  pg_temp.res('none') -> 'trip',
  'null'::jsonb,
  'a rider with no open or returning trip gets trip null'
);

select is(
  pg_temp.res('full') -> 'products',
  pg_temp.rpc('rider', 'rider', 'select api.list_products()'),
  'snapshot products = list_products({}) for the rider'
);

select is(
  pg_temp.res('full') -> 'containerTypes',
  pg_temp.rpc('rider', 'rider', 'select api.list_container_types()'),
  'snapshot containerTypes = list_container_types()'
);

select ok(
  pg_temp.customer_ids(pg_temp.res('full')) @> array[pg_temp.did('stale'), pg_temp.did('c_newer'), pg_temp.did('c_held')]
    and pg_temp.customer_ids(pg_temp.res('blank')) @> array[pg_temp.did('stale')],
  'no cursor (and cursor "" = absent) returns every customer, stale ones included, not only the rider''s'
);

select ok(
  (
    select (c.value) = (select app.to_customer(v) from app.customer_v v where v.id = pg_temp.did('c_newer'))
    from jsonb_array_elements(pg_temp.res('full') -> 'customers') as c (value)
    where c.value ->> 'id' = pg_temp.did('c_newer')::text
  ),
  'snapshot customers are rendered with app.to_customer'
);

select ok(
  (
    select array_position(ids, pg_temp.did('c_newer')) < array_position(ids, pg_temp.did('c_older'))
      and array_position(ids, pg_temp.did('c_older')) < array_position(ids, pg_temp.did('stale'))
    from (select pg_temp.customer_ids(pg_temp.res('full')) as ids) x
  ),
  'customers are ordered by createdAt desc: c_newer 2026-02-01, c_older 2026-01-15, stale 2020-01-01'
);

select is(
  array[
    pg_temp.did('c_newer') = any (pg_temp.customer_ids(pg_temp.res('delta'))),
    pg_temp.did('stale_child') = any (pg_temp.customer_ids(pg_temp.res('delta'))),
    pg_temp.did('stale_cov') = any (pg_temp.customer_ids(pg_temp.res('delta'))),
    pg_temp.did('stale') = any (pg_temp.customer_ids(pg_temp.res('delta')))
  ],
  array[true, true, true, false],
  'cursor delta (cursor = now - 1s): customer updated now -> in; untouched 2020 customer with a new ownership row -> in; with a coverage on a new absence -> in; untouched 2020 customer -> out'
);

select is(
  pg_temp.snap('{"cursor": "yesterday"}'),
  pg_temp.invalid('cursor'),
  'cursor that is not an ISO datetime -> 400 validation field cursor'
);

insert into public.settings (key, value, effective_from)
values ('customer.creditLimit', '123400'::jsonb, now() - interval '500 milliseconds');

select ok(
  pg_temp.did('stale') = any (pg_temp.customer_ids(pg_temp.snap(jsonb_build_object('cursor', app.iso(now() - interval '1 second'))))),
  'a customer.creditLimit setting effective inside (cursor, now] returns the full list, stale customers included'
);

create function public.sync_test_fault()
returns trigger
language plpgsql
as $$
begin
  if old.id = (select i.id from sy_ids i where i.label = 'op_fk') then
    raise foreign_key_violation using message = 'injected 23503';
  end if;

  if old.id = (select i.id from sy_ids i where i.label = 'op_boom') then
    raise exception 'injected P0001';
  end if;

  return new;
end;
$$;

create trigger sync_test_fault before update on public.client_ops for each row execute function public.sync_test_fault();

insert into sy_results (label, body)
select 'fk', pg_temp.push(jsonb_build_array(pg_temp.op('op_fk', 'customer.create', '2026-06-11T00:00:00Z', jsonb_build_object(
  'id', pg_temp.did('c_fk'), 'firstName', 'Fk', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
  'address', 'Fk address', 'deliveryIntervalDays', 7
))));

select is(
  pg_temp.res('fk') -> 'results' -> 0,
  pg_temp.conflict_of('op_fk') || '{"codes": ["reference.not_found"]}',
  'a 23503 in sub-block A (injected on the client_ops status update) -> conflict code reference.not_found'
);

select is(
  (select jsonb_build_object('status', o.status, 'ref_id', o.ref_id, 'customer', exists (select 1 from public.customers c where c.id = pg_temp.did('c_fk'))) from public.client_ops o where o.id = pg_temp.did('op_fk')),
  jsonb_build_object('status', 'conflict', 'ref_id', null, 'customer', false),
  'sub-block A rolls back as a savepoint (no customer c_fk) and sub-block B claims the op as conflict with no ref'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.op('op_boom', 'customer.create', '2026-06-11T00:00:00Z', jsonb_build_object(
    'id', pg_temp.did('c_boom'), 'firstName', 'Boom', 'lastName', 'Syncer', 'phone', '07' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'),
    'address', 'Boom address', 'deliveryIntervalDays', 7
  )))),
  jsonb_build_object('error', 'P0001'),
  'any other error class (injected P0001) is re-raised: the whole request fails, no conflict'
);

select ok(
  not exists (select 1 from public.client_ops o where o.id = pg_temp.did('op_boom')),
  'the re-raised request leaves no client_ops row'
);

select is(
  (select count(*) from public.sync_conflicts s join public.client_ops o on o.id = s.client_op_id where o.employee_id = pg_temp.did('rider')),
  (select count(*) from public.client_ops o where o.employee_id = pg_temp.did('rider') and o.status = 'conflict'),
  'every conflict op has exactly one sync_conflicts row'
);

select * from finish();
rollback;

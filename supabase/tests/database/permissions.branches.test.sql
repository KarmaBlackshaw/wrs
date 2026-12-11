begin;
create extension if not exists pgtap with schema extensions;

select plan(23);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);
select set_config('branches.sfx', substr(md5(random()::text), 1, 8), true);

create temp table br_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into br_ids (label) values (did.label) on conflict do nothing;
  select i.id from br_ids i where i.label = did.label;
$$;

create function pg_temp.sfx()
returns text
language sql
stable
as $$
  select current_setting('branches.sfx')
$$;

create function pg_temp.rpc(persona text, workspace text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
  perform pg_temp.as_employee(pg_temp.did(persona), workspace);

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
        else jsonb_build_object('error', error_state, 'message', error_message)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.op(label text, kind text, payload jsonb)
returns jsonb
language sql
as $$
  select jsonb_build_object('opId', pg_temp.did(op.label), 'occurredAt', '2026-12-01T02:00:00.000Z', 'kind', op.kind, 'payload', op.payload)
$$;

create function pg_temp.push(persona text, workspace text, op jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(push.persona, push.workspace, format('select api.push_ops(%L)', jsonb_build_object('ops', jsonb_build_array(push.op))))
$$;

create function pg_temp.customer_body(label text, rider_label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'firstName', 'Branch',
    'lastName', initcap(customer_body.label) || ' ' || pg_temp.sfx(),
    'phone', 'br-' || pg_temp.sfx() || '-' || customer_body.label,
    'address', 'Branch street',
    'riderId', pg_temp.did(customer_body.rider_label)
  )
$$;

create function pg_temp.expense_body()
returns jsonb
language sql
as $$
  select jsonb_build_object('categoryId', pg_temp.did('category'), 'amount', 100)
$$;

insert into public.roles (id, name)
values
  (pg_temp.did('senior_role'), 'Senior rider ' || pg_temp.sfx()),
  (pg_temp.did('logger_role'), 'Logger ' || pg_temp.sfx()),
  (pg_temp.did('runner_role'), 'Runner ' || pg_temp.sfx());

insert into public.role_permissions (role_id, permission)
values
  (pg_temp.did('senior_role'), 'trips.drive'),
  (pg_temp.did('logger_role'), 'inventory.logs'),
  (pg_temp.did('runner_role'), 'expenses.record'),
  (pg_temp.did('runner_role'), 'trips.drive');

create temp table br_people (label text primary key, role_id uuid not null, username text not null);

insert into br_people (label, role_id, username)
select p.label, p.role_id, 'Branch_' || p.label || '_' || pg_temp.sfx()
from (values
  ('multi', pg_temp.role_id_for('owner', 'cashier', 'rider')),
  ('boss', pg_temp.builtin_role_id('owner')),
  ('cashier', pg_temp.builtin_role_id('cashier')),
  ('rider', pg_temp.builtin_role_id('rider')),
  ('rider2', pg_temp.builtin_role_id('rider')),
  ('senior', pg_temp.did('senior_role')),
  ('logger', pg_temp.did('logger_role')),
  ('runner', pg_temp.did('runner_role'))
) as p (label, role_id);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from br_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Branchtester', p.role_id
from br_people p;

select pg_temp.give_roles(pg_temp.did('multi'), 'owner', 'cashier', 'rider');

insert into public.expense_categories (id, name)
values (pg_temp.did('category'), 'Branch expenses ' || pg_temp.sfx());

insert into public.trips (id, rider_id, created_by, status, loaded_at)
values
  (pg_temp.did('rider_trip'), pg_temp.did('rider'), pg_temp.did('cashier'), 'open', now()),
  (pg_temp.did('rider2_trip'), pg_temp.did('rider2'), pg_temp.did('cashier'), 'open', now());

select ok(
  pg_temp.rpc('multi', 'cashier', $$select api.open_drawer('{"openingCash": 100000}')$$) ? 'id',
  'owner1-shaped employee (owner + cashier + rider) opens a drawer in the cashier workspace'
);

select is(
  pg_temp.rpc('multi', 'cashier', format('select api.create_expense(%L)', pg_temp.expense_body())) ->> 'source',
  'drawer',
  'create_expense in the cashier workspace is a drawer expense'
);

select is(
  pg_temp.rpc('multi', 'owner', format('select api.create_expense(%L)', pg_temp.expense_body())) ->> 'source',
  'owner',
  'create_expense in the owner workspace is an owner expense'
);

select is(
  pg_temp.rpc('runner', 'rider', format('select api.create_expense(%L)', pg_temp.expense_body())),
  '{"error": "auth.role_forbidden", "status": 403, "message": "Your role can''t do this."}'::jsonb,
  'create_expense with expenses.record outside the cashier workspace and no expenses.manage -> 403 auth.role_forbidden'
);

select is(
  jsonb_build_object('status', r -> 'status', 'riderId', r -> 'riderId'),
  '{"status": "pending", "riderId": null}'::jsonb,
  'create_customer in the cashier workspace: pending, and the rider is not assigned'
)
from (select pg_temp.rpc('multi', 'cashier', format('select api.create_customer(%L)', pg_temp.customer_body('counter', 'senior'))) as r) x;

select is(
  jsonb_build_object('status', r -> 'status', 'riderId', r -> 'riderId'),
  jsonb_build_object('status', 'active', 'riderId', pg_temp.did('senior')),
  'create_customer in the owner workspace: active, with the chosen rider (a custom role holding trips.drive)'
)
from (select pg_temp.rpc('multi', 'owner', format('select api.create_customer(%L)', pg_temp.customer_body('owner', 'senior'))) as r) x;

select is(
  pg_temp.rpc('multi', 'rider', format('select api.create_customer(%L)', pg_temp.customer_body('online_rider', 'senior'))),
  '{"error": "auth.role_forbidden", "status": 403, "message": "Your role can''t do this."}'::jsonb,
  'create_customer online in the rider workspace -> 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('multi', 'owner', format('select api.create_customer(%L)', pg_temp.customer_body('no_drive', 'logger'))) - 'details',
  '{"error": "reference.not_found", "status": 422, "message": "The selected rider can''t take customers."}'::jsonb,
  'create_customer: a rider without trips.drive -> 422 reference.not_found'
);

select is(
  jsonb_path_query_array(pg_temp.rpc('rider', 'rider', format('select api.list_trips(%L)', jsonb_build_object('riderId', pg_temp.did('rider2')))), '$.items[*].id'),
  jsonb_build_array(pg_temp.did('rider_trip')),
  'list_trips: a rider-only employee sees only their own trips, whatever riderId they ask for'
);

select is(
  jsonb_path_query_array(pg_temp.rpc('boss', 'owner', format('select api.list_trips(%L)', jsonb_build_object('riderId', pg_temp.did('rider2')))), '$.items[*].id'),
  jsonb_build_array(pg_temp.did('rider2_trip')),
  'list_trips: trips.view filters by any rider'
);

select is(
  pg_temp.rpc('cashier', 'cashier', 'select api.list_holdings()'),
  '{"error": "auth.role_forbidden", "status": 403, "message": "Your role can only view station holdings."}'::jsonb,
  'list_holdings: a cashier without inventory.view asking for every location -> 403'
);

select ok(
  pg_temp.rpc('cashier', 'cashier', $$select api.list_holdings('{"locationKind": "station"}')$$) ? 'items',
  'list_holdings: a cashier sees station holdings'
);

select ok(
  pg_temp.rpc('boss', 'owner', 'select api.list_holdings()') ? 'items',
  'list_holdings: inventory.view sees every location'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format(
    'select api.load_out_trip(%L)',
    jsonb_build_object('riderId', pg_temp.did('senior'), 'lines', jsonb_build_array(jsonb_build_object('productId', gen_random_uuid(), 'loaded', 1)))
  )) - 'details',
  '{"error": "reference.not_found", "status": 422, "message": "Product not found."}'::jsonb,
  'load_out_trip: a custom role holding trips.drive is an eligible rider (the check moves on to the product)'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format(
    'select api.load_out_trip(%L)',
    jsonb_build_object('riderId', pg_temp.did('logger'), 'lines', jsonb_build_array(jsonb_build_object('productId', gen_random_uuid(), 'loaded', 1)))
  )),
  '{"error": "reference.not_found", "status": 422, "message": "Rider not found.", "details": {"field": "riderId"}}'::jsonb,
  'load_out_trip: an employee without trips.drive is not a rider'
);

select is(
  jsonb_build_array(
    r @> jsonb_build_array(jsonb_build_object('id', pg_temp.did('senior'))),
    r @> jsonb_build_array(jsonb_build_object('id', pg_temp.did('logger')))
  ),
  '[true, false]'::jsonb,
  'list_employee_options available_for_trip: offers the trips.drive custom role, not the one without it'
)
from (select pg_temp.rpc('boss', 'owner', $$select api.list_employee_options('{"scope": "available_for_trip"}')$$) as r) x;

select is(
  pg_temp.push('logger', 'staff', pg_temp.op('staff_rpc', 'rpc.call', jsonb_build_object('fn', 'create_meter_reading', 'args', jsonb_build_object('body', jsonb_build_object('liters', 2147483647)), 'workspace', 'staff'))),
  jsonb_build_object('results', jsonb_build_array(jsonb_build_object('opId', pg_temp.did('staff_rpc'), 'status', 'applied'))),
  'push_ops: the staff workspace may push rpc.call ops'
);

select is(
  pg_temp.push('cashier', 'cashier', pg_temp.op('cashier_rpc', 'rpc.call', jsonb_build_object('fn', 'create_meter_reading', 'args', jsonb_build_object('body', jsonb_build_object('liters', 2147483647)), 'workspace', 'cashier'))),
  jsonb_build_object('results', jsonb_build_array(jsonb_build_object('opId', pg_temp.did('cashier_rpc'), 'status', 'applied'))),
  'push_ops: the cashier workspace may push rpc.call ops'
);

select is(
  pg_temp.push('cashier', 'cashier', pg_temp.op('cashier_trip_end', 'trip.end', jsonb_build_object('tripId', pg_temp.did('rider_trip')))),
  '{"error": "auth.role_forbidden", "status": 403, "message": "Your role can''t do this."}'::jsonb,
  'push_ops: a legacy op kind without trips.drive -> 403 auth.role_forbidden'
);

select is(
  pg_temp.push('rider', 'rider', pg_temp.op('rider_trip_end', 'trip.end', jsonb_build_object('tripId', pg_temp.did('rider_trip')))) #>> '{results,0,opId}',
  pg_temp.did('rider_trip_end')::text,
  'push_ops: a legacy op kind with trips.drive is accepted'
);

select is(
  (pg_temp.push('cashier', 'cashier', pg_temp.op('stale_workspace', 'rpc.call', jsonb_build_object('fn', 'create_meter_reading', 'args', jsonb_build_object('body', jsonb_build_object('liters', 2147483647)), 'workspace', 'owner'))) #> '{results,0}') - 'conflictId',
  jsonb_build_object('opId', pg_temp.did('stale_workspace'), 'status', 'conflict', 'codes', '["auth.role_not_held"]'::jsonb, 'message', 'You don''t hold that role.'),
  'push_ops: an rpc.call replayed with a workspace the employee lacks -> conflict auth.role_not_held'
);

select is(
  (select s.op_kind || ':' || s.codes::text || ':' || s.employee_id::text from public.sync_conflicts s where s.client_op_id = pg_temp.did('stale_workspace')),
  'rpc.call:["auth.role_not_held"]:' || pg_temp.did('cashier'),
  'push_ops: the refused replay is kept as a sync_conflicts row'
);

select is(
  (select count(*) from public.meter_readings m where m.logged_by = pg_temp.did('cashier')),
  1::bigint,
  'push_ops: the refused replay recorded nothing'
);

select * from finish();
rollback;

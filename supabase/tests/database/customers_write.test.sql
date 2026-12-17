begin;
create extension if not exists pgtap with schema extensions;

select plan(99);

create temp table crw_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into crw_ids (label) values (cid.label) on conflict do nothing;
  select i.id from crw_ids i where i.label = cid.label;
$$;

create temp table crw_token (value text not null);

insert into crw_token (value) values ('cw' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok()
returns text
language sql
stable
as $$
  select t.value from crw_token t
$$;

create temp table crw_out (
  label text primary key,
  body jsonb
);

create function pg_temp.out(label text)
returns jsonb
language sql
stable
as $$
  select o.body from crw_out o where o.label = out.label
$$;

create function pg_temp.try(statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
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
          )
          || case
            when error_message::jsonb ->> 'details' is null then '{}'::jsonb
            else jsonb_build_object('details', (error_message::jsonb ->> 'details')::jsonb)
          end
        else jsonb_build_object('error', error_state, 'message', error_message)
      end;
  end;

  return result;
end;
$$;

grant execute on function pg_temp.try(text) to anon, authenticated;

create function pg_temp.rpc(persona text, active_role text, statement text, is_internal boolean default false)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  else
    perform pg_temp.as_employee(pg_temp.cid(persona), active_role);
  end if;

  if is_internal then
    set local role postgres;
  end if;

  result := pg_temp.try(statement);

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.add(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(add.persona, add.active_role, format('select api.create_customer(%L::jsonb)', add.body))
$$;

create function pg_temp.act(persona text, active_role text, fn text, customer_id uuid, body jsonb default null)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    act.persona,
    act.active_role,
    format('select api.%I(%L::uuid%s)', act.fn, act.customer_id, case when act.body is null then '' else format(', %L::jsonb', act.body) end)
  )
$$;

create function pg_temp.body(first_name text, suffix text)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'firstName', body.first_name,
    'lastName', pg_temp.tok(),
    'phone', pg_temp.tok() || '-' || body.suffix,
    'address', 'Purok ' || body.suffix
  )
$$;

create function pg_temp.pick(obj jsonb, variadic keys text[])
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_object_agg(k, coalesce(obj -> k, 'null'::jsonb)), '{}'::jsonb)
  from unnest(keys) as u (k)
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

create function pg_temp.not_found()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Customer not found.')
$$;

create function pg_temp.rider_not_found(rider_id uuid)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'error', 'reference.not_found',
    'status', 422,
    'message', 'The selected rider can''t take customers.',
    'details', jsonb_build_object('field', 'riderId', 'riderId', rider_not_found.rider_id)
  )
$$;

create function pg_temp.set_mode(mode text)
returns void
language plpgsql
as $$
begin
  perform set_config('wrs.mode', mode, true);
  perform set_config('wrs.violations', '[]', true);
end;
$$;

create function pg_temp.violations()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('wrs.violations', true), ''), '[]')::jsonb
$$;

create function pg_temp.ownerships(label text)
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('event', o.event, 'riderId', o.rider_id, 'by', o.by_employee_id, 'createdAt', app.iso(o.created_at))
      order by o.event::text, o.id
    ),
    '[]'::jsonb
  )
  from public.customer_ownerships o
  where o.customer_id = pg_temp.cid(label)
$$;

create function pg_temp.ownership(event text, rider_label text, by_label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'event', ownership.event,
    'riderId', case when ownership.rider_label is null then null else pg_temp.cid(ownership.rider_label) end,
    'by', pg_temp.cid(ownership.by_label),
    'createdAt', '2030-06-15T04:00:00.000Z'
  )
$$;

create temp table crw_people (
  label text primary key,
  role public.role not null,
  first_name text not null,
  last_name text not null,
  is_active boolean not null
);

insert into crw_people (label, role, first_name, last_name, is_active)
values
  ('owner', 'owner', 'Olive', 'Tester', true),
  ('cashier', 'cashier', 'Cass', 'Tester', true),
  ('rider_a', 'rider', 'Ramon', pg_temp.tok(), true),
  ('rider_b', 'rider', 'Rita', 'Tester', true),
  ('rider_off', 'rider', 'Otto', 'Tester', false),
  ('washer', 'washer', 'Wade', 'Tester', true);

do $$
declare
  person record;
begin
  for person in select p.label from crw_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Crw_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select pg_temp.cid(p.label), 'Crw_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, p.last_name, p.is_active
from crw_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from crw_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('crw_pgtap', true, 150);

insert into public.settings (key, value, effective_from)
values
  ('customer.creditLimit', '5000'::jsonb, '2030-06-01T00:00:00.000Z'),
  ('customer.creditLimit', 'null'::jsonb, '2031-01-01T00:00:00.000Z');

insert into public.trips (id, rider_id, created_by, loaded_at)
values (pg_temp.cid('trip_a'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), '2030-05-01T00:00:00.000Z');

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived)
values
  (pg_temp.cid('base'), 'Ana', pg_temp.tok(), pg_temp.tok() || '-base', 'Purok base', pg_temp.cid('rider_a'), 'active', 7, false, null, false),
  (pg_temp.cid('upd'), 'Una', pg_temp.tok(), pg_temp.tok() || '-upd', 'Purok upd', null, 'pending', 3, false, null, false),
  (pg_temp.cid('re'), 'Rex', pg_temp.tok(), pg_temp.tok() || '-re', 'Purok re', pg_temp.cid('rider_a'), 'active', 5, false, null, false),
  (pg_temp.cid('early'), 'Ela', pg_temp.tok(), pg_temp.tok() || '-early', 'Purok early', pg_temp.cid('rider_a'), 'active', 7, false, null, false),
  (pg_temp.cid('due'), 'Dan', pg_temp.tok(), pg_temp.tok() || '-due', 'Purok due', pg_temp.cid('rider_a'), 'active', 7, false, null, false),
  (pg_temp.cid('credit'), 'Cruz', pg_temp.tok(), pg_temp.tok() || '-credit', 'Purok credit', pg_temp.cid('rider_a'), 'active', 7, true, 500, false),
  (pg_temp.cid('nocredit'), 'Nora', pg_temp.tok(), pg_temp.tok() || '-nocredit', 'Purok nocredit', pg_temp.cid('rider_a'), 'active', 7, false, null, false),
  (pg_temp.cid('setting'), 'Seth', pg_temp.tok(), pg_temp.tok() || '-setting', 'Purok setting', pg_temp.cid('rider_a'), 'active', 7, true, null, false),
  (pg_temp.cid('dep'), 'Dee', pg_temp.tok(), pg_temp.tok() || '-dep', 'Purok dep', pg_temp.cid('rider_a'), 'active', 7, false, null, false),
  (pg_temp.cid('dep_waived'), 'Wes', pg_temp.tok(), pg_temp.tok() || '-depw', 'Purok depw', pg_temp.cid('rider_a'), 'active', 7, false, null, true);

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at)
values
  (pg_temp.cid('d_early'), pg_temp.cid('trip_a'), pg_temp.cid('early'), 100, 'cash', '2030-06-14T00:00:00.000Z'),
  (pg_temp.cid('d_due'), pg_temp.cid('trip_a'), pg_temp.cid('due'), 100, 'cash', '2030-06-01T00:00:00.000Z'),
  (pg_temp.cid('d_credit'), pg_temp.cid('trip_a'), pg_temp.cid('credit'), 300, 'credit', '2030-06-10T00:00:00.000Z'),
  (pg_temp.cid('d_setting'), pg_temp.cid('trip_a'), pg_temp.cid('setting'), 4800, 'credit', '2030-06-10T00:00:00.000Z');

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
values
  (pg_temp.cid('m_dep'), 'to_customer', 'crw_pgtap', 2, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('dep'), pg_temp.cid('rider_a')),
  (pg_temp.cid('m_depw'), 'to_customer', 'crw_pgtap', 2, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('dep_waived'), pg_temp.cid('rider_a'));

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by)
values (pg_temp.cid('e_dep'), pg_temp.cid('dep'), 'crw_pgtap', 1, 100, 'collected', pg_temp.cid('cashier'));

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  pg_temp.add('washer', 'washer', pg_temp.body('Gate', 'g1')),
  pg_temp.forbidden(),
  'create_customer gate: washer is not in [owner, cashier] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.add('rider_a', 'rider', pg_temp.body('Gate', 'g2')),
  pg_temp.forbidden(),
  'create_customer gate: rider outside apply_op (wrs.mode unset = strict) -> 403 auth.role_forbidden, same as the route gate [owner, cashier]'
);

select is(
  pg_temp.add('cashier', 'owner', pg_temp.body('Gate', 'g3')),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'create_customer gate: cashier sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.act('cashier', 'cashier', 'update_customer', pg_temp.cid('upd'), '{"firstName": "X"}'),
  pg_temp.forbidden(),
  'update_customer gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.act('rider_a', 'rider', 'approve_customer', pg_temp.cid('upd')),
  pg_temp.forbidden(),
  'approve_customer gate: rider -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.act('cashier', 'cashier', 'set_customer_credit', pg_temp.cid('upd'), '{"enabled": true, "limitOverride": null}'),
  pg_temp.forbidden(),
  'set_customer_credit gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.act('cashier', 'cashier', 'set_customer_deposit_waiver', pg_temp.cid('upd'), '{"waived": true}'),
  pg_temp.forbidden(),
  'set_customer_deposit_waiver gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.add('anon', null, pg_temp.body('Gate', 'g4')) ->> 'error',
  '42501',
  'create_customer: anon has no execute privilege -> 42501'
);

insert into crw_out (label, body)
values (
  'owner_create',
  pg_temp.add('owner', 'owner', jsonb_build_object(
    'id', pg_temp.cid('n_owner'),
    'firstName', '  Bea  ',
    'lastName', pg_temp.tok(),
    'phone', ' ' || pg_temp.tok() || '-n1 ',
    'address', ' Purok 9 ',
    'riderId', pg_temp.cid('rider_a'),
    'deliveryIntervalDays', 7
  ))
);

select is(
  pg_temp.pick(pg_temp.out('owner_create'), 'id', 'firstName', 'lastName', 'phone', 'address', 'status', 'riderId', 'riderName', 'deliveryIntervalDays', 'creditEnabled', 'creditLimitOverride', 'depositWaived', 'createdAt'),
  jsonb_build_object(
    'id', pg_temp.cid('n_owner'),
    'firstName', 'Bea',
    'lastName', pg_temp.tok(),
    'phone', pg_temp.tok() || '-n1',
    'address', 'Purok 9',
    'status', 'active',
    'riderId', pg_temp.cid('rider_a'),
    'riderName', 'Ramon ' || pg_temp.tok(),
    'deliveryIntervalDays', 7,
    'creditEnabled', false,
    'creditLimitOverride', null,
    'depositWaived', false,
    'createdAt', '2030-06-15T04:00:00.000Z'
  ),
  'create owner branch (customer.ts:345,359): given id kept, fields btrim''d ("  Bea  " -> "Bea"), riderId = input rider_a, status active, createdAt = wrs.now 2030-06-15T04:00:00.000Z'
);

select is(
  pg_temp.ownerships('n_owner'),
  jsonb_build_array(pg_temp.ownership('created', 'rider_a', 'owner')),
  'create owner branch: one ownership row {created, rider_a, by owner} (customer.ts:362)'
);

select is(
  pg_temp.pick(pg_temp.add('owner', 'owner', pg_temp.body('Cid', 'n2')), 'status', 'riderId'),
  '{"status": "active", "riderId": null}'::jsonb,
  'create owner branch without riderId: input.riderId ?? null -> riderId null, status active'
);

select is(
  pg_temp.pick(
    pg_temp.add('cashier', 'cashier', pg_temp.body('Dot', 'n3') || jsonb_build_object('id', pg_temp.cid('n_cashier'), 'riderId', pg_temp.cid('rider_b'))),
    'status', 'riderId'
  ),
  '{"status": "pending", "riderId": null}'::jsonb,
  'create cashier branch: given riderId rider_b ignored -> riderId null, status pending'
);

select is(
  pg_temp.ownerships('n_cashier'),
  jsonb_build_array(pg_temp.ownership('created', null, 'cashier')),
  'create cashier branch: ownership row {created, rider null, by cashier}'
);

select pg_temp.set_mode('record');

insert into crw_out (label, body)
values ('rider_create', pg_temp.add('rider_a', 'rider', pg_temp.body('Eve', 'n4') || jsonb_build_object('id', pg_temp.cid('n_rider'), 'riderId', pg_temp.cid('rider_b'))));

select is(
  pg_temp.pick(pg_temp.out('rider_create'), 'id', 'status', 'riderId', 'deliveryIntervalDays'),
  jsonb_build_object('id', pg_temp.cid('n_rider'), 'status', 'pending', 'riderId', pg_temp.cid('rider_a'), 'deliveryIntervalDays', null),
  'create rider branch via apply_op (wrs.mode record): riderId forced to the rider (rider_b ignored), status pending, interval stays null'
);

select is(
  pg_temp.violations(),
  '[{"code": "customer.interval_required", "message": "Set a delivery interval for this customer.", "details": null}]'::jsonb,
  'create rider branch without deliveryIntervalDays records violation customer.interval_required (no details)'
);

select is(
  pg_temp.ownerships('n_rider'),
  jsonb_build_array(pg_temp.ownership('created', 'rider_a', 'rider_a')),
  'create rider branch: ownership row {created, rider_a, by rider_a}'
);

select pg_temp.set_mode('record');

select is(
  pg_temp.pick(pg_temp.add('rider_a', 'rider', pg_temp.body('Fay', 'n5') || '{"deliveryIntervalDays": 5}'), 'status', 'riderId', 'deliveryIntervalDays'),
  jsonb_build_object('status', 'pending', 'riderId', pg_temp.cid('rider_a'), 'deliveryIntervalDays', 5),
  'create rider branch with deliveryIntervalDays 5: pending, own rider, interval 5'
);

select is(pg_temp.violations(), '[]'::jsonb, 'create rider branch with an interval records no violation');

select pg_temp.set_mode('');

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Gus', 'x1') || jsonb_build_object('phone', ' ' || pg_temp.tok() || '-base ')),
  jsonb_build_object(
    'error', 'customer.duplicate_phone',
    'status', 409,
    'message', 'A customer with this phone number already exists.',
    'details', jsonb_build_object('customerId', pg_temp.cid('base'))
  ),
  'create strict: phone " <tok>-base " trims to the base customer''s phone -> 409 customer.duplicate_phone {customerId: base}'
);

select pg_temp.set_mode('record');

select is(
  pg_temp.add('rider_a', 'rider', pg_temp.body('Hal', 'base') || jsonb_build_object('id', pg_temp.cid('n_alias'), 'deliveryIntervalDays', 7)) ->> 'id',
  pg_temp.cid('base')::text,
  'create record mode with a known phone returns the existing customer (customer.ts:325 aliasOf path)'
);

select is(
  pg_temp.violations(),
  jsonb_build_array(jsonb_build_object(
    'code', 'customer.duplicate_phone',
    'message', 'A customer with this phone number already exists.',
    'details', jsonb_build_object('customerId', pg_temp.cid('base'))
  )),
  'create record mode duplicate phone records violation customer.duplicate_phone {customerId: base}'
);

select is(
  (select count(*) from public.customers c where c.id = pg_temp.cid('n_alias')),
  0::bigint,
  'create record mode duplicate phone inserts no customer row for the op id'
);

select pg_temp.set_mode('');

select is(
  pg_temp.add('owner', 'owner', jsonb_build_object('firstName', 'ANA', 'lastName', upper(pg_temp.tok()), 'phone', pg_temp.tok() || '-n6', 'address', 'Purok 6')),
  jsonb_build_object(
    'error', 'customer.duplicate_name',
    'status', 409,
    'message', 'A customer named ANA ' || upper(pg_temp.tok()) || ' already exists.',
    'details', jsonb_build_object('matches', jsonb_build_array(jsonb_build_object(
      'id', pg_temp.cid('base'),
      'firstName', 'Ana',
      'lastName', pg_temp.tok(),
      'phone', pg_temp.tok() || '-base',
      'address', 'Purok base'
    )))
  ),
  'create strict: "ANA <TOK>" matches "Ana <tok>" case-insensitively -> 409 customer.duplicate_name {matches: [{id, firstName, lastName, phone, address}]}'
);

select is(
  pg_temp.pick(
    pg_temp.add('owner', 'owner', jsonb_build_object('firstName', 'ANA', 'lastName', upper(pg_temp.tok()), 'phone', pg_temp.tok() || '-n7', 'address', 'Purok 7', 'allowDuplicateName', true)),
    'firstName', 'lastName', 'status'
  ),
  jsonb_build_object('firstName', 'ANA', 'lastName', upper(pg_temp.tok()), 'status', 'active'),
  'create strict with allowDuplicateName true skips the name check and creates the customer'
);

select pg_temp.set_mode('record');

select is(
  pg_temp.pick(
    pg_temp.add('rider_a', 'rider', jsonb_build_object('firstName', 'ana', 'lastName', pg_temp.tok(), 'phone', pg_temp.tok() || '-n8', 'address', 'Purok 8', 'deliveryIntervalDays', 3)),
    'firstName', 'status'
  ),
  '{"firstName": "ana", "status": "pending"}'::jsonb,
  'create record mode skips the duplicate-name check (ctx.mode === "strict" only) and creates the customer'
);

select is(pg_temp.violations(), '[]'::jsonb, 'create record mode duplicate name records no violation');

select pg_temp.set_mode('');

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Ivy', 'n9') || jsonb_build_object('riderId', pg_temp.cid('rider_off'))),
  pg_temp.rider_not_found(pg_temp.cid('rider_off')),
  'create owner with an inactive rider -> 422 reference.not_found {field: riderId, riderId}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Jo', 'n10') || jsonb_build_object('riderId', pg_temp.cid('cashier'))),
  pg_temp.rider_not_found(pg_temp.cid('cashier')),
  'create owner with an employee who does not hold rider -> 422 reference.not_found'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.n)
    from app.assert_eligible_riders(array[pg_temp.cid('rider_b'), pg_temp.cid('rider_a')]) with ordinality as t (id, name, n)
  ),
  jsonb_build_array(
    jsonb_build_object('id', pg_temp.cid('rider_b'), 'name', 'Rita Tester'),
    jsonb_build_object('id', pg_temp.cid('rider_a'), 'name', 'Ramon ' || pg_temp.tok())
  ),
  'assert_eligible_riders returns {id, name} for every eligible rider, in input order'
);

select is(
  pg_temp.try(format(
    'select to_jsonb(array(select r.id from app.assert_eligible_riders(%L::uuid[]) r))',
    array[pg_temp.cid('rider_a'), pg_temp.cid('washer'), pg_temp.cid('rider_off')]
  )),
  pg_temp.rider_not_found(pg_temp.cid('washer')),
  'assert_eligible_riders reports the first missing id in input order (washer before rider_off)'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.create_customer(''[]''::jsonb)'),
  pg_temp.invalid('body'),
  'create validation: body not an object -> 400 {field: body}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v1') || '{"id": "nope"}'),
  pg_temp.invalid('id'),
  'create validation: id not a uuid -> 400 {field: id}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v2') - 'firstName'),
  pg_temp.invalid('firstName'),
  'create validation: firstName missing -> 400 {field: firstName}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('   ', 'v3')),
  pg_temp.invalid('firstName'),
  'create validation: firstName "   " trims to "" (min 1) -> 400 {field: firstName}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body(E'\t' || chr(160), 'v3w')),
  pg_temp.invalid('firstName'),
  'create validation: firstName tab + U+00A0 trims to "" like JS String.trim (min 1) -> 400 {field: firstName}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v4') || jsonb_build_object('lastName', repeat('x', 256))),
  pg_temp.invalid('lastName'),
  'create validation: lastName 256 chars (max 255) -> 400 {field: lastName}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v5') || jsonb_build_object('phone', repeat('9', 33))),
  pg_temp.invalid('phone'),
  'create validation: phone 33 chars (max 32) -> 400 {field: phone}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v6') || '{"address": 42}'),
  pg_temp.invalid('address'),
  'create validation: address not a string -> 400 {field: address}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v7') || '{"riderId": null}'),
  pg_temp.invalid('riderId'),
  'create validation: riderId null (optional, not nullable) -> 400 {field: riderId}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v8') || '{"deliveryIntervalDays": 0}'),
  pg_temp.invalid('deliveryIntervalDays'),
  'create validation: deliveryIntervalDays 0 (min 1) -> 400 {field: deliveryIntervalDays}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v9') || '{"deliveryIntervalDays": 366}'),
  pg_temp.invalid('deliveryIntervalDays'),
  'create validation: deliveryIntervalDays 366 (max 365) -> 400 {field: deliveryIntervalDays}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v10') || '{"deliveryIntervalDays": 1.5}'),
  pg_temp.invalid('deliveryIntervalDays'),
  'create validation: deliveryIntervalDays 1.5 (int) -> 400 {field: deliveryIntervalDays}'
);

select is(
  pg_temp.add('owner', 'owner', pg_temp.body('Val', 'v11') || '{"allowDuplicateName": "yes"}'),
  pg_temp.invalid('allowDuplicateName'),
  'create validation: allowDuplicateName not a boolean -> 400 {field: allowDuplicateName}'
);

select is(
  (
    select jsonb_build_array(char_length(r ->> 'firstName'), char_length(r ->> 'phone'), r -> 'deliveryIntervalDays')
    from (
      select pg_temp.add('owner', 'owner', jsonb_build_object(
        'firstName', repeat('B', 255),
        'lastName', pg_temp.tok(),
        'phone', pg_temp.tok() || repeat('0', 20),
        'address', 'Purok max',
        'deliveryIntervalDays', 365
      )) as r
    ) s
  ),
  '[255, 32, 365]'::jsonb,
  'create validation bounds: firstName 255 chars, phone 32 chars (12 + 20) and interval 365 are accepted'
);

select is(
  pg_temp.pick(
    pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"firstName": " Ulla "}'),
    'firstName', 'lastName', 'phone', 'address', 'deliveryIntervalDays', 'riderId', 'status'
  ),
  jsonb_build_object(
    'firstName', 'Ulla',
    'lastName', pg_temp.tok(),
    'phone', pg_temp.tok() || '-upd',
    'address', 'Purok upd',
    'deliveryIntervalDays', 3,
    'riderId', null,
    'status', 'pending'
  ),
  'update PATCH: only firstName given (" Ulla " -> "Ulla"); absent fields keep their values (interval 3, riderId null)'
);

select is(pg_temp.ownerships('upd'), '[]'::jsonb, 'update without riderId writes no ownership row');

select is(
  pg_temp.pick(pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), jsonb_build_object('riderId', pg_temp.cid('rider_b'))), 'riderId', 'riderName'),
  jsonb_build_object('riderId', pg_temp.cid('rider_b'), 'riderName', 'Rita Tester'),
  'update riderId null -> rider_b assigns the rider'
);

select is(
  pg_temp.ownerships('upd'),
  jsonb_build_array(pg_temp.ownership('assigned', 'rider_b', 'owner')),
  'update from no rider to rider_b records ownership event assigned (customer.ts:372 from == null)'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"riderId": null}') -> 'riderId',
  'null'::jsonb,
  'update riderId null clears the rider (null = clear, absent = keep)'
);

select is(
  pg_temp.ownerships('upd'),
  jsonb_build_array(pg_temp.ownership('assigned', 'rider_b', 'owner'), pg_temp.ownership('released', null, 'owner')),
  'update clearing the rider of a customer with no deliveries (nextDueOn null) records released'
);

select is(
  (
    select jsonb_array_length(pg_temp.ownerships('upd'))
    from (select pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"riderId": null}')) s
  ),
  2,
  'update riderId null on a customer with no rider is not a change: no new ownership row'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"id": "garbage", "allowDuplicateName": "x", "address": " Addr 2 "}') -> 'address',
  '"Addr 2"'::jsonb,
  'update ignores keys outside the update schema (zod strips id, allowDuplicateName) and trims address'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), jsonb_build_object('phone', pg_temp.tok() || '-base')),
  jsonb_build_object(
    'error', 'customer.duplicate_phone',
    'status', 409,
    'message', 'A customer with this phone number already exists.',
    'details', jsonb_build_object('customerId', pg_temp.cid('base'))
  ),
  'update with another customer''s phone -> 409 customer.duplicate_phone {customerId: base}'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"firstName": null}'),
  pg_temp.invalid('firstName'),
  'update validation: firstName null (optional, not nullable) -> 400 {field: firstName}'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"deliveryIntervalDays": null}'),
  pg_temp.invalid('deliveryIntervalDays'),
  'update validation: deliveryIntervalDays null -> 400 {field: deliveryIntervalDays}'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), '{"riderId": "nope"}'),
  pg_temp.invalid('riderId'),
  'update validation: riderId not a uuid -> 400 {field: riderId}'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('upd'), jsonb_build_object('riderId', pg_temp.cid('rider_off'))),
  pg_temp.rider_not_found(pg_temp.cid('rider_off')),
  'update to an inactive rider -> 422 reference.not_found {field: riderId, riderId}'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('missing'), '{"firstName": "X"}'),
  pg_temp.not_found(),
  'update of an unknown customer -> 404 not_found "Customer not found."'
);

select is(
  pg_temp.act('owner', 'owner', 'update_customer', gen_random_uuid(), '{"firstName": ""}'),
  pg_temp.invalid('firstName'),
  'update validates the body before the customer lookup (zod 400 before domain 404)'
);

select is(
  (
    select pg_temp.ownerships('re')
    from (select pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('re'), jsonb_build_object('riderId', pg_temp.cid('rider_b')))) s
  ),
  jsonb_build_array(pg_temp.ownership('reassigned', 'rider_b', 'owner')),
  'update rider_a -> rider_b records reassigned'
);

select is(
  (
    select pg_temp.ownerships('early')
    from (select pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('early'), '{"riderId": null}')) s
  ),
  jsonb_build_array(pg_temp.ownership('released_early', null, 'owner')),
  'update clearing the rider before due: last delivery 2030-06-14T00:00Z = Manila 06-14, +7 days = nextDueOn 06-21 > today 06-15 -> released_early'
);

select is(
  (
    select pg_temp.ownerships('due')
    from (select pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('due'), '{"riderId": null}')) s
  ),
  jsonb_build_array(pg_temp.ownership('released', null, 'owner')),
  'update clearing the rider when overdue: delivery Manila 06-01 + 7 = nextDueOn 06-08 < today 06-15 -> released'
);

select is(
  pg_temp.pick(
    pg_temp.act('owner', 'owner', 'update_customer', pg_temp.cid('base'), jsonb_build_object(
      'riderId', pg_temp.cid('rider_a'),
      'phone', ' ' || pg_temp.tok() || '-base ',
      'address', ' Purok base 2 '
    )),
    'riderId', 'phone', 'address'
  ),
  jsonb_build_object('riderId', pg_temp.cid('rider_a'), 'phone', pg_temp.tok() || '-base', 'address', 'Purok base 2'),
  'update keeping the same rider and the customer''s own phone succeeds (existing.id === id is not a duplicate)'
);

select is(pg_temp.ownerships('base'), '[]'::jsonb, 'update with the unchanged riderId writes no ownership row');

select is(
  pg_temp.act('owner', 'owner', 'approve_customer', pg_temp.cid('upd')) ->> 'status',
  'active',
  'approve_customer sets a pending customer active'
);

select is(
  pg_temp.act('owner', 'owner', 'approve_customer', pg_temp.cid('missing')),
  pg_temp.not_found(),
  'approve_customer of an unknown customer -> 404 not_found'
);

select is(
  pg_temp.pick(pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('upd'), '{"enabled": true, "limitOverride": 3000}'), 'creditEnabled', 'creditLimitOverride', 'creditLimit'),
  '{"creditEnabled": true, "creditLimitOverride": 3000, "creditLimit": 3000}'::jsonb,
  'set_customer_credit {enabled true, limitOverride 3000} -> creditLimit = override 3000'
);

select is(
  pg_temp.pick(pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('upd'), '{"enabled": false, "limitOverride": null}'), 'creditEnabled', 'creditLimitOverride', 'creditLimit'),
  '{"creditEnabled": false, "creditLimitOverride": null, "creditLimit": 5000}'::jsonb,
  'set_customer_credit {enabled false, limitOverride null} clears the override -> creditLimit falls back to the setting 5000 (effective 2030-06-01)'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('upd'), '{"limitOverride": 10}'),
  pg_temp.invalid('enabled'),
  'set_customer_credit validation: enabled missing -> 400 {field: enabled}'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('upd'), '{"enabled": true}'),
  pg_temp.invalid('limitOverride'),
  'set_customer_credit validation: limitOverride missing (nullable, not optional) -> 400 {field: limitOverride}'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('upd'), '{"enabled": true, "limitOverride": -1}'),
  pg_temp.invalid('limitOverride'),
  'set_customer_credit validation: limitOverride -1 (min 0) -> 400 {field: limitOverride}'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('upd'), '{"enabled": true, "limitOverride": 2147483648}'),
  pg_temp.invalid('limitOverride'),
  'set_customer_credit validation: limitOverride 2147483648 (> MONEY_MAX) -> 400 {field: limitOverride}'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_credit', pg_temp.cid('missing'), '{"enabled": true, "limitOverride": null}'),
  pg_temp.not_found(),
  'set_customer_credit of an unknown customer -> 404 not_found'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_deposit_waiver', pg_temp.cid('upd'), '{"waived": true}') -> 'depositWaived',
  'true'::jsonb,
  'set_customer_deposit_waiver {waived true} -> depositWaived true'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_deposit_waiver', pg_temp.cid('upd'), '{"waived": "true"}'),
  pg_temp.invalid('waived'),
  'set_customer_deposit_waiver validation: waived not a boolean -> 400 {field: waived}'
);

select is(
  pg_temp.act('owner', 'owner', 'set_customer_deposit_waiver', pg_temp.cid('missing'), '{"waived": false}'),
  pg_temp.not_found(),
  'set_customer_deposit_waiver of an unknown customer -> 404 not_found'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 200)) s', pg_temp.cid('credit')), true),
  '"ok"'::jsonb,
  'assert_credit: balance 300 + amount 200 = 500, not > limit 500 -> passes'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 201)) s', pg_temp.cid('credit')), true),
  jsonb_build_object(
    'error', 'credit.over_limit',
    'status', 422,
    'message', 'This would put the customer over their credit limit.',
    'details', jsonb_build_object('customerId', pg_temp.cid('credit'), 'amount', 201, 'creditBalance', 300, 'creditLimit', 500)
  ),
  'assert_credit: balance 300 + amount 201 = 501 > override limit 500 -> 422 credit.over_limit {customerId, amount, creditBalance, creditLimit}'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 1)) s', pg_temp.cid('nocredit')), true),
  jsonb_build_object(
    'error', 'credit.not_enabled',
    'status', 422,
    'message', 'Credit is not enabled for this customer.',
    'details', jsonb_build_object('customerId', pg_temp.cid('nocredit'), 'amount', 1, 'creditBalance', 0, 'creditLimit', 5000)
  ),
  'assert_credit: creditEnabled false -> 422 credit.not_enabled (checked before the limit)'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 200)) s', pg_temp.cid('setting')), true),
  '"ok"'::jsonb,
  'assert_credit without override: balance 4800 + 200 = 5000, not > setting 5000 -> passes'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 201)) s', pg_temp.cid('setting')), true) -> 'details',
  jsonb_build_object('customerId', pg_temp.cid('setting'), 'amount', 201, 'creditBalance', 4800, 'creditLimit', 5000),
  'assert_credit without override: 4800 + 201 = 5001 > setting 5000 -> credit.over_limit with creditLimit from the setting'
);

select set_config('wrs.now', '2031-01-02T00:00:00.000Z', true);
select pg_temp.set_mode('record');

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 1)) s', pg_temp.cid('setting')), true),
  '"ok"'::jsonb,
  'assert_credit in record mode does not raise'
);

select is(
  pg_temp.violations(),
  jsonb_build_array(jsonb_build_object(
    'code', 'setting.not_set',
    'message', 'The default credit limit is not set.',
    'details', jsonb_build_object('customerId', pg_temp.cid('setting'), 'amount', 1, 'creditBalance', 4800, 'creditLimit', null)
  )),
  'assert_credit with no override and the setting null (effective 2031-01-01) records setting.not_set with creditLimit null'
);

select pg_temp.set_mode('');
select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select ''"ok"''::jsonb from (select app.assert_credit(%L, 1)) s', pg_temp.cid('missing')), true),
  pg_temp.not_found(),
  'assert_credit of an unknown customer -> 404 not_found (lockCustomer)'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(app.deposit_due(%L, %L::jsonb))', pg_temp.cid('dep'), '[{"containerType": "crw_pgtap", "qty": 1}]'), true),
  '350'::jsonb,
  'deposit_due: held 2 + borrowed 1 = 3 x 150 = 450, minus 100 on file = 350'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(app.deposit_due(%L, %L::jsonb))', pg_temp.cid('dep'), '[{"containerType": "crw_pgtap", "qty": 1}, {"containerType": "crw_pgtap", "qty": 2}]'), true),
  '650'::jsonb,
  'deposit_due sums borrowed lines per type: held 2 + 1 + 2 = 5 x 150 = 750 - 100 = 650'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(app.deposit_due(%L, %L::jsonb))', pg_temp.cid('dep'), '[]'), true),
  '200'::jsonb,
  'deposit_due with nothing borrowed: 2 x 150 = 300 - 100 = 200'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(app.deposit_due(%L, %L::jsonb))', pg_temp.cid('dep'), '[{"containerType": "crw_pgtap", "qty": -5}]'), true),
  '0'::jsonb,
  'deposit_due clamps: max(0, 2 - 5) = 0 held -> 0 - 100 -> max(0, -100) = 0'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(app.deposit_due(%L, %L::jsonb))', pg_temp.cid('dep_waived'), '[{"containerType": "crw_pgtap", "qty": 3}]'), true),
  '0'::jsonb,
  'deposit_due for a waived customer is 0'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(app.deposit_due(%L, %L::jsonb))', pg_temp.cid('missing'), '[]'), true),
  pg_temp.not_found(),
  'deposit_due of an unknown customer -> 404 not_found'
);

select is(
  app.ownership_event_for_release('{"nextDueOn": "2030-06-16"}'),
  'released_early'::public.customer_ownership_event,
  'ownership_event_for_release: nextDueOn 2030-06-16 > today 2030-06-15 -> released_early'
);

select is(
  app.ownership_event_for_release('{"nextDueOn": "2030-06-15"}'),
  'released'::public.customer_ownership_event,
  'ownership_event_for_release: nextDueOn equal to today -> released'
);

select is(
  app.ownership_event_for_release('{"nextDueOn": null}'),
  'released'::public.customer_ownership_event,
  'ownership_event_for_release: nextDueOn null -> released'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select ''"ok"''::jsonb from (select app.record_ownership(%L, ''claimed_by_delivery'', %L)) s', pg_temp.cid('dep'), pg_temp.cid('rider_b')), true),
  '"ok"'::jsonb,
  'record_ownership runs for an active employee'
);

select is(
  pg_temp.ownerships('dep'),
  jsonb_build_array(pg_temp.ownership('claimed_by_delivery', 'rider_b', 'owner')),
  'record_ownership writes {event, riderId, by actor, createdAt = wrs.now}'
);

select is(
  pg_temp.try(format('select ''"ok"''::jsonb from (select app.record_ownership(%L, ''released'', null)) s', pg_temp.cid('dep'))),
  jsonb_build_object('error', 'unauthorized', 'status', 401, 'message', 'Your session has expired. Log in again.'),
  'record_ownership with no session -> 401 unauthorized (byEmployeeId = actor)'
);

select is(
  (
    select jsonb_object_agg(p.proname, jsonb_build_array(p.prosecdef, p.provolatile, coalesce(p.proconfig, '{}')))
    from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname in (
        'customer_input', 'lock_customer', 'assert_eligible_riders', 'ownership_event_for_release', 'record_ownership',
        'create_customer', 'update_customer', 'approve_customer', 'set_customer_credit', 'set_customer_deposit_waiver',
        'assert_credit', 'deposit_due'
      )
  ),
  '{
    "customer_input": [false, "v", ["search_path=\"\""]],
    "lock_customer": [true, "v", ["search_path=\"\""]],
    "assert_eligible_riders": [true, "s", ["search_path=\"\""]],
    "ownership_event_for_release": [false, "s", ["search_path=\"\""]],
    "record_ownership": [true, "v", ["search_path=\"\""]],
    "create_customer": [true, "v", ["search_path=\"\""]],
    "update_customer": [true, "v", ["search_path=\"\""]],
    "approve_customer": [true, "v", ["search_path=\"\""]],
    "set_customer_credit": [true, "v", ["search_path=\"\""]],
    "set_customer_deposit_waiver": [true, "v", ["search_path=\"\""]],
    "assert_credit": [true, "v", ["search_path=\"\""]],
    "deposit_due": [true, "v", ["search_path=\"\""]]
  }'::jsonb,
  'app functions: [security definer, volatility, search_path = ""]'
);

select is(
  (
    select jsonb_object_agg(p.proname, jsonb_build_array(p.prosecdef, p.provolatile, coalesce(p.proconfig, '{}')))
    from pg_proc p
    where p.pronamespace = 'api'::regnamespace
      and p.proname in ('create_customer', 'update_customer', 'approve_customer', 'set_customer_credit', 'set_customer_deposit_waiver')
  ),
  '{
    "create_customer": [false, "v", ["search_path=\"\""]],
    "update_customer": [false, "v", ["search_path=\"\""]],
    "approve_customer": [false, "v", ["search_path=\"\""]],
    "set_customer_credit": [false, "v", ["search_path=\"\""]],
    "set_customer_deposit_waiver": [false, "v", ["search_path=\"\""]]
  }'::jsonb,
  'api wrappers: security invoker, volatile, search_path = ""'
);

select is(
  (
    select jsonb_object_agg(f, jsonb_build_array(has_function_privilege('authenticated', f, 'execute'), has_function_privilege('anon', f, 'execute')))
    from unnest(array[
      'api.create_customer(jsonb)', 'api.update_customer(uuid, jsonb)', 'api.approve_customer(uuid)',
      'api.set_customer_credit(uuid, jsonb)', 'api.set_customer_deposit_waiver(uuid, jsonb)',
      'app.create_customer(jsonb)', 'app.update_customer(uuid, jsonb)', 'app.approve_customer(uuid)',
      'app.set_customer_credit(uuid, jsonb)', 'app.set_customer_deposit_waiver(uuid, jsonb)',
      'app.customer_input(jsonb, boolean)', 'app.lock_customer(uuid)', 'app.assert_eligible_riders(uuid[])',
      'app.ownership_event_for_release(jsonb)', 'app.record_ownership(uuid, public.customer_ownership_event, uuid)',
      'app.assert_credit(uuid, integer)', 'app.deposit_due(uuid, jsonb)'
    ]) as u (f)
  ),
  '{
    "api.create_customer(jsonb)": [true, false],
    "api.update_customer(uuid, jsonb)": [true, false],
    "api.approve_customer(uuid)": [true, false],
    "api.set_customer_credit(uuid, jsonb)": [true, false],
    "api.set_customer_deposit_waiver(uuid, jsonb)": [true, false],
    "app.create_customer(jsonb)": [true, false],
    "app.update_customer(uuid, jsonb)": [true, false],
    "app.approve_customer(uuid)": [true, false],
    "app.set_customer_credit(uuid, jsonb)": [true, false],
    "app.set_customer_deposit_waiver(uuid, jsonb)": [true, false],
    "app.customer_input(jsonb, boolean)": [false, false],
    "app.lock_customer(uuid)": [false, false],
    "app.assert_eligible_riders(uuid[])": [false, false],
    "app.ownership_event_for_release(jsonb)": [false, false],
    "app.record_ownership(uuid, public.customer_ownership_event, uuid)": [false, false],
    "app.assert_credit(uuid, integer)": [false, false],
    "app.deposit_due(uuid, jsonb)": [false, false]
  }'::jsonb,
  'execute: authenticated on the 5 api wrappers and the app functions they call; internal helpers and anon get nothing'
);

select * from finish();
rollback;

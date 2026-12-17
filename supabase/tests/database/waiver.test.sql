begin;
create extension if not exists pgtap with schema extensions;

select plan(64);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table ww_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into ww_ids (label) values (cid.label) on conflict do nothing;
  select i.id from ww_ids i where i.label = cid.label;
$$;

create temp table ww_token (value text not null);

insert into ww_token (value) values ('ww' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok()
returns text
language sql
stable
as $$
  select t.value from ww_token t
$$;

create temp table ww_out (
  label text primary key,
  body jsonb
);

create function pg_temp.out(label text)
returns jsonb
language sql
stable
as $$
  select o.body from ww_out o where o.label = out.label
$$;

create function pg_temp.save(label text, body jsonb)
returns jsonb
language plpgsql
as $$
begin
  delete from ww_out o where o.label = save.label;
  insert into ww_out (label, body) values (save.label, save.body);

  return save.body;
end;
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

create function pg_temp.create_w(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(create_w.persona, create_w.active_role, format('select api.create_waiver_request(%L::jsonb)', create_w.body))
$$;

create function pg_temp.decide(persona text, active_role text, fn text, request_id uuid, body jsonb default null)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    decide.persona,
    decide.active_role,
    format('select api.%I(%L::uuid%s)', decide.fn, decide.request_id, case when decide.body is null then '' else format(', %L::jsonb', decide.body) end)
  )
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

create function pg_temp.not_pending(status text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'error', 'approval.not_pending',
    'status', 409,
    'message', 'This request has already been decided.',
    'details', jsonb_build_object('status', not_pending.status)
  )
$$;

create function pg_temp.not_found()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Waiver request not found.')
$$;

create function pg_temp.wire(
  id uuid,
  customer_label text,
  customer_first text,
  status text,
  created_at text,
  decision_reason text default null,
  decided_by_name text default null,
  decided_at text default null
)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', wire.id,
    'customerId', pg_temp.cid(wire.customer_label),
    'customerName', wire.customer_first || ' ' || pg_temp.tok(),
    'requestedById', pg_temp.cid('cashier'),
    'requestedByName', 'Cass Tester',
    'status', wire.status,
    'decisionReason', wire.decision_reason,
    'decidedByName', wire.decided_by_name,
    'decidedAt', wire.decided_at,
    'createdAt', wire.created_at
  )
$$;

create function pg_temp.request_count(customer_label text)
returns bigint
language sql
as $$
  select count(*) from public.approval_requests a where a.customer_id = pg_temp.cid(request_count.customer_label)
$$;

create function pg_temp.deposits(customer_label text)
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'containerType', d.container_type,
        'qty', d.qty,
        'amount', d.amount,
        'kind', d.kind,
        'method', d.method,
        'tripId', d.trip_id,
        'drawerSessionId', d.drawer_session_id,
        'refType', d.ref_type,
        'refId', d.ref_id,
        'createdBy', d.created_by
      )
      order by d.container_type
    ),
    '[]'::jsonb
  )
  from public.deposit_entries d
  where d.customer_id = pg_temp.cid(deposits.customer_label)
$$;

create temp table ww_people (
  label text primary key,
  role public.role not null,
  first_name text not null,
  last_name text not null
);

insert into ww_people (label, role, first_name, last_name)
values
  ('owner', 'owner', 'Olive', 'Tester'),
  ('cashier', 'cashier', 'Cass', 'Tester'),
  ('rider_a', 'rider', 'Ramon', 'Tester'),
  ('washer', 'washer', 'Wade', 'Tester');

do $$
declare
  person record;
begin
  for person in select p.label from ww_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Ww_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select pg_temp.cid(p.label), 'Ww_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, p.last_name, true
from ww_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from ww_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('ww_pgtap_a', true, 150), ('ww_pgtap_b', true, 40), ('ww_pgtap_z', true, 90);

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status, delivery_interval_days, deposit_waived)
select pg_temp.cid(v.label), v.first_name, pg_temp.tok(), pg_temp.tok() || '-' || v.label, 'Purok ' || v.label, pg_temp.cid('rider_a'), 'active', 7, false
from (
  values
    ('c_new', 'Ana'),
    ('c_idem', 'Bea'),
    ('c_other', 'Cyd'),
    ('c_dep', 'Dee'),
    ('c_rej', 'Eli'),
    ('c_plain', 'Fay'),
    ('c_len', 'Gus'),
    ('c_int', 'Hal')
) as v (label, first_name);

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
values
  (gen_random_uuid(), 'to_customer', 'ww_pgtap_a', 3, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('c_dep'), pg_temp.cid('rider_a')),
  (gen_random_uuid(), 'to_customer', 'ww_pgtap_b', 2, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('c_dep'), pg_temp.cid('rider_a')),
  (gen_random_uuid(), 'to_customer', 'ww_pgtap_z', 2, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('c_dep'), pg_temp.cid('rider_a')),
  (gen_random_uuid(), 'returned', 'ww_pgtap_z', 2, false, 'customer', 'rider', pg_temp.cid('rider_a'), pg_temp.cid('c_dep'), pg_temp.cid('rider_a'));

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  pg_temp.create_w('washer', 'washer', jsonb_build_object('customerId', pg_temp.cid('c_new'))),
  pg_temp.forbidden(),
  'create gate: washer is not in [cashier] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.create_w('owner', 'owner', jsonb_build_object('customerId', pg_temp.cid('c_new'))),
  pg_temp.forbidden(),
  'create gate: owner acting as owner is not in [cashier] (route roles ["cashier"]) -> 403 auth.role_forbidden'
);

select is(
  pg_temp.create_w('cashier', 'owner', jsonb_build_object('customerId', pg_temp.cid('c_new'))),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'create gate: cashier sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.rpc('anon', null, format('select api.create_waiver_request(%L::jsonb)', jsonb_build_object('customerId', pg_temp.cid('c_new')))) ->> 'error',
  '42501',
  'create gate: anon has no execute on api.create_waiver_request -> 42501 permission denied'
);

select is(
  pg_temp.decide('cashier', 'cashier', 'approve_waiver_request', gen_random_uuid()),
  pg_temp.forbidden(),
  'approve gate: cashier is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.decide('cashier', 'cashier', 'reject_waiver_request', gen_random_uuid(), '{"reason": "x"}'),
  pg_temp.forbidden(),
  'reject gate: cashier is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.decide('washer', 'washer', 'approve_waiver_request', gen_random_uuid()),
  pg_temp.forbidden(),
  'approve gate: washer is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '[]'),
  pg_temp.invalid('body'),
  'create validation: body that is not an object -> 400 field body'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '{"id": "nope", "customerId": "00000000-0000-0000-0000-000000000000"}'),
  pg_temp.invalid('id'),
  'create validation: id that is not a uuid -> 400 field id'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '{"id": null, "customerId": "00000000-0000-0000-0000-000000000000"}'),
  pg_temp.invalid('id'),
  'create validation: id null (zod optional rejects null) -> 400 field id'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '{}'),
  pg_temp.invalid('customerId'),
  'create validation: customerId missing -> 400 field customerId'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '{"customerId": "x"}'),
  pg_temp.invalid('customerId'),
  'create validation: customerId not a uuid -> 400 field customerId'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '{"customerId": 5}'),
  pg_temp.invalid('customerId'),
  'create validation: customerId a number -> 400 field customerId'
);

select is(
  pg_temp.create_w('cashier', 'cashier', '{"id": "00000000-0000-0000-0000-000000000000", "customerId": "ffffffff-ffff-ffff-ffff-ffffffffffff"}'),
  jsonb_build_object(
    'error', 'reference.not_found',
    'status', 422,
    'message', 'The selected customer doesn''t exist.',
    'details', jsonb_build_object('field', 'customerId', 'customerId', 'ffffffff-ffff-ffff-ffff-ffffffffffff')
  ),
  'create: customer that does not exist -> 422 reference.not_found with details {field, customerId}'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', gen_random_uuid(), '"x"'),
  pg_temp.invalid('body'),
  'reject validation: body that is not an object -> 400 field body'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', gen_random_uuid(), '{}'),
  pg_temp.invalid('reason'),
  'reject validation: reason missing -> 400 field reason'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', gen_random_uuid(), '{"reason": "   "}'),
  pg_temp.invalid('reason'),
  'reject validation: reason that trims to empty (min 1) -> 400 field reason'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', gen_random_uuid(), jsonb_build_object('reason', repeat('x', 256))),
  pg_temp.invalid('reason'),
  'reject validation: 256 characters (max 255) -> 400 field reason'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', gen_random_uuid(), '{"reason": 5}'),
  pg_temp.invalid('reason'),
  'reject validation: reason a number -> 400 field reason'
);

select is(
  pg_temp.decide('owner', 'owner', 'approve_waiver_request', gen_random_uuid()),
  pg_temp.not_found(),
  'approve: unknown request id -> 404 not_found Waiver request not found.'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', gen_random_uuid(), '{"reason": "x"}'),
  pg_temp.not_found(),
  'reject: unknown request id -> 404 not_found Waiver request not found.'
);

select is(
  pg_temp.save('c_new', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('customerId', pg_temp.cid('c_new')))) - 'id',
  pg_temp.wire(gen_random_uuid(), 'c_new', 'Ana', 'pending', '2030-06-15T04:00:00.000Z') - 'id',
  'create: new request is pending, names are first + space + last, createdAt is wrs.now as 2030-06-15T04:00:00.000Z (no +00:00), decision fields null'
);

select is(
  (select count(*) from public.approval_requests a where a.id = (pg_temp.out('c_new') ->> 'id')::uuid and a.kind = 'waiver' and a.requested_by = pg_temp.cid('cashier') and a.status = 'pending'),
  1::bigint,
  'create: row is stored with kind waiver, requested_by the cashier, status pending, a generated id when none is sent'
);

select is(
  pg_temp.save('c_idem', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('id', pg_temp.cid('r_idem'), 'customerId', pg_temp.cid('c_idem')))),
  pg_temp.wire(pg_temp.cid('r_idem'), 'c_idem', 'Bea', 'pending', '2030-06-15T04:00:00.000Z'),
  'create: a sent id becomes the row id'
);

select is(
  pg_temp.create_w('cashier', 'cashier', jsonb_build_object('id', pg_temp.cid('r_idem'), 'customerId', pg_temp.cid('c_idem'))),
  pg_temp.out('c_idem'),
  'create replay: the same id returns the stored request unchanged'
);

select is(
  pg_temp.create_w('cashier', 'cashier', jsonb_build_object('id', pg_temp.cid('r_idem'), 'customerId', pg_temp.cid('c_other'))),
  pg_temp.out('c_idem'),
  'create replay: an existing id wins over a different customerId (replayed branch returns before the customer lookup)'
);

select is(
  (select count(*) from public.approval_requests a where a.id = pg_temp.cid('r_idem')),
  1::bigint,
  'create replay: no second row is written'
);

select is(
  pg_temp.create_w('cashier', 'cashier', jsonb_build_object('id', gen_random_uuid(), 'customerId', pg_temp.cid('c_new'))),
  pg_temp.out('c_new'),
  'create: a pending request for the same customer is returned instead of a new one, even with a new id'
);

select is(
  pg_temp.request_count('c_new'),
  1::bigint,
  'create: still exactly one request for the customer'
);

select is(
  pg_temp.save('c_dep', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('customerId', pg_temp.cid('c_dep')))) ->> 'status',
  'pending',
  'create: request for the customer holding containers is pending'
);

select set_config('wrs.now', '2030-06-16T01:30:00.000Z', true);

select is(
  pg_temp.decide('owner', 'owner', 'approve_waiver_request', (pg_temp.out('c_dep') ->> 'id')::uuid),
  pg_temp.wire((pg_temp.out('c_dep') ->> 'id')::uuid, 'c_dep', 'Dee', 'approved', '2030-06-15T04:00:00.000Z', null, 'Olive Tester', '2030-06-16T01:30:00.000Z'),
  'approve: status approved, decidedByName Olive Tester, decidedAt 2030-06-16T01:30:00.000Z, createdAt unchanged'
);

select is(
  (select c.deposit_waived from public.customers c where c.id = pg_temp.cid('c_dep')),
  true,
  'approve: customer deposit_waived becomes true'
);

select is(
  pg_temp.deposits('c_dep'),
  jsonb_build_array(
    jsonb_build_object(
      'containerType', 'ww_pgtap_a', 'qty', 3, 'amount', 450, 'kind', 'waived', 'method', null, 'tripId', null, 'drawerSessionId', null,
      'refType', 'waiver_request', 'refId', pg_temp.out('c_dep') -> 'id', 'createdBy', pg_temp.cid('owner')
    ),
    jsonb_build_object(
      'containerType', 'ww_pgtap_b', 'qty', 2, 'amount', 80, 'kind', 'waived', 'method', null, 'tripId', null, 'drawerSessionId', null,
      'refType', 'waiver_request', 'refId', pg_temp.out('c_dep') -> 'id', 'createdBy', pg_temp.cid('owner')
    )
  ),
  'approve deposits: held a=3 x 150 = 450 and b=2 x 40 = 80 are waived; z held 2 in - 2 back = 0 is skipped (qty > 0 filter)'
);

select is(
  pg_temp.decide('owner', 'owner', 'approve_waiver_request', (pg_temp.out('c_dep') ->> 'id')::uuid),
  pg_temp.not_pending('approved'),
  'approve twice: 409 approval.not_pending with details {status: approved}'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', (pg_temp.out('c_dep') ->> 'id')::uuid, '{"reason": "late"}'),
  pg_temp.not_pending('approved'),
  'reject after approve: 409 approval.not_pending with details {status: approved}'
);

select is(
  jsonb_array_length(pg_temp.deposits('c_dep')),
  2,
  'approve twice: no extra deposit rows are written'
);

select pg_temp.save('c_rej', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('customerId', pg_temp.cid('c_rej'))));

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', (pg_temp.out('c_rej') ->> 'id')::uuid, '{"reason": "  Duplicate account  "}'),
  pg_temp.wire((pg_temp.out('c_rej') ->> 'id')::uuid, 'c_rej', 'Eli', 'rejected', '2030-06-16T01:30:00.000Z', 'Duplicate account', 'Olive Tester', '2030-06-16T01:30:00.000Z'),
  'reject: reason is trimmed to Duplicate account, status rejected, decidedBy Olive Tester, decidedAt 2030-06-16T01:30:00.000Z'
);

select is(
  (select c.deposit_waived from public.customers c where c.id = pg_temp.cid('c_rej')),
  false,
  'reject: customer deposit_waived stays false'
);

select is(
  pg_temp.deposits('c_rej'),
  '[]'::jsonb,
  'reject: no deposit rows are written'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', (pg_temp.out('c_rej') ->> 'id')::uuid, '{"reason": "again"}'),
  pg_temp.not_pending('rejected'),
  'reject twice: 409 approval.not_pending with details {status: rejected}'
);

select is(
  pg_temp.decide('owner', 'owner', 'approve_waiver_request', (pg_temp.out('c_rej') ->> 'id')::uuid),
  pg_temp.not_pending('rejected'),
  'approve after reject: 409 approval.not_pending with details {status: rejected}'
);

select is(
  (pg_temp.save('c_rej2', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('customerId', pg_temp.cid('c_rej')))) ->> 'id')::uuid is distinct from (pg_temp.out('c_rej') ->> 'id')::uuid,
  true,
  'create after reject: the rejected request is not pending, so a new request with a new id is returned'
);

select is(
  pg_temp.request_count('c_rej'),
  2::bigint,
  'create after reject: the customer now has 2 requests (one rejected, one pending)'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_waiver_request', (pg_temp.save('c_len', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('customerId', pg_temp.cid('c_len')))) ->> 'id')::uuid, jsonb_build_object('reason', repeat('y', 255))) -> 'decisionReason',
  to_jsonb(repeat('y', 255)),
  'reject: a 255 character reason (max 255) is accepted whole'
);

select pg_temp.save('c_plain', pg_temp.create_w('cashier', 'cashier', jsonb_build_object('customerId', pg_temp.cid('c_plain'))));

select is(
  pg_temp.decide('owner', 'owner', 'approve_waiver_request', (pg_temp.out('c_plain') ->> 'id')::uuid) ->> 'status',
  'approved',
  'approve: a customer holding nothing is still approved'
);

select is(
  (select c.deposit_waived from public.customers c where c.id = pg_temp.cid('c_plain')) and pg_temp.deposits('c_plain') = '[]'::jsonb,
  true,
  'approve: customer holding nothing is waived and gets zero deposit rows'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select app.request_waiver(null, %L::uuid)', pg_temp.cid('c_int')), true) - 'id',
  pg_temp.wire(gen_random_uuid(), 'c_int', 'Hal', 'pending', '2030-06-16T01:30:00.000Z') - 'id',
  'request_waiver (internal helper, as apply_op calls it): inserts a pending request for the acting cashier with no role gate of its own'
);

select is(
  pg_temp.rpc('anon', null, format('select app.request_waiver(null, %L::uuid)', pg_temp.cid('c_int')), true),
  jsonb_build_object('error', 'unauthorized', 'status', 401, 'message', 'Your session has expired. Log in again.'),
  'request_waiver: no session -> 401 unauthorized from app.actor()'
);

select is(
  (select c.reloptions from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relname = 'waiver_request_query'),
  array['security_invoker=true'],
  'view app.waiver_request_query is security_invoker'
);

select is(
  (select count(*) from app.waiver_request_query v where v.id = (pg_temp.out('c_dep') ->> 'id')::uuid and v.decided_by_name = 'Olive Tester' and v.customer_name = 'Dee ' || pg_temp.tok()),
  1::bigint,
  'view app.waiver_request_query: joins customer, requester and decider names'
);

select is(
  (select v.decided_by_name from app.waiver_request_query v where v.id = (pg_temp.out('c_new') ->> 'id')::uuid),
  null,
  'view app.waiver_request_query: left join leaves decided_by_name null while pending'
);

select is(
  (
    select array_agg(p.fn order by p.fn)
    from (
      values
        ('api.create_waiver_request(jsonb)'),
        ('api.approve_waiver_request(uuid)'),
        ('api.reject_waiver_request(uuid, jsonb)'),
        ('app.create_waiver_request(jsonb)'),
        ('app.approve_waiver_request(uuid)'),
        ('app.reject_waiver_request(uuid, jsonb)')
    ) as p (fn)
    where has_function_privilege('authenticated', p.fn, 'execute') and not has_function_privilege('anon', p.fn, 'execute')
  ),
  array[
    'api.approve_waiver_request(uuid)',
    'api.create_waiver_request(jsonb)',
    'api.reject_waiver_request(uuid, jsonb)',
    'app.approve_waiver_request(uuid)',
    'app.create_waiver_request(jsonb)',
    'app.reject_waiver_request(uuid, jsonb)'
  ],
  'grants: authenticated may execute the three api wrappers and the three app functions they call; anon none'
);

select is(
  (
    select count(*)
    from (
      values
        ('app.request_waiver(uuid, uuid)'),
        ('app.get_waiver_request(uuid)'),
        ('app.lock_pending_waiver_request(uuid)'),
        ('app.to_waiver_request(app.waiver_request_query)')
    ) as p (fn)
    where has_function_privilege('authenticated', p.fn, 'execute') or has_function_privilege('anon', p.fn, 'execute')
  ),
  0::bigint,
  'grants: internal helpers have no grant to authenticated or anon'
);

select is(
  (select count(*) from ww_out o where o.body::text like '%+00:00%'),
  0::bigint,
  'wire: no saved response contains +00:00'
);

create temp table ww_cand (kind text primary key, id uuid not null);

insert into ww_cand (kind, id)
select 'approved', c.id from public.customers c where c.rider_id = seed.scoped_id(1, 3) and not c.deposit_waived order by c.id limit 1;

insert into ww_cand (kind, id)
select 'pending', c.id from public.customers c where c.rider_id = seed.scoped_id(1, 4) and not c.deposit_waived order by c.id limit 1;

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
select gen_random_uuid(), 'to_customer', 'ww_pgtap_a', 2, true, 'rider', 'customer', seed.scoped_id(1, 3), k.id, seed.scoped_id(1, 3)
from ww_cand k
where k.kind = 'approved';

select is(
  (select count(*) from ww_cand),
  2::bigint,
  'hook 88 fixture: the reference data has an unwaived customer for rider1 and for rider2'
);

select is(
  (select h.name || ':' || coalesce(h.day_fn, 'none') || ':' || h.after_fn from seed.hooks h where h.idx = 13),
  'waiver_requests:none:seed.hook_waiver_requests_after(date[],date)',
  'hook 88: registered at fixed PRNG index 13 with no day fn and the after fn'
);

select set_config('wrs.now', '', true);

select lives_ok(
  $$select seed.run_history(2, array[13])$$,
  'hook 88: run_history(2, [13]) completes'
);

select pg_temp.as_postgres();

select is(
  (
    select jsonb_agg(jsonb_build_object('status', a.status, 'requestedBy', a.requested_by, 'decidedBy', a.decided_by) order by a.status)
    from public.approval_requests a
    join ww_cand k on k.id = a.customer_id and k.kind = 'approved'
  ),
  jsonb_build_array(jsonb_build_object('status', 'approved', 'requestedBy', seed.scoped_id(1, 3), 'decidedBy', seed.scoped_id(1, 1))),
  'hook 88: rider1 requests and the owner approves a waiver for the first unwaived rider1 customer'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('status', a.status, 'requestedBy', a.requested_by, 'decidedBy', a.decided_by))
    from public.approval_requests a
    join ww_cand k on k.id = a.customer_id and k.kind = 'pending'
  ),
  jsonb_build_array(jsonb_build_object('status', 'pending', 'requestedBy', seed.scoped_id(1, 4), 'decidedBy', null)),
  'hook 88: rider2 has one pending waiver request for the first unwaived rider2 customer'
);

select is(
  (select c.deposit_waived from public.customers c join ww_cand k on k.id = c.id and k.kind = 'approved'),
  true,
  'hook 88: the approved customer is waived'
);

select is(
  (select c.deposit_waived from public.customers c join ww_cand k on k.id = c.id and k.kind = 'pending'),
  false,
  'hook 88: the pending customer stays unwaived'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('qty', d.qty, 'amount', d.amount, 'kind', d.kind) order by d.container_type)
    from public.deposit_entries d
    join ww_cand k on k.id = d.customer_id and k.kind = 'approved'
    where d.container_type = 'ww_pgtap_a'
  ),
  jsonb_build_array(jsonb_build_object('qty', 2, 'amount', 300, 'kind', 'waived')),
  'hook 88: fixture holds 2 x ww_pgtap_a at 150 -> one waived row, qty 2 amount 300 (2 x 150)'
);

select is(
  (select count(*) from public.customers c where c.first_name = 'Estrella' and c.last_name = 'Manalo' and c.phone = seed.scoped_phone('09171234567') and c.address = '22 Sampaguita St., Brgy. San Juan, Taytay, Rizal'),
  1::bigint,
  'hook 88: the cashier creates customer Estrella Manalo (phone 09171234567) despite the existing name'
);

select is(
  (
    select count(*)
    from public.approval_requests a
    join ww_cand k on k.id = a.customer_id
    where app.iso(a.created_at) like '%+00:00%'
  ),
  0::bigint,
  'hook 88: timestamps render through app.iso (no +00:00)'
);

select * from finish();
rollback;

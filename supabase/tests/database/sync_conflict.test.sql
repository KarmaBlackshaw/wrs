begin;
create extension if not exists pgtap with schema extensions;

select plan(44);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

select is(
  (select jsonb_build_object('name', h.name, 'day', h.day_fn, 'after', h.after_fn) from seed.hooks h where h.idx = 14),
  jsonb_build_object('name', 'sync_conflict', 'day', null, 'after', 'seed.hook_sync_conflict_after(date[],date)'),
  'register_hook(14, sync_conflict): fixed PRNG index 14, no day function and an after function, as 89_sync_conflict.ts exports only after()'
);

select is(
  (
    select count(*)::int
    from unnest(array['seed.hook_sync_conflict_push(text,jsonb)', 'seed.hook_sync_conflict_after(date[],date)']) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'hook 89: the two hook functions are executable by neither anon nor authenticated'
);

select is(
  (
    select count(*)::int
    from unnest(array[
      'app.is_sync_conflict_voidable(text,uuid,jsonb)',
      'app.to_sync_conflict(app.sync_conflict_v)',
      'app.get_sync_conflict(uuid)',
      'app.lock_pending_sync_conflict(uuid)',
      'app.void_conflict_record(text,uuid,text)'
    ]) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'grants: the five internal sync-conflict helpers are executable by neither anon nor authenticated'
);

select is(
  (
    select jsonb_object_agg(f.sig, jsonb_build_array(has_function_privilege('authenticated', f.sig, 'execute'), has_function_privilege('anon', f.sig, 'execute')))
    from unnest(array[
      'api.accept_sync_conflict(uuid)', 'api.void_sync_conflict(uuid,jsonb)',
      'app.accept_sync_conflict(uuid)', 'app.void_sync_conflict(uuid,jsonb)'
    ]) as f (sig)
  ),
  jsonb_build_object(
    'api.accept_sync_conflict(uuid)', jsonb_build_array(true, false), 'api.void_sync_conflict(uuid,jsonb)', jsonb_build_array(true, false),
    'app.accept_sync_conflict(uuid)', jsonb_build_array(true, false), 'app.void_sync_conflict(uuid,jsonb)', jsonb_build_array(true, false)
  ),
  'grants: each api wrapper and the app function it calls is executable by authenticated and not by anon'
);

select is(
  (
    select jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_array(p.provolatile, p.prosecdef, l.lanname))
    from pg_proc p
    join pg_language l on l.oid = p.prolang
    where p.oid in (
      'api.accept_sync_conflict(uuid)'::regprocedure, 'api.void_sync_conflict(uuid,jsonb)'::regprocedure,
      'app.accept_sync_conflict(uuid)'::regprocedure, 'app.void_sync_conflict(uuid,jsonb)'::regprocedure,
      'app.is_sync_conflict_voidable(text,uuid,jsonb)'::regprocedure, 'app.to_sync_conflict(app.sync_conflict_v)'::regprocedure,
      'app.get_sync_conflict(uuid)'::regprocedure, 'app.lock_pending_sync_conflict(uuid)'::regprocedure,
      'app.void_conflict_record(text,uuid,text)'::regprocedure
    )
  ),
  jsonb_build_object(
    'api.accept_sync_conflict(uuid)', jsonb_build_array('v', false, 'sql'),
    'api.void_sync_conflict(uuid,jsonb)', jsonb_build_array('v', false, 'sql'),
    'app.accept_sync_conflict(uuid)', jsonb_build_array('v', true, 'plpgsql'),
    'app.void_sync_conflict(uuid,jsonb)', jsonb_build_array('v', true, 'plpgsql'),
    'app.is_sync_conflict_voidable(text,uuid,jsonb)', jsonb_build_array('i', false, 'sql'),
    'app.to_sync_conflict(app.sync_conflict_v)', jsonb_build_array('s', false, 'sql'),
    'app.get_sync_conflict(uuid)', jsonb_build_array('s', true, 'plpgsql'),
    'app.lock_pending_sync_conflict(uuid)', jsonb_build_array('v', true, 'plpgsql'),
    'app.void_conflict_record(text,uuid,text)', jsonb_build_array('v', true, 'plpgsql')
  ),
  'volatility: api wrappers are volatile sql invokers; writes and locks are volatile definers; reads are stable; the voidable predicate is immutable'
);

select is(
  (
    select jsonb_build_array(c.reloptions, has_table_privilege('authenticated', 'app.sync_conflict_v', 'select'), has_table_privilege('anon', 'app.sync_conflict_v', 'select'))
    from pg_class c
    where c.oid = 'app.sync_conflict_v'::regclass
  ),
  jsonb_build_array(jsonb_build_array('security_invoker=true'), false, false),
  'app.sync_conflict_v is a security_invoker view that neither anon nor authenticated can read directly'
);

create temp table sc_pre_conflicts as
select s.id from public.sync_conflicts s;

create temp table sc_pre_trips as
select t.id from public.trips t;

select lives_ok(
  $$select seed.run_history(2, array[1, 14])$$,
  'run_history(2, [1, 14]) runs trips for 3 days, then the sync-conflict after hook, without error'
);

create temp table sc_hist as
select s.*
from public.sync_conflicts s
where s.id not in (select p.id from sc_pre_conflicts p);

create temp table sc_trip as
select t.id
from public.trips t
where t.id not in (select p.id from sc_pre_trips p) and t.rider_id = seed.scoped_id(1, 3) and t.status = 'open';

select is(
  (
    select jsonb_agg(jsonb_build_object('kind', h.op_kind, 'status', h.status, 'employee', h.employee_id) order by h.created_at, h.op_kind desc)
    from sc_hist h
  ),
  jsonb_build_array(
    jsonb_build_object('kind', 'payment.create', 'status', 'accepted', 'employee', seed.scoped_id(1, 3)),
    jsonb_build_object('kind', 'delivery.create', 'status', 'pending', 'employee', seed.scoped_id(1, 3))
  ),
  'hook 89: exactly two conflicts, both pushed by rider1 id(1,3): the over-balance payment at 11:00 (accepted by the owner at 11:30) and the over-limit delivery at 13:00 (left pending)'
);

select is(
  (
    select jsonb_build_object(
      'codes', h.codes,
      'refType', h.ref_type,
      'isPaymentRow', y.id = h.ref_id,
      'tripId', y.trip_id = (select t.id from sc_trip t),
      'amount', y.amount = (h.payload #>> '{payload,amount}')::int,
      'method', y.method,
      'collectedBy', y.collected_by,
      'voided', y.voided_at is not null
    )
    from sc_hist h
    join public.payments y on y.id = h.ref_id
    where h.op_kind = 'payment.create'
  ),
  jsonb_build_object(
    'codes', jsonb_build_array('payment.over_balance'),
    'refType', 'payment',
    'isPaymentRow', true,
    'tripId', true,
    'amount', true,
    'method', 'cash',
    'collectedBy', seed.scoped_id(1, 3),
    'voided', false
  ),
  'hook 89 payment: recorded in record mode on rider1''s open trip as a cash payment whose amount exceeds the balance, so the only code is payment.over_balance'
);

select is(
  (
    select jsonb_build_array(h.decided_by, h.decided_at, h.decision_reason)
    from sc_hist h
    where h.op_kind = 'payment.create'
  ),
  jsonb_build_array(seed.scoped_id(1, 1), seed.at((seed.window(2))[3], '11:30')::timestamptz(3), null),
  'hook 89 accept: decided by the owner id(1,1) at today 11:30 Manila (clamped to the run time), no decision reason'
);

select seed.act(seed.scoped_id(1, 1), 'owner', seed.run_now());

select is(
  (
    select ((app.get_customer(y.customer_id) ->> 'creditBalance')::bigint)
    from sc_hist h
    join public.payments y on y.id = h.ref_id
    where h.op_kind = 'payment.create'
  ),
  -10000::bigint,
  'hook 89 payment worked example: amount = balance before + 10000, so after the accepted payment the balance is before - (before + 10000) = -10000'
);

select is(
  (
    select jsonb_build_object(
      'refType', h.ref_type,
      'tripId', d.trip_id = (select t.id from sc_trip t),
      'paymentType', d.payment_type,
      'hasCreditCode', h.codes ?| array['credit.over_limit', 'credit.not_enabled', 'setting.not_set'],
      'voided', d.voided_at is not null
    )
    from sc_hist h
    join public.deliveries d on d.id = h.ref_id
    where h.op_kind = 'delivery.create'
  ),
  jsonb_build_object('refType', 'delivery', 'tripId', true, 'paymentType', 'credit', 'hasCreditCode', true, 'voided', false),
  'hook 89 delivery: recorded on rider1''s open trip as a credit delivery that breaks a credit rule, so its codes include a credit.* (or setting.not_set) violation'
);

select is(
  (
    select array[d.customer_id, y.customer_id]
    from sc_hist hd
    join public.deliveries d on d.id = hd.ref_id
    cross join sc_hist hp
    join public.payments y on y.id = hp.ref_id
    where hd.op_kind = 'delivery.create' and hp.op_kind = 'payment.create'
  ),
  (
    select (array(
      select c.id
      from public.customers c
      left join public.deliveries d on d.customer_id = c.id and d.trip_id = (select t.id from sc_trip t)
        and d.id not in (select h.ref_id from sc_hist h where h.op_kind = 'delivery.create')
      where (c.rider_id = seed.scoped_id(1, 3) or c.rider_id is null) and c.status = 'active' and seed.in_scope(c.id)
      order by d.id is not null, c.credit_enabled desc, c.id
    ))[1:2]
  ),
  'hook 89 targets: rider1''s and unassigned active customers ordered undelivered-on-the-trip first, credit-enabled first, then id; the delivery goes to the 1st and the payment to the 2nd'
);

create temp table sc_del as
select
  (h.payload #>> '{payload,lines,0,qty}')::int as qty,
  (h.payload #>> '{payload,lines,0,unitPrice}')::int as unit_price,
  (h.payload #>> '{payload,lines,0,emptiesCollected}')::int as empties_collected,
  d.amount,
  d.created_at,
  app.get_customer(d.customer_id) as customer
from sc_hist h
join public.deliveries d on d.id = h.ref_id
where h.op_kind = 'delivery.create';

select is(
  (select jsonb_build_array(x.qty, x.unit_price, x.amount, x.empties_collected between 0 and x.qty) from sc_del x),
  (
    select jsonb_build_array(
      case
        when (x.customer ->> 'creditEnabled')::boolean then greatest(
          1,
          floor((coalesce((x.customer ->> 'creditLimit')::bigint, 0) - ((x.customer ->> 'creditBalance')::bigint - x.amount))::numeric / x.unit_price)::int + 1
        )
        else 2
      end,
      app.price_at(seed.id(4, 1), x.created_at),
      x.qty * x.unit_price,
      true
    )
    from sc_del x
  ),
  'hook 89 overLimitDelivery worked example: qty = creditEnabled ? max(1, floor((limit - balance before) / price) + 1) : 2 (limit 100000, balance 0, price 3500 -> floor(28.57) + 1 = 29); unit price = round refill price at 13:00; amount = qty x price; emptiesCollected = min(held round, qty)'
);

select is(
  (
    select count(*)::int
    from sc_hist h
    where app.get_sync_conflict(h.id)::text like '%+00:00%' or app.get_sync_conflict(h.id) ->> 'occurredAt' not like '%Z'
  ),
  0,
  'hook 89: get_sync_conflict passes occurredAt through as the op''s ISO string (ends in Z, no +00:00)'
);

select pg_temp.as_postgres();

create temp table sc_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into sc_ids (label) values (cid.label) on conflict do nothing;
  select i.id from sc_ids i where i.label = cid.label;
$$;

create temp table sc_token (value text not null);

insert into sc_token (value) values ('sc' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok()
returns text
language sql
stable
as $$
  select t.value from sc_token t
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
        else jsonb_build_object('error', error_state)
      end;
  end;

  return result;
end;
$$;

grant execute on function pg_temp.try(text) to anon, authenticated;

create function pg_temp.rpc(persona text, active_role text, statement text)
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

  result := pg_temp.try(statement);

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.accept(persona text, active_role text, conflict_label text)
returns jsonb
language sql
as $$
  select pg_temp.rpc(accept.persona, accept.active_role, format('select api.accept_sync_conflict(%L::uuid)', pg_temp.cid(accept.conflict_label)))
$$;

create function pg_temp.void(persona text, active_role text, conflict_label text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(void.persona, void.active_role, format('select api.void_sync_conflict(%L::uuid, %L::jsonb)', pg_temp.cid(void.conflict_label), void.body))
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

create function pg_temp.summaries()
returns jsonb
language sql
as $$
  select jsonb_object_agg(i.label, v.summary)
  from app.sync_conflict_v v
  join sc_ids i on i.id = v.conflict_id
$$;

create function pg_temp.can_voids()
returns jsonb
language sql
as $$
  select jsonb_object_agg(i.label, app.to_sync_conflict(v) -> 'canVoid')
  from app.sync_conflict_v v
  join sc_ids i on i.id = v.conflict_id
$$;

create function pg_temp.state(conflict_label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'status', s.status,
    'decidedBy', (select i.label from sc_ids i where i.id = s.decided_by),
    'decidedAt', app.iso(s.decided_at),
    'decisionReason', s.decision_reason
  )
  from public.sync_conflicts s
  where s.id = pg_temp.cid(state.conflict_label)
$$;

create function pg_temp.voids_of(ref_label text)
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'status', v.status,
        'reason', v.reason,
        'amount', v.amount,
        'requestedBy', (select i.label from sc_ids i where i.id = v.requested_by),
        'approvedBy', (select i.label from sc_ids i where i.id = v.approved_by)
      )
      order by v.created_at, v.id
    ),
    '[]'::jsonb
  )
  from public.voids v
  where v.ref_id = pg_temp.cid(voids_of.ref_label)
$$;

create temp table sc_people (
  label text primary key,
  role public.role not null,
  first_name text not null
);

insert into sc_people (label, role, first_name)
values
  ('owner', 'owner', 'Olive'),
  ('cashier', 'cashier', 'Cass'),
  ('rider', 'rider', 'Ramon'),
  ('washer', 'washer', 'Wade');

do $$
declare
  person record;
begin
  for person in select p.label from sc_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Sc_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select pg_temp.cid(p.label), 'Sc_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, 'Sctester', true
from sc_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from sc_people p;

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

insert into public.settings (key, value, effective_from)
values ('void.approvalThreshold', '50000'::jsonb, '2030-01-01T00:00:00Z');

insert into public.products (id, name, kind)
values (pg_temp.cid('p_a'), 'a sc', 'other'), (pg_temp.cid('p_b'), 'B sc', 'other');

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status)
select pg_temp.cid(v.label), v.first_name, 'Sctester', pg_temp.tok() || '-' || v.label, 'Purok ' || v.label, pg_temp.cid('rider'), 'active'
from (values ('c_a', 'Ana'), ('c_b', 'Bea'), ('c_alias', 'Cora')) as v (label, first_name);

insert into public.trips (id, rider_id, created_by, status, loaded_at)
values (pg_temp.cid('t_open'), pg_temp.cid('rider'), pg_temp.cid('cashier'), 'open', '2030-06-15T01:00:00Z');

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, voided_at)
values
  (pg_temp.cid('d_1'), pg_temp.cid('t_open'), pg_temp.cid('c_a'), 60000, 'credit', null),
  (pg_temp.cid('d_voided'), pg_temp.cid('t_open'), pg_temp.cid('c_b'), 3500, 'credit', '2030-06-15T02:00:00Z'),
  (pg_temp.cid('d_alias'), pg_temp.cid('t_open'), pg_temp.cid('c_alias'), 7000, 'credit', null);

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
values
  (pg_temp.cid('d_1'), pg_temp.cid('p_b'), 1, 20000),
  (pg_temp.cid('d_1'), pg_temp.cid('p_a'), 2, 20000);

insert into public.payments (id, customer_id, amount, collected_by, source, trip_id, drawer_session_id, method)
values
  (pg_temp.cid('y_1'), pg_temp.cid('c_a'), 5000, pg_temp.cid('rider'), 'trip', pg_temp.cid('t_open'), null, 'cash'),
  (pg_temp.cid('y_pending'), pg_temp.cid('c_b'), 90000, pg_temp.cid('rider'), 'trip', pg_temp.cid('t_open'), null, 'cash'),
  (pg_temp.cid('y_alias'), pg_temp.cid('c_alias'), 2000, pg_temp.cid('rider'), 'trip', pg_temp.cid('t_open'), null, 'cash');

insert into public.voids (id, ref_type, ref_id, reason, amount, requested_by, status)
values (pg_temp.cid('v_pending'), 'payment', pg_temp.cid('y_pending'), 'Wrong amount', 90000, pg_temp.cid('cashier'), 'pending');

insert into public.client_ops (id, employee_id, kind, status, ref_type, ref_id, customer_id)
values
  (pg_temp.cid('op_alias'), pg_temp.cid('rider'), 'customer.create', 'conflict', 'customer', pg_temp.cid('c_alias'), pg_temp.cid('op_alias')),
  (pg_temp.cid('op_alias_d'), pg_temp.cid('rider'), 'delivery.create', 'applied', 'delivery', pg_temp.cid('d_alias'), pg_temp.cid('op_alias')),
  (pg_temp.cid('op_alias_y'), pg_temp.cid('rider'), 'payment.create', 'applied', 'payment', pg_temp.cid('y_alias'), pg_temp.cid('op_alias'));

insert into public.client_ops (id, employee_id, kind, status)
select pg_temp.cid('op_' || v.label), pg_temp.cid('rider'), 'trip.end', 'conflict'
from unnest(array[
  'k_pay', 'k_accepted', 'k_null', 'k_del', 'k_del_twin', 'k_del_done', 'k_pay_pending', 'k_voided',
  'k_alias_d', 'k_cust_plain', 'k_trip', 'k_newcust', 'k_release', 'k_waiver'
]) as v (label);

create function pg_temp.op(kind text, payload jsonb)
returns jsonb
language sql
as $$
  select jsonb_build_object('opId', gen_random_uuid(), 'occurredAt', '2030-06-15T03:00:00Z', 'kind', op.kind, 'payload', op.payload)
$$;

insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload, ref_type, ref_id, status, decided_by, decided_at)
values
  (pg_temp.cid('k_pay'), pg_temp.cid('op_k_pay'), pg_temp.cid('rider'), 'payment.create', '["payment.over_balance"]',
    pg_temp.op('payment.create', jsonb_build_object('customerId', pg_temp.cid('c_a'))), 'payment', pg_temp.cid('y_1'), 'pending', null, null),
  (pg_temp.cid('k_accepted'), pg_temp.cid('op_k_accepted'), pg_temp.cid('rider'), 'payment.create', '["payment.over_balance"]',
    pg_temp.op('payment.create', jsonb_build_object('customerId', pg_temp.cid('c_a'))), 'payment', pg_temp.cid('y_1'), 'accepted', pg_temp.cid('owner'), '2030-06-15T02:00:00Z'),
  (pg_temp.cid('k_null'), pg_temp.cid('op_k_null'), pg_temp.cid('rider'), 'delivery.create', '["reference.not_found"]',
    pg_temp.op('delivery.create', jsonb_build_object('customerId', gen_random_uuid())), null, null, 'pending', null, null),
  (pg_temp.cid('k_del'), pg_temp.cid('op_k_del'), pg_temp.cid('rider'), 'delivery.create', '["credit.over_limit"]',
    pg_temp.op('delivery.create', jsonb_build_object('customerId', pg_temp.cid('c_a'))), 'delivery', pg_temp.cid('d_1'), 'pending', null, null),
  (pg_temp.cid('k_del_twin'), pg_temp.cid('op_k_del_twin'), pg_temp.cid('rider'), 'delivery.create', '["trip.over_remaining"]',
    pg_temp.op('delivery.create', jsonb_build_object('customerId', pg_temp.cid('c_a'))), 'delivery', pg_temp.cid('d_1'), 'pending', null, null),
  (pg_temp.cid('k_del_done'), pg_temp.cid('op_k_del_done'), pg_temp.cid('rider'), 'delivery.create', '["price.changed"]',
    pg_temp.op('delivery.create', jsonb_build_object('customerId', pg_temp.cid('c_a'))), 'delivery', pg_temp.cid('d_1'), 'accepted', pg_temp.cid('owner'), '2030-06-15T02:00:00Z'),
  (pg_temp.cid('k_pay_pending'), pg_temp.cid('op_k_pay_pending'), pg_temp.cid('rider'), 'payment.create', '["payment.over_balance"]',
    pg_temp.op('payment.create', jsonb_build_object('customerId', pg_temp.cid('c_b'))), 'payment', pg_temp.cid('y_pending'), 'pending', null, null),
  (pg_temp.cid('k_voided'), pg_temp.cid('op_k_voided'), pg_temp.cid('rider'), 'delivery.create', '["credit.over_limit"]',
    pg_temp.op('delivery.create', jsonb_build_object('customerId', pg_temp.cid('c_b'))), 'delivery', pg_temp.cid('d_voided'), 'pending', null, null),
  (pg_temp.cid('k_alias'), pg_temp.cid('op_alias'), pg_temp.cid('rider'), 'customer.create', '["customer.duplicate_phone"]',
    pg_temp.op('customer.create', jsonb_build_object('id', pg_temp.cid('op_alias'), 'firstName', 'Coraline', 'lastName', 'Offline', 'phone', '09171112222')),
    'customer', pg_temp.cid('c_alias'), 'pending', null, null),
  (pg_temp.cid('k_alias_d'), pg_temp.cid('op_k_alias_d'), pg_temp.cid('rider'), 'delivery.create', '["credit.not_enabled"]',
    pg_temp.op('delivery.create', jsonb_build_object('customerId', pg_temp.cid('op_alias'))), 'delivery', pg_temp.cid('d_alias'), 'pending', null, null),
  (pg_temp.cid('k_cust_plain'), pg_temp.cid('op_k_cust_plain'), pg_temp.cid('rider'), 'customer.create', '["customer.interval_required"]',
    pg_temp.op('customer.create', jsonb_build_object('id', gen_random_uuid(), 'firstName', 'X', 'lastName', 'Y', 'phone', '09173334444')),
    'customer', pg_temp.cid('c_b'), 'pending', null, null),
  (pg_temp.cid('k_trip'), pg_temp.cid('op_k_trip'), pg_temp.cid('rider'), 'trip.end', '["trip.not_open"]',
    pg_temp.op('trip.end', jsonb_build_object('tripId', pg_temp.cid('t_open'))), 'trip', pg_temp.cid('t_open'), 'pending', null, null),
  (pg_temp.cid('k_newcust'), pg_temp.cid('op_k_newcust'), pg_temp.cid('rider'), 'customer.create', '["conflict"]',
    pg_temp.op('customer.create', jsonb_build_object('id', gen_random_uuid(), 'firstName', 'Juan', 'lastName', 'Dela Cruz', 'phone', '09170000000')),
    null, null, 'pending', null, null),
  (pg_temp.cid('k_release'), pg_temp.cid('op_k_release'), pg_temp.cid('rider'), 'customer.release', '["customer.not_owner"]',
    pg_temp.op('customer.release', jsonb_build_object('customerId', pg_temp.cid('c_b'))), 'customer', pg_temp.cid('c_b'), 'pending', null, null),
  (pg_temp.cid('k_waiver'), pg_temp.cid('op_k_waiver'), pg_temp.cid('rider'), 'waiver_request.create', '["reference.not_found"]',
    pg_temp.op('waiver_request.create', jsonb_build_object('customerId', pg_temp.cid('op_alias'))), null, null, 'pending', null, null);

select is(
  pg_temp.summaries(),
  jsonb_build_object(
    'k_pay', 'Ana Sctester · payment',
    'k_accepted', 'Ana Sctester · payment',
    'k_null', '',
    'k_del', 'Ana Sctester · 2× a sc, 1× B sc',
    'k_del_twin', 'Ana Sctester · 2× a sc, 1× B sc',
    'k_del_done', 'Ana Sctester · 2× a sc, 1× B sc',
    'k_pay_pending', 'Bea Sctester · payment',
    'k_voided', 'Bea Sctester',
    'k_alias', 'Cora Sctester · 09171112222',
    'k_alias_d', 'Cora Sctester',
    'k_cust_plain', 'Bea Sctester · 09173334444',
    'k_trip', 'trip end',
    'k_newcust', 'Juan Dela Cruz · 09170000000',
    'k_release', 'Bea Sctester · release',
    'k_waiver', 'Cora Sctester · deposit waiver'
  ),
  'SUMMARY_SQL: customer from delivery/payment ref, else the customer ref, else the payload customerId resolved through its customer.create op (k_waiver: op_alias -> Cora), else payload first+last name; delivery lines "qty× name" by name ignoring case (a < B); concat_ws skips a null part (a delivery without lines has no separator); no customer and no kind part -> ""'
);

select is(
  pg_temp.can_voids(),
  jsonb_build_object(
    'k_pay', true, 'k_accepted', true, 'k_null', true, 'k_del', true, 'k_del_twin', true, 'k_del_done', true, 'k_pay_pending', true, 'k_voided', true,
    'k_alias', true, 'k_alias_d', true, 'k_cust_plain', false, 'k_trip', false, 'k_newcust', true, 'k_release', false, 'k_waiver', true
  ),
  'isVoidable: refId null, refType delivery/payment, or a customer ref with customer.duplicate_phone -> true; any other customer ref (k_cust_plain, k_release) or a trip ref -> false'
);

select is(
  pg_temp.accept('washer', 'washer', 'k_pay'),
  pg_temp.forbidden(),
  'accept gate: washer is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.accept('rider', 'rider', 'k_pay'),
  pg_temp.forbidden(),
  'accept gate: rider is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.accept('cashier', 'owner', 'k_pay'),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'accept gate: cashier sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.void('cashier', 'cashier', 'k_null', jsonb_build_object('reason', 'x')),
  pg_temp.forbidden(),
  'void gate: cashier is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.accept('anon', null, 'k_pay'),
  jsonb_build_object('error', '42501'),
  'anon: execute on api.accept_sync_conflict is revoked -> 42501'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.accept_sync_conflict(%L::uuid)', gen_random_uuid())),
  jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Sync conflict not found.'),
  'accept: unknown id -> 404 not_found "Sync conflict not found."'
);

select is(
  pg_temp.accept('owner', 'owner', 'k_accepted'),
  jsonb_build_object('error', 'approval.not_pending', 'status', 409, 'message', 'This conflict has already been handled.', 'details', jsonb_build_object('status', 'accepted')),
  'accept: an accepted conflict -> 409 approval.not_pending with details.status'
);

select is(
  pg_temp.accept('owner', 'owner', 'k_null'),
  jsonb_build_object('error', 'conflict', 'status', 409, 'message', 'Nothing was recorded for this conflict. It can only be voided.'),
  'accept: refId null -> 409 conflict, no details'
);

select is(
  pg_temp.accept('owner', 'owner', 'k_pay'),
  jsonb_build_object(
    'conflictId', pg_temp.cid('k_pay'),
    'opKind', 'payment.create',
    'codes', jsonb_build_array('payment.over_balance'),
    'riderName', 'Ramon Sctester',
    'occurredAt', '2030-06-15T03:00:00Z',
    'summary', 'Ana Sctester · payment',
    'refType', 'payment',
    'refId', pg_temp.cid('y_1'),
    'status', 'accepted',
    'canVoid', true
  ),
  'accept: pending payment conflict -> TSyncConflict with status accepted; occurredAt is the op''s raw string; the recorded payment is kept as is'
);

select is(
  pg_temp.state('k_pay') || jsonb_build_object('paymentVoided', (select y.voided_at is not null from public.payments y where y.id = pg_temp.cid('y_1'))),
  jsonb_build_object('status', 'accepted', 'decidedBy', 'owner', 'decidedAt', '2030-06-15T04:00:00.000Z', 'decisionReason', null, 'paymentVoided', false),
  'accept: decided_by = owner, decided_at = ctx.now (wrs.now), no reason, payment untouched'
);

select is(
  jsonb_build_array(
    pg_temp.void('owner', 'owner', 'k_null', 'null'::jsonb),
    pg_temp.void('owner', 'owner', 'k_null', '[]'::jsonb),
    pg_temp.void('owner', 'owner', 'k_null', '{}'::jsonb),
    pg_temp.void('owner', 'owner', 'k_null', jsonb_build_object('reason', 5)),
    pg_temp.void('owner', 'owner', 'k_null', jsonb_build_object('reason', E' \t\n ')),
    pg_temp.void('owner', 'owner', 'k_null', jsonb_build_object('reason', repeat('x', 256)))
  ),
  jsonb_build_array(
    pg_temp.invalid('body'), pg_temp.invalid('body'), pg_temp.invalid('reason'), pg_temp.invalid('reason'), pg_temp.invalid('reason'), pg_temp.invalid('reason')
  ),
  'void validation (rejectBodySchema): body not an object -> field body; reason missing, not a string, blank after trim, or 256 chars -> field reason'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.void_sync_conflict(%L::uuid, %L::jsonb)', gen_random_uuid(), jsonb_build_object('reason', 'x'))),
  jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Sync conflict not found.'),
  'void: unknown id with a valid body -> 404 not_found'
);

select is(
  pg_temp.void('owner', 'owner', 'k_accepted', jsonb_build_object('reason', 'x')),
  jsonb_build_object('error', 'approval.not_pending', 'status', 409, 'message', 'This conflict has already been handled.', 'details', jsonb_build_object('status', 'accepted')),
  'void: an accepted conflict -> 409 approval.not_pending'
);

select is(
  jsonb_build_array(
    pg_temp.void('owner', 'owner', 'k_trip', jsonb_build_object('reason', 'x')),
    pg_temp.void('owner', 'owner', 'k_cust_plain', jsonb_build_object('reason', 'x'))
  ),
  jsonb_build_array(
    jsonb_build_object('error', 'conflict', 'status', 409, 'message', 'This conflict has nothing to void. Accept it instead.', 'details', jsonb_build_object('refType', 'trip')),
    jsonb_build_object('error', 'conflict', 'status', 409, 'message', 'This conflict has nothing to void. Accept it instead.', 'details', jsonb_build_object('refType', 'customer'))
  ),
  'void: not voidable (trip ref; customer ref without customer.duplicate_phone) -> 409 conflict with details.refType'
);

select is(
  pg_temp.void('owner', 'owner', 'k_null', jsonb_build_object('reason', '  Never happened  ')),
  jsonb_build_object(
    'conflictId', pg_temp.cid('k_null'),
    'opKind', 'delivery.create',
    'codes', jsonb_build_array('reference.not_found'),
    'riderName', 'Ramon Sctester',
    'occurredAt', '2030-06-15T03:00:00Z',
    'summary', '',
    'refType', null,
    'refId', null,
    'status', 'voided',
    'canVoid', true
  ),
  'void: refId null -> no targets, conflict marked voided'
);

select is(
  pg_temp.state('k_null'),
  jsonb_build_object('status', 'voided', 'decidedBy', 'owner', 'decidedAt', '2030-06-15T04:00:00.000Z', 'decisionReason', 'Never happened'),
  'void: decided_by owner at wrs.now, decision_reason is the trimmed reason'
);

select is(
  (pg_temp.void('owner', 'owner', 'k_del', jsonb_build_object('reason', 'Wrong customer')) ->> 'status'),
  'voided',
  'void: delivery conflict -> status voided'
);

select is(
  jsonb_build_object(
    'voids', pg_temp.voids_of('d_1'),
    'voidedAt', (select app.iso(d.voided_at) from public.deliveries d where d.id = pg_temp.cid('d_1'))
  ),
  jsonb_build_object(
    'voids', jsonb_build_array(jsonb_build_object('status', 'approved', 'reason', 'Wrong customer', 'amount', 60000, 'requestedBy', 'owner', 'approvedBy', 'owner')),
    'voidedAt', '2030-06-15T04:00:00.000Z'
  ),
  'void delivery: requestVoid with bypassThreshold -> a 60000 void (>= threshold 50000) is approved at once and the delivery is voided'
);

select is(
  jsonb_build_object('twin', pg_temp.state('k_del_twin'), 'done', pg_temp.state('k_del_done')),
  jsonb_build_object(
    'twin', jsonb_build_object('status', 'voided', 'decidedBy', 'owner', 'decidedAt', '2030-06-15T04:00:00.000Z', 'decisionReason', 'Wrong customer'),
    'done', jsonb_build_object('status', 'accepted', 'decidedBy', 'owner', 'decidedAt', '2030-06-15T02:00:00.000Z', 'decisionReason', null)
  ),
  'void cascade: another pending conflict on the same delivery is voided with the same decision; an already accepted one is left alone'
);

select is(
  pg_temp.void('owner', 'owner', 'k_pay_pending', jsonb_build_object('reason', 'Duplicate')) ->> 'status',
  'voided',
  'void: payment conflict whose payment already has a pending void -> status voided'
);

select is(
  jsonb_build_object(
    'voids', pg_temp.voids_of('y_pending'),
    'voidedAt', (select app.iso(y.voided_at) from public.payments y where y.id = pg_temp.cid('y_pending'))
  ),
  jsonb_build_object(
    'voids', jsonb_build_array(jsonb_build_object('status', 'approved', 'reason', 'Wrong amount', 'amount', 90000, 'requestedBy', 'cashier', 'approvedBy', 'owner')),
    'voidedAt', '2030-06-15T04:00:00.000Z'
  ),
  'void payment with a pending void: applyVoid approves the existing request (keeps its reason and requester), no second void row'
);

select is(
  pg_temp.void('owner', 'owner', 'k_voided', jsonb_build_object('reason', 'Again')) ->> 'status',
  'voided',
  'void: conflict on an already voided delivery -> status voided'
);

select is(
  jsonb_build_object(
    'voids', pg_temp.voids_of('d_voided'),
    'voidedAt', (select app.iso(d.voided_at) from public.deliveries d where d.id = pg_temp.cid('d_voided'))
  ),
  jsonb_build_object('voids', '[]'::jsonb, 'voidedAt', '2030-06-15T02:00:00.000Z'),
  'void: an already voided record is skipped (no void row, voided_at unchanged)'
);

select is(
  pg_temp.void('owner', 'owner', 'k_alias', jsonb_build_object('reason', 'Same person')) ->> 'status',
  'voided',
  'void: alias conflict (customer ref + customer.duplicate_phone) -> status voided'
);

select is(
  jsonb_build_object(
    'delivery', pg_temp.voids_of('d_alias'),
    'payment', pg_temp.voids_of('y_alias'),
    'deliveryVoided', (select d.voided_at is not null from public.deliveries d where d.id = pg_temp.cid('d_alias')),
    'paymentVoided', (select y.voided_at is not null from public.payments y where y.id = pg_temp.cid('y_alias')),
    'customerKept', exists (select 1 from public.customers c where c.id = pg_temp.cid('c_alias'))
  ),
  jsonb_build_object(
    'delivery', jsonb_build_array(jsonb_build_object('status', 'approved', 'reason', 'Same person', 'amount', 7000, 'requestedBy', 'owner', 'approvedBy', 'owner')),
    'payment', jsonb_build_array(jsonb_build_object('status', 'approved', 'reason', 'Same person', 'amount', 2000, 'requestedBy', 'owner', 'approvedBy', 'owner')),
    'deliveryVoided', true,
    'paymentVoided', true,
    'customerKept', true
  ),
  'void alias: every delivery and payment recorded through client ops on the alias id (the conflict''s clientOpId) is voided; the customer row stays'
);

select is(
  pg_temp.state('k_alias_d'),
  jsonb_build_object('status', 'voided', 'decidedBy', 'owner', 'decidedAt', '2030-06-15T04:00:00.000Z', 'decisionReason', 'Same person'),
  'void alias cascade: the pending conflict on the aliased delivery is voided with the same decision'
);

select is(
  pg_temp.accept('owner', 'owner', 'k_del_twin'),
  jsonb_build_object('error', 'approval.not_pending', 'status', 409, 'message', 'This conflict has already been handled.', 'details', jsonb_build_object('status', 'voided')),
  'accept after a cascade void -> 409 approval.not_pending with details.status voided'
);

select * from finish();
rollback;

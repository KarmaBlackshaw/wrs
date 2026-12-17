begin;
create extension if not exists pgtap with schema extensions;

select plan(73);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table vd_pre_voids as
select v.id from public.voids v;

select is(
  (select jsonb_build_object('name', h.name, 'day', h.day_fn, 'after', h.after_fn) from seed.hooks h where h.idx = 10),
  jsonb_build_object('name', 'voids', 'day', 'seed.hook_voids_day(date,boolean,uuid)', 'after', null),
  'register_hook(10, voids): fixed PRNG index 10, a day function and no after function, as 75_voids.ts exports only day()'
);

select is(
  (
    select count(*)::int
    from unnest(array['seed.hook_voids_reason()', 'seed.hook_voids_pending_bulk(date)', 'seed.hook_voids_day(date,boolean,uuid)']) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'hook 75: the three hook functions are executable by neither anon nor authenticated'
);

select lives_ok(
  $$select seed.run_history(2, array[2, 10])$$,
  'run_history(2, [2, 10]) runs walk-in sales and voids for 3 days without error'
);

create temp table vd_hist as
select v.*
from public.voids v
where v.id not in (select p.id from vd_pre_voids p);

select is(
  (
    select jsonb_agg(
      jsonb_build_object(
        'day', app.manila_date(h.created_at),
        'refType', h.ref_type,
        'amount', h.amount,
        'reason', h.reason,
        'requestedBy', h.requested_by,
        'status', h.status,
        'approvedBy', h.approved_by,
        'decisionReason', h.decision_reason
      )
      order by h.created_at, h.id
    )
    from vd_hist h
  ),
  jsonb_build_array(
    jsonb_build_object(
      'day', (seed.window(2))[1], 'refType', 'walk_in_sale', 'amount', 60000, 'reason', 'Rung up the wrong product',
      'requestedBy', seed.scoped_id(1, 2), 'status', 'rejected', 'approvedBy', seed.scoped_id(1, 1), 'decisionReason', 'The sale went through, keep it'
    ),
    jsonb_build_object(
      'day', (seed.window(2))[3], 'refType', 'walk_in_sale', 'amount', 60000, 'reason', 'Entered twice by mistake',
      'requestedBy', seed.scoped_id(1, 2), 'status', 'pending', 'approvedBy', null, 'decisionReason', null
    )
  ),
  'hook 75: rand stream 10 = mulberry32(10) gives 0.50199, 0.91749, 0.69132. Day 1 (2 days ago): bulk sale 50 at the 24+ tier price 1200 = 60000 >= threshold 50000 -> pending, pick floor(0.50199 x 3) = 1 -> "Rung up the wrong product", owner rejects. Day 2: 0.91749 >= 0.15 -> no void. Today: pick floor(0.69132 x 3) = 2 -> "Entered twice by mistake", stays pending'
);

select is(
  (
    select count(*)::int
    from vd_hist h
    join public.walk_in_sales w on w.id = h.ref_id
    join public.drawer_sessions s on s.id = w.drawer_session_id
    join public.walk_in_sale_lines l on l.sale_id = w.id
    where w.voided_at is null
      and w.payment_type = 'cash'
      and w.amount = 60000
      and s.cashier_id = seed.scoped_id(1, 2)
      and app.manila_date(s.opened_at) = app.manila_date(h.created_at)
      and l.product_id = seed.id(4, 5)
      and l.qty = 50
      and (select count(*) from public.walk_in_sale_lines x where x.sale_id = w.id) = 1
  ),
  2,
  'hook 75: each void targets that day''s bulk cash sale of 50 bottled at the tier price 1200 (one line, 60000) in the seed cashier''s session, and neither sale is voided (pending and rejected do not reverse)'
);

select is(
  (
    select count(*)::int
    from vd_hist h
    where exists (select 1 from public.container_movements m where m.ref_type = 'void' and m.ref_id = h.id)
      or exists (select 1 from public.stock_entries e where e.ref_type = 'void' and e.ref_id = h.id)
      or exists (select 1 from public.deposit_entries d where d.ref_type = 'void' and d.ref_id = h.id)
      or exists (select 1 from public.void_refunds f where f.void_id = h.id)
  ),
  0,
  'hook 75: the pending and the rejected void write no reversal rows'
);

select is(
  (select count(*)::int from vd_hist h where app.get_void(h.id)::text like '%+00:00%' or app.get_void(h.id) ->> 'createdAt' not like '%Z'),
  0,
  'hook 75: get_void renders every timestamp through app.iso (ends in Z, no +00:00)'
);

create temp table vd_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into vd_ids (label) values (cid.label) on conflict do nothing;
  select i.id from vd_ids i where i.label = cid.label;
$$;

create temp table vd_token (value text not null);

insert into vd_token (value) values ('vd' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok()
returns text
language sql
stable
as $$
  select t.value from vd_token t
$$;

create temp table vd_out (
  label text primary key,
  body jsonb
);

create function pg_temp.out(label text)
returns jsonb
language sql
stable
as $$
  select o.body from vd_out o where o.label = out.label
$$;

create function pg_temp.save(label text, body jsonb)
returns jsonb
language plpgsql
as $$
begin
  delete from vd_out o where o.label = save.label;
  insert into vd_out (label, body) values (save.label, save.body);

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

create function pg_temp.create_v(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(create_v.persona, create_v.active_role, format('select api.create_void(%L::jsonb)', create_v.body))
$$;

create function pg_temp.decide(persona text, active_role text, fn text, void_id uuid, body jsonb default null)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    decide.persona,
    decide.active_role,
    format('select api.%I(%L::uuid%s)', decide.fn, decide.void_id, case when decide.body is null then '' else format(', %L::jsonb', decide.body) end)
  )
$$;

create function pg_temp.request(persona text, active_role text, ref_type text, ref_label text, is_bypass boolean)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    request.persona,
    request.active_role,
    format('select app.request_void(%L, %L::uuid, %L, %L::boolean)', request.ref_type, pg_temp.cid(request.ref_label), 'Internal void', request.is_bypass),
    true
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

create function pg_temp.already_voided()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'void.already_voided', 'status', 409, 'message', 'This record is already voided or has a pending void.')
$$;

create function pg_temp.not_found()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Void not found.')
$$;

create function pg_temp.tx_iso()
returns text
language sql
stable
as $$
  select app.iso(now()::timestamptz(3))
$$;

create temp table vd_people (
  label text primary key,
  role public.role not null,
  first_name text not null
);

insert into vd_people (label, role, first_name)
values
  ('owner', 'owner', 'Olive'),
  ('cashier', 'cashier', 'Cass'),
  ('cashier_b', 'cashier', 'Cara'),
  ('rider', 'rider', 'Ramon'),
  ('washer', 'washer', 'Wade');

create function pg_temp.pname(label text)
returns text
language sql
stable
as $$
  select p.first_name || ' Vdtester' from vd_people p where p.label = pname.label
$$;

create function pg_temp.wire(
  ref_type text,
  ref_label text,
  amount integer,
  summary text,
  reason text,
  requester text,
  status text,
  approver text,
  decided_at text,
  decision_reason text default null
)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'refType', wire.ref_type,
    'refId', pg_temp.cid(wire.ref_label),
    'amount', wire.amount,
    'summary', wire.summary,
    'reason', wire.reason,
    'requestedById', pg_temp.cid(wire.requester),
    'requestedByName', pg_temp.pname(wire.requester),
    'status', wire.status,
    'approvedById', case when wire.approver is null then null else pg_temp.cid(wire.approver) end,
    'approvedByName', case when wire.approver is null then null else pg_temp.pname(wire.approver) end,
    'decidedAt', wire.decided_at,
    'decisionReason', wire.decision_reason,
    'createdAt', '2030-06-15T04:00:00.000Z',
    'updatedAt', pg_temp.tx_iso()
  )
$$;

create function pg_temp.refund_of(body jsonb)
returns jsonb
language sql
immutable
as $$
  select (refund_of.body -> 'refund') - 'id' - 'voidId'
$$;

create function pg_temp.refund(amount integer, method text, session_label text, creator text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'amount', refund.amount,
    'method', refund.method,
    'drawerSessionId', case when refund.session_label is null then null else pg_temp.cid(refund.session_label) end,
    'createdBy', pg_temp.cid(refund.creator),
    'createdByName', pg_temp.pname(refund.creator),
    'createdAt', '2030-06-15T04:00:00.000Z',
    'updatedAt', pg_temp.tx_iso()
  )
$$;

create function pg_temp.movements(void_id uuid)
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'type', m.type,
        'containerType', m.container_type,
        'qty', m.qty,
        'full', m."full",
        'from', m.from_location,
        'to', m.to_location,
        'riderId', m.rider_id,
        'customerId', m.customer_id,
        'reason', m.reason,
        'createdBy', m.created_by
      )
      order by m.type, m.from_location, m.qty
    ),
    '[]'::jsonb
  )
  from public.container_movements m
  where m.ref_type = 'void' and m.ref_id = movements.void_id
$$;

create function pg_temp.deposits(void_id uuid)
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'customerId', d.customer_id,
        'containerType', d.container_type,
        'qty', d.qty,
        'amount', d.amount,
        'kind', d.kind,
        'method', d.method,
        'tripId', d.trip_id,
        'drawerSessionId', d.drawer_session_id,
        'createdBy', d.created_by
      )
      order by d.method, d.amount
    ),
    '[]'::jsonb
  )
  from public.deposit_entries d
  where d.ref_type = 'void' and d.ref_id = deposits.void_id
$$;

create function pg_temp.voided_at(table_name text, ref_label text)
returns text
language plpgsql
as $$
declare
  stamp timestamptz;
begin
  execute format('select x.voided_at from public.%I x where x.id = $1', voided_at.table_name) into stamp using pg_temp.cid(voided_at.ref_label);

  return app.iso(stamp);
end;
$$;

do $$
declare
  person record;
begin
  for person in select p.label from vd_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Vd_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select pg_temp.cid(p.label), 'Vd_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, 'Vdtester', true
from vd_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from vd_people p;

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

insert into public.settings (key, value, effective_from)
values ('void.approvalThreshold', '50000'::jsonb, '2030-01-01T00:00:00Z');

insert into public.container_types (code, deliverable, deposit_amount)
values ('vd_pgtap_r', true, 100);

insert into public.products (id, name, kind)
values (pg_temp.cid('p_a'), 'a vd', 'other'), (pg_temp.cid('p_b'), 'B vd', 'other');

insert into public.consumables (id, name, unit, kind)
values (pg_temp.cid('cons'), 'Vd cap', 'pc', 'per_unit');

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status)
select pg_temp.cid(v.label), v.first_name, pg_temp.tok(), pg_temp.tok() || '-' || v.label, 'Purok ' || v.label, pg_temp.cid('rider'), 'active'
from (values ('c_a', 'Ana'), ('c_b', 'Bea')) as v (label, first_name);

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash, closed_at)
values
  (pg_temp.cid('s_open'), pg_temp.cid('cashier'), '2030-06-15T00:00:00Z', 100000, null),
  (pg_temp.cid('s_closed'), pg_temp.cid('cashier'), '2030-06-14T00:00:00Z', 100000, '2030-06-14T10:00:00Z'),
  (pg_temp.cid('s_other_open'), pg_temp.cid('cashier_b'), '2030-06-15T02:00:00Z', 100000, null);

insert into public.trips (id, rider_id, created_by, status, loaded_at, received_drawer_session_id)
values
  (pg_temp.cid('t_open'), pg_temp.cid('rider'), pg_temp.cid('cashier'), 'open', '2030-06-15T01:00:00Z', null),
  (pg_temp.cid('t_back'), pg_temp.cid('rider'), pg_temp.cid('cashier'), 'returned', '2030-06-14T01:00:00Z', pg_temp.cid('s_closed'));

insert into public.walk_in_sales (id, drawer_session_id, customer_id, amount, payment_type)
values
  (pg_temp.cid('w_open'), pg_temp.cid('s_open'), pg_temp.cid('c_a'), 3000, 'cash'),
  (pg_temp.cid('w_closed_cash'), pg_temp.cid('s_closed'), null, 4000, 'cash'),
  (pg_temp.cid('w_closed_wallet'), pg_temp.cid('s_closed'), pg_temp.cid('c_b'), 2500, 'e_wallet'),
  (pg_temp.cid('w_credit'), pg_temp.cid('s_closed'), pg_temp.cid('c_b'), 2000, 'credit'),
  (pg_temp.cid('w_zero'), pg_temp.cid('s_closed'), null, 0, 'cash'),
  (pg_temp.cid('w_big'), pg_temp.cid('s_closed'), null, 60000, 'cash'),
  (pg_temp.cid('w_equal'), pg_temp.cid('s_closed'), null, 50000, 'cash'),
  (pg_temp.cid('w_below'), pg_temp.cid('s_open'), null, 49999, 'cash');

insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
values
  (pg_temp.cid('w_open'), pg_temp.cid('p_b'), 3, 600),
  (pg_temp.cid('w_open'), pg_temp.cid('p_a'), 2, 600),
  (pg_temp.cid('w_closed_cash'), pg_temp.cid('p_a'), 1, 4000);

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type)
values
  (pg_temp.cid('d_open'), pg_temp.cid('t_open'), pg_temp.cid('c_a'), 5000, 'cash'),
  (pg_temp.cid('d_back'), pg_temp.cid('t_back'), pg_temp.cid('c_b'), 6000, 'cash');

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
values (pg_temp.cid('d_open'), pg_temp.cid('p_b'), 1, 5000);

insert into public.payments (id, customer_id, amount, collected_by, source, trip_id, drawer_session_id, method)
values
  (pg_temp.cid('y_open'), pg_temp.cid('c_a'), 700, pg_temp.cid('cashier'), 'drawer', null, pg_temp.cid('s_open'), 'cash'),
  (pg_temp.cid('y_big'), pg_temp.cid('c_b'), 90000, pg_temp.cid('cashier'), 'drawer', null, pg_temp.cid('s_closed'), 'cash');

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, ref_type, ref_id, created_by)
values
  (gen_random_uuid(), 'filled', 'vd_pgtap_r', 1, true, 'station', 'station', null, null, 'walk_in_sale', pg_temp.cid('w_open'), pg_temp.cid('cashier')),
  (gen_random_uuid(), 'to_customer', 'vd_pgtap_r', 2, true, 'station', 'customer', null, pg_temp.cid('c_a'), 'walk_in_sale', pg_temp.cid('w_open'), pg_temp.cid('cashier')),
  (gen_random_uuid(), 'returned', 'vd_pgtap_r', 1, false, 'customer', 'station', null, pg_temp.cid('c_a'), 'walk_in_sale', pg_temp.cid('w_open'), pg_temp.cid('cashier')),
  (gen_random_uuid(), 'to_customer', 'vd_pgtap_r', 1, true, 'rider', 'customer', pg_temp.cid('rider'), pg_temp.cid('c_a'), 'delivery', pg_temp.cid('d_open'), pg_temp.cid('rider')),
  (gen_random_uuid(), 'to_customer', 'vd_pgtap_r', 2, true, 'rider', 'customer', pg_temp.cid('rider'), pg_temp.cid('c_b'), 'delivery', pg_temp.cid('d_back'), pg_temp.cid('rider')),
  (gen_random_uuid(), 'collected', 'vd_pgtap_r', 1, false, 'customer', 'rider', pg_temp.cid('rider'), pg_temp.cid('c_b'), 'delivery', pg_temp.cid('d_back'), pg_temp.cid('rider'));

insert into public.stock_entries (id, consumable_id, qty, kind, ref_type, ref_id, created_by)
values
  (gen_random_uuid(), pg_temp.cid('cons'), -1.5, 'usage', 'walk_in_sale', pg_temp.cid('w_open'), pg_temp.cid('cashier')),
  (gen_random_uuid(), pg_temp.cid('cons'), -2, 'usage', 'walk_in_sale', pg_temp.cid('w_big'), pg_temp.cid('cashier'));

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by, method, trip_id, drawer_session_id, ref_type, ref_id)
values
  (gen_random_uuid(), pg_temp.cid('c_a'), 'vd_pgtap_r', 2, 200, 'collected', pg_temp.cid('cashier'), 'cash', null, pg_temp.cid('s_open'), 'walk_in_sale', pg_temp.cid('w_open')),
  (gen_random_uuid(), pg_temp.cid('c_b'), 'vd_pgtap_r', 1, 100, 'collected', pg_temp.cid('cashier'), 'cash', null, pg_temp.cid('s_closed'), 'walk_in_sale', pg_temp.cid('w_closed_wallet')),
  (gen_random_uuid(), pg_temp.cid('c_b'), 'vd_pgtap_r', 1, 100, 'collected', pg_temp.cid('cashier'), 'e_wallet', null, pg_temp.cid('s_closed'), 'walk_in_sale', pg_temp.cid('w_closed_wallet')),
  (gen_random_uuid(), pg_temp.cid('c_b'), 'vd_pgtap_r', 1, 100, 'refunded', pg_temp.cid('cashier'), 'cash', null, pg_temp.cid('s_closed'), 'walk_in_sale', pg_temp.cid('w_closed_wallet')),
  (gen_random_uuid(), pg_temp.cid('c_a'), 'vd_pgtap_r', 1, 100, 'collected', pg_temp.cid('rider'), 'cash', pg_temp.cid('t_open'), null, 'delivery', pg_temp.cid('d_open')),
  (gen_random_uuid(), pg_temp.cid('c_b'), 'vd_pgtap_r', 1, 100, 'collected', pg_temp.cid('rider'), 'cash', pg_temp.cid('t_back'), null, 'delivery', pg_temp.cid('d_back'));

select is(
  (
    select count(*)::int
    from unnest(array[
      'app.reject_reason(jsonb)',
      'app.to_void(app.void_query)',
      'app.with_void_refunds(jsonb)',
      'app.get_void(uuid)',
      'app.lock_void_target(text,uuid)',
      'app.is_open_drawer_session(uuid)',
      'app.void_refund_drawer(uuid)',
      'app.reverse_void(uuid,text,uuid,app.void_target,uuid)',
      'app.request_void(text,uuid,text,boolean)',
      'app.lock_pending_void(uuid)',
      'app.apply_void(uuid)'
    ]) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'grants: the eleven internal void helpers are executable by neither anon nor authenticated'
);

select is(
  (
    select jsonb_object_agg(f.sig, jsonb_build_array(has_function_privilege('authenticated', f.sig, 'execute'), has_function_privilege('anon', f.sig, 'execute')))
    from unnest(array[
      'api.create_void(jsonb)', 'api.approve_void(uuid)', 'api.reject_void(uuid,jsonb)',
      'app.create_void(jsonb)', 'app.approve_void(uuid)', 'app.reject_void(uuid,jsonb)'
    ]) as f (sig)
  ),
  jsonb_build_object(
    'api.create_void(jsonb)', jsonb_build_array(true, false), 'api.approve_void(uuid)', jsonb_build_array(true, false), 'api.reject_void(uuid,jsonb)', jsonb_build_array(true, false),
    'app.create_void(jsonb)', jsonb_build_array(true, false), 'app.approve_void(uuid)', jsonb_build_array(true, false), 'app.reject_void(uuid,jsonb)', jsonb_build_array(true, false)
  ),
  'grants: each api wrapper and the app function it calls is executable by authenticated and not by anon'
);

select is(
  (
    select jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_array(p.provolatile, p.prosecdef, l.lanname))
    from pg_proc p
    join pg_language l on l.oid = p.prolang
    where p.oid in ('api.create_void(jsonb)'::regprocedure, 'api.approve_void(uuid)'::regprocedure, 'api.reject_void(uuid,jsonb)'::regprocedure,
      'app.create_void(jsonb)'::regprocedure, 'app.approve_void(uuid)'::regprocedure, 'app.reject_void(uuid,jsonb)'::regprocedure)
  ),
  jsonb_build_object(
    'api.create_void(jsonb)', jsonb_build_array('v', false, 'sql'), 'api.approve_void(uuid)', jsonb_build_array('v', false, 'sql'), 'api.reject_void(uuid,jsonb)', jsonb_build_array('v', false, 'sql'),
    'app.create_void(jsonb)', jsonb_build_array('v', true, 'plpgsql'), 'app.approve_void(uuid)', jsonb_build_array('v', true, 'plpgsql'), 'app.reject_void(uuid,jsonb)', jsonb_build_array('v', true, 'plpgsql')
  ),
  'wrappers: api.* are volatile sql security invoker, app.* are volatile plpgsql security definer'
);

select is(
  (
    select jsonb_build_array(c.reloptions, has_table_privilege('authenticated', 'app.void_query', 'select'), has_table_privilege('anon', 'app.void_query', 'select'))
    from pg_class c
    where c.oid = 'app.void_query'::regclass
  ),
  jsonb_build_array(jsonb_build_array('security_invoker=true'), false, false),
  'app.void_query is a security_invoker view that neither anon nor authenticated can read directly'
);

select is(
  pg_temp.create_v('washer', 'washer', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', 'x')),
  pg_temp.forbidden(),
  'create gate: washer is not in [cashier, owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.create_v('rider', 'rider', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', 'x')),
  pg_temp.forbidden(),
  'create gate: rider is not in [cashier, owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.create_v('cashier', 'owner', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', 'x')),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'create gate: cashier sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.rpc('anon', null, format('select api.create_void(%L::jsonb)', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', 'x'))) ->> 'error',
  '42501',
  'create gate: anon has no execute on api.create_void -> 42501 permission denied'
);

select is(
  pg_temp.decide('cashier', 'cashier', 'approve_void', gen_random_uuid()),
  pg_temp.forbidden(),
  'approve gate: cashier is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.decide('cashier', 'cashier', 'reject_void', gen_random_uuid(), '{"reason": "x"}'),
  pg_temp.forbidden(),
  'reject gate: cashier is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('anon', null, format('select api.approve_void(%L::uuid)', gen_random_uuid())) ->> 'error',
  '42501',
  'approve gate: anon has no execute on api.approve_void -> 42501 permission denied'
);

select is(
  pg_temp.create_v('cashier', 'cashier', '[]'::jsonb),
  pg_temp.invalid('body'),
  'create validation: a non-object body -> 400 field body'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'))),
  pg_temp.invalid('reason'),
  'create validation: reason missing -> 400 field reason'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', E' \t\n ')),
  pg_temp.invalid('reason'),
  'create validation: whitespace-only reason trims to 0 characters (min 1) -> 400 field reason'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', repeat('x', 256))),
  pg_temp.invalid('reason'),
  'create validation: 256 characters (max 255) -> 400 field reason'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'payment', 'refId', pg_temp.cid('y_open'), 'reason', 'x')),
  pg_temp.invalid('refType'),
  'create validation: refType payment is excluded from the body enum -> 400 field refType'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refId', pg_temp.cid('w_open'), 'reason', 'x')),
  pg_temp.invalid('refType'),
  'create validation: refType missing -> 400 field refType'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', 'not-a-uuid', 'reason', 'x')),
  pg_temp.invalid('refId'),
  'create validation: refId not a uuid -> 400 field refId'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_void', gen_random_uuid(), '{"reason": "   "}'),
  pg_temp.invalid('reason'),
  'reject validation: blank reason trims to 0 characters -> 400 field reason'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', gen_random_uuid(), 'reason', 'x')),
  jsonb_build_object('error', 'reference.not_found', 'status', 422, 'message', 'The record to void doesn''t exist.', 'details', jsonb_build_object('field', 'refId')),
  'create: unknown refId -> 422 reference.not_found with details {field: refId}'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'delivery', 'refId', pg_temp.cid('w_open'), 'reason', 'x')),
  jsonb_build_object('error', 'reference.not_found', 'status', 422, 'message', 'The record to void doesn''t exist.', 'details', jsonb_build_object('field', 'refId')),
  'create: a walk-in sale id sent as refType delivery is looked up in deliveries -> 422 reference.not_found'
);

select is(
  pg_temp.decide('owner', 'owner', 'approve_void', gen_random_uuid()),
  pg_temp.not_found(),
  'approve: unknown void id -> 404 not_found Void not found.'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_void', gen_random_uuid(), '{"reason": "x"}'),
  pg_temp.not_found(),
  'reject: unknown void id -> 404 not_found Void not found.'
);

select is(
  pg_temp.save('w_open', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', '  Wrong item  '))) - 'id',
  pg_temp.wire('walk_in_sale', 'w_open', 3000, 'Ana ' || pg_temp.tok() || ' · 2× a vd, 3× B vd', 'Wrong item', 'cashier', 'approved', 'cashier', '2030-06-15T04:00:00.000Z')
    || jsonb_build_object('refund', null),
  'create walk-in 3000 < threshold 50000 -> applied at once: approved by the requester, decidedAt = wrs.now, reason trimmed, summary "first last · qty× name" ordered by name under und-x-icu (a vd before B vd), refund null because the cash drops out of the still-open drawer'
);

select is(
  pg_temp.voided_at('walk_in_sales', 'w_open'),
  '2030-06-15T04:00:00.000Z',
  'create walk-in applied: the sale voided_at = wrs.now'
);

select is(
  pg_temp.movements((pg_temp.out('w_open') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('type', 'to_customer', 'containerType', 'vd_pgtap_r', 'qty', 2, 'full', true, 'from', 'customer', 'to', 'station', 'riderId', null, 'customerId', pg_temp.cid('c_a'), 'reason', null, 'createdBy', pg_temp.cid('cashier')),
    jsonb_build_object('type', 'returned', 'containerType', 'vd_pgtap_r', 'qty', 1, 'full', false, 'from', 'station', 'to', 'customer', 'riderId', null, 'customerId', pg_temp.cid('c_a'), 'reason', null, 'createdBy', pg_temp.cid('cashier'))
  ),
  'reverse containers: each non-filled movement is copied with from/to swapped (same type, qty, full), ref void; the filled top-up is skipped'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('consumableId', e.consumable_id, 'qty', e.qty, 'kind', e.kind, 'reason', e.reason, 'createdBy', e.created_by))
    from public.stock_entries e
    where e.ref_type = 'void' and e.ref_id = (pg_temp.out('w_open') ->> 'id')::uuid
  ),
  jsonb_build_array(jsonb_build_object('consumableId', pg_temp.cid('cons'), 'qty', 1.5, 'kind', 'void', 'reason', null, 'createdBy', pg_temp.cid('cashier'))),
  'reverse stock: usage -1.5 becomes a void entry of -(-1.5) = 1.5, ref void'
);

select is(
  pg_temp.deposits((pg_temp.out('w_open') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('customerId', pg_temp.cid('c_a'), 'containerType', 'vd_pgtap_r', 'qty', 2, 'amount', 200, 'kind', 'refunded', 'method', 'cash', 'tripId', null, 'drawerSessionId', pg_temp.cid('s_open'), 'createdBy', pg_temp.cid('cashier'))
  ),
  'reverse deposits: a cash deposit collected in a still-open drawer is refunded from that same drawer (qty 2, amount 200)'
);

select is(
  (select count(*)::int from public.void_refunds f where f.void_id = (pg_temp.out('w_open') ->> 'id')::uuid),
  0,
  'refund cash: a sale whose drawer is still open writes no void_refunds row'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_open'), 'reason', 'again')),
  pg_temp.already_voided(),
  'create on a voided record -> 409 void.already_voided'
);

select is(
  pg_temp.save('w_closed_cash', pg_temp.create_v('owner', 'owner', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_closed_cash'), 'reason', 'Owner void'))) - 'id' - 'refund',
  pg_temp.wire('walk_in_sale', 'w_closed_cash', 4000, 'Walk-in · 1× a vd', 'Owner void', 'owner', 'approved', 'owner', '2030-06-15T04:00:00.000Z'),
  'create as owner: a walk-in without a customer is summarised "Walk-in · 1× a vd"'
);

select is(
  pg_temp.refund_of(pg_temp.out('w_closed_cash')),
  pg_temp.refund(4000, 'cash', 's_other_open', 'owner'),
  'refund cash: closed-drawer cash sale 4000 is refunded from the current drawer; the owner holds none, so the newest open drawer (cashier_b, opened 02:00 > 00:00) is used'
);

select is(
  (
    select jsonb_build_array(f.id, f.void_id)
    from public.void_refunds f
    where f.void_id = (pg_temp.out('w_closed_cash') ->> 'id')::uuid
  ),
  jsonb_build_array(pg_temp.out('w_closed_cash') -> 'refund' -> 'id', pg_temp.out('w_closed_cash') -> 'id'),
  'refund wire: refund.id is the stored void_refunds row and refund.voidId is the void id'
);

select is(
  pg_temp.refund_of(pg_temp.save('w_closed_wallet', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_closed_wallet'), 'reason', 'Wallet')))),
  pg_temp.refund(2500, 'e_wallet', null, 'cashier'),
  'refund cash: an e-wallet sale in a closed drawer is refunded as e_wallet with no drawer session (only cash goes to the current drawer)'
);

select is(
  pg_temp.deposits((pg_temp.out('w_closed_wallet') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('customerId', pg_temp.cid('c_b'), 'containerType', 'vd_pgtap_r', 'qty', 1, 'amount', 100, 'kind', 'refunded', 'method', 'cash', 'tripId', null, 'drawerSessionId', pg_temp.cid('s_open'), 'createdBy', pg_temp.cid('cashier')),
    jsonb_build_object('customerId', pg_temp.cid('c_b'), 'containerType', 'vd_pgtap_r', 'qty', 1, 'amount', 100, 'kind', 'refunded', 'method', 'e_wallet', 'tripId', null, 'drawerSessionId', null, 'createdBy', pg_temp.cid('cashier'))
  ),
  'reverse deposits: only kind collected is reversed; cash collected in a closed drawer goes to the requester''s open drawer (cashier -> s_open), e_wallet gets no drawer'
);

select is(
  (pg_temp.save('w_credit', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_credit'), 'reason', 'Credit'))) -> 'refund'),
  'null'::jsonb,
  'refund cash: a credit sale gets no refund'
);

select is(
  (pg_temp.save('w_zero', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_zero'), 'reason', 'Zero'))) -> 'refund'),
  'null'::jsonb,
  'refund cash: an amount 0 sale gets no refund'
);

select is(
  pg_temp.save('w_big', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_big'), 'reason', 'Too big'))) - 'id',
  pg_temp.wire('walk_in_sale', 'w_big', 60000, '', 'Too big', 'cashier', 'pending', null, null) || jsonb_build_object('refund', null),
  'create walk-in 60000 >= threshold 50000 -> pending, no approver, no decidedAt; a sale with no lines summarises to "" (coalesce)'
);

select is(
  jsonb_build_array(
    pg_temp.voided_at('walk_in_sales', 'w_big'),
    (select count(*)::int from public.stock_entries e where e.ref_type = 'void' and e.ref_id = (pg_temp.out('w_big') ->> 'id')::uuid)
  ),
  '[null, 0]'::jsonb,
  'pending void: the sale is not voided and nothing is reversed yet'
);

select is(
  pg_temp.create_v('owner', 'owner', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_big'), 'reason', 'Again')),
  pg_temp.already_voided(),
  'create on a record with a pending void -> 409 void.already_voided'
);

select set_config('wrs.now', '2030-06-16T01:30:00.000Z', true);

select is(
  pg_temp.save('w_big_approved', pg_temp.decide('owner', 'owner', 'approve_void', (pg_temp.out('w_big') ->> 'id')::uuid)) - 'refund',
  pg_temp.wire('walk_in_sale', 'w_big', 60000, '', 'Too big', 'cashier', 'approved', 'owner', '2030-06-16T01:30:00.000Z') || jsonb_build_object('id', pg_temp.out('w_big') -> 'id'),
  'approve: status approved, approvedBy the owner, requestedBy stays the cashier, decidedAt = new wrs.now, createdAt unchanged'
);

select is(
  pg_temp.refund_of(pg_temp.out('w_big_approved')) - 'createdAt',
  pg_temp.refund(60000, 'cash', 's_open', 'owner') - 'createdAt',
  'approve refund: the closed-drawer cash goes to the requester''s drawer (cashier -> s_open, preferred over the newer s_other_open); created by the approving owner'
);

select is(
  jsonb_build_array(
    pg_temp.voided_at('walk_in_sales', 'w_big'),
    (
      select jsonb_agg(jsonb_build_object('qty', e.qty, 'createdBy', e.created_by))
      from public.stock_entries e
      where e.ref_type = 'void' and e.ref_id = (pg_temp.out('w_big') ->> 'id')::uuid
    )
  ),
  jsonb_build_array('2030-06-16T01:30:00.000Z', jsonb_build_array(jsonb_build_object('qty', 2, 'createdBy', pg_temp.cid('owner')))),
  'approve reverses: sale voided at the approval time and usage -2 reversed as +2 by the owner'
);

select is(
  pg_temp.decide('owner', 'owner', 'approve_void', (pg_temp.out('w_big') ->> 'id')::uuid),
  pg_temp.not_pending('approved'),
  'approve twice -> 409 approval.not_pending with details {status: approved}'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_void', (pg_temp.out('w_big') ->> 'id')::uuid, '{"reason": "late"}'),
  pg_temp.not_pending('approved'),
  'reject after approve -> 409 approval.not_pending with details {status: approved}'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_big'), 'reason', 'Again')),
  pg_temp.already_voided(),
  'create after the approval voided the record -> 409 void.already_voided'
);

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  pg_temp.save('w_equal', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_equal'), 'reason', 'Equal'))) ->> 'status',
  'pending',
  'threshold: amount 50000 = threshold 50000 is not below it -> pending'
);

select is(
  pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'walk_in_sale', 'refId', pg_temp.cid('w_below'), 'reason', 'Below')) ->> 'status',
  'approved',
  'threshold: amount 49999 < threshold 50000 -> approved at once'
);

select set_config('wrs.now', '2030-06-16T01:30:00.000Z', true);

select is(
  pg_temp.decide('owner', 'owner', 'reject_void', (pg_temp.out('w_equal') ->> 'id')::uuid, '{"reason": "  Keep it  "}') - 'id',
  pg_temp.wire('walk_in_sale', 'w_equal', 50000, '', 'Equal', 'cashier', 'rejected', 'owner', '2030-06-16T01:30:00.000Z', 'Keep it') || jsonb_build_object('refund', null),
  'reject: status rejected, approvedBy the owner, decidedAt = wrs.now, decisionReason trimmed to "Keep it"'
);

select is(
  pg_temp.voided_at('walk_in_sales', 'w_equal'),
  null::text,
  'reject: the sale is not voided'
);

select is(
  pg_temp.decide('owner', 'owner', 'reject_void', (pg_temp.out('w_equal') ->> 'id')::uuid, '{"reason": "x"}'),
  pg_temp.not_pending('rejected'),
  'reject twice -> 409 approval.not_pending with details {status: rejected}'
);

select is(
  pg_temp.decide('owner', 'owner', 'approve_void', (pg_temp.out('w_equal') ->> 'id')::uuid),
  pg_temp.not_pending('rejected'),
  'approve after reject -> 409 approval.not_pending with details {status: rejected}'
);

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  pg_temp.save('d_open', pg_temp.create_v('owner', 'owner', jsonb_build_object('refType', 'delivery', 'refId', pg_temp.cid('d_open'), 'reason', 'Wrong house'))) - 'id',
  pg_temp.wire('delivery', 'd_open', 5000, 'Ana ' || pg_temp.tok() || ' · 1× B vd', 'Wrong house', 'owner', 'approved', 'owner', '2030-06-15T04:00:00.000Z')
    || jsonb_build_object('refund', null),
  'delivery on an open trip: summary "first last · 1× B vd"; no drawer and the trip is not received -> no cash refund'
);

select is(
  pg_temp.movements((pg_temp.out('d_open') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('type', 'to_customer', 'containerType', 'vd_pgtap_r', 'qty', 1, 'full', true, 'from', 'customer', 'to', 'rider', 'riderId', pg_temp.cid('rider'), 'customerId', pg_temp.cid('c_a'), 'reason', null, 'createdBy', pg_temp.cid('owner'))
  ),
  'reverse containers, trip still out: rider -> customer becomes customer -> rider and keeps the rider id'
);

select is(
  pg_temp.deposits((pg_temp.out('d_open') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('customerId', pg_temp.cid('c_a'), 'containerType', 'vd_pgtap_r', 'qty', 1, 'amount', 100, 'kind', 'refunded', 'method', 'cash', 'tripId', pg_temp.cid('t_open'), 'drawerSessionId', null, 'createdBy', pg_temp.cid('owner'))
  ),
  'reverse deposits, unreceived trip: the refund stays on the trip (tripId t_open) with no drawer session'
);

select is(
  pg_temp.refund_of(pg_temp.save('d_back', pg_temp.create_v('cashier', 'cashier', jsonb_build_object('refType', 'delivery', 'refId', pg_temp.cid('d_back'), 'reason', 'Returned')))),
  pg_temp.refund(6000, 'cash', 's_open', 'cashier'),
  'delivery on a returned trip received into s_closed: cash 6000 landed in a drawer and has no open drawer of its own -> refunded from the requester''s drawer s_open'
);

select is(
  pg_temp.movements((pg_temp.out('d_back') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('type', 'to_customer', 'containerType', 'vd_pgtap_r', 'qty', 2, 'full', true, 'from', 'customer', 'to', 'station', 'riderId', null, 'customerId', pg_temp.cid('c_b'), 'reason', null, 'createdBy', pg_temp.cid('cashier')),
    jsonb_build_object('type', 'collected', 'containerType', 'vd_pgtap_r', 'qty', 1, 'full', false, 'from', 'station', 'to', 'customer', 'riderId', null, 'customerId', pg_temp.cid('c_b'), 'reason', null, 'createdBy', pg_temp.cid('cashier'))
  ),
  'reverse containers, trip back (returned): the rider side becomes station and riderId is cleared'
);

select is(
  pg_temp.deposits((pg_temp.out('d_back') ->> 'id')::uuid),
  jsonb_build_array(
    jsonb_build_object('customerId', pg_temp.cid('c_b'), 'containerType', 'vd_pgtap_r', 'qty', 1, 'amount', 100, 'kind', 'refunded', 'method', 'cash', 'tripId', null, 'drawerSessionId', pg_temp.cid('s_open'), 'createdBy', pg_temp.cid('cashier'))
  ),
  'reverse deposits, received trip: the cash deposit is refunded from the requester''s drawer, not the trip'
);

select is(
  pg_temp.save('y_open', pg_temp.request('cashier', 'cashier', 'payment', 'y_open', false)) - 'id',
  pg_temp.wire('payment', 'y_open', 700, 'Ana ' || pg_temp.tok() || ' · payment', 'Internal void', 'cashier', 'approved', 'cashier', '2030-06-15T04:00:00.000Z')
    || jsonb_build_object('refund', null),
  'app.request_void on a payment (sync-conflict path): summary "first last · payment"; drawer still open -> no refund'
);

select is(
  pg_temp.voided_at('payments', 'y_open'),
  '2030-06-15T04:00:00.000Z',
  'app.request_void on a payment: the payment voided_at = wrs.now'
);

select is(
  (
    with saved as (select pg_temp.save('y_big', pg_temp.request('owner', 'owner', 'payment', 'y_big', true)) as body)
    select jsonb_build_array(saved.body ->> 'status', pg_temp.refund_of(saved.body)) from saved
  ),
  jsonb_build_array('approved', pg_temp.refund(90000, 'cash', 's_other_open', 'owner')),
  'bypass_threshold true: 90000 >= 50000 is still applied at once; closed-drawer cash refunded from the newest open drawer because the owner holds none'
);

select is(
  pg_temp.request('owner', 'owner', 'payment', 'y_big', false),
  pg_temp.already_voided(),
  'app.request_void on a voided payment -> 409 void.already_voided'
);

select is(
  app.with_void_refunds(jsonb_build_array(
    jsonb_build_object('id', pg_temp.out('w_closed_cash') -> 'id', 'tag', 2),
    jsonb_build_object('id', pg_temp.out('w_open') -> 'id', 'tag', 1)
  )),
  jsonb_build_array(
    jsonb_build_object('id', pg_temp.out('w_closed_cash') -> 'id', 'tag', 2, 'refund', pg_temp.out('w_closed_cash') -> 'refund'),
    jsonb_build_object('id', pg_temp.out('w_open') -> 'id', 'tag', 1, 'refund', null)
  ),
  'with_void_refunds: keeps the input order and fields, adds the refund (or null) per row'
);

select is(
  app.with_void_refunds('[]'::jsonb),
  '[]'::jsonb,
  'with_void_refunds: an empty list stays []'
);

select is(
  (select v.summary from app.void_query v where v.id = (pg_temp.out('w_open') ->> 'id')::uuid),
  'Ana ' || pg_temp.tok() || ' · 2× a vd, 3× B vd',
  'app.void_query: summary column matches the wire (a vd sorts before B vd under und-x-icu; C collation would put B first)'
);

select is(
  (select count(*)::int from vd_out o where o.body::text like '%+00:00%'),
  0,
  'wire: no returned body contains +00:00'
);

select * from finish();
rollback;

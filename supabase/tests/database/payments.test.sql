begin;
create extension if not exists pgtap with schema extensions;

select plan(133);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table pm_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into pm_ids (label) values (did.label) on conflict do nothing;
  select i.id from pm_ids i where i.label = did.label;
$$;

create temp table pm_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from pm_results r where r.label = res.label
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

create function pg_temp.call(fn text, body jsonb, persona text default 'cash', active_role text default 'cashier')
returns jsonb
language sql
as $$
  select pg_temp.rpc(call.persona, call.active_role, format('select api.%s(%L)', call.fn, call.body))
$$;

create function pg_temp.internal(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc('int:' || internal.persona, internal.active_role, format('select app.record_payment(%L)', internal.body))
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

create function pg_temp.ids(page jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(i.value -> 'id' order by i.n), '[]'::jsonb)
  from jsonb_array_elements(page -> 'items') with ordinality as i (value, n)
$$;

create function pg_temp.idlist(variadic labels text[])
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(pg_temp.did(l.label) order by l.n), '[]'::jsonb)
  from unnest(idlist.labels) with ordinality as l (label, n)
$$;

create function pg_temp.pay(customer text, amount integer, method text default 'cash', extras jsonb default '{}')
returns jsonb
language sql
as $$
  select jsonb_build_object('customerId', pg_temp.did(pay.customer), 'amount', pay.amount, 'method', pay.method) || pay.extras
$$;

create function pg_temp.owed(customer text)
returns bigint
language sql
as $$
  select b.credit_balance::bigint from app.customer_balances_v b where b.customer_id = pg_temp.did(owed.customer)
$$;

create temp table pm_existing_payments as
select p.id from public.payments p;

select seed.run_history(2, array[2, 3]);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

create temp table pm_history as
select p.*
from public.payments p
where p.id not in (select e.id from pm_existing_payments e);

select ok(
  exists (
    select 1
    from seed.hooks h
    where h.idx = 3
      and h.name = 'payments'
      and h.day_fn::regprocedure = 'seed.hook_payments_day(date, boolean, uuid)'::regprocedure
      and h.after_fn is null
  ),
  'hook 30 is registered at fixed PRNG index 3 as payments with a day function and no after function'
);

select ok(
  (
    select coalesce(
      bool_and(
        h.collected_by = seed.scoped_id(1, 2)
        and h.source = 'drawer'
        and h.trip_id is null
        and h.voided_at is null
        and h.method in ('cash', 'e_wallet')
        and h.amount >= 1
        and h.id between seed.scoped_id(16, 0) and seed.scoped_id(16, 99999999)
        and exists (select 1 from public.customers c where c.id = h.customer_id and c.credit_enabled)
        and exists (select 1 from public.drawer_sessions s where s.id = h.drawer_session_id and s.cashier_id = seed.scoped_id(1, 2))
      ),
      true
    )
    from pm_history h
  ),
  'every seeded payment is collected by SEED_ACTOR.cashier into her drawer for a credit-enabled customer, with a group-16 id, cash or e_wallet, never voided and never on a trip'
);

select ok(
  (select coalesce(bool_and(app.to_payment(v)::text not like '%+00:00%'), true) from app.payment_v v join pm_history h on h.id = v.id),
  'no seeded payment renders a +00:00 timestamp through app.to_payment'
);

select ok(
  (
    select coalesce(bool_and(h.created_at >= (select min(app.manila_day_start(d)) from unnest(seed.window(2)) d)), true)
    from pm_history h
  ),
  'every seeded payment falls inside the 3-day history window (today - 2 .. today)'
);

create temp table pm_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into pm_people (label, role, username)
select p.label, p.role::public.role, 'Pay_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('cash', 'cashier'),
  ('cash2', 'cashier'),
  ('boss', 'owner'),
  ('rider', 'rider'),
  ('rider2', 'rider')
) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from pm_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from pm_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from pm_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('round', true, 20000), ('slim', false, 15000)
on conflict (code) do nothing;

insert into pm_ids (label, id)
values
  ('zero', 'a0000000-0000-4000-8000-000000000001'),
  ('hk', 'a0000000-0000-4000-8000-000000000002'),
  ('pay_a', 'b0000000-0000-4000-8000-0000000000a1'),
  ('pay_b', 'b0000000-0000-4000-8000-0000000000b2'),
  ('pay_c', 'b0000000-0000-4000-8000-0000000000c3'),
  ('pay_d', 'b0000000-0000-4000-8000-0000000000d4'),
  ('pay_e', 'b0000000-0000-4000-8000-0000000000e5'),
  ('pay_1', 'b0000000-0000-4000-8000-000000000001'),
  ('pay_t1', 'b0000000-0000-4000-8000-0000000000f1'),
  ('dep_a', 'c0000000-0000-4000-8000-0000000000a1'),
  ('dep_b', 'c0000000-0000-4000-8000-0000000000b2'),
  ('dep_c', 'c0000000-0000-4000-8000-0000000000c3'),
  ('dep_d', 'c0000000-0000-4000-8000-0000000000d4');

insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
select pg_temp.did(c.label), initcap(c.label), 'Buyer', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address', c.is_credit, 100000
from (values
  ('owes', true),
  ('owes2', true),
  ('clear', true),
  ('trips', true),
  ('p1', true),
  ('p2', true),
  ('zero', true),
  ('hk', true)
) as c (label, is_credit);

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.did('drawer'), pg_temp.did('cash'), '2026-11-01T00:00:00Z', 100000);

insert into public.trips (id, rider_id, created_by, status, loaded_at)
values
  (pg_temp.did('trip'), pg_temp.did('rider'), pg_temp.did('boss'), 'open', '2026-11-01T00:00:00Z'),
  (pg_temp.did('trip2'), pg_temp.did('rider2'), pg_temp.did('boss'), 'open', '2026-11-01T00:00:00Z'),
  (pg_temp.did('trip_done'), pg_temp.did('rider'), pg_temp.did('boss'), 'reconciled', '2026-10-30T00:00:00Z');

insert into public.walk_in_sales (id, created_at, drawer_session_id, customer_id, amount, payment_type)
values
  (gen_random_uuid(), '2026-11-01T02:00:00Z', pg_temp.did('drawer'), pg_temp.did('owes'), 10000, 'credit'),
  (gen_random_uuid(), '2026-11-01T02:00:00Z', pg_temp.did('drawer'), pg_temp.did('owes2'), 500, 'credit'),
  (gen_random_uuid(), '2026-11-01T02:00:00Z', pg_temp.did('drawer'), pg_temp.did('trips'), 1000, 'credit');

select set_config('wrs.now', '2031-03-01T02:00:00.000Z', true);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname, p.prosecdef, p.provolatile) in (
      ('api', 'create_payment', false, 'v'),
      ('api', 'list_payments', false, 's'),
      ('api', 'list_deposits', false, 's'),
      ('app', 'create_payment', true, 'v'),
      ('app', 'record_payment', true, 'v'),
      ('app', 'list_payments', true, 's'),
      ('app', 'list_deposits', true, 's')
    )),
  7::bigint,
  'api wrappers are security invoker with the same volatility as their app function (volatile create, stable lists); every app function is security definer'
);

select ok(
  (
    select bool_and(p.proconfig @> array['search_path=""'])
    from pg_proc p
    where p.oid in (
      'app.record_payment(jsonb)'::regprocedure,
      'app.create_payment(jsonb)'::regprocedure,
      'app.list_payments(jsonb)'::regprocedure,
      'app.list_deposits(jsonb)'::regprocedure,
      'app.to_payment(app.payment_v)'::regprocedure,
      'api.create_payment(jsonb)'::regprocedure,
      'api.list_payments(jsonb)'::regprocedure,
      'api.list_deposits(jsonb)'::regprocedure
    )
  ),
  'every new function pins search_path to the empty string'
);

select is(
  pg_temp.rpc('anon', null, format('select api.%s(%L)', f.fn, '{}')),
  '{"error":"42501"}'::jsonb,
  format('anon cannot execute api.%s: execute is granted to authenticated only', f.fn)
)
from (values ('create_payment'), ('list_payments'), ('list_deposits')) as f (fn);

select is(
  pg_temp.rpc('cash', 'cashier', s.statement),
  '{"error":"42501"}'::jsonb,
  format('authenticated cannot run the internal helper behind: %s', s.statement)
)
from (values
  ('select app.record_payment(''{}'')'),
  ('select app.to_payment(null)'),
  ('select to_jsonb(count(*)) from app.payment_v')
) as s (statement);

select is(
  pg_temp.call(f.fn, '{}', 'cash', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  format('%s: a cashier sending x-active-role owner gets 403 auth.role_not_held', f.fn)
)
from (values ('create_payment'), ('list_payments'), ('list_deposits')) as f (fn);

select is(
  pg_temp.call('create_payment', '{}', 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'create_payment: routes/payment.ts allows cashier only, so an active owner gets 403 auth.role_forbidden before body validation'
);

select is(
  pg_temp.call('create_payment', '{}', 'rider', 'rider'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'create_payment: an active rider also gets 403 auth.role_forbidden (riders pay only through sync, routes/payment.ts roles cashier)'
);

select is(
  pg_temp.call(f.fn, '{}', f.persona, f.active_role),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  format('%s: routes allow owner only, so an active %s gets 403 auth.role_forbidden', f.fn, f.active_role)
)
from (values
  ('list_payments', 'cash', 'cashier'),
  ('list_payments', 'rider', 'rider'),
  ('list_deposits', 'cash', 'cashier'),
  ('list_deposits', 'rider', 'rider')
) as f (fn, persona, active_role);

select is(
  pg_temp.call('create_payment', replace(c.body, 'C', pg_temp.did('owes')::text)::jsonb),
  pg_temp.invalid(c.field),
  format('create_payment with body %s fails paymentCreateSchema with 400 field %s', c.body, c.field)
)
from (values
  ('[]', 'body'),
  ('"x"', 'body'),
  ('{}', 'customerId'),
  ('{"id":5,"customerId":"C","amount":100,"method":"cash"}', 'id'),
  ('{"id":null,"customerId":"C","amount":100,"method":"cash"}', 'id'),
  ('{"id":"x","customerId":"C","amount":100,"method":"cash"}', 'id'),
  ('{"customerId":5,"amount":100,"method":"cash"}', 'customerId'),
  ('{"customerId":null,"amount":100,"method":"cash"}', 'customerId'),
  ('{"customerId":"x","amount":100,"method":"cash"}', 'customerId'),
  ('{"customerId":"C","method":"cash"}', 'amount'),
  ('{"customerId":"C","amount":0,"method":"cash"}', 'amount'),
  ('{"customerId":"C","amount":-1,"method":"cash"}', 'amount'),
  ('{"customerId":"C","amount":1.5,"method":"cash"}', 'amount'),
  ('{"customerId":"C","amount":"100","method":"cash"}', 'amount'),
  ('{"customerId":"C","amount":2147483648,"method":"cash"}', 'amount'),
  ('{"customerId":"C","amount":100}', 'method'),
  ('{"customerId":"C","amount":100,"method":"card"}', 'method'),
  ('{"customerId":"C","amount":100,"method":"credit"}', 'method'),
  ('{"customerId":"C","amount":100,"method":5}', 'method'),
  ('{"customerId":"C","amount":100,"method":"cash","tripId":null}', 'tripId'),
  ('{"customerId":"C","amount":100,"method":"cash","tripId":"x"}', 'tripId'),
  ('{"customerId":"C","amount":100,"method":"cash","tripId":5}', 'tripId'),
  ('{"id":"x","customerId":"y","amount":0,"method":"z","tripId":"w"}', 'id'),
  ('{"customerId":"C","amount":0,"method":"z","tripId":"w"}', 'amount'),
  ('{"customerId":"C","amount":100,"method":"z","tripId":"w"}', 'method')
) as c (body, field);

select is(
  pg_temp.call('create_payment', pg_temp.pay('owes', 0), 'cash2'),
  pg_temp.invalid('amount'),
  'create_payment: validation runs before requireOpen, so an invalid body from cash2 (no drawer) is 400, not drawer.not_open'
);

select is(
  pg_temp.call('create_payment', pg_temp.pay('owes', 100), 'cash2'),
  pg_temp.err(409, 'drawer.not_open', 'Open your drawer first.'),
  'create_payment: cash2 has no open drawer and no tripId, so requireOpen gives 409 drawer.not_open'
);

select is(
  pg_temp.call('create_payment', jsonb_build_object('customerId', gen_random_uuid(), 'amount', 100, 'method', 'cash')),
  pg_temp.err(422, 'reference.not_found', 'Customer not found.', '{"field":"customerId"}'),
  'create_payment: an unknown customer gives 422 reference.not_found with field customerId'
);

select is(
  pg_temp.owed('owes'),
  10000::bigint,
  'fixture: owes carries one credit walk-in sale of 10000 and no payment, so creditBalance is 10000'
);

select is(
  pg_temp.call('create_payment', pg_temp.pay('owes', 10001)),
  pg_temp.err(422, 'payment.over_balance', 'Payment is more than the customer owes.', jsonb_build_object('customerId', pg_temp.did('owes'), 'amount', 10001, 'creditBalance', 10000)),
  'over balance: 10001 > creditBalance 10000 gives 422 payment.over_balance with customerId, amount and creditBalance'
);

select is(
  pg_temp.call('create_payment', pg_temp.pay('clear', c.amount)),
  pg_temp.err(422, 'payment.over_balance', 'Payment is more than the customer owes.', jsonb_build_object('customerId', pg_temp.did('clear'), 'amount', c.amount, 'creditBalance', 0)),
  format('over balance: a customer who owes nothing cannot pay %s (2147483647 is the largest amount the schema accepts)', c.amount)
)
from (values (1), (2147483647)) as c (amount);

select is(
  (select count(*) from public.payments p where p.customer_id in (pg_temp.did('owes'), pg_temp.did('clear'))),
  0::bigint,
  'rejected payments write no row'
);

insert into pm_results (label, body)
values ('paid_1', pg_temp.call('create_payment', pg_temp.pay('owes', 4000, 'cash', jsonb_build_object('id', pg_temp.did('pay_1')))));

select is(
  pg_temp.res('paid_1') - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.did('pay_1'),
    'customerId', pg_temp.did('owes'),
    'customerName', 'Owes Buyer',
    'amount', 4000,
    'method', 'cash',
    'source', 'drawer',
    'tripId', null,
    'drawerSessionId', pg_temp.did('drawer'),
    'collectedBy', pg_temp.did('cash'),
    'byName', 'Cash Tester',
    'voidedAt', null,
    'createdAt', '2031-03-01T02:00:00.000Z'
  ),
  'create_payment: 4000 cash against a 10000 balance with a client id is stored as a drawer payment of cash, collected by the cashier into her open drawer, createdAt = app.now() rendered by app.iso'
);

select ok(
  pg_temp.res('paid_1') ->> 'updatedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$',
  'create_payment: updatedAt is a Z-suffixed millisecond ISO string'
);

select is(
  pg_temp.owed('owes'),
  6000::bigint,
  'after the 4000 payment creditBalance is 10000 - 4000 = 6000'
);

insert into pm_results (label, body)
values ('paid_2', pg_temp.call('create_payment', pg_temp.pay('owes', 6000, 'e_wallet')));

select is(
  pg_temp.res('paid_2') - 'id' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'customerId', pg_temp.did('owes'),
    'customerName', 'Owes Buyer',
    'amount', 6000,
    'method', 'e_wallet',
    'source', 'drawer',
    'tripId', null,
    'drawerSessionId', pg_temp.did('drawer'),
    'collectedBy', pg_temp.did('cash'),
    'byName', 'Cash Tester',
    'voidedAt', null
  ),
  'create_payment: paying exactly the remaining 6000 is allowed (the guard is amount > creditBalance) and keeps the e_wallet method'
);

select ok(
  (pg_temp.res('paid_2') ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and exists (select 1 from public.payments p where p.id = (pg_temp.res('paid_2') ->> 'id')::uuid),
  'create_payment: without an id the server assigns one and the row exists'
);

select is(
  pg_temp.owed('owes'),
  0::bigint,
  'after paying 4000 + 6000 creditBalance is 0'
);

select is(
  pg_temp.call('create_payment', pg_temp.pay('owes', 1)),
  pg_temp.err(422, 'payment.over_balance', 'Payment is more than the customer owes.', jsonb_build_object('customerId', pg_temp.did('owes'), 'amount', 1, 'creditBalance', 0)),
  'over balance: once the balance is 0 even a payment of 1 is rejected'
);

select set_config('wrs.mode', 'record', true);
select set_config('wrs.violations', '[]', true);

insert into pm_results (label, body)
values ('recorded', pg_temp.call('create_payment', pg_temp.pay('owes2', 800)));

select is(
  current_setting('wrs.violations')::jsonb,
  jsonb_build_array(jsonb_build_object(
    'code', 'payment.over_balance',
    'message', 'Payment is more than the customer owes.',
    'details', jsonb_build_object('customerId', pg_temp.did('owes2'), 'amount', 800, 'creditBalance', 500)
  )),
  'record mode (sync replay): 800 > creditBalance 500 records the payment.over_balance violation instead of raising'
);

select is(
  (pg_temp.res('recorded') ->> 'amount')::int,
  800,
  'record mode: after recording the violation the payment is still inserted and returned (ctx.violation returns, then insertRecord runs)'
);

select set_config('wrs.mode', '', true);
select set_config('wrs.violations', '', true);

select is(
  pg_temp.internal('rider', 'rider', pg_temp.pay('trips', 300, 'cash', jsonb_build_object('id', pg_temp.did('pay_t1'), 'tripId', pg_temp.did('trip')))) - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.did('pay_t1'),
    'customerId', pg_temp.did('trips'),
    'customerName', 'Trips Buyer',
    'amount', 300,
    'method', 'cash',
    'source', 'trip',
    'tripId', pg_temp.did('trip'),
    'drawerSessionId', null,
    'collectedBy', pg_temp.did('rider'),
    'byName', 'Rider Tester',
    'voidedAt', null,
    'createdAt', '2031-03-01T02:00:00.000Z'
  ),
  'record_payment with a tripId: the rider needs no drawer, the payment is source trip with the trip id, no drawer session, collected by the rider'
);

select is(
  pg_temp.owed('trips'),
  700::bigint,
  'a trip payment reduces the balance the same way: 1000 - 300 = 700'
);

select is(
  pg_temp.internal('rider', 'rider', pg_temp.pay('trips', 100, 'cash', jsonb_build_object('tripId', pg_temp.did('trip2')))),
  pg_temp.err(403, 'trip.not_owner', 'This trip belongs to another rider.'),
  'record_payment: a trip owned by another rider gives 403 trip.not_owner'
);

select is(
  pg_temp.internal('rider', 'rider', pg_temp.pay('trips', 100, 'cash', jsonb_build_object('tripId', pg_temp.did('trip_done')))),
  pg_temp.err(409, 'trip.not_open', 'This trip is no longer open.', jsonb_build_object('tripId', pg_temp.did('trip_done'), 'status', 'reconciled')),
  'record_payment: a trip that is no longer open gives 409 trip.not_open with its status'
);

select is(
  pg_temp.internal('rider', 'rider', pg_temp.pay('trips', 100, 'cash', jsonb_build_object('tripId', gen_random_uuid()))),
  pg_temp.err(422, 'reference.not_found', 'Trip not found.', '{"field":"tripId"}'),
  'record_payment: an unknown trip gives 422 reference.not_found with field tripId'
);

select is(
  pg_temp.internal('cash', 'cashier', pg_temp.pay('trips', 100, 'cash', jsonb_build_object('tripId', pg_temp.did('trip')))),
  pg_temp.err(403, 'trip.not_owner', 'This trip belongs to another rider.'),
  'record_payment: a cashier naming a rider''s trip gets 403 trip.not_owner'
);

select is(
  pg_temp.internal('rider', 'rider', jsonb_build_object('customerId', gen_random_uuid(), 'amount', 100, 'method', 'cash', 'tripId', pg_temp.did('trip2'))),
  pg_temp.err(403, 'trip.not_owner', 'This trip belongs to another rider.'),
  'record_payment: lockOpenTrip runs before the customer lookup, so another rider''s trip with an unknown customer is trip.not_owner'
);

select is(
  pg_temp.internal('rider', 'rider', jsonb_build_object('customerId', gen_random_uuid(), 'amount', 100, 'method', 'cash', 'tripId', pg_temp.did('trip'))),
  pg_temp.err(422, 'reference.not_found', 'Customer not found.', '{"field":"customerId"}'),
  'record_payment: an unknown customer on the rider''s own open trip gives 422 reference.not_found with field customerId'
);

select is(
  pg_temp.internal('rider', 'rider', pg_temp.pay('trips', 701, 'cash', jsonb_build_object('tripId', pg_temp.did('trip')))),
  pg_temp.err(422, 'payment.over_balance', 'Payment is more than the customer owes.', jsonb_build_object('customerId', pg_temp.did('trips'), 'amount', 701, 'creditBalance', 700)),
  'record_payment: the over-balance guard also applies to trip payments (701 > 700)'
);

select is(
  pg_temp.internal('rider', 'rider', '{"customerId":"x"}'),
  pg_temp.invalid('customerId'),
  'record_payment validates its own input, because sync replays reach it without the route schema'
);

insert into public.payments (id, created_at, updated_at, customer_id, amount, collected_by, source, trip_id, drawer_session_id, method, voided_at)
values
  (pg_temp.did('pay_a'), '2032-01-01T01:00:00Z', '2032-01-01T01:00:00Z', pg_temp.did('p1'), 100, pg_temp.did('cash'), 'drawer', null, pg_temp.did('drawer'), 'cash', null),
  (pg_temp.did('pay_b'), '2032-01-01T02:00:00Z', '2032-01-01T02:00:00Z', pg_temp.did('p1'), 200, pg_temp.did('cash'), 'drawer', null, pg_temp.did('drawer'), 'e_wallet', null),
  (pg_temp.did('pay_c'), '2032-01-01T02:00:00Z', '2032-01-01T02:00:00Z', pg_temp.did('p2'), 300, pg_temp.did('rider'), 'trip', pg_temp.did('trip'), null, 'cash', null),
  (pg_temp.did('pay_d'), '2032-01-01T03:00:00Z', '2032-01-01T03:00:00Z', pg_temp.did('p1'), 400, pg_temp.did('cash'), 'drawer', null, pg_temp.did('drawer'), 'cash', '2032-01-02T00:00:00Z'),
  (pg_temp.did('pay_e'), '2032-01-01T00:00:00Z', '2032-01-01T00:00:00Z', pg_temp.did('p1'), 500, pg_temp.did('cash'), 'drawer', null, pg_temp.did('drawer'), 'cash', null);

insert into public.deposit_entries (id, created_at, updated_at, customer_id, container_type, qty, amount, kind, created_by, method, trip_id, drawer_session_id, ref_type, ref_id)
values
  (pg_temp.did('dep_a'), '2032-01-01T01:00:00Z', '2032-01-01T01:00:00Z', pg_temp.did('p1'), 'round', 2, 40000, 'collected', pg_temp.did('cash'), 'cash', null, pg_temp.did('drawer'), 'walk_in_sale', pg_temp.did('ref_a')),
  (pg_temp.did('dep_b'), '2032-01-01T02:00:00Z', '2032-01-01T02:00:00Z', pg_temp.did('p2'), 'slim', 1, 15000, 'collected', pg_temp.did('rider'), 'e_wallet', pg_temp.did('trip'), null, null, null),
  (pg_temp.did('dep_c'), '2032-01-01T02:00:00Z', '2032-01-01T02:00:00Z', pg_temp.did('p1'), 'round', 1, 20000, 'refunded', pg_temp.did('cash'), null, null, null, null, null),
  (pg_temp.did('dep_d'), '2032-01-01T00:00:00Z', '2032-01-01T00:00:00Z', pg_temp.did('p1'), 'slim', 1, 0, 'waived', pg_temp.did('cash'), null, null, null, null, null);

select is(
  pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p1')), 'boss', 'owner') - 'items',
  jsonb_build_object('total', 4, 'page', 1, 'pageSize', 25),
  'list_payments for p1: total 4 (a, b, d, e), defaults page 1 and pageSize 25'
);

select is(
  pg_temp.ids(pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p1')), 'boss', 'owner')),
  pg_temp.idlist('pay_d', 'pay_b', 'pay_a', 'pay_e'),
  'list_payments orders createdAt desc: d (03:00), b (02:00), a (01:00), e (00:00)'
);

select is(
  pg_temp.ids(pg_temp.call('list_payments', jsonb_build_object('pageSize', 3), 'boss', 'owner')),
  pg_temp.idlist('pay_d', 'pay_c', 'pay_b'),
  'list_payments unfiltered page 1 of 3: d (03:00), then the 02:00 tie broken by id desc (c3 before b2)'
);

select is(
  pg_temp.ids(pg_temp.call('list_payments', jsonb_build_object('pageSize', 3, 'page', 2), 'boss', 'owner')) -> 0,
  to_jsonb(pg_temp.did('pay_a')),
  'list_payments unfiltered page 2 starts at a (01:00)'
);

select is(
  pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p1'), 'pageSize', 3, 'page', 2), 'boss', 'owner'),
  jsonb_build_object('items', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.did('pay_e'),
    'customerId', pg_temp.did('p1'),
    'customerName', 'P1 Buyer',
    'amount', 500,
    'method', 'cash',
    'source', 'drawer',
    'tripId', null,
    'drawerSessionId', pg_temp.did('drawer'),
    'collectedBy', pg_temp.did('cash'),
    'byName', 'Cash Tester',
    'voidedAt', null,
    'createdAt', '2032-01-01T00:00:00.000Z',
    'updatedAt', '2032-01-01T00:00:00.000Z'
  )), 'total', 4, 'page', 2, 'pageSize', 3),
  'list_payments p1 page 2 of size 3 holds only e, with the full wire shape and total 4'
);

select is(
  pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p2')), 'boss', 'owner'),
  jsonb_build_object('items', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.did('pay_c'),
    'customerId', pg_temp.did('p2'),
    'customerName', 'P2 Buyer',
    'amount', 300,
    'method', 'cash',
    'source', 'trip',
    'tripId', pg_temp.did('trip'),
    'drawerSessionId', null,
    'collectedBy', pg_temp.did('rider'),
    'byName', 'Rider Tester',
    'voidedAt', null,
    'createdAt', '2032-01-01T02:00:00.000Z',
    'updatedAt', '2032-01-01T02:00:00.000Z'
  )), 'total', 1, 'page', 1, 'pageSize', 25),
  'list_payments p2: the trip payment renders source trip, its tripId, a null drawerSessionId and the rider as collector'
);

select is(
  (pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p1'), 'pageSize', 1), 'boss', 'owner') -> 'items' -> 0 ->> 'voidedAt'),
  '2032-01-02T00:00:00.000Z',
  'list_payments: a voided payment is listed with voidedAt rendered by app.iso'
);

select is(
  pg_temp.ids(pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p1'), 'page', '2', 'pageSize', '1'), 'boss', 'owner')),
  pg_temp.idlist('pay_b'),
  'list_payments: page and pageSize may arrive as strings (z.coerce.number): page 2 of size 1 for p1 is b'
);

select is(
  pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('p1'), 'page', 3, 'pageSize', 3), 'boss', 'owner'),
  jsonb_build_object('items', '[]'::jsonb, 'total', 4, 'page', 3, 'pageSize', 3),
  'list_payments: a page past the end returns items [] with the real total'
);

select is(
  pg_temp.ids(pg_temp.call('list_payments', jsonb_build_object('customerId', '', 'pageSize', 1), 'boss', 'owner')),
  pg_temp.idlist('pay_d'),
  'list_payments: customerId "" means absent, so the unfiltered newest row (d) comes first'
);

select is(
  pg_temp.ids(pg_temp.call('list_payments', jsonb_build_object('customerId', pg_temp.did('clear'), 'q', '  ' || repeat('x', 100) || ' '), 'boss', 'owner')),
  '[]'::jsonb,
  'list_payments: q is trimmed before the 100-character limit, so a 100-character q with spaces is valid; a customer without payments lists none'
);

select ok(
  (pg_temp.call('list_payments', '{}', 'boss', 'owner') ->> 'total')::int >= 5
    and pg_temp.call('list_payments', '{}', 'boss', 'owner')::text not like '%+00:00%',
  'list_payments with no query uses the defaults, lists at least the five fixtures and renders no +00:00'
);

select is(
  pg_temp.call('list_payments', '{}', 'boss', 'owner') ->> 'pageSize',
  '25',
  'list_payments: default pageSize is 25'
);

select is(
  pg_temp.rpc('boss', 'owner', 'select api.list_payments()') -> 'page',
  '1'::jsonb,
  'api.list_payments() is callable with no argument (query defaults to {})'
);

select is(
  pg_temp.call(f.fn, c.query, 'boss', 'owner'),
  pg_temp.invalid(c.field),
  format('%s with query %s fails the query schema with 400 field %s', f.fn, c.query, c.field)
)
from (values
  ('{"page":0}'::jsonb, 'page'),
  ('{"page":"x"}', 'page'),
  ('{"page":1.5}', 'page'),
  ('{"page":-1}', 'page'),
  ('{"pageSize":0}', 'pageSize'),
  ('{"pageSize":101}', 'pageSize'),
  ('{"pageSize":"abc"}', 'pageSize'),
  ('{"pageSize":2.5}', 'pageSize'),
  ('{"customerId":"x"}', 'customerId'),
  ('{"customerId":5}', 'customerId'),
  ('{"page":0,"pageSize":0,"customerId":"x"}', 'page'),
  ('{"pageSize":0,"customerId":"x"}', 'pageSize')
) as c (query, field)
cross join (values ('list_payments'), ('list_deposits')) as f (fn);

select is(
  pg_temp.call(f.fn, jsonb_build_object('q', repeat('x', 101)), 'boss', 'owner'),
  pg_temp.invalid('q'),
  format('%s: a 101-character q fails .trim().max(100) with 400 field q', f.fn)
)
from (values ('list_payments'), ('list_deposits')) as f (fn);

select is(
  pg_temp.call('list_deposits', jsonb_build_object('customerId', pg_temp.did('p1')), 'boss', 'owner') - 'items',
  jsonb_build_object('total', 3, 'page', 1, 'pageSize', 25),
  'list_deposits for p1: total 3 (a, c, d)'
);

select is(
  pg_temp.ids(pg_temp.call('list_deposits', jsonb_build_object('customerId', pg_temp.did('p1')), 'boss', 'owner')),
  pg_temp.idlist('dep_c', 'dep_a', 'dep_d'),
  'list_deposits orders createdAt desc: c (02:00), a (01:00), d (00:00)'
);

select is(
  pg_temp.ids(pg_temp.call('list_deposits', jsonb_build_object('pageSize', 2), 'boss', 'owner')),
  pg_temp.idlist('dep_c', 'dep_b'),
  'list_deposits unfiltered page 1 of 2: the 02:00 tie is broken by id desc (c3 before b2)'
);

select is(
  pg_temp.call('list_deposits', jsonb_build_object('customerId', pg_temp.did('p2')), 'boss', 'owner'),
  jsonb_build_object('items', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.did('dep_b'),
    'customerId', pg_temp.did('p2'),
    'customerName', 'P2 Buyer',
    'containerType', 'slim',
    'qty', 1,
    'amount', 15000,
    'kind', 'collected',
    'method', 'e_wallet',
    'tripId', pg_temp.did('trip'),
    'drawerSessionId', null,
    'refType', null,
    'refId', null,
    'createdBy', pg_temp.did('rider'),
    'byName', 'Rider Tester',
    'createdAt', '2032-01-01T02:00:00.000Z',
    'updatedAt', '2032-01-01T02:00:00.000Z'
  )), 'total', 1, 'page', 1, 'pageSize', 25),
  'list_deposits p2: the trip deposit renders every column of depositEntrySchema, nulls as null, collector as byName'
);

select is(
  pg_temp.call('list_deposits', jsonb_build_object('customerId', pg_temp.did('p1'), 'page', 2, 'pageSize', 2), 'boss', 'owner'),
  jsonb_build_object('items', jsonb_build_array(jsonb_build_object(
    'id', pg_temp.did('dep_d'),
    'customerId', pg_temp.did('p1'),
    'customerName', 'P1 Buyer',
    'containerType', 'slim',
    'qty', 1,
    'amount', 0,
    'kind', 'waived',
    'method', null,
    'tripId', null,
    'drawerSessionId', null,
    'refType', null,
    'refId', null,
    'createdBy', pg_temp.did('cash'),
    'byName', 'Cash Tester',
    'createdAt', '2032-01-01T00:00:00.000Z',
    'updatedAt', '2032-01-01T00:00:00.000Z'
  )), 'total', 3, 'page', 2, 'pageSize', 2),
  'list_deposits p1 page 2 of size 2: only d, a waived entry with method null, total 3'
);

select is(
  (pg_temp.call('list_deposits', jsonb_build_object('customerId', pg_temp.did('p1'), 'pageSize', 3), 'boss', 'owner') -> 'items' -> 1),
  jsonb_build_object(
    'id', pg_temp.did('dep_a'),
    'customerId', pg_temp.did('p1'),
    'customerName', 'P1 Buyer',
    'containerType', 'round',
    'qty', 2,
    'amount', 40000,
    'kind', 'collected',
    'method', 'cash',
    'tripId', null,
    'drawerSessionId', pg_temp.did('drawer'),
    'refType', 'walk_in_sale',
    'refId', pg_temp.did('ref_a'),
    'createdBy', pg_temp.did('cash'),
    'byName', 'Cash Tester',
    'createdAt', '2032-01-01T01:00:00.000Z',
    'updatedAt', '2032-01-01T01:00:00.000Z'
  ),
  'list_deposits: a drawer deposit keeps its refType and refId and a null tripId'
);

select is(
  pg_temp.call('list_deposits', jsonb_build_object('customerId', pg_temp.did('p1'), 'page', 4), 'boss', 'owner'),
  jsonb_build_object('items', '[]'::jsonb, 'total', 3, 'page', 4, 'pageSize', 25),
  'list_deposits: a page past the end returns items [] with the real total'
);

select is(
  pg_temp.ids(pg_temp.call('list_deposits', jsonb_build_object('customerId', '', 'pageSize', 1), 'boss', 'owner')),
  pg_temp.idlist('dep_c'),
  'list_deposits: customerId "" means absent'
);

select ok(
  pg_temp.call('list_deposits', '{}', 'boss', 'owner')::text not like '%+00:00%',
  'list_deposits renders no +00:00'
);

select pg_temp.as_postgres();

update public.customers set credit_enabled = false where id <> pg_temp.did('hk');

insert into public.walk_in_sales (id, created_at, drawer_session_id, customer_id, amount, payment_type)
values (gen_random_uuid(), '2026-11-01T02:00:00Z', pg_temp.did('drawer'), pg_temp.did('hk'), 1300, 'credit');

select seed.reset_prng();

select seed.rand(3)
from generate_series(1, 9);

select seed.hook_payments_day((seed.window(2))[1], false, null);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

create temp table pm_hook_full as
select p.*
from public.payments p
where p.customer_id = pg_temp.did('hk');

select is(
  (select to_jsonb(f) - 'updated_at' - 'id' from pm_hook_full f),
  jsonb_build_object(
    'created_at', to_jsonb(seed.at((seed.window(2))[1], '13:52')),
    'customer_id', pg_temp.did('hk'),
    'amount', 1300,
    'collected_by', seed.scoped_id(1, 2),
    'source', 'drawer',
    'trip_id', null,
    'drawer_session_id', (select s.id from public.drawer_sessions s where s.cashier_id = seed.scoped_id(1, 2) and s.closed_at is null),
    'method', 'e_wallet',
    'voided_at', null
  ),
  'hook day, full branch: with 9 draws burned, draw 10 = 0.55261 gives between(600, 1020) = 600 + floor(0.55261 * 421) = 832 = 13:52; draw 11 = 0.19492 < 0.2 pays; draw 12 = 0.08359 < 0.6 pays the full balance 1300; draw 13 = 0.71379 picks floor(0.71379 * 3) = index 2 = e_wallet'
);

select is(
  (select f.id from pm_hook_full f),
  seed.scoped_id(seed.id_group('payment'), (select c.n from seed.counters c where c.group_id = seed.id_group('payment'))),
  'hook day: the payment id comes from nextId(ID_GROUP.payment), i.e. seed.next_id(16)'
);

select is(
  round(seed.rand(3)::numeric, 5),
  0.47673::numeric,
  'hook day, full branch: exactly 4 draws were taken (time, check, amount branch, method), so the next draw is draw 14 = 0.47673'
);

select is(
  pg_temp.owed('hk'),
  0::bigint,
  'hook day, full branch: the full payment of 1300 clears the balance'
);

insert into public.walk_in_sales (id, created_at, drawer_session_id, customer_id, amount, payment_type)
values (gen_random_uuid(), '2026-11-01T03:00:00Z', pg_temp.did('drawer'), pg_temp.did('hk'), 1300, 'credit');

select seed.reset_prng();

select seed.rand(3)
from generate_series(1, 22);

select seed.hook_payments_day((seed.window(2))[1], false, null);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

select is(
  (
    select jsonb_build_object('amount', p.amount, 'method', p.method, 'created_at', p.created_at)
    from public.payments p
    where p.customer_id = pg_temp.did('hk') and p.id not in (select f.id from pm_hook_full f)
  ),
  jsonb_build_object('amount', 700, 'method', 'cash', 'created_at', to_jsonb(seed.at((seed.window(2))[1], '13:47'))),
  'hook day, partial branch: with 22 draws burned, draw 23 = 0.53995 gives 827 = 13:47; draw 24 = 0.01161 pays; draw 25 = 0.87735 >= 0.6 takes the partial branch max(100, round(1300 / 200) * 100) = max(100, 7 * 100) = 700 (Math.round(6.5) = 7); draw 26 = 0.31040 picks index 0 = cash'
);

select is(
  round(seed.rand(3)::numeric, 5),
  0.93682::numeric,
  'hook day, partial branch: 4 draws were taken after the 22 burned, so the next draw is draw 27 = 0.93682'
);

select is(
  pg_temp.owed('hk'),
  600::bigint,
  'hook day, partial branch: balance 1300 - 700 = 600 remains'
);

select seed.reset_prng();

select seed.rand(3);

select seed.hook_payments_day((seed.window(2))[1], false, null);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

select is(
  (select count(*) from public.payments p where p.customer_id = pg_temp.did('hk')),
  2::bigint,
  'hook day, no payment: with 1 draw burned, draw 2 = 0.03866 is the time, draw 3 = 0.45619 >= 0.2 pays nothing, so hk still has its 2 earlier payments'
);

select is(
  round(seed.rand(3)::numeric, 5),
  0.07493::numeric,
  'hook day, no payment: the customer consumed exactly 2 draws (time, check), so the next draw is draw 4 = 0.07493'
);

select pg_temp.as_postgres();

update public.customers set credit_enabled = false where id = pg_temp.did('hk');
update public.customers set credit_enabled = true where id = pg_temp.did('zero');

select seed.reset_prng();

select seed.hook_payments_day((seed.window(2))[1], false, null);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

select is(
  round(seed.rand(3)::numeric, 5),
  0.03866::numeric,
  'hook day, zero balance: a credit-enabled customer owing nothing takes only the time draw (draw 1 = 0.72023, no check draw), so the next draw is draw 2 = 0.03866; credit-disabled customers take none'
);

update public.customers set credit_enabled = true where id = pg_temp.did('hk');

select seed.reset_prng();

select seed.hook_payments_day((seed.window(2))[1], false, null);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

select is(
  (select count(*) from public.payments p where p.customer_id = pg_temp.did('hk')),
  2::bigint,
  'hook day, id order: zero (a...01) is processed before hk (a...02): zero takes draw 1, hk takes time = draw 2 and check = draw 3 = 0.45619 (no payment); had hk gone first its check would be draw 2 = 0.03866 and it would pay'
);

select * from finish();
rollback;

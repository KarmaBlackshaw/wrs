begin;
create extension if not exists pgtap with schema extensions;

select plan(74);

create temp table crt_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into crt_ids (label) values (cid.label) on conflict do nothing;
  select i.id from crt_ids i where i.label = cid.label;
$$;

create temp table crt_tokens (
  label text primary key,
  value text not null
);

insert into crt_tokens (label, value)
values
  ('customer', 'crt' || substr(md5(random()::text), 1, 10)),
  ('rider', 'rdr' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok(label text)
returns text
language sql
stable
as $$
  select t.value from crt_tokens t where t.label = tok.label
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
  else
    perform pg_temp.as_employee(pg_temp.cid(persona), active_role);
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

create function pg_temp.list(persona text, active_role text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(list.persona, list.active_role, format('select api.list_customers(%L::jsonb)', list.query))
$$;

create function pg_temp.list_q(persona text, active_role text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.list(list_q.persona, list_q.active_role, jsonb_build_object('q', pg_temp.tok('customer')) || list_q.query)
$$;

create function pg_temp.get(persona text, active_role text, customer_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.rpc(get.persona, get.active_role, format('select api.get_customer(%L::uuid)', get.customer_id))
$$;

create function pg_temp.ids(body jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg((item ->> 'id')::uuid order by n), '{}')
  from jsonb_array_elements(body -> 'items') with ordinality as e (item, n)
$$;

create function pg_temp.id_set(body jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg(x order by x), '{}') from unnest(pg_temp.ids(body)) as u (x)
$$;

create function pg_temp.set_of(variadic labels text[])
returns uuid[]
language sql
as $$
  select array_agg(pg_temp.cid(l) order by pg_temp.cid(l)) from unnest(labels) as u (l)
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

create temp table crt_people (
  label text primary key,
  role public.role not null,
  first_name text not null,
  last_name text not null
);

insert into crt_people (label, role, first_name, last_name)
values
  ('owner', 'owner', 'Olive', 'Tester'),
  ('cashier', 'cashier', 'Cass', 'Tester'),
  ('rider_a', 'rider', 'Ramon', pg_temp.tok('rider')),
  ('rider_b', 'rider', 'Rita', 'Tester'),
  ('cover', 'rider', 'Cora', 'Tester'),
  ('washer', 'washer', 'Wade', 'Tester');

do $$
declare
  person record;
begin
  for person in select p.label from crt_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Crt_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.cid(p.label), 'Crt_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, p.last_name
from crt_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from crt_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('crt_pgtap', true, 10000);

insert into public.settings (key, value, effective_from)
values
  ('customer.creditLimit', '5000'::jsonb, '2030-06-01T00:00:00.000Z'),
  ('customer.creditLimit', '9999'::jsonb, '2030-07-01T00:00:00.000Z');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.cid('session'), pg_temp.cid('cashier'), '2030-05-01T00:00:00.000Z', 0);

insert into public.trips (id, rider_id, created_by, loaded_at)
values
  (pg_temp.cid('trip_a'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), '2030-05-01T00:00:00.000Z'),
  (pg_temp.cid('trip_b'), pg_temp.cid('rider_b'), pg_temp.cid('cashier'), '2030-05-01T00:00:00.000Z');

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived, created_at, updated_at)
values
  (pg_temp.cid('c1'), 'Ñora', pg_temp.tok('customer'), pg_temp.tok('customer') || '-p1', 'Purok 1 ' || pg_temp.tok('customer'), pg_temp.cid('rider_a'), 'active', 7, true, null, false, '2030-01-01T00:00:00.000Z', '2030-01-02T03:04:05.678Z'),
  (pg_temp.cid('c2'), 'Bravo', pg_temp.tok('customer'), pg_temp.tok('customer') || '-p2', 'Purok 2 ' || pg_temp.tok('customer'), null, 'pending', null, false, 800, true, '2030-01-02T00:00:00.000Z', '2030-01-02T00:00:00.000Z'),
  (pg_temp.cid('c3'), 'Charlie', pg_temp.tok('customer'), pg_temp.tok('customer') || '-p3', 'Purok 3 ' || pg_temp.tok('customer'), pg_temp.cid('rider_b'), 'active', 3, true, null, false, '2030-01-03T00:00:00.000Z', '2030-01-03T00:00:00.000Z'),
  (pg_temp.cid('c4'), 'Delta', pg_temp.tok('customer'), pg_temp.tok('customer') || '-p4', 'Purok 4 ' || pg_temp.tok('customer'), pg_temp.cid('rider_a'), 'active', 1, true, null, false, '2030-01-04T00:00:00.000Z', '2030-01-04T00:00:00.000Z'),
  (pg_temp.cid('c5'), 'Echo', pg_temp.tok('customer'), pg_temp.tok('customer') || '-p5', 'Purok 5 ' || pg_temp.tok('customer'), pg_temp.cid('rider_a'), 'active', 10, true, null, false, '2030-01-04T00:00:00.000Z', '2030-01-04T00:00:00.000Z');

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at, voided_at)
values
  (pg_temp.cid('d1'), pg_temp.cid('trip_a'), pg_temp.cid('c1'), 300, 'credit', '2030-06-01T02:00:00.000Z', null),
  (pg_temp.cid('d2'), pg_temp.cid('trip_a'), pg_temp.cid('c1'), 150, 'cash', '2030-06-12T17:00:00.000Z', null),
  (pg_temp.cid('d3'), pg_temp.cid('trip_b'), pg_temp.cid('c1'), 200, 'credit', '2030-06-10T01:00:00.000Z', null),
  (pg_temp.cid('d4'), pg_temp.cid('trip_a'), pg_temp.cid('c1'), 999, 'credit', '2030-06-14T00:00:00.000Z', '2030-06-14T01:00:00.000Z'),
  (pg_temp.cid('d5'), pg_temp.cid('trip_b'), pg_temp.cid('c3'), 500, 'credit', '2030-05-01T00:00:00.000Z', null),
  (pg_temp.cid('d6'), pg_temp.cid('trip_a'), pg_temp.cid('c4'), 90, 'cash', '2030-06-14T00:00:00.000Z', null),
  (pg_temp.cid('d7'), pg_temp.cid('trip_a'), pg_temp.cid('c5'), 100, 'credit', '2030-05-25T00:00:00.000Z', null),
  (pg_temp.cid('d8'), pg_temp.cid('trip_a'), pg_temp.cid('c5'), 60, 'credit', '2030-05-31T00:00:00.000Z', null);

insert into public.walk_in_sales (id, drawer_session_id, customer_id, amount, payment_type, created_at, voided_at)
values
  (pg_temp.cid('w1'), pg_temp.cid('session'), pg_temp.cid('c1'), 100, 'credit', '2030-06-08T03:00:00.000Z', null),
  (pg_temp.cid('w2'), pg_temp.cid('session'), pg_temp.cid('c1'), 120, 'cash', '2030-06-08T04:00:00.000Z', null),
  (pg_temp.cid('w3'), pg_temp.cid('session'), pg_temp.cid('c1'), 500, 'credit', '2030-06-08T05:00:00.000Z', '2030-06-08T06:00:00.000Z'),
  (pg_temp.cid('w4'), pg_temp.cid('session'), pg_temp.cid('c4'), 80, 'credit', '2030-06-12T00:00:00.000Z', null);

insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, created_at, voided_at)
values
  (pg_temp.cid('p1'), pg_temp.cid('c1'), 250, pg_temp.cid('cashier'), 'drawer', pg_temp.cid('session'), '2030-06-09T00:00:00.000Z', null),
  (pg_temp.cid('p2'), pg_temp.cid('c1'), 1000, pg_temp.cid('cashier'), 'drawer', pg_temp.cid('session'), '2030-06-09T01:00:00.000Z', '2030-06-09T02:00:00.000Z'),
  (pg_temp.cid('p3'), pg_temp.cid('c2'), 100, pg_temp.cid('cashier'), 'drawer', pg_temp.cid('session'), '2030-06-02T00:00:00.000Z', null),
  (pg_temp.cid('p4'), pg_temp.cid('c3'), 200, pg_temp.cid('cashier'), 'drawer', pg_temp.cid('session'), '2030-05-05T00:00:00.000Z', null),
  (pg_temp.cid('p5'), pg_temp.cid('c5'), 100, pg_temp.cid('cashier'), 'drawer', pg_temp.cid('session'), '2030-06-01T00:00:00.000Z', null);

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by)
values
  (pg_temp.cid('e1'), pg_temp.cid('c1'), 'round', 2, 400, 'collected', pg_temp.cid('cashier')),
  (pg_temp.cid('e2'), pg_temp.cid('c1'), 'round', 1, 150, 'refunded', pg_temp.cid('cashier')),
  (pg_temp.cid('e3'), pg_temp.cid('c1'), 'round', 5, 999, 'waived', pg_temp.cid('owner')),
  (pg_temp.cid('e4'), pg_temp.cid('c1'), 'round', 1, 50, 'forfeited', pg_temp.cid('owner'));

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
values
  (pg_temp.cid('m1'), 'to_customer', 'round', 3, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('c1'), pg_temp.cid('rider_a')),
  (pg_temp.cid('m2'), 'collected', 'round', 1, false, 'customer', 'rider', pg_temp.cid('rider_a'), pg_temp.cid('c1'), pg_temp.cid('rider_a')),
  (pg_temp.cid('m3'), 'to_customer', 'slim', 2, true, 'rider', 'customer', pg_temp.cid('rider_a'), pg_temp.cid('c1'), pg_temp.cid('rider_a')),
  (pg_temp.cid('m4'), 'returned', 'round', 5, false, 'rider', 'station', pg_temp.cid('rider_a'), pg_temp.cid('c1'), pg_temp.cid('cashier')),
  (pg_temp.cid('m5'), 'to_customer', 'crt_pgtap', 1, true, 'rider', 'customer', pg_temp.cid('rider_b'), pg_temp.cid('c2'), pg_temp.cid('rider_b'));

insert into public.absences (id, employee_id, "from", "to", created_by)
values
  (pg_temp.cid('a_now'), pg_temp.cid('rider_a'), '2030-06-14', '2030-06-16', pg_temp.cid('owner')),
  (pg_temp.cid('a_past'), pg_temp.cid('rider_a'), '2030-06-05', '2030-06-10', pg_temp.cid('owner')),
  (pg_temp.cid('a_next'), pg_temp.cid('rider_a'), '2030-06-20', '2030-06-22', pg_temp.cid('owner'));

insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id)
values
  (pg_temp.cid('a_now'), pg_temp.cid('c1'), pg_temp.cid('cover')),
  (pg_temp.cid('a_past'), pg_temp.cid('c1'), pg_temp.cid('rider_b')),
  (pg_temp.cid('a_next'), pg_temp.cid('c1'), pg_temp.cid('rider_b'));

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  (select relname || ':' || array_to_string(reloptions, ',') from pg_class where oid = 'app.customer_balances_v'::regclass),
  'customer_balances_v:security_invoker=true',
  'customer_balances_v is security_invoker'
);

select is(
  (select relname || ':' || array_to_string(reloptions, ',') from pg_class where oid = 'app.customer_v'::regclass),
  'customer_v:security_invoker=true',
  'customer_v is security_invoker'
);

select is(
  array[
    has_table_privilege('authenticated', 'app.customer_v', 'select'),
    has_table_privilege('authenticated', 'app.customer_balances_v', 'select'),
    has_table_privilege('anon', 'app.customer_v', 'select'),
    has_function_privilege('authenticated', 'app.credit_fifo(timestamptz)', 'execute'),
    has_function_privilege('authenticated', 'app.to_customer(app.customer_v)', 'execute'),
    has_function_privilege('anon', 'api.list_customers(jsonb)', 'execute'),
    has_function_privilege('anon', 'api.get_customer(uuid)', 'execute')
  ],
  array[false, false, false, false, false, false, false],
  'grants: views and internal helpers closed to anon/authenticated; wrappers closed to anon'
);

select is(
  array[
    has_function_privilege('authenticated', 'api.list_customers(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'api.get_customer(uuid)', 'execute'),
    has_function_privilege('authenticated', 'app.list_customers(jsonb)', 'execute'),
    has_function_privilege('authenticated', 'app.get_customer(uuid)', 'execute')
  ],
  array[true, true, true, true],
  'grants: authenticated executes both wrappers and the app functions they call'
);

select is(
  (select array_agg(p.proname || ':' || p.prosecdef order by n.nspname, p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname, p.proname) in (('app', 'get_customer'), ('app', 'list_customers'), ('api', 'get_customer'), ('api', 'list_customers'))),
  array['get_customer:false', 'list_customers:false', 'get_customer:true', 'list_customers:true'],
  'app.get_customer/list_customers are security definer; api wrappers are invoker'
);

select is(
  (select jsonb_agg(jsonb_build_array(f.ref_type, f.ref_id, f.amount, f.unpaid) order by f.created_at, f.ref_id) from app.credit_fifo(null) f where f.customer_id = pg_temp.cid('c1')),
  jsonb_build_array(
    jsonb_build_array('delivery', pg_temp.cid('d1'), 300, 50),
    jsonb_build_array('walk_in_sale', pg_temp.cid('w1'), 100, 100),
    jsonb_build_array('delivery', pg_temp.cid('d3'), 200, 200)
  ),
  'credit_fifo(null) c1: credit items d1 300, w1 100, d3 200 (cash d2/w2, voided d4/w3 out); paid 250 (voided p2 out): d1 least(300, 300-250)=50, w1 least(100, 400-250)=100, d3 least(200, 600-250)=200'
);

select is(
  (select jsonb_agg(jsonb_build_array(f.ref_id, f.unpaid) order by f.created_at, f.ref_id) from app.credit_fifo('2030-06-08T03:00:00.000Z') f where f.customer_id = pg_temp.cid('c1')),
  jsonb_build_array(jsonb_build_array(pg_temp.cid('d1'), 300), jsonb_build_array(pg_temp.cid('w1'), 100)),
  'credit_fifo(as_of 2030-06-08T03:00Z) c1: w1 at exactly as_of is kept (<=), d3 (06-10) dropped, p1 (06-09) not yet paid -> d1 300, w1 100'
);

select is(
  (select jsonb_agg(jsonb_build_array(f.ref_id, f.unpaid) order by f.created_at, f.ref_id) from app.credit_fifo(null) f where f.customer_id = pg_temp.cid('c5')),
  jsonb_build_array(jsonb_build_array(pg_temp.cid('d7'), 0), jsonb_build_array(pg_temp.cid('d8'), 60)),
  'credit_fifo c5: d7 100, d8 60, paid 100 -> d7 least(100, greatest(0, 100-100))=0, d8 least(60, 160-100)=60'
);

select is(
  (select jsonb_build_array(b.credit_balance, b.deposit_on_file, b.held_by_type, b.containers_held, app.iso(b.last_delivered_at), b.next_due_on, b.oldest_unpaid_on) from app.customer_balances_v b where b.customer_id = pg_temp.cid('c1')),
  jsonb_build_array(350, 200, '{"round": 2, "slim": 2}'::jsonb, 4, '2030-06-12T17:00:00.000Z', '2030-06-20', '2030-06-01'),
  'customer_balances_v c1: credit 300+200 + walk-in 100 - paid 250 = 350; deposit 400-150+0(waived)-50 = 200; round +3-1+0(rider->station) = 2, slim 2; last = cash d2 06-12T17:00Z (voided d4 out) -> Manila 06-13 + 7 = 06-20; oldest unpaid d1 Manila 06-01'
);

select is(
  (select jsonb_build_array(b.credit_balance, b.deposit_on_file, b.held_by_type, b.containers_held, b.last_delivered_at, b.next_due_on, b.oldest_unpaid_on) from app.customer_balances_v b where b.customer_id = pg_temp.cid('c2')),
  jsonb_build_array(-100, 0, '{"crt_pgtap": 1}'::jsonb, 1, null, null, null),
  'customer_balances_v c2: no credit, paid 100 -> -100; no deposits -> 0; held crt_pgtap 1; no deliveries -> last/next/oldest null'
);

select is(
  pg_temp.get('rider_a', 'rider', pg_temp.cid('c1')),
  jsonb_build_object(
    'id', pg_temp.cid('c1'),
    'firstName', 'Ñora',
    'lastName', pg_temp.tok('customer'),
    'phone', pg_temp.tok('customer') || '-p1',
    'address', 'Purok 1 ' || pg_temp.tok('customer'),
    'status', 'active',
    'riderId', pg_temp.cid('rider_a'),
    'riderName', 'Ramon ' || pg_temp.tok('rider'),
    'deliveryIntervalDays', 7,
    'creditEnabled', true,
    'creditLimitOverride', null,
    'creditLimit', 5000,
    'depositWaived', false,
    'heldByType', jsonb_build_object('round', 2, 'slim', 2),
    'containersHeld', 4,
    'depositOnFile', 200,
    'creditBalance', 350,
    'agingBucket', '7',
    'lastDeliveredAt', '2030-06-12T17:00:00.000Z',
    'nextDueOn', '2030-06-20',
    'dueStatus', 'not_due',
    'coverage', jsonb_build_object('coveringRiderId', pg_temp.cid('cover'), 'coveringRiderName', 'Cora Tester', 'from', '2030-06-14', 'until', '2030-06-16'),
    'createdAt', '2030-01-01T00:00:00.000Z',
    'updatedAt', '2030-01-02T03:04:05.678Z'
  ),
  'get_customer c1 as rider: today Manila 06-15; creditLimit = setting 5000 (06-01 <= now < 9999 at 07-01, override null); aging 06-15 - 06-01 = 14 -> 7; next 06-20 > today -> not_due; coverage = a_now (to 06-16 >= today; a_past to 06-10 dropped; a_next ranks 2nd by from)'
);

select is(
  pg_temp.rpc('rider_a', 'rider', format('select to_jsonb(count(*)) from public.payments p where p.customer_id = %L', pg_temp.cid('c1'))),
  '0'::jsonb,
  'RLS hides cashier-collected p1 from rider_a, yet get_customer above counted it (definer, not RLS-filtered)'
);

select is(
  pg_temp.get('cashier', 'cashier', pg_temp.cid('c2')),
  jsonb_build_object(
    'id', pg_temp.cid('c2'),
    'firstName', 'Bravo',
    'lastName', pg_temp.tok('customer'),
    'phone', pg_temp.tok('customer') || '-p2',
    'address', 'Purok 2 ' || pg_temp.tok('customer'),
    'status', 'pending',
    'riderId', null,
    'riderName', null,
    'deliveryIntervalDays', null,
    'creditEnabled', false,
    'creditLimitOverride', 800,
    'creditLimit', 800,
    'depositWaived', true,
    'heldByType', jsonb_build_object('round', 0, 'slim', 0, 'crt_pgtap', 1),
    'containersHeld', 1,
    'depositOnFile', 0,
    'creditBalance', -100,
    'agingBucket', null,
    'lastDeliveredAt', null,
    'nextDueOn', null,
    'dueStatus', 'due',
    'coverage', null,
    'createdAt', '2030-01-02T00:00:00.000Z',
    'updatedAt', '2030-01-02T00:00:00.000Z'
  ),
  'get_customer c2 as cashier: override 800 wins over setting; heldByType {round:0, slim:0} defaults merged; balance -100 <= 0 -> agingBucket null; nextDueOn null -> due; no rider -> riderName null'
);

select is(
  (select jsonb_build_array(r ->> 'creditBalance', r ->> 'agingBucket', r ->> 'lastDeliveredAt', r ->> 'nextDueOn', r ->> 'dueStatus') from pg_temp.get('owner', 'owner', pg_temp.cid('c3')) r),
  jsonb_build_array('300', '30+', '2030-05-01T00:00:00.000Z', '2030-05-04', 'overdue'),
  'get_customer c3 as owner: 500 - 200 = 300; oldest unpaid 05-01, 06-15 - 05-01 = 45 >= 30 -> 30+; Manila 05-01 + 3 = 05-04 < today -> overdue'
);

select is(
  (select jsonb_build_array(r ->> 'creditBalance', r ->> 'agingBucket', r ->> 'nextDueOn', r ->> 'dueStatus') from pg_temp.get('owner', 'owner', pg_temp.cid('c4')) r),
  jsonb_build_array('80', 'current', '2030-06-15', 'due'),
  'get_customer c4: walk-in credit 80 at Manila 06-12, 15 - 12 = 3 < 7 -> current; cash d6 Manila 06-14 + 1 = 06-15 = today -> due'
);

select is(
  (select jsonb_build_array(r ->> 'creditBalance', r ->> 'agingBucket', r ->> 'nextDueOn', r ->> 'dueStatus') from pg_temp.get('owner', 'owner', pg_temp.cid('c5')) r),
  jsonb_build_array('60', '15', '2030-06-10', 'overdue'),
  'get_customer c5: 160 - 100 = 60; d7 fully paid so oldest unpaid = d8 05-31, 06-15 - 05-31 = 15 -> 15; 05-31 + 10 = 06-10 < today -> overdue'
);

select is(
  pg_temp.get('owner', 'owner', gen_random_uuid()),
  jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Customer not found.'),
  'get_customer unknown id -> 404 not_found "Customer not found."'
);

select is(pg_temp.get('washer', 'washer', pg_temp.cid('c1')), pg_temp.forbidden(), 'get_customer as washer -> 403 auth.role_forbidden');
select is(pg_temp.get('rider_b', 'cashier', pg_temp.cid('c1')), pg_temp.not_held(), 'get_customer rider_b claiming cashier -> 403 auth.role_not_held');
select is(pg_temp.get('anon', null, pg_temp.cid('c1')), jsonb_build_object('error', '42501'), 'get_customer as anon -> 42501 (no execute)');

select set_config('wrs.now', '2030-07-01T00:00:00.000Z', true);

select is(
  (select jsonb_build_array(r -> 'creditLimit', r ->> 'agingBucket') from pg_temp.get('owner', 'owner', pg_temp.cid('c1')) r),
  jsonb_build_array(9999, '30+'),
  'wrs.now 2030-07-01T00:00Z: setting effective 07-01 is <= now -> creditLimit 9999; Manila today 07-01 - 06-01 = 30 -> 30+'
);

select set_config('wrs.now', '1999-01-01T00:00:00.000Z', true);

select is(
  (select jsonb_build_array(r -> 'creditLimit', (select s -> 'creditLimit' from pg_temp.get('owner', 'owner', pg_temp.cid('c2')) s)) from pg_temp.get('owner', 'owner', pg_temp.cid('c1')) r),
  jsonb_build_array(null, 800),
  'wrs.now 1999: no customer.creditLimit setting yet -> c1 creditLimit null; c2 override 800 still wins'
);

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  (select jsonb_build_array(r -> 'total', r -> 'page', r -> 'pageSize') from pg_temp.list_q('cashier', 'cashier', '{}') r),
  '[5, 1, 25]'::jsonb,
  'list_customers defaults: page 1, pageSize 25, total 5 fixture customers'
);

select is(
  pg_temp.ids(pg_temp.list_q('cashier', 'cashier', '{}')),
  (case when pg_temp.cid('c4') > pg_temp.cid('c5') then array[pg_temp.cid('c4'), pg_temp.cid('c5')] else array[pg_temp.cid('c5'), pg_temp.cid('c4')] end)
    || array[pg_temp.cid('c3'), pg_temp.cid('c2'), pg_temp.cid('c1')],
  'list_customers order: created_at desc; c4/c5 share 2030-01-04 so id desc breaks the tie'
);

select is(
  (select jsonb_build_array(r -> 'total', r -> 'page', r -> 'pageSize', pg_temp.ids(r)) from pg_temp.list_q('cashier', 'cashier', '{"page": 2, "pageSize": 2}') r),
  jsonb_build_array(5, 2, 2, array[pg_temp.cid('c3'), pg_temp.cid('c2')]),
  'list_customers page 2 of size 2 -> skip 2 -> 3rd and 4th (c3, c2)'
);

select is(
  (select jsonb_build_array(r -> 'total', pg_temp.ids(r)) from pg_temp.list_q('cashier', 'cashier', '{"page": "3", "pageSize": "2"}') r),
  jsonb_build_array(5, array[pg_temp.cid('c1')]),
  'list_customers page/pageSize as strings are coerced: page 3 of size 2 -> c1 only'
);

select is(
  pg_temp.list_q('cashier', 'cashier', '{"page": 4, "pageSize": 2}'),
  jsonb_build_object('items', '[]'::jsonb, 'total', 5, 'page', 4, 'pageSize', 2),
  'list_customers past the last page -> items [] with total 5'
);

select is(
  (select r -> 'total' from pg_temp.list_q('cashier', 'cashier', '{"pageSize": 100}') r),
  '5'::jsonb,
  'list_customers pageSize 100 (upper bound) accepted'
);

select is(pg_temp.list_q('cashier', 'cashier', '{"pageSize": 101}'), pg_temp.invalid('pageSize'), 'list_customers pageSize 101 -> 400 pageSize');
select is(pg_temp.list_q('cashier', 'cashier', '{"pageSize": 0}'), pg_temp.invalid('pageSize'), 'list_customers pageSize 0 -> 400 pageSize');
select is(pg_temp.list_q('cashier', 'cashier', '{"page": 0}'), pg_temp.invalid('page'), 'list_customers page 0 -> 400 page');
select is(pg_temp.list_q('cashier', 'cashier', '{"page": 1.5}'), pg_temp.invalid('page'), 'list_customers page 1.5 -> 400 page');
select is(pg_temp.list('cashier', 'cashier', jsonb_build_object('q', repeat('x', 101))), pg_temp.invalid('q'), 'list_customers q of 101 chars -> 400 q');
select is(pg_temp.list_q('cashier', 'cashier', '{"scope": "everyone"}'), pg_temp.invalid('scope'), 'list_customers scope outside mine|all -> 400 scope');
select is(pg_temp.list_q('cashier', 'cashier', '{"show": "closed"}'), pg_temp.invalid('show'), 'list_customers show outside all|open|pending|overdue -> 400 show');
select is(pg_temp.list_q('cashier', 'cashier', '{"riderId": "nope"}'), pg_temp.invalid('riderId'), 'list_customers riderId not a uuid -> 400 riderId');
select is(pg_temp.list_q('cashier', 'cashier', '{"balance": "some"}'), pg_temp.invalid('balance'), 'list_customers balance outside any|owing -> 400 balance');
select is(pg_temp.list_q('cashier', 'cashier', '{"aging": "60"}'), pg_temp.invalid('aging'), 'list_customers aging outside current|7|15|30+ -> 400 aging');

select is(
  (select r -> 'total' from pg_temp.list('cashier', 'cashier', jsonb_build_object('q', '  ' || pg_temp.tok('customer') || '  ')) r),
  '5'::jsonb,
  'list_customers q is trimmed before matching: padded token still finds all 5'
);

select is(
  (select r -> 'total' from pg_temp.list_q('cashier', 'cashier', '{"scope": "", "show": "", "riderId": "", "balance": "", "aging": ""}') r),
  '5'::jsonb,
  'list_customers empty-string filters mean absent -> all 5'
);

select is(
  pg_temp.id_set(pg_temp.list_q('rider_a', 'rider', '{"scope": "mine"}')),
  pg_temp.set_of('c1', 'c4', 'c5'),
  'list_customers scope=mine as rider_a -> only c1, c4, c5 (rider_id = actor)'
);

select is(
  (select r -> 'total' from pg_temp.list_q('rider_a', 'rider', '{"scope": "all"}') r),
  '5'::jsonb,
  'list_customers scope=all as rider_a -> all 5'
);

select is(
  (select r -> 'total' from pg_temp.list_q('rider_b', 'rider', '{}') r),
  '5'::jsonb,
  'list_customers as rider_b with no scope -> all 5 (no rider visibility rule in the TS)'
);

select is(
  pg_temp.id_set(pg_temp.list_q('cashier', 'cashier', '{"show": "open"}')),
  pg_temp.set_of('c2'),
  'list_customers show=open -> rider_id null -> c2'
);

select is(
  pg_temp.id_set(pg_temp.list_q('cashier', 'cashier', '{"show": "pending"}')),
  pg_temp.set_of('c2'),
  'list_customers show=pending -> status pending -> c2'
);

select is(
  pg_temp.id_set(pg_temp.list_q('cashier', 'cashier', '{"show": "overdue"}')),
  pg_temp.set_of('c3', 'c5'),
  'list_customers show=overdue -> next_due_on < 06-15: c3 (05-04), c5 (06-10); c4 = today and c2 null excluded'
);

select is(
  (select r -> 'total' from pg_temp.list_q('cashier', 'cashier', '{"show": "all"}') r),
  '5'::jsonb,
  'list_customers show=all -> no filter -> 5'
);

select is(
  pg_temp.id_set(pg_temp.list_q('owner', 'owner', jsonb_build_object('riderId', pg_temp.cid('rider_b')))),
  pg_temp.set_of('c3'),
  'list_customers riderId=rider_b -> c3'
);

select is(
  pg_temp.id_set(pg_temp.list_q('owner', 'owner', '{"balance": "owing"}')),
  pg_temp.set_of('c1', 'c3', 'c4', 'c5'),
  'list_customers balance=owing -> credit_balance > 0: c1 350, c3 300, c4 80, c5 60 (c2 -100 out)'
);

select is(
  (select r -> 'total' from pg_temp.list_q('owner', 'owner', '{"balance": "any"}') r),
  '5'::jsonb,
  'list_customers balance=any -> no filter -> 5'
);

select is(pg_temp.id_set(pg_temp.list_q('owner', 'owner', '{"aging": "current"}')), pg_temp.set_of('c4'), 'list_customers aging=current -> c4 (3 days)');
select is(pg_temp.id_set(pg_temp.list_q('owner', 'owner', '{"aging": "7"}')), pg_temp.set_of('c1'), 'list_customers aging=7 -> c1 (14 days)');
select is(pg_temp.id_set(pg_temp.list_q('owner', 'owner', '{"aging": "15"}')), pg_temp.set_of('c5'), 'list_customers aging=15 -> c5 (15 days, lower bound inclusive)');
select is(pg_temp.id_set(pg_temp.list_q('owner', 'owner', '{"aging": "30+"}')), pg_temp.set_of('c3'), 'list_customers aging=30+ -> c3 (45 days)');

select is(
  pg_temp.id_set(pg_temp.list('owner', 'owner', jsonb_build_object('q', 'NORA ' || upper(pg_temp.tok('customer'))))),
  pg_temp.set_of('c1'),
  'list_customers q matches full name case- and accent-insensitively: "NORA <TOKEN>" finds "Ñora <token>"'
);

select is(
  pg_temp.id_set(pg_temp.list('owner', 'owner', jsonb_build_object('q', pg_temp.tok('customer') || '-p3'))),
  pg_temp.set_of('c3'),
  'list_customers q matches phone: "<token>-p3" -> c3'
);

select is(
  pg_temp.id_set(pg_temp.list('owner', 'owner', jsonb_build_object('q', 'purok 2 ' || pg_temp.tok('customer')))),
  pg_temp.set_of('c2'),
  'list_customers q matches address: "purok 2 <token>" -> c2'
);

select is(
  pg_temp.id_set(pg_temp.list('owner', 'owner', jsonb_build_object('q', pg_temp.tok('rider')))),
  pg_temp.set_of('c1', 'c4', 'c5'),
  'list_customers q matches rider name: rider_a last name token -> c1, c4, c5'
);

select is(
  pg_temp.list('owner', 'owner', jsonb_build_object('q', pg_temp.tok('customer') || '%p')),
  jsonb_build_object('items', '[]'::jsonb, 'total', 0, 'page', 1, 'pageSize', 25),
  'list_customers q treats % literally (app.matches escapes it) -> no match, empty page'
);

select is(
  (select jsonb_build_array(r -> 'total', r #> '{items,0,id}', r #> '{items,0,creditBalance}', r #> '{items,0,agingBucket}') from pg_temp.list_q('cashier', 'cashier', jsonb_build_object('riderId', pg_temp.cid('rider_b'), 'balance', 'owing', 'aging', '30+', 'show', 'overdue')) r),
  jsonb_build_array(1, pg_temp.cid('c3'), 300, '30+'),
  'list_customers filters combine (AND): riderId rider_b + owing + 30+ + overdue -> c3 only, items carry the contract customer'
);

select is(pg_temp.list_q('washer', 'washer', '{}'), pg_temp.forbidden(), 'list_customers as washer -> 403 auth.role_forbidden');
select is(pg_temp.list_q('rider_a', 'owner', '{}'), pg_temp.not_held(), 'list_customers rider_a claiming owner -> 403 auth.role_not_held');
select is(pg_temp.list_q('rider_a', null, '{}'), pg_temp.not_held(), 'list_customers with no x-active-role header -> 403 auth.role_not_held');
select is(pg_temp.list_q('anon', null, '{}'), jsonb_build_object('error', '42501'), 'list_customers as anon -> 42501 (no execute)');

select is(
  pg_temp.list_q('washer', 'washer', '{"pageSize": 101}'),
  pg_temp.forbidden(),
  'list_customers gate runs before validation: washer with pageSize 101 -> 403, not 400'
);

select is(
  (select r -> 'total' from pg_temp.list_q('owner', 'owner', '{}') r),
  '5'::jsonb,
  'list_customers as owner -> 5'
);

select is(
  (select r #> '{items,0}' from pg_temp.list('owner', 'owner', jsonb_build_object('q', 'nora ' || pg_temp.tok('customer'))) r),
  pg_temp.get('owner', 'owner', pg_temp.cid('c1')),
  'list item equals get_customer for the same customer (shared app.to_customer)'
);

select is(
  (select count(*) from jsonb_object_keys(pg_temp.get('owner', 'owner', pg_temp.cid('c1')))),
  24::bigint,
  'get_customer returns exactly the 24 contract customer keys (no oldestUnpaidOn/settingCreditLimit/today/covering* leak)'
);

select is(
  (select r ->> 'agingBucket' from pg_temp.get('owner', 'owner', pg_temp.cid('c2')) r),
  null,
  'agingBucket null when balance <= 0 (c2)'
);

select is(
  (select jsonb_build_array(f.ref_type, f.unpaid) from app.credit_fifo(null) f where f.customer_id = pg_temp.cid('c4')),
  jsonb_build_array('walk_in_sale', 80),
  'credit_fifo c4: credit walk-in w4 80 unpaid (cash delivery d6 not an item)'
);

select is(
  (select count(*) from app.credit_fifo(null) f where f.ref_id in (pg_temp.cid('d2'), pg_temp.cid('d4'), pg_temp.cid('w2'), pg_temp.cid('w3'))),
  0::bigint,
  'credit_fifo drops cash (d2, w2) and voided (d4, w3) items'
);

select is(
  (select jsonb_build_array(b.credit_balance, b.oldest_unpaid_on) from app.customer_balances_v b where b.customer_id = pg_temp.cid('c3')),
  jsonb_build_array(300, '2030-05-01'),
  'customer_balances_v c3: 500 - 200 = 300; oldest unpaid d5 Manila 05-01'
);

select is(
  (select v.today from app.customer_v v where v.id = pg_temp.cid('c1')),
  date '2030-06-15',
  'customer_v.today = Manila date of wrs.now 2030-06-15T04:00Z'
);

select is(
  (select jsonb_build_array(v.covering_rider_id, v.coverage_from) from app.customer_v v where v.id = pg_temp.cid('c4')),
  jsonb_build_array(null, null),
  'customer_v coverage columns null when no active coverage (c4)'
);

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;

select plan(54);

create temp table rc_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into rc_ids (label) values (did.label) on conflict do nothing;
  select i.id from rc_ids i where i.label = did.label;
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

create function pg_temp.attach_access(persona text, active_role text, record_id uuid)
returns text
language plpgsql
as $$
declare
  result text;
begin
  perform pg_temp.as_employee(pg_temp.did(attach_access.persona), attach_access.active_role);
  result := app.attachment_record_access('credit_adjustment', attach_access.record_id);
  perform pg_temp.as_postgres();
  return result;
end;
$$;

create function pg_temp.call(fn text, args text, persona text default 'boss', active_role text default 'owner')
returns jsonb
language sql
as $$
  select pg_temp.rpc(call.persona, call.active_role, format('select api.%s(%s)', call.fn, call.args))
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

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')
$$;

create function pg_temp.did_text(label text)
returns text
language sql
as $$
  select quote_literal(pg_temp.did(did_text.label)::text) || '::uuid'
$$;

create temp table rc_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into rc_people (label, role, username)
select p.label, p.role::public.role, 'Rc_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('cash', 'cashier'), ('boss', 'owner'), ('rider', 'rider')) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from rc_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from rc_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from rc_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('rcround', true, 20000)
on conflict (code) do nothing;

insert into public.products (id, name, kind, container_type)
values (pg_temp.did('refill'), 'Receivable Refill', 'refill', 'rcround');

insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
select pg_temp.did(c.label), initcap(c.label), 'Rcvowes', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address', true, 1000000
from (values ('ann'), ('bob'), ('clear')) as c (label);

insert into public.trips (id, rider_id, created_by, loaded_at)
values (pg_temp.did('trip'), pg_temp.did('rider'), pg_temp.did('cash'), timestamptz '2031-01-09 09:00:00+08');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.did('drawer'), pg_temp.did('cash'), timestamptz '2031-02-28 08:00:00+08', 1000);

insert into public.deliveries (id, created_at, trip_id, customer_id, amount, payment_type, voided_at)
values
  (pg_temp.did('d1'), timestamptz '2031-01-10 10:00:00+08', pg_temp.did('trip'), pg_temp.did('ann'), 1000, 'credit', null),
  (pg_temp.did('d2'), timestamptz '2031-02-10 10:00:00+08', pg_temp.did('trip'), pg_temp.did('ann'), 500, 'credit', null),
  (pg_temp.did('d3'), timestamptz '2031-02-25 10:00:00+08', pg_temp.did('trip'), pg_temp.did('ann'), 300, 'credit', null),
  (pg_temp.did('d_void'), timestamptz '2031-02-26 10:00:00+08', pg_temp.did('trip'), pg_temp.did('ann'), 9999, 'credit', timestamptz '2031-02-26 11:00:00+08'),
  (pg_temp.did('d_cash'), timestamptz '2031-02-26 12:00:00+08', pg_temp.did('trip'), pg_temp.did('ann'), 800, 'cash', null);

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
values (pg_temp.did('d1'), pg_temp.did('refill'), 10, 100);

insert into public.walk_in_sales (id, created_at, drawer_session_id, customer_id, amount, payment_type)
values (pg_temp.did('w1'), timestamptz '2031-02-28 10:00:00+08', pg_temp.did('drawer'), pg_temp.did('bob'), 700, 'credit');

insert into public.payments (id, created_at, customer_id, amount, collected_by, source, drawer_session_id, method)
values
  (pg_temp.did('p1'), timestamptz '2031-02-26 10:00:00+08', pg_temp.did('ann'), 400, pg_temp.did('cash'), 'drawer', pg_temp.did('drawer'), 'cash');

insert into public.credit_adjustments (id, created_at, customer_id, amount, reason, created_by)
values
  (pg_temp.did('a_up'), timestamptz '2031-02-27 10:00:00+08', pg_temp.did('ann'), 200, 'Late fee', pg_temp.did('boss')),
  (pg_temp.did('a_down'), timestamptz '2031-02-28 10:00:00+08', pg_temp.did('ann'), -100, 'Goodwill discount', pg_temp.did('boss'));

select set_config('wrs.now', '2031-03-01T02:00:00.000Z', true);

select is(
  (select credit_balance::bigint from app.customer_balances_v where customer_id = pg_temp.did('ann')),
  1500::bigint,
  'customer_balances_v: ann owes 1000 + 500 + 300 credit deliveries + 200 up-adjustment - 400 payment - 100 down-adjustment = 1500, ignoring the voided and cash deliveries'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(f.ref_type, f.unpaid) order by f.created_at)
    from app.credit_fifo(null) f
    where f.customer_id = pg_temp.did('ann')
  ),
  '[["delivery", 500], ["delivery", 500], ["delivery", 300], ["adjustment", 200]]'::jsonb,
  'credit_fifo: 400 payment + 100 down-adjustment clear the oldest delivery first (1000 -> 500); the up-adjustment is an open charge'
);

select is(
  (select oldest_unpaid_on from app.customer_balances_v where customer_id = pg_temp.did('ann')),
  date '2031-01-10',
  'customer_balances_v: oldest_unpaid_on stays at the first delivery while part of it is still open'
);

select is(
  pg_temp.call('list_receivables', '''{}''::jsonb', 'cash', 'cashier'),
  pg_temp.forbidden(),
  'list_receivables: cashier gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('list_receivables', '''{}''::jsonb', 'anon', 'owner'),
  jsonb_build_object('error', '42501'),
  'list_receivables: anon cannot execute the api function'
);

create temp table rc_results (label text primary key, body jsonb);

insert into rc_results (label, body)
values
  ('list', pg_temp.call('list_receivables', '''{"q": "rcvowes"}''::jsonb')),
  ('list_30', pg_temp.call('list_receivables', '''{"aging": "30+", "q": "rcvowes"}''::jsonb')),
  ('list_q', pg_temp.call('list_receivables', '''{"q": "bob rcvowes"}''::jsonb')),
  ('list_page', pg_temp.call('list_receivables', '''{"page": 2, "pageSize": 1, "q": "rcvowes"}''::jsonb')),
  ('list_bad_aging', pg_temp.call('list_receivables', '''{"aging": "x"}''::jsonb'));

select is(
  (select jsonb_agg(i ->> 'customerId') from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'list'),
  jsonb_build_array(pg_temp.did('ann')::text, pg_temp.did('bob')::text),
  'list_receivables: owing customers by balance desc (ann 1500, bob 700); the customer with nothing owed is excluded'
);

select is(
  (
    select jsonb_build_object(
      'balance', (t #>> '{balance}')::bigint - o.balance,
      'customers', (t #>> '{customers}')::bigint - o.customers,
      'buckets', jsonb_build_object(
        'current', (t #>> '{buckets,current}')::bigint - o.current_amount,
        '7', (t #>> '{buckets,7}')::bigint - o.days_7_amount,
        '15', (t #>> '{buckets,15}')::bigint - o.days_15_amount,
        '30+', (t #>> '{buckets,30+}')::bigint - o.days_30_amount
      )
    )
    from (select r.body -> 'totals' as t from rc_results r where r.label = 'list') l,
      (
        select
          coalesce(sum(v.credit_balance), 0)::bigint as balance,
          count(*) as customers,
          coalesce(sum(v.current_amount), 0)::bigint as current_amount,
          coalesce(sum(v.days_7_amount), 0)::bigint as days_7_amount,
          coalesce(sum(v.days_15_amount), 0)::bigint as days_15_amount,
          coalesce(sum(v.days_30_amount), 0)::bigint as days_30_amount
        from app.receivable_v v
        where v.credit_balance > 0
          and v.customer_id not in (pg_temp.did('ann'), pg_temp.did('bob'), pg_temp.did('clear'))
      ) o
  ),
  '{"balance": 2200, "customers": 2, "buckets": {"current": 1200, "7": 0, "15": 500, "30+": 500}}'::jsonb,
  'list_receivables totals: the fixtures add 2200 owed split by charge age (ann 30+ 500, 15 500, current 500; bob current 700)'
);

select is(
  (select i -> 'buckets' from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'list' and i ->> 'customerId' = pg_temp.did('ann')::text),
  '{"current": 500, "7": 0, "15": 500, "30+": 500}'::jsonb,
  'list_receivables: ann per-customer buckets come from the FIFO unpaid amounts'
);

select is(
  (select jsonb_build_array(i ->> 'agingBucket', i ->> 'oldestUnpaidOn', i ->> 'creditLimit', i ->> 'lastPaymentAt') from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'list' and i ->> 'customerId' = pg_temp.did('ann')::text),
  '["30+", "2031-01-10", "1000000", "2031-02-26T02:00:00.000Z"]'::jsonb,
  'list_receivables: ann is 30+ by oldest unpaid date, shows the credit limit and the last payment time'
);

select is(
  (select jsonb_agg(i ->> 'customerId') from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'list_30'),
  jsonb_build_array(pg_temp.did('ann')::text),
  'list_receivables: aging filter 30+ keeps ann only'
);

select is(
  (select jsonb_agg(i ->> 'customerId') from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'list_q'),
  jsonb_build_array(pg_temp.did('bob')::text),
  'list_receivables: q matches the customer name'
);

select is(
  (select jsonb_build_array(r.body -> 'total', r.body -> 'page', jsonb_array_length(r.body -> 'items'), r.body #>> '{items,0,customerId}') from rc_results r where r.label = 'list_page'),
  jsonb_build_array(2, 2, 1, pg_temp.did('bob')::text),
  'list_receivables: pages after the balance order'
);

select is(
  (select r.body from rc_results r where r.label = 'list_bad_aging'),
  pg_temp.invalid('aging'),
  'list_receivables: an unknown aging bucket is a 400 on aging'
);

insert into rc_results (label, body)
values
  ('ledger', pg_temp.call('get_customer_ledger', pg_temp.did_text('ann') || ', ''{}''::jsonb')),
  ('ledger_page', pg_temp.call('get_customer_ledger', pg_temp.did_text('ann') || ', ''{"pageSize": 2, "page": 2}''::jsonb')),
  ('ledger_missing', pg_temp.call('get_customer_ledger', 'gen_random_uuid(), ''{}''::jsonb')),
  ('ledger_cashier', pg_temp.call('get_customer_ledger', pg_temp.did_text('ann') || ', ''{}''::jsonb', 'cash', 'cashier'));

select is(
  (select r.body from rc_results r where r.label = 'ledger_cashier'),
  pg_temp.forbidden(),
  'get_customer_ledger: cashier gets 403 auth.role_forbidden'
);

select is(
  (select r.body from rc_results r where r.label = 'ledger_missing'),
  pg_temp.err(404, 'not_found', 'Customer not found.'),
  'get_customer_ledger: unknown customer is 404'
);

select is(
  (select jsonb_agg(i ->> 'id') from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'ledger'),
  jsonb_build_array(pg_temp.did('a_down')::text, pg_temp.did('a_up')::text, pg_temp.did('p1')::text, pg_temp.did('d3')::text, pg_temp.did('d2')::text, pg_temp.did('d1')::text),
  'get_customer_ledger: newest first; charges, payment and both adjustments, without the voided and cash deliveries'
);

select is(
  (select jsonb_agg(i ->> 'balance' order by n) from rc_results r, jsonb_array_elements(r.body -> 'items') with ordinality as t (i, n) where r.label = 'ledger'),
  '["1500", "1600", "1400", "1800", "1500", "1000"]'::jsonb,
  'get_customer_ledger: running balance after each entry, in chronological order 1000, 1500, 1800, 1400, 1600, 1500'
);

select is(
  (select jsonb_agg(jsonb_build_array(i ->> 'kind', i ->> 'charge', i ->> 'credit', i ->> 'openAmount') order by n) from rc_results r, jsonb_array_elements(r.body -> 'items') with ordinality as t (i, n) where r.label = 'ledger'),
  '[["adjustment", "0", "100", null], ["adjustment", "200", "0", "200"], ["payment", "0", "400", null], ["charge", "300", "0", "300"], ["charge", "500", "0", "500"], ["charge", "1000", "0", "500"]]'::jsonb,
  'get_customer_ledger: kind, charge and credit columns; open amount only on charges, FIFO-derived (the payment and discount reduce the oldest delivery)'
);

select is(
  (select i ->> 'description' from rc_results r, jsonb_array_elements(r.body -> 'items') i where r.label = 'ledger' and i ->> 'id' = pg_temp.did('d1')::text),
  'Delivery: 10 x Receivable Refill',
  'get_customer_ledger: a delivery lists its product lines'
);

select is(
  (select r.body #>> '{summary,creditBalance}' from rc_results r where r.label = 'ledger'),
  '1500',
  'get_customer_ledger: summary carries the customer credit balance'
);

select is(
  (select jsonb_build_array(r.body -> 'total', jsonb_array_length(r.body -> 'items'), r.body #>> '{items,0,id}') from rc_results r where r.label = 'ledger_page'),
  jsonb_build_array(6, 2, pg_temp.did('p1')::text),
  'get_customer_ledger: pageSize 2, page 2 holds the third and fourth newest entries of 6'
);

insert into rc_results (label, body)
values
  ('stmt_feb', pg_temp.call('get_customer_statement', pg_temp.did_text('ann') || ', ''{"from": "2031-02-01", "to": "2031-02-28"}''::jsonb')),
  ('stmt_jan', pg_temp.call('get_customer_statement', pg_temp.did_text('ann') || ', ''{"from": "2031-01-01", "to": "2031-01-31"}''::jsonb')),
  ('stmt_empty', pg_temp.call('get_customer_statement', pg_temp.did_text('clear') || ', ''{"from": "2031-02-01", "to": "2031-02-28"}''::jsonb'));

select is(
  (select jsonb_build_array(r.body ->> 'openingBalance', r.body ->> 'totalCharges', r.body ->> 'totalCredits', r.body ->> 'closingBalance') from rc_results r where r.label = 'stmt_feb'),
  '["1000", "1000", "500", "1500"]'::jsonb,
  'get_customer_statement Feb: opening 1000 (January delivery) + charges 1000 - credits 500 = closing 1500'
);

select is(
  (select jsonb_agg(i ->> 'id' order by n) from rc_results r, jsonb_array_elements(r.body -> 'entries') with ordinality as t (i, n) where r.label = 'stmt_feb'),
  jsonb_build_array(pg_temp.did('d2')::text, pg_temp.did('d3')::text, pg_temp.did('p1')::text, pg_temp.did('a_up')::text, pg_temp.did('a_down')::text),
  'get_customer_statement Feb: only the entries inside the range, oldest first'
);

select is(
  (select jsonb_agg(i ->> 'balance' order by n) from rc_results r, jsonb_array_elements(r.body -> 'entries') with ordinality as t (i, n) where r.label = 'stmt_feb'),
  '["1500", "1800", "1400", "1600", "1500"]'::jsonb,
  'get_customer_statement Feb: the running balance continues from the opening balance'
);

select is(
  (select r.body -> 'aging' from rc_results r where r.label = 'stmt_feb'),
  '[{"bucket": "current", "total": 500}, {"bucket": "7", "total": 0}, {"bucket": "15", "total": 500}, {"bucket": "30+", "total": 500}]'::jsonb,
  'get_customer_statement Feb: aging as of 28 Feb ages the open charges from that date (1000 delivery 49 days with 500 open, 500 delivery 18 days, 300 + 200 recent)'
);

select is(
  (select jsonb_build_array(r.body ->> 'openingBalance', r.body ->> 'closingBalance', jsonb_array_length(r.body -> 'entries'), r.body -> 'aging') from rc_results r where r.label = 'stmt_jan'),
  '["0", "1000", 1, [{"bucket": "current", "total": 0}, {"bucket": "7", "total": 0}, {"bucket": "15", "total": 1000}, {"bucket": "30+", "total": 0}]]'::jsonb,
  'get_customer_statement Jan: nothing before the range, one delivery, aging as of 31 Jan (21 days old) in the 15 bucket'
);

select is(
  (select jsonb_build_array(r.body ->> 'openingBalance', r.body ->> 'closingBalance', r.body -> 'entries', r.body #>> '{customer,name}') from rc_results r where r.label = 'stmt_empty'),
  '["0", "0", [], "Clear Rcvowes"]'::jsonb,
  'get_customer_statement: a customer with no activity gets an empty statement with their name'
);

select ok(
  (select (r.body ->> 'generatedAt') = '2031-03-01T02:00:00.000Z' and (r.body ->> 'from') = '2031-02-01' and (r.body ->> 'to') = '2031-02-28' from rc_results r where r.label = 'stmt_feb'),
  'get_customer_statement: echoes the period and stamps generatedAt with the server clock'
);

select is(
  pg_temp.call('get_customer_statement', pg_temp.did_text('ann') || ', ''{"to": "2031-02-28"}''::jsonb'),
  pg_temp.invalid('from'),
  'get_customer_statement: missing from is a 400 on from'
);

select is(
  pg_temp.call('get_customer_statement', pg_temp.did_text('ann') || ', ''{"from": "2031-02-30", "to": "2031-03-01"}''::jsonb'),
  pg_temp.invalid('from'),
  'get_customer_statement: an impossible date is a 400 on from'
);

select is(
  pg_temp.call('get_customer_statement', pg_temp.did_text('ann') || ', ''{"from": "2031-02-10", "to": "2031-02-09"}''::jsonb'),
  pg_temp.invalid('to'),
  'get_customer_statement: to before from is a 400 on to'
);

select is(
  pg_temp.call('get_customer_statement', 'gen_random_uuid(), ''{"from": "2031-02-01", "to": "2031-02-28"}''::jsonb'),
  pg_temp.err(404, 'not_found', 'Customer not found.'),
  'get_customer_statement: unknown customer is 404'
);

select is(
  pg_temp.call('get_customer_statement', pg_temp.did_text('ann') || ', ''{"from": "2031-02-01", "to": "2031-02-28"}''::jsonb', 'cash', 'cashier'),
  pg_temp.forbidden(),
  'get_customer_statement: cashier gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('record_receivable_payment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('ann'), 'amount', 100, 'method', 'cash')), 'cash', 'cashier'),
  pg_temp.forbidden(),
  'record_receivable_payment: cashier gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('record_receivable_payment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('ann'), 'amount', 0, 'method', 'cash'))),
  pg_temp.invalid('amount'),
  'record_receivable_payment: amount 0 is a 400 on amount'
);

select is(
  pg_temp.call('record_receivable_payment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('ann'), 'amount', 100, 'method', 'cheque'))),
  pg_temp.invalid('method'),
  'record_receivable_payment: unknown method is a 400 on method'
);

select is(
  pg_temp.call('record_receivable_payment', format('%L::jsonb', jsonb_build_object('customerId', gen_random_uuid(), 'amount', 100, 'method', 'cash'))),
  pg_temp.err(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId')),
  'record_receivable_payment: unknown customer is 422 reference.not_found'
);

select is(
  pg_temp.call('record_receivable_payment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', 701, 'method', 'cash'))),
  pg_temp.err(422, 'payment.over_balance', 'Payment is more than the customer owes.', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', 701, 'creditBalance', 700)),
  'record_receivable_payment: more than the 700 owed is 422 payment.over_balance'
);

select is(
  pg_temp.call('create_credit_adjustment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', 50, 'reason', 'x')), 'cash', 'cashier'),
  pg_temp.forbidden(),
  'create_credit_adjustment: cashier gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('create_credit_adjustment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', 0, 'reason', 'x'))),
  pg_temp.invalid('amount'),
  'create_credit_adjustment: amount 0 is a 400 on amount'
);

select is(
  pg_temp.call('create_credit_adjustment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', 50, 'reason', '   '))),
  pg_temp.invalid('reason'),
  'create_credit_adjustment: a blank reason is a 400 on reason'
);

select is(
  pg_temp.call('create_credit_adjustment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', -701, 'reason', 'Write-off'))),
  pg_temp.err(422, 'payment.over_balance', 'Adjustment is more than the customer owes.', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', -701, 'creditBalance', 700)),
  'create_credit_adjustment: a write-off above the balance is 422 payment.over_balance'
);

insert into rc_results (label, body)
values
  ('adj_up', pg_temp.call('create_credit_adjustment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', 50, 'reason', '  Delivery fee  ')))),
  ('adj_down', pg_temp.call('create_credit_adjustment', format('%L::jsonb', jsonb_build_object('customerId', pg_temp.did('bob'), 'amount', -250, 'reason', 'Write-off'))));

select is(
  (select jsonb_build_array(r.body ->> 'amount', r.body ->> 'reason', r.body ->> 'createdBy', r.body ->> 'createdAt') from rc_results r where r.label = 'adj_up'),
  jsonb_build_array('50', 'Delivery fee', pg_temp.did('boss')::text, '2031-03-01T02:00:00.000Z'),
  'create_credit_adjustment: records the trimmed reason, the owner and the server time'
);

select is(
  (select credit_balance::bigint from app.customer_balances_v where customer_id = pg_temp.did('bob')),
  500::bigint,
  'create_credit_adjustment: +50 and -250 move bob from 700 to 500'
);

select is(
  (select jsonb_agg(i ->> 'balance') from jsonb_array_elements(pg_temp.call('get_customer_ledger', pg_temp.did_text('bob') || ', ''{}''::jsonb') -> 'items') i),
  '["500", "750", "700"]'::jsonb,
  'get_customer_ledger: bob ledger shows both adjustments after the walk-in sale'
);

select is(
  pg_temp.rpc('cash', 'cashier', 'select to_jsonb(count(*)) from public.credit_adjustments'),
  '0'::jsonb,
  'credit_adjustments: a cashier sees no rows through RLS'
);

select is(
  pg_temp.rpc('boss', 'owner', 'select to_jsonb(count(*)) from public.credit_adjustments'),
  '4'::jsonb,
  'credit_adjustments: the owner sees every row'
);

select ok(
  not has_table_privilege('authenticated', 'public.credit_adjustments', 'insert')
    and not has_table_privilege('authenticated', 'public.credit_adjustments', 'update')
    and not has_table_privilege('authenticated', 'public.credit_adjustments', 'delete')
    and not has_table_privilege('anon', 'public.credit_adjustments', 'select'),
  'credit_adjustments: authenticated can only select, anon gets nothing'
);

select is(
  (select count(*) from public.credit_adjustments a where a.customer_id = pg_temp.did('bob')),
  2::bigint,
  'credit_adjustments: the two owner adjustments were stored'
);

select throws_ok(
  format('insert into public.credit_adjustments (id, customer_id, amount, reason, created_by) values (gen_random_uuid(), %L, 0, %L, %L)', pg_temp.did('bob'), 'zero', pg_temp.did('boss')),
  '23514',
  null,
  'credit_adjustments: a zero amount violates the check constraint'
);

select ok(
  not has_function_privilege('anon', 'app.receivable_entries(uuid, timestamptz)', 'execute')
    and not has_function_privilege('authenticated', 'app.receivable_entries(uuid, timestamptz)', 'execute')
    and not has_table_privilege('authenticated', 'app.receivable_v', 'select'),
  'internal receivable helpers are not callable by anon or authenticated'
);

select ok(
  (
    select bool_and(p.prosecdef = (p.pronamespace = 'app'::regnamespace) and p.proconfig = array['search_path=""'])
    from pg_proc p
    where p.proname in ('list_receivables', 'get_customer_ledger', 'get_customer_statement', 'record_receivable_payment', 'create_credit_adjustment')
  ),
  'receivable app functions are security definer and api wrappers are security invoker, all with an empty search_path'
);

select is(pg_temp.attach_access('boss', 'owner', pg_temp.did('a_up')), 'edit', 'attachments: the owner can attach files to a credit adjustment');
select is(pg_temp.attach_access('cash', 'cashier', pg_temp.did('a_up')), 'none', 'attachments: a cashier has no access to a credit adjustment');

select * from finish();
rollback;

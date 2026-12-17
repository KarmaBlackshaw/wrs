begin;
create extension if not exists pgtap with schema extensions;

-- Needs the 'owner' cash_source value committed, so it only runs after the receivables migrations are pushed (not through db:verify --apply).
select plan(7);

create temp table rp_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into rp_ids (label) values (did.label) on conflict do nothing;
  select i.id from rp_ids i where i.label = did.label;
$$;

create function pg_temp.call(statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_message text;
  error_detail text;
begin
  perform pg_temp.as_employee(pg_temp.did('boss'), 'owner');

  begin
    execute call.statement into result;
  exception
    when others then
      get stacked diagnostics error_message = message_text, error_detail = pg_exception_detail;
      result := jsonb_build_object('error', error_message::jsonb ->> 'code');
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.pay(amount integer, method text)
returns jsonb
language sql
as $$
  select pg_temp.call(format('select api.record_receivable_payment(%L)', jsonb_build_object('customerId', pg_temp.did('cus'), 'amount', pay.amount, 'method', pay.method)))
$$;

select app.auth_user_create(pg_temp.did('boss'), 'rp_boss_user', 'pass-boss');

insert into public.employees (id, username, hire_date, first_name, last_name)
values (pg_temp.did('boss'), 'rp_boss_user', date '2026-01-05', 'Boss', 'Tester');

insert into public.employee_roles (employee_id, role)
values (pg_temp.did('boss'), 'owner');

insert into public.customers (id, first_name, last_name, phone, address, credit_enabled, credit_limit)
values (pg_temp.did('cus'), 'Owner', 'Paid', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address', true, 1000000);

insert into public.credit_adjustments (id, customer_id, amount, reason, created_by)
values (pg_temp.did('charge'), pg_temp.did('cus'), 1000, 'Opening balance', pg_temp.did('boss'));

update public.credit_adjustments set created_at = timestamptz '2020-01-01 00:00:00+08' where id = pg_temp.did('charge');

create temp table rp_results (label text primary key, body jsonb);

insert into rp_results (label, body)
values
  ('partial', pg_temp.pay(400, 'e_wallet')),
  ('rest', pg_temp.pay(600, 'cash')),
  ('over', pg_temp.pay(1, 'cash'));

select is(
  (select jsonb_build_array(r.body ->> 'amount', r.body ->> 'method', r.body ->> 'source', r.body ->> 'tripId', r.body ->> 'drawerSessionId', r.body ->> 'collectedBy') from rp_results r where r.label = 'partial'),
  jsonb_build_array('400', 'e_wallet', 'owner', null, null, pg_temp.did('boss')::text),
  'record_receivable_payment: stored as an owner-sourced payment outside any trip or drawer, collected by the owner'
);

select is(
  (select r.body ->> 'error' from rp_results r where r.label = 'over'),
  'payment.over_balance',
  'record_receivable_payment: once settled, any further payment is 422 payment.over_balance'
);

select is(
  (select credit_balance::bigint from app.customer_balances_v where customer_id = pg_temp.did('cus')),
  0::bigint,
  'record_receivable_payment: 400 + 600 clear the 1000 charge'
);

select is(
  (select unpaid from app.credit_fifo(null) where ref_id = pg_temp.did('charge')),
  0::bigint,
  'credit_fifo: owner payments are applied to the open charge'
);

select is(
  (select jsonb_agg(i ->> 'kind' order by n) from jsonb_array_elements(pg_temp.call(format('select api.get_customer_ledger(%L, ''{}'')', pg_temp.did('cus'))) -> 'items') with ordinality as t (i, n)),
  '["payment", "payment", "adjustment"]'::jsonb,
  'get_customer_ledger: both owner payments appear after the charge'
);

select is(
  (select count(*) from public.payments p where p.customer_id = pg_temp.did('cus') and p.source = 'owner' and p.drawer_session_id is null and p.trip_id is null),
  2::bigint,
  'payments: two owner-sourced rows with no drawer or trip'
);

select is(
  (select jsonb_agg(e) from jsonb_array_elements_text(to_jsonb(enum_range(null::public.cash_source)::text[])) e),
  '["trip", "drawer", "owner"]'::jsonb,
  'cash_source gains owner after trip and drawer'
);

select * from finish();
rollback;

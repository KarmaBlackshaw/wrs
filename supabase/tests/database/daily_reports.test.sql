begin;
create extension if not exists pgtap with schema extensions;

select plan(37);

create temp table dr_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into dr_ids (label) values (did.label) on conflict do nothing;
  select i.id from dr_ids i where i.label = did.label;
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

create function pg_temp.sales(day text)
returns jsonb
language sql
as $$
  select pg_temp.rpc('owner', 'owner', format('select api.get_daily_sales_report(%L)', jsonb_build_object('date', day)))
$$;

create function pg_temp.closing(day text)
returns jsonb
language sql
as $$
  select pg_temp.rpc('owner', 'owner', format('select api.get_daily_closing_report(%L)', jsonb_build_object('date', day)))
$$;

create temp table dr_people (label text primary key, role public.role not null, username text not null, first_name text not null);

insert into dr_people (label, role, username, first_name)
select p.label, p.role::public.role, 'Dr_' || p.label || '_' || substr(md5(random()::text), 1, 8), initcap(p.label)
from (values ('owner', 'owner'), ('alpha', 'cashier'), ('bravo', 'cashier'), ('romeo', 'rider')) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from dr_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', p.first_name, 'Tester'
from dr_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from dr_people p;

insert into public.container_types (code, deliverable, deposit_amount) values ('ZZT', true, 10000);

insert into public.products (id, name, kind, container_type)
values
  (pg_temp.did('p1'), 'Dr Refill', 'refill', null),
  (pg_temp.did('p2'), 'Dr Bottled', 'bottled', null);

insert into public.products (id, name, kind, container_type, parent_id, variation_label)
values (pg_temp.did('p3'), 'Dr Refill - Big', 'refill', null, pg_temp.did('p1'), 'Big');

insert into public.customers (id, first_name, last_name, phone, address)
values (pg_temp.did('customer'), 'Dr', 'Customer', 'dr-' || substr(md5(random()::text), 1, 12), 'Somewhere');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash, closed_at, counted_cash, expected_cash, variance)
values
  (pg_temp.did('sa'), pg_temp.did('alpha'), '2026-03-10T00:00:00Z', 100000, '2026-03-10T10:00:00Z', 135500, 136000, -500),
  (pg_temp.did('sc'), pg_temp.did('bravo'), '2026-03-09T00:00:00Z', 10000, '2026-03-09T15:00:00Z', 10000, 10000, 0),
  (pg_temp.did('sd'), pg_temp.did('bravo'), '2026-03-10T16:00:00Z', 20000, '2026-03-11T08:00:00Z', 20000, 20000, 0);

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.did('sb'), pg_temp.did('bravo'), '2026-03-10T02:00:00Z', 50000);

insert into public.walk_in_sales (id, drawer_session_id, amount, payment_type, created_at, voided_at)
values
  (pg_temp.did('s1'), pg_temp.did('sa'), 22500, 'cash', '2026-03-09T16:00:00Z', null),
  (pg_temp.did('s2'), pg_temp.did('sa'), 5000, 'e_wallet', '2026-03-10T03:00:00Z', null),
  (pg_temp.did('s3'), pg_temp.did('sa'), 2500, 'credit', '2026-03-10T04:00:00Z', null),
  (pg_temp.did('s4'), pg_temp.did('sa'), 25000, 'cash', '2026-03-10T05:00:00Z', '2026-03-10T05:30:00Z'),
  (pg_temp.did('s5'), pg_temp.did('sb'), 30000, 'cash', '2026-03-10T15:59:59.999Z', null),
  (pg_temp.did('n1'), pg_temp.did('sd'), 2500, 'cash', '2026-03-10T16:00:00Z', null),
  (pg_temp.did('n2'), pg_temp.did('sc'), 2500, 'cash', '2026-03-09T15:59:59.999Z', null),
  (pg_temp.did('s6'), pg_temp.did('sd'), 25500, 'e_wallet', '2026-03-13T02:00:00Z', null);

insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price)
values
  (pg_temp.did('s1'), pg_temp.did('p1'), 3, 2500),
  (pg_temp.did('s1'), pg_temp.did('p2'), 1, 15000),
  (pg_temp.did('s2'), pg_temp.did('p1'), 2, 2500),
  (pg_temp.did('s3'), pg_temp.did('p1'), 1, 2500),
  (pg_temp.did('s4'), pg_temp.did('p1'), 10, 2500),
  (pg_temp.did('s5'), pg_temp.did('p2'), 2, 15000),
  (pg_temp.did('n1'), pg_temp.did('p1'), 1, 2500),
  (pg_temp.did('n2'), pg_temp.did('p1'), 1, 2500),
  (pg_temp.did('s6'), pg_temp.did('p3'), 2, 4000),
  (pg_temp.did('s6'), pg_temp.did('p1'), 1, 2500),
  (pg_temp.did('s6'), pg_temp.did('p2'), 1, 15000);

insert into public.trips (id, rider_id, created_by, status, loaded_at, received_by, received_drawer_session_id, cash_remitted)
values (pg_temp.did('trip'), pg_temp.did('romeo'), pg_temp.did('alpha'), 'returned', '2026-03-10T00:30:00Z', pg_temp.did('alpha'), pg_temp.did('sa'), 12500);

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at, voided_at)
values
  (pg_temp.did('d1'), pg_temp.did('trip'), pg_temp.did('customer'), 12500, 'cash', '2026-03-10T02:00:00Z', null),
  (pg_temp.did('d2'), pg_temp.did('trip'), pg_temp.did('customer'), 5000, 'credit', '2026-03-10T03:00:00Z', null),
  (pg_temp.did('d3'), pg_temp.did('trip'), pg_temp.did('customer'), 7500, 'cash', '2026-03-10T04:00:00Z', '2026-03-10T04:30:00Z');

insert into public.delivery_lines (delivery_id, product_id, qty, unit_price)
values
  (pg_temp.did('d1'), pg_temp.did('p1'), 5, 2500),
  (pg_temp.did('d2'), pg_temp.did('p1'), 2, 2500),
  (pg_temp.did('d3'), pg_temp.did('p1'), 3, 2500);

insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, method, created_at, voided_at)
values
  (pg_temp.did('pay1'), pg_temp.did('customer'), 3000, pg_temp.did('alpha'), 'drawer', pg_temp.did('sa'), 'cash', '2026-03-10T06:00:00Z', null),
  (pg_temp.did('pay2'), pg_temp.did('customer'), 1000, pg_temp.did('alpha'), 'drawer', pg_temp.did('sa'), 'e_wallet', '2026-03-10T06:30:00Z', null),
  (pg_temp.did('pay3'), pg_temp.did('customer'), 9000, pg_temp.did('alpha'), 'drawer', pg_temp.did('sa'), 'cash', '2026-03-10T07:00:00Z', '2026-03-10T07:10:00Z');

insert into public.payments (id, customer_id, amount, collected_by, source, method, created_at, voided_at)
values
  (pg_temp.did('pay4'), pg_temp.did('customer'), 4500, pg_temp.did('owner'), 'owner', 'cash', '2026-03-10T09:00:00Z', null),
  (pg_temp.did('pay5'), pg_temp.did('customer'), 800, pg_temp.did('owner'), 'owner', 'e_wallet', '2026-03-10T09:30:00Z', '2026-03-10T09:40:00Z');

insert into public.expense_categories (id, name) values (pg_temp.did('category'), 'Dr Category ' || substr(md5(random()::text), 1, 8));

insert into public.expenses (id, category_id, amount, date, paid_by, source, drawer_session_id, deleted_at)
values
  (pg_temp.did('x1'), pg_temp.did('category'), 2000, date '2026-03-10', pg_temp.did('alpha'), 'drawer', pg_temp.did('sa'), null),
  (pg_temp.did('x2'), pg_temp.did('category'), 999, date '2026-03-10', pg_temp.did('alpha'), 'drawer', pg_temp.did('sa'), '2026-03-10T08:00:00Z'),
  (pg_temp.did('x3'), pg_temp.did('category'), 5000, date '2026-03-10', pg_temp.did('owner'), 'owner', null, null),
  (pg_temp.did('x4'), pg_temp.did('category'), 7000, date '2026-03-11', pg_temp.did('owner'), 'owner', null, null);

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by, created_at)
values
  (gen_random_uuid(), 'purchased', 'ZZT', 20, true, 'external', 'station', null, null, pg_temp.did('owner'), '2026-03-09T03:00:00Z'),
  (gen_random_uuid(), 'purchased', 'ZZT', 10, false, 'external', 'station', null, null, pg_temp.did('owner'), '2026-03-09T23:00:00Z'),
  (gen_random_uuid(), 'to_rider', 'ZZT', 4, true, 'station', 'rider', pg_temp.did('romeo'), null, pg_temp.did('alpha'), '2026-03-10T01:00:00Z'),
  (gen_random_uuid(), 'to_customer', 'ZZT', 5, true, 'station', 'customer', null, pg_temp.did('customer'), pg_temp.did('alpha'), '2026-03-10T03:00:00Z'),
  (gen_random_uuid(), 'filled', 'ZZT', 2, true, 'station', 'station', null, null, pg_temp.did('alpha'), '2026-03-10T05:00:00Z'),
  (gen_random_uuid(), 'returned', 'ZZT', 3, false, 'customer', 'station', null, pg_temp.did('customer'), pg_temp.did('alpha'), '2026-03-10T04:00:00Z'),
  (gen_random_uuid(), 'returned', 'ZZT', 2, true, 'rider', 'station', pg_temp.did('romeo'), null, pg_temp.did('alpha'), '2026-03-10T08:00:00Z'),
  (gen_random_uuid(), 'returned', 'ZZT', 1, false, 'rider', 'station', pg_temp.did('romeo'), null, pg_temp.did('alpha'), '2026-03-10T08:00:00Z'),
  (gen_random_uuid(), 'to_customer', 'ZZT', 1, true, 'station', 'customer', null, pg_temp.did('customer'), pg_temp.did('bravo'), '2026-03-10T16:30:00Z');

select is(
  pg_temp.rpc('anon', null, $$select api.get_daily_sales_report('{}')$$),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.get_daily_sales_report'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select app.daily_report_date('{}')$$),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.daily_report_date'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.get_daily_sales_report('{}')$$),
  '{"error":"auth.role_forbidden","status":403,"message":"Your role can''t do this."}'::jsonb,
  'sales report: a cashier is forbidden'
);

select is(
  pg_temp.rpc('romeo', 'owner', $$select api.get_daily_closing_report('{}')$$),
  '{"error":"auth.role_not_held","status":403,"message":"You don''t hold that role."}'::jsonb,
  'closing report: a rider sending x-active-role owner gets role_not_held'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.get_daily_closing_report('{}')$$),
  '{"error":"auth.role_forbidden","status":403,"message":"Your role can''t do this."}'::jsonb,
  'closing report: a cashier is forbidden'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.get_daily_sales_report('{"date":"2026-02-30"}')$$),
  '{"error":"validation","status":400,"message":"Some fields are invalid.","details":{"field":"date"}}'::jsonb,
  'sales report: an impossible date is a validation error'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.get_daily_closing_report('{"date":"10/03/2026"}')$$),
  '{"error":"validation","status":400,"message":"Some fields are invalid.","details":{"field":"date"}}'::jsonb,
  'closing report: a malformed date is a validation error'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select to_jsonb(api.get_daily_sales_report('{}') ->> 'date')$$),
  to_jsonb(app.manila_today()::text),
  'sales report: no date means today in Manila'
);

select is(
  pg_temp.sales('2026-03-10') -> 'totals',
  '{"transactions":6,"units":16,"amount":77500}'::jsonb,
  'sales totals: voided sales and deliveries and other days are excluded; the first and last millisecond of the Manila day count'
);

select is(
  pg_temp.sales('2026-03-10') -> 'byChannel',
  '[{"channel":"walk_in","transactions":4,"units":9,"amount":60000},{"channel":"delivery","transactions":2,"units":7,"amount":17500}]'::jsonb,
  'sales by channel: walk-in and delivery, summing to the total'
);

select is(
  pg_temp.sales('2026-03-10') -> 'byPayment',
  '[{"paymentType":"cash","transactions":3,"amount":65000},{"paymentType":"e_wallet","transactions":1,"amount":5000},{"paymentType":"credit","transactions":2,"amount":7500}]'::jsonb,
  'sales by payment method: cash, e-wallet and credit across both channels, summing to the total'
);

select is(
  pg_temp.sales('2026-03-10') -> 'byProduct',
  jsonb_build_array(
    jsonb_build_object('productId', pg_temp.did('p2'), 'parentId', null, 'name', 'Dr Bottled', 'variationLabel', null, 'walkInQty', 3, 'deliveryQty', 0, 'qty', 3, 'walkInAmount', 45000, 'deliveryAmount', 0, 'amount', 45000),
    jsonb_build_object('productId', pg_temp.did('p1'), 'parentId', null, 'name', 'Dr Refill', 'variationLabel', null, 'walkInQty', 6, 'deliveryQty', 7, 'qty', 13, 'walkInAmount', 15000, 'deliveryAmount', 17500, 'amount', 32500)
  ),
  'sales by product: quantity and amount split by channel, biggest amount first, summing to the total'
);

select is(
  pg_temp.sales('2026-03-13') -> 'byProduct',
  jsonb_build_array(
    jsonb_build_object('productId', pg_temp.did('p2'), 'parentId', null, 'name', 'Dr Bottled', 'variationLabel', null, 'walkInQty', 1, 'deliveryQty', 0, 'qty', 1, 'walkInAmount', 15000, 'deliveryAmount', 0, 'amount', 15000),
    jsonb_build_object('productId', pg_temp.did('p1'), 'parentId', null, 'name', 'Dr Refill', 'variationLabel', null, 'walkInQty', 1, 'deliveryQty', 0, 'qty', 1, 'walkInAmount', 2500, 'deliveryAmount', 0, 'amount', 2500),
    jsonb_build_object('productId', pg_temp.did('p3'), 'parentId', pg_temp.did('p1'), 'name', 'Dr Refill - Big', 'variationLabel', 'Big', 'walkInQty', 2, 'deliveryQty', 0, 'qty', 2, 'walkInAmount', 8000, 'deliveryAmount', 0, 'amount', 8000)
  ),
  'sales by product: a variation is its own row under its parent; families rank by their combined amount, the parent first'
);

select is(
  pg_temp.sales('2026-03-10') -> 'byCashier',
  jsonb_build_array(
    jsonb_build_object('employeeId', pg_temp.did('alpha'), 'name', 'Alpha Tester', 'transactions', 3, 'units', 7, 'amount', 30000),
    jsonb_build_object('employeeId', pg_temp.did('bravo'), 'name', 'Bravo Tester', 'transactions', 1, 'units', 2, 'amount', 30000)
  ),
  'sales by cashier: attributed through the drawer session, ties broken by name'
);

select is(
  pg_temp.sales('2026-03-10') -> 'byRider',
  jsonb_build_array(jsonb_build_object('employeeId', pg_temp.did('romeo'), 'name', 'Romeo Tester', 'transactions', 2, 'units', 7, 'amount', 17500)),
  'sales by rider: attributed through the trip'
);

select is(
  pg_temp.sales('2026-03-11') -> 'totals',
  '{"transactions":1,"units":1,"amount":2500}'::jsonb,
  'sales totals: a sale at 16:00Z belongs to the next Manila day'
);

select is(
  pg_temp.sales('2026-03-12'),
  '{"date":"2026-03-12","totals":{"transactions":0,"units":0,"amount":0},"byChannel":[{"channel":"walk_in","transactions":0,"units":0,"amount":0},{"channel":"delivery","transactions":0,"units":0,"amount":0}],"byPayment":[{"paymentType":"cash","transactions":0,"amount":0},{"paymentType":"e_wallet","transactions":0,"amount":0},{"paymentType":"credit","transactions":0,"amount":0}],"byProduct":[],"byCashier":[],"byRider":[]}'::jsonb,
  'sales report: a day with no sales returns zeros and empty lists'
);

select is(
  (select jsonb_agg(s ->> 'id' order by s ->> 'openedAt') from jsonb_array_elements(pg_temp.closing('2026-03-10') -> 'sessions') s),
  jsonb_build_array(pg_temp.did('sa'), pg_temp.did('sb')),
  'closing: sessions are those opened that Manila day, oldest first; a session opened at 16:00Z belongs to the next day'
);

select is(
  (select to_jsonb(r) from (
    select
      s -> 'cashierName' as "cashierName",
      s -> 'openedAt' as "openedAt",
      s -> 'closedAt' as "closedAt",
      s -> 'openingCash' as "openingCash",
      s -> 'cashWalkIns' as "cashWalkIns",
      s -> 'cashDeposits' as "cashDeposits",
      s -> 'cashPayments' as "cashPayments",
      s -> 'riderRemittances' as "riderRemittances",
      s -> 'drawerExpenses' as "drawerExpenses",
      s -> 'expectedCash' as "expectedCash",
      s -> 'countedCash' as "countedCash",
      s -> 'variance' as "variance"
    from jsonb_array_elements(pg_temp.closing('2026-03-10') -> 'sessions') s
    where s ->> 'id' = pg_temp.did('sa')::text
  ) r),
  '{"cashierName":"Alpha Tester","openedAt":"2026-03-10T00:00:00.000Z","closedAt":"2026-03-10T10:00:00.000Z","openingCash":100000,"cashWalkIns":22500,"cashDeposits":0,"cashPayments":3000,"riderRemittances":12500,"drawerExpenses":2000,"expectedCash":136000,"countedCash":135500,"variance":-500}'::jsonb,
  'closing: a closed session shows opening, drawer terms, the stored expected and counted cash and the variance'
);

select is(
  (select jsonb_build_object('walkInSales', s -> 'walkInSales', 'collections', s -> 'collections', 'out', s -> 'containersOut', 'in', s -> 'containersIn')
   from jsonb_array_elements(pg_temp.closing('2026-03-10') -> 'sessions') s
   where s ->> 'id' = pg_temp.did('sa')::text),
  '{"walkInSales":{"count":3,"cash":22500,"eWallet":5000,"credit":2500,"total":30000},"collections":{"count":2,"cash":3000,"eWallet":1000,"total":4000},"out":9,"in":6}'::jsonb,
  'closing: session sales and collections by method exclude voided rows; containers are those the cashier moved during the session, station-to-station fills excluded'
);

select is(
  (select jsonb_build_object('openedAt', s -> 'openedAt', 'closedAt', s -> 'closedAt', 'expectedCash', s -> 'expectedCash', 'countedCash', s -> 'countedCash', 'variance', s -> 'variance', 'out', s -> 'containersOut', 'in', s -> 'containersIn')
   from jsonb_array_elements(pg_temp.closing('2026-03-10') -> 'sessions') s
   where s ->> 'id' = pg_temp.did('sb')::text),
  '{"openedAt":"2026-03-10T02:00:00.000Z","closedAt":null,"expectedCash":80000,"countedCash":null,"variance":null,"out":0,"in":0}'::jsonb,
  'closing: an open session computes its expected cash live and has no counted cash or variance'
);

select is(
  pg_temp.closing('2026-03-10') -> 'station',
  '{"sessions":2,"openSessions":1,"openingCash":150000,"walkInSales":{"count":4,"cash":52500,"eWallet":5000,"credit":2500,"total":60000},"deliverySales":{"count":2,"cash":12500,"eWallet":0,"credit":5000,"total":17500},"collections":{"count":2,"cash":3000,"eWallet":1000,"total":4000},"ownerCollections":{"count":1,"cash":4500,"eWallet":0,"total":4500},"cashWalkIns":52500,"cashDeposits":0,"cashPayments":3000,"riderRemittances":12500,"drawerExpenses":2000,"ownerExpenses":5000,"depositRefunds":0,"voidRefunds":0,"expectedCash":216000,"countedCash":135500,"variance":-500,"containersOut":9,"containersIn":6}'::jsonb,
  'closing station: sums every session; delivery sales, owner expenses and owner collections are that day''s and stay out of drawer cash; counted cash and variance cover closed sessions only'
);

select is(
  (select to_jsonb(c) from jsonb_array_elements(pg_temp.closing('2026-03-10') -> 'containers') c where c ->> 'containerType' = 'ZZT'),
  '{"containerType":"ZZT","openingFull":20,"openingEmpty":0,"out":9,"in":16,"closingFull":15,"closingEmpty":12}'::jsonb,
  'closing containers: opening and closing holdings bracket the day, with containers out and in; a fill moves empties to full without counting as out or in'
);

select is(
  (select (c ->> 'openingFull')::int + (c ->> 'openingEmpty')::int + (c ->> 'in')::int - (c ->> 'out')::int
     = (c ->> 'closingFull')::int + (c ->> 'closingEmpty')::int
   from jsonb_array_elements(pg_temp.closing('2026-03-10') -> 'containers') c where c ->> 'containerType' = 'ZZT'),
  true,
  'closing containers: opening + in - out equals closing'
);

select is(
  (select jsonb_agg(c ->> 'containerType' order by c ->> 'containerType')
   from jsonb_array_elements(pg_temp.closing('2026-03-12') -> 'containers') c
   where c ->> 'containerType' in (select code from public.container_types)),
  (select jsonb_agg(t.code order by t.code) from public.container_types t),
  'closing containers: every container type is listed, also on a day with no movements'
);

select is(
  pg_temp.closing('2026-03-12') -> 'sessions',
  '[]'::jsonb,
  'closing: a day with no drawer sessions has an empty session list'
);

select is(
  pg_temp.closing('2026-03-12') -> 'station',
  '{"sessions":0,"openSessions":0,"openingCash":0,"walkInSales":{"count":0,"cash":0,"eWallet":0,"credit":0,"total":0},"deliverySales":{"count":0,"cash":0,"eWallet":0,"credit":0,"total":0},"collections":{"count":0,"cash":0,"eWallet":0,"total":0},"ownerCollections":{"count":0,"cash":0,"eWallet":0,"total":0},"cashWalkIns":0,"cashDeposits":0,"cashPayments":0,"riderRemittances":0,"drawerExpenses":0,"ownerExpenses":0,"depositRefunds":0,"voidRefunds":0,"expectedCash":0,"countedCash":0,"variance":0,"containersOut":0,"containersIn":0}'::jsonb,
  'closing station: a day with no activity is all zeros'
);

select is(
  (pg_temp.closing('2026-03-11') -> 'station' ->> 'ownerExpenses')::int,
  7000,
  'closing station: owner expenses follow the expense date'
);

select is(
  (select jsonb_agg(s ->> 'id') from jsonb_array_elements(pg_temp.closing('2026-03-09') -> 'sessions') s),
  jsonb_build_array(pg_temp.did('sc')),
  'closing: a session opened on the 9th appears on the 9th only'
);

select is(
  (pg_temp.sales('2026-03-09') -> 'totals' ->> 'amount')::int,
  2500,
  'sales: the first millisecond of the Manila day (16:00Z the day before) and the last millisecond of the day before both land on the right day'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select to_jsonb(api.get_daily_closing_report('{}') ->> 'date')$$),
  to_jsonb(app.manila_today()::text),
  'closing report: no date means today in Manila'
);

select is(
  (select count(*)::int from jsonb_object_keys(pg_temp.closing('2026-03-10')) k where k in ('date', 'sessions', 'station', 'containers')),
  4,
  'closing report: shape is date, sessions, station, containers'
);

select is(
  (select count(*)::int from jsonb_object_keys(pg_temp.sales('2026-03-10')) k where k in ('date', 'totals', 'byChannel', 'byPayment', 'byProduct', 'byCashier', 'byRider')),
  7,
  'sales report: shape is date, totals and the five breakdowns'
);

select ok(
  not (pg_temp.sales('2026-03-10')::text like '%+00:00%' or pg_temp.closing('2026-03-10')::text like '%+00:00%'),
  'reports never emit a default-format timestamp'
);

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'api') and p.proname in ('get_daily_sales_report', 'get_daily_closing_report', 'daily_report_date')
     and p.proconfig = array['search_path=""']),
  5,
  'every new function pins an empty search_path'
);

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname in ('get_daily_sales_report', 'get_daily_closing_report') and p.prosecdef),
  2,
  'the two app report functions are security definer'
);

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and p.proname in ('get_daily_sales_report', 'get_daily_closing_report') and not p.prosecdef),
  2,
  'the two api wrappers are security invoker'
);

select * from finish();
rollback;

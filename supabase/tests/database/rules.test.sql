begin;
create extension if not exists pgtap with schema extensions;

select plan(78);

create temp table rm_token (value text not null);

insert into rm_token (value) values ('rm' || substr(md5(random()::text), 1, 10));

create function pg_temp.rm_tok()
returns text
language sql
stable
as $$
  select t.value from rm_token t
$$;

create function pg_temp.rm_try(statement text)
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

create function pg_temp.rm_invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', rm_invalid.field))
$$;

create function pg_temp.rm_credit_code(customer_id uuid, amount integer, at text)
returns text
language plpgsql
as $$
declare
  code text;
begin
  perform set_config('wrs.now', rm_credit_code.at, true);
  perform set_config('wrs.mode', 'record', true);
  perform set_config('wrs.violations', '[]', true);

  perform app.assert_credit(rm_credit_code.customer_id, rm_credit_code.amount);

  code := current_setting('wrs.violations', true)::jsonb -> 0 ->> 'code';

  perform set_config('wrs.mode', '', true);
  perform set_config('wrs.violations', '[]', true);
  perform set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

  return code;
end;
$$;

create temp table rm_people (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  role public.role not null,
  first_name text not null
);

insert into rm_people (label, role, first_name)
values ('owner', 'owner', 'Olive'), ('rider', 'rider', 'Ramon');

do $$
declare
  person record;
begin
  for person in select p.id, p.label from rm_people p loop
    perform app.auth_user_create(person.id, 'Rm_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select p.id, 'Rm_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, pg_temp.rm_tok()
from rm_people p;

insert into public.employee_roles (employee_id, role)
select p.id, p.role
from rm_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('round', true, 50), ('slim', true, 30)
on conflict (code) do update set deposit_amount = excluded.deposit_amount;

create temp table rm_trip (id uuid not null default gen_random_uuid());

insert into rm_trip default values;

insert into public.trips (id, rider_id, created_by, loaded_at)
select t.id, (select p.id from rm_people p where p.label = 'rider'), (select p.id from rm_people p where p.label = 'owner'), '2030-05-01T00:00:00.000Z'
from rm_trip t;

create temp table rm_credit (
  n integer primary key,
  id uuid not null default gen_random_uuid(),
  name text not null,
  is_enabled boolean not null,
  balance integer not null,
  credit_limit integer,
  amount integer not null,
  expected text,
  at text not null default '2030-06-15T04:00:00.000Z'
);

insert into rm_credit (n, name, is_enabled, balance, credit_limit, amount, expected, at)
values
  (1, 'credit off, limit 500, amount 1 -> credit.not_enabled', false, 0, 500, 1, 'credit.not_enabled', default),
  (2, 'credit off, no limit: not_enabled is checked before the limit', false, 0, null, 1, 'credit.not_enabled', default),
  (3, 'credit on, no override and no setting at 2031-02-01 -> setting.not_set', true, 0, null, 1, 'setting.not_set', '2031-02-01T00:00:00.000Z'),
  (4, 'balance 300 + 200 = 500 is not over limit 500', true, 300, 500, 200, null, default),
  (5, 'balance 300 + 201 = 501 is over limit 500', true, 300, 500, 201, 'credit.over_limit', default),
  (6, 'limit 0, balance 0 + 0 = 0 is not over', true, 0, 0, 0, null, default),
  (7, 'limit 0, balance 0 + 1 = 1 is over', true, 0, 0, 1, 'credit.over_limit', default),
  (8, 'overpaid balance -100 + 600 = 500 is not over limit 500', true, -100, 500, 600, null, default),
  (9, 'overpaid balance -100 + 601 = 501 is over limit 500', true, -100, 500, 601, 'credit.over_limit', default);

insert into public.settings (key, value, effective_from)
values
  ('customer.creditLimit', '5000'::jsonb, '2030-06-01T00:00:00.000Z'),
  ('customer.creditLimit', 'null'::jsonb, '2031-01-01T00:00:00.000Z');

insert into public.customers (id, first_name, last_name, phone, address, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived)
select c.id, 'Cr', pg_temp.rm_tok(), pg_temp.rm_tok() || '-cr' || c.n, 'Purok credit', 'active', 7, c.is_enabled, c.credit_limit, false
from rm_credit c;

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at)
select gen_random_uuid(), (select t.id from rm_trip t), c.id, c.balance, 'credit', '2030-06-01T00:00:00.000Z'
from rm_credit c
where c.balance > 0;

insert into public.payments (id, customer_id, amount, collected_by, source, trip_id, created_at)
select gen_random_uuid(), c.id, -c.balance, (select p.id from rm_people p where p.label = 'owner'), 'trip', (select t.id from rm_trip t), '2030-06-01T00:00:00.000Z'
from rm_credit c
where c.balance < 0;

create temp table rm_due (
  n integer primary key,
  id uuid not null default gen_random_uuid(),
  name text not null,
  delivered_at timestamptz,
  next_due_on text,
  expected text not null
);

insert into rm_due (n, name, delivered_at, next_due_on, expected)
values
  (1, 'never delivered: nextDueOn null -> due', null, null, 'due'),
  (2, 'delivered 2030-06-08 Manila + 7 = 2030-06-15 = today -> due', '2030-06-08T04:00:00.000Z', '2030-06-15', 'due'),
  (3, 'delivered 2030-06-07T16:30Z = 06-08 00:30 Manila + 7 = 2030-06-15 -> due (UTC day would be overdue)', '2030-06-07T16:30:00.000Z', '2030-06-15', 'due'),
  (4, 'delivered 2030-06-07 + 7 = 2030-06-14 < today -> overdue', '2030-06-07T04:00:00.000Z', '2030-06-14', 'overdue'),
  (5, 'delivered 2030-06-09 + 7 = 2030-06-16 > today -> not_due', '2030-06-09T04:00:00.000Z', '2030-06-16', 'not_due'),
  (6, 'delivered 2029-12-01 + 7 = 2029-12-08 across the year boundary -> overdue', '2029-12-01T04:00:00.000Z', '2029-12-08', 'overdue');

insert into public.customers (id, first_name, last_name, phone, address, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived)
select d.id, 'Du', pg_temp.rm_tok(), pg_temp.rm_tok() || '-du' || d.n, 'Purok due', 'active', 7, false, null, false
from rm_due d;

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at)
select gen_random_uuid(), (select t.id from rm_trip t), d.id, 100, 'cash', d.delivered_at
from rm_due d
where d.delivered_at is not null;

create temp table rm_early (
  n integer primary key,
  name text not null,
  next_due_on text,
  expected boolean not null
);

insert into rm_early (n, name, next_due_on, expected)
values
  (1, 'nextDueOn null -> not early', null, false),
  (2, 'nextDueOn 2030-06-14 < today 2030-06-15 -> not early', '2030-06-14', false),
  (3, 'nextDueOn 2030-06-15 = today -> not early', '2030-06-15', false),
  (4, 'nextDueOn 2030-06-16 > today -> early', '2030-06-16', true),
  (5, 'nextDueOn 2031-01-01 > today -> early', '2031-01-01', true);

create temp table rm_dep (
  n integer primary key,
  id uuid not null default gen_random_uuid(),
  name text not null,
  held_round integer not null,
  held_slim integer not null,
  on_file integer not null,
  is_waived boolean not null,
  borrowed jsonb not null,
  expected integer not null
);

insert into rm_dep (n, name, held_round, held_slim, on_file, is_waived, borrowed, expected)
values
  (1, 'waived: holds 5 round but owes 0', 5, 0, 0, true, '[]', 0),
  (2, 'holds nothing, borrows nothing -> 0', 0, 0, 0, false, '[]', 0),
  (3, 'holds 2 round: 2*50 = 100, nothing on file -> 100', 2, 0, 0, false, '[]', 100),
  (4, 'holds 2 + borrows 1 round: 3*50 = 150, on file 100 -> 50', 2, 0, 100, false, '[{"containerType":"round","qty":1}]', 50),
  (5, 'holds 1 round: 50, on file 80 -> max(0, -30) = 0', 1, 0, 80, false, '[]', 0),
  (6, 'round 1*50 + slim (2+1)*30 = 140, on file 40 -> 100', 1, 2, 40, false, '[{"containerType":"slim","qty":1}]', 100),
  (7, 'round max(0, 1-3)*50 = 0 + slim 1*30 = 30, nothing on file -> 30', 1, 1, 0, false, '[{"containerType":"round","qty":-3}]', 30),
  (8, 'borrowed rows of one type sum: (0+1+2)*50 = 150 -> 150', 0, 0, 0, false, '[{"containerType":"round","qty":1},{"containerType":"round","qty":2}]', 150);

insert into public.customers (id, first_name, last_name, phone, address, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived)
select d.id, 'De', pg_temp.rm_tok(), pg_temp.rm_tok() || '-de' || d.n, 'Purok deposit', 'active', 7, false, null, d.is_waived
from rm_dep d;

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
select gen_random_uuid(), 'to_customer', h.container_type, h.qty, true, 'rider', 'customer', r.id, h.id, r.id
from (
  select d.id, 'round' as container_type, d.held_round as qty from rm_dep d where d.held_round > 0
  union all
  select d.id, 'slim', d.held_slim from rm_dep d where d.held_slim > 0
) h
cross join (select p.id from rm_people p where p.label = 'rider') r;

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by)
select gen_random_uuid(), d.id, 'round', 1, d.on_file, 'collected', (select p.id from rm_people p where p.label = 'owner')
from rm_dep d
where d.on_file > 0;

create temp table rm_price (
  n integer primary key,
  product_id uuid not null default gen_random_uuid(),
  name text not null,
  prices jsonb not null,
  at text not null,
  expected integer
);

insert into rm_price (n, name, prices, at, expected)
values
  (1, 'no prices -> none', '[]', '2030-06-15T00:00:00.000Z', null),
  (2, 'only a price effective 1 ms after the instant -> none', '[{"amount":25,"effectiveFrom":"2030-06-15T00:00:00.001Z"}]', '2030-06-15T00:00:00.000Z', null),
  (3, 'price effective exactly at the instant counts -> 25', '[{"amount":25,"effectiveFrom":"2030-06-15T00:00:00.000Z"}]', '2030-06-15T00:00:00.000Z', 25),
  (4, 'instant between 20 (01-01) and 25 (09-01) -> 20', '[{"amount":20,"effectiveFrom":"2030-01-01T00:00:00.000Z"},{"amount":25,"effectiveFrom":"2030-09-01T00:00:00.000Z"}]', '2030-06-15T00:00:00.000Z', 20),
  (5, 'after 25 (03-01) and 20 (01-01), listed out of order -> latest 25', '[{"amount":25,"effectiveFrom":"2030-03-01T00:00:00.000Z"},{"amount":20,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '2030-06-15T00:00:00.000Z', 25),
  (6, 'a price of 0 is a price, not absent -> 0', '[{"amount":0,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '2030-06-15T00:00:00.000Z', 0),
  (7, '1 ms before the only price -> none', '[{"amount":20,"effectiveFrom":"2030-06-15T00:00:00.000Z"}]', '2030-06-14T23:59:59.999Z', null);

insert into public.products (id, name, kind)
select p.product_id, 'Rm product ' || p.n || ' ' || pg_temp.rm_tok(), 'other'
from rm_price p;

insert into public.prices (product_id, amount, effective_from)
select p.product_id, (x.price ->> 'amount')::integer, (x.price ->> 'effectiveFrom')::timestamptz
from rm_price p
cross join lateral jsonb_array_elements(p.prices) as x (price);

create temp table rm_pricefor (
  n integer primary key,
  product_id uuid not null default gen_random_uuid(),
  customer_id uuid not null default gen_random_uuid(),
  name text not null,
  prices jsonb not null,
  tiers jsonb not null,
  specials jsonb not null,
  customer_type text,
  qty integer not null,
  expected integer
);

insert into rm_pricefor (n, name, prices, tiers, specials, customer_type, qty, expected)
values
  (1, 'no tiers or specials -> base', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', '[]', 'retail', 1, 3500),
  (2, 'no base price and no special -> none', '[]', '[{"customerType":null,"minQty":2,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'retail', 5, null),
  (3, 'quantity below the tier minimum -> base', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":10,"amount":3200,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'retail', 9, 3500),
  (4, 'quantity at the tier minimum -> tier', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":10,"amount":3200,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'retail', 10, 3200),
  (5, 'wholesale tier for a wholesale customer', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":"wholesale","minQty":1,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'wholesale', 1, 3000),
  (6, 'wholesale tier ignored for a retail customer', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":"wholesale","minQty":1,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'retail', 1, 3500),
  (7, 'wholesale tier ignored without a customer', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":"wholesale","minQty":1,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', null, 1, 3500),
  (8, 'generic tier applies without a customer', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":10,"amount":3200,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', null, 10, 3200),
  (9, 'a tier above the base price never raises it', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":2,"amount":4000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'retail', 5, 3500),
  (10, 'several tiers apply -> lowest', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":10,"amount":3200,"effectiveFrom":"2030-01-01T00:00:00.000Z"},{"customerType":"wholesale","minQty":1,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"},{"customerType":"wholesale","minQty":20,"amount":2900,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', 'wholesale', 12, 3000),
  (11, 'tier not yet effective is ignored', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":2,"amount":3000,"effectiveFrom":"2030-09-01T00:00:00.000Z"}]', '[]', 'retail', 5, 3500),
  (12, 'newer tier version replaces the older one', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":2,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"},{"customerType":null,"minQty":2,"amount":3400,"effectiveFrom":"2030-03-01T00:00:00.000Z"}]', '[]', 'retail', 5, 3400),
  (13, 'withdrawn tier no longer applies', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":2,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"},{"customerType":null,"minQty":2,"amount":null,"effectiveFrom":"2030-03-01T00:00:00.000Z"}]', '[]', 'retail', 5, 3500),
  (14, 'special price beats a lower wholesale tier', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":"wholesale","minQty":1,"amount":3000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"amount":3300,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', 'wholesale', 1, 3300),
  (15, 'special price may exceed the base price', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', '[{"amount":4000,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', 'retail', 1, 4000),
  (16, 'special price of 0 is a price, not absent', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', '[{"amount":0,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', 'retail', 1, 0),
  (17, 'special price not yet effective is ignored', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[]', '[{"amount":3300,"effectiveFrom":"2030-09-01T00:00:00.000Z"}]', 'retail', 1, 3500),
  (18, 'withdrawn special price falls back to the tier price', '[{"amount":3500,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"customerType":null,"minQty":2,"amount":3200,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', '[{"amount":3300,"effectiveFrom":"2030-01-01T00:00:00.000Z"},{"amount":null,"effectiveFrom":"2030-03-01T00:00:00.000Z"}]', 'retail', 5, 3200),
  (19, 'special price needs no base price', '[]', '[]', '[{"amount":3300,"effectiveFrom":"2030-01-01T00:00:00.000Z"}]', 'retail', 1, 3300);

insert into public.products (id, name, kind)
select f.product_id, 'Rm pricefor ' || f.n || ' ' || pg_temp.rm_tok(), 'other'
from rm_pricefor f;

insert into public.prices (product_id, amount, effective_from)
select f.product_id, (x.price ->> 'amount')::integer, (x.price ->> 'effectiveFrom')::timestamptz
from rm_pricefor f
cross join lateral jsonb_array_elements(f.prices) as x (price);

insert into public.customers (id, first_name, last_name, phone, address, status, delivery_interval_days, credit_enabled, credit_limit, deposit_waived, customer_type)
select f.customer_id, 'Pf', pg_temp.rm_tok(), pg_temp.rm_tok() || '-pf' || f.n, 'Purok price', 'active', 7, false, null, false, coalesce(f.customer_type, 'retail')::public.price_audience
from rm_pricefor f;

insert into public.price_tiers (product_id, customer_type, min_qty, amount, effective_from)
select f.product_id, (x.tier ->> 'customerType')::public.price_audience, (x.tier ->> 'minQty')::integer, (x.tier ->> 'amount')::integer, (x.tier ->> 'effectiveFrom')::timestamptz
from rm_pricefor f
cross join lateral jsonb_array_elements(f.tiers) as x (tier);

insert into public.customer_prices (customer_id, product_id, amount, effective_from)
select f.customer_id, f.product_id, (x.special ->> 'amount')::integer, (x.special ->> 'effectiveFrom')::timestamptz
from rm_pricefor f
cross join lateral jsonb_array_elements(f.specials) as x (special);

create temp table rm_interval (
  n integer primary key,
  name text not null,
  value jsonb not null,
  expected jsonb not null
);

insert into rm_interval (n, name, value, expected)
values
  (1, 'deliveryIntervalDays 0 is below 1 -> validation', '0', pg_temp.rm_invalid('deliveryIntervalDays')),
  (2, 'deliveryIntervalDays 1 is the minimum -> 1', '1', '1'),
  (3, 'deliveryIntervalDays 7 -> 7', '7', '7'),
  (4, 'deliveryIntervalDays 365 is the maximum -> 365', '365', '365'),
  (5, 'deliveryIntervalDays 366 is above 365 -> validation', '366', pg_temp.rm_invalid('deliveryIntervalDays')),
  (6, 'deliveryIntervalDays 1.5 is not an integer -> validation', '1.5', pg_temp.rm_invalid('deliveryIntervalDays'));

create temp table rm_money (
  n integer primary key,
  name text not null,
  value jsonb not null,
  is_valid boolean not null
);

insert into rm_money (n, name, value, is_valid)
values
  (1, '2147483647 is the maximum', '2147483647', true),
  (2, '2147483648 is max + 1', '2147483648', false),
  (3, '-2147483648 is the minimum', '-2147483648', true),
  (4, '-2147483649 is min - 1', '-2147483649', false),
  (5, '0 is in range', '0', true),
  (6, '1.5 is not an integer', '1.5', false);

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select pg_temp.as_employee((select p.id from rm_people p where p.label = 'owner'), 'owner');

set local role postgres;

select is(
  pg_temp.rm_credit_code(c.id, c.amount, c.at),
  c.expected,
  'creditBlock / assert_credit: ' || c.name
)
from rm_credit c
order by c.n;

select is(app.get_customer(d.id) ->> 'nextDueOn', d.next_due_on, 'nextDueOn: ' || d.name)
from rm_due d
order by d.n;

select is(app.get_customer(d.id) ->> 'dueStatus', d.expected, 'dueStatus: ' || d.name)
from rm_due d
order by d.n;

select is(
  app.ownership_event_for_release(jsonb_build_object('nextDueOn', e.next_due_on)) = 'released_early',
  e.expected,
  'isEarlyRelease / ownership_event_for_release: ' || e.name
)
from rm_early e
order by e.n;

select is(app.deposit_due(d.id, d.borrowed), d.expected, 'depositDue: ' || d.name)
from rm_dep d
order by d.n;

select is(app.price_at(p.product_id, p.at::timestamptz), p.expected, 'priceAt: ' || p.name)
from rm_price p
order by p.n;

select is(
  app.price_for(f.product_id, case when f.customer_type is null then null else f.customer_id end, f.qty, '2030-06-15T00:00:00.000Z'::timestamptz),
  f.expected,
  'priceFor: ' || f.name
)
from rm_pricefor f
order by f.n;

select is(
  pg_temp.rm_try(
    format(
      'select to_jsonb((app.customer_input(%L::jsonb, false)).delivery_interval_days)',
      jsonb_build_object('firstName', 'A', 'lastName', 'B', 'phone', '1', 'address', 'X', 'deliveryIntervalDays', i.value)
    )
  ),
  i.expected,
  'customerLimits / customer_input: ' || i.name
)
from rm_interval i
order by i.n;

select is(app.is_json_number(m.value, -2147483648, 2147483647, true), m.is_valid, 'moneyLimits / is_json_number: ' || m.name)
from rm_money m
order by m.n;

select is(
  pg_temp.rm_try(format('select api.update_container_type(%L, %L::jsonb)', 'round', jsonb_build_object('depositAmount', m.value))) -> 'depositAmount',
  m.value,
  'moneyLimits / update_container_type depositAmount: ' || m.name || ' -> stored'
)
from rm_money m
where m.is_valid
order by m.n;

select is(
  pg_temp.rm_try(format('select api.update_container_type(%L, %L::jsonb)', 'round', jsonb_build_object('depositAmount', m.value))),
  pg_temp.rm_invalid('depositAmount'),
  'moneyLimits / update_container_type depositAmount: ' || m.name || ' -> validation'
)
from rm_money m
where not m.is_valid
order by m.n;

select * from finish();
rollback;

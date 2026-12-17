create view app.payment_v
with (security_invoker = true)
as
select
  p.id,
  p.customer_id,
  app.full_name(c.first_name, c.last_name) as customer_name,
  p.amount,
  p.method,
  p.source,
  p.trip_id,
  p.drawer_session_id,
  p.collected_by,
  app.full_name(e.first_name, e.last_name) as by_name,
  p.voided_at,
  p.created_at,
  p.updated_at
from public.payments p
join public.customers c on c.id = p.customer_id
join public.employees e on e.id = p.collected_by;

create function app.to_payment(payment app.payment_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    to_jsonb(payment) || jsonb_build_object(
      'voided_at', app.iso(payment.voided_at),
      'created_at', app.iso(payment.created_at),
      'updated_at', app.iso(payment.updated_at)
    )
  )
$$;

create function app.record_payment(input jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  invalid_field text;
  payment_id uuid;
  paying_customer_id uuid;
  payment_trip_id uuid;
  payment_amount integer;
  payment_method public.payment_method;
  drawer jsonb;
  has_customer boolean;
  owed bigint;
  payment jsonb;
begin
  if jsonb_typeof(record_payment.input) is distinct from 'object' then
    invalid_field := 'body';
  elsif record_payment.input ? 'id'
    and (jsonb_typeof(record_payment.input -> 'id') is distinct from 'string' or not app.is_uuid(record_payment.input ->> 'id')) then
    invalid_field := 'id';
  elsif jsonb_typeof(record_payment.input -> 'customerId') is distinct from 'string' or not app.is_uuid(record_payment.input ->> 'customerId') then
    invalid_field := 'customerId';
  elsif not app.is_json_number(record_payment.input -> 'amount', 1, 2147483647, true) then
    invalid_field := 'amount';
  elsif jsonb_typeof(record_payment.input -> 'method') is distinct from 'string'
    or not (record_payment.input ->> 'method') = any (enum_range(null::public.payment_method)::text[]) then
    invalid_field := 'method';
  elsif record_payment.input ? 'tripId'
    and (jsonb_typeof(record_payment.input -> 'tripId') is distinct from 'string' or not app.is_uuid(record_payment.input ->> 'tripId')) then
    invalid_field := 'tripId';
  end if;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  payment_id := coalesce((record_payment.input ->> 'id')::uuid, gen_random_uuid());
  paying_customer_id := (record_payment.input ->> 'customerId')::uuid;
  payment_trip_id := (record_payment.input ->> 'tripId')::uuid;
  payment_amount := (record_payment.input ->> 'amount')::numeric::integer;
  payment_method := (record_payment.input ->> 'method')::public.payment_method;

  if payment_trip_id is null then
    drawer := app.require_open();
  else
    perform app.lock_open_trip(payment_trip_id);
  end if;

  select true into has_customer
  from public.customers c
  where c.id = paying_customer_id
  for update;

  if has_customer is null then
    perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
  end if;

  owed := (app.get_customer(paying_customer_id) ->> 'creditBalance')::bigint;

  if payment_amount > owed then
    perform app.violation(
      'payment.over_balance',
      'Payment is more than the customer owes.',
      jsonb_build_object('customerId', paying_customer_id, 'amount', payment_amount, 'creditBalance', owed)
    );
  end if;

  insert into public.payments (id, customer_id, amount, method, collected_by, source, trip_id, drawer_session_id)
  values (
    payment_id,
    paying_customer_id,
    payment_amount,
    payment_method,
    actor.id,
    case when payment_trip_id is null then 'drawer' else 'trip' end::public.cash_source,
    payment_trip_id,
    (drawer ->> 'id')::uuid
  );

  select app.to_payment(v) into payment
  from app.payment_v v
  where v.id = payment_id;

  return payment;
end;
$$;

create function app.create_payment(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier');

  return app.record_payment(body);
end;
$$;

create function app.list_payments(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  customer_text text := nullif(query ->> 'customerId', '');
  customer_filter uuid;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  if length(app.js_trim(query ->> 'q')) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  if customer_text is not null
    and not app.is_uuid(customer_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerId'));
  end if;

  customer_filter := customer_text::uuid;

  with filtered as (
    select p
    from app.payment_v p
    where customer_filter is null or p.customer_id = customer_filter
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_payment(paged.p) order by (paged.p).created_at desc, (paged.p).id desc)
      from (
        select f.p
        from filtered f
        order by (f.p).created_at desc, (f.p).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.list_deposits(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  customer_text text := nullif(query ->> 'customerId', '');
  customer_filter uuid;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  if length(app.js_trim(query ->> 'q')) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  if customer_text is not null
    and not app.is_uuid(customer_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerId'));
  end if;

  customer_filter := customer_text::uuid;

  with filtered as (
    select
      d.id,
      d.customer_id,
      app.full_name(c.first_name, c.last_name) as customer_name,
      d.container_type,
      d.qty,
      d.amount,
      d.kind,
      d.method,
      d.trip_id,
      d.drawer_session_id,
      d.ref_type,
      d.ref_id,
      d.created_by,
      app.full_name(e.first_name, e.last_name) as by_name,
      d.created_at,
      d.updated_at
    from public.deposit_entries d
    join public.customers c on c.id = d.customer_id
    join public.employees e on e.id = d.created_by
    where customer_filter is null or d.customer_id = customer_filter
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        app.camel_keys(to_jsonb(paged) || jsonb_build_object('created_at', app.iso(paged.created_at), 'updated_at', app.iso(paged.updated_at)))
        order by paged.created_at desc, paged.id desc
      )
      from (
        select f.*
        from filtered f
        order by f.created_at desc, f.id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function api.create_payment(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_payment(body)
$$;

create function api.list_payments(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_payments(query)
$$;

create function api.list_deposits(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_deposits(query)
$$;

revoke all on app.payment_v from public, anon, authenticated;

revoke execute on function
  app.to_payment(app.payment_v),
  app.record_payment(jsonb)
from public, anon, authenticated;

revoke execute on function
  app.create_payment(jsonb),
  app.list_payments(jsonb),
  app.list_deposits(jsonb),
  api.create_payment(jsonb),
  api.list_payments(jsonb),
  api.list_deposits(jsonb)
from public, anon;

grant execute on function
  app.create_payment(jsonb),
  app.list_payments(jsonb),
  app.list_deposits(jsonb),
  api.create_payment(jsonb),
  api.list_payments(jsonb),
  api.list_deposits(jsonb)
to authenticated;

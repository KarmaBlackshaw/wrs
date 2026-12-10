create function app.load_out_trip(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('cashier');
  invalid_field text;
  rider uuid;
  existing_trip_id uuid;
  new_trip_id uuid := gen_random_uuid();
  line record;
begin
  if jsonb_typeof(load_out_trip.body) is distinct from 'object' then
    invalid_field := 'body';
  elsif jsonb_typeof(load_out_trip.body -> 'riderId') is distinct from 'string' or not app.is_uuid(load_out_trip.body ->> 'riderId') then
    invalid_field := 'riderId';
  elsif jsonb_typeof(load_out_trip.body -> 'lines') is distinct from 'array' then
    invalid_field := 'lines';
  elsif jsonb_array_length(load_out_trip.body -> 'lines') = 0 then
    invalid_field := 'lines';
  elsif exists (
    select 1
    from jsonb_array_elements(load_out_trip.body -> 'lines') as e (l)
    where not coalesce(
      jsonb_typeof(e.l) = 'object'
        and jsonb_typeof(e.l -> 'productId') = 'string'
        and app.is_uuid(e.l ->> 'productId')
        and app.is_json_number(e.l -> 'loaded', 1, 9007199254740991, true),
      false
    )
  ) then
    invalid_field := 'lines';
  end if;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  if (select count(distinct (e.l ->> 'productId')::uuid) from jsonb_array_elements(load_out_trip.body -> 'lines') as e (l))
    <> jsonb_array_length(load_out_trip.body -> 'lines') then
    perform app.raise_error(422, 'validation', 'Each product can appear only once.', jsonb_build_object('field', 'lines'));
  end if;

  select e.id into rider
  from public.employees e
  where e.id = (load_out_trip.body ->> 'riderId')::uuid
    and e.active
    and exists (select 1 from public.employee_roles er where er.employee_id = e.id and er.role = 'rider')
  for update of e;

  if rider is null then
    perform app.raise_error(422, 'reference.not_found', 'Rider not found.', jsonb_build_object('field', 'riderId'));
  end if;

  select t.id into existing_trip_id
  from public.trips t
  where t.rider_id = rider and t.status in ('open', 'returning')
  limit 1;

  if existing_trip_id is not null then
    perform app.violation('trip.open_exists', 'This rider already has a trip in progress.', jsonb_build_object('tripId', existing_trip_id));
  end if;

  for line in
    select (e.l ->> 'productId')::uuid as product_id, p.id as found_id, p.name, p.container_type, ct.deliverable
    from jsonb_array_elements(load_out_trip.body -> 'lines') with ordinality as e (l, n)
    left join public.products p on p.id = (e.l ->> 'productId')::uuid and p.active
    left join public.container_types ct on ct.code = p.container_type
    order by e.n
  loop
    if line.found_id is null then
      perform app.raise_error(422, 'reference.not_found', 'Product not found.', jsonb_build_object('field', 'lines', 'productId', line.product_id));
    end if;

    if line.container_type is null or not coalesce(line.deliverable, false) then
      perform app.raise_error(422, 'product.not_deliverable', format('%s can''t go on a trip.', line.name), jsonb_build_object('productId', line.product_id));
    end if;
  end loop;

  insert into public.trips (id, rider_id, created_by, status, loaded_at, created_at)
  values (new_trip_id, rider, actor.id, 'open', app.now(), app.now());

  insert into public.trip_lines (trip_id, product_id, loaded)
  select new_trip_id, (e.l ->> 'productId')::uuid, (e.l ->> 'loaded')::numeric::integer
  from jsonb_array_elements(load_out_trip.body -> 'lines') as e (l);

  for line in
    select p.container_type, (e.l ->> 'loaded')::numeric::integer as qty
    from jsonb_array_elements(load_out_trip.body -> 'lines') with ordinality as e (l, n)
    join public.products p on p.id = (e.l ->> 'productId')::uuid
    order by p.container_type collate "und-x-icu", e.n
  loop
    perform app.draw_full(line.container_type, line.qty, 'rider', rider, 'to_rider', 'trip', new_trip_id);
  end loop;

  return app.get_trip_detail(new_trip_id);
end;
$$;

create function app.end_trip(trip_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  trip public.trips;
begin
  select t.* into trip
  from public.trips t
  where t.id = end_trip.trip_id
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Trip not found.', jsonb_build_object('field', 'tripId'));
  end if;

  if trip.rider_id <> actor.id then
    perform app.raise_error(403, 'trip.not_owner', 'This trip belongs to another rider.');
  end if;

  if trip.status = 'open' then
    update public.trips t
    set status = 'returning', ended_at = app.now()
    where t.id = end_trip.trip_id;
  end if;
end;
$$;

create function app.receive_trip(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('cashier');
  invalid_field text;
  trip public.trips;
  remitted integer;
  session_id uuid;
  line record;
begin
  if jsonb_typeof(receive_trip.body) is distinct from 'object' then
    invalid_field := 'body';
  elsif jsonb_typeof(receive_trip.body -> 'lines') is distinct from 'array' then
    invalid_field := 'lines';
  elsif jsonb_array_length(receive_trip.body -> 'lines') = 0 then
    invalid_field := 'lines';
  elsif exists (
    select 1
    from jsonb_array_elements(receive_trip.body -> 'lines') as e (l)
    where not coalesce(
      jsonb_typeof(e.l) = 'object'
        and jsonb_typeof(e.l -> 'productId') = 'string'
        and app.is_uuid(e.l ->> 'productId')
        and app.is_json_number(e.l -> 'returnedFull', 0, 9007199254740991, true)
        and app.is_json_number(e.l -> 'returnedEmpty', 0, 9007199254740991, true),
      false
    )
  ) then
    invalid_field := 'lines';
  elsif not app.is_json_number(receive_trip.body -> 'cashRemitted', 0, 2147483647, true) then
    invalid_field := 'cashRemitted';
  end if;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  select t.* into trip
  from public.trips t
  where t.id = receive_trip.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Trip not found.');
  end if;

  if trip.status <> 'returning' then
    perform app.violation('trip.not_returning', 'Only a trip the rider has ended can be received.', jsonb_build_object('status', trip.status));
  end if;

  if exists (
    select 1
    from jsonb_array_elements(receive_trip.body -> 'lines') as e (l)
    where not exists (
      select 1
      from public.trip_lines tl
      where tl.trip_id = receive_trip.id and tl.product_id = (e.l ->> 'productId')::uuid
    )
  ) then
    perform app.raise_error(422, 'reference.not_found', 'Product is not on this trip.', jsonb_build_object('field', 'lines'));
  end if;

  remitted := (receive_trip.body ->> 'cashRemitted')::numeric::integer;

  if remitted > 0 then
    session_id := (app.require_open() ->> 'id')::uuid;
  end if;

  update public.trips t
  set status = 'returned', returned_at = app.now(), cash_remitted = remitted, received_by = actor.id, received_drawer_session_id = session_id
  where t.id = receive_trip.id;

  for line in
    select
      (e.l ->> 'productId')::uuid as product_id,
      (e.l ->> 'returnedFull')::numeric::integer as returned_full,
      (e.l ->> 'returnedEmpty')::numeric::integer as returned_empty,
      p.container_type
    from jsonb_array_elements(receive_trip.body -> 'lines') with ordinality as e (l, n)
    join public.products p on p.id = (e.l ->> 'productId')::uuid
    order by e.n
  loop
    update public.trip_lines tl
    set returned_full = line.returned_full, returned_empty = line.returned_empty
    where tl.trip_id = receive_trip.id and tl.product_id = line.product_id;

    if line.container_type is not null and line.returned_full > 0 then
      perform app.move(line.container_type, line.returned_full, true, 'rider', trip.rider_id, 'station', null, 'returned', 'trip', receive_trip.id);
    end if;

    if line.container_type is not null and line.returned_empty > 0 then
      perform app.move(line.container_type, line.returned_empty, false, 'rider', trip.rider_id, 'station', null, 'returned', 'trip', receive_trip.id);
    end if;
  end loop;

  return app.get_trip_detail(receive_trip.id);
end;
$$;

create function app.reconcile_trip(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('cashier', 'owner');
  trip public.trips;
begin
  select t.* into trip
  from public.trips t
  where t.id = reconcile_trip.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Trip not found.');
  end if;

  if trip.status <> 'returned' then
    perform app.violation('trip.not_returned', 'Only a received trip can be reconciled.', jsonb_build_object('status', trip.status));
  end if;

  update public.trips t
  set status = 'reconciled', reconciled_by = actor.id, reconciled_at = app.now()
  where t.id = reconcile_trip.id;

  return app.get_trip_detail(reconcile_trip.id);
end;
$$;

create function app.record_delivery(input jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  invalid_field text;
  trip public.trips;
  customer public.customers;
  duplicate_id uuid;
  current_price integer;
  total_amount numeric;
  borrowed jsonb;
  has_borrowed boolean;
  due integer;
  collected numeric;
  new_delivery_id uuid;
  delivery jsonb;
  line record;
begin
  perform app.actor();

  if jsonb_typeof(record_delivery.input) is distinct from 'object' then
    invalid_field := 'body';
  elsif jsonb_typeof(record_delivery.input -> 'id') is distinct from 'string' or not app.is_uuid(record_delivery.input ->> 'id') then
    invalid_field := 'id';
  elsif jsonb_typeof(record_delivery.input -> 'tripId') is distinct from 'string' or not app.is_uuid(record_delivery.input ->> 'tripId') then
    invalid_field := 'tripId';
  elsif jsonb_typeof(record_delivery.input -> 'customerId') is distinct from 'string' or not app.is_uuid(record_delivery.input ->> 'customerId') then
    invalid_field := 'customerId';
  elsif jsonb_typeof(record_delivery.input -> 'lines') is distinct from 'array' then
    invalid_field := 'lines';
  elsif jsonb_array_length(record_delivery.input -> 'lines') = 0 then
    invalid_field := 'lines';
  elsif exists (
    select 1
    from jsonb_array_elements(record_delivery.input -> 'lines') as e (l)
    where not coalesce(
      jsonb_typeof(e.l) = 'object'
        and jsonb_typeof(e.l -> 'productId') = 'string'
        and app.is_uuid(e.l ->> 'productId')
        and app.is_json_number(e.l -> 'qty', 1, 9007199254740991, true)
        and app.is_json_number(e.l -> 'emptiesCollected', 0, 9007199254740991, true)
        and app.is_json_number(e.l -> 'unitPrice', 0, 2147483647, true),
      false
    )
  ) then
    invalid_field := 'lines';
  elsif jsonb_typeof(record_delivery.input -> 'paymentType') is distinct from 'string'
    or not (record_delivery.input ->> 'paymentType') = any (enum_range(null::public.payment_type)::text[]) then
    invalid_field := 'paymentType';
  elsif record_delivery.input ? 'deposit' then
    if jsonb_typeof(record_delivery.input -> 'deposit') is distinct from 'object'
      or jsonb_typeof(record_delivery.input #> '{deposit,method}') is distinct from 'string'
      or not (record_delivery.input #>> '{deposit,method}') = any (enum_range(null::public.payment_method)::text[])
      or jsonb_typeof(record_delivery.input #> '{deposit,lines}') is distinct from 'array' then
      invalid_field := 'deposit';
    elsif jsonb_array_length(record_delivery.input #> '{deposit,lines}') = 0 then
      invalid_field := 'deposit';
    elsif exists (
      select 1
      from jsonb_array_elements(record_delivery.input #> '{deposit,lines}') as e (l)
      where not coalesce(
        jsonb_typeof(e.l) = 'object'
          and jsonb_typeof(e.l -> 'containerType') = 'string'
          and e.l ->> 'containerType' = any (array['round', 'slim'])
          and app.is_json_number(e.l -> 'qty', 1, 9007199254740991, true)
          and app.is_json_number(e.l -> 'amount', 0, 2147483647, true),
        false
      )
    ) then
      invalid_field := 'deposit';
    end if;
  end if;

  if invalid_field is not null then
    raise exception using errcode = '22023', message = 'Some fields are invalid.', detail = jsonb_build_object('field', invalid_field)::text;
  end if;

  trip := app.lock_open_trip((record_delivery.input ->> 'tripId')::uuid);

  select c.* into customer
  from public.customers c
  where c.id = (record_delivery.input ->> 'customerId')::uuid
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
  end if;

  if (select count(distinct (e.l ->> 'productId')::uuid) from jsonb_array_elements(record_delivery.input -> 'lines') as e (l))
    <> jsonb_array_length(record_delivery.input -> 'lines') then
    perform app.raise_error(422, 'validation', 'Each product can appear only once in a delivery.', jsonb_build_object('field', 'lines'));
  end if;

  for line in
    select (e.l ->> 'productId')::uuid as product_id, p.id as found_id, p.name, p.container_type, ct.deliverable
    from jsonb_array_elements(record_delivery.input -> 'lines') with ordinality as e (l, n)
    left join public.products p on p.id = (e.l ->> 'productId')::uuid
    left join public.container_types ct on ct.code = p.container_type
    order by e.n
  loop
    if line.found_id is null then
      perform app.raise_error(422, 'reference.not_found', 'Product not found.', jsonb_build_object('field', 'productId', 'productId', line.product_id));
    end if;

    if line.container_type is null or not coalesce(line.deliverable, false) then
      perform app.raise_error(422, 'product.not_deliverable', format('%s can''t be delivered.', line.name), jsonb_build_object('productId', line.found_id));
    end if;
  end loop;

  select d.id into duplicate_id
  from public.deliveries d
  where d.trip_id = trip.id and d.customer_id = customer.id and d.voided_at is null
  limit 1;

  if duplicate_id is not null then
    perform app.violation('delivery.duplicate', 'This customer already has a delivery on this trip.', jsonb_build_object('deliveryId', duplicate_id));
  end if;

  for line in
    select
      p.id as product_id,
      p.name as product_name,
      (e.l ->> 'qty')::numeric as qty,
      (e.l ->> 'unitPrice')::numeric::integer as unit_price,
      coalesce(r.remaining, 0) as remaining
    from jsonb_array_elements(record_delivery.input -> 'lines') with ordinality as e (l, n)
    join public.products p on p.id = (e.l ->> 'productId')::uuid
    left join (
      select tl.product_id, tl.loaded - coalesce(x.delivered, 0) as remaining
      from public.trip_lines tl
      left join app.delivered_by_product(trip.id) x on x.product_id = tl.product_id
      where tl.trip_id = trip.id
    ) r on r.product_id = p.id
    order by e.n
  loop
    if line.qty > line.remaining then
      perform app.violation(
        'trip.over_remaining',
        format('Only %s %s left on this trip.', line.remaining, line.product_name),
        jsonb_build_object('productId', line.product_id, 'qty', line.qty, 'remaining', line.remaining)
      );
    end if;

    current_price := app.price_at(line.product_id, app.now());

    if current_price is distinct from line.unit_price then
      perform app.violation(
        'price.changed',
        format('The price of %s has changed.', line.product_name),
        jsonb_build_object('productId', line.product_id, 'unitPrice', line.unit_price, 'price', current_price)
      );
    end if;
  end loop;

  select
    sum((e.l ->> 'qty')::numeric * (e.l ->> 'unitPrice')::numeric),
    jsonb_agg(jsonb_build_object('containerType', p.container_type, 'qty', (e.l ->> 'qty')::numeric - (e.l ->> 'emptiesCollected')::numeric) order by e.n),
    bool_or((e.l ->> 'qty')::numeric - (e.l ->> 'emptiesCollected')::numeric > 0)
  into total_amount, borrowed, has_borrowed
  from jsonb_array_elements(record_delivery.input -> 'lines') with ordinality as e (l, n)
  join public.products p on p.id = (e.l ->> 'productId')::uuid;

  if record_delivery.input ->> 'paymentType' = 'credit' then
    perform app.assert_credit(customer.id, total_amount::integer);
  end if;

  due := app.deposit_due(customer.id, borrowed);

  select coalesce(sum((e.l ->> 'amount')::numeric), 0) into collected
  from jsonb_array_elements(record_delivery.input #> '{deposit,lines}') as e (l);

  if has_borrowed and collected < due then
    perform app.violation('deposit.required', 'Collect the container deposit first.', jsonb_build_object('depositDue', due, 'collected', collected));
  end if;

  new_delivery_id := (record_delivery.input ->> 'id')::uuid;

  insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at)
  values (new_delivery_id, trip.id, customer.id, total_amount::integer, (record_delivery.input ->> 'paymentType')::public.payment_type, app.now());

  insert into public.delivery_lines (delivery_id, product_id, qty, unit_price, empties_collected)
  select
    new_delivery_id,
    (e.l ->> 'productId')::uuid,
    (e.l ->> 'qty')::numeric::integer,
    (e.l ->> 'unitPrice')::numeric::integer,
    (e.l ->> 'emptiesCollected')::numeric::integer
  from jsonb_array_elements(record_delivery.input -> 'lines') as e (l);

  for line in
    select
      p.id as product_id,
      p.container_type,
      (e.l ->> 'qty')::numeric::integer as qty,
      (e.l ->> 'emptiesCollected')::numeric::integer as empties_collected
    from jsonb_array_elements(record_delivery.input -> 'lines') with ordinality as e (l, n)
    join public.products p on p.id = (e.l ->> 'productId')::uuid
    order by e.n
  loop
    perform app.move(line.container_type, line.qty, true, 'rider', trip.rider_id, 'customer', customer.id, 'to_customer', 'delivery', new_delivery_id);

    if line.empties_collected > 0 then
      perform app.move(line.container_type, line.empties_collected, false, 'customer', customer.id, 'rider', trip.rider_id, 'collected', 'delivery', new_delivery_id);
    end if;

    perform app.deduct_usage(line.product_id, line.qty, 'delivery', new_delivery_id);
  end loop;

  if record_delivery.input ? 'deposit' then
    perform app.record_deposit(
      customer.id,
      'collected',
      (record_delivery.input #>> '{deposit,method}')::public.payment_method,
      trip.id,
      null,
      'delivery',
      new_delivery_id,
      record_delivery.input #> '{deposit,lines}'
    );
  end if;

  if customer.rider_id is null then
    update public.customers c
    set rider_id = trip.rider_id
    where c.id = customer.id;

    perform app.record_ownership(customer.id, 'claimed_by_delivery', trip.rider_id);
  end if;

  select app.with_lines(jsonb_build_array(app.delivery_json(v))) -> 0 into delivery
  from app.delivery_v v
  where v.id = new_delivery_id;

  if delivery is null then
    perform app.raise_error(404, 'not_found', 'Delivery not found.');
  end if;

  return delivery;
end;
$$;

create function api.load_out_trip(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.load_out_trip(body)
$$;

create function api.receive_trip(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.receive_trip(id, body)
$$;

create function api.reconcile_trip(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.reconcile_trip(id)
$$;

revoke execute on function
  app.end_trip(uuid),
  app.record_delivery(jsonb)
from public, anon, authenticated;

revoke execute on function
  app.load_out_trip(jsonb),
  app.receive_trip(uuid, jsonb),
  app.reconcile_trip(uuid),
  api.load_out_trip(jsonb),
  api.receive_trip(uuid, jsonb),
  api.reconcile_trip(uuid)
from public, anon;

grant execute on function
  app.load_out_trip(jsonb),
  app.receive_trip(uuid, jsonb),
  app.reconcile_trip(uuid),
  api.load_out_trip(jsonb),
  api.receive_trip(uuid, jsonb),
  api.reconcile_trip(uuid)
to authenticated;

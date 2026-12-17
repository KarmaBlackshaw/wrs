create or replace function seed.hook_trips_apply(p_kind text, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  op jsonb := jsonb_build_object(
    'opId', seed.next_id(seed.id_group('clientOp')),
    'occurredAt', app.iso(app.now()),
    'kind', p_kind,
    'payload', p_payload
  );
  result jsonb;
begin
  result := app.apply_op(op, app.now());

  if result ->> 'status' <> 'applied' then
    raise exception '% on % was not applied: %', p_kind, app.manila_date(app.now()), result ->> 'codes';
  end if;
end;
$$;

create or replace function seed.hook_trips_deliver(p_at timestamptz, p_trip_id uuid, p_customer_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  trip_rider_id uuid;
  customer jsonb;
  qty int;
  unit_price int;
  amount bigint;
  empties_collected int;
  borrowed int;
  can_credit boolean;
  payment_type text;
  due int := 0;
  payload jsonb;
begin
  select t.rider_id into trip_rider_id
  from public.trips t
  where t.id = p_trip_id;

  perform seed.act(trip_rider_id, 'rider', p_at);

  customer := app.get_customer(p_customer_id);
  qty := seed.between(1, 1, 3);
  unit_price := coalesce(app.price_for(seed.id(4, 1), p_customer_id, qty, app.now()), 0);
  amount := qty * unit_price;
  empties_collected := least(coalesce((customer -> 'heldByType' ->> 'round')::int, 0), qty);
  borrowed := qty - empties_collected;
  can_credit := (customer ->> 'creditEnabled')::boolean
    and customer ->> 'creditLimit' is not null
    and (customer ->> 'creditBalance')::bigint + amount <= (customer ->> 'creditLimit')::bigint;

  if can_credit then
    if seed.rand(1) < 0.35 then
      payment_type := 'credit';
    end if;
  end if;

  if payment_type is null then
    payment_type := seed.pick(1, array['cash', 'cash', 'cash', 'e_wallet']);
  end if;

  if borrowed > 0 then
    due := app.deposit_due(p_customer_id, jsonb_build_array(jsonb_build_object('containerType', 'round', 'qty', borrowed)));
  end if;

  payload := jsonb_build_object(
    'id', seed.next_id(seed.id_group('delivery')),
    'tripId', p_trip_id,
    'customerId', p_customer_id,
    'lines', jsonb_build_array(jsonb_build_object(
      'productId', seed.id(4, 1),
      'qty', qty,
      'emptiesCollected', empties_collected,
      'unitPrice', unit_price
    )),
    'paymentType', payment_type
  );

  if due > 0 then
    payload := payload || jsonb_build_object('deposit', jsonb_build_object(
      'method', 'cash',
      'lines', jsonb_build_array(jsonb_build_object('containerType', 'round', 'qty', borrowed, 'amount', due))
    ));
  end if;

  perform seed.hook_trips_apply('delivery.create', payload);

  if payment_type <> 'credit' and (customer ->> 'creditBalance')::bigint > 0 then
    if seed.rand(1) < 0.3 then
      perform seed.hook_trips_apply('payment.create', jsonb_build_object(
        'id', seed.next_id(seed.id_group('payment')),
        'customerId', p_customer_id,
        'amount', (customer ->> 'creditBalance')::bigint,
        'method', 'cash',
        'tripId', p_trip_id
      ));
    end if;
  end if;
end;
$$;

create or replace function seed.hook_trips_run(p_day date, p_options jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  trip_rider uuid := (p_options ->> 'riderId')::uuid;
  slot int := (p_options ->> 'slot')::int;
  trip_status text := p_options ->> 'status';
  customer record;
  first_customer_id uuid;
  stop_chance numeric;
  stops uuid[] := '{}';
  loaded int;
  trip_id uuid;
  detail jsonb;
begin
  for customer in
    select c.id, c.rider_id
    from public.customers c
    where (c.rider_id = trip_rider or c.rider_id is null) and seed.in_scope(c.id)
    order by c.id
  loop
    if first_customer_id is null then
      first_customer_id := customer.id;
    end if;

    stop_chance := case when customer.rider_id = trip_rider then 0.7 else 0.08 end;

    if seed.rand(1) < stop_chance then
      stops := stops || customer.id;
    end if;
  end loop;

  if cardinality(stops) = 0 and first_customer_id is not null then
    stops := array[first_customer_id];
  end if;

  loaded := cardinality(stops) * 3 + seed.between(1, 0, 2);

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, seed.clock(7 * 60 + 30 + slot * 15)));
  trip_id := (app.load_out_trip(jsonb_build_object(
    'riderId', trip_rider,
    'lines', jsonb_build_array(jsonb_build_object('productId', seed.id(4, 1), 'loaded', loaded))
  )) ->> 'id')::uuid;

  for i in 1..cardinality(stops) loop
    perform seed.hook_trips_deliver(seed.at(p_day, seed.clock(9 * 60 + slot * 10 + (i - 1) * 40)), trip_id, stops[i]);
  end loop;

  if trip_status = 'open' then
    return;
  end if;

  perform seed.act(trip_rider, 'rider', seed.at(p_day, seed.clock(15 * 60 + 30 + slot * 15)));
  perform seed.hook_trips_apply('trip.end', jsonb_build_object('tripId', trip_id));

  if trip_status = 'returning' then
    return;
  end if;

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, seed.clock(16 * 60 + slot * 15)));
  detail := app.get_trip_detail(trip_id);

  perform app.receive_trip(trip_id, jsonb_build_object(
    'lines', (
      select jsonb_agg(
        jsonb_build_object('productId', l.value -> 'productId', 'returnedFull', l.value -> 'expectedFull', 'returnedEmpty', l.value -> 'emptiesCollected')
        order by l.n
      )
      from jsonb_array_elements(detail -> 'lines') with ordinality as l (value, n)
    ),
    'cashRemitted', detail -> 'expectedCash'
  ));

  if trip_status = 'reconciled' then
    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_day, seed.clock(17 * 60 + 30 + slot * 10)));
    perform app.reconcile_trip(trip_id);
  end if;
end;
$$;

create or replace function seed.hook_trips_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  riders uuid[] := array[seed.scoped_id(1, 3), seed.scoped_id(1, 4)];
  today_statuses text[] := array['open', 'returning', 'returned'];
begin
  if extract(dow from p_day) = 0 and not p_is_today then
    return;
  end if;

  if p_is_today then
    riders := riders || seed.scoped_id(1, 7);
  elsif seed.rand(1) < 0.5 then
    riders := riders || seed.scoped_id(1, 7);
  end if;

  for slot in 0..cardinality(riders) - 1 loop
    perform seed.hook_trips_run(p_day, jsonb_build_object(
      'riderId', riders[slot + 1],
      'slot', slot,
      'status', case when p_is_today then coalesce(today_statuses[slot + 1], 'reconciled') else 'reconciled' end
    ));
  end loop;
end;
$$;

revoke all on function
  seed.hook_trips_apply(text, jsonb),
  seed.hook_trips_deliver(timestamptz, uuid, uuid),
  seed.hook_trips_run(date, jsonb),
  seed.hook_trips_day(date, boolean, uuid)
from public, anon, authenticated;

select seed.register_hook(1, 'trips', 'seed.hook_trips_day(date, boolean, uuid)');

create or replace function seed.hook_sync_conflict_push(p_kind text, p_payload jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  result jsonb := app.apply_op(
    jsonb_build_object(
      'opId', seed.next_id(seed.id_group('clientOp')),
      'occurredAt', app.iso(app.now()),
      'kind', p_kind,
      'payload', p_payload
    ),
    app.now()
  );
begin
  if result ->> 'conflictId' is null then
    raise exception '% was applied without a conflict', p_kind;
  end if;

  return (result ->> 'conflictId')::uuid;
end;
$$;

create or replace function seed.hook_sync_conflict_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  rider uuid := seed.scoped_id(1, 3);
  open_trip_id uuid;
  customer_ids uuid[];
  undelivered_id uuid;
  other_id uuid;
  customer jsonb;
  conflict_id uuid;
  unit_price int;
  qty int;
  empties_collected int;
  borrowed int;
  due int := 0;
  payload jsonb;
begin
  select t.id into open_trip_id
  from public.trips t
  where t.rider_id = rider and t.status = 'open'
  limit 1;

  if open_trip_id is null then
    raise exception 'The sync conflict seed needs rider1''s open trip today';
  end if;

  customer_ids := array(
    select c.id
    from public.customers c
    left join public.deliveries d on d.customer_id = c.id and d.trip_id = open_trip_id
    where (c.rider_id = rider or c.rider_id is null) and c.status = 'active' and seed.in_scope(c.id)
    order by d.id is not null, c.credit_enabled desc, c.id
  );

  undelivered_id := customer_ids[1];
  other_id := customer_ids[2];

  if undelivered_id is null or other_id is null then
    raise exception 'The sync conflict seed needs two of rider1''s customers';
  end if;

  perform seed.act(rider, 'rider', seed.at(p_today, '11:00'));
  customer := app.get_customer(other_id);
  conflict_id := seed.hook_sync_conflict_push('payment.create', jsonb_build_object(
    'id', seed.next_id(seed.id_group('payment')),
    'customerId', other_id,
    'amount', (customer ->> 'creditBalance')::bigint + 10000,
    'method', 'cash',
    'tripId', open_trip_id
  ));

  perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_today, '11:30'));
  perform app.accept_sync_conflict(conflict_id);

  perform seed.act(rider, 'rider', seed.at(p_today, '13:00'));
  customer := app.get_customer(undelivered_id);
  unit_price := coalesce(app.price_at(seed.id(4, 1), app.now()), 0);
  qty := case
    when (customer ->> 'creditEnabled')::boolean then greatest(
      1,
      floor((coalesce((customer ->> 'creditLimit')::bigint, 0) - (customer ->> 'creditBalance')::bigint)::numeric / unit_price)::int + 1
    )
    else 2
  end;
  empties_collected := least(coalesce((customer -> 'heldByType' ->> 'round')::int, 0), qty);
  borrowed := qty - empties_collected;

  if borrowed > 0 then
    due := app.deposit_due(undelivered_id, jsonb_build_array(jsonb_build_object('containerType', 'round', 'qty', borrowed)));
  end if;

  payload := jsonb_build_object(
    'id', seed.next_id(seed.id_group('delivery')),
    'tripId', open_trip_id,
    'customerId', undelivered_id,
    'lines', jsonb_build_array(jsonb_build_object(
      'productId', seed.id(4, 1),
      'qty', qty,
      'emptiesCollected', empties_collected,
      'unitPrice', unit_price
    )),
    'paymentType', 'credit'
  );

  if due > 0 then
    payload := payload || jsonb_build_object('deposit', jsonb_build_object(
      'method', 'cash',
      'lines', jsonb_build_array(jsonb_build_object('containerType', 'round', 'qty', borrowed, 'amount', due))
    ));
  end if;

  perform seed.hook_sync_conflict_push('delivery.create', payload);
end;
$$;

revoke all on function
  seed.hook_sync_conflict_push(text, jsonb),
  seed.hook_sync_conflict_after(date[], date)
from public, anon, authenticated;

select seed.register_hook(14, 'sync_conflict', null, 'seed.hook_sync_conflict_after(date[], date)');

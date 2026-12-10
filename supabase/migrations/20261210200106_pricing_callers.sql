create or replace function app.prepare_sale(input jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  product record;
  line_qty integer;
  line_borrowed integer;
  line_returned integer;
  unit_price integer;
  checked jsonb := '[]'::jsonb;
  lines jsonb := '[]'::jsonb;
  customer_id uuid := (input ->> 'customerId')::uuid;
  customer jsonb;
  amount bigint;
  container_type record;
  on_file bigint;
  required bigint;
  line_deposit bigint;
  deposit_lines jsonb := '[]'::jsonb;
  due bigint;
  deposit jsonb := input -> 'deposit';
  collected bigint;
begin
  if (
    select count(distinct l.value ->> 'productId') <> count(*)
    from jsonb_array_elements(input -> 'lines') as l
  ) then
    perform app.raise_error(422, 'validation', 'Each product can appear only once in a sale.', jsonb_build_object('field', 'lines'));
  end if;

  for item in
    select e.value as body
    from jsonb_array_elements(input -> 'lines') with ordinality as e (value, position)
    order by e.position
  loop
    select p.id, p.name, p.container_type into product
    from public.products p
    where p.id = (item.body ->> 'productId')::uuid and p.active;

    if not found then
      perform app.raise_error(422, 'reference.not_found', 'Product not found.', jsonb_build_object('field', 'productId', 'productId', item.body -> 'productId'));
    end if;

    line_qty := (item.body ->> 'qty')::numeric::integer;
    line_borrowed := (item.body ->> 'borrowed')::numeric::integer;
    line_returned := (item.body ->> 'returned')::numeric::integer;

    if product.container_type is null and line_borrowed + line_returned > 0 then
      perform app.raise_error(422, 'validation', format('%s has no container to lend or return.', product.name), jsonb_build_object('field', 'lines'));
    end if;

    if line_borrowed > line_qty or line_returned < 0 then
      perform app.raise_error(422, 'validation', format('Borrowed %s containers can''t exceed the quantity sold.', product.name), jsonb_build_object('field', 'lines'));
    end if;

    checked := checked || jsonb_build_array(jsonb_build_object(
      'productId', product.id,
      'productName', product.name,
      'qty', line_qty,
      'borrowed', line_borrowed,
      'returned', line_returned,
      'containerType', product.container_type
    ));
  end loop;

  for item in
    select e.value as body
    from jsonb_array_elements(checked) with ordinality as e (value, position)
    order by e.position
  loop
    unit_price := app.price_for((item.body ->> 'productId')::uuid, customer_id, (item.body ->> 'qty')::integer, app.now());

    if unit_price is null then
      perform app.raise_error(
        422,
        'reference.not_found',
        format('%s has no price yet.', item.body ->> 'productName'),
        jsonb_build_object('field', 'productId', 'productId', item.body -> 'productId')
      );
    end if;

    lines := lines || jsonb_build_array(item.body || jsonb_build_object(
      'unitPrice', unit_price,
      'lineTotal', (item.body ->> 'qty')::bigint * unit_price
    ));
  end loop;

  if customer_id is not null then
    perform 1 from public.customers c where c.id = customer_id for update;

    if not found then
      perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
    end if;
  elsif input ->> 'paymentType' = 'credit'
    or jsonb_typeof(deposit) = 'object'
    or exists (
      select 1
      from jsonb_array_elements(lines) as l
      where (l.value ->> 'borrowed')::integer + (l.value ->> 'returned')::integer > 0
    ) then
    perform app.raise_error(422, 'validation', 'Pick a customer for a credit sale, a deposit or containers.', jsonb_build_object('field', 'customerId'));
  end if;

  select coalesce(sum((l.value ->> 'lineTotal')::bigint), 0) into amount
  from jsonb_array_elements(lines) as l;

  if customer_id is not null and input ->> 'paymentType' = 'credit' then
    perform app.assert_credit(customer_id, amount::integer);
  end if;

  if customer_id is not null then
    customer := app.get_customer(customer_id);
    on_file := (customer ->> 'depositOnFile')::bigint;

    for container_type in
      select ct.code, ct.deposit_amount
      from public.container_types ct
      order by ct.code collate "und-x-icu"
    loop
      select case
          when (customer ->> 'depositWaived')::boolean then 0
          else greatest(0, coalesce((customer -> 'heldByType' ->> container_type.code)::bigint, 0) + coalesce(sum((l.value ->> 'borrowed')::bigint - (l.value ->> 'returned')::bigint), 0))
            * container_type.deposit_amount
        end
      into required
      from jsonb_array_elements(lines) as l
      where l.value ->> 'containerType' = container_type.code;

      line_deposit := greatest(0, required - on_file);
      on_file := greatest(0, on_file - required);

      if line_deposit > 0 then
        deposit_lines := deposit_lines || jsonb_build_array(jsonb_build_object(
          'containerType', container_type.code,
          'qty', ceil(line_deposit::numeric / container_type.deposit_amount)::integer,
          'amount', line_deposit
        ));
      end if;
    end loop;
  end if;

  select coalesce(sum((l.value ->> 'amount')::bigint), 0) into due
  from jsonb_array_elements(deposit_lines) as l;

  if input ->> 'depositMethod' is not null and jsonb_array_length(deposit_lines) > 0 then
    deposit := jsonb_build_object('method', input ->> 'depositMethod', 'lines', deposit_lines);
  end if;

  select coalesce(sum((l.value ->> 'amount')::bigint), 0) into collected
  from jsonb_array_elements(case when jsonb_typeof(deposit -> 'lines') = 'array' then deposit -> 'lines' else '[]'::jsonb end) as l;

  if exists (select 1 from jsonb_array_elements(lines) as l where (l.value ->> 'borrowed')::integer > 0) and collected < due then
    perform app.violation('deposit.required', 'Collect the container deposit first.', jsonb_build_object('depositDue', due, 'collected', collected));
  end if;

  return jsonb_build_object('customerId', customer_id, 'lines', lines, 'amount', amount, 'depositDue', due, 'depositLines', deposit_lines);
end;
$$;

create or replace function app.get_trip_detail(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  trip app.trip_v;
  has_shortage boolean;
  lines jsonb;
  deliveries jsonb;
begin
  select v.* into trip
  from app.trip_v v
  where v.id = get_trip_detail.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Trip not found.');
  end if;

  if actor.active_role = 'rider' and trip.rider_id <> actor.id then
    perform app.raise_error(403, 'trip.not_owner', 'This trip belongs to another rider.');
  end if;

  has_shortage := exists (
    select 1
    from public.shortages s
    where s.source = 'trip' and s.ref_id = trip.id and s.dismissed_at is null
  );

  select coalesce(jsonb_agg(
    app.camel_keys(jsonb_build_object(
      'product_id', tl.product_id,
      'product_name', p.name,
      'unit_price', coalesce(app.price_for(tl.product_id, null, 1, app.now()), 0),
      'loaded', tl.loaded,
      'delivered', coalesce(x.delivered, 0),
      'remaining', tl.loaded - coalesce(x.delivered, 0),
      'expected_full', greatest(0, tl.loaded - coalesce(x.delivered, 0)),
      'returned_full', tl.returned_full,
      'empties_collected', coalesce(x.empties_collected, 0),
      'returned_empty', tl.returned_empty,
      'variance_full', tl.returned_full - greatest(0, tl.loaded - coalesce(x.delivered, 0)),
      'variance_empty', tl.returned_empty - coalesce(x.empties_collected, 0)
    ))
    order by p.name collate "und-x-icu", tl.product_id
  ), '[]'::jsonb) into lines
  from public.trip_lines tl
  join public.products p on p.id = tl.product_id
  left join app.delivered_by_product(trip.id) x on x.product_id = tl.product_id
  where tl.trip_id = trip.id;

  select app.with_lines(jsonb_agg(app.delivery_json(v) order by v.created_at, v.id)) into deliveries
  from app.delivery_v v
  where v.trip_id = trip.id;

  return app.trip_json(trip) || jsonb_build_object('hasShortage', has_shortage, 'lines', lines, 'deliveries', deliveries);
end;
$$;

create or replace function app.record_delivery(input jsonb)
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

    current_price := app.price_for(line.product_id, customer.id, line.qty::integer, app.now());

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

create or replace function app.pull_snapshot(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('rider');
  cursor_text text := nullif(query ->> 'cursor', '');
  since timestamptz;
  is_limit_changed boolean := false;
  current_trip_id uuid;
  customers jsonb;
begin
  if cursor_text is not null and not app.is_iso_datetime(cursor_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'cursor'));
  end if;

  since := cursor_text::timestamptz;

  if since is not null then
    is_limit_changed := exists (
      select 1
      from public.settings s
      where s.key = 'customer.creditLimit' and s.effective_from > since and s.effective_from <= now()
    );
  end if;

  select t.id into current_trip_id
  from public.trips t
  where t.rider_id = actor.id and t.status in ('open', 'returning')
  order by t.loaded_at desc, t.id desc
  limit 1;

  select coalesce(jsonb_agg(app.to_customer(v) order by v.created_at desc, v.id desc), '[]'::jsonb) into customers
  from app.customer_v v
  where since is null
    or is_limit_changed
    or v.id in (
      select c.id from public.customers c where c.updated_at > since
      union all
      select d.customer_id from public.deliveries d where d.updated_at > since
      union all
      select w.customer_id from public.walk_in_sales w where w.updated_at > since and w.customer_id is not null
      union all
      select p.customer_id from public.payments p where p.updated_at > since
      union all
      select de.customer_id from public.deposit_entries de where de.updated_at > since
      union all
      select m.customer_id from public.container_movements m where m.updated_at > since and m.customer_id is not null
      union all
      select o.customer_id from public.customer_ownerships o where o.updated_at > since
      union all
      select ca.customer_id
      from public.coverage_assignments ca
      join public.absences a on a.id = ca.absence_id
      where a.updated_at > since
    );

  return jsonb_build_object(
    'cursor', app.iso(now() - interval '30 seconds'),
    'trip', case when current_trip_id is not null then app.get_trip_detail(current_trip_id) end,
    'customers', customers,
    'products', app.list_products('{}'),
    'containerTypes', app.list_container_types(),
    'pricing', app.pricing_snapshot()
  );
end;
$$;


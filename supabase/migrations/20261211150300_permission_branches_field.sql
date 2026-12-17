create or replace function app.assert_eligible_riders(rider_ids uuid[])
returns table (id uuid, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  missing uuid;
begin
  select r.rider_id into missing
  from unnest(assert_eligible_riders.rider_ids) with ordinality as r (rider_id, n)
  where not exists (
    select 1
    from public.employees e
    where e.id = r.rider_id and e.active and app.employee_has_permission(e.id, 'trips.drive')
  )
  order by r.n
  limit 1;

  if missing is not null then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The selected rider can''t take customers.',
      jsonb_build_object('field', 'riderId', 'riderId', missing)
    );
  end if;

  return query
  select e.id, app.full_name(e.first_name, e.last_name)
  from unnest(assert_eligible_riders.rider_ids) with ordinality as r (rider_id, n)
  join public.employees e on e.id = r.rider_id
  order by r.n;
end;
$$;

create or replace function app.covering_riders(employee_id uuid, first_day date, last_day date)
returns table (seq integer, id uuid, name text)
language sql
stable
set search_path = ''
as $$
  select
    (row_number() over (order by e.last_name collate "und-x-icu", e.first_name collate "und-x-icu", e.id))::integer,
    e.id,
    app.full_name(e.first_name, e.last_name)
  from public.employees e
  where e.active
    and app.employee_has_permission(e.id, 'trips.drive')
    and e.id <> covering_riders.employee_id
    and not exists (
      select 1
      from public.absences a
      where a.employee_id = e.id
        and a."from" <= covering_riders.last_day
        and a."to" >= covering_riders.first_day
    )
    and (app.plan_in_effect(e.id, covering_riders.first_day)).rest_weekday
      is distinct from extract(dow from covering_riders.first_day)::smallint
  order by 1
$$;

create or replace function app.create_customer(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  is_record_mode boolean := current_setting('wrs.mode', true) is not distinct from 'record';
  actor app.actor;
  is_owner_path boolean;
  input record;
  existing_id uuid;
  matches jsonb;
  assigned_rider_id uuid;
  new_customer_id uuid;
begin
  if is_record_mode then
    actor := app.require_permission('trips.drive');
  else
    actor := app.require_permission('sales.customers_manage', 'sales.counter');

    if actor.workspace = 'rider' then
      perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
    end if;
  end if;

  is_owner_path := not is_record_mode and actor.workspace = 'owner' and app.has_permission('sales.customers_manage');

  select * into input from app.customer_input(body, false);

  select c.id into existing_id
  from public.customers c
  where c.phone = input.phone;

  if existing_id is not null then
    perform app.violation('customer.duplicate_phone', 'A customer with this phone number already exists.', jsonb_build_object('customerId', existing_id));

    return app.get_customer(existing_id);
  end if;

  if not is_record_mode and not input.is_duplicate_name_allowed then
    select jsonb_agg(
      app.camel_keys(jsonb_build_object('id', c.id, 'first_name', c.first_name, 'last_name', c.last_name, 'phone', c.phone, 'address', c.address))
      order by c.created_at, c.id
    ) into matches
    from public.customers c
    where lower(c.first_name) = lower(input.first_name) and lower(c.last_name) = lower(input.last_name);

    if matches is not null then
      perform app.raise_error(
        409,
        'customer.duplicate_name',
        format('A customer named %s %s already exists.', input.first_name, input.last_name),
        jsonb_build_object('matches', matches)
      );
    end if;
  end if;

  if is_record_mode and input.delivery_interval_days is null then
    perform app.violation('customer.interval_required', 'Set a delivery interval for this customer.');
  end if;

  assigned_rider_id := case when is_record_mode then actor.id when is_owner_path then input.rider_id end;

  if assigned_rider_id is not null and is_owner_path then
    perform app.assert_eligible_riders(array[assigned_rider_id]);
  end if;

  insert into public.customers (id, first_name, last_name, phone, address, rider_id, delivery_interval_days, status)
  values (
    coalesce(input.id, gen_random_uuid()),
    input.first_name,
    input.last_name,
    input.phone,
    input.address,
    assigned_rider_id,
    input.delivery_interval_days,
    (case when is_owner_path then 'active' else 'pending' end)::public.customer_status
  )
  returning customers.id into new_customer_id;

  perform app.record_ownership(new_customer_id, 'created', assigned_rider_id);

  return app.get_customer(new_customer_id);
end;
$$;

create or replace function app.release_customer(id uuid, body jsonb, applied_at timestamptz default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  business_now text := current_setting('wrs.now', true);
  customer jsonb;
  ownership_event public.customer_ownership_event;
begin
  if current_setting('wrs.mode', true) is not distinct from 'record' then
    perform app.require_permission('trips.drive');
  else
    perform app.require_permission('sales.customers_manage');
  end if;

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if body -> 'confirmEarly' is not null and jsonb_typeof(body -> 'confirmEarly') <> 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'confirmEarly'));
  end if;

  perform app.lock_customer(release_customer.id);

  customer := app.get_customer(release_customer.id);

  if customer ->> 'riderId' is null then
    return customer;
  end if;

  ownership_event := app.ownership_event_for_release(customer);

  update public.customers c
  set rider_id = null
  where c.id = release_customer.id;

  if applied_at is not null then
    perform set_config('wrs.now', applied_at::text, true);
  end if;

  perform app.record_ownership(release_customer.id, ownership_event, null);
  perform set_config('wrs.now', coalesce(business_now, ''), true);

  return app.get_customer(release_customer.id);
end;
$$;

create or replace function app.list_holdings(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('inventory.view', 'inventory.stock', 'trips.dispatch');
  bounds record;
  kind_filter text := nullif(query ->> 'locationKind', '');
  type_filter text := nullif(query ->> 'containerType', '');
  at_text text := nullif(query ->> 'at', '');
  as_of timestamptz;
  total bigint;
  items jsonb;
begin
  select * into bounds from app.page_bounds(query);

  if length(app.js_trim(query ->> 'q')) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  if kind_filter is not null and not kind_filter = any (array['station', 'rider', 'customer', 'external']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'locationKind'));
  end if;

  if type_filter is not null and not type_filter = any (array['round', 'slim']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'containerType'));
  end if;

  if at_text is not null and not (at_text ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(at_text, 'date')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'at'));
  end if;

  if not app.has_permission('inventory.view') and kind_filter is distinct from 'station' then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can only view station holdings.');
  end if;

  if at_text is not null then
    as_of := app.manila_day_start(at_text::date) + interval '1 day' - interval '1 millisecond';
  end if;

  with filtered as (
    select
      h.location_kind,
      h.location_id,
      app.location_label(h.location_kind, app.full_name(r.first_name, r.last_name), app.full_name(c.first_name, c.last_name)) as label,
      h.container_type,
      h."full",
      h.empty
    from app.container_holdings(as_of) h
    left join public.employees r on r.id = h.location_id
    left join public.customers c on c.id = h.location_id
    where (h."full" <> 0 or h.empty <> 0)
      and (
        (kind_filter is null and h.location_kind <> 'external')
        or h.location_kind::text = kind_filter
      )
      and (type_filter is null or h.container_type = type_filter)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        app.camel_keys(to_jsonb(paged))
        order by paged.location_kind::text, paged.label collate "und-x-icu", paged.container_type, paged.location_id
      )
      from (
        select f.*
        from filtered f
        order by f.location_kind::text, f.label collate "und-x-icu", f.container_type, f.location_id
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create or replace function app.list_trips(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('trips.view', 'trips.dispatch', 'trips.drive');
  bounds record;
  field text;
  raw text;
  status_value text := nullif(query ->> 'status', '');
  rider_text text := nullif(query ->> 'riderId', '');
  from_day date;
  to_day date;
  rider_filter uuid;
  total bigint;
  items jsonb;
begin
  select * into bounds from app.page_bounds(query);

  if length(app.js_trim(query ->> 'q')) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  foreach field in array array['from', 'to'] loop
    raw := nullif(query ->> field, '');

    if raw is not null and not (raw ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(raw, 'date')) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  if status_value is not null and not status_value = any (enum_range(null::public.trip_status)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'status'));
  end if;

  if rider_text is not null
    and not app.is_uuid(rider_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'riderId'));
  end if;

  from_day := nullif(query ->> 'from', '')::date;
  to_day := nullif(query ->> 'to', '')::date;
  rider_filter := case when not app.has_permission('trips.view', 'trips.dispatch') then actor.id else rider_text::uuid end;

  with filtered as (
    select v
    from app.trip_v v
    where (rider_filter is null or v.rider_id = rider_filter)
      and (status_value is null or v.status::text = status_value)
      and (from_day is null or v.loaded_at >= app.manila_day_start(from_day))
      and (to_day is null or v.loaded_at < app.manila_day_start(to_day) + interval '1 day')
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.trip_json(paged.v) order by (paged.v).loaded_at desc, (paged.v).id desc)
      from (
        select f.v
        from filtered f
        order by (f.v).loaded_at desc, (f.v).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create or replace function app.list_deliveries(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('trips.view', 'trips.dispatch', 'trips.drive');
  bounds record;
  field text;
  raw text;
  is_rider boolean := not app.has_permission('trips.view', 'trips.dispatch');
  customer_filter uuid;
  trip_filter uuid;
  trip_rider_id uuid;
  total bigint;
  items jsonb;
begin
  select * into bounds from app.page_bounds(query);

  if length(app.js_trim(query ->> 'q')) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  foreach field in array array['customerId', 'tripId'] loop
    raw := nullif(query ->> field, '');

    if raw is not null
      and not app.is_uuid(raw) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  customer_filter := nullif(query ->> 'customerId', '')::uuid;
  trip_filter := nullif(query ->> 'tripId', '')::uuid;

  if is_rider and trip_filter is not null then
    select t.rider_id into trip_rider_id
    from public.trips t
    where t.id = trip_filter;

    if trip_rider_id <> actor.id then
      perform app.raise_error(403, 'trip.not_owner', 'This trip belongs to another rider.');
    end if;
  end if;

  with filtered as (
    select v
    from app.delivery_v v
    where (not is_rider or v.rider_id = actor.id)
      and (customer_filter is null or v.customer_id = customer_filter)
      and (trip_filter is null or v.trip_id = trip_filter)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.delivery_json(paged.v) order by (paged.v).created_at desc, (paged.v).id desc)
      from (
        select f.v
        from filtered f
        order by (f.v).created_at desc, (f.v).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(app.with_lines(items), total, bounds.page, bounds.page_size);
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

  if not app.has_permission('trips.view', 'trips.dispatch') and trip.rider_id <> actor.id then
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

create or replace function app.load_out_trip(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_permission('trips.dispatch');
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
    and app.employee_has_permission(e.id, 'trips.drive')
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

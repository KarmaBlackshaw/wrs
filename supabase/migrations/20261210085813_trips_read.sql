create view app.trip_v
with (security_invoker = true)
as
select
  t.id,
  t.rider_id,
  app.full_name(r.first_name, r.last_name) as rider_name,
  t.created_by,
  app.full_name(cb.first_name, cb.last_name) as created_by_name,
  t.status,
  t.loaded_at,
  t.ended_at,
  t.returned_at,
  t.received_by,
  app.full_name(rb.first_name, rb.last_name) as received_by_name,
  t.received_drawer_session_id,
  t.reconciled_by,
  app.full_name(rc.first_name, rc.last_name) as reconciled_by_name,
  t.reconciled_at,
  x.expected_cash,
  t.cash_remitted,
  t.cash_remitted - x.expected_cash as cash_variance,
  t.created_at,
  t.updated_at
from public.trips t
join public.employees r on r.id = t.rider_id
join public.employees cb on cb.id = t.created_by
left join public.employees rb on rb.id = t.received_by
left join public.employees rc on rc.id = t.reconciled_by
cross join lateral (
  select
    (
      select coalesce(sum(d.amount), 0)
      from public.deliveries d
      where d.trip_id = t.id and d.payment_type = 'cash' and d.voided_at is null
    )
    + (
      select coalesce(sum(e.amount), 0)
      from public.deposit_entries e
      where e.trip_id = t.id and e.kind = 'collected' and e.method = 'cash'
    )
    - (
      select coalesce(sum(e.amount), 0)
      from public.deposit_entries e
      where e.trip_id = t.id and e.kind = 'refunded' and e.method = 'cash' and e.drawer_session_id is null
    )
    + (
      select coalesce(sum(p.amount), 0)
      from public.payments p
      where p.trip_id = t.id and p.method = 'cash' and p.voided_at is null
    ) as expected_cash
) x;

create view app.delivery_v
with (security_invoker = true)
as
select
  d.id,
  d.trip_id,
  d.customer_id,
  app.full_name(c.first_name, c.last_name) as customer_name,
  t.rider_id,
  app.full_name(r.first_name, r.last_name) as rider_name,
  d.amount,
  d.payment_type,
  coalesce(e.amount, 0) as deposit_collected,
  d.voided_at,
  d.created_at,
  d.updated_at
from public.deliveries d
join public.customers c on c.id = d.customer_id
join public.trips t on t.id = d.trip_id
join public.employees r on r.id = t.rider_id
left join (
  select de.ref_id, sum(de.amount) as amount
  from public.deposit_entries de
  where de.kind = 'collected' and de.ref_type = 'delivery'
  group by de.ref_id
) e on e.ref_id = d.id;

create function app.trip_json(trip app.trip_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(to_jsonb(trip) || jsonb_build_object(
    'loaded_at', app.iso(trip.loaded_at),
    'ended_at', app.iso(trip.ended_at),
    'returned_at', app.iso(trip.returned_at),
    'reconciled_at', app.iso(trip.reconciled_at),
    'created_at', app.iso(trip.created_at),
    'updated_at', app.iso(trip.updated_at)
  ))
$$;

create function app.delivery_json(delivery app.delivery_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys((to_jsonb(delivery) - 'rider_id') || jsonb_build_object(
    'voided_at', app.iso(delivery.voided_at),
    'created_at', app.iso(delivery.created_at),
    'updated_at', app.iso(delivery.updated_at)
  ))
$$;

create function app.delivered_by_product(trip_id uuid)
returns table (product_id uuid, delivered bigint, empties_collected bigint)
language sql
stable
set search_path = ''
as $$
  select l.product_id, sum(l.qty), sum(l.empties_collected)
  from public.delivery_lines l
  join public.deliveries d on d.id = l.delivery_id
  where d.trip_id = delivered_by_product.trip_id and d.voided_at is null
  group by l.product_id
$$;

create function app.with_lines(rows jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(r.item || jsonb_build_object('lines', coalesce(l.lines, '[]'::jsonb)) order by r.n), '[]'::jsonb)
  from jsonb_array_elements(coalesce(with_lines.rows, '[]'::jsonb)) with ordinality as r (item, n)
  left join lateral (
    select jsonb_agg(
      app.camel_keys(jsonb_build_object(
        'product_id', dl.product_id,
        'product_name', p.name,
        'qty', dl.qty,
        'unit_price', dl.unit_price,
        'empties_collected', dl.empties_collected
      ))
      order by p.name collate "und-x-icu", dl.product_id
    ) as lines
    from public.delivery_lines dl
    join public.products p on p.id = dl.product_id
    where dl.delivery_id = (r.item ->> 'id')::uuid
  ) l on true
$$;

create function app.lock_open_trip(trip_id uuid)
returns public.trips
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  trip public.trips;
begin
  select t.* into trip
  from public.trips t
  where t.id = lock_open_trip.trip_id
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Trip not found.', jsonb_build_object('field', 'tripId'));
  end if;

  if trip.rider_id <> actor.id then
    perform app.raise_error(403, 'trip.not_owner', 'This trip belongs to another rider.');
  end if;

  if trip.status <> 'open' then
    perform app.violation('trip.not_open', 'This trip is no longer open.', jsonb_build_object('tripId', lock_open_trip.trip_id, 'status', trip.status));
  end if;

  return trip;
end;
$$;

create function app.get_trip_detail(id uuid)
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
      'unit_price', coalesce(app.price_at(tl.product_id, app.now()), 0),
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

create function app.get_trip(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier', 'owner', 'rider');

  return app.get_trip_detail(get_trip.id);
end;
$$;

create function app.list_trips(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('cashier', 'owner', 'rider');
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
  rider_filter := case when actor.active_role = 'rider' then actor.id else rider_text::uuid end;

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

create function app.list_deliveries(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner', 'cashier', 'rider');
  bounds record;
  field text;
  raw text;
  is_rider boolean := actor.active_role = 'rider';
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

create function api.list_trips(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_trips(query)
$$;

create function api.get_trip(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_trip(id)
$$;

create function api.list_deliveries(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_deliveries(query)
$$;

revoke all on app.trip_v, app.delivery_v from public, anon, authenticated;

revoke execute on function
  app.trip_json(app.trip_v),
  app.delivery_json(app.delivery_v),
  app.delivered_by_product(uuid),
  app.with_lines(jsonb),
  app.lock_open_trip(uuid),
  app.get_trip_detail(uuid)
from public, anon, authenticated;

revoke execute on function
  app.get_trip(uuid),
  app.list_trips(jsonb),
  app.list_deliveries(jsonb),
  api.list_trips(jsonb),
  api.get_trip(uuid),
  api.list_deliveries(jsonb)
from public, anon;

grant execute on function
  app.get_trip(uuid),
  app.list_trips(jsonb),
  app.list_deliveries(jsonb),
  api.list_trips(jsonb),
  api.get_trip(uuid),
  api.list_deliveries(jsonb)
to authenticated;

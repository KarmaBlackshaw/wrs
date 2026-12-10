create function app.location_label(kind public.container_location, rider_name text, customer_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case kind
    when 'rider' then rider_name
    when 'customer' then customer_name
    when 'station' then 'Station'
    else 'External'
  end
$$;

create view app.container_movement_v
with (security_invoker = true)
as
select
  m.id,
  m.type,
  m.container_type,
  m.qty,
  m."full",
  m.from_location,
  m.to_location,
  app.location_label(m.from_location, app.full_name(r.first_name, r.last_name), app.full_name(c.first_name, c.last_name)) as from_label,
  app.location_label(m.to_location, app.full_name(r.first_name, r.last_name), app.full_name(c.first_name, c.last_name)) as to_label,
  m.rider_id,
  m.customer_id,
  m.reason,
  m.ref_type,
  m.ref_id,
  m.created_by,
  app.full_name(u.first_name, u.last_name) as created_by_name,
  m.created_at,
  m.updated_at
from public.container_movements m
left join public.employees r on r.id = m.rider_id
left join public.customers c on c.id = m.customer_id
join public.employees u on u.id = m.created_by;

create view app.container_count_v
with (security_invoker = true)
as
select
  k.id,
  k.date,
  k.container_type,
  k."full",
  k.empty,
  k.expected_full,
  k.expected_empty,
  k."full" - k.expected_full as variance_full,
  k.empty - k.expected_empty as variance_empty,
  k.created_by,
  app.full_name(u.first_name, u.last_name) as counted_by_name,
  k.created_at,
  k.updated_at
from public.container_counts k
join public.employees u on u.id = k.created_by;

create function app.to_container_movement(movement app.container_movement_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    to_jsonb(movement) || jsonb_build_object('created_at', app.iso(movement.created_at), 'updated_at', app.iso(movement.updated_at))
  )
$$;

create function app.to_container_count(container_count app.container_count_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    to_jsonb(container_count) || jsonb_build_object('created_at', app.iso(container_count.created_at), 'updated_at', app.iso(container_count.updated_at))
  )
$$;

create function app.list_holdings(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner', 'cashier');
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

  if actor.active_role = 'cashier' and kind_filter is distinct from 'station' then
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

create function app.list_movements(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  field text;
  raw text;
  from_day date;
  to_day date;
  type_filter text := nullif(query ->> 'type', '');
  location_filter text := nullif(query ->> 'location', '');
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

  foreach field in array array['from', 'to'] loop
    raw := nullif(query ->> field, '');

    if raw is not null and not (raw ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(raw, 'date')) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  if type_filter is not null
    and not type_filter = any (array['purchased', 'to_rider', 'to_customer', 'collected', 'returned', 'damaged', 'lost', 'retired', 'filled']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'type'));
  end if;

  if location_filter is not null and not location_filter = any (array['station', 'rider', 'customer', 'external']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'location'));
  end if;

  if customer_text is not null
    and not app.is_uuid(customer_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerId'));
  end if;

  from_day := nullif(query ->> 'from', '')::date;
  to_day := nullif(query ->> 'to', '')::date;
  customer_filter := customer_text::uuid;

  with filtered as (
    select m
    from app.container_movement_v m
    where (type_filter is null or m.type::text = type_filter)
      and (from_day is null or m.created_at >= app.manila_day_start(from_day))
      and (to_day is null or m.created_at < app.manila_day_start(to_day) + interval '1 day')
      and (location_filter is null or m.from_location::text = location_filter or m.to_location::text = location_filter)
      and (customer_filter is null or m.customer_id = customer_filter)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_container_movement(paged.m) order by (paged.m).created_at desc, (paged.m).id desc)
      from (
        select f.m
        from filtered f
        order by (f.m).created_at desc, (f.m).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.create_movement(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  movement_type text;
  type_code text;
  qty bigint;
  is_full boolean;
  reason text;
  is_intake boolean;
  available integer;
  movement_id uuid;
  movement jsonb;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object'
    or not coalesce((body ->> 'type') = any (array['damaged', 'lost', 'purchased', 'retired']), false) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'type'));
  end if;

  if not coalesce((body ->> 'containerType') = any (array['round', 'slim']), false) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'containerType'));
  end if;

  if not app.is_json_number(body -> 'qty', 1, 9007199254740991, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'qty'));
  end if;

  if jsonb_typeof(body -> 'full') is distinct from 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'full'));
  end if;

  if jsonb_typeof(body -> 'reason') is distinct from 'string'
    or char_length(app.js_trim(body ->> 'reason')) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
  end if;

  movement_type := body ->> 'type';
  type_code := body ->> 'containerType';
  qty := (body ->> 'qty')::numeric::bigint;
  is_full := (body ->> 'full')::boolean;
  reason := app.js_trim(body ->> 'reason');
  is_intake := movement_type = 'purchased';

  perform app.lock_container_type(type_code);

  if not is_intake then
    select coalesce(sum(case when is_full then h."full" else h.empty end), 0) into available
    from app.station_holdings() h
    where h.container_type = type_code;

    if qty > available then
      perform app.raise_error(
        422,
        'validation',
        format('Station holds only %s %s %s container(s).', available, case when is_full then 'full' else 'empty' end, type_code),
        jsonb_build_object('field', 'qty', 'available', available)
      );
    end if;
  end if;

  movement_id := app.move(
    type_code,
    qty::integer,
    is_full,
    case when is_intake then 'external' else 'station' end::public.container_location,
    null,
    case when is_intake then 'station' else 'external' end::public.container_location,
    null,
    movement_type::public.container_movement_type,
    'manual',
    gen_random_uuid(),
    reason
  );

  select app.to_container_movement(v) into movement
  from app.container_movement_v v
  where v.id = movement_id;

  return movement;
end;
$$;

create function app.list_counts(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  field text;
  raw text;
  from_day date;
  to_day date;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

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

  from_day := nullif(query ->> 'from', '')::date;
  to_day := nullif(query ->> 'to', '')::date;

  with filtered as (
    select k
    from app.container_count_v k
    where (from_day is null or k.date >= from_day)
      and (to_day is null or k.date <= to_day)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_container_count(paged.k) order by (paged.k).date desc, (paged.k).container_type, (paged.k).id)
      from (
        select f.k
        from filtered f
        order by (f.k).date desc, (f.k).container_type, (f.k).id
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.submit_counts(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  line_type text;
  count_date date;
  saved jsonb;
begin
  if (
    select count(distinct l.value ->> 'containerType') <> count(*)
    from jsonb_array_elements(body -> 'counts') as l
  ) then
    perform app.raise_error(422, 'validation', 'Each container type can appear only once.', jsonb_build_object('field', 'counts'));
  end if;

  for line_type in
    select t.code
    from (select distinct l.value ->> 'containerType' as code from jsonb_array_elements(body -> 'counts') as l) t
    order by t.code collate "C"
  loop
    perform app.lock_container_type(line_type);
  end loop;

  count_date := app.manila_today();

  insert into public.container_counts (id, date, container_type, "full", empty, expected_full, expected_empty, created_by)
  select
    gen_random_uuid(),
    count_date,
    l.value ->> 'containerType',
    (l.value ->> 'full')::numeric::integer,
    (l.value ->> 'empty')::numeric::integer,
    coalesce(h."full", 0),
    coalesce(h.empty, 0),
    actor.id
  from jsonb_array_elements(body -> 'counts') with ordinality as l (value, position)
  left join app.station_holdings() h on h.container_type = l.value ->> 'containerType'
  order by l.position
  on conflict (date, container_type) do update
  set
    "full" = excluded."full",
    empty = excluded.empty,
    expected_full = excluded.expected_full,
    expected_empty = excluded.expected_empty,
    created_by = excluded.created_by;

  select coalesce(jsonb_agg(app.to_container_count(v) order by v.container_type, v.id), '[]'::jsonb) into saved
  from app.container_count_v v
  where v.date = count_date
    and v.container_type in (select l.value ->> 'containerType' from jsonb_array_elements(body -> 'counts') as l);

  return saved;
end;
$$;

create function app.create_counts(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  line jsonb;
begin
  perform app.require_role('cashier');

  if jsonb_typeof(body) is distinct from 'object' or jsonb_typeof(body -> 'counts') is distinct from 'array' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'counts'));
  end if;

  if jsonb_array_length(body -> 'counts') = 0 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'counts'));
  end if;

  for line in select e.value from jsonb_array_elements(body -> 'counts') as e loop
    if jsonb_typeof(line) is distinct from 'object'
      or not coalesce((line ->> 'containerType') = any (array['round', 'slim']), false)
      or not app.is_json_number(line -> 'full', 0, 9007199254740991, true)
      or not app.is_json_number(line -> 'empty', 0, 9007199254740991, true) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'counts'));
    end if;
  end loop;

  return app.submit_counts(body);
end;
$$;

create function api.list_holdings(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_holdings(query)
$$;

create function api.list_movements(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_movements(query)
$$;

create function api.create_movement(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_movement(body)
$$;

create function api.list_counts(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_counts(query)
$$;

create function api.create_counts(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_counts(body)
$$;

revoke all on app.container_movement_v, app.container_count_v from public, anon, authenticated;

revoke execute on function
  app.location_label(public.container_location, text, text),
  app.to_container_movement(app.container_movement_v),
  app.to_container_count(app.container_count_v),
  app.submit_counts(jsonb)
from public, anon, authenticated;

revoke execute on function
  app.list_holdings(jsonb),
  app.list_movements(jsonb),
  app.create_movement(jsonb),
  app.list_counts(jsonb),
  app.create_counts(jsonb),
  api.list_holdings(jsonb),
  api.list_movements(jsonb),
  api.create_movement(jsonb),
  api.list_counts(jsonb),
  api.create_counts(jsonb)
from public, anon;

grant execute on function
  app.list_holdings(jsonb),
  app.list_movements(jsonb),
  app.create_movement(jsonb),
  app.list_counts(jsonb),
  app.create_counts(jsonb),
  api.list_holdings(jsonb),
  api.list_movements(jsonb),
  api.create_movement(jsonb),
  api.list_counts(jsonb),
  api.create_counts(jsonb)
to authenticated;

create function app.load_consumables(id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      app.camel_keys(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'unit', c.unit,
        'kind', c.kind,
        'reorder_level', c.reorder_level,
        'interval_liters', c.interval_liters,
        'interval_days', c.interval_days,
        'on_hand', s.on_hand,
        'stock_status', app.stock_status(s.on_hand, c.reorder_level),
        'usages', coalesce(
          (
            select jsonb_agg(jsonb_build_object('productId', u.product_id, 'productName', p.name, 'qty', u.qty_per_unit) order by p.created_at, p.id)
            from public.product_usages u
            join public.products p on p.id = u.product_id
            where u.consumable_id = c.id
          ),
          '[]'::jsonb
        ),
        'created_at', app.iso(c.created_at),
        'updated_at', app.iso(c.updated_at)
      ))
      order by c.created_at, c.id
    ),
    '[]'::jsonb
  )
  from public.consumables c
  join app.stock_on_hand_v s on s.consumable_id = c.id
  where load_consumables.id is null or c.id = load_consumables.id
$$;

create function app.require_consumable(id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1 from public.consumables c where c.id = require_consumable.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Consumable not found.', jsonb_build_object('id', require_consumable.id));
  end if;
end;
$$;

create function app.consumable_body(body jsonb, is_partial boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  fields jsonb := '{}'::jsonb;
  text_value text;
  text_field record;
  interval_field text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  for text_field in select * from (values ('name', 255), ('unit', 16)) as t (field, max_length) loop
    if not is_partial or jsonb_exists(body, text_field.field) then
      text_value := case when jsonb_typeof(body -> text_field.field) = 'string' then app.js_trim(body ->> text_field.field) end;

      if text_value is null or char_length(text_value) not between 1 and text_field.max_length then
        perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', text_field.field));
      end if;

      fields := fields || jsonb_build_object(text_field.field, text_value);
    end if;
  end loop;

  if not is_partial or jsonb_exists(body, 'kind') then
    text_value := case when jsonb_typeof(body -> 'kind') = 'string' then body ->> 'kind' end;

    if text_value is null or not text_value = any (enum_range(null::public.consumable_kind)::text[]) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
    end if;

    fields := fields || jsonb_build_object('kind', text_value);
  end if;

  if not is_partial or jsonb_exists(body, 'reorderLevel') then
    if not app.is_json_number(body -> 'reorderLevel', 0, null) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reorderLevel'));
    end if;

    fields := fields || jsonb_build_object('reorderLevel', body -> 'reorderLevel');
  end if;

  foreach interval_field in array array['intervalLiters', 'intervalDays'] loop
    if jsonb_exists(body, interval_field) then
      if jsonb_typeof(body -> interval_field) <> 'null' and not app.is_json_number(body -> interval_field, 1, 2147483647, true) then
        perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', interval_field));
      end if;

      fields := fields || jsonb_build_object(interval_field, body -> interval_field);
    elsif not is_partial then
      fields := fields || jsonb_build_object(interval_field, null);
    end if;
  end loop;

  return fields;
end;
$$;

create function app.list_consumables()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner', 'cashier');

  return app.load_consumables();
end;
$$;

create function app.create_consumable(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  fields jsonb;
  consumable_id uuid := gen_random_uuid();
begin
  perform app.require_role('owner');

  fields := app.consumable_body(body, false);

  insert into public.consumables (id, created_at, name, unit, kind, reorder_level, interval_liters, interval_days)
  values (
    consumable_id,
    date_trunc('milliseconds', app.now()),
    fields ->> 'name',
    fields ->> 'unit',
    (fields ->> 'kind')::public.consumable_kind,
    (fields ->> 'reorderLevel')::numeric,
    (fields ->> 'intervalLiters')::numeric::integer,
    (fields ->> 'intervalDays')::numeric::integer
  );

  return app.load_consumables(consumable_id) -> 0;
end;
$$;

create function app.update_consumable(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  fields jsonb;
begin
  perform app.require_role('owner');

  fields := app.consumable_body(body, true);

  perform app.require_consumable(update_consumable.id);

  if fields <> '{}'::jsonb then
    update public.consumables c
    set
      name = case when jsonb_exists(fields, 'name') then fields ->> 'name' else c.name end,
      unit = case when jsonb_exists(fields, 'unit') then fields ->> 'unit' else c.unit end,
      kind = case when jsonb_exists(fields, 'kind') then (fields ->> 'kind')::public.consumable_kind else c.kind end,
      reorder_level = case when jsonb_exists(fields, 'reorderLevel') then (fields ->> 'reorderLevel')::numeric else c.reorder_level end,
      interval_liters = case when jsonb_exists(fields, 'intervalLiters') then (fields ->> 'intervalLiters')::numeric::integer else c.interval_liters end,
      interval_days = case when jsonb_exists(fields, 'intervalDays') then (fields ->> 'intervalDays')::numeric::integer else c.interval_days end
    where c.id = update_consumable.id;
  end if;

  return app.load_consumables(update_consumable.id) -> 0;
end;
$$;

create function app.put_consumable_usages(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  usage_item record;
  usage_rows jsonb := '[]'::jsonb;
  missing_index bigint;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' or jsonb_typeof(body -> 'usages') is distinct from 'array' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'usages'));
  end if;

  for usage_item in select u.value, u.ordinality - 1 as item_index from jsonb_array_elements(body -> 'usages') with ordinality as u (value, ordinality) loop
    if jsonb_typeof(usage_item.value) is distinct from 'object' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', format('usages.%s', usage_item.item_index)));
    end if;

    perform app.require_uuid(usage_item.value -> 'productId', format('usages.%s.productId', usage_item.item_index));

    if not coalesce(case when jsonb_typeof(usage_item.value -> 'qty') = 'number' then (usage_item.value ->> 'qty')::numeric > 0 end, false) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', format('usages.%s.qty', usage_item.item_index)));
    end if;

    usage_rows := usage_rows || jsonb_build_array(jsonb_build_object('item_index', usage_item.item_index, 'product_id', usage_item.value -> 'productId', 'qty', usage_item.value -> 'qty'));
  end loop;

  perform app.require_consumable(put_consumable_usages.id);

  if (select count(distinct (r ->> 'product_id')::uuid) from jsonb_array_elements(usage_rows) r) <> jsonb_array_length(usage_rows) then
    perform app.raise_error(422, 'validation', 'Each product can appear only once.', jsonb_build_object('field', 'usages'));
  end if;

  select min((r ->> 'item_index')::bigint) into missing_index
  from jsonb_array_elements(usage_rows) r
  where not exists (select 1 from public.products p where p.id = (r ->> 'product_id')::uuid);

  if missing_index is not null then
    perform app.raise_error(422, 'reference.not_found', 'Product not found.', jsonb_build_object('field', format('usages.%s.productId', missing_index)));
  end if;

  delete from public.product_usages pu where pu.consumable_id = put_consumable_usages.id;

  insert into public.product_usages (product_id, consumable_id, qty_per_unit)
  select (r ->> 'product_id')::uuid, put_consumable_usages.id, (r ->> 'qty')::numeric
  from jsonb_array_elements(usage_rows) r;

  return app.load_consumables(put_consumable_usages.id) -> 0;
end;
$$;

create function app.stock_entry_json(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', s.id,
    'consumable_id', s.consumable_id,
    'consumable_name', c.name,
    'kind', s.kind,
    'qty', s.qty,
    'reason', s.reason,
    'ref_type', s.ref_type,
    'ref_id', s.ref_id,
    'created_by', s.created_by,
    'by_name', app.full_name(e.first_name, e.last_name),
    'created_at', app.iso(s.created_at),
    'updated_at', app.iso(s.updated_at)
  ))
  from public.stock_entries s
  join public.consumables c on c.id = s.consumable_id
  join public.employees e on e.id = s.created_by
  where s.id = stock_entry_json.id
$$;

create function app.search_term(query jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  term text := app.js_trim(query ->> 'q');
begin
  if length(term) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  return term;
end;
$$;

create function app.list_stock_entries(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  consumable_text text := nullif(query ->> 'consumableId', '');
  consumable_filter uuid;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  if consumable_text is not null and not app.is_uuid(consumable_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'consumableId'));
  end if;

  consumable_filter := consumable_text::uuid;

  select count(*) into total
  from public.stock_entries s
  where consumable_filter is null or s.consumable_id = consumable_filter;

  select jsonb_agg(app.stock_entry_json(paged.id) order by paged.created_at desc, paged.id desc) into items
  from (
    select s.id, s.created_at
    from public.stock_entries s
    where consumable_filter is null or s.consumable_id = consumable_filter
    order by s.created_at desc, s.id desc
    offset bounds.skip
    limit bounds.page_size
  ) paged;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.create_stock_entry(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  entry_kind text;
  entry_consumable_id uuid;
  entry_reason text;
  entry_qty numeric;
  current_on_hand numeric;
  entry_id uuid;
begin
  perform app.require_role('owner', 'cashier');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  entry_kind := case when jsonb_typeof(body -> 'kind') = 'string' then body ->> 'kind' end;

  if entry_kind is null or not entry_kind = any (array['restock', 'stock_take']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
  end if;

  entry_consumable_id := app.require_uuid(body -> 'consumableId', 'consumableId');

  if entry_kind = 'restock' and not coalesce(case when jsonb_typeof(body -> 'qty') = 'number' then (body ->> 'qty')::numeric > 0 end, false) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'qty'));
  end if;

  if entry_kind = 'stock_take' and not app.is_json_number(body -> 'counted', 0, null) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'counted'));
  end if;

  if entry_kind = 'stock_take' or jsonb_exists(body, 'reason') then
    entry_reason := case when jsonb_typeof(body -> 'reason') = 'string' then app.js_trim(body ->> 'reason') end;

    if entry_reason is null or char_length(entry_reason) not between 1 and 255 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
    end if;
  end if;

  if entry_kind = 'restock' then
    entry_qty := (body ->> 'qty')::numeric;
  else
    perform 1 from public.consumables c where c.id = entry_consumable_id for update;

    if not found then
      perform app.raise_error(422, 'reference.not_found', 'Consumable not found.', jsonb_build_object('field', 'consumableId'));
    end if;

    select v.on_hand into current_on_hand from app.stock_on_hand_v v where v.consumable_id = entry_consumable_id;

    entry_qty := app.round_qty((body ->> 'counted')::numeric - current_on_hand);
  end if;

  entry_id := app.add_stock_entry(entry_consumable_id, entry_kind::public.stock_entry_kind, entry_qty, entry_reason);

  return app.stock_entry_json(entry_id);
end;
$$;

create function app.meter_reading_json(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', m.id,
    'liters', m.liters,
    'at', app.iso(m.at),
    'logged_by', m.logged_by,
    'logged_by_name', app.full_name(e.first_name, e.last_name),
    'created_at', app.iso(m.created_at),
    'updated_at', app.iso(m.updated_at)
  ))
  from public.meter_readings m
  join public.employees e on e.id = m.logged_by
  where m.id = meter_reading_json.id
$$;

create function app.latest_meter_reading(as_of timestamptz default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select m.liters
  from public.meter_readings m
  where latest_meter_reading.as_of is null or m.at <= date_trunc('milliseconds', latest_meter_reading.as_of)
  order by m.at desc, m.created_at desc, m.id desc
  limit 1
$$;

create function app.log_meter_reading(liters integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.actor()).id;
  reading_id uuid := gen_random_uuid();
  now_ms timestamptz := date_trunc('milliseconds', app.now());
  last_liters integer;
begin
  perform 1
  from public.meter_readings m
  order by m.at desc, m.created_at desc, m.id desc
  limit 1
  for update;

  last_liters := app.latest_meter_reading();

  if last_liters is not null and log_meter_reading.liters < last_liters then
    perform app.violation(
      'meter.below_last',
      'Meter reading can''t be lower than the last one.',
      jsonb_build_object('liters', log_meter_reading.liters, 'last', last_liters)
    );
  end if;

  insert into public.meter_readings (id, created_at, liters, at, logged_by)
  values (reading_id, now_ms, log_meter_reading.liters, now_ms, actor_id);

  return app.meter_reading_json(reading_id);
end;
$$;

create function app.list_meter_readings(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  date_text text := nullif(query ->> 'date', '');
  day_start timestamptz;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner', 'cashier', 'washer', 'helper');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  if date_text is not null and not app.is_iso_date(date_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'date'));
  end if;

  day_start := app.manila_day_start(date_text::date);

  select count(*) into total
  from public.meter_readings m
  where day_start is null or (m.at >= day_start and m.at < day_start + interval '24 hours');

  select jsonb_agg(app.meter_reading_json(paged.id) order by paged.at desc, paged.created_at desc, paged.id desc) into items
  from (
    select m.id, m.at, m.created_at
    from public.meter_readings m
    where day_start is null or (m.at >= day_start and m.at < day_start + interval '24 hours')
    order by m.at desc, m.created_at desc, m.id desc
    offset bounds.skip
    limit bounds.page_size
  ) paged;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.create_meter_reading(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner', 'cashier', 'washer', 'helper');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if not app.is_json_number(body -> 'liters', 0, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'liters'));
  end if;

  return app.log_meter_reading((body ->> 'liters')::numeric::integer);
end;
$$;

create function api.list_consumables()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_consumables()
$$;

create function api.create_consumable(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_consumable(body)
$$;

create function api.update_consumable(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_consumable(id, body)
$$;

create function api.put_consumable_usages(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.put_consumable_usages(id, body)
$$;

create function api.list_stock_entries(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_stock_entries(query)
$$;

create function api.create_stock_entry(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_stock_entry(body)
$$;

create function api.list_meter_readings(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_meter_readings(query)
$$;

create function api.create_meter_reading(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_meter_reading(body)
$$;

revoke execute on function app.load_consumables(uuid) from public, anon, authenticated;
revoke execute on function app.require_consumable(uuid) from public, anon, authenticated;
revoke execute on function app.consumable_body(jsonb, boolean) from public, anon, authenticated;
revoke execute on function app.stock_entry_json(uuid) from public, anon, authenticated;
revoke execute on function app.meter_reading_json(uuid) from public, anon, authenticated;
revoke execute on function app.latest_meter_reading(timestamptz) from public, anon, authenticated;
revoke execute on function app.log_meter_reading(integer) from public, anon, authenticated;
revoke execute on function app.search_term(jsonb) from public, anon, authenticated;
revoke execute on function app.list_consumables() from public, anon;
revoke execute on function app.create_consumable(jsonb) from public, anon;
revoke execute on function app.update_consumable(uuid, jsonb) from public, anon;
revoke execute on function app.put_consumable_usages(uuid, jsonb) from public, anon;
revoke execute on function app.list_stock_entries(jsonb) from public, anon;
revoke execute on function app.create_stock_entry(jsonb) from public, anon;
revoke execute on function app.list_meter_readings(jsonb) from public, anon;
revoke execute on function app.create_meter_reading(jsonb) from public, anon;
revoke execute on function api.list_consumables() from public, anon;
revoke execute on function api.create_consumable(jsonb) from public, anon;
revoke execute on function api.update_consumable(uuid, jsonb) from public, anon;
revoke execute on function api.put_consumable_usages(uuid, jsonb) from public, anon;
revoke execute on function api.list_stock_entries(jsonb) from public, anon;
revoke execute on function api.create_stock_entry(jsonb) from public, anon;
revoke execute on function api.list_meter_readings(jsonb) from public, anon;
revoke execute on function api.create_meter_reading(jsonb) from public, anon;

grant execute on function app.list_consumables() to authenticated;
grant execute on function app.create_consumable(jsonb) to authenticated;
grant execute on function app.update_consumable(uuid, jsonb) to authenticated;
grant execute on function app.put_consumable_usages(uuid, jsonb) to authenticated;
grant execute on function app.list_stock_entries(jsonb) to authenticated;
grant execute on function app.create_stock_entry(jsonb) to authenticated;
grant execute on function app.list_meter_readings(jsonb) to authenticated;
grant execute on function app.create_meter_reading(jsonb) to authenticated;
grant execute on function api.list_consumables() to authenticated;
grant execute on function api.create_consumable(jsonb) to authenticated;
grant execute on function api.update_consumable(uuid, jsonb) to authenticated;
grant execute on function api.put_consumable_usages(uuid, jsonb) to authenticated;
grant execute on function api.list_stock_entries(jsonb) to authenticated;
grant execute on function api.create_stock_entry(jsonb) to authenticated;
grant execute on function api.list_meter_readings(jsonb) to authenticated;
grant execute on function api.create_meter_reading(jsonb) to authenticated;

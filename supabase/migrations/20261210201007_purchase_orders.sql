create function app.purchase_order_number(number integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'PO-' || lpad(number::text, 4, '0')
$$;

create function app.to_purchase_order(po public.purchase_orders)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', po.id,
    'number', app.purchase_order_number(po.number),
    'supplier_id', po.supplier_id,
    'supplier_name', s.name,
    'status', po.status,
    'expected_on', po.expected_on,
    'notes', po.notes,
    'ordered_at', app.iso(po.ordered_at),
    'closed_at', app.iso(po.closed_at),
    'created_by', po.created_by,
    'created_by_name', app.full_name(e.first_name, e.last_name),
    'line_count', (select count(*) from public.purchase_order_lines l where l.purchase_order_id = po.id),
    'total', (select coalesce(sum(app.js_round(l.qty * l.unit_cost)), 0) from public.purchase_order_lines l where l.purchase_order_id = po.id),
    'received_total', (
      select coalesce(sum(app.js_round(rl.qty * rl.unit_cost)), 0)
      from public.purchase_receipt_lines rl
      join public.purchase_receipts r on r.id = rl.purchase_receipt_id
      where r.purchase_order_id = po.id
    ),
    'created_at', app.iso(po.created_at),
    'updated_at', app.iso(po.updated_at)
  ))
  from public.suppliers s, public.employees e
  where s.id = po.supplier_id and e.id = po.created_by
$$;

create function app.purchase_order_json(id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.to_purchase_order(po) || jsonb_build_object(
    'lines', (
      select coalesce(jsonb_agg(
        app.camel_keys(jsonb_build_object(
          'id', l.id,
          'position', l.position,
          'product_id', l.product_id,
          'consumable_id', l.consumable_id,
          'item_name', coalesce(p.name, c.name),
          'unit', coalesce(c.unit, 'pc'),
          'is_stocked', c.id is not null or p.container_type is not null,
          'qty', l.qty,
          'unit_cost', l.unit_cost,
          'line_total', app.js_round(l.qty * l.unit_cost),
          'received_qty', coalesce(r.qty, 0),
          'remaining_qty', l.qty - coalesce(r.qty, 0)
        )) order by l.position
      ), '[]'::jsonb)
      from public.purchase_order_lines l
      left join public.products p on p.id = l.product_id
      left join public.consumables c on c.id = l.consumable_id
      left join lateral (
        select sum(rl.qty) as qty from public.purchase_receipt_lines rl where rl.purchase_order_line_id = l.id
      ) r on true
      where l.purchase_order_id = po.id
    ),
    'receipts', (
      select coalesce(jsonb_agg(
        app.camel_keys(jsonb_build_object(
          'id', r.id,
          'received_by', r.received_by,
          'received_by_name', app.full_name(e.first_name, e.last_name),
          'notes', r.notes,
          'lines', (
            select coalesce(jsonb_agg(
              app.camel_keys(jsonb_build_object(
                'id', rl.id,
                'purchase_order_line_id', rl.purchase_order_line_id,
                'item_name', coalesce(p.name, c.name),
                'qty', rl.qty,
                'unit_cost', rl.unit_cost,
                'total', app.js_round(rl.qty * rl.unit_cost)
              )) order by l.position
            ), '[]'::jsonb)
            from public.purchase_receipt_lines rl
            join public.purchase_order_lines l on l.id = rl.purchase_order_line_id
            left join public.products p on p.id = l.product_id
            left join public.consumables c on c.id = l.consumable_id
            where rl.purchase_receipt_id = r.id
          ),
          'created_at', app.iso(r.created_at)
        )) order by r.created_at desc, r.id desc
      ), '[]'::jsonb)
      from public.purchase_receipts r
      join public.employees e on e.id = r.received_by
      where r.purchase_order_id = po.id
    )
  )
  from public.purchase_orders po
  where po.id = purchase_order_json.id
$$;

create function app.lock_purchase_order(id uuid)
returns public.purchase_orders
language plpgsql
volatile
set search_path = ''
as $$
declare
  po public.purchase_orders;
begin
  select p.* into po from public.purchase_orders p where p.id = lock_purchase_order.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Purchase order not found.', jsonb_build_object('id', lock_purchase_order.id));
  end if;

  return po;
end;
$$;

create function app.purchasing_date(value jsonb, field text)
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  if value is null or jsonb_typeof(value) = 'null' then
    return null;
  end if;

  if jsonb_typeof(value) is distinct from 'string'
    or (value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$'
    or not pg_input_is_valid(value #>> '{}', 'date') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  return (value #>> '{}')::date;
end;
$$;

create function app.require_purchasing_supplier(supplier_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  is_active boolean;
begin
  select s.active into is_active from public.suppliers s where s.id = require_purchasing_supplier.supplier_id;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Supplier not found.', jsonb_build_object('field', 'supplierId'));
  end if;

  if not is_active then
    perform app.raise_error(422, 'validation', 'This supplier is inactive.', jsonb_build_object('field', 'supplierId'));
  end if;
end;
$$;

create function app.purchase_order_lines_input(lines jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  item record;
  product_value jsonb;
  consumable_value jsonb;
  item_product_id uuid;
  item_consumable_id uuid;
  item_container_type text;
  normalized jsonb := '[]';
  line_index integer;
  is_valid boolean;
begin
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
  end if;

  for item in select e.value, e.ordinality from jsonb_array_elements(lines) with ordinality as e (value, ordinality) loop
    line_index := (item.ordinality - 1)::integer;

    if jsonb_typeof(item.value) is distinct from 'object' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines', 'index', line_index));
    end if;

    product_value := nullif(item.value -> 'productId', 'null'::jsonb);
    consumable_value := nullif(item.value -> 'consumableId', 'null'::jsonb);

    is_valid := (product_value is null) <> (consumable_value is null)
      and app.is_json_number(item.value -> 'qty', 0.001, 9999999.999)
      and app.is_json_number(item.value -> 'unitCost', 0, 2147483647, true);

    if is_valid then
      is_valid := (item.value ->> 'qty')::numeric = round((item.value ->> 'qty')::numeric, 3);
    end if;

    if not is_valid then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines', 'index', line_index));
    end if;

    item_product_id := null;
    item_consumable_id := null;

    if product_value is not null then
      item_product_id := app.require_uuid(product_value, 'lines');

      select p.container_type into item_container_type from public.products p where p.id = item_product_id;

      if not found then
        perform app.raise_error(422, 'reference.not_found', 'Product not found.', jsonb_build_object('field', 'lines', 'index', line_index));
      end if;

      if item_container_type is not null and (item.value ->> 'qty')::numeric <> trunc((item.value ->> 'qty')::numeric) then
        perform app.raise_error(400, 'validation', 'Containers are ordered in whole units.', jsonb_build_object('field', 'lines', 'index', line_index));
      end if;
    else
      item_consumable_id := app.require_uuid(consumable_value, 'lines');

      if not exists (select 1 from public.consumables c where c.id = item_consumable_id) then
        perform app.raise_error(422, 'reference.not_found', 'Consumable not found.', jsonb_build_object('field', 'lines', 'index', line_index));
      end if;
    end if;

    normalized := normalized || jsonb_build_array(jsonb_build_object(
      'product_id', item_product_id,
      'consumable_id', item_consumable_id,
      'qty', (item.value ->> 'qty')::numeric,
      'unit_cost', (item.value ->> 'unitCost')::integer
    ));
  end loop;

  return normalized;
end;
$$;

create function app.replace_purchase_order_lines(purchase_order_id uuid, lines jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  delete from public.purchase_order_lines l where l.purchase_order_id = replace_purchase_order_lines.purchase_order_id;

  insert into public.purchase_order_lines (id, purchase_order_id, position, product_id, consumable_id, qty, unit_cost)
  select
    gen_random_uuid(),
    replace_purchase_order_lines.purchase_order_id,
    n.ordinality::integer,
    (n.value ->> 'product_id')::uuid,
    (n.value ->> 'consumable_id')::uuid,
    (n.value ->> 'qty')::numeric,
    (n.value ->> 'unit_cost')::integer
  from jsonb_array_elements(replace_purchase_order_lines.lines) with ordinality as n (value, ordinality);
end;
$$;

create function app.list_purchase_orders(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  status_text text := nullif(query ->> 'status', '');
  supplier_text text := nullif(query ->> 'supplierId', '');
  supplier_filter uuid;
  search text := app.js_trim(query ->> 'q');
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  if status_text is not null and not status_text = any (enum_range(null::public.purchase_order_status)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'status'));
  end if;

  if supplier_text is not null then
    supplier_filter := app.require_uuid(to_jsonb(supplier_text), 'supplierId');
  end if;

  if char_length(search) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  with matched as (
    select po.*
    from public.purchase_orders po
    join public.suppliers s on s.id = po.supplier_id
    where (status_text is null or po.status::text = status_text)
      and (supplier_filter is null or po.supplier_id = supplier_filter)
      and (coalesce(search, '') = '' or app.matches(app.purchase_order_number(po.number) || ' ' || s.name, search))
  ),
  paged as (
    select m.id
    from matched m
    order by m.number desc
    offset bounds.skip
    limit bounds.page_size
  )
  select
    (select count(*) from matched),
    coalesce(jsonb_agg(app.to_purchase_order(po) order by po.number desc), '[]'::jsonb)
  into total, items
  from public.purchase_orders po
  join paged p on p.id = po.id;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.get_purchase_order(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  detail jsonb;
begin
  perform app.require_role('owner');

  detail := app.purchase_order_json(get_purchase_order.id);

  if detail is null then
    perform app.raise_error(404, 'not_found', 'Purchase order not found.', jsonb_build_object('id', get_purchase_order.id));
  end if;

  return detail;
end;
$$;

create function app.create_purchase_order(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.require_role('owner')).id;
  order_supplier_id uuid;
  order_expected_on date;
  order_notes text;
  order_lines jsonb;
  order_id uuid := gen_random_uuid();
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  order_supplier_id := app.require_uuid(body -> 'supplierId', 'supplierId');
  order_expected_on := app.purchasing_date(body -> 'expectedOn', 'expectedOn');
  order_notes := app.purchasing_text(body -> 'notes', 'notes', 500);
  order_lines := app.purchase_order_lines_input(body -> 'lines');

  perform app.require_purchasing_supplier(order_supplier_id);

  insert into public.purchase_orders (id, supplier_id, expected_on, notes, created_by)
  values (order_id, order_supplier_id, order_expected_on, order_notes, actor_id);

  perform app.replace_purchase_order_lines(order_id, order_lines);

  return app.purchase_order_json(order_id);
end;
$$;

create function app.update_purchase_order(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  order_row public.purchase_orders;
  order_supplier_id uuid;
  order_expected_on date;
  order_notes text;
  order_lines jsonb;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  order_row := app.lock_purchase_order(update_purchase_order.id);

  if order_row.status <> 'draft' then
    perform app.raise_error(409, 'purchase_order.invalid_status', 'Only a draft purchase order can be edited.', jsonb_build_object('status', order_row.status));
  end if;

  order_supplier_id := order_row.supplier_id;
  order_expected_on := order_row.expected_on;
  order_notes := order_row.notes;

  if jsonb_exists(body, 'supplierId') then
    order_supplier_id := app.require_uuid(body -> 'supplierId', 'supplierId');

    if order_supplier_id <> order_row.supplier_id then
      perform app.require_purchasing_supplier(order_supplier_id);
    end if;
  end if;

  if jsonb_exists(body, 'expectedOn') then
    order_expected_on := app.purchasing_date(body -> 'expectedOn', 'expectedOn');
  end if;

  if jsonb_exists(body, 'notes') then
    order_notes := app.purchasing_text(body -> 'notes', 'notes', 500);
  end if;

  if jsonb_exists(body, 'lines') then
    order_lines := app.purchase_order_lines_input(body -> 'lines');
    perform app.replace_purchase_order_lines(order_row.id, order_lines);
  end if;

  update public.purchase_orders po
  set supplier_id = order_supplier_id, expected_on = order_expected_on, notes = order_notes
  where po.id = order_row.id;

  return app.purchase_order_json(order_row.id);
end;
$$;

create function api.list_purchase_orders(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_purchase_orders(query)
$$;

create function api.get_purchase_order(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_purchase_order(id)
$$;

create function api.create_purchase_order(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_purchase_order(body)
$$;

create function api.update_purchase_order(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_purchase_order(id, body)
$$;

revoke execute on function
  app.purchase_order_number(integer),
  app.to_purchase_order(public.purchase_orders),
  app.purchase_order_json(uuid),
  app.lock_purchase_order(uuid),
  app.purchasing_date(jsonb, text),
  app.require_purchasing_supplier(uuid),
  app.purchase_order_lines_input(jsonb),
  app.replace_purchase_order_lines(uuid, jsonb)
from public, anon, authenticated;

revoke execute on function
  app.list_purchase_orders(jsonb),
  app.get_purchase_order(uuid),
  app.create_purchase_order(jsonb),
  app.update_purchase_order(uuid, jsonb),
  api.list_purchase_orders(jsonb),
  api.get_purchase_order(uuid),
  api.create_purchase_order(jsonb),
  api.update_purchase_order(uuid, jsonb)
from public, anon;

grant execute on function
  app.list_purchase_orders(jsonb),
  app.get_purchase_order(uuid),
  app.create_purchase_order(jsonb),
  app.update_purchase_order(uuid, jsonb),
  api.list_purchase_orders(jsonb),
  api.get_purchase_order(uuid),
  api.create_purchase_order(jsonb),
  api.update_purchase_order(uuid, jsonb)
to authenticated;

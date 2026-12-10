create function app.receive_purchase_order(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.require_role('owner')).id;
  order_row public.purchase_orders;
  receipt_id uuid := gen_random_uuid();
  receipt_notes text;
  item record;
  line_row public.purchase_order_lines;
  line_container_type text;
  line_qty numeric;
  line_unit_cost integer;
  line_remaining numeric;
  line_index integer;
  seen_ids uuid[] := '{}';
  receipt_line_id uuid;
  receipt_reason text;
  has_open_lines boolean;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  receipt_notes := app.purchasing_text(body -> 'notes', 'notes', 500);

  if jsonb_typeof(body -> 'lines') is distinct from 'array' or jsonb_array_length(body -> 'lines') not between 1 and 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
  end if;

  order_row := app.lock_purchase_order(receive_purchase_order.id);

  if order_row.status not in ('ordered', 'partly_received') then
    perform app.raise_error(409, 'purchase_order.invalid_status', 'Only an ordered purchase order can be received.', jsonb_build_object('status', order_row.status));
  end if;

  receipt_reason := 'Received ' || app.purchase_order_number(order_row.number);

  insert into public.purchase_receipts (id, purchase_order_id, received_by, notes)
  values (receipt_id, order_row.id, actor_id, receipt_notes);

  for item in select e.value, e.ordinality from jsonb_array_elements(body -> 'lines') with ordinality as e (value, ordinality) loop
    line_index := (item.ordinality - 1)::integer;

    if jsonb_typeof(item.value) is distinct from 'object'
      or not app.is_json_number(item.value -> 'qty', 0.001, 9999999.999)
      or ((item.value ->> 'qty')::numeric <> round((item.value ->> 'qty')::numeric, 3))
      or (
        jsonb_exists(item.value, 'unitCost')
        and jsonb_typeof(item.value -> 'unitCost') <> 'null'
        and not app.is_json_number(item.value -> 'unitCost', 0, 2147483647, true)
      ) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines', 'index', line_index));
    end if;

    receipt_line_id := app.require_uuid(item.value -> 'lineId', 'lines');

    if receipt_line_id = any (seen_ids) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines', 'index', line_index));
    end if;

    seen_ids := seen_ids || receipt_line_id;

    select l.* into line_row
    from public.purchase_order_lines l
    where l.id = receipt_line_id and l.purchase_order_id = order_row.id;

    if not found then
      perform app.raise_error(422, 'reference.not_found', 'Purchase order line not found.', jsonb_build_object('field', 'lines', 'index', line_index));
    end if;

    line_qty := (item.value ->> 'qty')::numeric;
    line_unit_cost := coalesce(nullif(item.value -> 'unitCost', 'null'::jsonb) #>> '{}', line_row.unit_cost::text)::integer;

    select line_row.qty - coalesce(sum(rl.qty), 0) into line_remaining
    from public.purchase_receipt_lines rl
    where rl.purchase_order_line_id = line_row.id;

    if line_qty > line_remaining then
      perform app.raise_error(
        422,
        'purchase_order.over_receipt',
        format('Only %s left to receive on this line.', trim_scale(line_remaining)),
        jsonb_build_object('field', 'lines', 'index', line_index, 'remaining', line_remaining)
      );
    end if;

    if line_row.product_id is not null then
      select p.container_type into line_container_type from public.products p where p.id = line_row.product_id;

      if line_container_type is not null and line_qty <> trunc(line_qty) then
        perform app.raise_error(400, 'validation', 'Containers are received in whole units.', jsonb_build_object('field', 'lines', 'index', line_index));
      end if;
    else
      line_container_type := null;
    end if;

    receipt_line_id := gen_random_uuid();

    insert into public.purchase_receipt_lines (id, purchase_receipt_id, purchase_order_line_id, qty, unit_cost)
    values (receipt_line_id, receipt_id, line_row.id, line_qty, line_unit_cost);

    if line_row.consumable_id is not null then
      insert into public.stock_entries (id, consumable_id, kind, qty, reason, ref_type, ref_id, created_by)
      values (gen_random_uuid(), line_row.consumable_id, 'restock', line_qty, receipt_reason, 'purchase_receipt_line', receipt_line_id, actor_id);
    elsif line_container_type is not null then
      perform app.lock_container_type(line_container_type);
      perform app.move(
        line_container_type,
        line_qty::integer,
        false,
        'external',
        null,
        'station',
        null,
        'purchased',
        'purchase_receipt',
        receipt_id,
        receipt_reason
      );
    end if;
  end loop;

  select exists (
    select 1
    from public.purchase_order_lines l
    where l.purchase_order_id = order_row.id
      and l.qty > coalesce((select sum(rl.qty) from public.purchase_receipt_lines rl where rl.purchase_order_line_id = l.id), 0)
  ) into has_open_lines;

  update public.purchase_orders po
  set
    status = case when has_open_lines then 'partly_received' else 'received' end::public.purchase_order_status,
    closed_at = case when has_open_lines then null else app.now() end
  where po.id = order_row.id;

  return app.purchase_order_json(order_row.id);
end;
$$;

create function api.receive_purchase_order(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.receive_purchase_order(id, body)
$$;

revoke execute on function app.receive_purchase_order(uuid, jsonb), api.receive_purchase_order(uuid, jsonb) from public, anon;
grant execute on function app.receive_purchase_order(uuid, jsonb), api.receive_purchase_order(uuid, jsonb) to authenticated;

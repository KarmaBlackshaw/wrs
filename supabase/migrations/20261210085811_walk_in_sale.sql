create view app.sale_v
with (security_invoker = true)
as
select
  w.id,
  'walk_in'::text as source,
  'walk_in_sale'::text as void_ref_type,
  w.created_at,
  app.full_name(c.first_name, c.last_name) as customer_name,
  app.full_name(e.first_name, e.last_name) as by_name,
  w.amount,
  w.payment_type,
  w.voided_at
from public.walk_in_sales w
join public.drawer_sessions ds on ds.id = w.drawer_session_id
join public.employees e on e.id = ds.cashier_id
left join public.customers c on c.id = w.customer_id
union all
select
  d.id,
  'delivery'::text,
  'delivery'::text,
  d.created_at,
  app.full_name(c.first_name, c.last_name),
  app.full_name(e.first_name, e.last_name),
  d.amount,
  d.payment_type,
  d.voided_at
from public.deliveries d
join public.trips t on t.id = d.trip_id
join public.employees e on e.id = t.rider_id
join public.customers c on c.id = d.customer_id;

create function app.validate_walk_in_sale(body jsonb, is_quote boolean)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  item jsonb;
  deposit jsonb := body -> 'deposit';
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
  end if;

  if body ? 'customerId'
    and (jsonb_typeof(body -> 'customerId') is distinct from 'string' or not app.is_uuid(body ->> 'customerId')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerId'));
  end if;

  if jsonb_typeof(body -> 'lines') is distinct from 'array' or jsonb_array_length(body -> 'lines') = 0 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
  end if;

  for item in select e.value from jsonb_array_elements(body -> 'lines') as e loop
    if jsonb_typeof(item) is distinct from 'object'
      or jsonb_typeof(item -> 'productId') is distinct from 'string'
      or not app.is_uuid(item ->> 'productId')
      or not app.is_json_number(item -> 'qty', 1, 9007199254740991, true)
      or not app.is_json_number(item -> 'borrowed', 0, 9007199254740991, true)
      or not app.is_json_number(item -> 'returned', 0, 9007199254740991, true) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
    end if;
  end loop;

  if not coalesce((body ->> 'paymentType') = any (array['cash', 'e_wallet', 'credit']) and jsonb_typeof(body -> 'paymentType') = 'string', false) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'paymentType'));
  end if;

  if body ? 'deposit' then
    if jsonb_typeof(deposit) is distinct from 'object'
      or not coalesce((deposit ->> 'method') = any (array['cash', 'e_wallet']) and jsonb_typeof(deposit -> 'method') = 'string', false)
      or jsonb_typeof(deposit -> 'lines') is distinct from 'array'
      or jsonb_array_length(deposit -> 'lines') = 0 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'deposit'));
    end if;

    for item in select e.value from jsonb_array_elements(deposit -> 'lines') as e loop
      if jsonb_typeof(item) is distinct from 'object'
        or not coalesce((item ->> 'containerType') = any (array['round', 'slim']) and jsonb_typeof(item -> 'containerType') = 'string', false)
        or not app.is_json_number(item -> 'qty', 1, 9007199254740991, true)
        or not app.is_json_number(item -> 'amount', 0, 2147483647, true) then
        perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'deposit'));
      end if;
    end loop;
  end if;

  if is_quote
    and body ? 'depositMethod'
    and not coalesce((body ->> 'depositMethod') = any (array['cash', 'e_wallet']) and jsonb_typeof(body -> 'depositMethod') = 'string', false) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'depositMethod'));
  end if;
end;
$$;

create function app.prepare_sale(input jsonb)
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
    unit_price := app.price_at((item.body ->> 'productId')::uuid, app.now());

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

create function app.quote_sale(input jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_mode text := coalesce(current_setting('wrs.mode', true), '');
  previous_violations text := coalesce(current_setting('wrs.violations', true), '');
  prepared jsonb;
  violation jsonb;
begin
  perform set_config('wrs.mode', 'record', true);
  perform set_config('wrs.violations', '[]', true);

  prepared := app.prepare_sale(input);
  violation := current_setting('wrs.violations')::jsonb -> 0;

  perform set_config('wrs.mode', previous_mode, true);
  perform set_config('wrs.violations', previous_violations, true);

  return jsonb_build_object(
    'lines', (
      select coalesce(jsonb_agg(l.value - 'containerType' order by l.position), '[]'::jsonb)
      from jsonb_array_elements(prepared -> 'lines') with ordinality as l (value, position)
    ),
    'amount', prepared -> 'amount',
    'depositDue', prepared -> 'depositDue',
    'depositLines', prepared -> 'depositLines',
    'blockReason', case when violation is not null then jsonb_build_object('code', violation -> 'code', 'message', violation -> 'message') end
  );
end;
$$;

create function app.get_sale(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  sale jsonb;
begin
  select app.camel_keys(jsonb_build_object(
    'id', w.id,
    'drawer_session_id', w.drawer_session_id,
    'customer_id', w.customer_id,
    'customer_name', app.full_name(c.first_name, c.last_name),
    'by_name', app.full_name(e.first_name, e.last_name),
    'lines', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'productId', l.product_id,
            'productName', p.name,
            'qty', l.qty,
            'unitPrice', l.unit_price,
            'borrowed', l.borrowed,
            'returned', l.returned
          )
          order by p.name collate "und-x-icu", l.product_id
        ),
        '[]'::jsonb
      )
      from public.walk_in_sale_lines l
      join public.products p on p.id = l.product_id
      where l.sale_id = w.id
    ),
    'amount', w.amount,
    'payment_type', w.payment_type,
    'voided_at', app.iso(w.voided_at),
    'created_at', app.iso(w.created_at),
    'updated_at', app.iso(w.updated_at)
  ))
  into sale
  from public.walk_in_sales w
  join public.drawer_sessions ds on ds.id = w.drawer_session_id
  join public.employees e on e.id = ds.cashier_id
  left join public.customers c on c.id = w.customer_id
  where w.id = get_sale.id;

  if sale is null then
    perform app.raise_error(404, 'not_found', 'Sale not found.');
  end if;

  return sale;
end;
$$;

create function app.record_sale(input jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  drawer jsonb := app.require_open();
  prepared jsonb := app.prepare_sale(input - 'depositMethod');
  customer_id uuid := (prepared ->> 'customerId')::uuid;
  sale_id uuid := gen_random_uuid();
  line record;
begin
  insert into public.walk_in_sales (id, drawer_session_id, customer_id, amount, payment_type)
  values (sale_id, (drawer ->> 'id')::uuid, customer_id, (prepared ->> 'amount')::integer, (input ->> 'paymentType')::public.payment_type);

  insert into public.walk_in_sale_lines (sale_id, product_id, qty, unit_price, borrowed, returned)
  select sale_id, l."productId", l.qty, l."unitPrice", l.borrowed, l.returned
  from jsonb_to_recordset(prepared -> 'lines') as l ("productId" uuid, qty integer, "unitPrice" integer, borrowed integer, returned integer);

  for line in
    select
      (e.value ->> 'productId')::uuid as product_id,
      (e.value ->> 'qty')::integer as qty,
      (e.value ->> 'borrowed')::integer as borrowed,
      (e.value ->> 'returned')::integer as returned,
      e.value ->> 'containerType' as container_type
    from jsonb_array_elements(prepared -> 'lines') with ordinality as e (value, position)
    order by coalesce(e.value ->> 'containerType', ''), e.position
  loop
    if line.container_type is not null and line.returned > 0 then
      perform app.move(line.container_type, line.returned, false, 'customer', customer_id, 'station', null, 'returned', 'walk_in_sale', sale_id);
    end if;

    if line.container_type is not null and line.borrowed > 0 then
      perform app.draw_full(line.container_type, line.borrowed, 'customer', customer_id, 'to_customer', 'walk_in_sale', sale_id);
    end if;

    perform app.deduct_usage(line.product_id, line.qty, 'walk_in_sale', sale_id);
  end loop;

  if customer_id is not null and jsonb_typeof(input -> 'deposit') = 'object' then
    perform app.record_deposit(
      customer_id,
      'collected',
      (input -> 'deposit' ->> 'method')::public.payment_method,
      null,
      (drawer ->> 'id')::uuid,
      'walk_in_sale',
      sale_id,
      input -> 'deposit' -> 'lines'
    );
  end if;

  return app.get_sale(sale_id);
end;
$$;

create function app.quote_walk_in_sale(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier');
  perform app.validate_walk_in_sale(body, true);

  return app.quote_sale(body);
end;
$$;

create function app.create_walk_in_sale(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier');
  perform app.validate_walk_in_sale(body, false);

  return app.record_sale(body);
end;
$$;

create function app.list_sales(query jsonb)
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
  payment_type_value text := nullif(query ->> 'paymentType', '');
  source_value text := nullif(query ->> 'source', '');
  from_day date;
  to_day date;
  total bigint;
  items jsonb;
  totals jsonb;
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

  if payment_type_value is not null and not payment_type_value = any (enum_range(null::public.payment_type)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'paymentType'));
  end if;

  if source_value is not null and not source_value = any (array['delivery', 'walk_in']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'source'));
  end if;

  from_day := nullif(query ->> 'from', '')::date;
  to_day := nullif(query ->> 'to', '')::date;

  with filtered as (
    select s.*
    from app.sale_v s
    where (from_day is null or s.created_at >= app.manila_day_start(from_day))
      and (to_day is null or s.created_at < app.manila_day_start(to_day) + interval '1 day')
      and (payment_type_value is null or s.payment_type::text = payment_type_value)
      and (source_value is null or s.source = source_value)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        app.camel_keys(jsonb_build_object(
          'id', paged.id,
          'source', paged.source,
          'created_at', app.iso(paged.created_at),
          'customer_name', paged.customer_name,
          'by_name', paged.by_name,
          'lines', (
            select coalesce(
              jsonb_agg(
                jsonb_build_object('productId', l.product_id, 'productName', p.name, 'qty', l.qty)
                order by p.name collate "und-x-icu", l.product_id
              ),
              '[]'::jsonb
            )
            from (
              select wl.sale_id as parent_id, wl.product_id, wl.qty from public.walk_in_sale_lines wl
              union all
              select dl.delivery_id, dl.product_id, dl.qty from public.delivery_lines dl
            ) l
            join public.products p on p.id = l.product_id
            where l.parent_id = paged.id
          ),
          'amount', paged.amount,
          'payment_type', paged.payment_type,
          'void_status', case
            when paged.voided_at is not null then 'voided'
            when exists (
              select 1
              from public.voids v
              where v.ref_type = paged.void_ref_type and v.ref_id = paged.id and v.status = 'pending'
            ) then 'pending'
            else 'none'
          end
        ))
        order by paged.created_at desc, paged.id desc
      )
      from (
        select f.*
        from filtered f
        order by f.created_at desc, f.id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    ),
    (
      select jsonb_build_object('amount', coalesce(sum(f.amount), 0), 'count', count(*))
      from filtered f
      where f.voided_at is null
    )
  into total, items, totals;

  return app.page_json(items, total, bounds.page, bounds.page_size) || jsonb_build_object('totals', totals);
end;
$$;

create function api.quote_walk_in_sale(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.quote_walk_in_sale(body)
$$;

create function api.create_walk_in_sale(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_walk_in_sale(body)
$$;

create function api.list_sales(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_sales(query)
$$;

revoke all on app.sale_v from public, anon, authenticated;

revoke execute on function
  app.validate_walk_in_sale(jsonb, boolean),
  app.prepare_sale(jsonb),
  app.quote_sale(jsonb),
  app.get_sale(uuid),
  app.record_sale(jsonb)
from public, anon, authenticated;

revoke execute on function
  app.quote_walk_in_sale(jsonb),
  app.create_walk_in_sale(jsonb),
  app.list_sales(jsonb),
  api.quote_walk_in_sale(jsonb),
  api.create_walk_in_sale(jsonb),
  api.list_sales(jsonb)
from public, anon;

grant execute on function
  app.quote_walk_in_sale(jsonb),
  app.create_walk_in_sale(jsonb),
  app.list_sales(jsonb),
  api.quote_walk_in_sale(jsonb),
  api.create_walk_in_sale(jsonb),
  api.list_sales(jsonb)
to authenticated;

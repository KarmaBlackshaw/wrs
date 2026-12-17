create or replace function app.update_product(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  product_name text;
  product_kind text;
  product_container_type text;
  is_product_active boolean;
  has_fields boolean;
  variation_label_text text;
  current_product public.products;
  parent_name text;
  new_name text;
  new_label text;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_exists(body, 'name') then
    product_name := case when jsonb_typeof(body -> 'name') = 'string' then app.js_trim(body ->> 'name') end;

    if product_name is null or char_length(product_name) not between 1 and 255 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'name'));
    end if;
  end if;

  if jsonb_exists(body, 'kind') then
    product_kind := case when jsonb_typeof(body -> 'kind') = 'string' then body ->> 'kind' end;

    if product_kind is null or not product_kind = any (enum_range(null::public.product_kind)::text[]) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
    end if;
  end if;

  if jsonb_exists(body, 'containerType') then
    product_container_type := case when jsonb_typeof(body -> 'containerType') = 'string' then body ->> 'containerType' end;

    if jsonb_typeof(body -> 'containerType') <> 'null' and (product_container_type is null or not product_container_type = any (array['round', 'slim'])) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'containerType'));
    end if;
  end if;

  if jsonb_exists(body, 'variationLabel') then
    variation_label_text := case when jsonb_typeof(body -> 'variationLabel') = 'string' then app.js_trim(body ->> 'variationLabel') end;

    if variation_label_text is null or char_length(variation_label_text) not between 1 and 255 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'variationLabel'));
    end if;
  end if;

  if jsonb_exists(body, 'active') then
    if jsonb_typeof(body -> 'active') <> 'boolean' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
    end if;

    is_product_active := (body ->> 'active')::boolean;
  end if;

  select p.* into current_product from public.products p where p.id = update_product.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', update_product.id));
  end if;

  if product_container_type is not null then
    perform app.require_container_type(product_container_type);
  end if;

  if current_product.parent_id is not null then
    select p.name into parent_name from public.products p where p.id = current_product.parent_id;
    new_label := coalesce(variation_label_text, current_product.variation_label);
    new_name := parent_name || ' - ' || new_label;

    if jsonb_exists(body, 'name') then
      perform app.raise_error(400, 'validation', 'Rename a variation through its label.', jsonb_build_object('field', 'name'));
    end if;

    if char_length(new_name) > 255 then
      perform app.raise_error(400, 'validation', 'The product name and variation label are too long together.', jsonb_build_object('field', 'variationLabel'));
    end if;

    if exists (
      select 1 from public.products s
      where s.parent_id = current_product.parent_id and s.id <> current_product.id and lower(s.variation_label) = lower(new_label)
    ) then
      perform app.raise_error(422, 'validation', 'This product already has a variation with that label.', jsonb_build_object('field', 'variationLabel'));
    end if;
  elsif variation_label_text is not null then
    perform app.raise_error(400, 'validation', 'Only a variation has a label.', jsonb_build_object('field', 'variationLabel'));
  elsif product_name is not null and exists (
    select 1 from public.products s where s.parent_id = update_product.id and char_length(product_name || ' - ' || s.variation_label) > 255
  ) then
    perform app.raise_error(400, 'validation', 'The product name and a variation label are too long together.', jsonb_build_object('field', 'name'));
  end if;

  has_fields := jsonb_exists_any(body, array['name', 'kind', 'containerType', 'active', 'variationLabel']);

  if has_fields then
    update public.products p
    set
      name = case
        when current_product.parent_id is not null then new_name
        when jsonb_exists(body, 'name') then product_name
        else p.name
      end,
      variation_label = case when current_product.parent_id is not null then new_label else p.variation_label end,
      kind = case when jsonb_exists(body, 'kind') then product_kind::public.product_kind else p.kind end,
      container_type = case when jsonb_exists(body, 'containerType') then product_container_type else p.container_type end,
      active = case when jsonb_exists(body, 'active') then is_product_active else p.active end
    where p.id = update_product.id;

    if current_product.parent_id is null and jsonb_exists(body, 'name') then
      update public.products s
      set name = product_name || ' - ' || s.variation_label
      where s.parent_id = update_product.id;
    end if;
  end if;

  return app.product_json(update_product.id);
end;
$$;

create function app.pricing_effective_from(body jsonb)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  effective_text text;
begin
  if not jsonb_exists(body, 'effectiveFrom') then
    return date_trunc('milliseconds', app.now());
  end if;

  effective_text := case when jsonb_typeof(body -> 'effectiveFrom') = 'string' then body ->> 'effectiveFrom' end;

  if effective_text is null
    or effective_text !~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$'
    or not pg_input_is_valid(effective_text, 'timestamptz')
  then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'effectiveFrom'));
  end if;

  return date_trunc('milliseconds', effective_text::timestamptz);
end;
$$;

create function app.pricing_customer_type(body jsonb, is_required boolean)
returns public.price_audience
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  type_text text;
begin
  if not jsonb_exists(body, 'customerType') or jsonb_typeof(body -> 'customerType') = 'null' then
    if is_required then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerType'));
    end if;

    return null;
  end if;

  type_text := case when jsonb_typeof(body -> 'customerType') = 'string' then body ->> 'customerType' end;

  if type_text is null or not type_text = any (enum_range(null::public.price_audience)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerType'));
  end if;

  return type_text::public.price_audience;
end;
$$;

create function app.create_variation(product_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  label_text text;
  parent public.products;
  variation_id uuid := gen_random_uuid();
  variation_name text;
  now_ms timestamptz := date_trunc('milliseconds', app.now());
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  label_text := case when jsonb_typeof(body -> 'label') = 'string' then app.js_trim(body ->> 'label') end;

  if label_text is null or char_length(label_text) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'label'));
  end if;

  if not app.is_json_number(body -> 'price', -2147483648, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'price'));
  end if;

  select p.* into parent from public.products p where p.id = create_variation.product_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', create_variation.product_id));
  end if;

  if parent.parent_id is not null then
    perform app.raise_error(422, 'validation', 'A variation can''t have its own variations.', jsonb_build_object('field', 'productId'));
  end if;

  variation_name := parent.name || ' - ' || label_text;

  if char_length(variation_name) > 255 then
    perform app.raise_error(400, 'validation', 'The product name and variation label are too long together.', jsonb_build_object('field', 'label'));
  end if;

  if exists (
    select 1 from public.products s where s.parent_id = parent.id and lower(s.variation_label) = lower(label_text)
  ) then
    perform app.raise_error(422, 'validation', 'This product already has a variation with that label.', jsonb_build_object('field', 'label'));
  end if;

  insert into public.products (id, created_at, name, kind, container_type, parent_id, variation_label)
  values (variation_id, now_ms, variation_name, parent.kind, parent.container_type, parent.id, label_text);

  insert into public.prices (product_id, amount, effective_from)
  values (variation_id, (body -> 'price')::numeric::integer, now_ms);

  insert into public.product_usages (product_id, consumable_id, qty_per_unit)
  select variation_id, u.consumable_id, u.qty_per_unit
  from public.product_usages u
  where u.product_id = parent.id;

  return app.product_json(variation_id);
end;
$$;

create function app.list_price_tiers(product_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  if not exists (select 1 from public.products p where p.id = list_price_tiers.product_id) then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', list_price_tiers.product_id));
  end if;

  return (
    select coalesce(jsonb_agg(app.price_tier_json(t.id) order by t.customer_type nulls first, t.min_qty, t.effective_from), '[]'::jsonb)
    from public.price_tiers t
    where t.product_id = list_price_tiers.product_id
      and t.amount is not null
      and (
        t.effective_from > date_trunc('milliseconds', app.now())
        or t.effective_from = (
          select max(c.effective_from)
          from public.price_tiers c
          where c.product_id = t.product_id
            and c.customer_type is not distinct from t.customer_type
            and c.min_qty = t.min_qty
            and c.effective_from <= date_trunc('milliseconds', app.now())
        )
      )
  );
end;
$$;

create function app.set_price_tier(product_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tier_customer_type public.price_audience;
  tier_effective_from timestamptz;
  tier_id uuid;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  tier_customer_type := app.pricing_customer_type(body, false);

  if not app.is_json_number(body -> 'minQty', 1, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'minQty'));
  end if;

  if tier_customer_type is null and (body ->> 'minQty')::numeric < 2 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'minQty'));
  end if;

  if not app.is_json_number(body -> 'amount', 0, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'amount'));
  end if;

  tier_effective_from := app.pricing_effective_from(body);

  perform 1 from public.products p where p.id = set_price_tier.product_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', set_price_tier.product_id));
  end if;

  insert into public.price_tiers (product_id, customer_type, min_qty, amount, effective_from)
  values (set_price_tier.product_id, tier_customer_type, (body ->> 'minQty')::numeric::integer, (body -> 'amount')::numeric::integer, tier_effective_from)
  on conflict on constraint price_tiers_version_unique do update set amount = excluded.amount
  returning id into tier_id;

  return app.price_tier_json(tier_id);
end;
$$;

create function app.remove_price_tier(product_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tier_customer_type public.price_audience;
  tier_min_qty integer;
  tier_effective_from timestamptz;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  tier_customer_type := app.pricing_customer_type(body, false);

  if not app.is_json_number(body -> 'minQty', 1, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'minQty'));
  end if;

  tier_min_qty := (body ->> 'minQty')::numeric::integer;
  tier_effective_from := app.pricing_effective_from(body);

  perform 1 from public.products p where p.id = remove_price_tier.product_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', remove_price_tier.product_id));
  end if;

  if not exists (
    select 1 from public.price_tiers t
    where t.product_id = remove_price_tier.product_id and t.customer_type is not distinct from tier_customer_type and t.min_qty = tier_min_qty
  ) then
    perform app.raise_error(404, 'not_found', 'Price tier not found.', jsonb_build_object('productId', remove_price_tier.product_id));
  end if;

  insert into public.price_tiers (product_id, customer_type, min_qty, amount, effective_from)
  values (remove_price_tier.product_id, tier_customer_type, tier_min_qty, null, tier_effective_from)
  on conflict on constraint price_tiers_version_unique do update set amount = null;

  return jsonb_build_object('productId', remove_price_tier.product_id, 'customerType', tier_customer_type, 'minQty', tier_min_qty);
end;
$$;

create function app.customer_pricing(customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  buyer public.customers;
begin
  perform app.require_role('owner');

  select c.* into buyer from public.customers c where c.id = customer_pricing.customer_id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Customer not found.', jsonb_build_object('id', customer_pricing.customer_id));
  end if;

  return jsonb_build_object(
    'customerType', buyer.customer_type,
    'prices', coalesce(
      (
        select jsonb_agg(
          app.camel_keys(jsonb_build_object(
            'customer_id', cp.customer_id,
            'product_id', cp.product_id,
            'product_name', p.name,
            'amount', cp.amount,
            'effective_from', app.iso(cp.effective_from)
          ))
          order by p.name, cp.effective_from
        )
        from public.customer_prices cp
        join public.products p on p.id = cp.product_id
        where cp.customer_id = customer_pricing.customer_id
          and cp.amount is not null
          and (
            cp.effective_from > date_trunc('milliseconds', app.now())
            or cp.effective_from = (
              select max(c.effective_from)
              from public.customer_prices c
              where c.customer_id = cp.customer_id and c.product_id = cp.product_id and c.effective_from <= date_trunc('milliseconds', app.now())
            )
          )
      ),
      '[]'::jsonb
    )
  );
end;
$$;

create function app.set_customer_type(customer_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_type public.price_audience;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  next_type := app.pricing_customer_type(body, true);

  perform 1 from public.customers c where c.id = set_customer_type.customer_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Customer not found.', jsonb_build_object('id', set_customer_type.customer_id));
  end if;

  update public.customers c set customer_type = next_type where c.id = set_customer_type.customer_id;

  return jsonb_build_object('customerId', set_customer_type.customer_id, 'customerType', next_type);
end;
$$;

create function app.set_customer_price(customer_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_product_id uuid;
  price_effective_from timestamptz;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  target_product_id := app.require_uuid(body -> 'productId', 'productId');

  if not app.is_json_number(body -> 'amount', 0, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'amount'));
  end if;

  price_effective_from := app.pricing_effective_from(body);

  perform 1 from public.customers c where c.id = set_customer_price.customer_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Customer not found.', jsonb_build_object('id', set_customer_price.customer_id));
  end if;

  if not exists (select 1 from public.products p where p.id = target_product_id) then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', target_product_id));
  end if;

  insert into public.customer_prices (customer_id, product_id, amount, effective_from)
  values (set_customer_price.customer_id, target_product_id, (body -> 'amount')::numeric::integer, price_effective_from)
  on conflict on constraint customer_prices_pkey do update set amount = excluded.amount;

  return (
    select app.camel_keys(jsonb_build_object(
      'customer_id', cp.customer_id,
      'product_id', cp.product_id,
      'product_name', p.name,
      'amount', cp.amount,
      'effective_from', app.iso(cp.effective_from)
    ))
    from public.customer_prices cp
    join public.products p on p.id = cp.product_id
    where cp.customer_id = set_customer_price.customer_id and cp.product_id = target_product_id and cp.effective_from = price_effective_from
  );
end;
$$;

create function app.remove_customer_price(customer_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_product_id uuid;
  price_effective_from timestamptz;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  target_product_id := app.require_uuid(body -> 'productId', 'productId');
  price_effective_from := app.pricing_effective_from(body);

  perform 1 from public.customers c where c.id = remove_customer_price.customer_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Customer not found.', jsonb_build_object('id', remove_customer_price.customer_id));
  end if;

  if not exists (
    select 1 from public.customer_prices cp where cp.customer_id = remove_customer_price.customer_id and cp.product_id = target_product_id
  ) then
    perform app.raise_error(404, 'not_found', 'Customer price not found.', jsonb_build_object('productId', target_product_id));
  end if;

  insert into public.customer_prices (customer_id, product_id, amount, effective_from)
  values (remove_customer_price.customer_id, target_product_id, null, price_effective_from)
  on conflict on constraint customer_prices_pkey do update set amount = null;

  return jsonb_build_object('customerId', remove_customer_price.customer_id, 'productId', target_product_id);
end;
$$;

create function api.create_variation(product_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_variation(product_id, body)
$$;

create function api.list_price_tiers(product_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_price_tiers(product_id)
$$;

create function api.set_price_tier(product_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_price_tier(product_id, body)
$$;

create function api.remove_price_tier(product_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.remove_price_tier(product_id, body)
$$;

create function api.get_customer_pricing(customer_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.customer_pricing(customer_id)
$$;

create function api.set_customer_type(customer_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_customer_type(customer_id, body)
$$;

create function api.set_customer_price(customer_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_customer_price(customer_id, body)
$$;

create function api.remove_customer_price(customer_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.remove_customer_price(customer_id, body)
$$;

revoke execute on function app.pricing_effective_from(jsonb) from public, anon, authenticated;
revoke execute on function app.pricing_customer_type(jsonb, boolean) from public, anon, authenticated;
revoke execute on function app.create_variation(uuid, jsonb) from public, anon;
revoke execute on function app.list_price_tiers(uuid) from public, anon;
revoke execute on function app.set_price_tier(uuid, jsonb) from public, anon;
revoke execute on function app.remove_price_tier(uuid, jsonb) from public, anon;
revoke execute on function app.customer_pricing(uuid) from public, anon;
revoke execute on function app.set_customer_type(uuid, jsonb) from public, anon;
revoke execute on function app.set_customer_price(uuid, jsonb) from public, anon;
revoke execute on function app.remove_customer_price(uuid, jsonb) from public, anon;
revoke execute on function api.create_variation(uuid, jsonb) from public, anon;
revoke execute on function api.list_price_tiers(uuid) from public, anon;
revoke execute on function api.set_price_tier(uuid, jsonb) from public, anon;
revoke execute on function api.remove_price_tier(uuid, jsonb) from public, anon;
revoke execute on function api.get_customer_pricing(uuid) from public, anon;
revoke execute on function api.set_customer_type(uuid, jsonb) from public, anon;
revoke execute on function api.set_customer_price(uuid, jsonb) from public, anon;
revoke execute on function api.remove_customer_price(uuid, jsonb) from public, anon;

grant execute on function app.create_variation(uuid, jsonb) to authenticated;
grant execute on function app.list_price_tiers(uuid) to authenticated;
grant execute on function app.set_price_tier(uuid, jsonb) to authenticated;
grant execute on function app.remove_price_tier(uuid, jsonb) to authenticated;
grant execute on function app.customer_pricing(uuid) to authenticated;
grant execute on function app.set_customer_type(uuid, jsonb) to authenticated;
grant execute on function app.set_customer_price(uuid, jsonb) to authenticated;
grant execute on function app.remove_customer_price(uuid, jsonb) to authenticated;
grant execute on function api.create_variation(uuid, jsonb) to authenticated;
grant execute on function api.list_price_tiers(uuid) to authenticated;
grant execute on function api.set_price_tier(uuid, jsonb) to authenticated;
grant execute on function api.remove_price_tier(uuid, jsonb) to authenticated;
grant execute on function api.get_customer_pricing(uuid) to authenticated;
grant execute on function api.set_customer_type(uuid, jsonb) to authenticated;
grant execute on function api.set_customer_price(uuid, jsonb) to authenticated;
grant execute on function api.remove_customer_price(uuid, jsonb) to authenticated;

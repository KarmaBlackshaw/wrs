create function app.is_json_number(v jsonb, min_value numeric, max_value numeric, is_integer boolean default false)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  n numeric;
begin
  if jsonb_typeof(v) is distinct from 'number' then
    return false;
  end if;

  n := (v #>> '{}')::numeric;

  return n >= coalesce(min_value, n) and n <= coalesce(max_value, n) and (not is_integer or n = trunc(n));
end;
$$;

create function app.is_uuid(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value ~* '^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
$$;

create function app.js_trim(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(value, '^[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+|[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+$', '', 'g');
$$;

create function app.require_uuid(value jsonb, field text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if jsonb_typeof(value) is distinct from 'string' or not app.is_uuid(value #>> '{}') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  return (value #>> '{}')::uuid;
end;
$$;

create function app.setting_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'rider.dailyQuota', 'rider.incentivePerContainer', 'pay.frequency', 'pay.baseRate', 'pay.deductionCapPct',
    'loan.interestRatePct', 'loan.interestMethod', 'loan.maxAmount', 'loan.maxTermMonths', 'customer.creditLimit',
    'void.approvalThreshold', 'water.tdsRangePpm', 'labTest.reminderDays', 'digest.sendTime', 'pto.daysPerYear'
  ]
$$;

create function app.value_at(key text, at timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.value
  from public.settings s
  where s.key = value_at.key and s.effective_from <= date_trunc('milliseconds', value_at.at)
  order by s.effective_from desc
  limit 1
$$;

create function app.require_value_at(key text, at timestamptz)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  setting_value jsonb := app.value_at(require_value_at.key, require_value_at.at);
begin
  if setting_value is null then
    perform app.raise_error(422, 'setting.not_set', format('Setting %s is not set.', require_value_at.key), jsonb_build_object('key', require_value_at.key));
  end if;

  return setting_value;
end;
$$;

create function app.price_at(product_id uuid, at timestamptz)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select p.amount
  from public.prices p
  where p.product_id = price_at.product_id and p.effective_from <= date_trunc('milliseconds', price_at.at)
  order by p.effective_from desc
  limit 1
$$;

create function app.setting_entry(key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with history as (
    select s.value, s.effective_from
    from public.settings s
    where s.key = setting_entry.key
  ),
  current_entry as (
    select h.value, h.effective_from
    from history h
    where h.effective_from <= date_trunc('milliseconds', app.now())
    order by h.effective_from desc
    limit 1
  )
  select app.camel_keys(jsonb_build_object(
    'key', setting_entry.key,
    'value', (select c.value from current_entry c),
    'effective_from', (select app.manila_date(c.effective_from)::text from current_entry c),
    'history', coalesce(
      (
        select jsonb_agg(jsonb_build_object('value', h.value, 'effectiveFrom', app.manila_date(h.effective_from)::text) order by h.effective_from desc)
        from history h
      ),
      '[]'::jsonb
    )
  ))
$$;

create function app.list_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return (
    select coalesce(jsonb_agg(app.setting_entry(k.key) order by k.ordinality), '[]'::jsonb)
    from unnest(app.setting_keys()) with ordinality as k (key, ordinality)
  );
end;
$$;

create function app.create_setting(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  setting_key text;
  setting_value jsonb;
  effective_text text;
  normalized jsonb;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  setting_key := case when jsonb_typeof(body -> 'key') = 'string' then body ->> 'key' end;

  if setting_key is null or not setting_key = any (app.setting_keys()) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'key'));
  end if;

  effective_text := case when jsonb_typeof(body -> 'effectiveFrom') = 'string' then body ->> 'effectiveFrom' end;

  if effective_text is null or effective_text !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(effective_text, 'date') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'effectiveFrom'));
  end if;

  setting_value := body -> 'value';

  normalized := case setting_key
    when 'rider.dailyQuota' then
      case when app.is_json_number(setting_value, 0, null, true) then setting_value end
    when 'rider.incentivePerContainer' then
      case when app.is_json_number(setting_value, 0, 2147483647, true) then setting_value end
    when 'loan.maxAmount' then
      case when app.is_json_number(setting_value, 0, 2147483647, true) then setting_value end
    when 'customer.creditLimit' then
      case when app.is_json_number(setting_value, 0, 2147483647, true) then setting_value end
    when 'void.approvalThreshold' then
      case when app.is_json_number(setting_value, 0, 2147483647, true) then setting_value end
    when 'pay.frequency' then
      case when jsonb_typeof(setting_value) = 'string' and (setting_value #>> '{}') = any (enum_range(null::public.pay_frequency)::text[]) then setting_value end
    when 'loan.interestMethod' then
      case when jsonb_typeof(setting_value) = 'string' and (setting_value #>> '{}') = any (enum_range(null::public.loan_method)::text[]) then setting_value end
    when 'pay.baseRate' then
      case
        when jsonb_typeof(setting_value) = 'object'
          and app.is_json_number(setting_value -> 'rider', 0, 2147483647, true)
          and app.is_json_number(setting_value -> 'cashier', 0, 2147483647, true)
          and app.is_json_number(setting_value -> 'washer', 0, 2147483647, true)
          and app.is_json_number(setting_value -> 'helper', 0, 2147483647, true)
        then jsonb_build_object(
          'rider', setting_value -> 'rider',
          'cashier', setting_value -> 'cashier',
          'washer', setting_value -> 'washer',
          'helper', setting_value -> 'helper'
        )
      end
    when 'pay.deductionCapPct' then
      case when app.is_json_number(setting_value, 0, 100) then setting_value end
    when 'loan.interestRatePct' then
      case when app.is_json_number(setting_value, 0, null) then setting_value end
    when 'loan.maxTermMonths' then
      case when app.is_json_number(setting_value, 1, null, true) then setting_value end
    when 'labTest.reminderDays' then
      case when app.is_json_number(setting_value, 0, null, true) then setting_value end
    when 'pto.daysPerYear' then
      case when app.is_json_number(setting_value, 0, null, true) then setting_value end
    when 'water.tdsRangePpm' then
      case
        when jsonb_typeof(setting_value) = 'object'
          and app.is_json_number(setting_value -> 'min', 0, null)
          and app.is_json_number(setting_value -> 'max', 0, null)
          and (setting_value ->> 'max')::numeric >= (setting_value ->> 'min')::numeric
        then jsonb_build_object('min', setting_value -> 'min', 'max', setting_value -> 'max')
      end
    when 'digest.sendTime' then
      case when jsonb_typeof(setting_value) = 'string' and (setting_value #>> '{}') ~ '^([01]\d|2[0-3]):[0-5]\d$' then setting_value end
  end;

  if normalized is null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'value'));
  end if;

  insert into public.settings (key, value, effective_from)
  values (setting_key, normalized, app.manila_day_start(effective_text::date))
  on conflict (key, effective_from) do update set value = excluded.value;

  return app.setting_entry(setting_key);
end;
$$;

create function app.require_container_type(code text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.container_types ct where ct.code = require_container_type.code) then
    perform app.raise_error(
      422,
      'reference.not_found',
      format('Container type %s does not exist.', require_container_type.code),
      jsonb_build_object('field', 'containerType')
    );
  end if;
end;
$$;

create function app.container_type_json(ct public.container_types)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object('code', ct.code, 'deliverable', ct.deliverable, 'deposit_amount', ct.deposit_amount))
$$;

create function app.list_container_types()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.actor();

  return (
    select coalesce(jsonb_agg(app.container_type_json(ct) order by ct.code collate "und-x-icu"), '[]'::jsonb)
    from public.container_types ct
  );
end;
$$;

create function app.update_container_type(code text, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  container_type public.container_types;
begin
  perform app.require_role('owner');

  if update_container_type.code is null or not update_container_type.code = any (array['round', 'slim']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'code'));
  end if;

  if jsonb_typeof(body) is distinct from 'object' or not app.is_json_number(body -> 'depositAmount', -2147483648, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'depositAmount'));
  end if;

  perform 1 from public.container_types ct where ct.code = update_container_type.code for update;

  if not found then
    perform app.raise_error(404, 'not_found', format('Container type %s does not exist.', update_container_type.code));
  end if;

  update public.container_types ct
  set deposit_amount = (body -> 'depositAmount')::numeric::integer
  where ct.code = update_container_type.code
  returning ct.* into container_type;

  return app.container_type_json(container_type);
end;
$$;

create function app.product_json(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'kind', p.kind,
    'container_type', p.container_type,
    'active', p.active,
    'current_price', app.price_at(p.id, app.now()),
    'upcoming_prices', coalesce(
      (
        select jsonb_agg(jsonb_build_object('amount', pr.amount, 'effectiveFrom', app.iso(pr.effective_from)) order by pr.effective_from)
        from public.prices pr
        where pr.product_id = p.id and pr.effective_from > date_trunc('milliseconds', app.now())
      ),
      '[]'::jsonb
    ),
    'created_at', app.iso(p.created_at),
    'updated_at', app.iso(p.updated_at)
  ))
  from public.products p
  where p.id = product_json.id
$$;

create function app.list_products(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  include_inactive_text text := nullif(query ->> 'includeInactive', '');
  should_include_inactive boolean;
begin
  if include_inactive_text is not null and not include_inactive_text = any (array['yes', 'no']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'includeInactive'));
  end if;

  should_include_inactive := include_inactive_text = 'yes';

  if should_include_inactive and actor.active_role <> 'owner' then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  return (
    select coalesce(jsonb_agg(app.product_json(p.id) order by p.created_at, p.id), '[]'::jsonb)
    from public.products p
    where should_include_inactive or p.active
  );
end;
$$;

create function app.list_product_prices(product_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  if not exists (select 1 from public.products p where p.id = list_product_prices.product_id) then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', list_product_prices.product_id));
  end if;

  return (
    select coalesce(
      jsonb_agg(
        app.camel_keys(jsonb_build_object('product_id', pr.product_id, 'amount', pr.amount, 'effective_from', app.iso(pr.effective_from)))
        order by pr.effective_from desc
      ),
      '[]'::jsonb
    )
    from public.prices pr
    where pr.product_id = list_product_prices.product_id
  );
end;
$$;

create function app.create_product(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  product_name text;
  product_kind text;
  product_container_type text;
  product_id uuid := gen_random_uuid();
  now_ms timestamptz := date_trunc('milliseconds', app.now());
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  product_name := case when jsonb_typeof(body -> 'name') = 'string' then app.js_trim(body ->> 'name') end;

  if product_name is null or char_length(product_name) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'name'));
  end if;

  product_kind := case when jsonb_typeof(body -> 'kind') = 'string' then body ->> 'kind' end;

  if product_kind is null or not product_kind = any (enum_range(null::public.product_kind)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
  end if;

  if jsonb_exists(body, 'containerType') then
    product_container_type := case when jsonb_typeof(body -> 'containerType') = 'string' then body ->> 'containerType' end;

    if product_container_type is null or not product_container_type = any (array['round', 'slim']) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'containerType'));
    end if;
  end if;

  if not app.is_json_number(body -> 'price', -2147483648, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'price'));
  end if;

  if product_container_type is not null then
    perform app.require_container_type(product_container_type);
  end if;

  insert into public.products (id, created_at, name, kind, container_type)
  values (product_id, now_ms, product_name, product_kind::public.product_kind, product_container_type);

  insert into public.prices (product_id, amount, effective_from)
  values (product_id, (body -> 'price')::numeric::integer, now_ms);

  return app.product_json(product_id);
end;
$$;

create function app.update_product(id uuid, body jsonb)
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

  if jsonb_exists(body, 'active') then
    if jsonb_typeof(body -> 'active') <> 'boolean' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
    end if;

    is_product_active := (body ->> 'active')::boolean;
  end if;

  perform 1 from public.products p where p.id = update_product.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', update_product.id));
  end if;

  if product_container_type is not null then
    perform app.require_container_type(product_container_type);
  end if;

  has_fields := jsonb_exists_any(body, array['name', 'kind', 'containerType', 'active']);

  if has_fields then
    update public.products p
    set
      name = case when jsonb_exists(body, 'name') then product_name else p.name end,
      kind = case when jsonb_exists(body, 'kind') then product_kind::public.product_kind else p.kind end,
      container_type = case when jsonb_exists(body, 'containerType') then product_container_type else p.container_type end,
      active = case when jsonb_exists(body, 'active') then is_product_active else p.active end
    where p.id = update_product.id;
  end if;

  return app.product_json(update_product.id);
end;
$$;

create function app.create_price(product_id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  effective_text text;
  price_effective_from timestamptz;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if not app.is_json_number(body -> 'amount', -2147483648, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'amount'));
  end if;

  effective_text := case when jsonb_typeof(body -> 'effectiveFrom') = 'string' then body ->> 'effectiveFrom' end;

  if effective_text is null
    or effective_text !~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$'
    or not pg_input_is_valid(effective_text, 'timestamptz')
  then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'effectiveFrom'));
  end if;

  perform 1 from public.products p where p.id = create_price.product_id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Product not found.', jsonb_build_object('id', create_price.product_id));
  end if;

  price_effective_from := date_trunc('milliseconds', effective_text::timestamptz);

  insert into public.prices (product_id, amount, effective_from)
  values (create_price.product_id, (body -> 'amount')::numeric::integer, price_effective_from)
  on conflict on constraint prices_pkey do update set amount = excluded.amount;

  return (
    select app.camel_keys(jsonb_build_object('product_id', pr.product_id, 'amount', pr.amount, 'effective_from', app.iso(pr.effective_from)))
    from public.prices pr
    where pr.product_id = create_price.product_id and pr.effective_from = price_effective_from
  );
end;
$$;

create function api.list_settings()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_settings()
$$;

create function api.create_setting(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_setting(body)
$$;

create function api.list_container_types()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_container_types()
$$;

create function api.update_container_type(code text, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_container_type(code, body)
$$;

create function api.list_products(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_products(query)
$$;

create function api.list_product_prices(product_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_product_prices(product_id)
$$;

create function api.create_product(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_product(body)
$$;

create function api.update_product(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_product(id, body)
$$;

create function api.create_price(product_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_price(product_id, body)
$$;

revoke execute on function app.is_json_number(jsonb, numeric, numeric, boolean) from public, anon, authenticated;
revoke execute on function app.is_uuid(text) from public, anon, authenticated;
revoke execute on function app.js_trim(text) from public, anon, authenticated;
revoke execute on function app.require_uuid(jsonb, text) from public, anon, authenticated;
revoke execute on function app.setting_keys() from public, anon, authenticated;
revoke execute on function app.value_at(text, timestamptz) from public, anon, authenticated;
revoke execute on function app.require_value_at(text, timestamptz) from public, anon, authenticated;
revoke execute on function app.price_at(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function app.setting_entry(text) from public, anon, authenticated;
revoke execute on function app.require_container_type(text) from public, anon, authenticated;
revoke execute on function app.container_type_json(public.container_types) from public, anon, authenticated;
revoke execute on function app.product_json(uuid) from public, anon, authenticated;
revoke execute on function app.list_settings() from public, anon;
revoke execute on function app.create_setting(jsonb) from public, anon;
revoke execute on function app.list_container_types() from public, anon;
revoke execute on function app.update_container_type(text, jsonb) from public, anon;
revoke execute on function app.list_products(jsonb) from public, anon;
revoke execute on function app.list_product_prices(uuid) from public, anon;
revoke execute on function app.create_product(jsonb) from public, anon;
revoke execute on function app.update_product(uuid, jsonb) from public, anon;
revoke execute on function app.create_price(uuid, jsonb) from public, anon;
revoke execute on function api.list_settings() from public, anon;
revoke execute on function api.create_setting(jsonb) from public, anon;
revoke execute on function api.list_container_types() from public, anon;
revoke execute on function api.update_container_type(text, jsonb) from public, anon;
revoke execute on function api.list_products(jsonb) from public, anon;
revoke execute on function api.list_product_prices(uuid) from public, anon;
revoke execute on function api.create_product(jsonb) from public, anon;
revoke execute on function api.update_product(uuid, jsonb) from public, anon;
revoke execute on function api.create_price(uuid, jsonb) from public, anon;

grant execute on function app.list_settings() to authenticated;
grant execute on function app.create_setting(jsonb) to authenticated;
grant execute on function app.list_container_types() to authenticated;
grant execute on function app.update_container_type(text, jsonb) to authenticated;
grant execute on function app.list_products(jsonb) to authenticated;
grant execute on function app.list_product_prices(uuid) to authenticated;
grant execute on function app.create_product(jsonb) to authenticated;
grant execute on function app.update_product(uuid, jsonb) to authenticated;
grant execute on function app.create_price(uuid, jsonb) to authenticated;
grant execute on function api.list_settings() to authenticated;
grant execute on function api.create_setting(jsonb) to authenticated;
grant execute on function api.list_container_types() to authenticated;
grant execute on function api.update_container_type(text, jsonb) to authenticated;
grant execute on function api.list_products(jsonb) to authenticated;
grant execute on function api.list_product_prices(uuid) to authenticated;
grant execute on function api.create_product(jsonb) to authenticated;
grant execute on function api.update_product(uuid, jsonb) to authenticated;
grant execute on function api.create_price(uuid, jsonb) to authenticated;

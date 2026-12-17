begin;
create extension if not exists pgtap with schema extensions;

select plan(225);

create temp table cat_people (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into cat_people (label, username)
select p.label, 'Cat_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('owner'), ('cashier'), ('dual'), ('inactive'), ('noroles')) as p (label);

create temp table cat_products (
  label text primary key,
  id uuid not null
);

insert into cat_products (label, id)
select p.label, p.id
from (select gen_random_uuid() as u1, gen_random_uuid() as u2) as pair
cross join lateral (values ('A', least(pair.u1, pair.u2)), ('B', greatest(pair.u1, pair.u2))) as p (label, id);

insert into cat_products (label, id) values ('C', gen_random_uuid()), ('D', gen_random_uuid()), ('MISSING', gen_random_uuid());

create function pg_temp.pid(person_label text)
returns uuid
language sql
stable
as $$
  select p.id from cat_people p where p.label = person_label
$$;

create function pg_temp.prod(product_label text)
returns uuid
language sql
stable
as $$
  select p.id from cat_products p where p.label = product_label
$$;

create function pg_temp.error_of(statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;
  return jsonb_build_object('state', null::text);
exception
  when others then
    get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
    return case
      when error_state = 'PGRST' then jsonb_build_object(
        'state', error_state,
        'code', error_message::jsonb ->> 'code',
        'message', error_message::jsonb ->> 'message',
        'status', error_detail::jsonb -> 'status',
        'details', (error_message::jsonb ->> 'details')::jsonb
      )
      else jsonb_build_object('state', error_state)
    end;
end;
$$;

create function pg_temp.outcome(statement text)
returns text
language plpgsql
as $$
declare
  result jsonb := pg_temp.error_of(statement);
begin
  return case
    when result ->> 'state' is null then 'ok'
    else coalesce(result #>> '{details,field}', result ->> 'code', result ->> 'state')
  end;
end;
$$;

create function pg_temp.as_definer_caller(p_id uuid, p_role text default null)
returns void
language plpgsql
as $$
begin
  perform pg_temp.as_employee(p_id, p_role);
  set local role postgres;
end;
$$;

create function pg_temp.product_labels(result jsonb)
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(f.label order by e.ordinality), '[]'::jsonb)
  from jsonb_array_elements(result) with ordinality as e (item, ordinality)
  join cat_products f on f.id = (e.item ->> 'id')::uuid
$$;

create function pg_temp.entry_of(result jsonb, setting_key text)
returns jsonb
language sql
stable
as $$
  select e.item from jsonb_array_elements(result) as e (item) where e.item ->> 'key' = setting_key
$$;

grant select on cat_people, cat_products to authenticated, anon;
grant execute on function pg_temp.pid(text), pg_temp.prod(text), pg_temp.error_of(text), pg_temp.outcome(text), pg_temp.product_labels(jsonb), pg_temp.entry_of(jsonb, text), pg_temp.as_definer_caller(uuid, text) to authenticated, anon;

do $$
declare
  person record;
begin
  for person in select p.id, p.username, p.label from cat_people p loop
    perform app.auth_user_create(person.id, person.username, 'pass-' || person.label);
  end loop;

  insert into public.employees (id, username, hire_date, first_name, last_name, active)
  select p.id, p.username, date '2026-01-05', initcap(p.label), 'Tester', p.label <> 'inactive'
  from cat_people p;

  insert into public.employee_roles (employee_id, role)
  select pg_temp.pid(held.label), held.role::public.role
  from (values ('owner', 'owner'), ('cashier', 'cashier'), ('dual', 'cashier'), ('dual', 'owner'), ('inactive', 'owner')) as held (label, role);

  perform set_config('wrs.now', '2026-03-10T00:00:00.0006Z', true);

  delete from public.settings where key = any (app.setting_keys() || array['zz.unknown']);

  insert into public.settings (key, value, effective_from) values
    ('rider.dailyQuota', '100', '2025-12-31T16:00:00Z'),
    ('rider.dailyQuota', '150', '2026-03-10T00:00:00Z'),
    ('rider.dailyQuota', '200', '2026-03-20T16:00:00Z'),
    ('loan.maxTermMonths', '12', '2026-03-20T16:00:00Z'),
    ('zz.unknown', '1', '2026-01-01T00:00:00Z');

  insert into public.container_types (code, deliverable, deposit_amount)
  values ('round', true, 20000), ('slim', false, 15000)
  on conflict (code) do update set deliverable = excluded.deliverable, deposit_amount = excluded.deposit_amount;

  insert into public.products (id, created_at, updated_at, name, kind, container_type, active) values
    (pg_temp.prod('A'), '2026-01-01T00:00:00Z', '2026-01-02T03:04:05.678Z', 'Test A', 'refill', 'round', true),
    (pg_temp.prod('B'), '2026-01-01T00:00:00Z', '2026-01-02T03:04:05.678Z', 'Test B', 'bottled', null, true),
    (pg_temp.prod('C'), '2026-02-01T00:00:00Z', '2026-01-02T03:04:05.678Z', 'Test C', 'other', null, false),
    (pg_temp.prod('D'), '2025-12-01T00:00:00Z', '2026-01-02T03:04:05.678Z', 'Test D', 'container', 'slim', true);

  insert into public.prices (product_id, amount, effective_from) values
    (pg_temp.prod('A'), 10000, '2026-01-01T00:00:00Z'),
    (pg_temp.prod('A'), 12000, '2026-03-01T00:00:00Z'),
    (pg_temp.prod('A'), 15000, '2026-04-01T00:00:00Z'),
    (pg_temp.prod('A'), 17000, '2026-05-01T00:00:00Z'),
    (pg_temp.prod('C'), 900, '2026-01-01T00:00:00Z'),
    (pg_temp.prod('D'), 5000, '2026-06-01T00:00:00Z');
end
$$;

create temp table cat_snap (label text primary key, value jsonb);
grant select, insert, update on cat_snap to authenticated;

select pg_temp.as_postgres();

select is(app.value_at('pto.daysPerYear', app.now()), null::jsonb, 'value_at: no row for the key -> null (valueAt returns undefined, setting.ts:55)');

select is(
  pg_temp.error_of($$select app.require_value_at('pto.daysPerYear', app.now())$$),
  '{"state":"PGRST","code":"setting.not_set","message":"Setting pto.daysPerYear is not set.","status":422,"details":{"key":"pto.daysPerYear"}}'::jsonb,
  'require_value_at: unset key -> 422 setting.not_set, message "Setting <key> is not set.", details {key} (setting.ts:60-62)'
);

select is(app.value_at('rider.dailyQuota', '2025-12-31T15:59:59.999Z'), null::jsonb, 'value_at: 1 ms before the first row (2025-12-31T16:00:00Z) -> null');
select is(app.value_at('rider.dailyQuota', '2025-12-31T16:00:00Z'), '100'::jsonb, 'value_at: effective_from <= at is inclusive: at exactly 2025-12-31T16:00:00Z -> 100 (setting.ts:52 andWhere <=)');
select is(app.value_at('rider.dailyQuota', '2026-03-09T23:59:59.9996Z'), '100'::jsonb, 'value_at: at is floored to ms like a JS Date: ...59.9996Z -> ...59.999Z, still before the 150 row at 2026-03-10T00:00:00Z -> 100');
select is(app.value_at('rider.dailyQuota', '2026-03-10T00:00:00.0004Z'), '150'::jsonb, 'value_at: ...00.0004Z floors to 2026-03-10T00:00:00.000Z = the 150 row -> 150');
select is(app.value_at('rider.dailyQuota', '2026-03-25T00:00:00Z'), '200'::jsonb, 'value_at: latest effective_from <= at wins: 2026-03-25 is after the 200 row (2026-03-20T16:00:00Z) -> 200 (orderBy desc first)');
select is(app.require_value_at('rider.dailyQuota', app.now()), '150'::jsonb, 'require_value_at: now = 2026-03-10T00:00:00.0006Z floors to the 150 row -> 150');
select is(app.value_at('no.such.key', app.now()), null::jsonb, 'value_at: unknown key -> null');

select is(app.price_at(pg_temp.prod('A'), '2025-12-31T23:59:59.999Z'), null::integer, 'price_at: before the first price (2026-01-01T00:00:00Z) -> null (priceAt returns undefined)');
select is(app.price_at(pg_temp.prod('A'), '2026-02-15T00:00:00Z'), 10000, 'price_at: 2026-02-15 sits between the 10000 (01-01) and 12000 (03-01) rows -> 10000');
select is(app.price_at(pg_temp.prod('A'), '2026-03-01T00:00:00Z'), 12000, 'price_at: effectiveFrom <= at inclusive: exactly 2026-03-01T00:00:00Z -> 12000 (priceAt.ts:9)');
select is(app.price_at(pg_temp.prod('A'), '2026-03-10T00:00:00.0006Z'), 12000, 'price_at: 2026-03-10 is after 03-01 and before 04-01 -> 12000');
select is(app.price_at(pg_temp.prod('A'), '2026-05-01T00:00:00Z'), 17000, 'price_at: exactly the last row 2026-05-01T00:00:00Z -> 17000 (latest wins)');
select is(app.price_at(pg_temp.prod('B'), app.now()), null::integer, 'price_at: product with no prices -> null');

select has_function('app', 'list_container_types', array[]::text[], 'app.list_container_types() exists (frozen helper name)');
select has_function('app', 'require_container_type', array['text'], 'app.require_container_type(code text) exists (requireContainerType minus ctx)');

select is(
  (select jsonb_object_agg(v.input, app.is_uuid(v.input))
   from (values
     ('3f2504e0-4f89-41d3-9a0c-0305e82c3301'), ('3F2504E0-4F89-41D3-9A0C-0305E82C3301'),
     ('00000000-0000-0000-0000-000000000000'), ('ffffffff-ffff-ffff-ffff-ffffffffffff'),
     ('3f2504e0-4f89-91d3-9a0c-0305e82c3301'), ('3f2504e0-4f89-41d3-ca0c-0305e82c3301'),
     ('3f2504e04f8941d39a0c0305e82c3301'), ('not-a-uuid'), ('')
   ) as v (input)),
  '{
    "3f2504e0-4f89-41d3-9a0c-0305e82c3301": true, "3F2504E0-4F89-41D3-9A0C-0305E82C3301": true,
    "00000000-0000-0000-0000-000000000000": true, "ffffffff-ffff-ffff-ffff-ffffffffffff": true,
    "3f2504e0-4f89-91d3-9a0c-0305e82c3301": false, "3f2504e0-4f89-41d3-ca0c-0305e82c3301": false,
    "3f2504e04f8941d39a0c0305e82c3301": false, "not-a-uuid": false, "": false
  }'::jsonb,
  'is_uuid: zod uuid() shape, versions 1-8, variant 8-b, nil and max, case-insensitive, hyphens required'
);

select is(app.is_uuid(null), null::boolean, 'is_uuid: null -> null');

select is(
  (select coalesce(jsonb_agg(to_hex(c) order by c), '[]')
   from unnest(array[9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279]) as c
   where app.js_trim(chr(c) || chr(c) || 'x' || chr(c) || 'y' || chr(c)) is distinct from 'x' || chr(c) || 'y'),
  '[]'::jsonb,
  'js_trim: every JS WhiteSpace + LineTerminator code point is stripped from both ends and kept inside'
);

select is(
  app.js_trim(chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32) || chr(160) || chr(5760) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279)),
  '',
  'js_trim: a whitespace-only string trims to ""'
);

select is(app.js_trim(null), null::text, 'js_trim: null -> null');

select is(app.js_trim('Bea  Cruz'), 'Bea  Cruz', 'js_trim: a regular string is unchanged');

select is(
  app.js_trim(chr(133) || chr(6158) || chr(8203) || 'x' || chr(8203) || chr(133)),
  chr(133) || chr(6158) || chr(8203) || 'x' || chr(8203) || chr(133),
  'js_trim: U+0085, U+180E and U+200B are not JS whitespace and are kept'
);

select is(
  app.require_uuid('"3F2504E0-4F89-41D3-9A0C-0305E82C3301"', 'productId'),
  '3f2504e0-4f89-41d3-9a0c-0305e82c3301'::uuid,
  'require_uuid: a uuid string -> the uuid'
);

select is(
  (select jsonb_object_agg(v.input::text, pg_temp.error_of(format($$select app.require_uuid(%L, 'productId')$$, v.input)))
   from (values ('"not-a-uuid"'::jsonb), ('1'::jsonb), ('null'::jsonb)) as v (input)),
  (select jsonb_object_agg(v.input, '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"details":{"field":"productId"}}'::jsonb)
   from (values ('"not-a-uuid"'), ('1'), ('null')) as v (input)),
  'require_uuid: a non-uuid string, a number or json null -> 400 validation with details {field}'
);

select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text)
   from pg_proc p
   where p.pronamespace = 'api'::regnamespace
     and p.proname in ('list_settings', 'create_setting', 'list_container_types', 'update_container_type', 'list_products', 'list_product_prices', 'create_product', 'update_product', 'create_price')),
  array[
    'api.create_price(uuid,jsonb)', 'api.create_product(jsonb)', 'api.create_setting(jsonb)', 'api.list_container_types()',
    'api.list_product_prices(uuid)', 'api.list_products(jsonb)', 'api.list_settings()', 'api.update_container_type(text,jsonb)',
    'api.update_product(uuid,jsonb)'
  ],
  'api wrappers: the nine names with path params first (code/id/product_id), query jsonb default, body jsonb'
);

select is(
  (select pg_get_function_arguments('api.list_products(jsonb)'::regprocedure)),
  'query jsonb DEFAULT ''{}''::jsonb',
  'api.list_products(query jsonb default {}) takes the querystring as one jsonb'
);

select is(
  (select jsonb_agg(jsonb_build_object('fn', p.oid::regprocedure::text, 'definer', p.prosecdef, 'volatility', p.provolatile::text, 'returns', p.prorettype::regtype::text, 'config', p.proconfig) order by p.oid::regprocedure::text)
   from pg_proc p
   where p.pronamespace = 'api'::regnamespace
     and p.proname in ('list_settings', 'create_setting', 'list_container_types', 'update_container_type', 'list_products', 'list_product_prices', 'create_product', 'update_product', 'create_price')),
  '[
    {"fn": "api.create_price(uuid,jsonb)", "definer": false, "volatility": "v", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.create_product(jsonb)", "definer": false, "volatility": "v", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.create_setting(jsonb)", "definer": false, "volatility": "v", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.list_container_types()", "definer": false, "volatility": "s", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.list_product_prices(uuid)", "definer": false, "volatility": "s", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.list_products(jsonb)", "definer": false, "volatility": "s", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.list_settings()", "definer": false, "volatility": "s", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.update_container_type(text,jsonb)", "definer": false, "volatility": "v", "returns": "jsonb", "config": ["search_path=\"\""]},
    {"fn": "api.update_product(uuid,jsonb)", "definer": false, "volatility": "v", "returns": "jsonb", "config": ["search_path=\"\""]}
  ]'::jsonb,
  'api wrappers are security invoker, jsonb, stable for the four reads and volatile for the five writes, with an empty search_path'
);

select is(
  (select jsonb_agg(jsonb_build_object('fn', p.oid::regprocedure::text, 'definer', p.prosecdef, 'volatility', p.provolatile::text) order by p.oid::regprocedure::text)
   from pg_proc p
   where p.pronamespace = 'app'::regnamespace
     and p.proname in ('list_settings', 'create_setting', 'list_container_types', 'update_container_type', 'list_products', 'list_product_prices', 'create_product', 'update_product', 'create_price')),
  '[
    {"fn": "app.create_price(uuid,jsonb)", "definer": true, "volatility": "v"},
    {"fn": "app.create_product(jsonb)", "definer": true, "volatility": "v"},
    {"fn": "app.create_setting(jsonb)", "definer": true, "volatility": "v"},
    {"fn": "app.list_container_types()", "definer": true, "volatility": "s"},
    {"fn": "app.list_product_prices(uuid)", "definer": true, "volatility": "s"},
    {"fn": "app.list_products(jsonb)", "definer": true, "volatility": "s"},
    {"fn": "app.list_settings()", "definer": true, "volatility": "s"},
    {"fn": "app.update_container_type(text,jsonb)", "definer": true, "volatility": "v"},
    {"fn": "app.update_product(uuid,jsonb)", "definer": true, "volatility": "v"}
  ]'::jsonb,
  'app domain functions are security definer with the same volatility as their api wrapper'
);

select is(
  (select jsonb_object_agg(f.fn, jsonb_build_object('authenticated', has_function_privilege('authenticated', f.fn, 'execute'), 'anon', has_function_privilege('anon', f.fn, 'execute')))
   from (values
     ('api.list_settings()'), ('api.create_setting(jsonb)'), ('api.list_container_types()'), ('api.update_container_type(text,jsonb)'), ('api.list_products(jsonb)'),
     ('api.list_product_prices(uuid)'), ('api.create_product(jsonb)'), ('api.update_product(uuid,jsonb)'), ('api.create_price(uuid,jsonb)'),
     ('app.list_settings()'), ('app.create_setting(jsonb)'), ('app.list_container_types()'), ('app.update_container_type(text,jsonb)'), ('app.list_products(jsonb)'),
     ('app.list_product_prices(uuid)'), ('app.create_product(jsonb)'), ('app.update_product(uuid,jsonb)'), ('app.create_price(uuid,jsonb)')
   ) as f (fn)),
  (select jsonb_object_agg(f.fn, '{"authenticated": true, "anon": false}'::jsonb)
   from (values
     ('api.list_settings()'), ('api.create_setting(jsonb)'), ('api.list_container_types()'), ('api.update_container_type(text,jsonb)'), ('api.list_products(jsonb)'),
     ('api.list_product_prices(uuid)'), ('api.create_product(jsonb)'), ('api.update_product(uuid,jsonb)'), ('api.create_price(uuid,jsonb)'),
     ('app.list_settings()'), ('app.create_setting(jsonb)'), ('app.list_container_types()'), ('app.update_container_type(text,jsonb)'), ('app.list_products(jsonb)'),
     ('app.list_product_prices(uuid)'), ('app.create_product(jsonb)'), ('app.update_product(uuid,jsonb)'), ('app.create_price(uuid,jsonb)')
   ) as f (fn)),
  'execute is granted to authenticated and not to anon on every api wrapper and on every app function a wrapper calls'
);

select is(
  (select jsonb_object_agg(f.fn, jsonb_build_object('authenticated', has_function_privilege('authenticated', f.fn, 'execute'), 'anon', has_function_privilege('anon', f.fn, 'execute')))
   from (values
     ('app.is_json_number(jsonb,numeric,numeric,boolean)'), ('app.is_uuid(text)'), ('app.js_trim(text)'), ('app.require_uuid(jsonb,text)'), ('app.setting_keys()'), ('app.value_at(text,timestamptz)'), ('app.require_value_at(text,timestamptz)'),
     ('app.price_at(uuid,timestamptz)'), ('app.setting_entry(text)'), ('app.require_container_type(text)'), ('app.container_type_json(public.container_types)'), ('app.product_json(uuid)')
   ) as f (fn)),
  (select jsonb_object_agg(f.fn, '{"authenticated": false, "anon": false}'::jsonb)
   from (values
     ('app.is_json_number(jsonb,numeric,numeric,boolean)'), ('app.is_uuid(text)'), ('app.js_trim(text)'), ('app.require_uuid(jsonb,text)'), ('app.setting_keys()'), ('app.value_at(text,timestamptz)'), ('app.require_value_at(text,timestamptz)'),
     ('app.price_at(uuid,timestamptz)'), ('app.setting_entry(text)'), ('app.require_container_type(text)'), ('app.container_type_json(public.container_types)'), ('app.product_json(uuid)')
   ) as f (fn)),
  'internal helpers (value_at, require_value_at, price_at and the private builders) have no execute grant for authenticated or anon'
);

select pg_temp.as_definer_caller(pg_temp.pid('cashier'), 'cashier');

select is(
  pg_temp.error_of($$select app.list_settings()$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'list_settings: cashier acting as cashier -> 403 auth.role_forbidden (routes/setting.ts:8 roles [owner])'
);

select is(
  pg_temp.error_of($$select app.create_setting('{"key":"pto.daysPerYear","value":5,"effectiveFrom":"2026-03-10"}')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'create_setting: cashier -> 403 auth.role_forbidden (routes/setting.ts:12)'
);

select is(
  pg_temp.error_of($$select app.update_container_type('round', '{"depositAmount":1}')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'update_container_type: cashier -> 403 auth.role_forbidden (routes/container-type.ts:14)'
);

select is(
  pg_temp.error_of(format($$select app.list_product_prices(%L)$$, pg_temp.prod('A'))),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'list_product_prices: cashier -> 403 auth.role_forbidden (routes/product.ts:22)'
);

select is(
  pg_temp.error_of($$select app.create_product('{"name":"x","kind":"refill","price":1}')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'create_product: cashier -> 403 auth.role_forbidden (routes/product.ts:26)'
);

select is(
  pg_temp.error_of(format($$select app.update_product(%L, '{"name":"x"}')$$, pg_temp.prod('A'))),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'update_product: cashier -> 403 auth.role_forbidden (routes/product.ts:30)'
);

select is(
  pg_temp.error_of(format($$select app.create_price(%L, '{"amount":1,"effectiveFrom":"2026-03-10T00:00:00Z"}')$$, pg_temp.prod('A'))),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'create_price: cashier -> 403 auth.role_forbidden (routes/product.ts:34)'
);

select pg_temp.as_definer_caller(pg_temp.pid('cashier'));

select is(
  pg_temp.outcome($$select app.list_settings()$$),
  'auth.role_not_held',
  'list_settings: no x-active-role header on a gated route -> 403 auth.role_not_held (auth.ts:45-47)'
);

select pg_temp.as_definer_caller(pg_temp.pid('cashier'), 'owner');

select is(
  pg_temp.error_of($$select app.create_setting('{"key":"pto.daysPerYear","value":5,"effectiveFrom":"2026-03-10"}')$$),
  '{"state":"PGRST","code":"auth.role_not_held","message":"You don''t hold that role.","status":403,"details":null}'::jsonb,
  'create_setting: cashier sending header owner (not held) -> 403 auth.role_not_held'
);

select is(pg_temp.outcome($$select app.update_container_type('round', '{"depositAmount":1}')$$), 'auth.role_not_held', 'update_container_type: header owner not held -> auth.role_not_held');
select is(pg_temp.outcome(format($$select app.list_product_prices(%L)$$, pg_temp.prod('A'))), 'auth.role_not_held', 'list_product_prices: header owner not held -> auth.role_not_held');
select is(pg_temp.outcome($$select app.create_product('{"name":"x","kind":"refill","price":1}')$$), 'auth.role_not_held', 'create_product: header owner not held -> auth.role_not_held');
select is(pg_temp.outcome(format($$select app.update_product(%L, '{"name":"x"}')$$, pg_temp.prod('A'))), 'auth.role_not_held', 'update_product: header owner not held -> auth.role_not_held');
select is(pg_temp.outcome(format($$select app.create_price(%L, '{"amount":1,"effectiveFrom":"2026-03-10T00:00:00Z"}')$$, pg_temp.prod('A'))), 'auth.role_not_held', 'create_price: header owner not held -> auth.role_not_held');

select pg_temp.as_definer_caller(pg_temp.pid('inactive'), 'owner');

select is(
  pg_temp.error_of($$select app.list_container_types()$$),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401,"details":null}'::jsonb,
  'list_container_types: inactive employee -> 401 unauthorized (auth.ts:35-37)'
);

select is(pg_temp.outcome($$select app.list_products('{}')$$), 'unauthorized', 'list_products: inactive employee -> 401 unauthorized');

select pg_temp.as_definer_caller(pg_temp.pid('noroles'));

select is(pg_temp.outcome($$select app.list_container_types()$$), 'unauthorized', 'list_container_types: active employee holding no role -> 401 unauthorized (auth.ts:60-62)');

select pg_temp.as_definer_caller(pg_temp.pid('owner'), 'owner');

select is(
  jsonb_path_query_array(app.list_settings(), '$[*].key'),
  '["rider.dailyQuota","rider.incentivePerContainer","pay.frequency","pay.baseRate","pay.deductionCapPct","loan.interestRatePct","loan.interestMethod","loan.maxAmount","loan.maxTermMonths","customer.creditLimit","void.approvalThreshold","water.tdsRangePpm","labTest.reminderDays","digest.sendTime","pto.daysPerYear"]'::jsonb,
  'list_settings: exactly the 15 settingKeys in settingValueSchemas order; the stray row zz.unknown is ignored (setting.ts:30 maps settingKeys)'
);

select is(
  pg_temp.entry_of(app.list_settings(), 'rider.dailyQuota'),
  '{
    "key": "rider.dailyQuota",
    "value": 150,
    "effectiveFrom": "2026-03-10",
    "history": [
      {"value": 200, "effectiveFrom": "2026-03-21"},
      {"value": 150, "effectiveFrom": "2026-03-10"},
      {"value": 100, "effectiveFrom": "2026-01-01"}
    ]
  }'::jsonb,
  'list_settings: now 2026-03-10T00:00:00.0006Z -> current = the 150 row (effective_from <= now); effectiveFrom is the Manila date (UTC+8): 2026-03-10T00:00Z = 2026-03-10 08:00, 2026-03-20T16:00Z = 2026-03-21 00:00, 2025-12-31T16:00Z = 2026-01-01; history newest first including the future 200 row'
);

select is(
  pg_temp.entry_of(app.list_settings(), 'loan.maxTermMonths'),
  '{"key": "loan.maxTermMonths", "value": null, "effectiveFrom": null, "history": [{"value": 12, "effectiveFrom": "2026-03-21"}]}'::jsonb,
  'list_settings: only a future row (2026-03-20T16:00Z > now) -> value null, effectiveFrom null, the future row still listed in history'
);

select is(
  pg_temp.entry_of(app.list_settings(), 'pto.daysPerYear'),
  '{"key": "pto.daysPerYear", "value": null, "effectiveFrom": null, "history": []}'::jsonb,
  'list_settings: no rows -> value null, effectiveFrom null, history [] (never null)'
);

select is(
  app.list_container_types(),
  '[{"code":"round","deliverable":true,"depositAmount":20000},{"code":"slim","deliverable":false,"depositAmount":15000}]'::jsonb,
  'list_container_types: owner reads both rows ordered by code (round < slim), snake deposit_amount wired as depositAmount (container-type.ts:7-9)'
);

select pg_temp.as_definer_caller(pg_temp.pid('cashier'), 'cashier');

select is(
  app.list_container_types(),
  '[{"code":"round","deliverable":true,"depositAmount":20000},{"code":"slim","deliverable":false,"depositAmount":15000}]'::jsonb,
  'list_container_types: any active employee, a cashier included (route has no roles gate)'
);

select is(
  pg_temp.product_labels(app.list_products()),
  '["D","A","B"]'::jsonb,
  'list_products: active only, ordered by created_at then id: D (2025-12-01) < A and B (both 2026-01-01, A has the smaller id) ; C is inactive (product.ts:22-30)'
);

select is(pg_temp.product_labels(app.list_products('{"includeInactive":"no"}')), '["D","A","B"]'::jsonb, 'list_products: includeInactive "no" behaves like absent');
select is(pg_temp.product_labels(app.list_products('{"includeInactive":""}')), '["D","A","B"]'::jsonb, 'list_products: includeInactive "" means absent');
select is(pg_temp.product_labels(app.list_products('{"page":"2"}')), '["D","A","B"]'::jsonb, 'list_products: unrelated query keys are ignored (zod strips them)');

select is(
  pg_temp.error_of($$select app.list_products('{"includeInactive":"yes"}')$$),
  '{"state":"PGRST","code":"auth.role_forbidden","message":"Your role can''t do this.","status":403,"details":null}'::jsonb,
  'list_products: cashier asking includeInactive yes -> 403 auth.role_forbidden (routes/product.ts:13-15)'
);

select is(
  pg_temp.outcome($$select app.list_products('{"includeInactive":"maybe"}')$$),
  'includeInactive',
  'list_products: includeInactive outside yes/no -> 400 validation field includeInactive, checked before the role (zod runs before the handler)'
);

select is(pg_temp.outcome($$select app.list_products('{"includeInactive":true}')$$), 'includeInactive', 'list_products: a JSON boolean is not the enum yes/no -> 400 validation');

select is(
  (select e.item
   from jsonb_array_elements(app.list_products()) as e (item)
   where e.item ->> 'id' = pg_temp.prod('A')::text),
  jsonb_build_object(
    'id', pg_temp.prod('A'),
    'name', 'Test A',
    'kind', 'refill',
    'containerType', 'round',
    'parentId', null,
    'variationLabel', null,
    'active', true,
    'currentPrice', 12000,
    'upcomingPrices', jsonb_build_array(
      jsonb_build_object('amount', 15000, 'effectiveFrom', '2026-04-01T00:00:00.000Z'),
      jsonb_build_object('amount', 17000, 'effectiveFrom', '2026-05-01T00:00:00.000Z')
    ),
    'createdAt', '2026-01-01T00:00:00.000Z',
    'updatedAt', '2026-01-02T03:04:05.678Z'
  ),
  'list_products: product A at now 2026-03-10: currentPrice = latest price <= now = 12000 (03-01); upcomingPrices = prices after now, oldest first = 15000 (04-01), 17000 (05-01); timestamps as app.iso with .000Z milliseconds (product.ts:37-52)'
);

select is(
  (select e.item
   from jsonb_array_elements(app.list_products()) as e (item)
   where e.item ->> 'id' = pg_temp.prod('B')::text),
  jsonb_build_object(
    'id', pg_temp.prod('B'), 'name', 'Test B', 'kind', 'bottled', 'containerType', null, 'parentId', null, 'variationLabel', null, 'active', true,
    'currentPrice', null, 'upcomingPrices', '[]'::jsonb, 'createdAt', '2026-01-01T00:00:00.000Z', 'updatedAt', '2026-01-02T03:04:05.678Z'
  ),
  'list_products: product B has no prices -> currentPrice null (priceAt ?? null), upcomingPrices [], containerType null'
);

select is(
  (select e.item -> 'currentPrice' from jsonb_array_elements(app.list_products()) as e (item) where e.item ->> 'id' = pg_temp.prod('D')::text),
  'null'::jsonb,
  'list_products: product D only has a future price (2026-06-01) -> currentPrice null'
);

select is(
  (select e.item -> 'upcomingPrices' from jsonb_array_elements(app.list_products()) as e (item) where e.item ->> 'id' = pg_temp.prod('D')::text),
  '[{"amount": 5000, "effectiveFrom": "2026-06-01T00:00:00.000Z"}]'::jsonb,
  'list_products: product D lists its future price as an upcoming price'
);

select pg_temp.as_definer_caller(pg_temp.pid('dual'), 'owner');

select is(
  pg_temp.product_labels(app.list_products('{"includeInactive":"yes"}')),
  '["D","A","B","C"]'::jsonb,
  'list_products: owner with includeInactive yes also gets inactive C (2026-02-01), still created_at then id order'
);

select pg_temp.as_definer_caller(pg_temp.pid('dual'), 'cashier');

select is(
  pg_temp.outcome($$select app.list_products('{"includeInactive":"yes"}')$$),
  'auth.role_forbidden',
  'list_products: dual-role employee acting as cashier (held header) -> includeInactive refused; only the active role counts (routes/product.ts:13 activeRole)'
);

select pg_temp.as_definer_caller(pg_temp.pid('dual'));

select is(
  pg_temp.product_labels(app.list_products('{"includeInactive":"yes"}')),
  '["D","A","B","C"]'::jsonb,
  'list_products: dual-role employee without a header -> activeRole = roles[0] = owner (enum order owner < cashier, auth.ts:51) -> includeInactive honoured'
);

select pg_temp.as_definer_caller(pg_temp.pid('owner'), 'owner');

select is(
  app.list_product_prices(pg_temp.prod('A')),
  jsonb_build_array(
    jsonb_build_object('productId', pg_temp.prod('A'), 'amount', 17000, 'effectiveFrom', '2026-05-01T00:00:00.000Z'),
    jsonb_build_object('productId', pg_temp.prod('A'), 'amount', 15000, 'effectiveFrom', '2026-04-01T00:00:00.000Z'),
    jsonb_build_object('productId', pg_temp.prod('A'), 'amount', 12000, 'effectiveFrom', '2026-03-01T00:00:00.000Z'),
    jsonb_build_object('productId', pg_temp.prod('A'), 'amount', 10000, 'effectiveFrom', '2026-01-01T00:00:00.000Z')
  ),
  'list_product_prices: every price of A including future ones, newest effective_from first (product.ts:75 orderBy effectiveFrom desc)'
);

select is(app.list_product_prices(pg_temp.prod('B')), '[]'::jsonb, 'list_product_prices: product with no prices -> [] (not null)');

select is(
  pg_temp.error_of(format($$select app.list_product_prices(%L)$$, pg_temp.prod('MISSING'))),
  jsonb_build_object('state', 'PGRST', 'code', 'not_found', 'message', 'Product not found.', 'status', 404, 'details', jsonb_build_object('id', pg_temp.prod('MISSING'))),
  'list_product_prices: unknown product -> 404 not_found "Product not found." details {id} (product.ts:20-23)'
);

select pg_temp.as_definer_caller(pg_temp.pid('owner'), 'owner');

select is(
  pg_temp.error_of($$select app.create_setting('{"key":"pay.frequency","value":"weekly","effectiveFrom":"2026-03-10"}')$$) ->> 'state',
  null,
  'create_setting: owner accepted (route roles [owner])'
);

select is(
  (select s.effective_from from public.settings s where s.key = 'pay.frequency'),
  '2026-03-09T16:00:00Z'::timestamptz,
  'create_setting: effectiveFrom 2026-03-10 is stored as Manila midnight = 2026-03-09T16:00:00Z (manilaDayBounds start, setting.ts:37)'
);

select is(
  app.create_setting('{"key":"pay.frequency","value":"monthly","effectiveFrom":"2026-03-10"}'),
  '{"key": "pay.frequency", "value": "monthly", "effectiveFrom": "2026-03-10", "history": [{"value": "monthly", "effectiveFrom": "2026-03-10"}]}'::jsonb,
  'create_setting: same (key, effective_from) again overwrites the value (onConflict merge value) and returns the entry: still one history row, now monthly'
);

select is(
  (select count(*)::int from public.settings s where s.key = 'pay.frequency'),
  1,
  'create_setting: the conflict path left exactly one row for (pay.frequency, 2026-03-09T16:00Z)'
);

select is(
  app.create_setting('{"key":"pay.frequency","value":"daily","effectiveFrom":"2026-03-11"}'),
  '{"key": "pay.frequency", "value": "monthly", "effectiveFrom": "2026-03-10", "history": [{"value": "daily", "effectiveFrom": "2026-03-11"}, {"value": "monthly", "effectiveFrom": "2026-03-10"}]}'::jsonb,
  'create_setting: a future-dated write (2026-03-11 = 2026-03-10T16:00Z > now) is stored but current stays monthly; history newest first'
);

select is(
  app.create_setting('{"key":"pay.baseRate","value":{"rider":1,"cashier":2,"washer":3,"helper":4,"driver":9},"effectiveFrom":"2026-03-10","extra":1}') -> 'value',
  '{"rider": 1, "cashier": 2, "washer": 3, "helper": 4}'::jsonb,
  'create_setting: unknown keys inside value and in the body are stripped like zod object parsing: driver is not stored'
);

select is(
  app.create_setting('{"key":"water.tdsRangePpm","value":{"min":1.5,"max":10,"extra":true},"effectiveFrom":"2026-03-10"}') -> 'value',
  '{"min": 1.5, "max": 10}'::jsonb,
  'create_setting: tdsRange keeps fractional min 1.5 (number, not int) and strips extra'
);

select is(
  (select count(*)::int from public.settings s where s.key = 'zz.unknown'),
  1,
  'create_setting: other rows are untouched'
);

select * from (
  select is(
    pg_temp.outcome(format('select app.create_setting(%L::jsonb)', m.body)),
    m.expected,
    m.note
  )
  from (values
    (1, jsonb_build_object('key', 'pto.daysPerYear', 'value', 5, 'effectiveFrom', '2026-03-10'), 'ok', 'create_setting: control, a valid pto.daysPerYear write is ok'),
    (2, jsonb_build_object('key', 'rider.unknown', 'value', 5, 'effectiveFrom', '2026-03-10'), 'key', 'create_setting: key outside the 15 settingKeys -> 400 field key (discriminated union on key)'),
    (3, jsonb_build_object('value', 5, 'effectiveFrom', '2026-03-10'), 'key', 'create_setting: missing key -> 400 field key'),
    (4, jsonb_build_object('key', 1, 'value', 5, 'effectiveFrom', '2026-03-10'), 'key', 'create_setting: non-string key -> 400 field key'),
    (5, jsonb_build_object('key', 'pto.daysPerYear', 'value', 5, 'effectiveFrom', '2026-02-30'), 'effectiveFrom', 'create_setting: 2026-02-30 is not a calendar date (z.iso.date) -> 400 field effectiveFrom'),
    (6, jsonb_build_object('key', 'pto.daysPerYear', 'value', 5, 'effectiveFrom', '2026-3-10'), 'effectiveFrom', 'create_setting: 2026-3-10 is not YYYY-MM-DD -> 400 field effectiveFrom'),
    (7, jsonb_build_object('key', 'pto.daysPerYear', 'value', 5), 'effectiveFrom', 'create_setting: missing effectiveFrom -> 400 field effectiveFrom'),
    (8, jsonb_build_object('key', 'pto.daysPerYear', 'value', 5, 'effectiveFrom', 20260310), 'effectiveFrom', 'create_setting: numeric effectiveFrom -> 400 field effectiveFrom'),
    (9, jsonb_build_object('key', 'pto.daysPerYear', 'effectiveFrom', '2026-03-10'), 'value', 'create_setting: missing value -> 400 field value'),
    (10, '[1]'::jsonb, 'body', 'create_setting: body that is not an object -> 400 field body'),
    (11, jsonb_build_object('key', 'rider.dailyQuota', 'value', 0, 'effectiveFrom', '2026-03-12'), 'ok', 'rider.dailyQuota: 0 is allowed (int min 0 inclusive)'),
    (12, jsonb_build_object('key', 'rider.dailyQuota', 'value', -1, 'effectiveFrom', '2026-03-12'), 'value', 'rider.dailyQuota: -1 < min 0 -> 400 field value'),
    (13, jsonb_build_object('key', 'rider.dailyQuota', 'value', 1.5, 'effectiveFrom', '2026-03-12'), 'value', 'rider.dailyQuota: 1.5 is not an int -> 400 field value'),
    (14, jsonb_build_object('key', 'rider.dailyQuota', 'value', '5', 'effectiveFrom', '2026-03-12'), 'value', 'rider.dailyQuota: the string "5" is not coerced -> 400 field value'),
    (15, jsonb_build_object('key', 'rider.dailyQuota', 'value', null, 'effectiveFrom', '2026-03-12'), 'value', 'rider.dailyQuota: null -> 400 field value'),
    (16, '{"key":"rider.dailyQuota","value":5.0,"effectiveFrom":"2026-03-12"}'::jsonb, 'ok', 'rider.dailyQuota: 5.0 is an integer in JS (Number.isInteger(5.0)) -> ok'),
    (17, jsonb_build_object('key', 'rider.incentivePerContainer', 'value', 2147483647, 'effectiveFrom', '2026-03-12'), 'ok', 'rider.incentivePerContainer: MONEY_MAX 2147483647 allowed'),
    (18, jsonb_build_object('key', 'rider.incentivePerContainer', 'value', 2147483648, 'effectiveFrom', '2026-03-12'), 'value', 'rider.incentivePerContainer: MONEY_MAX + 1 -> 400 field value'),
    (19, jsonb_build_object('key', 'loan.maxAmount', 'value', -1, 'effectiveFrom', '2026-03-12'), 'value', 'loan.maxAmount: amount min 0 -> -1 rejected'),
    (20, jsonb_build_object('key', 'customer.creditLimit', 'value', 0, 'effectiveFrom', '2026-03-12'), 'ok', 'customer.creditLimit: 0 allowed'),
    (21, jsonb_build_object('key', 'void.approvalThreshold', 'value', 1.5, 'effectiveFrom', '2026-03-12'), 'value', 'void.approvalThreshold: money is an int -> 1.5 rejected'),
    (22, jsonb_build_object('key', 'pay.frequency', 'value', 'semi_monthly', 'effectiveFrom', '2026-03-12'), 'ok', 'pay.frequency: semi_monthly is a member of payFrequencySchema'),
    (23, jsonb_build_object('key', 'pay.frequency', 'value', 'yearly', 'effectiveFrom', '2026-03-12'), 'value', 'pay.frequency: yearly is not a member -> 400 field value'),
    (24, jsonb_build_object('key', 'pay.frequency', 'value', 1, 'effectiveFrom', '2026-03-12'), 'value', 'pay.frequency: a number is not a member -> 400 field value'),
    (25, jsonb_build_object('key', 'pay.baseRate', 'value', jsonb_build_object('rider', 1, 'cashier', 2, 'washer', 3, 'helper', 4), 'effectiveFrom', '2026-03-12'), 'ok', 'pay.baseRate: all four role rates present and >= 0 -> ok'),
    (26, jsonb_build_object('key', 'pay.baseRate', 'value', jsonb_build_object('rider', 1, 'cashier', 2, 'washer', 3), 'effectiveFrom', '2026-03-12'), 'value', 'pay.baseRate: helper missing -> 400 field value'),
    (27, jsonb_build_object('key', 'pay.baseRate', 'value', jsonb_build_object('rider', -1, 'cashier', 2, 'washer', 3, 'helper', 4), 'effectiveFrom', '2026-03-12'), 'value', 'pay.baseRate: rider -1 < 0 -> 400 field value'),
    (28, jsonb_build_object('key', 'pay.baseRate', 'value', 5, 'effectiveFrom', '2026-03-12'), 'value', 'pay.baseRate: a number instead of an object -> 400 field value'),
    (29, jsonb_build_object('key', 'pay.deductionCapPct', 'value', 100, 'effectiveFrom', '2026-03-12'), 'ok', 'pay.deductionCapPct: 100 is the inclusive max'),
    (30, jsonb_build_object('key', 'pay.deductionCapPct', 'value', 100.5, 'effectiveFrom', '2026-03-12'), 'value', 'pay.deductionCapPct: 100.5 > 100 -> 400 field value'),
    (31, jsonb_build_object('key', 'pay.deductionCapPct', 'value', 30.5, 'effectiveFrom', '2026-03-12'), 'ok', 'pay.deductionCapPct: z.number() allows 30.5 (no int)'),
    (32, jsonb_build_object('key', 'pay.deductionCapPct', 'value', -0.1, 'effectiveFrom', '2026-03-12'), 'value', 'pay.deductionCapPct: -0.1 < 0 -> 400 field value'),
    (33, jsonb_build_object('key', 'loan.interestRatePct', 'value', 2.5, 'effectiveFrom', '2026-03-12'), 'ok', 'loan.interestRatePct: 2.5 allowed (no max, no int)'),
    (34, jsonb_build_object('key', 'loan.interestRatePct', 'value', -1, 'effectiveFrom', '2026-03-12'), 'value', 'loan.interestRatePct: -1 < 0 -> 400 field value'),
    (35, jsonb_build_object('key', 'loan.interestMethod', 'value', 'diminishing', 'effectiveFrom', '2026-03-12'), 'ok', 'loan.interestMethod: diminishing is a member of loanMethodSchema'),
    (36, jsonb_build_object('key', 'loan.interestMethod', 'value', 'simple', 'effectiveFrom', '2026-03-12'), 'value', 'loan.interestMethod: simple is not a member -> 400 field value'),
    (37, jsonb_build_object('key', 'loan.maxTermMonths', 'value', 1, 'effectiveFrom', '2026-03-12'), 'ok', 'loan.maxTermMonths: 1 is the inclusive min'),
    (38, jsonb_build_object('key', 'loan.maxTermMonths', 'value', 0, 'effectiveFrom', '2026-03-12'), 'value', 'loan.maxTermMonths: 0 < min 1 -> 400 field value'),
    (39, jsonb_build_object('key', 'loan.maxTermMonths', 'value', 1.5, 'effectiveFrom', '2026-03-12'), 'value', 'loan.maxTermMonths: 1.5 is not an int -> 400 field value'),
    (40, jsonb_build_object('key', 'water.tdsRangePpm', 'value', jsonb_build_object('min', 5, 'max', 5), 'effectiveFrom', '2026-03-12'), 'ok', 'water.tdsRangePpm: max 5 >= min 5 -> ok (refine max >= min is inclusive)'),
    (41, jsonb_build_object('key', 'water.tdsRangePpm', 'value', jsonb_build_object('min', 5, 'max', 4), 'effectiveFrom', '2026-03-12'), 'value', 'water.tdsRangePpm: max 4 < min 5 -> 400 field value ("Max must be at least min")'),
    (42, jsonb_build_object('key', 'water.tdsRangePpm', 'value', jsonb_build_object('min', -1, 'max', 4), 'effectiveFrom', '2026-03-12'), 'value', 'water.tdsRangePpm: min -1 < 0 -> 400 field value'),
    (43, jsonb_build_object('key', 'water.tdsRangePpm', 'value', jsonb_build_object('min', 0), 'effectiveFrom', '2026-03-12'), 'value', 'water.tdsRangePpm: max missing -> 400 field value'),
    (44, jsonb_build_object('key', 'labTest.reminderDays', 'value', 0, 'effectiveFrom', '2026-03-12'), 'ok', 'labTest.reminderDays: 0 allowed (int min 0)'),
    (45, jsonb_build_object('key', 'labTest.reminderDays', 'value', -1, 'effectiveFrom', '2026-03-12'), 'value', 'labTest.reminderDays: -1 -> 400 field value'),
    (46, jsonb_build_object('key', 'digest.sendTime', 'value', '23:59', 'effectiveFrom', '2026-03-12'), 'ok', 'digest.sendTime: 23:59 matches ^([01]\d|2[0-3]):[0-5]\d$'),
    (47, jsonb_build_object('key', 'digest.sendTime', 'value', '24:00', 'effectiveFrom', '2026-03-12'), 'value', 'digest.sendTime: hour 24 does not match -> 400 field value'),
    (48, jsonb_build_object('key', 'digest.sendTime', 'value', '7:30', 'effectiveFrom', '2026-03-12'), 'value', 'digest.sendTime: one-digit hour does not match -> 400 field value'),
    (49, jsonb_build_object('key', 'digest.sendTime', 'value', '20:00x', 'effectiveFrom', '2026-03-12'), 'value', 'digest.sendTime: trailing junk does not match the anchored regex -> 400 field value'),
    (50, jsonb_build_object('key', 'pto.daysPerYear', 'value', 5, 'effectiveFrom', '2026-03-12'), 'ok', 'pto.daysPerYear: 5 allowed'),
    (51, jsonb_build_object('key', 'pto.daysPerYear', 'value', 2.5, 'effectiveFrom', '2026-03-12'), 'value', 'pto.daysPerYear: 2.5 is not an int -> 400 field value')
  ) as m (seq, body, expected, note)
  order by m.seq
) as matrix;


select pg_temp.as_definer_caller(pg_temp.pid('owner'), 'owner');

select * from (
  select is(
    pg_temp.outcome(format('select app.update_container_type(%L, %L::jsonb)', m.code, m.body)),
    m.expected,
    m.note
  )
  from (values
    (1, 'tiny', '{"depositAmount":100}', 'code', 'update_container_type: code outside the enum round|slim -> 400 validation field code (containerTypeCodeSchema)'),
    (2, 'round', '{}', 'depositAmount', 'update_container_type: depositAmount missing -> 400 field depositAmount'),
    (3, 'round', '[1]', 'depositAmount', 'update_container_type: body that is not an object -> 400 field depositAmount'),
    (4, 'round', '{"depositAmount":1.5}', 'depositAmount', 'update_container_type: money is an int -> 1.5 rejected'),
    (5, 'round', '{"depositAmount":"100"}', 'depositAmount', 'update_container_type: the string "100" is not coerced'),
    (6, 'round', '{"depositAmount":2147483648}', 'depositAmount', 'update_container_type: MONEY_MAX + 1 rejected'),
    (7, 'round', '{"depositAmount":-2147483649}', 'depositAmount', 'update_container_type: MONEY_MIN - 1 rejected'),
    (8, 'round', '{"depositAmount":-2147483648}', 'ok', 'update_container_type: MONEY_MIN is allowed, the update schema is moneySchema with no min 0 (contract container.ts:15)'),
    (9, 'round', '{"depositAmount":2147483647}', 'ok', 'update_container_type: MONEY_MAX is allowed'),
    (10, 'round', '{"depositAmount":1.0}', 'ok', 'update_container_type: 1.0 is an integer-valued number (z.number().int() accepts it) -> ok, not a raw 22P02')
  ) as m (seq, code, body, expected, note)
  order by m.seq
) as matrix;

select is(
  app.update_container_type('round', '{"depositAmount":25000,"deliverable":false}'),
  '{"code":"round","deliverable":true,"depositAmount":25000}'::jsonb,
  'update_container_type: depositAmount 25000 is written, deliverable in the body is stripped and stays true, response is the updated row (container-type.ts:23-27)'
);

select is((select ct.deposit_amount from public.container_types ct where ct.code = 'round'), 25000, 'update_container_type: the round row now holds 25000');
select is((select ct.deposit_amount from public.container_types ct where ct.code = 'slim'), 15000, 'update_container_type: the slim row is untouched');

select * from (
  select is(
    pg_temp.outcome(format('select app.create_product(%L::jsonb)', m.body)),
    m.expected,
    m.note
  )
  from (values
    (1, jsonb_build_object('name', '   ', 'kind', 'refill', 'price', 100), 'name', 'create_product: a blank name trims to "" < min 1 -> 400 field name'),
    (2, jsonb_build_object('name', repeat('x', 256), 'kind', 'refill', 'price', 100), 'name', 'create_product: 256 characters > max 255 -> 400 field name'),
    (3, jsonb_build_object('name', repeat('x', 255), 'kind', 'refill', 'price', 100), 'ok', 'create_product: 255 characters is the inclusive max'),
    (4, jsonb_build_object('name', ' ' || repeat('y', 255) || ' ', 'kind', 'refill', 'price', 100), 'ok', 'create_product: trim runs before the length check: 255 characters plus 2 spaces is ok'),
    (5, jsonb_build_object('kind', 'refill', 'price', 100), 'name', 'create_product: missing name -> 400 field name'),
    (6, jsonb_build_object('name', 5, 'kind', 'refill', 'price', 100), 'name', 'create_product: non-string name -> 400 field name'),
    (7, jsonb_build_object('name', 'P', 'kind', 'sachet', 'price', 100), 'kind', 'create_product: kind outside refill|container|bottled|other -> 400 field kind'),
    (8, jsonb_build_object('name', 'P', 'price', 100), 'kind', 'create_product: missing kind -> 400 field kind'),
    (9, jsonb_build_object('name', 'P', 'kind', 'refill', 'containerType', null, 'price', 100), 'containerType', 'create_product: containerType is .optional() but not nullable -> JSON null -> 400 field containerType'),
    (10, jsonb_build_object('name', 'P', 'kind', 'refill', 'containerType', 'tiny', 'price', 100), 'containerType', 'create_product: containerType outside round|slim -> 400 field containerType'),
    (11, jsonb_build_object('name', 'P', 'kind', 'container', 'containerType', 'slim', 'price', 100), 'ok', 'create_product: containerType slim exists -> ok'),
    (12, jsonb_build_object('name', 'P', 'kind', 'refill', 'price', 1.5), 'price', 'create_product: price is money, an int -> 1.5 rejected'),
    (13, jsonb_build_object('name', 'P', 'kind', 'refill', 'price', '100'), 'price', 'create_product: the string "100" is not coerced'),
    (14, jsonb_build_object('name', 'P', 'kind', 'refill'), 'price', 'create_product: missing price -> 400 field price'),
    (15, jsonb_build_object('name', 'P', 'kind', 'refill', 'price', 2147483648), 'price', 'create_product: MONEY_MAX + 1 rejected'),
    (16, jsonb_build_object('name', 'P', 'kind', 'refill', 'price', -100), 'ok', 'create_product: price -100 is allowed, moneySchema has no min 0'),
    (17, jsonb_build_object('name', 'P', 'kind', 'refill', 'price', 2147483647), 'ok', 'create_product: MONEY_MAX allowed'),
    (18, '[1]'::jsonb, 'body', 'create_product: body that is not an object -> 400 field body'),
    (19, jsonb_build_object('name', 'P', 'kind', 'refill', 'price', 1.0), 'ok', 'create_product: price 1.0 is an integer-valued number -> ok, not a raw 22P02')
  ) as m (seq, body, expected, note)
  order by m.seq
) as matrix;

create temp table cat_created (label text primary key, r jsonb);
grant select, insert on cat_created to authenticated;

insert into cat_created (label, r) values ('plain', app.create_product('{"name":"  Test Create  ","kind":"bottled","price":3500}'));
insert into cat_created (label, r) values ('typed', app.create_product('{"name":"Slim Pack","kind":"container","containerType":"slim","price":100,"active":false}'));

select is(
  (select c.r - 'id' - 'updatedAt' from cat_created c where c.label = 'plain'),
  '{"name":"Test Create","kind":"bottled","containerType":null,"parentId":null,"variationLabel":null,"active":true,"currentPrice":3500,"upcomingPrices":[],"createdAt":"2026-03-10T00:00:00.000Z"}'::jsonb,
  'create_product: name trimmed; created_at = now floored to ms (2026-03-10T00:00:00.0006Z -> .000Z); the first price is effective at now so currentPrice = 3500 immediately (product.ts:77-87); active defaults true'
);

select is(
  (select count(*)::int from public.prices pr join cat_created c on pr.product_id = (c.r ->> 'id')::uuid
   where c.label = 'plain' and pr.amount = 3500 and pr.effective_from = '2026-03-10T00:00:00Z'),
  1,
  'create_product: one price row (amount 3500, effective_from = now) is inserted with the product'
);

select matches(
  (select c.r ->> 'updatedAt' from cat_created c where c.label = 'plain'),
  '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$',
  'create_product: updatedAt is an app.iso string (3 fractional digits, Z, never +00:00)'
);

select is(
  (select jsonb_build_object('containerType', c.r -> 'containerType', 'active', c.r -> 'active', 'currentPrice', c.r -> 'currentPrice') from cat_created c where c.label = 'typed'),
  '{"containerType":"slim","active":true,"currentPrice":100}'::jsonb,
  'create_product: containerType slim kept; the body active flag is not part of productCreateSchema so it is stripped and active stays true'
);

select is(
  pg_temp.error_of(format($$select app.update_product(%L, '{"name":"x"}')$$, pg_temp.prod('MISSING'))),
  jsonb_build_object('state', 'PGRST', 'code', 'not_found', 'message', 'Product not found.', 'status', 404, 'details', jsonb_build_object('id', pg_temp.prod('MISSING'))),
  'update_product: unknown product -> 404 not_found "Product not found." details {id} (product.ts:19-22)'
);

select is(
  pg_temp.outcome(format($$select app.update_product(%L, '{"name":""}')$$, pg_temp.prod('MISSING'))),
  'name',
  'update_product: body validation (400) is evaluated before the product lookup (404): zod runs before the handler'
);

select * from (
  select is(
    pg_temp.outcome(format('select app.update_product(%L, %L::jsonb)', pg_temp.prod('A'), m.body)),
    m.expected,
    m.note
  )
  from (values
    (1, '{"name":""}', 'name', 'update_product: empty name -> 400 field name'),
    (2, '{"name":"   "}', 'name', 'update_product: blank name trims to "" -> 400 field name'),
    (3, '{"name":null}', 'name', 'update_product: name is optional, not nullable -> null -> 400 field name'),
    (4, ('{"name":"' || repeat('x', 256) || '"}'), 'name', 'update_product: 256 characters -> 400 field name'),
    (5, '{"kind":"sachet"}', 'kind', 'update_product: kind outside the enum -> 400 field kind'),
    (6, '{"containerType":"tiny"}', 'containerType', 'update_product: containerType outside round|slim -> 400 field containerType'),
    (7, '{"containerType":5}', 'containerType', 'update_product: numeric containerType -> 400 field containerType'),
    (8, '{"active":"yes"}', 'active', 'update_product: active must be a boolean -> 400 field active'),
    (9, '{"active":null}', 'active', 'update_product: active is optional, not nullable -> 400 field active'),
    (10, '[1]', 'body', 'update_product: body that is not an object -> 400 field body')
  ) as m (seq, body, expected, note)
  order by m.seq
) as matrix;

insert into cat_snap (label, value) values ('b_before', app.product_json(pg_temp.prod('B')));

select is(
  app.update_product(pg_temp.prod('B'), '{}'),
  (select s.value from cat_snap s where s.label = 'b_before'),
  'update_product: an empty body changes nothing and returns the product as loaded (product.ts:66 only updates when keys exist), updatedAt stays 2026-01-02T03:04:05.678Z'
);

select is(
  app.update_product(pg_temp.prod('B'), '{"bogus":1}'),
  (select s.value from cat_snap s where s.label = 'b_before'),
  'update_product: only unknown keys are stripped, nothing changes'
);

insert into cat_snap (label, value) values ('b_after_rename', app.update_product(pg_temp.prod('B'), '{"name":"  Renamed B  ","kind":"other","active":false,"containerType":"round"}'));

select is(
  (select s.value - 'updatedAt' from cat_snap s where s.label = 'b_after_rename'),
  jsonb_build_object(
    'id', pg_temp.prod('B'), 'name', 'Renamed B', 'kind', 'other', 'containerType', 'round', 'parentId', null, 'variationLabel', null, 'active', false,
    'currentPrice', null, 'upcomingPrices', '[]'::jsonb, 'createdAt', '2026-01-01T00:00:00.000Z'
  ),
  'update_product: name trimmed, kind, active and containerType applied together, createdAt untouched'
);

select isnt(
  (select s.value ->> 'updatedAt' from cat_snap s where s.label = 'b_after_rename'),
  '2026-01-02T03:04:05.678Z',
  'update_product: a real change moves updated_at (touch trigger)'
);

select is(
  app.update_product(pg_temp.prod('B'), '{"name":"Renamed B"}') ->> 'updatedAt',
  (select s.value ->> 'updatedAt' from cat_snap s where s.label = 'b_after_rename'),
  'update_product: writing the same name changes nothing, so updated_at stays (the trigger only touches distinct rows)'
);

select is(
  app.update_product(pg_temp.prod('B'), '{"containerType":null}') -> 'containerType',
  'null'::jsonb,
  'update_product: containerType null (nullable in the update schema) clears the column'
);

select is(
  app.update_product(pg_temp.prod('B'), '{"name":"Renamed B"}') ->> 'kind',
  'other',
  'update_product: fields absent from the body keep their value (kind stays other)'
);

select * from (
  select is(
    pg_temp.outcome(format('select app.create_price(%L, %L::jsonb)', pg_temp.prod('A'), m.body)),
    m.expected,
    m.note
  )
  from (values
    (1, '{"amount":1.5,"effectiveFrom":"2026-03-10T00:00:00Z"}', 'amount', 'create_price: money is an int -> 1.5 rejected'),
    (2, '{"effectiveFrom":"2026-03-10T00:00:00Z"}', 'amount', 'create_price: missing amount -> 400 field amount'),
    (3, '{"amount":"5","effectiveFrom":"2026-03-10T00:00:00Z"}', 'amount', 'create_price: the string "5" is not coerced'),
    (4, '{"amount":2147483648,"effectiveFrom":"2026-03-10T00:00:00Z"}', 'amount', 'create_price: MONEY_MAX + 1 rejected'),
    (5, '{"amount":5}', 'effectiveFrom', 'create_price: missing effectiveFrom -> 400 field effectiveFrom'),
    (6, '{"amount":5,"effectiveFrom":"2026-03-10"}', 'effectiveFrom', 'create_price: a bare date is not a z.iso.datetime -> 400 field effectiveFrom'),
    (7, '{"amount":5,"effectiveFrom":"2026-03-10T00:00:00+08:00"}', 'effectiveFrom', 'create_price: an offset is refused (z.iso.datetime() without offset: true) -> 400'),
    (8, '{"amount":5,"effectiveFrom":"2026-03-10T00:00Z"}', 'effectiveFrom', 'create_price: seconds are required with Z -> 400 field effectiveFrom'),
    (9, '{"amount":5,"effectiveFrom":"2026-02-30T00:00:00Z"}', 'effectiveFrom', 'create_price: 2026-02-30 is not a calendar date -> 400 field effectiveFrom'),
    (10, '{"amount":5,"effectiveFrom":"2026-03-10T24:00:00Z"}', 'effectiveFrom', 'create_price: hour 24 -> 400 field effectiveFrom'),
    (11, '{"amount":5,"effectiveFrom":20260310}', 'effectiveFrom', 'create_price: numeric effectiveFrom -> 400 field effectiveFrom'),
    (12, '[1]', 'body', 'create_price: body that is not an object -> 400 field body'),
    (13, '{"amount":-2147483648,"effectiveFrom":"2026-07-01T00:00:00Z"}', 'ok', 'create_price: MONEY_MIN allowed (moneySchema has no min 0)'),
    (14, '{"amount":1.0,"effectiveFrom":"2025-01-01T00:00:00Z"}', 'ok', 'create_price: amount 1.0 is an integer-valued number -> ok, not a raw 22P02')
  ) as m (seq, body, expected, note)
  order by m.seq
) as matrix;

select is(
  pg_temp.error_of(format($$select app.create_price(%L, '{"amount":5,"effectiveFrom":"2026-03-10T00:00:00Z"}')$$, pg_temp.prod('MISSING'))),
  jsonb_build_object('state', 'PGRST', 'code', 'not_found', 'message', 'Product not found.', 'status', 404, 'details', jsonb_build_object('id', pg_temp.prod('MISSING'))),
  'create_price: unknown product -> 404 not_found "Product not found." details {id} (product.ts:19-22)'
);

select is(
  app.create_price(pg_temp.prod('A'), '{"amount":13000,"effectiveFrom":"2026-03-05T00:00:00Z"}'),
  jsonb_build_object('productId', pg_temp.prod('A'), 'amount', 13000, 'effectiveFrom', '2026-03-05T00:00:00.000Z'),
  'create_price: returns {productId, amount, effectiveFrom} with a .000Z timestamp (product.ts:95)'
);

select is(
  app.create_price(pg_temp.prod('A'), '{"amount":14000,"effectiveFrom":"2026-03-05T00:00:00Z"}') -> 'amount',
  '14000'::jsonb,
  'create_price: the same (product_id, effective_from) again overwrites the amount (onConflict merge amount): 13000 -> 14000'
);

select is(
  (select count(*)::int from public.prices pr where pr.product_id = pg_temp.prod('A') and pr.effective_from = '2026-03-05T00:00:00Z'),
  1,
  'create_price: the conflict path left one row for (A, 2026-03-05T00:00:00Z)'
);

select is(
  app.create_price(pg_temp.prod('A'), '{"amount":16000,"effectiveFrom":"2026-03-06T00:00:00.1239Z"}') ->> 'effectiveFrom',
  '2026-03-06T00:00:00.123Z',
  'create_price: a 4th fractional digit is floored like new Date(...) keeps ms: .1239Z -> .123Z'
);

select is(
  (select e.item -> 'currentPrice' from jsonb_array_elements(app.list_products()) as e (item) where e.item ->> 'id' = pg_temp.prod('A')::text),
  '16000'::jsonb,
  'list_products: after the new prices, A at now 2026-03-10 has latest effective <= now = 16000 (03-06.123), beating 14000 (03-05) and 12000 (03-01)'
);

select is(
  (select e.item -> 'upcomingPrices' from jsonb_array_elements(app.list_products()) as e (item) where e.item ->> 'id' = pg_temp.prod('A')::text),
  '[{"amount":15000,"effectiveFrom":"2026-04-01T00:00:00.000Z"},{"amount":17000,"effectiveFrom":"2026-05-01T00:00:00.000Z"},{"amount":-2147483648,"effectiveFrom":"2026-07-01T00:00:00.000Z"}]'::jsonb,
  'list_products: upcoming prices still oldest first and now include the 2026-07-01 row'
);

select pg_temp.as_employee(pg_temp.pid('owner'), 'owner');

select is(jsonb_array_length(api.list_settings()), 15, 'api.list_settings(): reachable as authenticated owner, 15 entries');
select is(api.create_setting('{"key":"pto.daysPerYear","value":7,"effectiveFrom":"2026-03-10"}') ->> 'value', '7', 'api.create_setting(body): overwrites the 2026-03-10 pto.daysPerYear row with 7');
select is(jsonb_array_length(api.list_container_types()), 2, 'api.list_container_types(): two container types');
select is(api.update_container_type('round', '{"depositAmount":21000}') ->> 'depositAmount', '21000', 'api.update_container_type(code, body): round deposit 21000');
select is(jsonb_typeof(api.list_products()), 'array', 'api.list_products(): the default query {} works through the wrapper');
select is(jsonb_typeof(api.list_products('{"includeInactive":"yes"}')), 'array', 'api.list_products(query): owner with includeInactive yes through the wrapper');
select is(jsonb_array_length(api.list_product_prices(pg_temp.prod('A'))), 8, 'api.list_product_prices(product_id): A has the 4 fixture rows plus 03-05, 03-06, 07-01 and the 2025-01-01 row from the 1.0 amount case = 8 rows');
select is(api.create_product('{"name":"Api P","kind":"other","price":1}') ->> 'name', 'Api P', 'api.create_product(body): creates through the wrapper');
select is(api.update_product(pg_temp.prod('C'), '{"active":true}') ->> 'active', 'true', 'api.update_product(id, body): C becomes active');
select is(api.create_price(pg_temp.prod('A'), '{"amount":18000,"effectiveFrom":"2026-08-01T00:00:00Z"}') ->> 'amount', '18000', 'api.create_price(product_id, body): adds a price through the wrapper');

select pg_temp.as_anon();

select is(
  pg_temp.error_of($$select api.list_products()$$) ->> 'state',
  '42501',
  'anon cannot call api.list_products(): usage on schema api is revoked from anon, SQLSTATE 42501'
);

select pg_temp.as_definer_caller(pg_temp.pid('owner'), 'owner');

set local session_replication_role = replica;
delete from public.container_types where code = 'slim';
set local session_replication_role = origin;

select is(
  pg_temp.error_of($$select app.update_container_type('slim', '{"depositAmount":100}')$$),
  '{"state":"PGRST","code":"not_found","message":"Container type slim does not exist.","status":404,"details":null}'::jsonb,
  'update_container_type: valid code whose row is missing -> 404 not_found "Container type slim does not exist." (container-type.ts:20-22)'
);

select is(
  pg_temp.error_of($$select app.require_container_type('slim')$$),
  '{"state":"PGRST","code":"reference.not_found","message":"Container type slim does not exist.","status":422,"details":{"field":"containerType"}}'::jsonb,
  'require_container_type: missing code -> 422 reference.not_found, details {field: containerType} (container-type.ts:11-13)'
);

select is(pg_temp.error_of($$select app.require_container_type('round')$$) ->> 'state', null, 'require_container_type: existing code returns without error');

select is(
  pg_temp.error_of($$select app.create_product('{"name":"P","kind":"container","containerType":"slim","price":100}')$$),
  '{"state":"PGRST","code":"reference.not_found","message":"Container type slim does not exist.","status":422,"details":{"field":"containerType"}}'::jsonb,
  'create_product: containerType whose row is missing -> 422 reference.not_found (product.ts:79-81)'
);

select is(
  pg_temp.error_of(format($$select app.update_product(%L, '{"containerType":"slim"}')$$, pg_temp.prod('B'))) ->> 'code',
  'reference.not_found',
  'update_product: setting a containerType whose row is missing -> 422 reference.not_found (product.ts:63-65)'
);

select is(
  pg_temp.error_of(format($$select app.update_product(%L, '{"containerType":null}')$$, pg_temp.prod('B'))) ->> 'state',
  null,
  'update_product: containerType null skips the existence check (only a truthy containerType is checked)'
);

select is(
  app.list_container_types(),
  '[{"code":"round","deliverable":true,"depositAmount":21000}]'::jsonb,
  'list_container_types: only the round row is left after the slim row is gone'
);

select * from finish();
rollback;

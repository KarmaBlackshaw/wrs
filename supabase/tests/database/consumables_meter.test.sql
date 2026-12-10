begin;
create extension if not exists pgtap with schema extensions;

select plan(142);

create temp table cm_fx (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into cm_fx (label)
values ('owner'), ('cashier'), ('washer'), ('helper'), ('rider'), ('pA'), ('pB'), ('ghost'), ('ghost2'), ('y_old');

insert into cm_fx (label, id)
select t.label, t.id
from (select gen_random_uuid() as u1, gen_random_uuid() as u2) as pair
cross join lateral (values ('tie_lo', least(pair.u1, pair.u2)), ('tie_hi', greatest(pair.u1, pair.u2))) as t (label, id);

create temp table cm_out (
  label text primary key,
  result jsonb not null
);

create function pg_temp.fx(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from cm_fx f where f.label = fixture_label
$$;

create function pg_temp.out(result_label text)
returns jsonb
language sql
stable
as $$
  select o.result from cm_out o where o.label = result_label
$$;

create function pg_temp.err(statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;

  return null;
exception when others then
  get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;

  if error_state <> 'PGRST' then
    return jsonb_build_object('sqlstate', error_state);
  end if;

  return jsonb_build_object(
    'detail', error_detail::jsonb,
    'code', error_message::jsonb ->> 'code',
    'message', error_message::jsonb ->> 'message',
    'details', (error_message::jsonb ->> 'details')::jsonb
  );
end;
$$;

create function pg_temp.api_error(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'detail', jsonb_build_object('status', status, 'headers', jsonb_build_object()),
    'code', code,
    'message', message,
    'details', details
  )
$$;

create function pg_temp.bad(field text)
returns jsonb
language sql
immutable
as $$
  select pg_temp.api_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field))
$$;

create function pg_temp.outcome(statement text)
returns text
language plpgsql
as $$
declare
  result jsonb := pg_temp.err(statement);
begin
  return coalesce(result ->> 'code', result ->> 'sqlstate', 'ok');
end;
$$;

create function pg_temp.listed(fixture_label text)
returns jsonb
language sql
as $$
  select e.item from jsonb_array_elements(api.list_consumables()) as e (item) where e.item ->> 'id' = pg_temp.fx(fixture_label)::text
$$;

create function pg_temp.as_caller(p_id uuid, p_role text)
returns void
language plpgsql
as $$
begin
  perform pg_temp.as_employee(p_id, p_role);
  set local role postgres;
end;
$$;

grant select, insert on cm_fx, cm_out to authenticated, anon;
grant execute on function pg_temp.fx(text), pg_temp.out(text), pg_temp.err(text), pg_temp.api_error(integer, text, text, jsonb), pg_temp.bad(text), pg_temp.outcome(text), pg_temp.listed(text), pg_temp.as_caller(uuid, text) to authenticated, anon;

do $$
declare
  person record;
begin
  for person in select f.id, f.label from cm_fx f where f.label in ('owner', 'cashier', 'washer', 'helper', 'rider') loop
    perform app.auth_user_create(person.id, 'Cm_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select f.id, 'cm_' || f.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', initcap(f.label), 'Tester'
from cm_fx f
where f.label in ('owner', 'cashier', 'washer', 'helper', 'rider');

insert into public.employee_roles (employee_id, role)
select pg_temp.fx(f.label), f.label::public.role
from cm_fx f
where f.label in ('owner', 'cashier', 'washer', 'helper', 'rider');

insert into public.products (id, created_at, name, kind)
values
  (pg_temp.fx('pA'), '2099-01-01T00:00:00Z', 'CM pA', 'other'),
  (pg_temp.fx('pB'), '2099-01-02T00:00:00Z', 'CM pB', 'other');


select is(
  (
    select string_agg(p.proname || '(' || pg_get_function_arguments(p.oid) || ') -> ' || pg_get_function_result(p.oid), ' | ' order by p.proname)
    from pg_proc p
    where p.pronamespace = 'api'::regnamespace
      and p.proname in ('list_consumables', 'create_consumable', 'update_consumable', 'put_consumable_usages', 'list_stock_entries', 'create_stock_entry', 'list_meter_readings', 'create_meter_reading')
  ),
  'create_consumable(body jsonb) -> jsonb | create_meter_reading(body jsonb) -> jsonb | create_stock_entry(body jsonb) -> jsonb | list_consumables() -> jsonb | list_meter_readings(query jsonb DEFAULT ''{}''::jsonb) -> jsonb | list_stock_entries(query jsonb DEFAULT ''{}''::jsonb) -> jsonb | put_consumable_usages(id uuid, body jsonb) -> jsonb | update_consumable(id uuid, body jsonb) -> jsonb',
  'Public API: 8 api wrappers, path id first, querystring = query jsonb default {}, body = body jsonb, all return jsonb'
);

select is(
  (
    select string_agg(n.nspname || '.' || p.proname || ':' || p.provolatile::text || ':' || p.prosecdef || ':' || coalesce(array_to_string(p.proconfig, ','), ''), ' | ' order by n.nspname, p.proname)
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('api', 'app')
      and p.proname in ('list_consumables', 'create_consumable', 'update_consumable', 'put_consumable_usages', 'list_stock_entries', 'create_stock_entry', 'list_meter_readings', 'create_meter_reading')
  ),
  'api.create_consumable:v:false:search_path="" | api.create_meter_reading:v:false:search_path="" | api.create_stock_entry:v:false:search_path="" | api.list_consumables:s:false:search_path="" | api.list_meter_readings:s:false:search_path="" | api.list_stock_entries:s:false:search_path="" | api.put_consumable_usages:v:false:search_path="" | api.update_consumable:v:false:search_path="" | '
  || 'app.create_consumable:v:true:search_path="" | app.create_meter_reading:v:true:search_path="" | app.create_stock_entry:v:true:search_path="" | app.list_consumables:s:true:search_path="" | app.list_meter_readings:s:true:search_path="" | app.list_stock_entries:s:true:search_path="" | app.put_consumable_usages:v:true:search_path="" | app.update_consumable:v:true:search_path=""',
  'wrappers are security invoker, app functions security definer; reads stable, writes volatile on both layers; search_path pinned empty'
);

select is(
  pg_get_function_arguments('app.latest_meter_reading(timestamptz)'::regprocedure) || ' -> ' || pg_get_function_result('app.latest_meter_reading(timestamptz)'::regprocedure),
  'as_of timestamp with time zone DEFAULT NULL::timestamp with time zone -> integer',
  'meter-reading.ts:21 latestMeterReading(ctx, { asOf? }) -> app.latest_meter_reading(as_of timestamptz default null) returns integer (undefined -> null)'
);

select is(
  pg_get_function_arguments('app.log_meter_reading(integer)'::regprocedure) || ' -> ' || pg_get_function_result('app.log_meter_reading(integer)'::regprocedure),
  'liters integer -> jsonb',
  'meter-reading.ts:47 logMeterReading(ctx, { liters }) -> app.log_meter_reading(liters integer) returns the TMeterReading jsonb'
);

select is(
  (
    select string_agg(p.proname || ':' || p.provolatile::text || ':' || p.prosecdef, ' | ' order by p.proname)
    from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname in ('load_consumables', 'require_consumable', 'consumable_body', 'stock_entry_json', 'meter_reading_json', 'latest_meter_reading', 'log_meter_reading', 'search_term')
  ),
  'consumable_body:s:false | latest_meter_reading:s:true | load_consumables:s:true | log_meter_reading:v:true | meter_reading_json:s:true | require_consumable:v:true | search_term:s:false | stock_entry_json:s:true',
  'internal helpers: the row lock and the insert are volatile, readers stable; the pure body and search validators are invoker'
);

select is(app.search_term(jsonb_build_object('q', E'\u00a0 tank \t')), 'tank', 'app.search_term returns q trimmed with JS trim parity');
select is(app.search_term('{}'), null::text, 'app.search_term: absent q -> null');

create temp table cm_functions (fn regprocedure primary key, is_granted boolean not null);

insert into cm_functions (fn, is_granted)
values
  ('api.list_consumables()', true), ('api.create_consumable(jsonb)', true), ('api.update_consumable(uuid, jsonb)', true), ('api.put_consumable_usages(uuid, jsonb)', true),
  ('api.list_stock_entries(jsonb)', true), ('api.create_stock_entry(jsonb)', true), ('api.list_meter_readings(jsonb)', true), ('api.create_meter_reading(jsonb)', true),
  ('app.list_consumables()', true), ('app.create_consumable(jsonb)', true), ('app.update_consumable(uuid, jsonb)', true), ('app.put_consumable_usages(uuid, jsonb)', true),
  ('app.list_stock_entries(jsonb)', true), ('app.create_stock_entry(jsonb)', true), ('app.list_meter_readings(jsonb)', true), ('app.create_meter_reading(jsonb)', true),
  ('app.load_consumables(uuid)', false), ('app.require_consumable(uuid)', false), ('app.consumable_body(jsonb, boolean)', false), ('app.stock_entry_json(uuid)', false),
  ('app.meter_reading_json(uuid)', false), ('app.latest_meter_reading(timestamptz)', false), ('app.log_meter_reading(integer)', false), ('app.search_term(jsonb)', false);

select is(
  (select count(*) from cm_functions f where has_function_privilege('authenticated', f.fn, 'execute') <> f.is_granted),
  0::bigint,
  'authenticated executes exactly the 8 api wrappers and the 8 app functions they call; the 8 internal helpers are revoked'
);

select is(
  (select count(*) from cm_functions f where has_function_privilege('anon', f.fn, 'execute')),
  0::bigint,
  'anon executes none of the 24 functions'
);

select pg_temp.as_anon();

select is(pg_temp.err('select api.list_consumables()') ->> 'sqlstate', '42501', 'anon calling api.list_consumables() -> 42501 permission denied');

select pg_temp.as_employee(pg_temp.fx('rider'), 'owner');

select is(
  array[
    pg_temp.outcome('select api.list_consumables()'),
    pg_temp.outcome($q$select api.create_consumable('[]')$q$),
    pg_temp.outcome(format($q$select api.update_consumable(%L, '[]')$q$, pg_temp.fx('ghost'))),
    pg_temp.outcome(format($q$select api.put_consumable_usages(%L, '[]')$q$, pg_temp.fx('ghost'))),
    pg_temp.outcome($q$select api.list_stock_entries('{"page":"0"}')$q$),
    pg_temp.outcome($q$select api.create_stock_entry('[]')$q$),
    pg_temp.outcome($q$select api.list_meter_readings('{"page":"0"}')$q$),
    pg_temp.outcome($q$select api.create_meter_reading('[]')$q$)
  ],
  array_fill('auth.role_not_held'::text, array[8]),
  'gate auth.role_not_held on all 8 wrappers: a rider claiming x-active-role owner is refused before body or query validation'
);

select is(pg_temp.err('select api.list_consumables()'), pg_temp.api_error(403, 'auth.role_not_held', 'You don''t hold that role.'), 'role_not_held body: 403 auth.role_not_held "You don''t hold that role."');

select pg_temp.as_employee(pg_temp.fx('rider'), 'rider');

select is(pg_temp.err('select api.list_consumables()'), pg_temp.api_error(403, 'auth.role_forbidden', 'Your role can''t do this.'), 'routes/consumable.ts:11 GET /consumables roles [owner, cashier]: rider -> 403 auth.role_forbidden');
select is(pg_temp.outcome($q$select api.create_stock_entry('[]')$q$), 'auth.role_forbidden', 'routes/stock-entry.ts:16 POST /stock-entries roles [owner, cashier]: rider -> auth.role_forbidden');
select is(pg_temp.outcome($q$select api.list_meter_readings()$q$), 'auth.role_forbidden', 'routes/meter-reading.ts:8 roles [owner, cashier, washer, helper]: rider -> GET /meter-readings auth.role_forbidden');
select is(pg_temp.outcome($q$select api.create_meter_reading('[]')$q$), 'auth.role_forbidden', 'routes/meter-reading.ts:17 POST /meter-readings: rider -> auth.role_forbidden');

select pg_temp.as_employee(pg_temp.fx('washer'), 'washer');

select is(pg_temp.outcome('select api.list_consumables()'), 'auth.role_forbidden', 'GET /consumables: washer -> auth.role_forbidden');
select is(pg_temp.outcome($q$select api.create_stock_entry('[]')$q$), 'auth.role_forbidden', 'POST /stock-entries: washer -> auth.role_forbidden');

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');

select is(pg_temp.outcome($q$select api.create_consumable('[]')$q$), 'auth.role_forbidden', 'routes/consumable.ts:15 POST /consumables roles [owner]: cashier -> auth.role_forbidden');
select is(pg_temp.outcome(format($q$select api.update_consumable(%L, '[]')$q$, pg_temp.fx('ghost'))), 'auth.role_forbidden', 'routes/consumable.ts:21 PATCH /consumables/:id roles [owner]: cashier -> auth.role_forbidden');
select is(pg_temp.outcome(format($q$select api.put_consumable_usages(%L, '[]')$q$, pg_temp.fx('ghost'))), 'auth.role_forbidden', 'routes/consumable.ts:27 PUT /consumables/:id/usages roles [owner]: cashier -> auth.role_forbidden');
select is(pg_temp.outcome($q$select api.list_stock_entries()$q$), 'auth.role_forbidden', 'routes/stock-entry.ts:10 GET /stock-entries roles [owner]: cashier -> auth.role_forbidden');

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');

select set_config('wrs.now', '2099-01-02T03:04:05.678Z', true);
insert into cm_out (label, result) select 'X', api.create_consumable('{"name":"  Filter X  ","unit":" pc ","kind":"maintenance","reorderLevel":4,"intervalLiters":5000}');
select set_config('wrs.now', '2099-01-02T03:04:06.000Z', true);
insert into cm_out (label, result) select 'Y', api.create_consumable('{"name":" Soap　","unit":"L","kind":"general","reorderLevel":0,"intervalLiters":null}');
select set_config('wrs.now', '2099-01-02T03:04:07.000Z', true);
insert into cm_out (label, result) select 'Z', api.create_consumable('{"name":"Salt","unit":"kg","kind":"per_unit","reorderLevel":2.5,"intervalDays":30,"extra":"ignored"}');
insert into cm_fx (label, id) select o.label, (o.result ->> 'id')::uuid from cm_out o where o.label in ('X', 'Y', 'Z');

select is(
  array(select jsonb_object_keys(pg_temp.out('X')) order by 1),
  array['createdAt', 'id', 'intervalDays', 'intervalLiters', 'kind', 'name', 'onHand', 'reorderLevel', 'stockStatus', 'unit', 'updatedAt', 'usages'],
  'contract consumableSchema: exactly the 12 camelCase keys'
);

select ok(exists (select 1 from public.consumables c where c.id = (pg_temp.out('X') ->> 'id')::uuid and c.name = 'Filter X') and (pg_temp.out('X') ->> 'updatedAt') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$', 'create returns the id of the inserted row and an ISO updatedAt with milliseconds and Z (no +00:00)');

select is(
  pg_temp.out('X') - 'id' - 'updatedAt',
  '{"name":"Filter X","unit":"pc","kind":"maintenance","reorderLevel":4,"intervalLiters":5000,"intervalDays":null,"onHand":0,"stockStatus":"reorder","usages":[],"createdAt":"2099-01-02T03:04:05.678Z"}'::jsonb,
  'consumable.ts:74 createConsumable: name/unit trimmed, intervalDays ?? null, createdAt = ctx.now; no entries -> onHand coalesce(sum,0) = 0, stockStatus(0, 4): 0 <= 4 -> reorder; usages []'
);

select is(
  pg_temp.out('Y') - 'id' - 'updatedAt',
  '{"name":"Soap","unit":"L","kind":"general","reorderLevel":0,"intervalLiters":null,"intervalDays":null,"onHand":0,"stockStatus":"reorder","usages":[],"createdAt":"2099-01-02T03:04:06.000Z"}'::jsonb,
  'zod .trim() parity: U+00A0 and U+3000 are trimmed like String.prototype.trim; explicit intervalLiters null stored null; stockStatus(0, 0): 0 <= 0 -> reorder'
);

select is(
  pg_temp.out('Z') - 'id' - 'updatedAt',
  '{"name":"Salt","unit":"kg","kind":"per_unit","reorderLevel":2.5,"intervalLiters":null,"intervalDays":30,"onHand":0,"stockStatus":"reorder","usages":[],"createdAt":"2099-01-02T03:04:07.000Z"}'::jsonb,
  'fractional reorderLevel 2.5 kept, absent intervalLiters -> null, unknown key "extra" stripped like zod'
);

select is(pg_temp.err($q$select api.create_consumable('[]')$q$), pg_temp.bad('body'), 'create: body not an object -> 400 validation field body');
select is(pg_temp.err($q$select api.create_consumable('{"unit":"pc","kind":"general","reorderLevel":1}')$q$), pg_temp.bad('name'), 'create: name missing -> 400 field name');
select is(pg_temp.err($q$select api.create_consumable('{"name":"   ","unit":"pc","kind":"general","reorderLevel":1}')$q$), pg_temp.bad('name'), 'create: name blank after trim -> min(1) fails -> field name');
select is(pg_temp.err(format($q$select api.create_consumable('{"name":"%s","unit":"pc","kind":"general","reorderLevel":1}')$q$, repeat('n', 256))), pg_temp.bad('name'), 'create: name 256 chars -> max(255) fails -> field name');
select is(pg_temp.err($q$select api.create_consumable('{"name":"","unit":""}')$q$), pg_temp.bad('name'), 'create: several invalid fields -> the first in schema order (name) is reported');
select is(pg_temp.err(format($q$select api.create_consumable('{"name":"Ok","unit":"%s","kind":"general","reorderLevel":1}')$q$, repeat('u', 17))), pg_temp.bad('unit'), 'create: unit 17 chars -> max(16) fails -> field unit');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"bogus","reorderLevel":1}')$q$), pg_temp.bad('kind'), 'create: kind outside per_unit|maintenance|general -> field kind');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"general","reorderLevel":-0.001}')$q$), pg_temp.bad('reorderLevel'), 'create: reorderLevel -0.001 < min(0) -> field reorderLevel');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"general","reorderLevel":"5"}')$q$), pg_temp.bad('reorderLevel'), 'create: reorderLevel as a string -> z.number() fails -> field reorderLevel');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"general","reorderLevel":1,"intervalLiters":0}')$q$), pg_temp.bad('intervalLiters'), 'create: intervalLiters 0 < min(1) -> field intervalLiters');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"general","reorderLevel":1,"intervalLiters":1.5}')$q$), pg_temp.bad('intervalLiters'), 'create: intervalLiters 1.5 not int -> field intervalLiters');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"general","reorderLevel":1,"intervalDays":0}')$q$), pg_temp.bad('intervalDays'), 'create: intervalDays 0 < min(1) -> field intervalDays');
select is(pg_temp.err($q$select api.create_consumable('{"name":"Ok","unit":"pc","kind":"general","reorderLevel":1,"intervalDays":2147483648}')$q$), pg_temp.bad('intervalDays'), 'create: intervalDays 2147483648 above the int column -> field intervalDays (deliberate: TS would fail in MySQL with 500)');

select set_config('wrs.now', '2099-01-02T04:00:00.000Z', true);

select is(
  api.update_consumable(pg_temp.fx('Z'), '{"reorderLevel":10,"intervalDays":null,"unit":" g "}') - 'updatedAt',
  jsonb_build_object('id', pg_temp.fx('Z')) || '{"name":"Salt","unit":"g","kind":"per_unit","reorderLevel":10,"intervalLiters":null,"intervalDays":null,"onHand":0,"stockStatus":"reorder","usages":[],"createdAt":"2099-01-02T03:04:07.000Z"}'::jsonb,
  'consumable.ts:80 updateConsumable partial: only sent keys change (unit trimmed to g, reorderLevel 10, intervalDays null), name/kind/createdAt kept'
);

select is(api.update_consumable(pg_temp.fx('Z'), '{}') - 'updatedAt', pg_temp.listed('Z') - 'updatedAt', 'consumable.ts:83 empty body: no update, returns the current consumable');
select is(api.update_consumable(pg_temp.fx('Z'), '{"foo":1}') ->> 'unit', 'g', 'unknown keys are stripped: {"foo":1} behaves as {}');
select is(pg_temp.err(format($q$select api.update_consumable(%L, '{}')$q$, pg_temp.fx('ghost'))), pg_temp.api_error(404, 'not_found', 'Consumable not found.', jsonb_build_object('id', pg_temp.fx('ghost'))), 'consumable.ts:24-28 requireConsumable: unknown id -> 404 not_found "Consumable not found." details {id}');
select is(pg_temp.err(format($q$select api.update_consumable(%L, '{"name":""}')$q$, pg_temp.fx('ghost'))), pg_temp.bad('name'), 'body validation (400) runs before the 404 lookup');
select is(pg_temp.err(format($q$select api.update_consumable(%L, '{"name":null}')$q$, pg_temp.fx('Z'))), pg_temp.bad('name'), 'partial: name null is not optional -> field name');
select is(pg_temp.err(format($q$select api.update_consumable(%L, '{"kind":"bogus"}')$q$, pg_temp.fx('Z'))), pg_temp.bad('kind'), 'partial: invalid kind -> field kind');
select is(pg_temp.err(format($q$select api.update_consumable(%L, '{"intervalLiters":0}')$q$, pg_temp.fx('Z'))), pg_temp.bad('intervalLiters'), 'partial: intervalLiters 0 -> field intervalLiters');
select is(pg_temp.err(format($q$select api.update_consumable(%L, '"x"')$q$, pg_temp.fx('Z'))), pg_temp.bad('body'), 'partial: body not an object -> field body');

select is(
  api.put_consumable_usages(pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pB'), 'qty', 2), jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 0.5)))) -> 'usages',
  jsonb_build_array(
    jsonb_build_object('productId', pg_temp.fx('pA'), 'productName', 'CM pA', 'qty', 0.5),
    jsonb_build_object('productId', pg_temp.fx('pB'), 'productName', 'CM pB', 'qty', 2)
  ),
  'consumable.ts:90-112 replaceUsages: sent [pB 2, pA 0.5]; usages come back ordered by product createdAt (pA 2099-01-01 before pB 2099-01-02) with productName and qty = qtyPerUnit'
);

select is(
  api.put_consumable_usages(pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pB'), 'qty', 1.25)))) -> 'usages',
  jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pB'), 'productName', 'CM pB', 'qty', 1.25)),
  'consumable.ts:106 replace, not merge: the pA row is deleted, pB qty becomes 1.25'
);

select is(api.put_consumable_usages(pg_temp.fx('Y'), '{"usages":[]}') -> 'usages', '[]'::jsonb, 'consumable.ts:108 empty usages: all rows deleted, nothing inserted');

select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, '{}')$q$, pg_temp.fx('X'))), pg_temp.bad('usages'), 'usages missing -> field usages');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, '{"usages":{}}')$q$, pg_temp.fx('X'))), pg_temp.bad('usages'), 'usages not an array -> field usages');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, '{"usages":[1]}')$q$, pg_temp.fx('X'))), pg_temp.bad('usages.0'), 'element not an object -> field usages.0');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, '{"usages":[{"productId":"nope","qty":1}]}')$q$, pg_temp.fx('X'))), pg_temp.bad('usages.0.productId'), 'productId not a uuid -> field usages.0.productId');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('pB'), 'qty', 0))))), pg_temp.bad('usages.1.qty'), 'qty 0 fails positive() -> field usages.1.qty (index of the failing element)');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', '1'))))), pg_temp.bad('usages.0.qty'), 'qty as a string -> field usages.0.qty');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA')))))), pg_temp.bad('usages.0.qty'), 'qty missing -> field usages.0.qty');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, '{}')$q$, pg_temp.fx('ghost'))), pg_temp.bad('usages'), 'body validation (400) runs before requireConsumable (404)');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, '{"usages":[]}')$q$, pg_temp.fx('ghost'))), pg_temp.api_error(404, 'not_found', 'Consumable not found.', jsonb_build_object('id', pg_temp.fx('ghost'))), 'consumable.ts:91 unknown consumable -> 404 not_found details {id}');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('ghost'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 2))))), pg_temp.api_error(404, 'not_found', 'Consumable not found.', jsonb_build_object('id', pg_temp.fx('ghost'))), 'the 404 lookup runs before the duplicate check');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 2))))), pg_temp.api_error(422, 'validation', 'Each product can appear only once.', '{"field":"usages"}'), 'consumable.ts:95-97 same productId twice -> 422 validation "Each product can appear only once." field usages');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 1), jsonb_build_object('productId', upper(pg_temp.fx('pA')::text), 'qty', 2))))) ->> 'code', 'validation', 'duplicates compare as uuid: the upper-case spelling of pA counts as a duplicate (deliberate: TS Set compares strings and would hit a 500 on the primary key)');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('ghost'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('ghost'), 'qty', 2))))) ->> 'message', 'Each product can appear only once.', 'the duplicate check runs before the product lookup');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('ghost'), 'qty', 1))))), pg_temp.api_error(422, 'reference.not_found', 'Product not found.', '{"field":"usages.1.productId"}'), 'consumable.ts:99-104 unknown product at index 1 -> 422 reference.not_found field usages.1.productId');
select is(pg_temp.err(format($q$select api.put_consumable_usages(%L, %L)$q$, pg_temp.fx('X'), jsonb_build_object('usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('ghost'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('pA'), 'qty', 1), jsonb_build_object('productId', pg_temp.fx('ghost2'), 'qty', 1))))) -> 'details', '{"field":"usages.0.productId"}'::jsonb, 'findIndex: the first unknown product (index 0) is reported');
select is(pg_temp.listed('X') -> 'usages', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('pB'), 'productName', 'CM pB', 'qty', 1.25)), 'failed PUTs left the usages of X unchanged');

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');
select set_config('wrs.now', '2099-01-03T00:00:01.000Z', true);

insert into cm_out (label, result)
select 'restock', api.create_stock_entry(jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', 10, 'reason', '  Delivery  '));

select is(
  array(select jsonb_object_keys(pg_temp.out('restock')) order by 1),
  array['byName', 'consumableId', 'consumableName', 'createdAt', 'createdBy', 'id', 'kind', 'qty', 'reason', 'refId', 'refType', 'updatedAt'],
  'contract stockEntrySchema: exactly the 12 camelCase keys'
);

select is(
  pg_temp.out('restock') - 'id' - 'updatedAt',
  jsonb_build_object('consumableId', pg_temp.fx('X'), 'createdBy', pg_temp.fx('cashier')) || '{"consumableName":"Filter X","kind":"restock","qty":10,"reason":"Delivery","refType":null,"refId":null,"byName":"Cashier Tester","createdAt":"2099-01-03T00:00:01.000Z"}'::jsonb,
  'consumable.ts:159-166 cashier restock qty 10: reason trimmed, ref null, createdBy = actor, byName = first_name || '' '' || last_name, createdAt = ctx.now'
);

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');
select set_config('wrs.now', '2099-01-03T00:00:02.000Z', true);

select is(
  api.create_stock_entry(jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', 2.5, 'counted', 99)) - 'id' - 'updatedAt' - 'createdBy' - 'byName' - 'consumableId' - 'consumableName',
  '{"kind":"restock","qty":2.5,"reason":null,"refType":null,"refId":null,"createdAt":"2099-01-03T00:00:02.000Z"}'::jsonb,
  'restock without reason -> reason null; restock uses body.qty and ignores counted'
);

select is(pg_temp.listed('X') - 'id' - 'updatedAt' - 'usages' - 'createdAt', '{"name":"Filter X","unit":"pc","kind":"maintenance","reorderLevel":4,"intervalLiters":5000,"intervalDays":null,"onHand":12.5,"stockStatus":"ok"}'::jsonb, 'stock levels: onHand = 10 + 2.5 = 12.5; stockStatus(12.5, 4): 12.5 > 4 * 1.5 = 6 -> ok');

select set_config('wrs.now', '2099-01-03T00:00:03.000Z', true);
select is(api.create_stock_entry(jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', 7.25, 'reason', 'Count')) -> 'qty', '-5.25'::jsonb, 'consumable.ts:147-157 stock_take counted 7.25 on onHand 12.5 -> roundQty(7.25 - 12.5) = -5.25');
select is(pg_temp.listed('X') ->> 'stockStatus', 'ok', 'onHand 7.25 > 6 -> ok');

select set_config('wrs.now', '2099-01-03T00:00:04.000Z', true);
select is(api.create_stock_entry(jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', 5, 'reason', 'Count')) -> 'qty', '-2.25'::jsonb, 'stock_take counted 5 on 7.25 -> -2.25');
select is(pg_temp.listed('X') -> 'stockStatus', '"soon"'::jsonb, 'onHand 5: 5 > 4 and 5 <= 6 -> soon');

select set_config('wrs.now', '2099-01-03T00:00:05.000Z', true);
select is(api.create_stock_entry(jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', 4, 'reason', 'Count')) -> 'qty', '-1'::jsonb, 'stock_take counted 4 on 5 -> -1');
select is(pg_temp.listed('X') -> 'stockStatus', '"reorder"'::jsonb, 'onHand 4 <= reorderLevel 4 -> reorder');

select set_config('wrs.now', '2099-01-03T00:00:06.000Z', true);
select is(api.create_stock_entry(jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', 4.0005, 'reason', 'Count')) -> 'qty', '0.001'::jsonb, 'roundQty half-up: 4.0005 - 4 = 0.0005 -> Math.round(0.5) = 1 -> 0.001');

select set_config('wrs.now', '2099-01-03T00:00:07.000Z', true);
insert into cm_out (label, result)
select 'take_zero', api.create_stock_entry(jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', 4.001, 'reason', ' Recount '));
select is(pg_temp.out('take_zero') - 'id' - 'updatedAt' - 'consumableId' - 'createdBy', '{"consumableName":"Filter X","kind":"stock_take","qty":0,"reason":"Recount","refType":null,"refId":null,"byName":"Owner Tester","createdAt":"2099-01-03T00:00:07.000Z"}'::jsonb, 'stock_take equal to onHand 4.001 still records a 0 entry; reason trimmed; byName Owner Tester');
select is(pg_temp.listed('X') -> 'onHand', '4.001'::jsonb, 'onHand = 10 + 2.5 - 5.25 - 2.25 - 1 + 0.001 + 0 = 4.001');

select set_config('wrs.now', '2099-01-03T00:00:08.000Z', true);
select is(api.create_stock_entry(jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('Z'), 'qty', 1, 'reason', repeat('r', 255))) -> 'reason', to_jsonb(repeat('r', 255)), 'reason of exactly 255 chars is accepted (Z restock qty 1)');

select is(pg_temp.err($q$select api.create_stock_entry('[]')$q$), pg_temp.bad('body'), 'stock entry: body not an object -> field body');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('consumableId', pg_temp.fx('X'), 'qty', 1))), pg_temp.bad('kind'), 'discriminatedUnion: kind missing -> field kind');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'usage', 'consumableId', pg_temp.fx('X'), 'qty', 1))), pg_temp.bad('kind'), 'kind usage is not a body option (only restock | stock_take) -> field kind');
select is(pg_temp.err($q$select api.create_stock_entry('{"kind":"bogus","consumableId":"nope"}')$q$), pg_temp.bad('kind'), 'an invalid discriminator is reported before other fields');
select is(pg_temp.err($q$select api.create_stock_entry('{"kind":"restock","consumableId":"nope","qty":0}')$q$), pg_temp.bad('consumableId'), 'consumableId not a uuid -> field consumableId, reported before qty');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', 0))), pg_temp.bad('qty'), 'restock qty 0 fails positive() -> field qty');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', '1'))), pg_temp.bad('qty'), 'restock qty as a string -> field qty');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', 1, 'reason', null))), pg_temp.bad('reason'), 'restock reason null (optional, not nullable) -> field reason');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', 1, 'reason', '   '))), pg_temp.bad('reason'), 'restock reason blank after trim -> field reason');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('X'), 'qty', 1, 'reason', repeat('r', 256)))), pg_temp.bad('reason'), 'reason 256 chars -> field reason');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', -0.001, 'reason', 'x'))), pg_temp.bad('counted'), 'stock_take counted -0.001 < min(0) -> field counted');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'qty', 1, 'reason', 'x'))), pg_temp.bad('counted'), 'stock_take sends qty instead of counted -> field counted');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('X'), 'counted', 1))), pg_temp.bad('reason'), 'stock_take reason is required -> field reason');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'restock', 'consumableId', pg_temp.fx('ghost'), 'qty', 1))), pg_temp.api_error(422, 'reference.not_found', 'Consumable not found.', '{"field":"consumableId"}'), 'stock.ts:16-18 restock to an unknown consumable -> 422 reference.not_found field consumableId');
select is(pg_temp.err(format($q$select api.create_stock_entry(%L)$q$, jsonb_build_object('kind', 'stock_take', 'consumableId', pg_temp.fx('ghost'), 'counted', 1, 'reason', 'x'))), pg_temp.api_error(422, 'reference.not_found', 'Consumable not found.', '{"field":"consumableId"}'), 'consumable.ts:150-152 stock_take on an unknown consumable -> 422 reference.not_found field consumableId');

select pg_temp.as_postgres();

insert into public.stock_entries (id, created_at, consumable_id, kind, qty, created_by)
values
  (pg_temp.fx('y_old'), '2099-01-03T00:00:00Z', pg_temp.fx('Y'), 'restock', 1, pg_temp.fx('owner')),
  (pg_temp.fx('tie_lo'), '2099-01-04T00:00:00Z', pg_temp.fx('Y'), 'restock', 2, pg_temp.fx('owner')),
  (pg_temp.fx('tie_hi'), '2099-01-04T00:00:00Z', pg_temp.fx('Y'), 'restock', 3, pg_temp.fx('owner'));

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');

select is(
  (select jsonb_build_object('total', r -> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize', 'qty', jsonb_path_query_array(r, '$.items[*].qty')) from api.list_stock_entries(jsonb_build_object('consumableId', pg_temp.fx('X'))) as r),
  '{"total":7,"page":1,"pageSize":25,"qty":[0,0.001,-1,-2.25,-5.25,2.5,10]}'::jsonb,
  'consumable.ts:134-145 listStockEntries filtered to X: 7 entries newest first (createdAt desc), default page 1 and pageSize 25'
);

select is(api.list_stock_entries(jsonb_build_object('consumableId', pg_temp.fx('X'))) -> 'items' -> 0, pg_temp.out('take_zero'), 'a listed entry equals the entry returned by create (same wire shape)');

select is(
  (select jsonb_build_object('total', r -> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize', 'qty', jsonb_path_query_array(r, '$.items[*].qty')) from api.list_stock_entries(jsonb_build_object('consumableId', pg_temp.fx('X'), 'page', 2, 'pageSize', 3)) as r),
  '{"total":7,"page":2,"pageSize":3,"qty":[-2.25,-5.25,2.5]}'::jsonb,
  'paginate: page 2 of size 3 = offset (2 - 1) * 3 = 3 -> entries 4..6 of [0, 0.001, -1, -2.25, -5.25, 2.5, 10]'
);

select is(
  (select jsonb_build_object('total', r -> 'total', 'page', r -> 'page', 'qty', jsonb_path_query_array(r, '$.items[*].qty')) from api.list_stock_entries(jsonb_build_object('consumableId', pg_temp.fx('X'), 'page', '3', 'pageSize', '3')) as r),
  '{"total":7,"page":3,"qty":[10]}'::jsonb,
  'page and pageSize as strings (querystring) behave like numbers: page 3 -> the last entry'
);

select is(
  (select jsonb_build_object('total', r -> 'total', 'items', r -> 'items') from api.list_stock_entries(jsonb_build_object('consumableId', pg_temp.fx('X'), 'page', 4, 'pageSize', 3)) as r),
  '{"total":7,"items":[]}'::jsonb,
  'page past the end -> items [] with the full total'
);

select is(
  jsonb_path_query_array(api.list_stock_entries(jsonb_build_object('consumableId', pg_temp.fx('Y'))), '$.items[*].id'),
  jsonb_build_array(pg_temp.fx('tie_hi'), pg_temp.fx('tie_lo'), pg_temp.fx('y_old')),
  'equal createdAt -> id desc tie-breaker (tie_hi > tie_lo), then the older entry'
);

select is(pg_temp.err($q$select api.list_stock_entries('{"page":0}')$q$), pg_temp.bad('page'), 'page 0 < min(1) -> field page');
select is(pg_temp.err($q$select api.list_stock_entries('{"pageSize":101}')$q$), pg_temp.bad('pageSize'), 'pageSize 101 > max(100) -> field pageSize');
select is(pg_temp.err($q$select api.list_stock_entries('{"consumableId":"nope"}')$q$), pg_temp.bad('consumableId'), 'consumableId not a uuid -> field consumableId');
select is(pg_temp.err(format($q$select api.list_stock_entries('{"q":"%s"}')$q$, repeat('q', 101))), pg_temp.bad('q'), 'q 101 chars > max(100) -> field q');
select is(api.list_stock_entries(jsonb_build_object('pageSize', 100, 'q', repeat('q', 100))) -> 'pageSize', '100'::jsonb, 'pageSize 100 and q of 100 chars are accepted');
select is(
  (api.list_stock_entries('{"consumableId":"","pageSize":1}') -> 'total')::bigint,
  (select count(*) from public.stock_entries),
  'consumableId empty string means absent: the total counts every stock entry'
);

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');

select is(
  (
    select jsonb_agg(f.label order by e.ordinality)
    from jsonb_array_elements(api.list_consumables()) with ordinality as e (item, ordinality)
    join cm_fx f on f.id = (e.item ->> 'id')::uuid
    where f.label in ('X', 'Y', 'Z')
  ),
  '["X","Y","Z"]'::jsonb,
  'consumable.ts:37 list ordered by createdAt then id: X (03:04:05.678) before Y (03:04:06) before Z (03:04:07)'
);

select is(
  (
    select jsonb_object_agg(f.label, jsonb_build_object('onHand', e.item -> 'onHand', 'stockStatus', e.item -> 'stockStatus', 'usages', jsonb_array_length(e.item -> 'usages')))
    from jsonb_array_elements(api.list_consumables()) as e (item)
    join cm_fx f on f.id = (e.item ->> 'id')::uuid
    where f.label in ('X', 'Y', 'Z')
  ),
  '{"X":{"onHand":4.001,"stockStatus":"soon","usages":1},"Y":{"onHand":6,"stockStatus":"ok","usages":0},"Z":{"onHand":1,"stockStatus":"reorder","usages":0}}'::jsonb,
  'cashier list, worked stock levels: X 4.001 vs reorder 4 -> soon (<= 6); Y 1 + 2 + 3 = 6 vs reorder 0 -> ok; Z 1 vs reorder 10 -> reorder'
);

select pg_temp.as_postgres();

insert into cm_out (label, result) select 'meter_live', to_jsonb(count(*)) from public.meter_readings;

insert into public.meter_readings (id, created_at, liters, at, logged_by)
values (gen_random_uuid(), '2099-02-27T00:00:00Z', 0, '2099-02-27T00:00:00Z', pg_temp.fx('owner'));

select pg_temp.as_employee(pg_temp.fx('washer'), 'washer');
select set_config('wrs.now', '2099-03-01T01:00:00.000Z', true);

insert into cm_out (label, result) select 'm1', api.create_meter_reading('{"liters":1000}');

select is(
  array(select jsonb_object_keys(pg_temp.out('m1')) order by 1),
  array['at', 'createdAt', 'id', 'liters', 'loggedBy', 'loggedByName', 'updatedAt'],
  'contract meterReadingSchema: exactly the 7 camelCase keys'
);

select is(
  pg_temp.out('m1') - 'id' - 'updatedAt',
  jsonb_build_object('loggedBy', pg_temp.fx('washer')) || '{"liters":1000,"at":"2099-03-01T01:00:00.000Z","loggedByName":"Washer Tester","createdAt":"2099-03-01T01:00:00.000Z"}'::jsonb,
  'meter-reading.ts:47-60 washer logs 1000 over the 2099-02-27 baseline 0 (newest at, after every live reading): 1000 < 0 is false -> allowed; at = createdAt = ctx.now, loggedBy = actor'
);

select pg_temp.as_employee(pg_temp.fx('helper'), 'helper');
select set_config('wrs.now', '2099-03-01T02:00:00.000Z', true);

select is(api.create_meter_reading('{"liters":1000}') -> 'liters', '1000'::jsonb, 'meter-reading.ts:52 helper logs 1000 again: 1000 < 1000 is false -> allowed');

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');
select set_config('wrs.now', '2099-03-01T02:30:00.000Z', true);

select is(pg_temp.err($q$select api.create_meter_reading('{"liters":999}')$q$), pg_temp.api_error(422, 'meter.below_last', 'Meter reading can''t be lower than the last one.', '{"liters":999,"last":1000}'), 'meter-reading.ts:52-54 strict mode: 999 < last 1000 -> 422 meter.below_last details {liters, last}');
select is((select count(*) from public.meter_readings), pg_temp.out('meter_live')::bigint + 3, 'the refused reading inserts nothing: live rows + baseline + 2 accepted readings');

select pg_temp.as_caller(pg_temp.fx('owner'), 'owner');
select set_config('wrs.now', '2099-03-01T03:00:00.000Z', true);
select set_config('wrs.mode', 'record', true);
select set_config('wrs.violations', '', true);

select is(app.log_meter_reading(999) ->> 'liters', '999', 'record mode: ctx.violation records instead of throwing, the reading is still inserted');
select is(current_setting('wrs.violations')::jsonb, '[{"code":"meter.below_last","message":"Meter reading can''t be lower than the last one.","details":{"liters":999,"last":1000}}]'::jsonb, 'record mode: wrs.violations holds the meter.below_last entry with {liters, last}');

select set_config('wrs.mode', '', true);
select set_config('wrs.violations', '', true);

select is(app.latest_meter_reading(), 999, 'meter-reading.ts:9-13 latestMeterReading(): newest at (03:00) -> 999');
select is(app.latest_meter_reading('2099-03-01T02:59:59.999Z'), 1000, 'asOf 02:59:59.999 -> newest at <= asOf is the 02:00 reading -> 1000');
select is(app.latest_meter_reading('2099-03-01T01:00:00.000Z'), 1000, 'asOf equal to a reading time is inclusive (at <= asOf) -> 1000');
select is(app.latest_meter_reading('2099-03-01T00:59:59.999Z'), 0, 'asOf 00:59:59.999 -> only the 2099-02-27 baseline is at <= asOf -> 0');
select is(app.latest_meter_reading((select min(m.at) from public.meter_readings m) - interval '1 millisecond'), null::integer, 'asOf 1 ms before the oldest reading -> undefined -> null');

insert into public.meter_readings (id, created_at, liters, at, logged_by)
values
  (gen_random_uuid(), '2099-03-01T23:00:00Z', 5000, '2099-03-02T00:00:00Z', pg_temp.fx('owner')),
  (gen_random_uuid(), '2099-03-01T23:30:00Z', 4000, '2099-03-02T00:00:00Z', pg_temp.fx('owner'));

select is(app.latest_meter_reading(), 4000, 'equal at -> createdAt desc decides: the 23:30-created 4000 beats the 23:00-created 5000');

select pg_temp.as_employee(pg_temp.fx('helper'), 'helper');
select set_config('wrs.now', '2099-03-02T01:00:00.000Z', true);

select is(api.create_meter_reading('{"liters":4500}') -> 'liters', '4500'::jsonb, 'last = 4000 (createdAt tie-break), so 4500 is accepted even though a 5000 reading shares that at');

select pg_temp.as_postgres();

insert into public.meter_readings (id, created_at, liters, at, logged_by)
values
  (gen_random_uuid(), '2099-02-28T15:59:59.999Z', 1, '2099-02-28T15:59:59.999Z', pg_temp.fx('owner')),
  (gen_random_uuid(), '2099-03-01T16:00:00.000Z', 2, '2099-03-01T16:00:00.000Z', pg_temp.fx('owner'));

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');

select is(
  (select jsonb_build_object('total', r -> 'total', 'liters', jsonb_path_query_array(r, '$.items[*].liters')) from api.list_meter_readings('{"date":"2099-03-01"}') as r),
  '{"total":3,"liters":[999,1000,1000]}'::jsonb,
  'meter-reading.ts:39-42 manilaDayBounds(2099-03-01) = [2099-02-28T16:00Z, 2099-03-01T16:00Z): the 01:00, 02:00, 03:00 readings, at desc; 15:59:59.999 the day before and 16:00 (end, exclusive) are out'
);

select is(api.list_meter_readings('{"date":"2099-03-01"}') -> 'items' -> 2, pg_temp.out('m1'), 'a listed reading equals the reading returned by create');

select is(
  (select jsonb_build_object('total', r -> 'total', 'liters', jsonb_path_query_array(r, '$.items[*].liters')) from api.list_meter_readings('{"date":"2099-03-02"}') as r),
  '{"total":4,"liters":[4500,4000,5000,2]}'::jsonb,
  'Manila 2099-03-02 = [03-01T16:00Z, 03-02T16:00Z): 4500 (01:00), then the two 00:00 readings by createdAt desc (4000, 5000), then 2 at the inclusive 16:00 start'
);

select is(jsonb_path_query_array(api.list_meter_readings('{"date":"2099-02-28"}'), '$.items[*].liters'), '[1]'::jsonb, 'Manila 2099-02-28 ends at 2099-02-28T16:00Z: 15:59:59.999 is inside');

select is(
  (select jsonb_build_object('total', r -> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize', 'liters', jsonb_path_query_array(r, '$.items[0 to 8].liters')) from api.list_meter_readings() as r),
  jsonb_build_object('total', pg_temp.out('meter_live')::bigint + 9) || '{"page":1,"pageSize":25,"liters":[4500,4000,5000,2,999,1000,1000,1,0]}'::jsonb,
  'no date: live rows + 9 fixtures in total, default page 1 / pageSize 25; at desc then createdAt desc puts the 9 2099 fixtures first, ending with the 02-27 baseline 0'
);

select is(
  (select jsonb_build_object('total', r -> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize', 'liters', jsonb_path_query_array(r, '$.items[*].liters')) from api.list_meter_readings('{"page":"3","pageSize":"3","date":""}') as r),
  jsonb_build_object('total', pg_temp.out('meter_live')::bigint + 9) || '{"page":3,"pageSize":3,"liters":[1000,1,0]}'::jsonb,
  'page 3 of size 3 = offset 6 -> fixtures 7..9 (1000, 1, baseline 0); date "" means absent'
);

select is(pg_temp.err($q$select api.list_meter_readings('{"date":"2099-02-30"}')$q$), pg_temp.bad('date'), 'isoDate: 2099-02-30 is not a real date -> field date');
select is(pg_temp.err($q$select api.list_meter_readings('{"date":"20990301"}')$q$), pg_temp.bad('date'), 'isoDate: 20990301 is not YYYY-MM-DD -> field date');
select is(pg_temp.err($q$select api.list_meter_readings('{"pageSize":0}')$q$), pg_temp.bad('pageSize'), 'pageSize 0 < min(1) -> field pageSize');
select is(pg_temp.err(format($q$select api.list_meter_readings('{"q":"%s"}')$q$, repeat('q', 101))), pg_temp.bad('q'), 'q 101 chars -> field q');

select is(pg_temp.err($q$select api.create_meter_reading('[]')$q$), pg_temp.bad('body'), 'meter: body not an object -> field body');
select is(pg_temp.err($q$select api.create_meter_reading('{}')$q$), pg_temp.bad('liters'), 'meter: liters missing -> field liters');
select is(pg_temp.err($q$select api.create_meter_reading('{"liters":-1}')$q$), pg_temp.bad('liters'), 'meter: liters -1 < min(0) -> field liters');
select is(pg_temp.err($q$select api.create_meter_reading('{"liters":1.5}')$q$), pg_temp.bad('liters'), 'meter: liters 1.5 not int -> field liters');
select is(pg_temp.err($q$select api.create_meter_reading('{"liters":"5000"}')$q$), pg_temp.bad('liters'), 'meter: liters as a string -> field liters');
select is(pg_temp.err($q$select api.create_meter_reading('{"liters":2147483648}')$q$), pg_temp.bad('liters'), 'meter: liters 2147483648 above the int column -> field liters (deliberate: TS would fail in MySQL with 500)');
select is((select count(*) from public.meter_readings), pg_temp.out('meter_live')::bigint + 9, 'refused meter writes inserted nothing: live rows + 9 fixtures');

select * from finish();
rollback;

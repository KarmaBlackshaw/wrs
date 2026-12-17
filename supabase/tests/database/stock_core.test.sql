begin;
create extension if not exists pgtap with schema extensions;

select plan(52);

create function pg_temp.stock_error(statement text)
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

  return jsonb_build_object('sqlstate', error_state, 'body', error_message::jsonb, 'detail', error_detail::jsonb);
end;
$$;

create function pg_temp.api_error(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'sqlstate', 'PGRST',
    'body', jsonb_build_object('code', code, 'message', message, 'details', details::text, 'hint', null),
    'detail', jsonb_build_object('status', status, 'headers', jsonb_build_object())
  )
$$;

create temp table stock_fx (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into stock_fx (label)
values ('owner'), ('cashier'), ('c1'), ('c2'), ('c3'), ('v1'), ('v2'), ('v3'), ('p_two'), ('p_half'), ('p_alt'), ('p_none'), ('ref_a'), ('ref_b'), ('ref_c'), ('ref_d'), ('ref_e'), ('ref_f'), ('ref_g'), ('ref_h'), ('ref_i'), ('ghost');

create function pg_temp.fx(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from stock_fx f where f.label = fixture_label
$$;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.label from stock_fx f where f.label in ('owner', 'cashier') loop
    perform app.auth_user_create(fixture.id, 'Stock_' || fixture.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select f.id, 'stock_' || f.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', initcap(f.label), 'Tester'
from stock_fx f
where f.label in ('owner', 'cashier');

insert into public.employee_roles (employee_id, role)
values (pg_temp.fx('owner'), 'owner'), (pg_temp.fx('cashier'), 'cashier');

insert into public.consumables (id, name, unit, kind, reorder_level)
values
  (pg_temp.fx('c1'), 'Stock c1', 'pc', 'per_unit', 10),
  (pg_temp.fx('c2'), 'Stock c2', 'pc', 'per_unit', 4),
  (pg_temp.fx('c3'), 'Stock c3', 'pc', 'per_unit', 0),
  (pg_temp.fx('v1'), 'Stock v1', 'pc', 'general', 10),
  (pg_temp.fx('v2'), 'Stock v2', 'pc', 'general', 10),
  (pg_temp.fx('v3'), 'Stock v3', 'pc', 'general', 10);

insert into public.products (id, name, kind)
values
  (pg_temp.fx('p_two'), 'Stock p two', 'other'),
  (pg_temp.fx('p_half'), 'Stock p half', 'other'),
  (pg_temp.fx('p_alt'), 'Stock p alt', 'other'),
  (pg_temp.fx('p_none'), 'Stock p none', 'other');

insert into public.product_usages (product_id, consumable_id, qty_per_unit)
values
  (pg_temp.fx('p_two'), pg_temp.fx('c1'), 0.25),
  (pg_temp.fx('p_two'), pg_temp.fx('c2'), 0.333),
  (pg_temp.fx('p_half'), pg_temp.fx('c3'), 0.001),
  (pg_temp.fx('p_alt'), pg_temp.fx('c3'), 0.003);

insert into public.stock_entries (id, consumable_id, kind, qty, created_by)
values
  (gen_random_uuid(), pg_temp.fx('v1'), 'restock', 10, pg_temp.fx('owner')),
  (gen_random_uuid(), pg_temp.fx('v1'), 'usage', -3.5, pg_temp.fx('owner')),
  (gen_random_uuid(), pg_temp.fx('v3'), 'restock', 1.25, pg_temp.fx('owner')),
  (gen_random_uuid(), pg_temp.fx('v3'), 'void', -0.25, pg_temp.fx('owner'));

select is(pg_get_function_arguments('app.round_qty(numeric)'::regprocedure) || ' -> ' || pg_get_function_result('app.round_qty(numeric)'::regprocedure), 'value numeric -> numeric', 'stock.ts:9 roundQty(value) -> app.round_qty(value numeric) returns numeric');
select is(pg_get_function_arguments('app.stock_status(numeric, numeric)'::regprocedure) || ' -> ' || pg_get_function_result('app.stock_status(numeric, numeric)'::regprocedure), 'on_hand numeric, reorder_level numeric -> text', 'stock.ts:55 stockStatus(onHand, reorderLevel) -> app.stock_status(on_hand, reorder_level) returns text');
select is(pg_get_function_arguments('app.add_stock_entry(uuid, public.stock_entry_kind, numeric, text, text, uuid)'::regprocedure) || ' -> ' || pg_get_function_result('app.add_stock_entry(uuid, public.stock_entry_kind, numeric, text, text, uuid)'::regprocedure), 'consumable_id uuid, kind stock_entry_kind, qty numeric, reason text DEFAULT NULL::text, ref_type text DEFAULT NULL::text, ref_id uuid DEFAULT NULL::uuid -> uuid', 'stock.ts:13 addStockEntry: TS params minus ctx in order, nullable args default null and last, returns the new id');
select is(pg_get_function_arguments('app.deduct_usage(uuid, numeric, text, uuid)'::regprocedure) || ' -> ' || pg_get_function_result('app.deduct_usage(uuid, numeric, text, uuid)'::regprocedure), 'product_id uuid, qty numeric, ref_type text, ref_id uuid -> void', 'stock.ts:31 deductUsage(productId, qty, refType, refId) -> app.deduct_usage returns void');
select is((select string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' order by a.attnum) from pg_attribute a where a.attrelid = 'app.stock_on_hand_v'::regclass and a.attnum > 0), 'consumable_id uuid, on_hand numeric', 'stock.ts:47 stockOnHandQuery columns consumableId, on_hand -> app.stock_on_hand_v(consumable_id, on_hand)');

select is((select c.reloptions from pg_class c where c.oid = 'app.stock_on_hand_v'::regclass), array['security_invoker=true'], 'stock_on_hand_v is a security_invoker view');

create temp table stock_functions (fn regprocedure primary key);

insert into stock_functions (fn)
values ('app.round_qty(numeric)'), ('app.stock_status(numeric, numeric)'), ('app.add_stock_entry(uuid, public.stock_entry_kind, numeric, text, text, uuid)'), ('app.deduct_usage(uuid, numeric, text, uuid)');

select is(array(select p.proname::text from stock_functions f join pg_proc p on p.oid = f.fn where p.prosecdef order by 1), array['add_stock_entry', 'deduct_usage'], 'security definer: the two writers only; the pure math helpers stay invoker');
select is((select count(*) from stock_functions f join pg_proc p on p.oid = f.fn where p.proconfig = array['search_path=""']), 4::bigint, 'all 4 stock functions pin search_path to empty');
select is(array(select p.proname::text || ':' || p.provolatile::text from stock_functions f join pg_proc p on p.oid = f.fn order by 1), array['add_stock_entry:v', 'deduct_usage:v', 'round_qty:i', 'stock_status:i'], 'writers are volatile, math helpers immutable');
select is((select count(*) from stock_functions f cross join (values ('anon'), ('authenticated')) as grantee (role_name) where has_function_privilege(grantee.role_name, f.fn, 'execute')), 0::bigint, 'no stock function is executable by anon or authenticated (4 functions x 2 roles = 8 checks, 0 allowed)');
select is((select count(*) from (values ('anon'), ('authenticated')) as grantee (role_name) where has_table_privilege(grantee.role_name, 'app.stock_on_hand_v', 'select')), 0::bigint, 'stock_on_hand_v is not selectable by anon or authenticated');

select is(app.round_qty(12.5), 12.500, 'stock.ts:9 Math.round(12500)/1000 = 12.5 (already 3 dp)');
select is(app.round_qty(1.2344), 1.234, 'Math.round(1234.4) = 1234 -> 1.234');
select is(app.round_qty(1.2345), 1.235, 'Math.round(1234.5) = 1235 (half rounds up) -> 1.235');
select is(app.round_qty(1.2346), 1.235, 'Math.round(1234.6) = 1235 -> 1.235');
select is(app.round_qty(-1.2345), -1.234, 'Math.round(-1234.5) = -1234 (half rounds toward +inf) -> -1.234');
select is(app.round_qty(-1.2346), -1.235, 'Math.round(-1234.6) = -1235 -> -1.235');
select is(app.round_qty(-0.0005), 0.000, 'Math.round(-0.5) = -0 -> 0');

select is(app.stock_status(10, 10), 'reorder', 'stock.ts:56 onHand 10 <= reorderLevel 10 -> reorder');
select is(app.stock_status(9.999, 10), 'reorder', 'onHand 9.999 <= 10 -> reorder');
select is(app.stock_status(10.001, 10), 'soon', 'onHand 10.001 > 10 and <= 15 -> soon');
select is(app.stock_status(15, 10), 'soon', 'stock.ts:60 onHand 15 <= 10 * 1.5 = 15 -> soon');
select is(app.stock_status(15.001, 10), 'ok', 'onHand 15.001 > 15 -> ok');
select is(app.stock_status(0, 0), 'reorder', 'onHand 0 <= reorderLevel 0 -> reorder');
select is(app.stock_status(0.001, 0), 'ok', 'reorderLevel 0: onHand 0.001 > 0 and > 0 * 1.5 -> ok');
select is(app.stock_status(-5, 10), 'reorder', 'negative onHand -5 <= 10 -> reorder');
select is(app.stock_status(6, 4), 'soon', 'onHand 6 <= 4 * 1.5 = 6 -> soon (boundary is inclusive)');

select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('v1')), 6.500, 'stock.ts:47 sum(e.qty): +10 and -3.5 = 6.5');
select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('v2')), 0.000, 'left join + coalesce(sum, 0): a consumable with no entries has on_hand 0');
select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('v3')), 1.000, 'sum mixes kinds: restock 1.25 + void -0.25 = 1.000');
select is((select count(*) from app.stock_on_hand_v), (select count(*) from public.consumables), 'one view row per consumable (group by c.id)');

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');
set local role postgres;
select set_config('wrs.now', '2026-03-04T05:06:07.123Z', true);
select app.add_stock_entry(pg_temp.fx('c1'), 'restock', 12.5, 'Delivery', null, null);
select set_config('wrs.now', '', true);

select is(
  (select jsonb_build_object('kind', e.kind, 'qty', e.qty, 'reason', e.reason, 'refType', e.ref_type, 'refId', e.ref_id, 'createdBy', e.created_by, 'createdAt', app.iso(e.created_at)) from public.stock_entries e where e.consumable_id = pg_temp.fx('c1') and e.kind = 'restock'),
  jsonb_build_object('kind', 'restock', 'qty', 12.5, 'reason', 'Delivery', 'refType', null, 'refId', null, 'createdBy', pg_temp.fx('cashier'), 'createdAt', '2026-03-04T05:06:07.123Z'),
  'stock.ts:19-28 insert: fields as passed, ref null, createdBy = actor (cashier), createdAt = ctx.now (wrs.now 2026-03-04T05:06:07.123Z)'
);

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');
set local role postgres;

create temp table stock_returned as
select app.add_stock_entry(pg_temp.fx('c2'), 'usage', 3, null, 'delivery', pg_temp.fx('ref_a')) as entry_id;

select is(
  (select r.entry_id from stock_returned r),
  (select e.id from public.stock_entries e where e.ref_id = pg_temp.fx('ref_a')),
  'stock.ts:19 returns the inserted record id (insertRecord returns id)'
);

select is(
  (select jsonb_build_object('kind', e.kind, 'qty', e.qty, 'reason', e.reason, 'refType', e.ref_type, 'createdBy', e.created_by) from public.stock_entries e where e.ref_id = pg_temp.fx('ref_a')),
  jsonb_build_object('kind', 'usage', 'qty', 3, 'reason', null, 'refType', 'delivery', 'createdBy', pg_temp.fx('owner')),
  'stock.ts:19 reason ?? null, refType and refId stored when given, createdBy = owner'
);

select app.add_stock_entry(pg_temp.fx('c2'), 'void', -2, null, null, pg_temp.fx('ref_b'));

select is((select e.qty from public.stock_entries e where e.ref_id = pg_temp.fx('ref_b')), -2.000, 'no sign validation in addStockEntry: kind void with qty -2 is stored as -2.000');

select is(
  pg_temp.stock_error(format($$select app.add_stock_entry(%L, 'restock', 1, null, 'x', %L)$$, pg_temp.fx('ghost'), pg_temp.fx('ref_c'))),
  pg_temp.api_error(422, 'reference.not_found', 'Consumable not found.', '{"field": "consumableId"}'::jsonb),
  'stock.ts:16-18 unknown consumable -> 422 reference.not_found, details {"field":"consumableId"}'
);

select is((select count(*) from public.stock_entries e where e.ref_id = pg_temp.fx('ref_c')), 0::bigint, 'unknown consumable inserts no stock entry');

select pg_temp.as_anon();
set local role postgres;

select is(
  pg_temp.stock_error(format($$select app.add_stock_entry(%L, 'restock', 1, null, 'x', %L)$$, pg_temp.fx('c1'), pg_temp.fx('ref_d'))),
  pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'),
  'ctx.actor required: no session -> 401 unauthorized before any insert'
);

select is((select count(*) from public.stock_entries e where e.ref_id = pg_temp.fx('ref_d')), 0::bigint, 'unauthenticated add_stock_entry inserts no stock entry');

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');
set local role postgres;

select app.deduct_usage(pg_temp.fx('p_two'), 3, 'delivery', pg_temp.fx('ref_e'));

select is(
  (select jsonb_agg(jsonb_build_object('consumable', c.name, 'kind', e.kind, 'qty', e.qty, 'reason', e.reason, 'refType', e.ref_type, 'createdBy', e.created_by) order by c.name) from public.stock_entries e join public.consumables c on c.id = e.consumable_id where e.ref_id = pg_temp.fx('ref_e')),
  jsonb_build_array(
    jsonb_build_object('consumable', 'Stock c1', 'kind', 'usage', 'qty', -0.75, 'reason', null, 'refType', 'delivery', 'createdBy', pg_temp.fx('cashier')),
    jsonb_build_object('consumable', 'Stock c2', 'kind', 'usage', 'qty', -0.999, 'reason', null, 'refType', 'delivery', 'createdBy', pg_temp.fx('cashier'))
  ),
  'stock.ts:31-47 product with 2 usages, qty 3: one usage entry per consumable, c1 round(-0.25 * 3 = -0.75) = -0.75, c2 round(-0.333 * 3 = -0.999) = -0.999, reason null, createdBy = actor'
);

select app.deduct_usage(pg_temp.fx('p_two'), 1, 'delivery', pg_temp.fx('ref_f'));

select is((select jsonb_agg(e.qty order by c.name) from public.stock_entries e join public.consumables c on c.id = e.consumable_id where e.ref_id = pg_temp.fx('ref_f')), '[-0.25, -0.333]'::jsonb, 'qty 1: -0.25 * 1 = -0.25 and -0.333 * 1 = -0.333');

select app.deduct_usage(pg_temp.fx('p_half'), 0.5, 'delivery', pg_temp.fx('ref_g'));

select is((select e.qty from public.stock_entries e where e.ref_id = pg_temp.fx('ref_g')), 0.000, 'stock.ts:40 fractional qty 0.5, qtyPerUnit 0.001: roundQty(-0.0005) = Math.round(-0.5)/1000 = -0 -> stored 0');

select app.deduct_usage(pg_temp.fx('p_alt'), 0.5, 'delivery', pg_temp.fx('ref_h'));

select is((select e.qty from public.stock_entries e where e.ref_id = pg_temp.fx('ref_h')), -0.001, 'qtyPerUnit 0.003 * qty 0.5 = -0.0015: Math.round(-1.5) = -1 -> -0.001');

select lives_ok(format($$select app.deduct_usage(%L, 5, 'delivery', %L)$$, pg_temp.fx('p_none'), pg_temp.fx('ref_i')), 'stock.ts:32-33 product with no usages: no error');

select is((select count(*) from public.stock_entries e where e.ref_id = pg_temp.fx('ref_i')), 0::bigint, 'product with no usages adds no entries');

select lives_ok(format($$select app.deduct_usage(%L, 5, 'delivery', %L)$$, pg_temp.fx('ghost'), pg_temp.fx('ref_i')), 'unknown product id behaves as no usages: no error');

select is((select count(*) from public.stock_entries e where e.ref_id = pg_temp.fx('ref_i')), 0::bigint, 'unknown product id adds no entries');

select pg_temp.as_anon();
set local role postgres;

select is(
  pg_temp.stock_error(format($$select app.deduct_usage(%L, 3, 'delivery', %L)$$, pg_temp.fx('p_two'), pg_temp.fx('ref_d'))),
  pg_temp.api_error(401, 'unauthorized', 'Your session has expired. Log in again.'),
  'ctx.actor required: deduct_usage with no session -> 401 unauthorized'
);

select is((select count(*) from public.stock_entries e where e.ref_id = pg_temp.fx('ref_d')), 0::bigint, 'unauthenticated deduct_usage inserts no stock entry');

select pg_temp.as_postgres();

select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('c1')), 12.5 - 0.75 - 0.25, 'view after writes: c1 = restock 12.5 + usage -0.75 + usage -0.25 = 11.5');
select is(app.stock_status((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('c1')), 10), 'soon', 'c1 on_hand 11.5, reorder 10: 11.5 > 10 and <= 15 -> soon');
select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('c3')), -0.001, 'view after writes: c3 = usage 0 + usage -0.001 = -0.001');

select * from finish();
rollback;

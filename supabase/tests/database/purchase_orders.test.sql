begin;
create extension if not exists pgtap with schema extensions;

select plan(68);

create function pg_temp.po_error(statement text)
returns text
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
    return 'sqlstate:' || error_state;
  end if;

  return (error_detail::jsonb ->> 'status') || ':' || (error_message::jsonb ->> 'code') || ':' || coalesce((error_message::jsonb ->> 'details')::jsonb::text, '');
end;
$$;

create temp table po_fx (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into po_fx (label)
values ('owner'), ('cashier'), ('sup'), ('sup2'), ('sup_off'), ('cons'), ('cons2'), ('prod_plain'), ('prod_round'), ('ghost');

create function pg_temp.fx(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from po_fx f where f.label = fixture_label
$$;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.label from po_fx f where f.label in ('owner', 'cashier') loop
    perform app.auth_user_create(fixture.id, 'Po_' || fixture.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select f.id, 'po_' || f.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', initcap(f.label), 'Tester'
from po_fx f
where f.label in ('owner', 'cashier');

insert into public.employee_roles (employee_id, role)
values (pg_temp.fx('owner'), 'owner'), (pg_temp.fx('cashier'), 'cashier');

insert into public.suppliers (id, name, active)
values (pg_temp.fx('sup'), 'Po Supplier One', true), (pg_temp.fx('sup2'), 'Po Supplier Two', true), (pg_temp.fx('sup_off'), 'Po Supplier Off', false);

insert into public.consumables (id, name, unit, kind, reorder_level)
values (pg_temp.fx('cons'), 'Po cap', 'pc', 'per_unit', 10), (pg_temp.fx('cons2'), 'Po label', 'pc', 'general', 10);

insert into public.products (id, name, kind, container_type)
values (pg_temp.fx('prod_plain'), 'Po plain', 'other', null), (pg_temp.fx('prod_round'), 'Po round', 'refill', 'round');

grant select on po_fx to authenticated, anon;
grant execute on function pg_temp.fx(text), pg_temp.po_error(text) to authenticated, anon;

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname in ('suppliers', 'purchase_orders', 'purchase_order_lines', 'purchase_receipts', 'purchase_receipt_lines') and c.relrowsecurity),
  5::bigint,
  'all five purchasing tables have RLS enabled'
);

select is(
  (select count(*) from (values ('suppliers'), ('purchase_orders'), ('purchase_order_lines'), ('purchase_receipts'), ('purchase_receipt_lines')) t (name) cross join (values ('anon'), ('authenticated')) g (role_name) cross join (values ('insert'), ('update'), ('delete')) p (privilege) where has_table_privilege(g.role_name, 'public.' || t.name, p.privilege)),
  0::bigint,
  'anon and authenticated hold no write privilege on any purchasing table'
);

select is(
  (select count(*) from (values ('suppliers'), ('purchase_orders'), ('purchase_order_lines'), ('purchase_receipts'), ('purchase_receipt_lines')) t (name) where has_table_privilege('anon', 'public.' || t.name, 'select')),
  0::bigint,
  'anon cannot select any purchasing table'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'api' and p.proname in ('list_suppliers', 'list_supplier_options', 'create_supplier', 'update_supplier', 'list_purchase_orders', 'get_purchase_order', 'create_purchase_order', 'update_purchase_order', 'send_purchase_order', 'cancel_purchase_order', 'close_purchase_order', 'receive_purchase_order' ) and not p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')),
  12::bigint,
  'all 12 purchasing api functions are security invoker, executable by authenticated, not by anon'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname in ('purchase_order_number', 'to_purchase_order', 'purchase_order_json', 'lock_purchase_order', 'purchasing_date', 'require_purchasing_supplier', 'purchase_order_lines_input', 'replace_purchase_order_lines', 'purchasing_text', 'supplier_fields', 'to_supplier') and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0::bigint,
  'purchasing helper functions are not executable by anon or authenticated'
);

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');

select is(
  pg_temp.po_error($$select api.list_purchase_orders('{}')$$),
  '403:auth.role_forbidden:',
  'cashier cannot list purchase orders'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 1, 'unitCost', 100))))),
  '403:auth.role_forbidden:',
  'cashier cannot create a purchase order'
);

select is((select count(*) from public.purchase_orders), 0::bigint, 'cashier sees no purchase order rows through RLS');

select pg_temp.as_anon();

select is(
  pg_temp.po_error($$select api.list_purchase_orders('{}')$$),
  'sqlstate:42501',
  'anon cannot call the list function'
);

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');
set local role postgres;

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', '[]'::jsonb))),
  '400:validation:{"field": "lines"}',
  'create with no lines is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'productId', pg_temp.fx('prod_plain'), 'qty', 1, 'unitCost', 100))))),
  '400:validation:{"field": "lines", "index": 0}',
  'a line naming both a product and a consumable is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('qty', 1, 'unitCost', 100))))),
  '400:validation:{"field": "lines", "index": 0}',
  'a line naming neither a product nor a consumable is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 0, 'unitCost', 100))))),
  '400:validation:{"field": "lines", "index": 0}',
  'zero qty is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 1, 'unitCost', -1))))),
  '400:validation:{"field": "lines", "index": 0}',
  'negative unit cost is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', '1', 'unitCost', 100))))),
  '400:validation:{"field": "lines", "index": 0}',
  'string qty is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('productId', pg_temp.fx('prod_round'), 'qty', 1.5, 'unitCost', 100))))),
  '400:validation:{"field": "lines", "index": 0}',
  'a container product cannot be ordered in fractions'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('ghost'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 1, 'unitCost', 100))))),
  '422:reference.not_found:{"field": "supplierId"}',
  'unknown supplier is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup_off'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 1, 'unitCost', 100))))),
  '422:validation:{"field": "supplierId"}',
  'inactive supplier is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('ghost'), 'qty', 1, 'unitCost', 100))))),
  '422:reference.not_found:{"field": "lines", "index": 0}',
  'unknown consumable on a line is rejected'
);

select is(
  pg_temp.po_error(format($$select api.create_purchase_order(%L)$$, jsonb_build_object('supplierId', pg_temp.fx('sup'), 'expectedOn', '2026-02-30', 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 1, 'unitCost', 100))))),
  '400:validation:{"field": "expectedOn"}',
  'an impossible expected date is rejected'
);

select is((select count(*) from public.purchase_orders where supplier_id in (pg_temp.fx('sup'), pg_temp.fx('sup2'), pg_temp.fx('sup_off'))), 0::bigint, 'no rejected create left a purchase order behind');

create temp table po_created as
select api.create_purchase_order(jsonb_build_object(
  'supplierId', pg_temp.fx('sup'),
  'expectedOn', '2026-03-10',
  'notes', '  Call before delivery  ',
  'lines', jsonb_build_array(
    jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 10, 'unitCost', 250),
    jsonb_build_object('consumableId', pg_temp.fx('cons2'), 'qty', 2.5, 'unitCost', 1000),
    jsonb_build_object('productId', pg_temp.fx('prod_round'), 'qty', 4, 'unitCost', 15000),
    jsonb_build_object('productId', pg_temp.fx('prod_plain'), 'qty', 1, 'unitCost', 500)
  )
)) as po;

select is(
  (select jsonb_build_object('status', c.po ->> 'status', 'supplierName', c.po ->> 'supplierName', 'expectedOn', c.po ->> 'expectedOn', 'notes', c.po ->> 'notes', 'lineCount', c.po -> 'lineCount', 'total', c.po -> 'total', 'receivedTotal', c.po -> 'receivedTotal', 'number', c.po ->> 'number' ~ '^PO-\d{4,}$') from po_created c),
  jsonb_build_object('status', 'draft', 'supplierName', 'Po Supplier One', 'expectedOn', '2026-03-10', 'notes', 'Call before delivery', 'lineCount', 4, 'total', 2500 + 2500 + 60000 + 500, 'receivedTotal', 0, 'number', true),
  'create returns a draft detail with trimmed notes, line count and total = sum(round(qty * cost))'
);

select is(
  (select jsonb_agg(l ->> 'itemName' || ':' || (l ->> 'position') || ':' || (l ->> 'isStocked') order by (l ->> 'position')::int) from po_created c, jsonb_array_elements(c.po -> 'lines') l),
  '["Po cap:1:true", "Po label:2:true", "Po round:3:true", "Po plain:4:false"]'::jsonb,
  'lines keep their order and flag which items are stocked (consumables and container products yes, plain products no)'
);

select is(
  (select c.po::text ~ '\+00:00' from po_created c),
  false,
  'timestamps on the wire carry no +00:00 offset'
);

create temp table po_ids as
select
  (c.po ->> 'id')::uuid as po_id,
  (select (l ->> 'id')::uuid from jsonb_array_elements(c.po -> 'lines') l where l ->> 'position' = '1') as l_cap,
  (select (l ->> 'id')::uuid from jsonb_array_elements(c.po -> 'lines') l where l ->> 'position' = '2') as l_label,
  (select (l ->> 'id')::uuid from jsonb_array_elements(c.po -> 'lines') l where l ->> 'position' = '3') as l_round,
  (select (l ->> 'id')::uuid from jsonb_array_elements(c.po -> 'lines') l where l ->> 'position' = '4') as l_plain
from po_created c;

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select l_cap from po_ids), 'qty', 1))))),
  '409:purchase_order.invalid_status:{"status": "draft"}',
  'a draft order cannot be received'
);

select is(
  pg_temp.po_error(format($$select api.close_purchase_order(%L)$$, (select po_id from po_ids))),
  '409:purchase_order.invalid_status:{"status": "draft"}',
  'a draft order cannot be closed'
);

select is(
  (select api.update_purchase_order((select po_id from po_ids), '{"notes": null, "expectedOn": null}'::jsonb) ->> 'notes'),
  null,
  'a draft can be edited: notes cleared'
);

select is(
  (select jsonb_array_length(api.update_purchase_order((select po_id from po_ids), jsonb_build_object('supplierId', pg_temp.fx('sup2'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 10, 'unitCost', 250), jsonb_build_object('consumableId', pg_temp.fx('cons2'), 'qty', 2.5, 'unitCost', 1000), jsonb_build_object('productId', pg_temp.fx('prod_round'), 'qty', 4, 'unitCost', 15000), jsonb_build_object('productId', pg_temp.fx('prod_plain'), 'qty', 1, 'unitCost', 500)))) -> 'lines')),
  4,
  'update replaces the lines wholesale and may change supplier'
);

create temp table po_ids2 as
select
  (select po_id from po_ids) as po_id,
  (select (l ->> 'id')::uuid from jsonb_array_elements(api.get_purchase_order((select po_id from po_ids)) -> 'lines') l where l ->> 'position' = '1') as l_cap,
  (select (l ->> 'id')::uuid from jsonb_array_elements(api.get_purchase_order((select po_id from po_ids)) -> 'lines') l where l ->> 'position' = '2') as l_label,
  (select (l ->> 'id')::uuid from jsonb_array_elements(api.get_purchase_order((select po_id from po_ids)) -> 'lines') l where l ->> 'position' = '3') as l_round,
  (select (l ->> 'id')::uuid from jsonb_array_elements(api.get_purchase_order((select po_id from po_ids)) -> 'lines') l where l ->> 'position' = '4') as l_plain;

select is(api.get_purchase_order((select po_id from po_ids2)) ->> 'supplierName', 'Po Supplier Two', 'get shows the updated supplier');

select is(
  pg_temp.po_error(format($$select api.get_purchase_order(%L)$$, pg_temp.fx('ghost'))),
  '404:not_found:{"id": "' || pg_temp.fx('ghost') || '"}',
  'unknown purchase order -> 404'
);

select is(api.send_purchase_order((select po_id from po_ids2)) ->> 'status', 'ordered', 'send moves a draft to ordered');

select isnt((select (api.get_purchase_order((select po_id from po_ids2)) ->> 'orderedAt')), null, 'send stamps orderedAt');

select is(
  pg_temp.po_error(format($$select api.send_purchase_order(%L)$$, (select po_id from po_ids2))),
  '409:purchase_order.invalid_status:{"status": "ordered"}',
  'an ordered order cannot be sent again'
);

select is(
  pg_temp.po_error(format($$select api.update_purchase_order(%L, '{"notes": "x"}')$$, (select po_id from po_ids2))),
  '409:purchase_order.invalid_status:{"status": "ordered"}',
  'only drafts can be edited'
);

select is(
  pg_temp.po_error(format($$select api.close_purchase_order(%L)$$, (select po_id from po_ids2))),
  '409:purchase_order.invalid_status:{"status": "ordered"}',
  'an order with nothing received cannot be closed'
);

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', '[]'::jsonb))),
  '400:validation:{"field": "lines"}',
  'receiving with no lines is rejected'
);

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', pg_temp.fx('ghost'), 'qty', 1))))),
  '422:reference.not_found:{"field": "lines", "index": 0}',
  'receiving a line that is not on the order is rejected'
);

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 10.001))))),
  '422:purchase_order.over_receipt:{"field": "lines", "index": 0, "remaining": 10.000}',
  'receiving more than ordered is rejected with the remaining qty'
);

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 1), jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 1))))),
  '400:validation:{"field": "lines", "index": 1}',
  'the same line twice in one receipt is rejected'
);

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select l_round from po_ids2), 'qty', 1.5))))),
  '400:validation:{"field": "lines", "index": 0}',
  'a container line must be received in whole units'
);

select is((select count(*) from public.purchase_receipts r where r.purchase_order_id in (select po.id from public.purchase_orders po where po.supplier_id in (pg_temp.fx('sup'), pg_temp.fx('sup2'), pg_temp.fx('sup_off')))), 0::bigint, 'rejected receipts leave no receipt rows');
select is((select count(*) from public.stock_entries e where e.ref_type = 'purchase_receipt_line' and e.consumable_id in (pg_temp.fx('cons'), pg_temp.fx('cons2'))), 0::bigint, 'rejected receipts leave no stock entries');

create temp table po_before as
select (select coalesce(sum(m.qty), 0) from public.container_movements m where m.type = 'purchased' and m.container_type = 'round') as moved;

select is(
  (select api.receive_purchase_order((select po_id from po_ids2), jsonb_build_object('notes', 'First truck', 'lines', jsonb_build_array(
    jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 6, 'unitCost', 260),
    jsonb_build_object('lineId', (select l_round from po_ids2), 'qty', 4)
  ))) ->> 'status'),
  'partly_received',
  'a partial receipt moves the order to partly_received'
);

select is(
  (select jsonb_agg(jsonb_build_object('qty', e.qty, 'kind', e.kind, 'unitCost', rl.unit_cost, 'refType', e.ref_type, 'createdBy', e.created_by)) from public.stock_entries e join public.purchase_receipt_lines rl on rl.id = e.ref_id where e.consumable_id = pg_temp.fx('cons')),
  jsonb_build_array(jsonb_build_object('qty', 6.000, 'kind', 'restock', 'unitCost', 260, 'refType', 'purchase_receipt_line', 'createdBy', pg_temp.fx('owner'))),
  'receiving a consumable line adds a restock entry at the received cost (override 260, not the ordered 250)'
);

select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('cons')), 6.000, 'on-hand reflects the partial receipt');

select is(
  (select coalesce(sum(m.qty), 0) from public.container_movements m where m.type = 'purchased' and m.container_type = 'round') - (select moved from po_before),
  4::bigint,
  'receiving a container product line records a purchased container movement'
);

select is(
  (select jsonb_agg(jsonb_build_object('itemName', l ->> 'itemName', 'received', l -> 'receivedQty', 'remaining', l -> 'remainingQty') order by (l ->> 'position')::int) from jsonb_array_elements(api.get_purchase_order((select po_id from po_ids2)) -> 'lines') l),
  jsonb_build_array(
    jsonb_build_object('itemName', 'Po cap', 'received', 6.000, 'remaining', 4.000),
    jsonb_build_object('itemName', 'Po label', 'received', 0, 'remaining', 2.500),
    jsonb_build_object('itemName', 'Po round', 'received', 4.000, 'remaining', 0.000),
    jsonb_build_object('itemName', 'Po plain', 'received', 0, 'remaining', 1.000)
  ),
  'detail shows received and remaining per line'
);

select is((api.get_purchase_order((select po_id from po_ids2)) -> 'receivedTotal'), to_jsonb(1560 + 60000), 'receivedTotal sums received qty at received cost');

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 4.001))))),
  '422:purchase_order.over_receipt:{"field": "lines", "index": 0, "remaining": 4.000}',
  'a second receipt cannot exceed what is still outstanding'
);

select is(
  pg_temp.po_error(format($$select api.cancel_purchase_order(%L)$$, (select po_id from po_ids2))),
  '409:purchase_order.invalid_status:{"status": "partly_received"}',
  'a partly received order cannot be cancelled'
);

select is(
  (select api.receive_purchase_order((select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(
    jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 4),
    jsonb_build_object('lineId', (select l_label from po_ids2), 'qty', 2.5),
    jsonb_build_object('lineId', (select l_plain from po_ids2), 'qty', 1)
  ))) ->> 'status'),
  'received',
  'receiving the rest moves the order to received'
);

select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('cons')), 10.000, 'on-hand adds up across both receipts');
select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('cons2')), 2.500, 'fractional consumable qty is stocked as received');

select is(
  (select count(*) from public.stock_entries e where e.ref_type = 'purchase_receipt_line' and e.consumable_id in (pg_temp.fx('cons'), pg_temp.fx('cons2'))),
  3::bigint,
  'one stock entry per received consumable line (plain products add none)'
);

select is(
  (select jsonb_array_length(api.get_purchase_order((select po_id from po_ids2)) -> 'receipts')),
  2,
  'detail lists both receipts'
);

select isnt((api.get_purchase_order((select po_id from po_ids2)) ->> 'closedAt'), null, 'a fully received order is stamped closed');

select is(
  pg_temp.po_error(format($$select api.receive_purchase_order(%L, %L)$$, (select po_id from po_ids2), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select l_cap from po_ids2), 'qty', 1))))),
  '409:purchase_order.invalid_status:{"status": "received"}',
  'a received order cannot be received again'
);

create temp table po_short as
select api.create_purchase_order(jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons2'), 'qty', 5, 'unitCost', 100)))) ->> 'id' as id;

select api.send_purchase_order((select id::uuid from po_short));
select api.receive_purchase_order((select id::uuid from po_short), jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('lineId', (select (l ->> 'id')::uuid from jsonb_array_elements(api.get_purchase_order((select id::uuid from po_short)) -> 'lines') l), 'qty', 2))));

select is(api.close_purchase_order((select id::uuid from po_short)) ->> 'status', 'received', 'a partly received order can be closed short');
select is((select v.on_hand from app.stock_on_hand_v v where v.consumable_id = pg_temp.fx('cons2')), 4.500, 'closing short keeps what was received and adds nothing');

create temp table po_cancel as
select api.create_purchase_order(jsonb_build_object('supplierId', pg_temp.fx('sup'), 'lines', jsonb_build_array(jsonb_build_object('consumableId', pg_temp.fx('cons'), 'qty', 5, 'unitCost', 100)))) ->> 'id' as id;

select is(api.cancel_purchase_order((select id::uuid from po_cancel)) ->> 'status', 'cancelled', 'a draft can be cancelled');
select is(
  pg_temp.po_error(format($$select api.send_purchase_order(%L)$$, (select id from po_cancel))),
  '409:purchase_order.invalid_status:{"status": "cancelled"}',
  'a cancelled order cannot be sent'
);

select is(
  (select jsonb_agg(i ->> 'status' order by i ->> 'number' desc) from jsonb_array_elements(api.list_purchase_orders('{"supplierId": null}') -> 'items') i where (i ->> 'id')::uuid in (select po.id from public.purchase_orders po where po.supplier_id in (pg_temp.fx('sup'), pg_temp.fx('sup2'), pg_temp.fx('sup_off')))),
  '["cancelled", "received", "received"]'::jsonb,
  'list is newest first'
);

select is((api.list_purchase_orders(jsonb_build_object('status', 'cancelled', 'supplierId', pg_temp.fx('sup'))) -> 'total'), '1'::jsonb, 'list filters by status');
select is((api.list_purchase_orders(jsonb_build_object('supplierId', pg_temp.fx('sup2'))) -> 'total'), '1'::jsonb, 'list filters by supplier');
select is((api.list_purchase_orders(jsonb_build_object('q', 'supplier two')) -> 'total'), '1'::jsonb, 'list searches the supplier name');
select is(
  pg_temp.po_error($$select api.list_purchase_orders('{"status": "nope"}')$$),
  '400:validation:{"field": "status"}',
  'list rejects an unknown status'
);

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');

select is((select count(*) from public.purchase_orders where supplier_id in (pg_temp.fx('sup'), pg_temp.fx('sup2'), pg_temp.fx('sup_off'))), 3::bigint, 'owner reads purchase orders through RLS');
select is((select count(*) from public.purchase_receipt_lines rl join public.purchase_receipts r on r.id = rl.purchase_receipt_id where r.purchase_order_id in (select po.id from public.purchase_orders po where po.supplier_id in (pg_temp.fx('sup'), pg_temp.fx('sup2'), pg_temp.fx('sup_off')))), 6::bigint, 'owner reads receipt lines through RLS');

select * from finish();
rollback;

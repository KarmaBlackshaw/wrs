begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

create temp view seeded_customers as
select
  c.*,
  (select o.rider_id from public.customer_ownerships as o where o.customer_id = c.id and o.event = 'created') as seeded_rider_id,
  c.deposit_waived and not exists (
    select 1 from public.approval_requests as a where a.kind = 'waiver' and a.customer_id = c.id and a.status = 'approved'
  ) as seeded_deposit_waived
from public.customers as c;

select is(
  (
    select jsonb_agg(c.id order by c.id)
    from public.customers as c
    where c.id between seed.id(3, 1) and seed.id(3, 15)
  ),
  (select jsonb_agg(seed.id(3, n) order by seed.id(3, n)) from generate_series(1, 15) as n),
  'customers: 15 rows at fixed ids seed.id(3, 1..15) = the 15 entries of 05_customers.ts, id(ID_GROUP.customer, i + 1)'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_object('name', c.first_name || ' ' || c.last_name, 'phone', c.phone, 'rider', c.seeded_rider_id, 'credit', c.credit_enabled, 'limit', c.credit_limit, 'waived', c.seeded_deposit_waived)
      order by c.id
    )
    from pg_temp.seeded_customers as c
    where c.id in (seed.id(3, 1), seed.id(3, 2), seed.id(3, 8), seed.id(3, 13), seed.id(3, 15))
  ),
  '[
    {"name": "Aling Rosa Hernandez", "phone": "09170000001", "rider": "00000000-0000-4000-8000-000100000003", "credit": false, "limit": null, "waived": false},
    {"name": "Mang Tomas Villaruel", "phone": "09170000002", "rider": "00000000-0000-4000-8000-000100000004", "credit": true, "limit": 200000, "waived": false},
    {"name": "Danilo Aquino", "phone": "09170000008", "rider": "00000000-0000-4000-8000-000100000001", "credit": true, "limit": 250000, "waived": true},
    {"name": "Marilou Espino", "phone": "09170000013", "rider": null, "credit": false, "limit": null, "waived": true},
    {"name": "Teresita Navarro", "phone": "09170000015", "rider": null, "credit": false, "limit": null, "waived": false}
  ]'::jsonb,
  'customers: entry 1 has rider1 and no credit; 2 has rider2 and credit 200000; 8 has owner, credit 250000 and deposit waived; 13 has no rider and deposit waived; 15 has neither rider nor flags (defaults false, null)'
);

select is(
  (select count(*)::int from public.customers where id between seed.id(3, 1) and seed.id(3, 15) and credit_enabled),
  7,
  'customers: credit_enabled on entries 2, 4, 6, 8, 10, 12, 14 = 7 rows, and every one of them has a credit_limit'
);

select is(
  (select count(*)::int from public.customers where id between seed.id(3, 1) and seed.id(3, 15) and credit_enabled <> (credit_limit is not null)),
  0,
  'customers: credit_limit is set exactly when credit_enabled is true'
);

select is(
  (select count(*)::int from pg_temp.seeded_customers where id between seed.id(3, 1) and seed.id(3, 15) and seeded_deposit_waived),
  3,
  'customers: deposit_waived on entries 3, 8, 13 = 3 rows'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('id', o.id, 'customer', o.customer_id, 'rider', o.rider_id, 'event', o.event::text, 'by', o.by_employee_id) order by o.id)
    from public.customer_ownerships as o
    where o.id in (seed.id(14, 1), seed.id(14, 15))
  ),
  '[
    {"id": "00000000-0000-4000-8000-001400000001", "customer": "00000000-0000-4000-8000-000300000001", "rider": "00000000-0000-4000-8000-000100000003", "event": "created", "by": "00000000-0000-4000-8000-000100000001"},
    {"id": "00000000-0000-4000-8000-001400000015", "customer": "00000000-0000-4000-8000-000300000015", "rider": null, "event": "created", "by": "00000000-0000-4000-8000-000100000001"}
  ]'::jsonb,
  'customer_ownerships: one created row per customer at seed.id(14, i), same rider as the customer (entry 1 rider1, entry 15 none), by the owner'
);

select is(
  (select count(*)::int from public.customer_ownerships where id between seed.id(14, 1) and seed.id(14, 15)),
  15,
  'customer_ownerships: 15 rows for 15 customers'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('name', name, 'unit', unit, 'kind', kind::text, 'reorder', reorder_level, 'liters', interval_liters, 'days', interval_days) order by id)
    from public.consumables
    where id between seed.id(5, 1) and seed.id(5, 7)
  ),
  '[
    {"name": "Cap", "unit": "pc", "kind": "per_unit", "reorder": 200, "liters": null, "days": null},
    {"name": "Seal", "unit": "pc", "kind": "per_unit", "reorder": 200, "liters": null, "days": null},
    {"name": "Sediment filter", "unit": "pc", "kind": "maintenance", "reorder": 2, "liters": 20000, "days": 30},
    {"name": "Carbon filter", "unit": "pc", "kind": "maintenance", "reorder": 1, "liters": 40000, "days": 90},
    {"name": "RO membrane", "unit": "pc", "kind": "maintenance", "reorder": 1, "liters": 400000, "days": 730},
    {"name": "UV lamp", "unit": "pc", "kind": "maintenance", "reorder": 1, "liters": null, "days": 365},
    {"name": "Sanitizer", "unit": "L", "kind": "general", "reorder": 2, "liters": null, "days": null}
  ]'::jsonb,
  'consumables: 7 rows at seed.id(5, 1..7) = CONSUMABLE.cap..sanitizer in 09_consumables.ts order, UV lamp has days only, sanitizer is general in litres'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('product', product_id, 'consumable', consumable_id, 'qty', qty_per_unit) order by product_id, consumable_id)
    from public.product_usages
    where product_id in (seed.id(4, 1), seed.id(4, 2))
  ),
  '[
    {"product": "00000000-0000-4000-8000-000400000001", "consumable": "00000000-0000-4000-8000-000500000001", "qty": 1},
    {"product": "00000000-0000-4000-8000-000400000001", "consumable": "00000000-0000-4000-8000-000500000002", "qty": 1},
    {"product": "00000000-0000-4000-8000-000400000002", "consumable": "00000000-0000-4000-8000-000500000001", "qty": 1},
    {"product": "00000000-0000-4000-8000-000400000002", "consumable": "00000000-0000-4000-8000-000500000002", "qty": 1}
  ]'::jsonb,
  'product_usages: each refill (round, slim) uses 1 cap and 1 seal = 4 rows, matching 10_product_usages.ts'
);

select is(
  (
    select count(*)::int
    from public.product_usages as u
    join public.products as p on p.id = u.product_id
    join public.consumables as c on c.id = u.consumable_id
    where u.product_id in (seed.id(4, 1), seed.id(4, 2))
  ),
  4,
  'product_usages: every usage row resolves to an existing product and consumable'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('id', id, 'consumable', consumable_id, 'qty', qty) order by id)
    from public.stock_entries
    where id between seed.id(6, 1) and seed.id(6, 7)
  ),
  '[
    {"id": "00000000-0000-4000-8000-000600000001", "consumable": "00000000-0000-4000-8000-000500000001", "qty": 2000},
    {"id": "00000000-0000-4000-8000-000600000002", "consumable": "00000000-0000-4000-8000-000500000002", "qty": 1400},
    {"id": "00000000-0000-4000-8000-000600000003", "consumable": "00000000-0000-4000-8000-000500000003", "qty": 6},
    {"id": "00000000-0000-4000-8000-000600000004", "consumable": "00000000-0000-4000-8000-000500000004", "qty": 3},
    {"id": "00000000-0000-4000-8000-000600000005", "consumable": "00000000-0000-4000-8000-000500000005", "qty": 3},
    {"id": "00000000-0000-4000-8000-000600000006", "consumable": "00000000-0000-4000-8000-000500000006", "qty": 3},
    {"id": "00000000-0000-4000-8000-000600000007", "consumable": "00000000-0000-4000-8000-000500000007", "qty": 6}
  ]'::jsonb,
  'stock_entries: opening stock at seed.id(6, 1..7), consumable i gets 2000 caps, 1400 seals, 6 sediment, 3 carbon, 3 RO, 3 UV, 6 sanitizer'
);

select is(
  (
    select jsonb_build_object('kinds', jsonb_agg(distinct kind::text), 'reasons', jsonb_agg(distinct reason), 'by', jsonb_agg(distinct created_by))
    from public.stock_entries
    where id between seed.id(6, 1) and seed.id(6, 7)
  ),
  '{"kinds": ["restock"], "reasons": ["Opening stock"], "by": ["00000000-0000-4000-8000-000100000001"]}'::jsonb,
  'stock_entries: all 7 rows are restock, reason Opening stock, created by the owner'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_object('type', type::text, 'container', container_type, 'qty', qty, 'full', "full", 'from', from_location::text, 'to', to_location::text, 'rider', rider_id, 'customer', customer_id, 'reason', reason, 'ref', ref_type)
      order by id
    )
    from public.container_movements
    where id in (seed.id(7, 1), seed.id(7, 2))
  ),
  '[
    {"type": "purchased", "container": "round", "qty": 200, "full": false, "from": "external", "to": "station", "rider": null, "customer": null, "reason": "Opening stock", "ref": "opening"},
    {"type": "purchased", "container": "slim", "qty": 80, "full": false, "from": "external", "to": "station", "rider": null, "customer": null, "reason": "Opening stock", "ref": "opening"}
  ]'::jsonb,
  'container_movements: 200 empty round and 80 empty slim purchased from external to station, as move() in 12_container_movements.ts builds them (no rider, no customer)'
);

select is(
  (select count(*)::int from public.container_movements where ref_type = 'opening' and created_by = seed.id(1, 1) and created_at = updated_at),
  2,
  'container_movements: both opening rows are created by the owner and carry updated_at = created_at = masterDataAt'
);

select is(
  (
    select jsonb_agg(name order by id)
    from public.expense_categories
    where id between seed.id(8, 1) and seed.id(8, 9)
  ),
  '["Consumables", "Electricity", "Water supply", "Fuel", "Repairs", "Payroll", "Loans and advances", "Rent", "Other"]'::jsonb,
  'expense_categories: 9 rows at seed.id(8, 1..9) in 13_expense_categories.ts order, all active by default'
);

select is(
  (
    select count(distinct created_at)::int
    from (
      select created_at from public.customers where id between seed.id(3, 1) and seed.id(3, 15)
      union all select created_at from public.consumables where id between seed.id(5, 1) and seed.id(5, 7)
      union all select created_at from public.stock_entries where id between seed.id(6, 1) and seed.id(6, 7)
      union all select created_at from public.container_movements where ref_type = 'opening'
      union all select created_at from public.products where id between seed.id(4, 1) and seed.id(4, 6)
    ) as t
  ),
  1,
  'customers, consumables, stock entries, opening movements and products all share one created_at (masterDataAt = Manila midnight of window start minus 1 day)'
);

select * from finish();
rollback;

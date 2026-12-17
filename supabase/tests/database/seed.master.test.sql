begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

select is(
  (select count(*)::int from public.settings where effective_from = '2024-12-31T16:00:00Z'::timestamptz and key in (
    'rider.dailyQuota', 'rider.incentivePerContainer', 'pay.frequency', 'pay.baseRate', 'pay.deductionCapPct',
    'loan.interestRatePct', 'loan.interestMethod', 'loan.maxAmount', 'loan.maxTermMonths', 'customer.creditLimit',
    'void.approvalThreshold', 'water.tdsRangePpm', 'labTest.reminderDays', 'digest.sendTime', 'pto.daysPerYear'
  )),
  15,
  'settings: the 15 keys of SETTINGS in 01_settings.ts are all seeded at 2024-12-31T16:00:00Z'
);

select is(
  '2024-12-31T16:00:00Z'::timestamptz,
  '2025-01-01'::timestamp at time zone 'Asia/Manila',
  'settings effective_from is Manila midnight of 2025-01-01: Manila is UTC+8, so 2025-01-01 00:00 = 2024-12-31 16:00Z'
);

select is(
  (select jsonb_object_agg(key, value) from public.settings where effective_from = '2024-12-31T16:00:00Z'::timestamptz),
  '{
    "rider.dailyQuota": 100,
    "rider.incentivePerContainer": 500,
    "pay.frequency": "semi_monthly",
    "pay.baseRate": {"rider": 55000, "cashier": 45000, "washer": 40000, "helper": 38000},
    "pay.deductionCapPct": 30,
    "loan.interestRatePct": 2,
    "loan.interestMethod": "flat",
    "loan.maxAmount": 1000000,
    "loan.maxTermMonths": 6,
    "customer.creditLimit": 50000,
    "void.approvalThreshold": 50000,
    "water.tdsRangePpm": {"min": 0, "max": 10},
    "labTest.reminderDays": 7,
    "digest.sendTime": "20:00",
    "pto.daysPerYear": 5
  }'::jsonb,
  'settings values equal SETTINGS in 01_settings.ts: numbers stay jsonb numbers, strings stay jsonb strings, objects stay objects'
);

select is(
  (select jsonb_agg(jsonb_build_object('code', code, 'deliverable', deliverable, 'deposit_amount', deposit_amount) order by code) from public.container_types),
  '[
    {"code": "round", "deliverable": true, "deposit_amount": 20000},
    {"code": "slim", "deliverable": false, "deposit_amount": 15000}
  ]'::jsonb,
  'container_types: round is deliverable with a 20000 deposit, slim is not deliverable with a 15000 deposit'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind::text, 'container_type', container_type, 'active', active) order by id)
    from public.products
    where id between seed.id(4, 1) and seed.id(4, 6)
  ),
  '[
    {"id": "00000000-0000-4000-8000-000400000001", "name": "Round Container Refill", "kind": "refill", "container_type": "round", "active": true},
    {"id": "00000000-0000-4000-8000-000400000002", "name": "Slim Container Refill", "kind": "refill", "container_type": "slim", "active": true},
    {"id": "00000000-0000-4000-8000-000400000003", "name": "Round Container (new)", "kind": "container", "container_type": "round", "active": true},
    {"id": "00000000-0000-4000-8000-000400000004", "name": "Slim Container (new)", "kind": "container", "container_type": "slim", "active": true},
    {"id": "00000000-0000-4000-8000-000400000005", "name": "Bottled Water 500mL", "kind": "bottled", "container_type": null, "active": true},
    {"id": "00000000-0000-4000-8000-000400000006", "name": "Ice, per bag", "kind": "other", "container_type": null, "active": true}
  ]'::jsonb,
  'products: 6 rows at fixed ids seed.id(4, 1..6) = PRODUCT.roundRefill..ice, in 07_products.ts order, container_type null for bottled and ice'
);

select is(
  seed.id(4, 6),
  '00000000-0000-4000-8000-000400000006'::uuid,
  'PRODUCT.ice = id(4, 6): group 4 pads to 0004, n 6 pads to 00000006'
);

select is(
  (select count(distinct created_at)::int from public.products where id between seed.id(4, 1) and seed.id(4, 6)),
  1,
  'products share one created_at (masterDataAt)'
);

select ok(
  (
    select
      (min(created_at) at time zone 'Asia/Manila')::time = time '00:00:00'
      and (min(created_at) at time zone 'Asia/Manila')::date <= (seed.run_now() at time zone 'Asia/Manila')::date - 46
    from public.products
    where id between seed.id(4, 1) and seed.id(4, 6)
  ),
  'products.created_at is Manila midnight at least 46 days before today: history window of 45 days starts at today - 45, masterDataAt is one day earlier'
);

select is(
  (select count(*)::int from public.products where id between seed.id(4, 1) and seed.id(4, 6) and updated_at <> created_at),
  0,
  'products.updated_at equals created_at, as in 07_products.ts'
);

select is(
  (select count(*)::int from public.prices where product_id between seed.id(4, 1) and seed.id(4, 6)),
  8,
  'prices: 8 rows, 2 each for the two refills and 1 each for the other four products'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_object('product_id', product_id, 'amount', amount, 'effective_from', to_char(effective_from at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
      order by product_id, effective_from
    )
    from public.prices
    where product_id between seed.id(4, 1) and seed.id(4, 6)
  ),
  '[
    {"product_id": "00000000-0000-4000-8000-000400000001", "amount": 3000, "effective_from": "2025-05-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000001", "amount": 3500, "effective_from": "2025-12-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000002", "amount": 2500, "effective_from": "2025-05-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000002", "amount": 3000, "effective_from": "2025-12-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000003", "amount": 25000, "effective_from": "2025-05-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000004", "amount": 18000, "effective_from": "2025-05-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000005", "amount": 1500, "effective_from": "2025-05-31T16:00:00Z"},
    {"product_id": "00000000-0000-4000-8000-000400000006", "amount": 5000, "effective_from": "2025-05-31T16:00:00Z"}
  ]'::jsonb,
  'prices equal 08_prices.ts: 2025-06-01 Manila midnight = 2025-05-31T16:00:00Z, 2026-01-01 Manila midnight = 2025-12-31T16:00:00Z'
);

select is(
  (select amount from public.prices where product_id = seed.id(4, 1) and effective_from <= '2025-07-01'::timestamp at time zone 'Asia/Manila' order by effective_from desc limit 1),
  3000,
  'round refill price on 2025-07-01 is 3000: only the 2025-06-01 row is effective yet'
);

select is(
  (select amount from public.prices where product_id = seed.id(4, 1) and effective_from <= '2026-02-01'::timestamp at time zone 'Asia/Manila' order by effective_from desc limit 1),
  3500,
  'round refill price on 2026-02-01 is 3500: the 2026-01-01 row supersedes the 2025-06-01 row'
);

select is(
  (select count(*)::int from public.prices as pr where pr.product_id between seed.id(4, 1) and seed.id(4, 6) and not exists (select 1 from public.products as p where p.id = pr.product_id)),
  0,
  'every seeded price points at a seeded product'
);

select is(
  (select count(*)::int from public.products as p where p.id between seed.id(4, 1) and seed.id(4, 6) and p.container_type is not null and not exists (select 1 from public.container_types as ct where ct.code = p.container_type)),
  0,
  'every seeded product container_type is a seeded container type code'
);

select is(
  (
    select count(*)::int
    from public.products as p
    where p.id between seed.id(4, 1) and seed.id(4, 6) and p.kind in ('refill', 'container') and p.container_type is null
  ),
  0,
  'refill and container products always carry a container_type (4 of 6 products), bottled and ice never do'
);

select * from finish();
rollback;

insert into public.purchase_orders (id, supplier_id, status, expected_on, notes, created_by, ordered_at, closed_at, created_at, updated_at)
select
  p.id, p.supplier_id, p.status::public.purchase_order_status, (m.day + p.expected_in)::date, p.notes, seed.id(1, 1),
  case when p.status in ('ordered', 'cancelled') then m.at end,
  case when p.status = 'cancelled' then m.at end,
  m.at, m.at
from (
  values
    (seed.id(37, 1), seed.id(36, 1), 'ordered', 7, 'Cap and seal restock'),
    (seed.id(37, 2), seed.id(36, 2), 'draft', 14, 'Quarterly filter replacement'),
    (seed.id(37, 3), seed.id(36, 1), 'cancelled', 5, 'Superseded by the ordered restock')
) as p (id, supplier_id, status, expected_in, notes)
cross join (
  select (seed.window())[1] as day, ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

insert into public.purchase_order_lines (id, purchase_order_id, position, product_id, consumable_id, qty, unit_cost, created_at, updated_at)
select l.id, l.purchase_order_id, l.position, l.product_id, l.consumable_id, l.qty, l.unit_cost, m.at, m.at
from (
  values
    (seed.id(38, 1), seed.id(37, 1), 1, null::uuid, seed.id(5, 1), 1000, 300),
    (seed.id(38, 2), seed.id(37, 1), 2, null, seed.id(5, 2), 1000, 150),
    (seed.id(38, 3), seed.id(37, 1), 3, seed.id(4, 3), null, 20, 18000),
    (seed.id(38, 4), seed.id(37, 2), 1, null, seed.id(5, 3), 4, 85000),
    (seed.id(38, 5), seed.id(37, 2), 2, null, seed.id(5, 4), 2, 220000),
    (seed.id(38, 6), seed.id(37, 3), 1, null, seed.id(5, 1), 500, 320)
) as l (id, purchase_order_id, position, product_id, consumable_id, qty, unit_cost)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

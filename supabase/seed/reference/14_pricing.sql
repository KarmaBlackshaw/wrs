insert into public.products (id, name, kind, container_type, parent_id, variation_label, created_at, updated_at)
select v.id, parent.name || ' - ' || v.variation_label, parent.kind, parent.container_type, parent.id, v.variation_label, m.at, m.at
from (
  values
    (seed.id(47, 1), seed.id(4, 5), '1L'),
    (seed.id(47, 2), seed.id(4, 5), '350mL')
) as v (id, parent_id, variation_label)
join public.products as parent on parent.id = v.parent_id
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

insert into public.prices (product_id, amount, effective_from)
select p.product_id, p.amount, p.effective_from::timestamp at time zone 'Asia/Manila'
from (
  values
    (seed.id(47, 1), 2500, '2025-06-01'::date),
    (seed.id(47, 2), 1000, '2025-06-01'::date)
) as p (product_id, amount, effective_from)
on conflict (product_id, effective_from) do nothing;

update public.customers
set customer_type = 'wholesale'
where id = seed.id(3, 12) and customer_type = 'retail';

insert into public.price_tiers (id, product_id, customer_type, min_qty, amount, effective_from)
select t.id, t.product_id, t.customer_type::public.price_audience, t.min_qty, t.amount, t.effective_from::timestamp at time zone 'Asia/Manila'
from (
  values
    (seed.id(48, 1), seed.id(4, 1), 'wholesale', 1, 3000, '2026-01-01'::date),
    (seed.id(48, 2), seed.id(4, 1), null, 10, 3200, '2026-01-01'::date),
    (seed.id(48, 3), seed.id(4, 2), 'wholesale', 1, 2600, '2026-01-01'::date),
    (seed.id(48, 4), seed.id(4, 5), null, 24, 1200, '2026-01-01'::date)
) as t (id, product_id, customer_type, min_qty, amount, effective_from)
on conflict (id) do nothing;

insert into public.customer_prices (customer_id, product_id, amount, effective_from)
select c.customer_id, c.product_id, c.amount, c.effective_from::timestamp at time zone 'Asia/Manila'
from (
  values
    (seed.id(3, 5), seed.id(4, 1), 3300, '2026-01-01'::date),
    (seed.id(3, 2), seed.id(4, 2), 2800, '2026-01-01'::date)
) as c (customer_id, product_id, amount, effective_from)
on conflict (customer_id, product_id, effective_from) do nothing;

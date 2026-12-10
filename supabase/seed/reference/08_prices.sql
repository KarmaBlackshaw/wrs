insert into public.prices (product_id, amount, effective_from)
select p.product_id, p.amount, p.effective_from::timestamp at time zone 'Asia/Manila'
from (
  values
    (seed.id(4, 1), 3000, '2025-06-01'::date),
    (seed.id(4, 1), 3500, '2026-01-01'::date),
    (seed.id(4, 2), 2500, '2025-06-01'::date),
    (seed.id(4, 2), 3000, '2026-01-01'::date),
    (seed.id(4, 3), 25000, '2025-06-01'::date),
    (seed.id(4, 4), 18000, '2025-06-01'::date),
    (seed.id(4, 5), 1500, '2025-06-01'::date),
    (seed.id(4, 6), 5000, '2025-06-01'::date)
) as p (product_id, amount, effective_from)
on conflict (product_id, effective_from) do nothing;

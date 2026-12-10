insert into public.consumables (id, name, unit, kind, reorder_level, interval_liters, interval_days, created_at, updated_at)
select c.id, c.name, c.unit, c.kind::public.consumable_kind, c.reorder_level, c.interval_liters, c.interval_days, m.at, m.at
from (
  values
    (seed.id(5, 1), 'Cap', 'pc', 'per_unit', 200, null::int, null::int),
    (seed.id(5, 2), 'Seal', 'pc', 'per_unit', 200, null, null),
    (seed.id(5, 3), 'Sediment filter', 'pc', 'maintenance', 2, 20000, 30),
    (seed.id(5, 4), 'Carbon filter', 'pc', 'maintenance', 1, 40000, 90),
    (seed.id(5, 5), 'RO membrane', 'pc', 'maintenance', 1, 400000, 730),
    (seed.id(5, 6), 'UV lamp', 'pc', 'maintenance', 1, null, 365),
    (seed.id(5, 7), 'Sanitizer', 'L', 'general', 2, null, null)
) as c (id, name, unit, kind, reorder_level, interval_liters, interval_days)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

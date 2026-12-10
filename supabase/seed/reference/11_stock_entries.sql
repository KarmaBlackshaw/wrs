insert into public.stock_entries (id, consumable_id, qty, kind, reason, created_by, created_at, updated_at)
select seed.id(6, s.n), s.consumable_id, s.qty, 'restock'::public.stock_entry_kind, 'Opening stock', seed.id(1, 1), m.at, m.at
from (
  values
    (1, seed.id(5, 1), 2000),
    (2, seed.id(5, 2), 1400),
    (3, seed.id(5, 3), 6),
    (4, seed.id(5, 4), 3),
    (5, seed.id(5, 5), 3),
    (6, seed.id(5, 6), 3),
    (7, seed.id(5, 7), 6)
) as s (n, consumable_id, qty)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

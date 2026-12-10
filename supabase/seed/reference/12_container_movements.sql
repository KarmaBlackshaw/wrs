insert into public.container_movements (
  id, type, container_type, qty, "full", from_location, to_location, reason, ref_type, ref_id, created_by, created_at, updated_at
)
select
  seed.id(7, v.n), 'purchased'::public.container_movement_type, v.container_type, v.qty, false,
  'external'::public.container_location, 'station'::public.container_location,
  'Opening stock', 'opening', seed.id(7, v.n), seed.id(1, 1), m.at, m.at
from (
  values
    (1, 'round', 200),
    (2, 'slim', 80)
) as v (n, container_type, qty)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

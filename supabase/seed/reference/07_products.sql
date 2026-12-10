insert into public.products (id, name, kind, container_type, created_at, updated_at)
select p.id, p.name, p.kind::public.product_kind, p.container_type, m.at, m.at
from (
  values
    (seed.id(4, 1), 'Round Container Refill', 'refill', 'round'),
    (seed.id(4, 2), 'Slim Container Refill', 'refill', 'slim'),
    (seed.id(4, 3), 'Round Container (new)', 'container', 'round'),
    (seed.id(4, 4), 'Slim Container (new)', 'container', 'slim'),
    (seed.id(4, 5), 'Bottled Water 500mL', 'bottled', null),
    (seed.id(4, 6), 'Ice, per bag', 'other', null)
) as p (id, name, kind, container_type)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

insert into public.product_usages (product_id, consumable_id, qty_per_unit)
values
  (seed.id(4, 1), seed.id(5, 1), 1),
  (seed.id(4, 1), seed.id(5, 2), 1),
  (seed.id(4, 2), seed.id(5, 1), 1),
  (seed.id(4, 2), seed.id(5, 2), 1)
on conflict (product_id, consumable_id) do nothing;

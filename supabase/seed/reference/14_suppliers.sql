insert into public.suppliers (id, name, contact_name, phone, email, terms, active, created_at, updated_at)
select s.id, s.name, s.contact_name, s.phone, s.email, s.terms, s.active, m.at, m.at
from (
  values
    (seed.id(36, 1), 'AquaPack Trading', 'Rhea Mendoza', '09175550101', 'sales@aquapack.example', 'Net 30', true),
    (seed.id(36, 2), 'FilterWorks Supply', 'Jun Aquino', '09175550102', 'orders@filterworks.example', 'Cash on delivery', true),
    (seed.id(36, 3), 'Bluewave Plastics', 'Liza Ocampo', '09175550103', null, 'Net 15', false)
) as s (id, name, contact_name, phone, email, terms, active)
cross join (
  select ((seed.window())[1] - 1)::timestamp at time zone 'Asia/Manila' as at
) as m
on conflict (id) do nothing;

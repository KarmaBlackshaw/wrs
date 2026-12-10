insert into public.employee_roles (employee_id, role)
select r.employee_id, r.role::public.role
from (
  values
    (seed.id(1, 1), 'owner'),
    (seed.id(1, 1), 'cashier'),
    (seed.id(1, 1), 'rider'),
    (seed.id(1, 1), 'washer'),
    (seed.id(1, 1), 'helper'),
    (seed.id(1, 2), 'cashier'),
    (seed.id(1, 3), 'rider'),
    (seed.id(1, 4), 'rider'),
    (seed.id(1, 5), 'washer'),
    (seed.id(1, 6), 'helper'),
    (seed.id(1, 7), 'cashier'),
    (seed.id(1, 7), 'rider')
) as r (employee_id, role)
on conflict (employee_id, role) do nothing;

insert into public.employee_permission_overrides (employee_id, permission, effect)
select o.employee_id, o.permission, 'grant'::public.permission_effect
from (
  values
    (seed.id(1, 1), 'sales.counter'),
    (seed.id(1, 1), 'trips.dispatch'),
    (seed.id(1, 1), 'inventory.stock'),
    (seed.id(1, 1), 'inventory.logs'),
    (seed.id(1, 1), 'expenses.record'),
    (seed.id(1, 1), 'receivables.collect'),
    (seed.id(1, 1), 'trips.drive'),
    (seed.id(1, 7), 'trips.drive')
) as o (employee_id, permission)
on conflict do nothing;

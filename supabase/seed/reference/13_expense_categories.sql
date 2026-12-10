insert into public.expense_categories (id, name)
select seed.id(8, c.n), c.name
from (
  values
    (1, 'Consumables'),
    (2, 'Electricity'),
    (3, 'Water supply'),
    (4, 'Fuel'),
    (5, 'Repairs'),
    (6, 'Payroll'),
    (7, 'Loans and advances'),
    (8, 'Rent'),
    (9, 'Other')
) as c (n, name)
on conflict (id) do nothing;

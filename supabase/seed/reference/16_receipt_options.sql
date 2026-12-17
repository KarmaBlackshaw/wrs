insert into public.receipt_businesses (id, name)
select seed.id(5001, b.n), b.name
from (
  values
    (1, 'Main refilling station')
) as b (n, name)
on conflict (id) do nothing;

insert into public.receipt_categories (id, parent_id, name)
select seed.id(5002, c.n), case when c.parent_n is null then null else seed.id(5002, c.parent_n) end, c.name
from (
  values
    (1, null::int, 'Meals'),
    (2, null, 'Transport'),
    (3, null, 'Supplies'),
    (4, null, 'Utilities'),
    (5, null, 'Maintenance'),
    (11, 1, 'Lunch'),
    (12, 1, 'Dinner'),
    (21, 2, 'Fuel'),
    (22, 2, 'Parking and tolls'),
    (31, 3, 'Office'),
    (32, 3, 'Cleaning'),
    (41, 4, 'Electricity'),
    (42, 4, 'Water'),
    (51, 5, 'Vehicle repair'),
    (52, 5, 'Equipment repair')
) as c (n, parent_n, name)
order by c.n
on conflict (id) do nothing;

insert into public.receipt_tags (id, name)
select seed.id(5003, t.n), t.name
from (
  values
    (1, 'Reimbursable'),
    (2, 'Tax deductible'),
    (3, 'Needs review')
) as t (n, name)
on conflict (id) do nothing;

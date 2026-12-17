begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

select has_table('public', 'permissions', 'public.permissions exists');
select has_table('public', 'roles', 'public.roles exists');
select has_table('public', 'role_permissions', 'public.role_permissions exists');
select has_table('public', 'employee_permission_overrides', 'public.employee_permission_overrides exists');
select hasnt_table('public', 'employee_roles', 'public.employee_roles is gone (final pass: needs 20261211150600)');

select results_eq(
  $$
    select p.code, p.area::text, p.workspace::text, p.implies, p.sort_order::int
    from public.permissions p
    order by p.sort_order
  $$,
  $$
    values
      ('sales.view', 'sales', 'owner', null::text, 1),
      ('sales.manage', 'sales', 'owner', 'sales.view', 2),
      ('sales.counter', 'sales', 'cashier', null, 3),
      ('sales.customers_view', 'sales', 'owner', null, 4),
      ('sales.customers_manage', 'sales', 'owner', 'sales.customers_view', 5),
      ('trips.view', 'trips', 'owner', null, 6),
      ('trips.manage', 'trips', 'owner', 'trips.view', 7),
      ('trips.dispatch', 'trips', 'cashier', null, 8),
      ('trips.drive', 'trips', 'rider', null, 9),
      ('inventory.view', 'inventory', 'owner', null, 10),
      ('inventory.manage', 'inventory', 'owner', 'inventory.view', 11),
      ('inventory.stock', 'inventory', 'cashier', null, 12),
      ('inventory.logs', 'inventory', 'staff', null, 13),
      ('expenses.view', 'expenses', 'owner', null, 14),
      ('expenses.manage', 'expenses', 'owner', 'expenses.view', 15),
      ('expenses.record', 'expenses', 'cashier', null, 16),
      ('receivables.view', 'receivables', 'owner', null, 17),
      ('receivables.manage', 'receivables', 'owner', 'receivables.view', 18),
      ('receivables.collect', 'receivables', 'cashier', null, 19),
      ('reports.view', 'reports', 'owner', null, 20),
      ('receipts.view', 'receipts', 'owner', null, 21),
      ('receipts.manage', 'receipts', 'owner', 'receipts.view', 22),
      ('payroll.view', 'payroll', 'owner', null, 23),
      ('payroll.manage', 'payroll', 'owner', 'payroll.view', 24),
      ('staff.view', 'staff', 'owner', null, 25),
      ('staff.manage', 'staff', 'owner', 'staff.view', 26),
      ('staff.roles', 'staff', 'owner', 'staff.view', 27),
      ('staff.settings', 'staff', 'owner', null, 28)
  $$,
  'permissions: exactly the 28 catalog codes with area, workspace, implies and sort order'
);

select results_eq(
  $$
    select p.code, p.implies
    from public.permissions p
    where p.implies is not null
    order by p.code
  $$,
  $$
    values
      ('expenses.manage', 'expenses.view'),
      ('inventory.manage', 'inventory.view'),
      ('payroll.manage', 'payroll.view'),
      ('receipts.manage', 'receipts.view'),
      ('receivables.manage', 'receivables.view'),
      ('sales.customers_manage', 'sales.customers_view'),
      ('sales.manage', 'sales.view'),
      ('staff.manage', 'staff.view'),
      ('staff.roles', 'staff.view'),
      ('trips.manage', 'trips.view')
  $$,
  'permissions.implies pairs equal the contract PERMISSION_IMPLIES literal'
);

select results_eq(
  $$
    select r.id, r.name::text, r.builtin_key::text
    from public.roles r
    where r.builtin_key is not null
    order by r.builtin_key
  $$,
  $$
    values
      ('00000000-0000-4000-a000-000000000001'::uuid, 'Owner', 'owner'),
      ('00000000-0000-4000-a000-000000000002'::uuid, 'Cashier', 'cashier'),
      ('00000000-0000-4000-a000-000000000003'::uuid, 'Rider', 'rider'),
      ('00000000-0000-4000-a000-000000000004'::uuid, 'Washer', 'washer'),
      ('00000000-0000-4000-a000-000000000005'::uuid, 'Helper', 'helper')
  $$,
  'roles: the 5 built-ins with fixed ids and names, one per public.role value'
);

select results_eq(
  $$
    select r.builtin_key::text, array_agg(rp.permission order by p.sort_order)
    from public.roles r
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions p on p.code = rp.permission
    where r.builtin_key is not null
    group by r.builtin_key
    order by r.builtin_key
  $$,
  $$
    values
      ('owner', array[
        'sales.view', 'sales.manage', 'sales.customers_view', 'sales.customers_manage',
        'trips.view', 'trips.manage',
        'inventory.view', 'inventory.manage',
        'expenses.view', 'expenses.manage',
        'receivables.view', 'receivables.manage',
        'reports.view',
        'receipts.view', 'receipts.manage',
        'payroll.view', 'payroll.manage',
        'staff.view', 'staff.manage', 'staff.roles', 'staff.settings'
      ]),
      ('cashier', array['sales.counter', 'trips.dispatch', 'inventory.stock', 'inventory.logs', 'expenses.record', 'receivables.collect']),
      ('rider', array['trips.drive']),
      ('washer', array['inventory.logs']),
      ('helper', array['inventory.logs'])
  $$,
  'role_permissions: Owner = the 21 owner-workspace codes, Cashier 6 station codes, Rider trips.drive, Washer = Helper = inventory.logs'
);

select col_not_null('public', 'employees', 'role_id', 'employees.role_id is not null: every employee has exactly one role');

select fk_ok('public', 'employees', 'role_id', 'public', 'roles', 'id', 'employees.role_id references public.roles (id)');

select * from finish();
rollback;

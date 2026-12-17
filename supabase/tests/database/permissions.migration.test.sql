begin;
create extension if not exists pgtap with schema extensions;

select plan(6);

create temp table old_roles (employee_id uuid primary key, roles public.role[] not null);

insert into old_roles (employee_id, roles)
values
  (seed.id(1, 1), array['owner', 'cashier', 'rider', 'washer', 'helper']::public.role[]),
  (seed.id(1, 2), array['cashier']::public.role[]),
  (seed.id(1, 3), array['rider']::public.role[]),
  (seed.id(1, 4), array['rider']::public.role[]),
  (seed.id(1, 5), array['washer']::public.role[]),
  (seed.id(1, 6), array['helper']::public.role[]),
  (seed.id(1, 7), array['cashier', 'rider']::public.role[]);

select is(
  (select e.role_id from public.employees e where e.id = seed.id(1, 1)),
  '00000000-0000-4000-a000-000000000001'::uuid,
  'D1: owner1 (owner, cashier, rider, washer, helper) gets the built-in Owner role'
);

select results_eq(
  $$
    select o.permission, o.effect::text
    from public.employee_permission_overrides o
    join public.permissions p on p.code = o.permission
    where o.employee_id = seed.id(1, 1)
    order by p.sort_order
  $$,
  $$
    values
      ('sales.counter', 'grant'),
      ('trips.dispatch', 'grant'),
      ('trips.drive', 'grant'),
      ('inventory.stock', 'grant'),
      ('inventory.logs', 'grant'),
      ('expenses.record', 'grant'),
      ('receivables.collect', 'grant')
  $$,
  'D1: owner1 grants = (cashier + rider + washer/helper) - owner, no removals'
);

select results_eq(
  $$
    select e.role_id, array_agg(o.permission || ':' || o.effect order by o.permission)
    from public.employees e
    join public.employee_permission_overrides o on o.employee_id = e.id
    where e.id = seed.id(1, 7)
    group by e.role_id
  $$,
  $$ values ('00000000-0000-4000-a000-000000000002'::uuid, array['trips.drive:grant']) $$,
  'D1: employee 7 (cashier, rider) gets the built-in Cashier role plus a trips.drive grant'
);

select results_eq(
  $$
    select e.id, r.builtin_key::text
    from public.employees e
    join public.roles r on r.id = e.role_id
    where e.id = any (array[seed.id(1, 2), seed.id(1, 3), seed.id(1, 4), seed.id(1, 5), seed.id(1, 6)])
    order by e.id
  $$,
  $$
    values
      (seed.id(1, 2), 'cashier'),
      (seed.id(1, 3), 'rider'),
      (seed.id(1, 4), 'rider'),
      (seed.id(1, 5), 'washer'),
      (seed.id(1, 6), 'helper')
  $$,
  'D1: every single-role seed employee keeps that role as a built-in role'
);

select is(
  (
    select count(*)::int
    from public.employee_permission_overrides o
    where o.employee_id = any (array[seed.id(1, 2), seed.id(1, 3), seed.id(1, 4), seed.id(1, 5), seed.id(1, 6)])
  ),
  0,
  'D1: single-role seed employees have no overrides'
);

select results_eq(
  $$
    select o.employee_id, app.effective_permissions(o.employee_id)
    from old_roles o
    order by o.employee_id
  $$,
  $$
    select o.employee_id, array(
      select p.code
      from public.permissions p
      where exists (
        select 1
        from public.roles r
        join public.role_permissions rp on rp.role_id = r.id
        where r.builtin_key = any (o.roles) and rp.permission = p.code
      )
      order by p.sort_order
    )
    from old_roles o
    order by o.employee_id
  $$,
  'D1: every seed employee''s effective permissions equal the union of their old roles'' built-in sets'
);

select * from finish();
rollback;

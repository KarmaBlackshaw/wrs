begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

select is(
  seed.id(1, 7),
  '00000000-0000-4000-8000-000100000007'::uuid,
  'EMPLOYEE.multi = id(1, 7): group 1 pads to 0001, n 7 pads to 00000007'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.id)
    from auth.users as u
    where u.id between seed.id(1, 1) and seed.id(1, 7)
  ),
  '[
    {"id": "00000000-0000-4000-8000-000100000001", "email": "owner@wrs.invalid"},
    {"id": "00000000-0000-4000-8000-000100000002", "email": "cashier@wrs.invalid"},
    {"id": "00000000-0000-4000-8000-000100000003", "email": "rider1@wrs.invalid"},
    {"id": "00000000-0000-4000-8000-000100000004", "email": "rider2@wrs.invalid"},
    {"id": "00000000-0000-4000-8000-000100000005", "email": "washer@wrs.invalid"},
    {"id": "00000000-0000-4000-8000-000100000006", "email": "helper@wrs.invalid"},
    {"id": "00000000-0000-4000-8000-000100000007", "email": "multi@wrs.invalid"}
  ]'::jsonb,
  'auth.users: 7 rows at EMPLOYEE.owner..multi = id(1, 1..7), email = <username>@wrs.invalid (owner -> owner@wrs.invalid)'
);

select is(
  (
    select count(*)::int
    from auth.users as u
    join public.employees as e on e.id = u.id
    where e.id between seed.id(1, 1) and seed.id(1, 7) and u.email = app.username_email(e.username)
  ),
  7,
  'every seeded employee has its auth user at the same id with email app.username_email(username)'
);

select is(
  (
    select count(*)::int
    from auth.users as u
    where u.id between seed.id(1, 1) and seed.id(1, 7)
      and u.encrypted_password like '$2%'
      and u.encrypted_password = extensions.crypt('wrs12345', u.encrypted_password)
  ),
  7,
  'all 7 password hashes are bcrypt of the shared dev password wrs12345 (DEV_PASSWORD in 02_employees.ts)'
);

select is(
  (
    select count(*)::int
    from auth.users as u
    where u.id between seed.id(1, 1) and seed.id(1, 7)
      and u.aud = 'authenticated' and u.role = 'authenticated' and u.email_confirmed_at is not null
  ),
  7,
  'all 7 auth users are confirmed authenticated users, so password sign-in works without an email step'
);

select is(
  (
    select count(*)::int
    from auth.identities as i
    where i.user_id between seed.id(1, 1) and seed.id(1, 7)
      and i.provider = 'email' and i.provider_id = i.user_id::text
  ),
  7,
  'auth.identities: one email identity per seeded user, provider_id = the user id'
);

select is(
  (select u.id from auth.users as u where u.email = app.username_email(' Rider1 ')),
  seed.id(1, 3),
  'login username " Rider1 " maps to rider1@wrs.invalid (trimmed, lowercased) = EMPLOYEE.rider1 = id(1, 3)'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_object(
        'id', e.id, 'username', e.username, 'first_name', e.first_name, 'last_name', e.last_name,
        'phone', e.phone, 'hire_date', e.hire_date, 'active', e.active
      )
      order by e.id
    )
    from public.employees as e
    where e.id between seed.id(1, 1) and seed.id(1, 7)
  ),
  '[
    {"id": "00000000-0000-4000-8000-000100000001", "username": "owner", "first_name": "Demo", "last_name": "Owner", "phone": "09171234567", "hire_date": "2025-06-01", "active": true},
    {"id": "00000000-0000-4000-8000-000100000002", "username": "cashier", "first_name": "Ligaya", "last_name": "Santos", "phone": "09182345678", "hire_date": "2025-06-01", "active": true},
    {"id": "00000000-0000-4000-8000-000100000003", "username": "rider1", "first_name": "Mario", "last_name": "Cruz", "phone": "09193456789", "hire_date": "2025-06-01", "active": true},
    {"id": "00000000-0000-4000-8000-000100000004", "username": "rider2", "first_name": "Ramil", "last_name": "Bautista", "phone": "09204567890", "hire_date": "2025-08-15", "active": true},
    {"id": "00000000-0000-4000-8000-000100000005", "username": "washer", "first_name": "Boyet", "last_name": "Reyes", "phone": "09215678901", "hire_date": "2025-09-01", "active": true},
    {"id": "00000000-0000-4000-8000-000100000006", "username": "helper", "first_name": "Fernando", "last_name": "Dela Cruz", "phone": "09226789012", "hire_date": "2025-11-03", "active": true},
    {"id": "00000000-0000-4000-8000-000100000007", "username": "multi", "first_name": "Corazon", "last_name": "Villanueva", "phone": "09237890123", "hire_date": "2026-06-15", "active": true}
  ]'::jsonb,
  'employees: 7 rows equal 02_employees.ts in EMPLOYEE order, active defaults to true (the TS sets no active)'
);

select is(
  (
    select jsonb_object_agg(e.username, r.name)
    from public.employees as e
    join public.roles as r on r.id = e.role_id
    where e.id between seed.id(1, 1) and seed.id(1, 7)
  ),
  '{
    "owner": "Owner",
    "cashier": "Cashier",
    "rider1": "Rider",
    "rider2": "Rider",
    "washer": "Washer",
    "helper": "Helper",
    "multi": "Cashier"
  }'::jsonb,
  'one role per seeded employee (D1: the first held role in enum order is the primary): owner Owner, multi Cashier, the rest their own role'
);

select is(
  (
    select count(*)::int
    from public.employee_permission_overrides as o
    where o.employee_id between seed.id(1, 1) and seed.id(1, 7)
  ),
  8,
  'employee_permission_overrides: 8 rows = 03_employee_permission_overrides.sql (owner 7 grants + multi 1)'
);

select is(
  (
    select jsonb_object_agg(r.username, r.grants)
    from (
      select e.username, jsonb_agg(o.permission order by o.permission collate "C") as grants
      from public.employees as e
      join public.employee_permission_overrides as o on o.employee_id = e.id
      where e.id between seed.id(1, 1) and seed.id(1, 7) and o.effect = 'grant'
      group by e.username
    ) as r
  ),
  '{
    "owner": ["expenses.record", "inventory.logs", "inventory.stock", "receivables.collect", "sales.counter", "trips.dispatch", "trips.drive"],
    "multi": ["trips.drive"]
  }'::jsonb,
  'D1 grants: owner holds the cashier and rider permissions the Owner role lacks, multi holds trips.drive on top of Cashier; no removals'
);

select is(
  (
    select jsonb_object_agg(e.username, cardinality(app.effective_permissions(e.id)))
    from public.employees as e
    where e.id between seed.id(1, 1) and seed.id(1, 7)
  ),
  '{"owner": 28, "cashier": 6, "rider1": 1, "rider2": 1, "washer": 1, "helper": 1, "multi": 7}'::jsonb,
  'effective permissions equal the union of the old roles: owner all 28, multi cashier 6 + trips.drive, single-role employees their built-in set'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_object(
        'id', p.id, 'employee_id', p.employee_id, 'frequency', p.frequency, 'rate_basis', p.rate_basis,
        'base_rate', p.base_rate, 'quota', p.quota, 'incentive_per_container', p.incentive_per_container,
        'rest_weekday', p.rest_weekday, 'effective_from', p.effective_from, 'effective_to', p.effective_to,
        'deduction_cap_pct', p.deduction_cap_pct
      )
      order by p.id
    )
    from public.pay_plans as p
    where p.employee_id between seed.id(1, 1) and seed.id(1, 7)
  ),
  '[
    {"id": "00000000-0000-4000-8000-000200000001", "employee_id": "00000000-0000-4000-8000-000100000001", "frequency": "semi_monthly", "rate_basis": "per_period", "base_rate": 1500000, "quota": null, "incentive_per_container": null, "rest_weekday": null, "effective_from": "2026-01-01", "effective_to": null, "deduction_cap_pct": null},
    {"id": "00000000-0000-4000-8000-000200000002", "employee_id": "00000000-0000-4000-8000-000100000002", "frequency": "semi_monthly", "rate_basis": "per_period", "base_rate": 45000, "quota": null, "incentive_per_container": null, "rest_weekday": 0, "effective_from": "2026-01-01", "effective_to": null, "deduction_cap_pct": null},
    {"id": "00000000-0000-4000-8000-000200000003", "employee_id": "00000000-0000-4000-8000-000100000003", "frequency": "daily", "rate_basis": "per_day", "base_rate": 55000, "quota": 100, "incentive_per_container": 500, "rest_weekday": 0, "effective_from": "2026-01-01", "effective_to": null, "deduction_cap_pct": null},
    {"id": "00000000-0000-4000-8000-000200000004", "employee_id": "00000000-0000-4000-8000-000100000004", "frequency": "daily", "rate_basis": "per_day", "base_rate": 55000, "quota": 100, "incentive_per_container": 500, "rest_weekday": 0, "effective_from": "2026-01-01", "effective_to": null, "deduction_cap_pct": null},
    {"id": "00000000-0000-4000-8000-000200000005", "employee_id": "00000000-0000-4000-8000-000100000005", "frequency": "semi_monthly", "rate_basis": "per_period", "base_rate": 40000, "quota": null, "incentive_per_container": null, "rest_weekday": 0, "effective_from": "2026-01-01", "effective_to": null, "deduction_cap_pct": null},
    {"id": "00000000-0000-4000-8000-000200000006", "employee_id": "00000000-0000-4000-8000-000100000006", "frequency": "semi_monthly", "rate_basis": "per_period", "base_rate": 38000, "quota": null, "incentive_per_container": null, "rest_weekday": 0, "effective_from": "2026-01-01", "effective_to": null, "deduction_cap_pct": null},
    {"id": "00000000-0000-4000-8000-000200000007", "employee_id": "00000000-0000-4000-8000-000100000007", "frequency": "daily", "rate_basis": "per_day", "base_rate": 55000, "quota": 100, "incentive_per_container": 500, "rest_weekday": 0, "effective_from": "2026-06-15", "effective_to": null, "deduction_cap_pct": null}
  ]'::jsonb,
  'pay_plans of the 7 seeded employees equal 04_pay_plans.ts, exactly one per employee: id(2, i + 1) in array order; defaults rest_weekday 0 and effective_from 2026-01-01, owner overrides rest_weekday null, multi overrides effective_from 2026-06-15; riders 55000/day, quota 100, 500 per container'
);

select is(
  (
    select count(*)::int
    from public.pay_plans as p
    where p.id between seed.id(2, 1) and seed.id(2, 7)
      and not exists (select 1 from public.employees as e where e.id = p.employee_id)
  ),
  0,
  'every seeded pay plan points at a seeded employee'
);

select is(
  (
    select count(*)::int
    from public.employees as e
    where e.id between seed.id(1, 1) and seed.id(1, 7)
      and not exists (select 1 from public.pay_plans as p where p.employee_id = e.id)
  ),
  0,
  'every seeded employee has a pay plan (7 employees, 7 plans, one each)'
);

select * from finish();
rollback;

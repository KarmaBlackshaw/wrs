create type public.workspace as enum ('owner', 'cashier', 'rider', 'staff');
create type public.permission_area as enum ('sales', 'trips', 'inventory', 'expenses', 'receivables', 'reports', 'receipts', 'payroll', 'staff');
create type public.permission_effect as enum ('grant', 'remove');

create table public.permissions (
  code text primary key,
  area public.permission_area not null,
  workspace public.workspace not null,
  implies text references public.permissions (code),
  sort_order smallint not null unique
);

create index permissions_implies_index on public.permissions (implies);

insert into public.permissions (code, area, workspace, implies, sort_order)
values
  ('sales.view', 'sales', 'owner', null, 1),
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
  ('staff.settings', 'staff', 'owner', null, 28);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(60) not null,
  builtin_key public.role unique
);

create unique index roles_name_unique on public.roles (lower(name));

create trigger touch_updated_at before update on public.roles for each row execute function app.touch_updated_at();

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission text not null references public.permissions (code),
  primary key (role_id, permission)
);

create index role_permissions_permission_index on public.role_permissions (permission);

create table public.employee_permission_overrides (
  employee_id uuid not null references public.employees (id) on delete cascade,
  permission text not null references public.permissions (code),
  effect public.permission_effect not null,
  primary key (employee_id, permission)
);

create index employee_permission_overrides_permission_index on public.employee_permission_overrides (permission);

insert into public.roles (id, name, builtin_key)
values
  ('00000000-0000-4000-a000-000000000001', 'Owner', 'owner'),
  ('00000000-0000-4000-a000-000000000002', 'Cashier', 'cashier'),
  ('00000000-0000-4000-a000-000000000003', 'Rider', 'rider'),
  ('00000000-0000-4000-a000-000000000004', 'Washer', 'washer'),
  ('00000000-0000-4000-a000-000000000005', 'Helper', 'helper');

insert into public.role_permissions (role_id, permission)
select '00000000-0000-4000-a000-000000000001', p.code
from public.permissions p
where p.workspace = 'owner'
union all
select builtin.role_id::uuid, builtin.permission
from (
  values
    ('00000000-0000-4000-a000-000000000002', 'sales.counter'),
    ('00000000-0000-4000-a000-000000000002', 'trips.dispatch'),
    ('00000000-0000-4000-a000-000000000002', 'inventory.stock'),
    ('00000000-0000-4000-a000-000000000002', 'inventory.logs'),
    ('00000000-0000-4000-a000-000000000002', 'expenses.record'),
    ('00000000-0000-4000-a000-000000000002', 'receivables.collect'),
    ('00000000-0000-4000-a000-000000000003', 'trips.drive'),
    ('00000000-0000-4000-a000-000000000004', 'inventory.logs'),
    ('00000000-0000-4000-a000-000000000005', 'inventory.logs')
) as builtin (role_id, permission);

alter table public.employees add column role_id uuid references public.roles (id) on delete restrict;

do $$
declare
  roleless_ids uuid[];
begin
  select array_agg(e.id order by e.id) into roleless_ids
  from public.employees e
  where not exists (select 1 from public.employee_roles er where er.employee_id = e.id);

  if roleless_ids is not null then
    raise exception 'Employees without a role, assign one before migrating: %', roleless_ids;
  end if;
end;
$$;

update public.employees e
set role_id = r.id
from (
  select er.employee_id, min(er.role) as role
  from public.employee_roles er
  group by er.employee_id
) as primary_role
join public.roles r on r.builtin_key = primary_role.role
where e.id = primary_role.employee_id;

insert into public.employee_permission_overrides (employee_id, permission, effect)
select distinct e.id, rp.permission, 'grant'::public.permission_effect
from public.employees e
join public.employee_roles er on er.employee_id = e.id
join public.roles held on held.builtin_key = er.role
join public.role_permissions rp on rp.role_id = held.id
where held.id <> e.role_id
  and not exists (
    select 1 from public.role_permissions own where own.role_id = e.role_id and own.permission = rp.permission
  )
on conflict do nothing;

alter table public.employees alter column role_id set not null;

create index employees_role_id_index on public.employees (role_id);

alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.employee_permission_overrides enable row level security;

revoke all on public.permissions, public.roles, public.role_permissions, public.employee_permission_overrides
from anon, authenticated;

grant select on public.permissions, public.roles, public.role_permissions, public.employee_permission_overrides
to authenticated;

alter table public.attachment_record_types
  add column view_permissions text[],
  add column edit_permissions text[],
  add column manage_permissions text[];

update public.attachment_record_types t
set view_permissions = access.view_permissions,
    edit_permissions = access.edit_permissions,
    manage_permissions = access.manage_permissions
from (
  values
    ('customer', array['sales.customers_view', 'sales.counter', 'trips.drive'], array['sales.customers_manage', 'sales.counter'], array['sales.customers_manage']),
    ('delivery', array['trips.view', 'trips.dispatch'], array['trips.manage', 'trips.dispatch'], array['trips.manage']),
    ('trip', array['trips.view', 'trips.dispatch'], array['trips.manage', 'trips.dispatch'], array['trips.manage']),
    ('payment', array['receivables.view', 'receivables.collect'], array['receivables.manage', 'receivables.collect'], array['receivables.manage']),
    ('expense', array['expenses.view'], array['expenses.manage'], array['expenses.manage']),
    ('consumable', array['inventory.view', 'inventory.stock'], array['inventory.manage', 'inventory.stock'], array['inventory.manage']),
    ('walk_in_sale', array['sales.view', 'sales.counter'], array['sales.manage', 'sales.counter'], array['sales.manage']),
    ('drawer_session', array['sales.view'], array['sales.manage'], array['sales.manage']),
    ('loan', array['payroll.view'], array['payroll.manage'], array['payroll.manage']),
    ('employee', array['staff.view'], array['staff.manage'], array['staff.manage']),
    ('purchase_order', array['inventory.view'], array['inventory.manage'], array['inventory.manage']),
    ('supplier', array['inventory.view'], array['inventory.manage'], array['inventory.manage']),
    ('credit_adjustment', array['receivables.view'], array['receivables.manage'], array['receivables.manage'])
) as access (record_type, view_permissions, edit_permissions, manage_permissions)
where t.record_type = access.record_type;

alter table public.attachment_record_types
  alter column view_permissions set not null,
  alter column edit_permissions set not null,
  alter column manage_permissions set not null,
  drop column view_roles,
  drop column edit_roles;

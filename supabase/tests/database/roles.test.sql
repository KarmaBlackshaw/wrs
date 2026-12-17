begin;
create extension if not exists pgtap with schema extensions;

select plan(55);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);
select set_config('roles.sfx', substr(md5(random()::text), 1, 8), true);

create temp table rt_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.rid(label text)
returns uuid
language sql
as $$
  insert into rt_ids (label) values (rid.label) on conflict do nothing;
  select i.id from rt_ids i where i.label = rid.label;
$$;

create function pg_temp.sfx()
returns text
language sql
stable
as $$
  select current_setting('roles.sfx')
$$;

create function pg_temp.rpc(persona text, workspace text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
  perform pg_temp.as_employee(pg_temp.rid(persona), workspace);

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_strip_nulls(jsonb_build_object(
          'error', error_message::jsonb ->> 'code',
          'status', (error_detail::jsonb ->> 'status')::int,
          'message', error_message::jsonb ->> 'message',
          'details', (error_message::jsonb ->> 'details')::jsonb
        ))
        else jsonb_build_object('error', error_state, 'message', error_message)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.codes(workspace public.workspace)
returns jsonb
language sql
stable
as $$
  select jsonb_agg(p.code order by p.sort_order) from public.permissions p where p.workspace = codes.workspace
$$;

create function pg_temp.codes_without(workspace public.workspace, variadic dropped text[])
returns jsonb
language sql
stable
as $$
  select jsonb_agg(p.code order by p.sort_order)
  from public.permissions p
  where p.workspace = codes_without.workspace and p.code <> all (codes_without.dropped)
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', field))
$$;

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select '{"error": "auth.role_forbidden", "status": 403, "message": "Your role can''t do this."}'::jsonb
$$;

create function pg_temp.last_admin()
returns jsonb
language sql
immutable
as $$
  select '{"error": "employee.last_owner", "status": 409, "message": "At least one active employee must be able to manage roles."}'::jsonb
$$;

create temp table rt_roles (label text primary key, name text not null, permissions text[] not null);

insert into rt_roles (label, name, permissions)
values
  ('viewer_role', 'Viewer ' || pg_temp.sfx(), '{staff.view}'),
  ('outsider_role', 'Outsider ' || pg_temp.sfx(), '{payroll.view}'),
  ('used_role', 'Used ' || pg_temp.sfx(), '{inventory.logs}'),
  ('spare_role', 'Spare ' || pg_temp.sfx(), '{reports.view}'),
  ('solo_role', 'Solo admin ' || pg_temp.sfx(), '{staff.view,staff.roles}');

insert into public.roles (id, name)
select pg_temp.rid(r.label), r.name
from rt_roles r;

insert into public.role_permissions (role_id, permission)
select pg_temp.rid(r.label), unnest(r.permissions)
from rt_roles r;

create temp table rt_people (label text primary key, role_id uuid not null, is_active boolean not null, username text not null);

insert into rt_people (label, role_id, is_active, username)
select p.label, p.role_id, p.is_active, 'Roles_' || p.label || '_' || pg_temp.sfx()
from (values
  ('admin', pg_temp.builtin_role_id('owner'), true),
  ('viewer', pg_temp.rid('viewer_role'), true),
  ('outsider', pg_temp.rid('outsider_role'), true),
  ('target', pg_temp.builtin_role_id('cashier'), true),
  ('ownerish', pg_temp.builtin_role_id('owner'), true),
  ('member', pg_temp.rid('used_role'), true),
  ('idle', pg_temp.rid('used_role'), false),
  ('solo', pg_temp.rid('solo_role'), true)
) as p (label, role_id, is_active);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from rt_people p loop
    perform app.auth_user_create(pg_temp.rid(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id, active)
select pg_temp.rid(p.label), p.username, date '2026-01-05', initcap(p.label), 'Roletester', p.role_id, p.is_active
from rt_people p;


select is(
  jsonb_path_query_array(pg_temp.rpc('viewer', 'owner', 'select api.list_roles()'), '$.items[0 to 4].name'),
  '["Owner", "Cashier", "Rider", "Washer", "Helper"]'::jsonb,
  'list_roles: the 5 built-in roles come first, in enum order'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.list_roles(%L)', jsonb_build_object('q', pg_temp.sfx(), 'pageSize', 100))) - 'items',
  '{"total": 5, "page": 1, "pageSize": 100}'::jsonb,
  'list_roles: q matches the role name; the page carries total, page and pageSize'
);

select is(
  jsonb_path_query_array(pg_temp.rpc('viewer', 'owner', format('select api.list_roles(%L)', jsonb_build_object('q', pg_temp.sfx()))), '$.items[*].name'),
  jsonb_build_array('Outsider ' || pg_temp.sfx(), 'Solo admin ' || pg_temp.sfx(), 'Spare ' || pg_temp.sfx(), 'Used ' || pg_temp.sfx(), 'Viewer ' || pg_temp.sfx()),
  'list_roles: custom roles are ordered by name, case-insensitively'
);

select is(
  pg_temp.rpc('viewer', 'owner', $$select api.list_roles('{"pageSize": 0}')$$),
  pg_temp.invalid('pageSize'),
  'list_roles: pageSize 0 -> 400 validation {field: pageSize}'
);

select is(
  pg_temp.rpc('outsider', 'owner', 'select api.list_roles()'),
  pg_temp.forbidden(),
  'list_roles without staff.view -> 403 auth.role_forbidden'
);


select is(
  pg_temp.rpc('viewer', 'owner', 'select api.list_role_options()') -> 0,
  '{"id": "00000000-0000-4000-a000-000000000001", "name": "Owner"}'::jsonb,
  'list_role_options: {id, name}, the built-in Owner first'
);

select ok(
  pg_temp.rpc('viewer', 'owner', 'select api.list_role_options()') @> jsonb_build_array(jsonb_build_object('id', pg_temp.rid('used_role'), 'name', 'Used ' || pg_temp.sfx())),
  'list_role_options: custom roles are offered too'
);

select is(
  pg_temp.rpc('outsider', 'owner', 'select api.list_role_options()'),
  pg_temp.forbidden(),
  'list_role_options without staff.view -> 403 auth.role_forbidden'
);


select is(
  pg_temp.rpc('viewer', 'owner', format('select api.get_role(%L)', pg_temp.builtin_role_id('owner'))) - 'createdAt' - 'updatedAt' - 'employeeCount',
  jsonb_build_object(
    'id', pg_temp.builtin_role_id('owner'),
    'name', 'Owner',
    'isBuiltin', true,
    'permissions', pg_temp.codes('owner'),
    'permissionCount', 21
  ),
  'get_role: the built-in Owner holds the 21 owner-workspace codes'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.get_role(%L)', pg_temp.rid('used_role'))) - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.rid('used_role'),
    'name', 'Used ' || pg_temp.sfx(),
    'isBuiltin', false,
    'permissions', '["inventory.logs"]'::jsonb,
    'permissionCount', 1,
    'employeeCount', 2
  ),
  'get_role: a custom role; employeeCount counts active and inactive employees (D3)'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.get_role(%L)', gen_random_uuid())),
  '{"error": "not_found", "status": 404, "message": "Role not found."}'::jsonb,
  'get_role: unknown id -> 404 not_found'
);

select is(
  pg_temp.rpc('outsider', 'owner', format('select api.get_role(%L)', pg_temp.rid('used_role'))),
  pg_temp.forbidden(),
  'get_role without staff.view -> 403 auth.role_forbidden'
);


select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.create_role(%L)',
    jsonb_build_object('name', '  Packer ' || pg_temp.sfx() || '  ', 'permissions', '["inventory.logs", "inventory.manage", "inventory.logs"]'::jsonb)
  )) - 'id' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'name', 'Packer ' || pg_temp.sfx(),
    'isBuiltin', false,
    'permissions', '["inventory.view", "inventory.manage", "inventory.logs"]'::jsonb,
    'permissionCount', 3,
    'employeeCount', 0
  ),
  'create_role: trims the name, drops duplicates and stores the closure (inventory.manage adds inventory.view)'
);

select is(
  (select array_agg(rp.permission order by rp.permission) from public.role_permissions rp join public.roles r on r.id = rp.role_id where r.name = 'Packer ' || pg_temp.sfx()),
  '{inventory.logs,inventory.manage,inventory.view}'::text[],
  'create_role: the stored set equals the closure'
);

select is(
  array[
    pg_temp.rpc('admin', 'owner', $$select api.create_role('[]')$$),
    pg_temp.rpc('admin', 'owner', $$select api.create_role('{"permissions": []}')$$),
    pg_temp.rpc('admin', 'owner', $$select api.create_role('{"name": "   ", "permissions": []}')$$),
    pg_temp.rpc('admin', 'owner', format('select api.create_role(%L)', jsonb_build_object('name', repeat('x', 61), 'permissions', '[]'::jsonb))),
    pg_temp.rpc('admin', 'owner', format('select api.create_role(%L)', jsonb_build_object('name', 'Bad ' || pg_temp.sfx()))),
    pg_temp.rpc('admin', 'owner', format('select api.create_role(%L)', jsonb_build_object('name', 'Bad ' || pg_temp.sfx(), 'permissions', 'sales.view'))),
    pg_temp.rpc('admin', 'owner', format('select api.create_role(%L)', jsonb_build_object('name', 'Bad ' || pg_temp.sfx(), 'permissions', '[1]'::jsonb))),
    pg_temp.rpc('admin', 'owner', format('select api.create_role(%L)', jsonb_build_object('name', 'Bad ' || pg_temp.sfx(), 'permissions', '["sales.view", "sales.fly"]'::jsonb)))
  ],
  array[
    pg_temp.invalid('body'),
    pg_temp.invalid('name'),
    pg_temp.invalid('name'),
    pg_temp.invalid('name'),
    pg_temp.invalid('permissions'),
    pg_temp.invalid('permissions'),
    pg_temp.invalid('permissions'),
    pg_temp.invalid('permissions')
  ],
  'create_role validation: non-object body; missing, blank or 61-char name; missing, non-array, non-string or unknown permission code -> 400'
);

select is(
  pg_temp.rpc('admin', 'owner', $$select api.create_role('{"name": "  owner ", "permissions": []}')$$),
  '{"error": "role.duplicate_name", "status": 409, "message": "A role with this name already exists.", "details": {"field": "name"}}'::jsonb,
  'create_role: a name equal to an existing one ignoring case -> 409 role.duplicate_name'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.create_role(%L)', jsonb_build_object('name', 'Nope ' || pg_temp.sfx(), 'permissions', '[]'::jsonb))),
  pg_temp.forbidden(),
  'create_role with staff.view only -> 403 auth.role_forbidden'
);


select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.update_role(%L, %L)',
    pg_temp.rid('spare_role'),
    jsonb_build_object('name', 'Spare renamed ' || pg_temp.sfx(), 'permissions', '["receipts.manage"]'::jsonb)
  )) - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.rid('spare_role'),
    'name', 'Spare renamed ' || pg_temp.sfx(),
    'isBuiltin', false,
    'permissions', '["receipts.view", "receipts.manage"]'::jsonb,
    'permissionCount', 2,
    'employeeCount', 0
  ),
  'update_role: renames and replaces the set with its closure'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('spare_role'), jsonb_build_object('name', 'Spare ' || pg_temp.sfx()))) -> 'permissions',
  '["receipts.view", "receipts.manage"]'::jsonb,
  'update_role: a body without permissions keeps the set'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('spare_role'), '{"permissions": ["reports.view"]}'::jsonb)) ->> 'name',
  'Spare ' || pg_temp.sfx(),
  'update_role: a body without name keeps the name'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', gen_random_uuid(), '{"name": "Ghost"}'::jsonb)),
  '{"error": "not_found", "status": 404, "message": "Role not found."}'::jsonb,
  'update_role: unknown id -> 404 not_found'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.builtin_role_id('cashier'), '{"name": "Till"}'::jsonb)),
  '{"error": "role.builtin", "status": 409, "message": "Built-in roles can''t be changed."}'::jsonb,
  'update_role: a built-in role -> 409 role.builtin (D2)'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('spare_role'), jsonb_build_object('name', upper('Used ' || pg_temp.sfx())))),
  '{"error": "role.duplicate_name", "status": 409, "message": "A role with this name already exists.", "details": {"field": "name"}}'::jsonb,
  'update_role: renaming onto another role''s name ignoring case -> 409 role.duplicate_name'
);

select is(
  array[
    pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('spare_role'), jsonb_build_object('name', repeat('x', 61)))),
    pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('spare_role'), '{"permissions": ["staff.fly"]}'::jsonb))
  ],
  array[pg_temp.invalid('name'), pg_temp.invalid('permissions')],
  'update_role validation: 61-char name or unknown code -> 400'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('spare_role'), '{"name": "Nope"}'::jsonb)),
  pg_temp.forbidden(),
  'update_role with staff.view only -> 403 auth.role_forbidden'
);


select is(
  pg_temp.rpc('admin', 'owner', format('select api.delete_role(%L)', pg_temp.builtin_role_id('helper'))),
  '{"error": "role.builtin", "status": 409, "message": "Built-in roles can''t be changed."}'::jsonb,
  'delete_role: a built-in role -> 409 role.builtin (D2)'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.delete_role(%L)', pg_temp.rid('used_role'))),
  '{"error": "role.in_use", "status": 409, "message": "Move the employees with this role to another role first.", "details": {"employeeCount": 2}}'::jsonb,
  'delete_role: a role held by 1 active and 1 inactive employee -> 409 role.in_use {employeeCount: 2} (D3)'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.delete_role(%L)', gen_random_uuid())),
  '{"error": "not_found", "status": 404, "message": "Role not found."}'::jsonb,
  'delete_role: unknown id -> 404 not_found'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.delete_role(%L)', pg_temp.rid('spare_role'))),
  pg_temp.forbidden(),
  'delete_role with staff.view only -> 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select jsonb_build_object(''returned'', api.delete_role(%L)::text)', pg_temp.rid('spare_role'))),
  '{"returned": null}'::jsonb,
  'delete_role: an unused custom role is deleted and returns nothing'
);

select is(
  (select count(*) from public.roles r where r.id = pg_temp.rid('spare_role'))
    + (select count(*) from public.role_permissions rp where rp.role_id = pg_temp.rid('spare_role')),
  0::bigint,
  'delete_role: the role and its permission rows are gone'
);


select is(
  pg_temp.rpc('viewer', 'owner', format('select api.get_employee_access(%L)', pg_temp.rid('target'))),
  jsonb_build_object(
    'employeeId', pg_temp.rid('target'),
    'employeeName', 'Target Roletester',
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('cashier'), 'name', 'Cashier'),
    'rolePermissions', '["sales.counter", "trips.dispatch", "inventory.stock", "inventory.logs", "expenses.record", "receivables.collect"]'::jsonb,
    'permissions', '["sales.counter", "trips.dispatch", "inventory.stock", "inventory.logs", "expenses.record", "receivables.collect"]'::jsonb,
    'grants', '[]'::jsonb,
    'removals', '[]'::jsonb
  ),
  'get_employee_access: role, its codes, the effective set and no overrides'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.get_employee_access(%L)', gen_random_uuid())),
  '{"error": "not_found", "status": 404, "message": "Employee not found."}'::jsonb,
  'get_employee_access: unknown id -> 404 not_found'
);

select is(
  pg_temp.rpc('outsider', 'owner', format('select api.get_employee_access(%L)', pg_temp.rid('target'))),
  pg_temp.forbidden(),
  'get_employee_access without staff.view -> 403 auth.role_forbidden'
);


select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('target'),
    jsonb_build_object(
      'roleId', pg_temp.builtin_role_id('cashier'),
      'permissions', '["sales.counter", "trips.dispatch", "inventory.stock", "expenses.record", "receivables.collect", "reports.view"]'::jsonb
    )
  )) - 'employeeId' - 'employeeName' - 'rolePermissions',
  jsonb_build_object(
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('cashier'), 'name', 'Cashier'),
    'permissions', '["sales.counter", "trips.dispatch", "inventory.stock", "expenses.record", "receivables.collect", "reports.view"]'::jsonb,
    'grants', '["reports.view"]'::jsonb,
    'removals', '["inventory.logs"]'::jsonb
  ),
  'set_employee_access: grants = set minus role codes, removals = role codes minus set'
);

select is(
  (select jsonb_object_agg(o.permission, o.effect) from public.employee_permission_overrides o where o.employee_id = pg_temp.rid('target')),
  '{"reports.view": "grant", "inventory.logs": "remove"}'::jsonb,
  'set_employee_access: the diff is stored as override rows'
);

select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('target'),
    jsonb_build_object('roleId', pg_temp.builtin_role_id('rider'), 'permissions', '["trips.drive", "sales.counter"]'::jsonb)
  )) - 'employeeId' - 'employeeName',
  jsonb_build_object(
    'role', jsonb_build_object('id', pg_temp.builtin_role_id('rider'), 'name', 'Rider'),
    'rolePermissions', '["trips.drive"]'::jsonb,
    'permissions', '["sales.counter", "trips.drive"]'::jsonb,
    'grants', '["sales.counter"]'::jsonb,
    'removals', '[]'::jsonb
  ),
  'set_employee_access: changes the role and replaces the overrides whole'
);

select is(
  (select array_agg(o.permission::text || ':' || o.effect::text order by o.permission) from public.employee_permission_overrides o where o.employee_id = pg_temp.rid('target')),
  '{sales.counter:grant}'::text[],
  'set_employee_access: the earlier overrides are gone'
);

select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('ownerish'),
    jsonb_build_object('roleId', pg_temp.builtin_role_id('owner'), 'permissions', pg_temp.codes_without('owner', 'expenses.view', 'expenses.manage'))
  )) -> 'removals',
  '["expenses.view", "expenses.manage"]'::jsonb,
  'set_employee_access: removing expenses view also removes expenses manage'
);

select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('ownerish'),
    jsonb_build_object('roleId', pg_temp.builtin_role_id('owner'), 'permissions', pg_temp.codes_without('owner', 'expenses.view'))
  )) - 'employeeId' - 'employeeName' - 'role' - 'rolePermissions',
  jsonb_build_object('permissions', pg_temp.codes('owner'), 'grants', '[]'::jsonb, 'removals', '[]'::jsonb),
  'set_employee_access: a set holding expenses manage without view is normalized to its closure, so nothing is removed'
);

insert into public.employee_permission_overrides (employee_id, permission, effect)
values (pg_temp.rid('ownerish'), 'expenses.view', 'remove');

select is(
  app.effective_permissions(pg_temp.rid('ownerish')) && '{expenses.view,expenses.manage}'::text[],
  false,
  'effective_permissions: a removal of expenses.view alone also drops expenses.manage'
);

select is(
  array[
    pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), '[]'::jsonb)),
    pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), '{"roleId": "nope", "permissions": []}'::jsonb)),
    pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), jsonb_build_object('permissions', '[]'::jsonb))),
    pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), jsonb_build_object('roleId', pg_temp.builtin_role_id('rider')))),
    pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), jsonb_build_object('roleId', pg_temp.builtin_role_id('rider'), 'permissions', '["trips.fly"]'::jsonb)))
  ],
  array[
    pg_temp.invalid('body'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('roleId'),
    pg_temp.invalid('permissions'),
    pg_temp.invalid('permissions')
  ],
  'set_employee_access validation: non-object body; bad or missing roleId; missing permissions or an unknown code -> 400'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), jsonb_build_object('roleId', gen_random_uuid(), 'permissions', '[]'::jsonb))),
  '{"error": "reference.not_found", "status": 422, "message": "The selected role was not found.", "details": {"field": "roleId"}}'::jsonb,
  'set_employee_access: an unknown roleId -> 422 reference.not_found {field: roleId}'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.set_employee_access(%L, %L)', gen_random_uuid(), jsonb_build_object('roleId', pg_temp.builtin_role_id('rider'), 'permissions', '[]'::jsonb))),
  '{"error": "not_found", "status": 404, "message": "Employee not found."}'::jsonb,
  'set_employee_access: unknown employee -> 404 not_found'
);

select is(
  pg_temp.rpc('viewer', 'owner', format('select api.set_employee_access(%L, %L)', pg_temp.rid('target'), jsonb_build_object('roleId', pg_temp.builtin_role_id('rider'), 'permissions', '[]'::jsonb))),
  pg_temp.forbidden(),
  'set_employee_access with staff.view only -> 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('outsider'),
    jsonb_build_object('roleId', pg_temp.rid('outsider_role'), 'permissions', '["payroll.manage", "staff.roles"]'::jsonb)
  )) -> 'permissions',
  '["payroll.view", "payroll.manage", "staff.view", "staff.roles"]'::jsonb,
  'set_employee_access on a custom role: grants are closed too (staff.roles adds staff.view)'
);

select is(
  pg_temp.rpc('outsider', 'owner', 'select api.list_role_options()') -> 0 ->> 'name',
  'Owner',
  'set_employee_access takes effect at once: the granted staff.view opens list_role_options'
);


update public.employees e
set active = false
where e.active
  and e.id <> pg_temp.rid('solo')
  and app.employee_has_permission(e.id, 'staff.roles');

select is(
  (select array_agg(e.id) from public.employees e where e.active and app.employee_has_permission(e.id, 'staff.roles')),
  array[pg_temp.rid('solo')],
  'last admin setup: solo is the only active employee who can manage roles'
);

select is(
  pg_temp.rpc('solo', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('solo_role'), '{"permissions": ["staff.view"]}'::jsonb)),
  pg_temp.last_admin(),
  'update_role: dropping staff.roles from the last admin''s role -> 409 employee.last_owner'
);

select is(
  pg_temp.rpc('solo', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('solo'),
    jsonb_build_object('roleId', pg_temp.rid('solo_role'), 'permissions', '["staff.view"]'::jsonb)
  )),
  pg_temp.last_admin(),
  'set_employee_access: removing staff.roles from the last admin -> 409 employee.last_owner'
);

select is(
  pg_temp.rpc('solo', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('solo'),
    jsonb_build_object('roleId', pg_temp.builtin_role_id('washer'), 'permissions', pg_temp.codes('staff'))
  )),
  pg_temp.last_admin(),
  'set_employee_access: moving the last admin to a role without staff.roles -> 409 employee.last_owner'
);

select is(
  (select array_agg(rp.permission order by rp.permission) from public.role_permissions rp where rp.role_id = pg_temp.rid('solo_role'))
    || (select e.role_id::text from public.employees e where e.id = pg_temp.rid('solo'))
    || (select count(*)::text from public.employee_permission_overrides o where o.employee_id = pg_temp.rid('solo')),
  array['staff.roles', 'staff.view', pg_temp.rid('solo_role')::text, '0'],
  'last admin: every refused write left the role, the employee and the overrides unchanged'
);

update public.employees e
set active = true
where e.id = pg_temp.rid('admin');

select is(
  pg_temp.rpc('solo', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('solo'),
    jsonb_build_object('roleId', pg_temp.rid('solo_role'), 'permissions', '["staff.view"]'::jsonb)
  )) -> 'removals',
  '["staff.roles"]'::jsonb,
  'set_employee_access: with another active admin, solo may drop their own staff.roles'
);

select is(
  pg_temp.rpc('admin', 'owner', format('select api.update_role(%L, %L)', pg_temp.rid('solo_role'), '{"permissions": ["staff.view"]}'::jsonb)) -> 'permissions',
  '["staff.view"]'::jsonb,
  'update_role: with another active admin, staff.roles may leave a custom role'
);

select is(
  pg_temp.rpc('admin', 'owner', format(
    'select api.set_employee_access(%L, %L)',
    pg_temp.rid('admin'),
    jsonb_build_object('roleId', pg_temp.builtin_role_id('owner'), 'permissions', pg_temp.codes_without('owner', 'staff.roles'))
  )),
  pg_temp.last_admin(),
  'set_employee_access: a removal override that strips staff.roles from an Owner-role admin still counts (DB16) -> 409'
);

select * from finish();
rollback;

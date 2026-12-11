create function app.permission_closure(codes text[])
returns text[]
language sql
stable
set search_path = ''
as $$
  with recursive closure (code) as (
    select c from unnest(permission_closure.codes) c
    union
    select p.implies
    from closure
    join public.permissions p on p.code = closure.code
    where p.implies is not null
  )
  select coalesce(array_agg(p.code order by p.sort_order), '{}')
  from public.permissions p
  where p.code in (select closure.code from closure)
$$;

create function app.role_permission_codes(role_id uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(p.code order by p.sort_order), '{}')
  from public.role_permissions rp
  join public.permissions p on p.code = rp.permission
  where rp.role_id = role_permission_codes.role_id
$$;

create function app.permissions_input(value jsonb)
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  codes text[];
begin
  if jsonb_typeof(value) is distinct from 'array' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'permissions'));
  end if;

  if exists (select 1 from jsonb_array_elements(value) e where jsonb_typeof(e) <> 'string') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'permissions'));
  end if;

  select coalesce(array_agg(distinct e), '{}') into codes from jsonb_array_elements_text(value) e;

  if exists (select 1 from unnest(codes) c where not exists (select 1 from public.permissions p where p.code = c)) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'permissions'));
  end if;

  return app.permission_closure(codes);
end;
$$;

create function app.role_input(body jsonb, is_update boolean, out name text, out permissions text[])
language plpgsql
stable
set search_path = ''
as $$
declare
  value jsonb;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  value := body -> 'name';

  if not (is_update and value is null) then
    if jsonb_typeof(value) is distinct from 'string' or char_length(app.js_trim(value #>> '{}')) not between 1 and 60 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'name'));
    end if;

    name := app.js_trim(value #>> '{}');
  end if;

  value := body -> 'permissions';

  if not (is_update and value is null) then
    permissions := app.permissions_input(value);
  end if;
end;
$$;

create function app.to_role(role_row public.roles)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', role_row.id,
    'name', role_row.name,
    'isBuiltin', role_row.builtin_key is not null,
    'permissions', granted.codes,
    'permissionCount', cardinality(granted.codes),
    'employeeCount', (select count(*) from public.employees e where e.role_id = role_row.id),
    'createdAt', app.iso(role_row.created_at),
    'updatedAt', app.iso(role_row.updated_at)
  )
  from (select app.role_permission_codes(role_row.id) as codes) granted
$$;

create function app.to_employee_access(employee_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'employeeId', e.id,
    'employeeName', app.full_name(e.first_name, e.last_name),
    'role', jsonb_build_object('id', r.id, 'name', r.name),
    'rolePermissions', app.role_permission_codes(r.id),
    'permissions', app.effective_permissions(e.id),
    'grants', coalesce((
      select jsonb_agg(p.code order by p.sort_order)
      from public.employee_permission_overrides o
      join public.permissions p on p.code = o.permission
      where o.employee_id = e.id and o.effect = 'grant'
    ), '[]'::jsonb),
    'removals', coalesce((
      select jsonb_agg(p.code order by p.sort_order)
      from public.employee_permission_overrides o
      join public.permissions p on p.code = o.permission
      where o.employee_id = e.id and o.effect = 'remove'
    ), '[]'::jsonb)
  )
  from public.employees e
  join public.roles r on r.id = e.role_id
  where e.id = to_employee_access.employee_id
$$;

create function app.list_roles(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  search text;
  total bigint;
  items jsonb;
begin
  perform app.require_permission('staff.view');

  select * into bounds from app.page_bounds(query);

  search := nullif(app.search_term(query), '');

  with filtered as (
    select r
    from public.roles r
    where search is null or app.matches(r.name, search)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_role(paged.r) order by (paged.r).builtin_key nulls last, lower((paged.r).name), (paged.r).id)
      from (
        select f.r
        from filtered f
        order by (f.r).builtin_key nulls last, lower((f.r).name), (f.r).id
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.list_role_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_permission('staff.view');

  return coalesce(
    (
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.builtin_key nulls last, lower(r.name), r.id)
      from public.roles r
    ),
    '[]'::jsonb
  );
end;
$$;

create function app.get_role(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  found_role public.roles;
begin
  perform app.require_permission('staff.view');

  select r.* into found_role from public.roles r where r.id = get_role.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Role not found.');
  end if;

  return app.to_role(found_role);
end;
$$;

create function app.create_role(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  input record;
  created public.roles;
begin
  perform app.require_permission('staff.roles');

  select * into input from app.role_input(body, false);

  begin
    insert into public.roles (name)
    values (input.name)
    returning * into created;
  exception when unique_violation then
    perform app.raise_error(409, 'role.duplicate_name', 'A role with this name already exists.', jsonb_build_object('field', 'name'));
  end;

  insert into public.role_permissions (role_id, permission)
  select created.id, c from unnest(input.permissions) c;

  return app.to_role(created);
end;
$$;

create function app.update_role(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  input record;
  existing public.roles;
  updated public.roles;
begin
  perform app.require_permission('staff.roles');

  perform pg_advisory_xact_lock(hashtext('app.admin_guard'));

  select r.* into existing from public.roles r where r.id = update_role.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Role not found.');
  end if;

  if existing.builtin_key is not null then
    perform app.raise_error(409, 'role.builtin', 'Built-in roles can''t be changed.');
  end if;

  select * into input from app.role_input(body, true);

  begin
    update public.roles r
    set name = coalesce(input.name, r.name)
    where r.id = update_role.id
    returning * into updated;
  exception when unique_violation then
    perform app.raise_error(409, 'role.duplicate_name', 'A role with this name already exists.', jsonb_build_object('field', 'name'));
  end;

  if input.permissions is not null then
    delete from public.role_permissions rp where rp.role_id = update_role.id;

    insert into public.role_permissions (role_id, permission)
    select update_role.id, c from unnest(input.permissions) c;
  end if;

  perform app.assert_admin_remains();

  return app.to_role(updated);
end;
$$;

create function app.delete_role(id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.roles;
  employee_count bigint;
begin
  perform app.require_permission('staff.roles');

  select r.* into existing from public.roles r where r.id = delete_role.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Role not found.');
  end if;

  if existing.builtin_key is not null then
    perform app.raise_error(409, 'role.builtin', 'Built-in roles can''t be changed.');
  end if;

  select count(*) into employee_count from public.employees e where e.role_id = delete_role.id;

  if employee_count > 0 then
    perform app.raise_error(
      409,
      'role.in_use',
      'Move the employees with this role to another role first.',
      jsonb_build_object('employeeCount', employee_count)
    );
  end if;

  delete from public.roles r where r.id = delete_role.id;
end;
$$;

create function app.get_employee_access(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  access jsonb;
begin
  perform app.require_permission('staff.view');

  access := app.to_employee_access(get_employee_access.id);

  if access is null then
    perform app.raise_error(404, 'not_found', 'Employee not found.');
  end if;

  return access;
end;
$$;

create function app.set_employee_access(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_role_id uuid;
  desired text[];
  role_codes text[];
begin
  perform app.require_permission('staff.roles');

  perform pg_advisory_xact_lock(hashtext('app.admin_guard'));

  perform 1 from public.employees e where e.id = set_employee_access.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Employee not found.');
  end if;

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  next_role_id := app.require_uuid(body -> 'roleId', 'roleId');
  desired := app.permissions_input(body -> 'permissions');

  perform 1 from public.roles r where r.id = next_role_id for share;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'The selected role was not found.', jsonb_build_object('field', 'roleId'));
  end if;

  role_codes := app.role_permission_codes(next_role_id);

  update public.employees e
  set role_id = next_role_id
  where e.id = set_employee_access.id and e.role_id is distinct from next_role_id;

  delete from public.employee_permission_overrides o where o.employee_id = set_employee_access.id;

  insert into public.employee_permission_overrides (employee_id, permission, effect)
  select set_employee_access.id, c, 'grant'::public.permission_effect
  from unnest(desired) c
  where c <> all (role_codes)
  union all
  select set_employee_access.id, c, 'remove'::public.permission_effect
  from unnest(role_codes) c
  where c <> all (desired);

  perform app.assert_admin_remains();

  return app.to_employee_access(set_employee_access.id);
end;
$$;

create function api.list_roles(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_roles(query)
$$;

create function api.list_role_options()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_role_options()
$$;

create function api.get_role(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_role(id)
$$;

create function api.create_role(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_role(body)
$$;

create function api.update_role(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_role(id, body)
$$;

create function api.delete_role(id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_role(id)
$$;

create function api.get_employee_access(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_employee_access(id)
$$;

create function api.set_employee_access(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_employee_access(id, body)
$$;

revoke execute on function
  app.permission_closure(text[]),
  app.role_permission_codes(uuid),
  app.permissions_input(jsonb),
  app.role_input(jsonb, boolean),
  app.to_role(public.roles),
  app.to_employee_access(uuid)
from public, anon, authenticated;

revoke execute on function
  app.list_roles(jsonb),
  app.list_role_options(),
  app.get_role(uuid),
  app.create_role(jsonb),
  app.update_role(uuid, jsonb),
  app.delete_role(uuid),
  app.get_employee_access(uuid),
  app.set_employee_access(uuid, jsonb),
  api.list_roles(jsonb),
  api.list_role_options(),
  api.get_role(uuid),
  api.create_role(jsonb),
  api.update_role(uuid, jsonb),
  api.delete_role(uuid),
  api.get_employee_access(uuid),
  api.set_employee_access(uuid, jsonb)
from public, anon;

grant execute on function
  app.list_roles(jsonb),
  app.list_role_options(),
  app.get_role(uuid),
  app.create_role(jsonb),
  app.update_role(uuid, jsonb),
  app.delete_role(uuid),
  app.get_employee_access(uuid),
  app.set_employee_access(uuid, jsonb),
  api.list_roles(jsonb),
  api.list_role_options(),
  api.get_role(uuid),
  api.create_role(jsonb),
  api.update_role(uuid, jsonb),
  api.delete_role(uuid),
  api.get_employee_access(uuid),
  api.set_employee_access(uuid, jsonb)
to authenticated;

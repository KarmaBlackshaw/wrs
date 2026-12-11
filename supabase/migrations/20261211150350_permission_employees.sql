drop function app.to_employee(app.employee_v);

drop view app.employee_v;

create view app.employee_v
with (security_invoker = true)
as
select
  e.id,
  e.username,
  e.first_name,
  e.last_name,
  e.phone,
  e.hire_date,
  e.active,
  e.role_id,
  r.name as role_name,
  e.created_at,
  e.updated_at
from public.employees e
join public.roles r on r.id = e.role_id;

create function app.to_employee(employee app.employee_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', employee.id,
    'username', employee.username,
    'first_name', employee.first_name,
    'last_name', employee.last_name,
    'phone', employee.phone,
    'hire_date', employee.hire_date,
    'active', employee.active,
    'role', jsonb_build_object('id', employee.role_id, 'name', employee.role_name),
    'created_at', app.iso(employee.created_at),
    'updated_at', app.iso(employee.updated_at)
  ))
$$;

create or replace function app.list_employees(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  search text;
  role_id_text text := nullif(query ->> 'roleId', '');
  active_text text := nullif(query ->> 'active', '');
  role_filter uuid;
  total bigint;
  items jsonb;
begin
  perform app.require_permission('staff.view');

  select * into bounds from app.page_bounds(query);

  search := nullif(app.search_term(query), '');

  if role_id_text is not null and not app.is_uuid(role_id_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'roleId'));
  end if;

  if active_text is not null and not active_text = any (array['active', 'inactive', 'all']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
  end if;

  role_filter := role_id_text::uuid;

  with filtered as (
    select v
    from app.employee_v v
    where (
        search is null
        or app.matches(app.full_name(v.first_name, v.last_name), search)
        or app.matches(v.username, search)
        or app.matches(v.phone, search)
      )
      and (role_filter is null or v.role_id = role_filter)
      and (active_text is null or active_text = 'all' or v.active = (active_text = 'active'))
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        app.to_employee(paged.v)
        order by (paged.v).last_name collate "und-x-icu", (paged.v).first_name collate "und-x-icu", (paged.v).id
      )
      from (
        select f.v
        from filtered f
        order by (f.v).last_name collate "und-x-icu", (f.v).first_name collate "und-x-icu", (f.v).id
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create or replace function app.list_employee_options(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  permission_text text := nullif(query ->> 'permission', '');
  scope_text text := nullif(query ->> 'scope', '');
  option_permission text;
begin
  perform app.require_permission('staff.view', 'sales.view', 'sales.customers_view', 'trips.view', 'trips.dispatch');

  if permission_text is not null and not exists (select 1 from public.permissions p where p.code = permission_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'permission'));
  end if;

  if scope_text is not null and not scope_text = any (array['all', 'available_for_trip']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'scope'));
  end if;

  option_permission := case when scope_text = 'available_for_trip' then 'trips.drive' else permission_text end;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object('id', e.id, 'name', app.full_name(e.first_name, e.last_name))
        order by e.last_name collate "und-x-icu", e.first_name collate "und-x-icu", e.id
      )
      from public.employees e
      where e.active
        and (option_permission is null or app.employee_has_permission(e.id, option_permission))
        and (
          scope_text is distinct from 'available_for_trip'
          or not exists (select 1 from public.trips t where t.rider_id = e.id and t.status in ('open', 'returning'))
        )
    ),
    '[]'::jsonb
  );
end;
$$;

drop function app.employee_input(jsonb, boolean);

create function app.employee_input(
  body jsonb,
  is_update boolean,
  out first_name text,
  out last_name text,
  out phone text,
  out has_phone boolean,
  out username text,
  out password text,
  out role_id uuid,
  out is_active boolean,
  out hire_date date
)
language plpgsql
stable
set search_path = ''
as $$
declare
  field text;
  value jsonb;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  foreach field in array case when is_update then array['firstName', 'lastName', 'phone'] else array['firstName', 'lastName', 'phone', 'username'] end loop
    value := body -> field;

    if value is null and (is_update or field = 'phone') then
      continue;
    end if;

    if jsonb_typeof(value) is distinct from 'string'
      or char_length(app.js_trim(value #>> '{}')) not between (case field when 'phone' then 0 else 1 end) and (case field when 'phone' then 32 when 'username' then 64 else 255 end) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  if not is_update then
    password := app.password_input(body);
  end if;

  value := body -> 'roleId';

  if (is_update and value is not null)
    or (not is_update and (jsonb_typeof(value) is distinct from 'string' or not app.is_uuid(value #>> '{}'))) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'roleId'));
  end if;

  if is_update and body -> 'active' is not null and jsonb_typeof(body -> 'active') <> 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
  end if;

  value := body -> 'hireDate';

  if not (value is null and is_update)
    and (jsonb_typeof(value) is distinct from 'string' or not app.is_iso_date(value #>> '{}')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'hireDate'));
  end if;

  first_name := app.js_trim(body ->> 'firstName');
  last_name := app.js_trim(body ->> 'lastName');
  has_phone := body -> 'phone' is not null;
  phone := nullif(app.js_trim(body ->> 'phone'), '');
  username := case when not is_update then app.js_trim(body ->> 'username') end;
  role_id := case when not is_update then (body ->> 'roleId')::uuid end;
  is_active := case when is_update then (body ->> 'active')::boolean end;
  hire_date := (body ->> 'hireDate')::date;

  if role_id is not null and not exists (select 1 from public.roles r where r.id = employee_input.role_id) then
    perform app.raise_error(422, 'reference.not_found', 'Role not found.', jsonb_build_object('field', 'roleId'));
  end if;
end;
$$;

create or replace function app.create_employee(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  input record;
  new_employee_id uuid := gen_random_uuid();
  clash text;
begin
  perform app.require_permission('staff.manage');
  perform app.require_permission('staff.roles');

  select * into input from app.employee_input(body, false);

  begin
    perform app.auth_user_create(new_employee_id, input.username, input.password);
  exception
    when unique_violation then
      get stacked diagnostics clash = constraint_name;
      if clash <> 'users_email_partial_key' then
        raise;
      end if;
  end;

  insert into public.employees (id, username, phone, active, hire_date, first_name, last_name, role_id)
  values (new_employee_id, input.username, input.phone, true, input.hire_date, input.first_name, input.last_name, input.role_id);

  return (select app.to_employee(v) from app.employee_v v where v.id = new_employee_id);
end;
$$;

create or replace function app.update_employee(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  input record;
begin
  perform app.require_permission('staff.manage');

  select * into input from app.employee_input(body, true);

  perform pg_advisory_xact_lock(hashtext('app.admin_guard'));

  perform app.lock_employee(update_employee.id);

  update public.employees e
  set
    first_name = coalesce(input.first_name, e.first_name),
    last_name = coalesce(input.last_name, e.last_name),
    phone = case when input.has_phone then input.phone else e.phone end,
    active = coalesce(input.is_active, e.active),
    hire_date = coalesce(input.hire_date, e.hire_date)
  where e.id = update_employee.id;

  if input.is_active is false then
    perform app.assert_admin_remains();
  end if;

  return (select app.to_employee(v) from app.employee_v v where v.id = update_employee.id);
end;
$$;

create or replace function app.get_me()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  emp record;
  emp_permissions text[];
begin
  if uid is null then
    perform app.raise_error(401, 'unauthorized', 'Your session has expired. Log in again.');
  end if;

  select e.id, e.username, e.first_name, e.last_name, e.phone, e.active, e.role_id, r.name as role_name
  into emp
  from public.employees e
  join public.roles r on r.id = e.role_id
  where e.id = uid;

  if not found then
    perform app.raise_error(401, 'unauthorized', 'Your session has expired. Log in again.');
  end if;

  if not emp.active then
    perform app.raise_error(403, 'auth.inactive', 'This account is inactive.');
  end if;

  emp_permissions := app.effective_permissions(emp.id);

  return jsonb_build_object(
    'id', emp.id,
    'username', emp.username,
    'firstName', emp.first_name,
    'lastName', emp.last_name,
    'phone', emp.phone,
    'role', jsonb_build_object('id', emp.role_id, 'name', emp.role_name),
    'permissions', to_jsonb(emp_permissions),
    'workspaces', to_jsonb(app.workspaces(emp_permissions))
  );
end;
$$;

revoke all on app.employee_v from public, anon, authenticated;

revoke execute on function
  app.to_employee(app.employee_v),
  app.employee_input(jsonb, boolean)
from public, anon, authenticated;

alter type app.actor drop attribute roles, drop attribute active_role, add attribute workspace public.workspace;

create function app.effective_permissions(employee_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with recursive
    held (code) as (
      select rp.permission
      from public.employees e
      join public.role_permissions rp on rp.role_id = e.role_id
      where e.id = effective_permissions.employee_id
      union
      select o.permission
      from public.employee_permission_overrides o
      where o.employee_id = effective_permissions.employee_id and o.effect = 'grant'
    ),
    closure (code) as (
      select held.code from held
      union
      select p.implies
      from closure c
      join public.permissions p on p.code = c.code
      where p.implies is not null
    ),
    removed (code) as (
      select o.permission
      from public.employee_permission_overrides o
      where o.employee_id = effective_permissions.employee_id and o.effect = 'remove'
      union
      select p.code
      from removed r
      join public.permissions p on p.implies = r.code
    )
  select coalesce(array_agg(p.code order by p.sort_order), '{}')
  from public.permissions p
  where p.code in (select closure.code from closure)
    and p.code not in (select removed.code from removed)
$$;

create function app.employee_has_permission(employee_id uuid, code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select employee_has_permission.code = any (app.effective_permissions(employee_has_permission.employee_id))
$$;

create function app.has_permission(variadic codes text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees e
    where e.id = (select auth.uid()) and e.active and app.effective_permissions(e.id) && has_permission.codes
  )
$$;

create function app.workspaces(perms text[])
returns public.workspace[]
language sql
stable
security definer
set search_path = ''
as $$
  with available as (
    select distinct p.workspace
    from public.permissions p
    where p.code = any (workspaces.perms)
  )
  select coalesce(array_agg(a.workspace order by a.workspace), '{}')
  from available a
  where a.workspace <> 'staff'
    or not exists (select 1 from available cashier where cashier.workspace = 'cashier')
$$;

create function app.workspace()
returns public.workspace
language sql
stable
security definer
set search_path = ''
as $$
  select w.workspace
  from public.employees e
  cross join unnest(app.workspaces(app.effective_permissions(e.id))) as w (workspace)
  where e.id = (select auth.uid())
    and e.active
    and w.workspace::text = nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-workspace'
$$;

create or replace function app.actor()
returns app.actor
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  actor_name text;
begin
  select app.full_name(e.first_name, e.last_name) into actor_name
  from public.employees e
  where e.id = actor_id;

  return row(
    actor_id,
    actor_name,
    coalesce(app.workspace(), (app.workspaces(app.effective_permissions(actor_id)))[1])
  )::app.actor;
end;
$$;

create function app.require_workspace()
returns app.actor
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.employee_id();

  if app.workspace() is null then
    perform app.raise_error(403, 'auth.role_not_held', 'You don''t hold that role.');
  end if;

  return app.actor();
end;
$$;

create function app.require_permission(variadic codes text[])
returns app.actor
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_workspace();
begin
  if not (app.effective_permissions(actor.id) && require_permission.codes) then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  return actor;
end;
$$;

create function app.own_role_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.role_id from public.employees e where e.id = (select auth.uid())
$$;

create function app.can_read_file(file_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees e
    cross join lateral (select app.effective_permissions(e.id) as codes) as viewer
    where e.id = (select auth.uid())
      and e.active
      and (
        ('expenses.view' = any (viewer.codes)
          and exists (select 1 from public.expenses x where x.receipt_file_id = can_read_file.file_id))
        or ('payroll.view' = any (viewer.codes)
          and exists (select 1 from public.loans l where l.authorization_file_id = can_read_file.file_id))
        or ('inventory.view' = any (viewer.codes)
          and exists (select 1 from public.lab_tests t where t.file_id = can_read_file.file_id))
        or ('receipts.view' = any (viewer.codes)
          and exists (select 1 from public.receipts r where r.file_id = can_read_file.file_id))
        or ('receipts.manage' = any (viewer.codes)
          and not exists (select 1 from public.files f where f.id = can_read_file.file_id))
      )
  )
$$;

create function app.assert_admin_remains()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('app.admin_guard'));

  if not exists (
    select 1
    from public.employees e
    where e.active and app.employee_has_permission(e.id, 'staff.roles')
  ) then
    perform app.raise_error(409, 'employee.last_owner', 'At least one active employee must be able to manage roles.');
  end if;
end;
$$;

create function app.attachment_can_manage(record_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select app.has_permission(variadic t.manage_permissions)
      from public.attachment_record_types t
      where t.record_type = attachment_can_manage.record_type
    ),
    false
  )
$$;

revoke execute on function
  app.effective_permissions(uuid),
  app.employee_has_permission(uuid, text),
  app.workspaces(text[]),
  app.workspace(),
  app.require_workspace(),
  app.require_permission(text[]),
  app.assert_admin_remains()
from public, anon, authenticated;

revoke execute on function
  app.has_permission(text[]),
  app.own_role_id(),
  app.can_read_file(uuid),
  app.attachment_can_manage(text)
from public, anon;

grant execute on function
  app.has_permission(text[]),
  app.own_role_id(),
  app.can_read_file(uuid),
  app.attachment_can_manage(text)
to authenticated;

create policy permissions_select on public.permissions
  for select
  to authenticated
  using (
    (select app.is_active_employee())
  );

create policy roles_select on public.roles
  for select
  to authenticated
  using (
    (select app.has_permission('staff.view'))
    or id = (select app.own_role_id())
  );

create policy role_permissions_select on public.role_permissions
  for select
  to authenticated
  using (
    (select app.has_permission('staff.view'))
    or role_id = (select app.own_role_id())
  );

create policy employee_permission_overrides_select on public.employee_permission_overrides
  for select
  to authenticated
  using (
    (select app.has_permission('staff.view'))
    or employee_id = (select auth.uid())
  );

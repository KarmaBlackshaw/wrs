create function pg_temp.builtin_role_id(p_role public.role)
returns uuid
language plpgsql
stable
as $$
declare
  role_id uuid;
begin
  select r.id into role_id from public.roles r where r.builtin_key = p_role;
  return role_id;
end;
$$;

create function pg_temp.role_id_for(variadic p_roles public.role[])
returns uuid
language plpgsql
stable
as $$
declare
  primary_role public.role;
begin
  select min(r) into primary_role from unnest(p_roles) as r;
  return pg_temp.builtin_role_id(primary_role);
end;
$$;

create function pg_temp.give_roles(p_employee_id uuid, variadic p_roles public.role[])
returns void
language plpgsql
as $$
declare
  primary_role_id uuid := pg_temp.role_id_for(variadic p_roles);
begin
  update public.employees e set role_id = primary_role_id where e.id = p_employee_id;

  insert into public.employee_permission_overrides (employee_id, permission, effect)
  select distinct p_employee_id, rp.permission, 'grant'::public.permission_effect
  from public.roles held
  join public.role_permissions rp on rp.role_id = held.id
  where held.builtin_key = any (p_roles)
    and held.id <> primary_role_id
    and not exists (
      select 1 from public.role_permissions own where own.role_id = primary_role_id and own.permission = rp.permission
    )
  on conflict do nothing;
end;
$$;

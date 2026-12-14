drop table public.employee_roles;
drop function app.require_role(variadic public.role[]);
drop function app.has_role(public.role);

do $$
declare
  leftover_fns text[];
  leftover_policies text[];
begin
  select array_agg(n.nspname || '.' || p.proname order by 1)
  into leftover_fns
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('app', 'api', 'public')
    and p.prosrc ~ 'require_role|has_role|employee_roles|active_role|actor\.roles|x-active-role';

  if leftover_fns is not null then
    raise exception 'leftover fixed-role mechanism in functions: %', array_to_string(leftover_fns, ', ');
  end if;

  select array_agg(p.schemaname || '.' || p.tablename || '.' || p.policyname order by 1)
  into leftover_policies
  from pg_catalog.pg_policies p
  where coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') ~ 'require_role|has_role|employee_roles|active_role|actor\.roles|x-active-role';

  if leftover_policies is not null then
    raise exception 'leftover fixed-role mechanism in policies: %', array_to_string(leftover_policies, ', ');
  end if;
end;
$$;

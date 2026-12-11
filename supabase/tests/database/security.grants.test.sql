begin;
create extension if not exists pgtap with schema extensions;

select plan(31);

create temp table grants_expected_tables (name text primary key);

insert into grants_expected_tables (name)
values
  ('settings'), ('employees'), ('permissions'), ('roles'), ('role_permissions'), ('employee_permission_overrides'), ('pay_plans'), ('customers'), ('customer_ownerships'),
  ('container_types'), ('products'), ('prices'), ('drawer_sessions'), ('trips'), ('trip_lines'),
  ('deliveries'), ('delivery_lines'), ('walk_in_sales'), ('walk_in_sale_lines'), ('payments'),
  ('deposit_entries'), ('container_movements'), ('container_counts'), ('shortages'), ('consumables'),
  ('product_usages'), ('stock_entries'), ('meter_readings'), ('maintenance_logs'), ('water_readings'),
  ('lab_tests'), ('files'), ('expense_categories'), ('expenses'), ('pay_runs'), ('pay_lines'),
  ('pay_line_adjustments'), ('loans'), ('installments'), ('voids'), ('void_refunds'),
  ('approval_requests'), ('absences'), ('coverage_assignments'), ('client_ops'), ('sync_conflicts'),
  ('credit_adjustments');

create temp table grants_expected_functions (schema_name text, function_name text, is_granted boolean);

insert into grants_expected_functions (schema_name, function_name, is_granted)
values
  ('app', 'employee_id', true), ('app', 'actor', true), ('app', 'has_permission', true), ('app', 'is_active_employee', true), ('app', 'can_read_file', true),
  ('app', 'now', false), ('app', 'touch_updated_at', false), ('app', 'require_workspace', false), ('app', 'require_permission', false),
  ('app', 'effective_permissions', false), ('app', 'employee_has_permission', false), ('app', 'iso', false), ('app', 'camel_keys', false), ('app', 'raise_error', false),
  ('app', 'violation_status', false), ('app', 'violation', false), ('app', 'page_bounds', false),
  ('app', 'page_json', false), ('app', 'matches', false), ('app', 'full_name', false), ('app', 'js_round', false),
  ('app', 'manila_date', false), ('app', 'manila_today', false), ('app', 'manila_day_start', false),
  ('app', 'username_email', false), ('app', 'auth_user_create', false), ('app', 'auth_user_set_password', false);

create function pg_temp.definer_count()
returns bigint
language sql
stable
as $$
  select count(*)
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef and n.nspname in ('public', 'api')
$$;

create function pg_temp.non_invoker_view_count()
returns bigint
language sql
stable
as $$
  select count(*)
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'v'
    and n.nspname in ('app', 'public', 'api')
    and not exists (
      select 1
      from pg_options_to_table(c.reloptions) o
      where o.option_name = 'security_invoker' and o.option_value in ('true', 'on', '1', 'yes')
    )
$$;

create function pg_temp.no_rls_table_count()
returns bigint
language sql
stable
as $$
  select count(*)
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
$$;

select is(
  (select count(*) from grants_expected_tables t where to_regclass('public.' || t.name) is not null),
  47::bigint,
  'all 47 public tables of the port exist (44 original, minus employee_roles, plus permissions, roles, role_permissions and employee_permission_overrides)'
);

select hasnt_table('public', 'employee_roles', 'employee_roles is gone: one role per employee lives in employees.role_id');
select hasnt_function('app', 'has_role', 'app.has_role is gone, policies call app.has_permission');
select hasnt_function('app', 'require_role', 'app.require_role is gone, gates call app.require_permission');

select is(
  pg_temp.no_rls_table_count(),
  0::bigint,
  'every public table has row level security enabled'
);

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
   where n.nspname in ('public', 'app', 'api') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S') and a.grantee in (0, 'anon'::regrole)),
  0::bigint,
  'anon and PUBLIC hold no privilege on any relation or sequence in public, app, api'
);

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
   where n.nspname in ('public', 'app', 'api') and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.grantee = 'authenticated'::regrole and a.privilege_type <> 'SELECT'),
  0::bigint,
  'authenticated holds only SELECT on relations in public, app, api (no write, REFERENCES, TRIGGER or table-wide maintenance privilege)'
);

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
   where n.nspname in ('public', 'app', 'api') and c.relkind = 'S' and a.grantee = 'authenticated'::regrole),
  0::bigint,
  'authenticated holds no privilege on any sequence in public, app, api'
);

select is(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not has_table_privilege('authenticated', c.oid, 'SELECT')),
  0::bigint,
  'authenticated can SELECT every public table (visibility is then decided by the RLS policy)'
);

select is(
  (select count(*) from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'app', 'api') and att.attacl is not null),
  0::bigint,
  'no column-level grant exists in public, app, api (a column grant would bypass the table-level SELECT-only rule)'
);

select ok(not has_schema_privilege('anon', 'app', 'USAGE'), 'anon has no USAGE on schema app');
select ok(not has_schema_privilege('anon', 'api', 'USAGE'), 'anon has no USAGE on schema api');
select ok(has_schema_privilege('authenticated', 'app', 'USAGE'), 'authenticated has USAGE on schema app (RLS policies call app.has_permission)');
select ok(has_schema_privilege('authenticated', 'api', 'USAGE'), 'authenticated has USAGE on schema api (wrappers live there)');
select ok(not has_schema_privilege('anon', 'legacy_v0', 'USAGE'), 'anon has no USAGE on schema legacy_v0');
select ok(not has_schema_privilege('authenticated', 'legacy_v0', 'USAGE'), 'authenticated has no USAGE on schema legacy_v0');

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'api', 'public')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and has_function_privilege('anon', p.oid, 'EXECUTE')),
  0::bigint,
  'anon (and PUBLIC through it) can execute no function in app, api, public'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0::bigint,
  'authenticated can execute no function in public'
);

select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and not has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0::bigint,
  'authenticated can execute every api wrapper'
);

select is(
  (select count(*) from grants_expected_functions e join pg_proc p on p.proname = e.function_name join pg_namespace n on n.oid = p.pronamespace and n.nspname = e.schema_name
   where e.is_granted and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  (select count(*) from grants_expected_functions e where e.is_granted),
  'authenticated can execute the 5 intended app functions: employee_id, actor, has_permission, is_active_employee, can_read_file'
);

select is(
  (select count(*) from grants_expected_functions e join pg_proc p on p.proname = e.function_name join pg_namespace n on n.oid = p.pronamespace and n.nspname = e.schema_name
   where not e.is_granted and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  0::bigint,
  'authenticated can execute none of the 22 internal app helpers (now, touch_updated_at, require_workspace, require_permission, effective_permissions, employee_has_permission, wire helpers, manila_*, username_email, auth_user_*)'
);

select is(
  (select count(*) from grants_expected_functions e where not exists (
     select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname = e.function_name and n.nspname = e.schema_name)),
  0::bigint,
  'every app function named in the grant matrix exists'
);

select is(
  pg_temp.definer_count(),
  0::bigint,
  'no SECURITY DEFINER function exists in the exposed schemas public and api'
);

select is(
  pg_temp.non_invoker_view_count(),
  0::bigint,
  'every view in app, public, api has security_invoker on'
);

create view public.grants_probe_view as select 1 as x;

select is(
  pg_temp.non_invoker_view_count(),
  1::bigint,
  'view check detects a view created without security_invoker (probe: 1 bad view -> 1)'
);

alter view public.grants_probe_view set (security_invoker = true);

select is(
  pg_temp.non_invoker_view_count(),
  0::bigint,
  'view check passes once the probe view has security_invoker on'
);

create function public.grants_probe_definer()
returns integer
language sql
security definer
set search_path = ''
as $$ select 1 $$;

select is(
  pg_temp.definer_count(),
  1::bigint,
  'definer check detects a SECURITY DEFINER function created in public (probe: 1 function -> 1)'
);

create table public.grants_probe_table (id integer);

select is(
  pg_temp.no_rls_table_count(),
  1::bigint,
  'RLS check detects a public table created without row level security (probe: 1 table -> 1)'
);

select is(
  (select count(*) from pg_class c, aclexplode(c.relacl) a where c.oid = 'public.grants_probe_table'::regclass and a.grantee in (0, 'anon'::regrole, 'authenticated'::regrole)),
  0::bigint,
  'a new public table grants nothing to anon, authenticated or PUBLIC (default privileges are revoked)'
);

select ok(
  not has_table_privilege('anon', 'public.grants_probe_table', 'SELECT') and not has_table_privilege('authenticated', 'public.grants_probe_table', 'SELECT'),
  'a new public table is not readable by anon or authenticated until a migration grants it'
);

select ok(
  not has_function_privilege('anon', 'public.grants_probe_definer()', 'EXECUTE') and not has_function_privilege('authenticated', 'public.grants_probe_definer()', 'EXECUTE'),
  'a new public function is not executable by anon or authenticated (default execute is revoked)'
);

select * from finish();
rollback;

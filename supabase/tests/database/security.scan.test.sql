begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

create temp view api_gates as
select
  wrapper.proname::text as fn,
  coalesce(bool_or(strpos(target.prosrc, 'app.require_permission(') > 0), false) as has_permission_gate,
  coalesce(bool_or(strpos(target.prosrc, 'app.require_workspace(') > 0), false) as has_workspace_gate
from pg_catalog.pg_proc wrapper
left join pg_catalog.pg_proc target
  on target.pronamespace = 'app'::regnamespace
  and target.proname = (regexp_match(wrapper.prosrc, 'app\.([a-z0-9_]+)\('))[1]
where wrapper.pronamespace = 'api'::regnamespace
group by wrapper.proname;

select is(
  array(
    select n.nspname || '.' || p.proname
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('app', 'api', 'public')
      and p.prosrc ~ 'app\.require_role|app\.has_role|active_role|employee_roles|actor\.roles|x-active-role'
    order by 1
  ),
  '{}'::text[],
  'no app, api or public function reads require_role, has_role, active_role, employee_roles, actor.roles or x-active-role (final pass: needs 20261211150600)'
);

select is(
  array(
    select p.schemaname || '.' || p.tablename || '.' || p.policyname
    from pg_catalog.pg_policies p
    where coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') ~ 'has_role|require_role|employee_roles'
    order by 1
  ),
  '{}'::text[],
  'no RLS policy reads has_role, require_role or employee_roles (final pass: employee_roles_select goes with the table in 20261211150600)'
);

select is(
  array(select g.fn from api_gates g where not g.has_permission_gate and not g.has_workspace_gate order by g.fn),
  array[
    'create_attachment', 'create_file', 'delete_attachment', 'get_loan_schedule', 'get_me', 'get_me_summary',
    'get_my_payslip', 'list_attachments', 'list_container_types', 'list_products', 'request_loan'
  ],
  'every api wrapper''s app target calls app.require_permission, except push_ops, get_offline_functions and the 11 self-service endpoints'
);

select is(
  array(select g.fn from api_gates g where g.has_workspace_gate order by g.fn),
  array['get_offline_functions', 'push_ops'],
  'push_ops and get_offline_functions are gated by app.require_workspace (any workspace)'
);

select is(
  array(
    select distinct gate_code.code
    from (
      select p.prosrc as source
      from pg_catalog.pg_proc p
      where p.pronamespace in ('app'::regnamespace, 'api'::regnamespace, 'public'::regnamespace)
      union all
      select coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')
      from pg_catalog.pg_policies p
    ) as body
    cross join lateral regexp_matches(body.source, '(?:require_permission|has_permission)\(([^)]*)\)', 'g') as gate_call
    cross join lateral regexp_matches(gate_call[1], '''([^'']*)''', 'g') as quoted
    cross join lateral (select quoted[1] as code) as gate_code
    where not exists (select 1 from public.permissions x where x.code = gate_code.code)
    order by 1
  ),
  '{}'::text[],
  'every quoted code in a require_permission / has_permission call (functions and policies) is a catalog permission'
);

select hasnt_function('app', 'require_role', 'app.require_role is dropped (final pass: needs 20261211150600)');

select hasnt_function('app', 'has_role', 'app.has_role is dropped (final pass: needs 20261211150600)');

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

create temp table oo_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into oo_ids (label) values (did.label) on conflict do nothing;
  select i.id from oo_ids i where i.label = did.label;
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
  perform pg_temp.as_employee(pg_temp.did(persona), workspace);

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_build_object('error', error_message::jsonb ->> 'code', 'status', (error_detail::jsonb ->> 'status')::int)
        else jsonb_build_object('error', error_state, 'message', error_message)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.push(ops jsonb, persona text, workspace text)
returns jsonb
language sql
as $$
  select pg_temp.rpc(push.persona, push.workspace, format('select api.push_ops(%L)', jsonb_build_object('ops', push.ops)))
$$;

create function pg_temp.rpc_op(label text, fn text, args jsonb, occurred_at text default '2026-12-01T02:00:00.000Z', workspace text default 'owner')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'opId', pg_temp.did(rpc_op.label),
    'occurredAt', rpc_op.occurred_at,
    'kind', 'rpc.call',
    'payload', jsonb_build_object('fn', rpc_op.fn, 'args', rpc_op.args, 'workspace', rpc_op.workspace)
  )
$$;

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

create temp table oo_people (label text primary key, role public.role not null, username text not null);

insert into oo_people (label, role, username)
select p.label, p.role::public.role, 'Offline_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('boss', 'owner'), ('till', 'cashier'), ('both', 'owner')) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from oo_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select pg_temp.did(p.label), p.username, date '2025-01-05', initcap(p.label), 'Offline', pg_temp.builtin_role_id(p.role)
from oo_people p;

select pg_temp.give_roles(pg_temp.did('both'), variadic '{owner,cashier}'::public.role[]);

create temp table oo_names (label text primary key, name text not null);

insert into oo_names (label, name)
values ('first', 'Offline Supplier ' || substr(md5(random()::text), 1, 10)), ('second', 'Offline Supplier ' || substr(md5(random()::text), 1, 10));

create function pg_temp.name_of(label text)
returns text
language sql
stable
as $$
  select n.name from oo_names n where n.label = name_of.label
$$;

grant select on oo_ids, oo_names to authenticated;
grant execute on function pg_temp.did(text), pg_temp.name_of(text) to authenticated;

-- manifest

select is(
  pg_temp.rpc('till', 'cashier', 'select api.get_offline_functions()') -> 'reads' ? 'list_expenses',
  true,
  'get_offline_functions: list_expenses is a read'
);

select is(
  pg_temp.rpc('till', 'cashier', 'select api.get_offline_functions()') -> 'writes' ? 'create_expense',
  true,
  'get_offline_functions: create_expense is a write'
);

select is(
  pg_temp.rpc('till', 'cashier', 'select api.get_offline_functions()') -> 'writes' ? 'push_ops',
  false,
  'get_offline_functions: push_ops is never queued'
);

select is(
  pg_temp.rpc('till', 'cashier', 'select api.get_offline_functions()') -> 'writes' ? 'quote_walk_in_sale',
  false,
  'get_offline_functions: a volatile quote_ function is not a write'
);

select is(
  pg_temp.rpc('till', 'owner', 'select api.get_offline_functions()'),
  '{"error": "auth.role_not_held", "status": 403}'::jsonb,
  'get_offline_functions: a role the employee does not hold -> 403 auth.role_not_held'
);

-- push gate

select is(
  pg_temp.push('[]', 'boss', 'owner'),
  '{"results": []}'::jsonb,
  'push_ops: any role may push an empty batch'
);

select is(
  pg_temp.push(
    jsonb_build_array(jsonb_build_object('opId', pg_temp.did('rider_op'), 'occurredAt', '2026-12-01T02:00:00.000Z', 'kind', 'trip.end', 'payload', jsonb_build_object('tripId', gen_random_uuid()))),
    'boss',
    'owner'
  ),
  '{"error": "auth.role_forbidden", "status": 403}'::jsonb,
  'push_ops: rider kinds still need the rider role'
);

select is(
  pg_temp.push(jsonb_build_array(jsonb_build_object('opId', pg_temp.did('bad'), 'occurredAt', '2026-12-01T02:00:00.000Z', 'kind', 'rpc.call', 'payload', '{"fn": 1, "args": {}}'::jsonb)), 'boss', 'owner'),
  '{"error": "validation", "status": 400}'::jsonb,
  'push_ops: rpc.call without a function name -> 400 validation'
);

-- applied

select is(
  pg_temp.push(jsonb_build_array(pg_temp.rpc_op('create', 'create_supplier', jsonb_build_object('body', jsonb_build_object('name', pg_temp.name_of('first'))))), 'boss', 'owner'),
  jsonb_build_object('results', jsonb_build_array(jsonb_build_object('opId', pg_temp.did('create'), 'status', 'applied'))),
  'rpc.call create_supplier -> applied'
);

select is(
  (select app.iso(s.created_at) from public.suppliers s where s.name = pg_temp.name_of('first')),
  '2026-12-01T02:00:00.000Z',
  'rpc.call records the change at the time it happened offline'
);

select is(
  (select o.status::text || ':' || o.kind || ':' || o.employee_id::text from public.client_ops o where o.id = pg_temp.did('create')),
  'applied:rpc.call:' || pg_temp.did('boss'),
  'rpc.call claims its op id in client_ops'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.rpc_op('create', 'create_supplier', jsonb_build_object('body', jsonb_build_object('name', pg_temp.name_of('first'))))), 'boss', 'owner'),
  jsonb_build_object('results', jsonb_build_array(jsonb_build_object('opId', pg_temp.did('create'), 'status', 'applied'))),
  'a retried op id returns the stored outcome'
);

select is(
  (select count(*) from public.suppliers s where s.name = pg_temp.name_of('first')),
  1::bigint,
  'a retried op id is applied once'
);

select is(
  pg_temp.push(
    jsonb_build_array(pg_temp.rpc_op(
      'update',
      'update_supplier',
      jsonb_build_object('id', (select s.id from public.suppliers s where s.name = pg_temp.name_of('first')), 'body', jsonb_build_object('terms', 'Net 15'))
    )),
    'boss',
    'owner'
  ) #>> '{results,0,status}',
  'applied',
  'rpc.call passes a uuid argument and a jsonb argument by name'
);

select is(
  (select s.terms from public.suppliers s where s.name = pg_temp.name_of('first')),
  'Net 15',
  'the update reached the row'
);

select is(
  pg_temp.push(
    jsonb_build_array(pg_temp.rpc_op('as_owner', 'create_supplier', jsonb_build_object('body', jsonb_build_object('name', pg_temp.name_of('second'))), workspace => 'owner')),
    'both',
    'cashier'
  ) #>> '{results,0,status}',
  'applied',
  'rpc.call runs as the role the change was made in, not the role pushing it'
);

-- conflicts

select is(
  (pg_temp.push(jsonb_build_array(pg_temp.rpc_op('dup', 'create_supplier', jsonb_build_object('body', jsonb_build_object('name', pg_temp.name_of('first'))))), 'boss', 'owner')
    -> 'results' -> 0) - 'conflictId',
  jsonb_build_object('opId', pg_temp.did('dup'), 'status', 'conflict', 'codes', '["supplier.duplicate_name"]'::jsonb, 'message', 'A supplier with this name already exists.'),
  'a rejected rpc.call -> conflict with the backend code and message'
);

select is(
  (select s.op_kind || ':' || s.status::text || ':' || coalesce(s.ref_id::text, 'no ref') from public.sync_conflicts s where s.client_op_id = pg_temp.did('dup')),
  'rpc.call:pending:no ref',
  'the rejected change is written to sync_conflicts for the owner, with nothing recorded'
);

select is(
  (select v.summary from app.sync_conflict_v v join public.sync_conflicts s on s.id = v.conflict_id where s.client_op_id = pg_temp.did('dup')),
  'Create supplier: A supplier with this name already exists.',
  'the owner sees what was tried and why it was rejected'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.rpc_op('dup', 'create_supplier', jsonb_build_object('body', jsonb_build_object('name', pg_temp.name_of('first'))))), 'boss', 'owner')
    #>> '{results,0,message}',
  'A supplier with this name already exists.',
  'a retried rejected op id returns the stored conflict and its message'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.rpc_op('forbidden', 'create_supplier', jsonb_build_object('body', jsonb_build_object('name', 'x')), workspace => 'cashier')), 'till', 'cashier')
    #> '{results,0,codes}',
  '["auth.role_forbidden"]'::jsonb,
  'a change the role may not make -> conflict auth.role_forbidden'
);

select is(
  pg_temp.push(jsonb_build_array(pg_temp.rpc_op('unknown', 'push_ops', jsonb_build_object('body', '{}'::jsonb))), 'boss', 'owner')
    #> '{results,0,codes}',
  '["validation"]'::jsonb,
  'a function outside the offline write list -> conflict validation, never called'
);

select * from finish();
rollback;

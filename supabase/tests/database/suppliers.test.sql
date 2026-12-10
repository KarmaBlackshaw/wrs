begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

create function pg_temp.sup_error(statement text)
returns text
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;

  return null;
exception when others then
  get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;

  if error_state <> 'PGRST' then
    return 'sqlstate:' || error_state;
  end if;

  return (error_detail::jsonb ->> 'status') || ':' || (error_message::jsonb ->> 'code') || ':' || coalesce((error_message::jsonb ->> 'details')::jsonb::text, '');
end;
$$;

create temp table sup_fx (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into sup_fx (label) values ('owner'), ('cashier'), ('ghost');

create function pg_temp.fx(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from sup_fx f where f.label = fixture_label
$$;

grant select on sup_fx to authenticated, anon;
grant execute on function pg_temp.fx(text), pg_temp.sup_error(text) to authenticated, anon;

create function pg_temp.own_names(items jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_agg(i.value ->> 'name' order by i.ordinality)
  from jsonb_array_elements(items) with ordinality as i
  where i.value ->> 'name' in ('Aqua Parts', 'Bravo Caps', 'Zed Plastics')
$$;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.label from sup_fx f where f.label in ('owner', 'cashier') loop
    perform app.auth_user_create(fixture.id, 'Sup_' || fixture.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select f.id, 'sup_' || f.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', initcap(f.label), 'Tester'
from sup_fx f
where f.label in ('owner', 'cashier');

insert into public.employee_roles (employee_id, role)
values (pg_temp.fx('owner'), 'owner'), (pg_temp.fx('cashier'), 'cashier');

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');

select is(pg_temp.sup_error($$select api.list_suppliers('{}')$$), '403:auth.role_forbidden:', 'cashier cannot list suppliers');
select is(pg_temp.sup_error($$select api.list_supplier_options()$$), '403:auth.role_forbidden:', 'cashier cannot list supplier options');
select is(pg_temp.sup_error($$select api.create_supplier('{"name": "Nope"}')$$), '403:auth.role_forbidden:', 'cashier cannot create a supplier');
select is((select count(*) from public.suppliers), 0::bigint, 'cashier sees no supplier rows through RLS');

select pg_temp.as_anon();

select is(pg_temp.sup_error($$select api.list_suppliers('{}')$$), 'sqlstate:42501', 'anon cannot call supplier functions');

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');
set local role postgres;

create temp table sup_created as
select api.create_supplier('{"name": "  Aqua Parts  ", "contactName": "Ana", "phone": "0917", "email": "ana@aqua.test", "terms": "Net 30"}'::jsonb) as supplier;

select is(
  (select jsonb_build_object('name', c.supplier ->> 'name', 'contactName', c.supplier ->> 'contactName', 'phone', c.supplier ->> 'phone', 'email', c.supplier ->> 'email', 'terms', c.supplier ->> 'terms', 'active', c.supplier -> 'active') from sup_created c),
  '{"name": "Aqua Parts", "contactName": "Ana", "phone": "0917", "email": "ana@aqua.test", "terms": "Net 30", "active": true}'::jsonb,
  'create trims the name, keeps contact, phone, email and terms, and starts active'
);

select is((select c.supplier::text ~ '\+00:00' from sup_created c), false, 'supplier timestamps carry no +00:00 offset');

select is(pg_temp.sup_error($$select api.create_supplier('{"name": "aqua parts"}')$$), '409:supplier.duplicate_name:{"field": "name"}', 'duplicate name is rejected case-insensitively');
select is(pg_temp.sup_error($$select api.create_supplier('{"name": "   "}')$$), '400:validation:{"field": "name"}', 'blank name is rejected');
select is(pg_temp.sup_error($$select api.create_supplier('{"name": "Bad", "email": "nope"}')$$), '400:validation:{"field": "email"}', 'malformed email is rejected');
select is(pg_temp.sup_error($$select api.create_supplier('{"name": "Bad", "active": "yes"}')$$), '400:validation:{"field": "active"}', 'non-boolean active is rejected');

select api.create_supplier('{"name": "Zed Plastics", "active": false}'::jsonb);
select api.create_supplier('{"name": "Bravo Caps", "contactName": "Zoe"}'::jsonb);

select is(
  pg_temp.own_names(api.list_suppliers('{}') -> 'items'),
  '["Aqua Parts", "Bravo Caps"]'::jsonb,
  'list hides inactive suppliers by default, sorted by name'
);

select is(
  pg_temp.own_names(api.list_suppliers('{"includeInactive": "yes"}') -> 'items'),
  '["Aqua Parts", "Bravo Caps", "Zed Plastics"]'::jsonb,
  'includeInactive=yes lists everyone'
);

select is((api.list_suppliers('{"q": "zoe"}') -> 'total'), '1'::jsonb, 'search matches the contact name');
select is(pg_temp.sup_error($$select api.list_suppliers('{"includeInactive": "maybe"}')$$), '400:validation:{"field": "includeInactive"}', 'list rejects an unknown includeInactive value');

select is(
  pg_temp.own_names(api.list_supplier_options()),
  '["Aqua Parts", "Bravo Caps"]'::jsonb,
  'options list active suppliers only'
);

select is(
  (select api.update_supplier((select (c.supplier ->> 'id')::uuid from sup_created c), '{"terms": null, "active": false}'::jsonb) -> 'terms'),
  'null'::jsonb,
  'update clears a field set to null and leaves the others alone'
);

select is(
  (select s.name || ':' || s.active from public.suppliers s where s.id = (select (c.supplier ->> 'id')::uuid from sup_created c)),
  'Aqua Parts:false',
  'update keeps untouched fields and applies active'
);

select is(pg_temp.sup_error(format($$select api.update_supplier(%L, '{"name": "bravo caps"}')$$, (select (c.supplier ->> 'id')::uuid from sup_created c))), '409:supplier.duplicate_name:{"field": "name"}', 'rename onto an existing name is rejected');
select is(pg_temp.sup_error(format($$select api.update_supplier(%L, '{}')$$, pg_temp.fx('ghost'))), '404:not_found:{"id": "' || pg_temp.fx('ghost') || '"}', 'unknown supplier -> 404');

select * from finish();
rollback;

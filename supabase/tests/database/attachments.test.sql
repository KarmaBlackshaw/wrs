begin;
create extension if not exists pgtap with schema extensions;

select plan(66);

create temp table att_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.aid(label text)
returns uuid
language sql
as $$
  insert into att_ids (label) values (aid.label) on conflict do nothing;
  select i.id from att_ids i where i.label = aid.label;
$$;

create temp table att_out (
  label text primary key,
  body jsonb
);

create function pg_temp.out(label text)
returns jsonb
language sql
stable
as $$
  select o.body from att_out o where o.label = out.label
$$;

create function pg_temp.try(statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
  error_state text;
  error_message text;
  error_detail text;
begin
  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then
          jsonb_build_object(
            'error', error_message::jsonb ->> 'code',
            'status', (error_detail::jsonb ->> 'status')::int
          )
        else jsonb_build_object('error', error_state)
      end;
  end;

  return result;
end;
$$;

grant execute on function pg_temp.try(text) to anon, authenticated;

create function pg_temp.rpc(persona text, active_role text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  else
    perform pg_temp.as_employee(pg_temp.aid(persona), active_role);
  end if;

  result := pg_temp.try(statement);

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.add(persona text, active_role text, record_type text, record_id uuid, file_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    add.persona,
    add.active_role,
    format('select api.create_attachment(%L::jsonb)', jsonb_build_object('recordType', add.record_type, 'recordId', add.record_id, 'fileId', add.file_id))
  )
$$;

create function pg_temp.list(persona text, active_role text, record_type text, record_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.rpc(
    list.persona,
    list.active_role,
    format('select api.list_attachments(%L::jsonb)', jsonb_build_object('recordType', list.record_type, 'recordId', list.record_id))
  )
$$;

create function pg_temp.remove(persona text, active_role text, attachment_id uuid)
returns jsonb
language sql
as $$
  select pg_temp.rpc(remove.persona, remove.active_role, format('select api.delete_attachment(%L::uuid)', remove.attachment_id))
$$;

create function pg_temp.access(persona text, active_role text, record_type text, record_id uuid)
returns text
language plpgsql
as $$
declare
  result text;
begin
  perform pg_temp.as_employee(pg_temp.aid(access.persona), access.active_role);
  result := app.attachment_record_access(access.record_type, access.record_id);
  perform pg_temp.as_postgres();
  return result;
end;
$$;

create function pg_temp.visible(persona text, active_role text, statement text)
returns bigint
language plpgsql
as $$
declare
  result bigint;
begin
  perform pg_temp.as_employee(pg_temp.aid(visible.persona), visible.active_role);
  execute visible.statement into result;
  perform pg_temp.as_postgres();
  return result;
end;
$$;

grant select on att_ids, att_out to authenticated, anon;
grant execute on function pg_temp.aid(text), pg_temp.out(text) to authenticated, anon;

do $$
declare
  persona text;
begin
  foreach persona in array array['owner', 'cashier', 'cashier2', 'rider', 'rider2', 'inactive'] loop
    perform app.auth_user_create(pg_temp.aid(persona), 'Att_' || persona || '_' || substr(md5(random()::text), 1, 8), 'pass-' || persona);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select i.id, 'att_' || i.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', initcap(i.label), 'Tester', i.label <> 'inactive'
from att_ids i;

insert into public.employee_roles (employee_id, role)
select pg_temp.aid(held.label), held.role::public.role
from (values ('owner', 'owner'), ('cashier', 'cashier'), ('cashier2', 'cashier'), ('rider', 'rider'), ('rider2', 'rider'), ('inactive', 'owner')) as held (label, role);

insert into public.customers (id, first_name, last_name, phone, address)
values (pg_temp.aid('customer'), 'Att', 'Customer', 'att' || substr(md5(random()::text), 1, 10), 'Somewhere');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.aid('drawer'), pg_temp.aid('cashier'), now(), 100);

insert into public.trips (id, rider_id, created_by, loaded_at)
values (pg_temp.aid('trip'), pg_temp.aid('rider'), pg_temp.aid('cashier'), now());

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type)
values (pg_temp.aid('delivery'), pg_temp.aid('trip'), pg_temp.aid('customer'), 100, 'cash');

insert into public.payments (id, customer_id, amount, collected_by, source)
values (pg_temp.aid('payment'), pg_temp.aid('customer'), 50, pg_temp.aid('cashier'), 'drawer');

insert into public.expense_categories (id, name)
values (pg_temp.aid('category'), 'Att ' || substr(md5(random()::text), 1, 10));

insert into public.expenses (id, category_id, amount, date, paid_by, source)
values (pg_temp.aid('expense'), pg_temp.aid('category'), 20, date '2026-01-06', pg_temp.aid('rider'), 'owner');

insert into public.consumables (id, name, unit, kind)
values (pg_temp.aid('consumable'), 'Att filter', 'pc', 'maintenance');

insert into public.loans (id, employee_id, type, principal)
values (pg_temp.aid('loan'), pg_temp.aid('rider'), 'advance', 500);

insert into public.suppliers (id, name)
values (pg_temp.aid('supplier'), 'Att supplier ' || substr(md5(random()::text), 1, 10));

insert into public.purchase_orders (id, supplier_id, created_by)
values (pg_temp.aid('purchase_order'), pg_temp.aid('supplier'), pg_temp.aid('owner'));

insert into public.files (id, original_name, mime, size, uploaded_by)
values
  (pg_temp.aid('file_cashier'), 'receipt.jpg', 'image/jpeg', 1200, pg_temp.aid('cashier')),
  (pg_temp.aid('file_cashier_two'), 'slip.pdf', 'application/pdf', 3400, pg_temp.aid('cashier')),
  (pg_temp.aid('file_cashier2'), 'other.png', 'image/png', 900, pg_temp.aid('cashier2')),
  (pg_temp.aid('file_owner'), 'owner.webp', 'image/webp', 800, pg_temp.aid('owner')),
  (pg_temp.aid('file_unattached'), 'loose.png', 'image/png', 700, pg_temp.aid('cashier'));

insert into storage.objects (bucket_id, name, owner_id)
select 'files', f.id::text, f.uploaded_by::text
from public.files f
where f.id in (select i.id from att_ids i where i.label like 'file\_%');

select is(
  (select count(*) from public.attachment_record_types),
  13::bigint,
  'registry holds the 13 attachable record types'
);

select is(
  (select count(*) from public.attachment_record_types t where app.attachment_record_access(t.record_type, gen_random_uuid()) = 'none'),
  13::bigint,
  'every registry row compiles its lookup and returns none for an unknown record (postgres, no roles)'
);

select is(pg_temp.access('owner', 'owner', 'customer', pg_temp.aid('customer')), 'edit', 'owner edits on a customer');
select is(pg_temp.access('owner', 'owner', 'delivery', pg_temp.aid('delivery')), 'edit', 'owner edits on a delivery');
select is(pg_temp.access('owner', 'owner', 'payment', pg_temp.aid('payment')), 'edit', 'owner edits on a payment');
select is(pg_temp.access('owner', 'owner', 'expense', pg_temp.aid('expense')), 'edit', 'owner edits on an expense');
select is(pg_temp.access('owner', 'owner', 'consumable', pg_temp.aid('consumable')), 'edit', 'owner edits on a consumable');
select is(pg_temp.access('owner', 'owner', 'trip', pg_temp.aid('trip')), 'edit', 'owner edits on a trip');
select is(pg_temp.access('owner', 'owner', 'drawer_session', pg_temp.aid('drawer')), 'edit', 'owner edits on a drawer session');
select is(pg_temp.access('owner', 'owner', 'loan', pg_temp.aid('loan')), 'edit', 'owner edits on a loan');
select is(pg_temp.access('owner', 'owner', 'employee', pg_temp.aid('rider')), 'edit', 'owner edits on an employee');
select is(pg_temp.access('owner', 'owner', 'purchase_order', pg_temp.aid('purchase_order')), 'edit', 'owner edits on a purchase order');
select is(pg_temp.access('owner', 'owner', 'supplier', pg_temp.aid('supplier')), 'edit', 'owner edits on a supplier');
select is(pg_temp.access('cashier', 'cashier', 'customer', pg_temp.aid('customer')), 'edit', 'cashier edits on a customer');
select is(pg_temp.access('cashier', 'cashier', 'expense', pg_temp.aid('expense')), 'none', 'cashier has no access to an expense paid by someone else');
select is(pg_temp.access('cashier', 'cashier', 'loan', pg_temp.aid('loan')), 'none', 'cashier has no access to a loan');
select is(pg_temp.access('cashier', 'cashier', 'purchase_order', pg_temp.aid('purchase_order')), 'none', 'cashier has no access to a purchase order');
select is(pg_temp.access('rider', 'rider', 'supplier', pg_temp.aid('supplier')), 'none', 'rider has no access to a supplier');
select is(pg_temp.access('cashier', 'cashier', 'drawer_session', pg_temp.aid('drawer')), 'edit', 'cashier edits on own drawer session');
select is(pg_temp.access('cashier2', 'cashier', 'drawer_session', pg_temp.aid('drawer')), 'none', 'another cashier has no access to the drawer session');
select is(pg_temp.access('rider', 'rider', 'customer', pg_temp.aid('customer')), 'view', 'rider views a customer');
select is(pg_temp.access('rider', 'rider', 'trip', pg_temp.aid('trip')), 'edit', 'rider edits on own trip');
select is(pg_temp.access('rider2', 'rider', 'trip', pg_temp.aid('trip')), 'none', 'another rider has no access to the trip');
select is(pg_temp.access('rider', 'rider', 'expense', pg_temp.aid('expense')), 'edit', 'rider edits on an expense they paid');
select is(pg_temp.access('rider', 'rider', 'loan', pg_temp.aid('loan')), 'view', 'rider views own loan');
select is(pg_temp.access('rider2', 'rider', 'loan', pg_temp.aid('loan')), 'none', 'another rider has no access to the loan');
select is(pg_temp.access('inactive', 'owner', 'customer', pg_temp.aid('customer')), 'none', 'inactive owner has no access');

select is(
  pg_temp.add('cashier', 'cashier', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_cashier')) - 'id' - 'createdAt' - 'recordId' - 'fileId' - 'createdBy',
  '{"recordType":"customer","originalName":"receipt.jpg","mime":"image/jpeg","size":1200,"createdByName":"Cashier Tester","canRemove":true}'::jsonb,
  'cashier attaches own file to a customer and gets the wire shape'
);

insert into att_out (label, body)
select 'first', pg_temp.list('cashier', 'cashier', 'customer', pg_temp.aid('customer'));

select is(
  (select jsonb_build_object('count', jsonb_array_length(pg_temp.out('first') -> 'items'), 'canAdd', pg_temp.out('first') -> 'canAdd', 'canRemove', pg_temp.out('first') #> '{items,0,canRemove}')),
  '{"count":1,"canAdd":true,"canRemove":true}'::jsonb,
  'creator lists one attachment with canAdd and canRemove'
);

select is(
  pg_temp.add('cashier', 'cashier', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_cashier')),
  '{"error":"conflict","status":409}'::jsonb,
  'the same file on the same record again is a 409 conflict'
);

select is(
  pg_temp.add('cashier', 'cashier', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_cashier2')),
  '{"error":"reference.not_found","status":422}'::jsonb,
  'a file uploaded by someone else is a 422 reference.not_found'
);

select is(
  pg_temp.add('cashier', 'cashier', 'customer', pg_temp.aid('customer'), gen_random_uuid()),
  '{"error":"reference.not_found","status":422}'::jsonb,
  'an unknown file id is a 422 reference.not_found'
);

select is(
  pg_temp.add('rider', 'rider', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_cashier')),
  '{"error":"auth.role_forbidden","status":403}'::jsonb,
  'view-only rider adding to a customer is 403'
);

select is(
  pg_temp.add('cashier', 'cashier', 'expense', pg_temp.aid('expense'), pg_temp.aid('file_cashier_two')),
  '{"error":"not_found","status":404}'::jsonb,
  'cashier adding to an expense they cannot see is 404'
);

select is(
  pg_temp.add('cashier', 'cashier', 'customer', gen_random_uuid(), pg_temp.aid('file_cashier_two')),
  '{"error":"not_found","status":404}'::jsonb,
  'an unknown record is 404'
);

select is(
  pg_temp.add('cashier', 'cashier', 'invoice', pg_temp.aid('customer'), pg_temp.aid('file_cashier_two')),
  '{"error":"validation","status":400}'::jsonb,
  'an unregistered record type is 400 validation'
);

select is(
  pg_temp.add('cashier', 'cashier', 'customer', pg_temp.aid('customer'), null),
  '{"error":"validation","status":400}'::jsonb,
  'a missing file id is 400 validation'
);

select is(
  pg_temp.rpc('cashier', 'cashier', $$select api.list_attachments('{"recordType":"customer","recordId":"nope"}'::jsonb)$$),
  '{"error":"validation","status":400}'::jsonb,
  'a malformed record id is 400 validation'
);

select is(
  pg_temp.add('inactive', 'owner', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_owner')) ->> 'error',
  'unauthorized',
  'inactive employee is rejected by the actor check'
);

select is(
  pg_temp.add('anon', null, 'customer', pg_temp.aid('customer'), pg_temp.aid('file_owner')),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute create_attachment'
);

select is(
  pg_temp.add('owner', 'owner', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_owner')) ->> 'canRemove',
  'true',
  'owner attaches an own file to the same customer'
);

insert into att_out (label, body)
select 'rider', pg_temp.list('rider', 'rider', 'customer', pg_temp.aid('customer'));

select is(
  (select jsonb_build_object('count', jsonb_array_length(pg_temp.out('rider') -> 'items'), 'canAdd', pg_temp.out('rider') -> 'canAdd', 'canRemove', pg_temp.out('rider') #> '{items,0,canRemove}')),
  '{"count":2,"canAdd":false,"canRemove":false}'::jsonb,
  'rider lists both attachments, cannot add and cannot remove'
);

insert into att_out (label, body)
select 'cashier2', pg_temp.list('cashier2', 'cashier', 'customer', pg_temp.aid('customer'));

select is(
  (select jsonb_agg(item ->> 'canRemove' order by item ->> 'originalName') from jsonb_array_elements(pg_temp.out('cashier2') -> 'items') item),
  '["false","false"]'::jsonb,
  'another cashier can add but removes neither a colleague''s nor the owner''s attachment'
);

insert into att_out (label, body)
select 'owner', pg_temp.list('owner', 'owner', 'customer', pg_temp.aid('customer'));

select is(
  (select jsonb_agg(item ->> 'canRemove') from jsonb_array_elements(pg_temp.out('owner') -> 'items') item),
  '["true","true"]'::jsonb,
  'owner may remove every attachment'
);

select is(
  pg_temp.list('cashier', 'cashier', 'expense', pg_temp.aid('expense')),
  '{"error":"not_found","status":404}'::jsonb,
  'listing a record the role cannot see is 404'
);

select is(
  pg_temp.list('rider2', 'rider', 'loan', pg_temp.aid('loan')),
  '{"error":"not_found","status":404}'::jsonb,
  'another rider listing a loan is 404'
);

select is(
  pg_temp.list('rider', 'rider', 'loan', pg_temp.aid('loan')),
  '{"items":[],"canAdd":false}'::jsonb,
  'rider lists own loan: empty and read-only'
);

select is(
  pg_temp.visible('rider', 'rider', 'select count(*) from public.attachments'),
  2::bigint,
  'rider reads both customer attachment rows through RLS'
);

select is(
  pg_temp.visible('rider2', 'rider', 'select count(*) from public.attachments'),
  2::bigint,
  'any rider sees customer attachments because riders may view customers'
);

select is(
  pg_temp.visible('rider2', 'rider', format('select count(*) from storage.objects where bucket_id = ''files'' and name = %L', pg_temp.aid('file_cashier'))),
  1::bigint,
  'a rider who can see the attachment reads its storage object'
);

select is(
  pg_temp.visible('rider2', 'rider', format('select count(*) from storage.objects where bucket_id = ''files'' and name = %L', pg_temp.aid('file_unattached'))),
  0::bigint,
  'a storage object with no attachment stays hidden from a rider'
);

select is(
  pg_temp.visible('cashier2', 'cashier', format('select count(*) from storage.objects where bucket_id = ''files'' and name = %L', pg_temp.aid('file_owner'))),
  1::bigint,
  'a cashier reads the owner''s attached file on a customer they can see'
);

select is(
  pg_temp.rpc('anon', null, 'select count(*)::int::text::jsonb from public.attachments'),
  '{"error":"42501"}'::jsonb,
  'anon cannot select attachments'
);

select is(
  pg_temp.remove('cashier2', 'cashier', (select (item ->> 'id')::uuid from jsonb_array_elements(pg_temp.out('first') -> 'items') item limit 1)),
  '{"error":"auth.role_forbidden","status":403}'::jsonb,
  'a cashier who did not attach it cannot remove it (403)'
);

select is(
  pg_temp.remove('rider', 'rider', (select (item ->> 'id')::uuid from jsonb_array_elements(pg_temp.out('first') -> 'items') item limit 1)),
  '{"error":"auth.role_forbidden","status":403}'::jsonb,
  'view-only rider cannot remove (403)'
);

select is(
  pg_temp.remove('cashier', 'cashier', gen_random_uuid()),
  '{"error":"not_found","status":404}'::jsonb,
  'removing an unknown attachment is 404'
);

select is(
  pg_temp.remove('cashier', 'cashier', (select (item ->> 'id')::uuid from jsonb_array_elements(pg_temp.out('first') -> 'items') item limit 1)) ->> 'recordType',
  'customer',
  'the creator removes their own attachment'
);

select is(
  pg_temp.remove('cashier', 'cashier', (select (item ->> 'id')::uuid from jsonb_array_elements(pg_temp.out('first') -> 'items') item limit 1)),
  '{"error":"not_found","status":404}'::jsonb,
  'removing it twice is 404'
);

select is(
  (select jsonb_build_object('deleted', a.deleted_at is not null, 'by', a.deleted_by = pg_temp.aid('cashier')) from public.attachments a where a.id = (select (item ->> 'id')::uuid from jsonb_array_elements(pg_temp.out('first') -> 'items') item limit 1)),
  '{"deleted":true,"by":true}'::jsonb,
  'removal is a soft delete that records who removed it'
);

select is(
  jsonb_array_length(pg_temp.list('cashier', 'cashier', 'customer', pg_temp.aid('customer')) -> 'items'),
  1,
  'the removed attachment no longer lists'
);

select is(
  pg_temp.visible('rider', 'rider', 'select count(*) from public.attachments'),
  1::bigint,
  'the removed attachment row is hidden from non-owners'
);

select is(
  pg_temp.visible('owner', 'owner', 'select count(*) from public.attachments'),
  2::bigint,
  'owner still reads the removed attachment row for audit'
);

select is(
  pg_temp.add('cashier', 'cashier', 'customer', pg_temp.aid('customer'), pg_temp.aid('file_cashier')) ->> 'recordType',
  'customer',
  'the same file attaches again after removal'
);

select is(
  pg_temp.remove('owner', 'owner', (select (item ->> 'id')::uuid from jsonb_array_elements(pg_temp.out('owner') -> 'items') item where item ->> 'originalName' = 'owner.webp')) ->> 'originalName',
  'owner.webp',
  'owner removes an attachment created by another employee'
);

select is(
  pg_temp.add('cashier', 'cashier', 'drawer_session', pg_temp.aid('drawer'), pg_temp.aid('file_cashier_two')) ->> 'recordType',
  'drawer_session',
  'a cashier attaches to their own drawer session'
);

select is(
  pg_temp.add('cashier2', 'cashier', 'drawer_session', pg_temp.aid('drawer'), pg_temp.aid('file_cashier2')),
  '{"error":"not_found","status":404}'::jsonb,
  'another cashier gets 404 on that drawer session'
);

select * from finish();
rollback;

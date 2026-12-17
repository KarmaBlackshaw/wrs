begin;
create extension if not exists pgtap with schema extensions;

select plan(46);

create function pg_temp.error_code(statement text)
returns text
language plpgsql
as $$
declare
  error_state text;
  error_message text;
begin
  execute statement;

  return null;
exception when others then
  get stacked diagnostics error_state = returned_sqlstate, error_message = message_text;

  if error_state <> 'PGRST' then
    return error_state;
  end if;

  return error_message::jsonb ->> 'code';
end;
$$;

create temp table receipt_fx (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into receipt_fx (label)
values ('owner'), ('cashier'), ('photo_a'), ('photo_b'), ('photo_c'), ('photo_pdf'), ('ghost');

create temp table receipt_run as
select 'rx' || substr(md5(random()::text), 1, 8) as token;

create function pg_temp.nm(base text)
returns text
language sql
stable
as $$
  select base || ' ' || r.token from receipt_run r
$$;

create function pg_temp.q(filters jsonb)
returns jsonb
language sql
stable
as $$
  select filters || jsonb_build_object('q', r.token) from receipt_run r
$$;

create function pg_temp.fx(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from receipt_fx f where f.label = fixture_label
$$;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.label from receipt_fx f where f.label in ('owner', 'cashier') loop
    perform app.auth_user_create(fixture.id, 'Receipt_' || fixture.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select f.id, 'receipt_' || f.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', initcap(f.label), 'Tester'
from receipt_fx f
where f.label in ('owner', 'cashier');

insert into public.employee_roles (employee_id, role)
values (pg_temp.fx('owner'), 'owner'), (pg_temp.fx('cashier'), 'cashier');

insert into public.files (id, original_name, mime, size, uploaded_by)
values
  (pg_temp.fx('photo_a'), 'a.jpg', 'image/jpeg', 1000, pg_temp.fx('owner')),
  (pg_temp.fx('photo_b'), 'b.jpg', 'image/jpeg', 1000, pg_temp.fx('owner')),
  (pg_temp.fx('photo_c'), 'c.png', 'image/png', 1000, pg_temp.fx('owner')),
  (pg_temp.fx('photo_pdf'), 'd.pdf', 'application/pdf', 1000, pg_temp.fx('owner'));

create temp table receipt_ids (label text primary key, id uuid not null);
grant all on receipt_ids, receipt_fx, receipt_run to authenticated, anon;
grant execute on function pg_temp.error_code(text), pg_temp.fx(text), pg_temp.nm(text), pg_temp.q(jsonb) to authenticated, anon;

select pg_temp.as_employee(pg_temp.fx('cashier'), 'cashier');

select is(
  pg_temp.error_code($$select api.list_receipts('{}'::jsonb)$$),
  'auth.role_forbidden',
  'a cashier cannot list receipts'
);

select is(
  pg_temp.error_code($$select api.create_receipt_tag('{"name":"x"}'::jsonb)$$),
  'auth.role_forbidden',
  'a cashier cannot create tags'
);

select is((select count(*)::int from public.receipts), 0, 'a cashier reads no receipt rows');

select is(
  pg_temp.error_code(format($q$select api.authorize_receipt_scan(jsonb_build_object('fileId', %L))$q$, pg_temp.fx('photo_a'))),
  'auth.role_forbidden',
  'a cashier cannot scan receipts'
);

select pg_temp.as_anon();

select is(
  pg_temp.error_code($$select api.list_receipt_options()$$),
  '42501',
  'anon cannot call the receipt api'
);

select pg_temp.as_employee(pg_temp.fx('owner'), 'owner');

insert into receipt_ids (label, id)
select 'biz', (api.create_receipt_business(jsonb_build_object('name', '  ' || pg_temp.nm('Refill Co') || '  ')) ->> 'id')::uuid;

select is(
  (select b.name::text from public.receipt_businesses b where b.id = (select id from receipt_ids where label = 'biz')),
  pg_temp.nm('Refill Co'),
  'business names are trimmed'
);

select is(
  pg_temp.error_code(format($q$select api.create_receipt_business(jsonb_build_object('name', %L))$q$, lower(pg_temp.nm('Refill Co')))),
  '23505',
  'business names are unique ignoring case'
);

select is(
  pg_temp.error_code($$select api.create_receipt_business('{"name":"   "}'::jsonb)$$),
  'validation',
  'blank business names are rejected'
);

insert into receipt_ids (label, id)
select 'meals', (api.create_receipt_category(jsonb_build_object('name', pg_temp.nm('Meals'))) ->> 'id')::uuid;

insert into receipt_ids (label, id)
select 'lunch', (api.create_receipt_category(jsonb_build_object('name', pg_temp.nm('Lunch'), 'parentId', (select id from receipt_ids where label = 'meals'))) ->> 'id')::uuid;

insert into receipt_ids (label, id)
select 'fuel', (api.create_receipt_category(jsonb_build_object('name', pg_temp.nm('Fuel'))) ->> 'id')::uuid;

select is(
  pg_temp.error_code(format($q$select api.create_receipt_category('{"name":"Deep","parentId":"%s"}'::jsonb)$q$, (select id from receipt_ids where label = 'lunch'))),
  'reference.not_found',
  'subcategories cannot have subcategories'
);

select is(
  pg_temp.error_code(format($q$select api.create_receipt_category(jsonb_build_object('name', %L))$q$, lower(pg_temp.nm('Meals')))),
  '23505',
  'top level category names are unique'
);

select is(
  (select count(*)::int from public.receipt_categories where name = pg_temp.nm('Lunch') and parent_id = (select id from receipt_ids where label = 'meals')),
  1,
  'a subcategory is stored under its parent'
);

insert into receipt_ids (label, id)
select 'tag_a', (api.create_receipt_tag(jsonb_build_object('name', pg_temp.nm('Reimbursable'))) ->> 'id')::uuid;

insert into receipt_ids (label, id)
select 'tag_b', (api.create_receipt_tag(jsonb_build_object('name', pg_temp.nm('Review'))) ->> 'id')::uuid;

select is(
  pg_temp.error_code(format($q$select api.create_receipt_tag(jsonb_build_object('name', %L))$q$, upper(pg_temp.nm('Review')))),
  '23505',
  'tag names are unique ignoring case'
);

insert into receipt_ids (label, id)
select 'r1', (
  api.create_receipt(jsonb_build_object(
    'fileId', pg_temp.fx('photo_a'),
    'businessId', (select id from receipt_ids where label = 'biz'),
    'categoryId', (select id from receipt_ids where label = 'lunch'),
    'merchant', pg_temp.nm('Jollibee'),
    'date', '2026-03-10',
    'total', 45050,
    'tax', 4827,
    'note', 'Team lunch',
    'tagIds', jsonb_build_array((select id from receipt_ids where label = 'tag_a'), (select id from receipt_ids where label = 'tag_b'))
  )) ->> 'id'
)::uuid;

insert into receipt_ids (label, id)
select 'r2', (
  api.create_receipt(jsonb_build_object(
    'fileId', pg_temp.fx('photo_b'),
    'categoryId', (select id from receipt_ids where label = 'fuel'),
    'merchant', pg_temp.nm('Petron'),
    'date', '2026-03-12',
    'total', 200000
  )) ->> 'id'
)::uuid;

insert into receipt_ids (label, id)
select 'r3', (
  api.create_receipt(jsonb_build_object(
    'fileId', pg_temp.fx('photo_c'),
    'businessId', (select id from receipt_ids where label = 'biz'),
    'merchant', pg_temp.nm('Hardware Depot'),
    'date', '2026-04-02',
    'total', 120000,
    'tagIds', jsonb_build_array((select id from receipt_ids where label = 'tag_a'))
  )) ->> 'id'
)::uuid;

select is(
  api.get_receipt((select id from receipt_ids where label = 'r1')) ->> 'categoryLabel',
  pg_temp.nm('Meals') || ' › ' || pg_temp.nm('Lunch'),
  'a receipt reports its category path'
);

select is(
  jsonb_array_length(api.get_receipt((select id from receipt_ids where label = 'r1')) -> 'tags'),
  2,
  'a receipt carries its tags'
);

select is(
  (api.get_receipt((select id from receipt_ids where label = 'r2')) ->> 'tax')::int,
  0,
  'tax defaults to zero'
);

select is(
  api.get_receipt((select id from receipt_ids where label = 'r2')) -> 'businessId',
  'null'::jsonb,
  'a receipt without a business is personal'
);

select is(
  pg_temp.error_code(format($q$select api.create_receipt('{"fileId":"%s","merchant":"X","date":"2026-03-10","total":100}'::jsonb)$q$, pg_temp.fx('photo_a'))),
  '23505',
  'a photo can back only one receipt'
);

select is(
  pg_temp.error_code(format($q$select api.create_receipt('{"fileId":"%s","merchant":"X","date":"2026-03-10","total":100}'::jsonb)$q$, pg_temp.fx('photo_pdf'))),
  'file.type_not_allowed',
  'a pdf cannot back a receipt'
);

select is(
  pg_temp.error_code(format($q$select api.create_receipt('{"fileId":"%s","merchant":"X","date":"2026-03-10","total":100}'::jsonb)$q$, pg_temp.fx('ghost'))),
  'reference.not_found',
  'an unknown photo is rejected'
);

select is(
  pg_temp.error_code(format($q$select api.create_receipt('{"fileId":"%s","merchant":"X","date":"2999-01-01","total":100}'::jsonb)$q$, pg_temp.fx('photo_a'))),
  'validation',
  'future dates are rejected'
);

select is(
  api.authorize_receipt_scan(jsonb_build_object('fileId', pg_temp.fx('photo_b'))),
  jsonb_build_object('fileId', pg_temp.fx('photo_b'), 'mime', 'image/jpeg'),
  'an owner may scan an image file'
);

select is(
  pg_temp.error_code(format($q$select api.authorize_receipt_scan(jsonb_build_object('fileId', %L))$q$, pg_temp.fx('photo_pdf'))),
  'file.type_not_allowed',
  'a pdf cannot be scanned'
);

select is(
  pg_temp.error_code(format($q$select api.authorize_receipt_scan(jsonb_build_object('fileId', %L))$q$, pg_temp.fx('ghost'))),
  'not_found',
  'an unknown file cannot be scanned'
);

select is(
  (api.list_receipts(pg_temp.q('{}')) -> 'totals' ->> 'total')::int,
  365050,
  'list totals sum every match'
);

select is(
  (select jsonb_agg(i ->> 'merchant') from jsonb_array_elements(api.list_receipts(pg_temp.q('{}')) -> 'items') i),
  jsonb_build_array(pg_temp.nm('Hardware Depot'), pg_temp.nm('Petron'), pg_temp.nm('Jollibee')),
  'receipts are listed newest first'
);

select is(
  (api.list_receipts(pg_temp.q('{"scope":"personal"}')) ->> 'total')::int,
  1,
  'the personal filter keeps only receipts without a business'
);

select is(
  (api.list_receipts(pg_temp.q('{"scope":"business"}')) ->> 'total')::int,
  2,
  'the business filter keeps receipts with a business'
);

select is(
  (api.list_receipts(pg_temp.q('{"from":"2026-03-11","to":"2026-03-31"}')) ->> 'total')::int,
  1,
  'the date range is inclusive'
);

select is(
  (api.list_receipts(pg_temp.q(jsonb_build_object('categoryId', (select id from receipt_ids where label = 'meals')))) ->> 'total')::int,
  1,
  'filtering by a category includes its subcategories'
);

select is(
  (api.list_receipts(pg_temp.q(jsonb_build_object('tagId', (select id from receipt_ids where label = 'tag_a')))) ->> 'total')::int,
  2,
  'the tag filter keeps tagged receipts'
);

select is(
  pg_temp.error_code($$select api.list_receipts('{"from":"2026-05-01","to":"2026-04-01"}'::jsonb)$$),
  'validation',
  'an inverted date range is rejected'
);

select is(
  (api.get_receipt_report(pg_temp.q('{"scope":"business"}')) -> 'totals' ->> 'count')::int,
  2,
  'the report counts the filtered receipts'
);

select is(
  (select jsonb_agg(i ->> 'merchant') from jsonb_array_elements(api.get_receipt_report(pg_temp.q('{}')) -> 'items') i),
  jsonb_build_array(pg_temp.nm('Jollibee'), pg_temp.nm('Petron'), pg_temp.nm('Hardware Depot')),
  'the report lists receipts oldest first'
);

select is(
  (select jsonb_agg(b ->> 'label' order by b ->> 'label') from jsonb_array_elements(api.get_receipt_report(pg_temp.q('{}')) -> 'byBusiness') b),
  jsonb_build_array('Personal', pg_temp.nm('Refill Co')),
  'the report groups personal receipts apart from businesses'
);

select is(
  (api.update_receipt(
    (select id from receipt_ids where label = 'r2'),
    jsonb_build_object('categoryId', null, 'note', 'fill up', 'tagIds', jsonb_build_array((select id from receipt_ids where label = 'tag_b')))
  ) ->> 'categoryLabel') is null,
  true,
  'an update can clear the category'
);

select is(
  (select r.note || ':' || (select count(*) from public.receipt_tag_links l where l.receipt_id = r.id)
   from public.receipts r where r.id = (select id from receipt_ids where label = 'r2')),
  'fill up:1',
  'an update sets the note and replaces the tags'
);

select is(
  (select r.merchant::text from public.receipts r where r.id = (select id from receipt_ids where label = 'r2')),
  pg_temp.nm('Petron'),
  'an update leaves unnamed fields alone'
);

select is(
  pg_temp.error_code(format($q$select api.update_receipt('%s', '{"tax":999999999}'::jsonb)$q$, (select id from receipt_ids where label = 'r2'))),
  'validation',
  'tax cannot exceed the total'
);

select is(
  pg_temp.error_code(format($q$select api.delete_receipt_business('%s')$q$, (select id from receipt_ids where label = 'biz'))),
  'receipt.business_in_use',
  'a business with receipts cannot be deleted'
);

select api.delete_receipt_category((select id from receipt_ids where label = 'meals'));

select is(
  (select r.category_id from public.receipts r where r.id = (select id from receipt_ids where label = 'r1')),
  null::uuid,
  'deleting a category uncategorises its receipts'
);

select api.delete_receipt_tag((select id from receipt_ids where label = 'tag_a'));

select is(
  api.delete_receipt((select id from receipt_ids where label = 'r3')),
  jsonb_build_object('fileId', pg_temp.fx('photo_c')),
  'deleting a receipt returns its photo file id for storage removal'
);

select is(
  (select count(*)::int from public.files f where f.id = pg_temp.fx('photo_c')),
  0,
  'deleting a receipt removes its file record'
);

select ok(
  app.is_unregistered_file(pg_temp.fx('photo_c')::text),
  'the deleted photo object is unregistered, so the owner may remove it from storage'
);

select ok(
  not app.is_unregistered_file(pg_temp.fx('photo_a')::text),
  'a photo still on a receipt stays registered and protected'
);

select is(
  pg_temp.error_code(format($q$select api.delete_receipt('%s')$q$, (select id from receipt_ids where label = 'r3'))),
  'not_found',
  'deleting a missing receipt is a 404'
);

select is(
  (select count(*)::int from public.receipt_tag_links l where l.receipt_id in (select id from receipt_ids where label in ('r1', 'r2', 'r3'))),
  2,
  'deleting a tag and a receipt removes their links'
);

select * from finish();
rollback;

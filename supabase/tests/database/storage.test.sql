begin;
create extension if not exists pgtap with schema extensions;

select plan(32);

create temp table storage_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into storage_fixtures (label, username)
select fixture.label, 'Storage_' || fixture.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('owner'), ('uploader'), ('other'), ('inactive')) as fixture (label);

create temp table storage_objects_fixtures (
  label text primary key,
  name text not null default gen_random_uuid()::text
);

insert into storage_objects_fixtures (label)
values ('uploaded'), ('foreign'), ('orphan');

create function pg_temp.fixture_id(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from storage_fixtures f where f.label = fixture_label
$$;

create function pg_temp.object_name(fixture_label text)
returns text
language sql
stable
as $$
  select o.name from storage_objects_fixtures o where o.label = fixture_label
$$;

create function pg_temp.visible_count()
returns bigint
language sql
stable
as $$
  select count(*) from storage.objects o join storage_objects_fixtures f on f.name = o.name where o.bucket_id = 'files'
$$;

create function pg_temp.visible_named(object_name text)
returns bigint
language sql
stable
as $$
  select count(*) from storage.objects o where o.bucket_id = 'files' and o.name = object_name
$$;

create function pg_temp.update_count(object_name text)
returns bigint
language plpgsql
as $$
declare
  touched bigint;
begin
  update storage.objects set metadata = '{"touched":true}'::jsonb where bucket_id = 'files' and name = object_name;
  get diagnostics touched = row_count;
  return touched;
end;
$$;

create function pg_temp.delete_count(object_name text)
returns bigint
language plpgsql
as $$
declare
  removed bigint;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'files' and name = object_name;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

grant select on storage_fixtures, storage_objects_fixtures to authenticated, anon;
grant execute on function pg_temp.fixture_id(text), pg_temp.object_name(text), pg_temp.visible_count(), pg_temp.visible_named(text), pg_temp.update_count(text), pg_temp.delete_count(text) to authenticated, anon;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.username, f.label from storage_fixtures f loop
    perform app.auth_user_create(fixture.id, fixture.username, 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active, role_id)
select f.id, f.username, date '2026-01-05', initcap(f.label), 'Tester', f.label <> 'inactive', pg_temp.builtin_role_id(held.role::public.role)
from storage_fixtures f
join (values ('owner', 'owner'), ('uploader', 'cashier'), ('other', 'cashier'), ('inactive', 'owner')) as held (label, role) on held.label = f.label;

insert into storage.objects (bucket_id, name, owner_id)
values
  ('files', pg_temp.object_name('uploaded'), pg_temp.fixture_id('uploader')::text),
  ('files', pg_temp.object_name('foreign'), pg_temp.fixture_id('other')::text),
  ('files', pg_temp.object_name('orphan'), null);

insert into public.files (id, original_name, mime, size, uploaded_by)
values
  (pg_temp.object_name('uploaded')::uuid, 'uploaded.png', 'image/png', 1, pg_temp.fixture_id('uploader')),
  (pg_temp.object_name('foreign')::uuid, 'foreign.png', 'image/png', 1, pg_temp.fixture_id('other'));

insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id)
values (gen_random_uuid(), 'Bacteriological', date '2026-01-05', 'Passed', date '2026-02-05', pg_temp.fixture_id('owner'), pg_temp.object_name('uploaded')::uuid);

insert into public.loans (id, employee_id, type, principal, authorization_file_id)
values (gen_random_uuid(), pg_temp.fixture_id('other'), 'advance', 1000, pg_temp.object_name('foreign')::uuid);

select is(
  (select jsonb_build_object('id', b.id, 'name', b.name, 'public', b.public, 'size', b.file_size_limit) from storage.buckets b where b.id = 'files'),
  '{"id":"files","name":"files","public":false,"size":10485760}'::jsonb,
  'bucket files is private with a 10 MiB limit (10 * 1024 * 1024 = 10485760, api/src/routes/file.ts limit)'
);

select is(
  (select b.allowed_mime_types from storage.buckets b where b.id = 'files'),
  array['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'application/pdf'],
  'bucket files allows exactly the five mimes of contract/src/file.ts:4'
);

select is(
  (select string_agg(p.cmd, ',' order by p.cmd) from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects' and coalesce(p.qual, '') || coalesce(p.with_check, '') like '%bucket_id = ''files''%'),
  'DELETE,INSERT,SELECT,SELECT',
  'bucket files has one INSERT policy, two SELECT policies (files_select, files_attached_select) and one DELETE policy (files_unregistered_delete), no UPDATE policy'
);

select is(
  (select array_agg(distinct r order by r) from pg_policies p, unnest(p.roles) as r where p.schemaname = 'storage' and p.tablename = 'objects' and coalesce(p.qual, '') || coalesce(p.with_check, '') like '%bucket_id = ''files''%'),
  array['authenticated']::name[],
  'bucket files policies apply to authenticated only'
);

select pg_temp.as_employee(pg_temp.fixture_id('owner'), 'owner');

select is(pg_temp.visible_count(), 3::bigint, 'owner role sees all 3 fixture objects: uploaded (lab test file, inventory.view), foreign (loan authorization, payroll.view) and orphan (unregistered, receipts.manage) through app.can_read_file');

select pg_temp.as_employee(pg_temp.fixture_id('uploader'), 'cashier');

select is(pg_temp.visible_count(), 1::bigint, 'uploader sees exactly 1 of 3 fixture objects (owner_id = own uid)');
select is(pg_temp.visible_named(pg_temp.object_name('uploaded')), 1::bigint, 'uploader sees own object');
select is(pg_temp.visible_named(pg_temp.object_name('foreign')), 0::bigint, 'uploader does not see another employee''s object');
select is(pg_temp.visible_named(pg_temp.object_name('orphan')), 0::bigint, 'uploader does not see an object with no owner_id');

select pg_temp.as_employee(pg_temp.fixture_id('other'), 'cashier');

select is(pg_temp.visible_count(), 1::bigint, 'other cashier sees exactly 1 of 3 fixture objects');
select is(pg_temp.visible_named(pg_temp.object_name('uploaded')), 0::bigint, 'other cashier does not see the uploader''s object');
select is(pg_temp.visible_named(pg_temp.object_name('foreign')), 1::bigint, 'other cashier sees own object');

select pg_temp.as_employee(pg_temp.fixture_id('inactive'), 'owner');

select is(pg_temp.visible_count(), 0::bigint, 'inactive employee holding owner sees 0 fixture objects (can_read_file requires an active employee)');

select pg_temp.as_anon();

select is(pg_temp.visible_count(), 0::bigint, 'anon sees 0 fixture objects');

select pg_temp.as_employee(pg_temp.fixture_id('uploader'), 'cashier');

select lives_ok(
  format('insert into storage.objects (bucket_id, name, owner_id) values (''files'', %L, %L)', 'aaaaaaaa-1111-4222-8333-444444444444', pg_temp.fixture_id('uploader')::text),
  'active cashier inserts an object named with a lowercase uuid'
);

select is(pg_temp.visible_named('aaaaaaaa-1111-4222-8333-444444444444'), 1::bigint, 'uploader sees the object just inserted with owner_id = own uid');

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('files', 'receipt.png')$$,
  '42501',
  null,
  'name receipt.png is not a uuid -> insert denied'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('files', 'AAAAAAAA-1111-4222-8333-444444444444')$$,
  '42501',
  null,
  'uppercase uuid does not match the lowercase pattern -> insert denied'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('files', 'aaaaaaaa-1111-4222-8333-44444444444')$$,
  '42501',
  null,
  'uuid short by one character -> insert denied'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('files', 'aaaaaaaa-1111-4222-8333-444444444444/x')$$,
  '42501',
  null,
  'uuid followed by a path segment -> insert denied (anchored pattern)'
);

select is(pg_temp.update_count(pg_temp.object_name('uploaded')), 0::bigint, 'uploader updates 0 rows of own object (no UPDATE policy)');
select is(pg_temp.delete_count(pg_temp.object_name('uploaded')), 0::bigint, 'uploader deletes 0 rows of own object (DELETE is owner-only)');
select is(pg_temp.delete_count(pg_temp.object_name('orphan')), 0::bigint, 'cashier deletes 0 rows of an unregistered object (DELETE is owner-only)');

select pg_temp.as_employee(pg_temp.fixture_id('owner'), 'owner');

select is(pg_temp.update_count(pg_temp.object_name('uploaded')), 0::bigint, 'owner updates 0 rows (no UPDATE policy for any role)');
select is(pg_temp.delete_count(pg_temp.object_name('uploaded')), 0::bigint, 'owner deletes 0 rows of a registered object (files_unregistered_delete needs no public.files row)');
select is(pg_temp.delete_count(pg_temp.object_name('orphan')), 1::bigint, 'owner deletes an unregistered object (a removed receipt photo)');

select pg_temp.as_employee(pg_temp.fixture_id('inactive'), 'owner');

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('files', 'bbbbbbbb-1111-4222-8333-444444444444')$$,
  '42501',
  null,
  'inactive employee with a uuid name -> insert denied (is_active_employee false)'
);

select pg_temp.as_anon();

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('files', 'cccccccc-1111-4222-8333-444444444444')$$,
  '42501',
  null,
  'anon with a uuid name -> insert denied'
);

select pg_temp.as_postgres();

select is(
  (select count(*) from storage.objects o where o.bucket_id = 'files' and o.name = pg_temp.object_name('uploaded') and o.metadata is distinct from '{"touched":true}'::jsonb),
  1::bigint,
  'the uploaded object survived both update and delete attempts untouched'
);

select is(
  (select count(*) from storage.objects o where o.bucket_id = 'files' and o.name in ('bbbbbbbb-1111-4222-8333-444444444444', 'cccccccc-1111-4222-8333-444444444444')),
  0::bigint,
  'denied inserts left no rows behind'
);

select is(
  (select count(*) from storage.objects o where o.bucket_id = 'files' and o.name = 'aaaaaaaa-1111-4222-8333-444444444444'),
  1::bigint,
  'the allowed insert persisted inside the transaction'
);

select is(
  (select count(*) from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects' and p.policyname like 'address\_photos\_%'),
  0::bigint,
  'legacy address_photos policies are gone from storage.objects'
);

select * from finish();
rollback;

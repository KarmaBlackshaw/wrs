begin;
create extension if not exists pgtap with schema extensions;

select plan(42);

create temp table file_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  username text not null
);

insert into file_fixtures (label, username)
select f.label, 'Files_' || f.label || '_' || substr(md5(random()::text), 1, 8)
from (values ('uploader'), ('boss'), ('inactive'), ('stranger')) as f (label);

create temp table file_objects (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into file_objects (label)
select o.label
from (
  values
    ('main'), ('png'), ('jpeg'), ('webp'), ('heic'), ('pdf'), ('gif'), ('text'), ('nomime'), ('nosize'), ('badsize'),
    ('zero'), ('limit'), ('over'), ('long'), ('exact'), ('spaced'), ('liar'), ('other_bucket'), ('absent'),
    ('rider_role'), ('boss_role'), ('inactive_call'), ('fields')
) as o (label);

create function pg_temp.fid(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from file_fixtures f where f.label = fixture_label
$$;

create function pg_temp.oid(object_label text)
returns uuid
language sql
stable
as $$
  select o.id from file_objects o where o.label = object_label
$$;

create function pg_temp.error_of(statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;
  return jsonb_build_object('state', null::text);
exception
  when others then
    get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
    return case
      when error_state = 'PGRST' then jsonb_build_object(
        'state', error_state,
        'code', error_message::jsonb ->> 'code',
        'message', error_message::jsonb ->> 'message',
        'status', error_detail::jsonb -> 'status',
        'headers', error_detail::jsonb -> 'headers',
        'details', (error_message::jsonb ->> 'details')::jsonb
      )
      else jsonb_build_object('state', error_state)
    end;
end;
$$;

create function pg_temp.create_as(object_label text, original_name text)
returns jsonb
language sql
volatile
as $$
  select api.create_file(jsonb_build_object('id', pg_temp.oid(object_label), 'originalName', original_name))
$$;

grant select on file_fixtures, file_objects to authenticated, anon;
grant execute on function pg_temp.fid(text), pg_temp.oid(text), pg_temp.error_of(text), pg_temp.create_as(text, text) to authenticated, anon;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.username, f.label from file_fixtures f loop
    perform app.auth_user_create(fixture.id, fixture.username, 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select f.id, f.username, date '2026-01-05', initcap(f.label), 'Tester', f.label <> 'inactive'
from file_fixtures f;

insert into public.employee_roles (employee_id, role)
select pg_temp.fid(held.label), held.role::public.role
from (values ('uploader', 'cashier'), ('boss', 'owner'), ('inactive', 'cashier')) as held (label, role);

insert into storage.buckets (id, name) values ('files_decoy', 'files_decoy');

insert into storage.objects (bucket_id, name, owner_id, metadata)
select 'files', pg_temp.oid(o.label)::text, pg_temp.fid('stranger')::text, o.metadata
from (
  values
    ('main', '{"mimetype":"image/png","size":2048}'::jsonb),
    ('png', '{"mimetype":"image/png","size":1}'::jsonb),
    ('jpeg', '{"mimetype":"image/jpeg","size":1}'::jsonb),
    ('webp', '{"mimetype":"image/webp","size":1}'::jsonb),
    ('heic', '{"mimetype":"image/heic","size":1}'::jsonb),
    ('pdf', '{"mimetype":"application/pdf","size":1}'::jsonb),
    ('gif', '{"mimetype":"image/gif","size":1}'::jsonb),
    ('text', '{"mimetype":"text/plain","size":1}'::jsonb),
    ('nomime', '{"size":1}'::jsonb),
    ('nosize', '{"mimetype":"image/png"}'::jsonb),
    ('badsize', '{"mimetype":"image/png","size":"big"}'::jsonb),
    ('zero', '{"mimetype":"image/png","size":0}'::jsonb),
    ('limit', '{"mimetype":"application/pdf","size":10485760}'::jsonb),
    ('over', '{"mimetype":"application/pdf","size":10485761}'::jsonb),
    ('long', '{"mimetype":"image/png","size":5}'::jsonb),
    ('exact', '{"mimetype":"image/png","size":5}'::jsonb),
    ('spaced', '{"mimetype":"image/png","size":5}'::jsonb),
    ('liar', '{"mimetype":"image/jpeg","size":777}'::jsonb),
    ('rider_role', '{"mimetype":"image/png","size":3}'::jsonb),
    ('boss_role', '{"mimetype":"image/png","size":3}'::jsonb),
    ('inactive_call', '{"mimetype":"image/png","size":3}'::jsonb),
    ('fields', '{"mimetype":"image/png","size":9}'::jsonb)
) as o (label, metadata);

insert into storage.objects (bucket_id, name, owner_id, metadata)
values ('files_decoy', pg_temp.oid('other_bucket')::text, pg_temp.fid('stranger')::text, '{"mimetype":"image/png","size":1}'::jsonb);

select set_config('wrs.now', '2026-03-04T05:06:07.123Z', true);

select is(
  (select jsonb_agg(distinct p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'create_file'),
  '[true]'::jsonb,
  'app.create_file is security definer'
);

select is(
  (select jsonb_agg(distinct p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'api' and p.proname = 'create_file'),
  '[false]'::jsonb,
  'api.create_file is security invoker'
);

select is(
  (select jsonb_agg(distinct p.provolatile::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('app', 'api') and p.proname = 'create_file'),
  '["v"]'::jsonb,
  'app.create_file and api.create_file are volatile writes'
);

select is(
  (select jsonb_agg(distinct p.proconfig) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('app', 'api') and p.proname = 'create_file'),
  '[["search_path=\"\""]]'::jsonb,
  'both functions pin search_path to the empty string'
);

select is(
  (select jsonb_build_object(
    'appAnon', has_function_privilege('anon', 'app.create_file(jsonb)', 'execute'),
    'apiAnon', has_function_privilege('anon', 'api.create_file(jsonb)', 'execute'),
    'appAuth', has_function_privilege('authenticated', 'app.create_file(jsonb)', 'execute'),
    'apiAuth', has_function_privilege('authenticated', 'api.create_file(jsonb)', 'execute')
  )),
  '{"appAnon":false,"apiAnon":false,"appAuth":true,"apiAuth":true}'::jsonb,
  'execute is revoked from anon and granted to authenticated on both functions'
);

select pg_temp.as_anon();

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.png'))$$, pg_temp.oid('main'))),
  '{"state":"42501"}'::jsonb,
  'anon calling api.create_file -> 42501 permission denied (no execute grant)'
);

select pg_temp.as_employee(pg_temp.fid('inactive'), 'cashier');

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.png'))$$, pg_temp.oid('inactive_call'))),
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401,"headers":{},"details":null}'::jsonb,
  'inactive employee -> 401 unauthorized (routes/file.ts has no roles, plugins/auth.ts rejects inactive)'
);

select pg_temp.as_employee(pg_temp.fid('uploader'), 'cashier');

select is(
  pg_temp.create_as('main', 'receipt.png'),
  jsonb_build_object(
    'id', pg_temp.oid('main'),
    'originalName', 'receipt.png',
    'mime', 'image/png',
    'size', 2048,
    'uploadedBy', pg_temp.fid('uploader'),
    'uploadedByName', 'Uploader Tester',
    'createdAt', '2026-03-04T05:06:07.123Z'
  ),
  'cashier creates a file from the object row: mime image/png and size 2048 from metadata, uploadedBy = caller (not the object owner), createdAt = app.now() as ISO'
);

select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.create_as('png', 'x.png')) as k),
  array['createdAt', 'id', 'mime', 'originalName', 'size', 'uploadedBy', 'uploadedByName'],
  'returned TFile carries exactly the 7 keys of contract/src/file.ts fileSchema'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'again.png'))$$, pg_temp.oid('main'))),
  '{"state":"PGRST","code":"conflict","message":"This record already exists.","status":409,"headers":{},"details":null}'::jsonb,
  'second create_file with the same id -> 409 conflict (errors.ts ER_DUP_ENTRY fallback)'
);

select pg_temp.as_postgres();

select is(
  (select jsonb_build_object('name', f.original_name, 'mime', f.mime, 'size', f.size, 'by', f.uploaded_by)
   from public.files f where f.id = pg_temp.oid('main')),
  jsonb_build_object('name', 'receipt.png', 'mime', 'image/png', 'size', 2048, 'by', pg_temp.fid('uploader')),
  'the conflicting second call left the first row untouched'
);

select is(
  (select count(*) from public.files f where f.id = pg_temp.oid('main')),
  1::bigint,
  'exactly one public.files row exists for the id'
);

select pg_temp.as_employee(pg_temp.fid('uploader'), 'cashier');

select is(
  (select array_agg(pg_temp.create_as(m.label, m.label || '.bin') ->> 'mime' order by m.label)
   from (values ('jpeg'), ('heic'), ('pdf'), ('webp')) as m (label)),
  array['image/heic', 'image/jpeg', 'application/pdf', 'image/webp'],
  'heic, jpeg, pdf and webp objects are accepted in label order (png covered above): all five fileMimeSchema values pass'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.gif'))$$, pg_temp.oid('gif'))),
  '{"state":"PGRST","code":"file.type_not_allowed","message":"Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded.","status":422,"headers":{},"details":null}'::jsonb,
  'image/gif object -> 422 file.type_not_allowed with the domain/file.ts:43 message'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.txt'))$$, pg_temp.oid('text'))),
  '{"state":"PGRST","code":"file.type_not_allowed","message":"Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded.","status":422,"headers":{},"details":null}'::jsonb,
  'text/plain object -> 422 file.type_not_allowed'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a'))$$, pg_temp.oid('nomime'))),
  '{"state":"PGRST","code":"file.type_not_allowed","message":"Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded.","status":422,"headers":{},"details":null}'::jsonb,
  'object whose metadata has no mimetype -> 422 file.type_not_allowed'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.png'))$$, pg_temp.oid('nosize'))),
  '{"state":"PGRST","code":"not_found","message":"Not found.","status":404,"headers":{},"details":null}'::jsonb,
  'object whose metadata has no size is not a finished upload -> 404 not_found'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.png'))$$, pg_temp.oid('badsize'))),
  '{"state":"PGRST","code":"not_found","message":"Not found.","status":404,"headers":{},"details":null}'::jsonb,
  'object whose metadata size is not an integer -> 404 not_found'
);

select is(
  pg_temp.create_as('zero', 'empty.png') ->> 'size',
  '0',
  'size 0 is stored as 0 (files.size check size >= 0)'
);

select is(
  pg_temp.create_as('limit', 'big.pdf') ->> 'size',
  '10485760',
  'size 10 * 1024 * 1024 = 10485760 is accepted (limit is inclusive)'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'huge.pdf'))$$, pg_temp.oid('over'))),
  '{"state":"PGRST","code":"file.too_large","message":"The file is larger than 10 MB.","status":422,"headers":{},"details":null}'::jsonb,
  'size 10485761 = 10 MiB + 1 byte -> 422 file.too_large with the plugins/errors.ts message'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.png'))$$, pg_temp.oid('absent'))),
  '{"state":"PGRST","code":"not_found","message":"Not found.","status":404,"headers":{},"details":null}'::jsonb,
  'no storage object for the id -> 404 not_found'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 'a.png'))$$, pg_temp.oid('other_bucket'))),
  '{"state":"PGRST","code":"not_found","message":"Not found.","status":404,"headers":{},"details":null}'::jsonb,
  'an object with that name in another bucket does not count -> 404 not_found'
);

select is(
  length(pg_temp.create_as('long', repeat('a', 300)) ->> 'originalName'),
  255,
  'originalName of 300 characters is cut to 255 (domain/file.ts:48 slice(0, 255))'
);

select is(
  length(pg_temp.create_as('exact', repeat('b', 255)) ->> 'originalName'),
  255,
  'originalName of exactly 255 characters is kept whole'
);

select is(
  pg_temp.create_as('spaced', '  my file.png ') ->> 'originalName',
  '  my file.png ',
  'originalName is not trimmed (contract/src/file.ts has no .trim(), domain/file.ts only slices)'
);

select is(
  pg_temp.create_as('rider_role', 'r.png') ->> 'size',
  '3',
  'create_file works for a cashier acting under a header role it does not hold (no config.roles on POST /files)'
);

select pg_temp.as_employee(pg_temp.fid('boss'), 'owner');

select is(
  pg_temp.create_as('boss_role', 'o.png') ->> 'uploadedByName',
  'Boss Tester',
  'an owner can create a file too: uploadedByName = first and last name of the caller'
);

select is(
  api.create_file(jsonb_build_object('id', pg_temp.oid('liar'), 'originalName', 'liar.pdf', 'mime', 'application/pdf', 'size', 1, 'uploadedBy', pg_temp.fid('stranger'))) - 'id' - 'createdAt',
  jsonb_build_object('originalName', 'liar.pdf', 'mime', 'image/jpeg', 'size', 777, 'uploadedBy', pg_temp.fid('boss'), 'uploadedByName', 'Boss Tester'),
  'client-supplied mime, size and uploadedBy in the body are ignored: values come from the storage object (777 jpeg) and the caller'
);

select is(
  pg_temp.error_of($$select api.create_file('"text"'::jsonb)$$),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":null}'::jsonb,
  'body that is not an object -> 400 validation'
);

select is(
  pg_temp.error_of($$select api.create_file('{"originalName":"a.png"}'::jsonb)$$),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":{"field":"id"}}'::jsonb,
  'missing id -> 400 validation field id'
);

select is(
  pg_temp.error_of($$select api.create_file('{"id":"not-a-uuid","originalName":"a.png"}'::jsonb)$$),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":{"field":"id"}}'::jsonb,
  'id that is not a uuid -> 400 validation field id (z.uuid())'
);

select is(
  pg_temp.error_of($$select api.create_file('{"id":12,"originalName":"a.png"}'::jsonb)$$),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":{"field":"id"}}'::jsonb,
  'numeric id -> 400 validation field id'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L))$$, pg_temp.oid('fields'))),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":{"field":"originalName"}}'::jsonb,
  'missing originalName -> 400 validation field originalName'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', 5))$$, pg_temp.oid('fields'))),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":{"field":"originalName"}}'::jsonb,
  'numeric originalName -> 400 validation field originalName'
);

select is(
  pg_temp.error_of(format($$select api.create_file(jsonb_build_object('id', %L, 'originalName', null))$$, pg_temp.oid('fields'))),
  '{"state":"PGRST","code":"validation","message":"Some fields are invalid.","status":400,"headers":{},"details":{"field":"originalName"}}'::jsonb,
  'null originalName -> 400 validation field originalName'
);

select pg_temp.as_postgres();

select is(
  (select count(*) from public.files f where f.id = pg_temp.oid('fields')),
  0::bigint,
  'validation failures insert no public.files row'
);

select is(
  (select count(*) from public.files f where f.id in (pg_temp.oid('over'), pg_temp.oid('gif'), pg_temp.oid('text'), pg_temp.oid('nomime'), pg_temp.oid('nosize'))),
  0::bigint,
  'rejected objects (too large, bad mime, missing metadata) insert no public.files row'
);

select is(
  array[
    app.is_iso_date('2026-12-11'),
    app.is_iso_date('2024-02-29'),
    app.is_iso_date('2026-02-29'),
    app.is_iso_date('2026-13-01'),
    app.is_iso_date('2026-1-05'),
    app.is_iso_date('2026-01-05T00:00:00Z'),
    app.is_iso_date(' 2026-01-05'),
    app.is_iso_date('')
  ],
  array[true, true, false, false, false, false, false, false],
  'is_iso_date: YYYY-MM-DD calendar dates (leap day included) pass; impossible dates, unpadded parts, datetimes, padding and empty text fail'
);

select is(app.is_iso_date(null), null::boolean, 'is_iso_date(null) is null, the same as the inline regex-and-pg_input_is_valid check it replaces');

select ok(
  not has_function_privilege('anon', 'app.is_iso_date(text)', 'execute')
  and not has_function_privilege('authenticated', 'app.is_iso_date(text)', 'execute'),
  'is_iso_date is executable by neither anon nor authenticated'
);

select is(
  (select array[p.provolatile::text, array_to_string(p.proconfig, ',')] from pg_proc p where p.oid = 'app.is_iso_date(text)'::regprocedure),
  array['i', 'search_path=""'],
  'is_iso_date is immutable with an empty search_path'
);

select * from finish();
rollback;

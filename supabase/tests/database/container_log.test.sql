begin;
create extension if not exists pgtap with schema extensions;

select plan(128);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table cl_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into cl_ids (label) values (did.label) on conflict do nothing;
  select i.id from cl_ids i where i.label = did.label;
$$;

create temp table cl_results (
  label text primary key,
  body jsonb
);

create function pg_temp.keep(label text, body jsonb)
returns jsonb
language sql
as $$
  insert into cl_results (label, body) values (keep.label, keep.body)
  on conflict (label) do update set body = excluded.body;
  select keep.body;
$$;

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from cl_results r where r.label = res.label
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
  if persona = 'anon' then
    perform pg_temp.as_anon();
  else
    perform pg_temp.as_employee(pg_temp.did(persona), workspace);
  end if;

  begin
    execute statement into result;
  exception
    when others then
      get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;
      result := case
        when error_state = 'PGRST' then jsonb_strip_nulls(jsonb_build_object(
          'error', error_message::jsonb ->> 'code',
          'status', (error_detail::jsonb ->> 'status')::int,
          'message', error_message::jsonb ->> 'message',
          'details', (error_message::jsonb ->> 'details')::jsonb
        ))
        else jsonb_build_object('error', error_state)
      end;
  end;

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.call(fn text, arg jsonb, persona text, workspace text)
returns jsonb
language sql
as $$
  select pg_temp.rpc(call.persona, call.workspace, format('select api.%s(%L)', call.fn, call.arg))
$$;

create function pg_temp.err(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select pg_temp.err(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.page(items jsonb, total integer, page integer, page_size integer)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('items', page.items, 'total', page.total, 'page', page.page, 'pageSize', page.page_size)
$$;

create function pg_temp.holding(kind text, holder text, label text, container_type text, full_qty integer, empty_qty integer)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'locationKind', holding.kind,
    'locationId', case when holding.holder is null then null else to_jsonb(pg_temp.did(holding.holder)) end,
    'label', holding.label,
    'containerType', holding.container_type,
    'full', holding.full_qty,
    'empty', holding.empty_qty
  )
$$;

create function pg_temp.mv(label text, kind text, container_type text, qty integer, is_full boolean, from_kind text, to_kind text, holder text, at timestamptz)
returns void
language sql
as $$
  insert into public.container_movements (id, created_at, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, ref_type, ref_id, created_by)
  values (
    pg_temp.did(mv.label),
    mv.at,
    mv.kind::public.container_movement_type,
    mv.container_type,
    mv.qty,
    mv.is_full,
    mv.from_kind::public.container_location,
    mv.to_kind::public.container_location,
    case when 'rider' in (mv.from_kind, mv.to_kind) then pg_temp.did(mv.holder) end,
    case when 'customer' in (mv.from_kind, mv.to_kind) then pg_temp.did(mv.holder) end,
    'pgtap',
    pg_temp.did('ref_' || mv.label),
    pg_temp.did('boss')
  );
$$;

create function pg_temp.ids(page jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(i.value -> 'id' order by i.position), '[]'::jsonb)
  from jsonb_array_elements(ids.page -> 'items') with ordinality as i (value, position)
$$;

create function pg_temp.station()
returns jsonb
language sql
as $$
  select jsonb_agg(jsonb_build_array(h.container_type, h."full", h.empty) order by h.container_type)
  from app.station_holdings() h
$$;

create function pg_temp.count_rows(page jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_array(i.value ->> 'date', i.value ->> 'containerType', i.value -> 'full', i.value -> 'empty', i.value -> 'varianceFull', i.value -> 'varianceEmpty', i.value ->> 'countedByName')
      order by i.position
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(case when jsonb_typeof(count_rows.page) = 'array' then count_rows.page else count_rows.page -> 'items' end) with ordinality as i (value, position)
$$;

create temp table cl_people (
  label text primary key,
  roles public.role[] not null,
  username text not null
);

insert into cl_people (label, roles, username)
select p.label, p.roles::public.role[], 'Log_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('boss', '{owner}'),
  ('cash', '{cashier}'),
  ('multi', '{owner,cashier}'),
  ('rider1', '{rider}')
) as p (label, roles);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from cl_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester', pg_temp.role_id_for(variadic p.roles)
from cl_people p;

select pg_temp.give_roles(pg_temp.did(p.label), variadic p.roles)
from cl_people p
where cardinality(p.roles) > 1;

insert into public.customers (id, first_name, last_name, phone, address)
select pg_temp.did(c.label), c.first_name, 'Zeta', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address'
from (values
  ('adam', 'adam'),
  ('bea', 'Bea'),
  ('emile', 'émile'),
  ('zero', 'Zero')
) as c (label, first_name);

insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, ref_type, ref_id, created_by)
select gen_random_uuid(), 'lost', s.container_type, q.qty, q.is_full, 'station', 'external', 'pgtap', gen_random_uuid(), pg_temp.did('boss')
from app.station_holdings() s
cross join lateral (values (s."full", true), (s.empty, false)) as q (qty, is_full);

select pg_temp.mv('buy_rf', 'purchased', 'round', 10, true, 'external', 'station', null, '2000-01-05T02:00:00Z');
select pg_temp.mv('buy_re', 'purchased', 'round', 4, false, 'external', 'station', null, '2000-01-05T02:00:00Z');
select pg_temp.mv('buy_sf', 'purchased', 'slim', 3, true, 'external', 'station', null, '2000-01-04T16:00:00Z');
select pg_temp.mv('rider', 'to_rider', 'round', 5, true, 'station', 'rider', 'rider1', '2000-01-05T15:59:59.999Z');
select pg_temp.mv('adam', 'to_customer', 'round', 2, true, 'station', 'customer', 'adam', '2000-01-05T16:00:00Z');
select pg_temp.mv('bea', 'to_customer', 'round', 1, true, 'station', 'customer', 'bea', '2000-01-06T03:00:00Z');
select pg_temp.mv('emile', 'to_customer', 'slim', 1, true, 'station', 'customer', 'emile', '2000-01-06T03:00:00Z');
select pg_temp.mv('zero_out', 'to_customer', 'slim', 1, true, 'station', 'customer', 'zero', '2000-01-07T03:00:00Z');
select pg_temp.mv('zero_back', 'collected', 'slim', 1, true, 'customer', 'station', 'zero', '2000-01-08T03:00:00Z');
select pg_temp.mv('fill', 'filled', 'round', 2, true, 'station', 'station', null, '2000-01-09T03:00:00Z');
select pg_temp.mv('edge', 'purchased', 'slim', 1, false, 'external', 'station', null, '2000-01-10T15:59:59.999Z');
select pg_temp.mv('late', 'purchased', 'round', 100, true, 'external', 'station', null, '2000-01-10T16:00:00Z');


select is(
  pg_temp.station(),
  '[["round",104,2],["slim",2,1]]'::jsonb,
  'fixture: live station stock is zeroed, then round full 10 - 5 rider - 2 adam - 1 bea + 2 filled + 100 late = 104, round empty 4 - 2 filled = 2, slim full 3 - 1 emile - 1 zero + 1 back = 2, slim empty 1'
);

select is(
  pg_temp.rpc('anon', null, 'select api.list_holdings(''{}'')'),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.list_holdings'
);

select is(
  pg_temp.rpc('cash', 'cashier', 'select app.submit_counts(''{"counts":[]}'')'),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.submit_counts (the seed calls it as postgres)'
);

select is(
  pg_temp.rpc('boss', 'owner', 'select to_jsonb(app.location_label(''station'', null, null))'),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.location_label'
);

select is(
  pg_temp.rpc('boss', 'owner', 'select to_jsonb(count(*)) from app.container_movement_v'),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot read app.container_movement_v'
);

select is(
  pg_temp.call('list_holdings', '{}', 'rider1', 'rider'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'holdings: routes/container.ts allows owner and cashier, so an active rider gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"station"}', 'cash', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'holdings: a cashier sending x-workspace owner gets 403 auth.role_not_held'
);

select is(
  pg_temp.call('list_holdings', q.query::jsonb, 'cash', 'cashier'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can only view station holdings.'),
  format('holdings star branch: an active cashier with query %s is not asking for station, so 403', q.query)
)
from (values ('{}'), ('{"locationKind":"rider"}'), ('{"locationKind":""}'), ('{"locationKind":"external"}')) as q (query);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"bogus"}', 'cash', 'cashier'),
  pg_temp.invalid('locationKind'),
  'holdings: query validation runs before the star branch, so a bad locationKind from a cashier is 400'
);

select is(
  pg_temp.keep('cashier_station', pg_temp.call('list_holdings', '{"locationKind":"station"}', 'cash', 'cashier')),
  pg_temp.page(
    jsonb_build_array(pg_temp.holding('station', null, 'Station', 'round', 104, 2), pg_temp.holding('station', null, 'Station', 'slim', 2, 1)),
    2, 1, 25
  ),
  'holdings star branch: an active cashier asking for station sees the current station stock (round 104/2, slim 2/1), page 1 of size 25'
);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"customer","at":"2000-01-10"}', 'multi', 'cashier'),
  pg_temp.call('list_holdings', '{"locationKind":"customer","at":"2000-01-10"}', 'multi', 'owner'),
  'holdings star branch keys on the permission, not the workspace: owner+cashier acting as cashier sees the same customer holdings as acting as owner'
);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"customer","at":"2000-01-10"}', 'multi', 'owner'),
  pg_temp.page(
    jsonb_build_array(
      pg_temp.holding('customer', 'adam', 'adam Zeta', 'round', 2, 0),
      pg_temp.holding('customer', 'bea', 'Bea Zeta', 'round', 1, 0),
      pg_temp.holding('customer', 'emile', 'émile Zeta', 'slim', 1, 0)
    ),
    3, 1, 25
  ),
  'holdings: the same person acting as owner sees customers; zero (slim out 1, back 1 = 0/0) is dropped; labels sort accent- and case-insensitively (adam, Bea, émile)'
);

select is(
  pg_temp.keep('owner_default', pg_temp.call('list_holdings', '{"at":"2000-01-10"}', 'boss', 'owner')),
  pg_temp.page(
    jsonb_build_array(
      pg_temp.holding('customer', 'adam', 'adam Zeta', 'round', 2, 0),
      pg_temp.holding('customer', 'bea', 'Bea Zeta', 'round', 1, 0),
      pg_temp.holding('customer', 'emile', 'émile Zeta', 'slim', 1, 0),
      pg_temp.holding('rider', 'rider1', 'Rider1 Tester', 'round', 5, 0),
      pg_temp.holding('station', null, 'Station', 'round', 4, 2),
      pg_temp.holding('station', null, 'Station', 'slim', 2, 1)
    ),
    6, 1, 25
  ),
  'holdings as of 2000-01-10 (until 15:59:59.999Z): external hidden by default; station round 10 - 5 - 2 - 1 + 2 = 4 full, 4 - 2 = 2 empty; slim 2 full and 1 empty (edge row at the last millisecond counts); the late +100 is excluded; ordered customer, rider, station'
);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"station","at":"2000-01-09"}', 'boss', 'owner'),
  pg_temp.page(
    jsonb_build_array(pg_temp.holding('station', null, 'Station', 'round', 4, 2), pg_temp.holding('station', null, 'Station', 'slim', 2, 0)),
    2, 1, 25
  ),
  'holdings as of 2000-01-09: the slim empty bought at 2000-01-10T15:59:59.999Z is not yet held, so station slim is 2/0'
);

select is(
  pg_temp.call('list_holdings', '{"at":"2000-01-04"}', 'boss', 'owner'),
  pg_temp.page('[]', 0, 1, 25),
  'holdings as of 2000-01-04: the first fixture is at 2000-01-04T16:00Z = Manila 2000-01-05 00:00, so nothing is held yet'
);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"external","at":"2000-01-10"}', 'boss', 'owner'),
  pg_temp.page(
    jsonb_build_array(pg_temp.holding('external', null, 'External', 'round', -10, -4), pg_temp.holding('external', null, 'External', 'slim', -3, -1)),
    2, 1, 25
  ),
  'holdings: asking for external shows the purchase source as negative stock (round -10/-4, slim -3/-1) labelled External'
);

select is(
  pg_temp.call('list_holdings', '{"containerType":"slim","at":"2000-01-10"}', 'boss', 'owner'),
  pg_temp.page(
    jsonb_build_array(pg_temp.holding('customer', 'emile', 'émile Zeta', 'slim', 1, 0), pg_temp.holding('station', null, 'Station', 'slim', 2, 1)),
    2, 1, 25
  ),
  'holdings: containerType slim keeps only slim rows'
);

select is(
  pg_temp.call('list_holdings', '{"locationKind":"rider","at":"2000-01-10"}', 'boss', 'owner'),
  pg_temp.page(jsonb_build_array(pg_temp.holding('rider', 'rider1', 'Rider1 Tester', 'round', 5, 0)), 1, 1, 25),
  'holdings: locationKind rider shows the rider by full name'
);

select is(
  pg_temp.call('list_holdings', '{"at":"2000-01-10","page":2,"pageSize":4}', 'boss', 'owner'),
  pg_temp.page(
    jsonb_build_array(pg_temp.holding('station', null, 'Station', 'round', 4, 2), pg_temp.holding('station', null, 'Station', 'slim', 2, 1)),
    6, 2, 4
  ),
  'holdings paging: page 2 of size 4 holds rows 5-6 of 6'
);

select is(
  pg_temp.call('list_holdings', '{"at":"2000-01-10","page":"3","pageSize":"2"}', 'boss', 'owner'),
  pg_temp.page(
    jsonb_build_array(pg_temp.holding('station', null, 'Station', 'round', 4, 2), pg_temp.holding('station', null, 'Station', 'slim', 2, 1)),
    6, 3, 2
  ),
  'holdings paging: page and pageSize as strings are coerced; page 3 of size 2 holds rows 5-6'
);

select is(
  pg_temp.call('list_holdings', '{"at":"2000-01-10","page":4,"pageSize":2}', 'boss', 'owner'),
  pg_temp.page('[]', 6, 4, 2),
  'holdings paging: a page past the end is empty but keeps total 6'
);

select is(
  pg_temp.call('list_holdings', q.query, 'boss', 'owner'),
  pg_temp.invalid(q.field),
  format('holdings query %s fails holdingListQuerySchema with 400 field %s', q.query, q.field)
)
from (values
  ('{"page":0}'::jsonb, 'page'),
  ('{"pageSize":101}'::jsonb, 'pageSize'),
  (jsonb_build_object('q', repeat('q', 101)), 'q'),
  ('{"locationKind":"bogus"}'::jsonb, 'locationKind'),
  ('{"containerType":"big"}'::jsonb, 'containerType'),
  ('{"at":"2000-02-30"}'::jsonb, 'at'),
  ('{"at":"2000-1-05"}'::jsonb, 'at')
) as q (query, field);

select set_config('wrs.now', '2000-01-12T10:00:00Z', true);

select is(
  pg_temp.call('create_counts', '{"counts":[{"containerType":"round","full":1,"empty":0}]}', p.persona, p.workspace),
  p.expected,
  format('create counts gate: %s acting as %s', p.persona, coalesce(p.workspace, 'none'))
)
from (values
  ('boss', 'owner', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('rider1', 'rider', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('cash', 'owner', pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.')),
  ('anon', null, '{"error":"42501"}'::jsonb)
) as p (persona, workspace, expected);

select is(
  pg_temp.call('create_counts', b.body, 'cash', 'cashier'),
  pg_temp.invalid('counts'),
  format('create counts body %s fails containerCountBodySchema with 400 field counts', b.body)
)
from (values
  ('{}'::jsonb),
  ('[]'::jsonb),
  ('{"counts":[]}'::jsonb),
  ('{"counts":"x"}'::jsonb),
  ('{"counts":[1]}'::jsonb),
  ('{"counts":[{"containerType":"big","full":1,"empty":1}]}'::jsonb),
  ('{"counts":[{"containerType":"round","full":-1,"empty":0}]}'::jsonb),
  ('{"counts":[{"containerType":"round","full":1,"empty":1.5}]}'::jsonb),
  ('{"counts":[{"containerType":"round","full":"2","empty":0}]}'::jsonb),
  ('{"counts":[{"containerType":"round","full":1}]}'::jsonb),
  ('{"counts":[{"containerType":"round","full":1e20,"empty":0}]}'::jsonb),
  ('{"counts":[{"containerType":"round","full":1,"empty":0},{"containerType":"round","full":-1,"empty":0}]}'::jsonb)
) as b (body);

select is(
  pg_temp.call('create_counts', '{"counts":[{"containerType":"round","full":1,"empty":0},{"containerType":"round","full":2,"empty":0}]}', 'cash', 'cashier'),
  pg_temp.err(422, 'validation', 'Each container type can appear only once.', '{"field":"counts"}'),
  'create counts: two valid round lines give 422 validation field counts'
);

select is(
  pg_temp.count_rows(pg_temp.keep('c1', pg_temp.call('create_counts', '{"counts":[{"containerType":"slim","full":1,"empty":0},{"containerType":"round","full":100,"empty":3}]}', 'cash', 'cashier'))),
  '[["2000-01-12","round",100,3,-4,1,"Cash Tester"],["2000-01-12","slim",1,0,-1,-1,"Cash Tester"]]'::jsonb,
  'create counts at 2000-01-12T10:00Z (Manila 18:00 on the 12th): round 100 - 104 = -4, 3 - 2 = 1; slim 1 - 2 = -1, 0 - 1 = -1; returned sorted by container type'
);

select is(
  (pg_temp.res('c1') -> 0) - 'id' - 'updatedAt',
  jsonb_build_object(
    'date', '2000-01-12', 'containerType', 'round', 'full', 100, 'empty', 3, 'expectedFull', 104, 'expectedEmpty', 2,
    'varianceFull', -4, 'varianceEmpty', 1, 'createdBy', pg_temp.did('cash'), 'countedByName', 'Cash Tester', 'createdAt', '2000-01-12T10:00:00.000Z'
  ),
  'create counts wire shape: every containerCountSchema key, createdAt from the wrs.now clock in Z form'
);

select set_config('wrs.now', '2000-01-12T11:00:00Z', true);

select is(
  pg_temp.count_rows(pg_temp.keep('c2', pg_temp.call('create_counts', '{"counts":[{"containerType":"round","full":104,"empty":2}]}', 'multi', 'cashier'))),
  '[["2000-01-12","round",104,2,0,0,"Multi Tester"]]'::jsonb,
  'recount the same day: the round row is updated (104 - 104 = 0, 2 - 2 = 0) by the new counter; only the submitted type is returned'
);

select ok(
  pg_temp.res('c2') -> 0 ->> 'id' = pg_temp.res('c1') -> 0 ->> 'id'
    and pg_temp.res('c2') -> 0 ->> 'createdAt' = '2000-01-12T10:00:00.000Z'
    and pg_temp.res('c2') -> 0 ->> 'createdBy' = pg_temp.did('multi')::text
    and (select count(*) from public.container_counts k where k.date = '2000-01-12') = 2,
  'recount keeps the row id and createdAt, takes createdBy from the new counter, and the day still has 2 rows'
);

select set_config('wrs.now', '2000-01-13T16:00:00Z', true);

select is(
  pg_temp.count_rows(pg_temp.call('create_counts', '{"counts":[{"containerType":"slim","full":2,"empty":1}]}', 'cash', 'cashier')),
  '[["2000-01-14","slim",2,1,0,0,"Cash Tester"]]'::jsonb,
  'count date is the Manila day: 2000-01-13T16:00Z is 2000-01-14 00:00 in Manila'
);

select set_config('wrs.now', '2000-01-13T15:59:59Z', true);

select is(
  pg_temp.count_rows(pg_temp.call('create_counts', '{"counts":[{"containerType":"round","full":0,"empty":0}]}', 'cash', 'cashier')),
  '[["2000-01-13","round",0,0,-104,-2,"Cash Tester"]]'::jsonb,
  'count date at 2000-01-13T15:59:59Z is still Manila 2000-01-13; 0 - 104 = -104, 0 - 2 = -2'
);

select set_config('wrs.now', '', true);

select is(
  pg_temp.call('list_counts', '{}', p.persona, p.workspace),
  p.expected,
  format('list counts gate: %s acting as %s', p.persona, coalesce(p.workspace, 'none'))
)
from (values
  ('cash', 'cashier', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('rider1', 'rider', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('anon', null, '{"error":"42501"}'::jsonb)
) as p (persona, workspace, expected);

select is(
  pg_temp.call('list_counts', q.query, 'boss', 'owner'),
  pg_temp.invalid(q.field),
  format('list counts query %s fails containerCountListQuerySchema with 400 field %s', q.query, q.field)
)
from (values
  ('{"from":"2000-13-01"}'::jsonb, 'from'),
  ('{"to":"2000/01/01"}'::jsonb, 'to'),
  (jsonb_build_object('q', repeat('q', 101)), 'q'),
  ('{"pageSize":0}'::jsonb, 'pageSize')
) as q (query, field);

select is(
  jsonb_build_array(r.page -> 'total', pg_temp.count_rows(r.page)),
  '[4,[["2000-01-14","slim",2,1,0,0,"Cash Tester"],["2000-01-13","round",0,0,-104,-2,"Cash Tester"],["2000-01-12","round",104,2,0,0,"Multi Tester"],["2000-01-12","slim",1,0,-1,-1,"Cash Tester"]]]'::jsonb,
  'list counts in January 2000: newest date first, then container type ascending'
)
from (select pg_temp.keep('counts_jan', pg_temp.call('list_counts', '{"from":"2000-01-01","to":"2000-01-31"}', 'boss', 'owner')) as page) r;

select is(
  pg_temp.count_rows(pg_temp.call('list_counts', '{"from":"2000-01-13","to":"2000-01-13"}', 'boss', 'owner')),
  '[["2000-01-13","round",0,0,-104,-2,"Cash Tester"]]'::jsonb,
  'list counts: from and to are both inclusive dates'
);

select is(
  jsonb_build_array(r.page -> 'total', r.page -> 'page', r.page -> 'pageSize', pg_temp.count_rows(r.page)),
  '[2,1,25,[["2000-01-12","round",104,2,0,0,"Multi Tester"],["2000-01-12","slim",1,0,-1,-1,"Cash Tester"]]]'::jsonb,
  'list counts: an empty from means absent, so to 2000-01-12 alone keeps the two rows of the 12th'
)
from (select pg_temp.call('list_counts', '{"from":"","to":"2000-01-12"}', 'boss', 'owner') as page) r;

select is(
  jsonb_build_array(r.page -> 'total', r.page -> 'page', r.page -> 'pageSize', pg_temp.count_rows(r.page)),
  '[4,2,3,[["2000-01-12","slim",1,0,-1,-1,"Cash Tester"]]]'::jsonb,
  'list counts paging: page 2 of size 3 holds the 4th row'
)
from (select pg_temp.call('list_counts', '{"from":"2000-01-01","to":"2000-01-31","page":2,"pageSize":3}', 'boss', 'owner') as page) r;

select set_config('wrs.now', '2000-01-20T03:00:00Z', true);

select is(
  pg_temp.call('create_movement', '{"type":"lost","containerType":"round","qty":1,"full":true,"reason":"x"}', p.persona, p.workspace),
  p.expected,
  format('create movement gate: %s acting as %s', p.persona, coalesce(p.workspace, 'none'))
)
from (values
  ('cash', 'cashier', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('rider1', 'rider', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('cash', 'owner', pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.')),
  ('anon', null, '{"error":"42501"}'::jsonb)
) as p (persona, workspace, expected);

select is(
  pg_temp.call('create_movement', '{"type":"lost","containerType":"round","qty":0,"full":true,"reason":"x"}', 'multi', 'cashier'),
  pg_temp.invalid('qty'),
  'create movement gate: owner+cashier acting as cashier holds inventory.manage, so it passes the gate and reaches body validation (400 field qty)'
);

select is(
  pg_temp.call('create_movement', b.body, 'boss', 'owner'),
  pg_temp.invalid(b.field),
  format('create movement body %s fails movementCreateSchema with 400 field %s', b.body, b.field)
)
from (values
  ('[]'::jsonb, 'type'),
  ('{}'::jsonb, 'type'),
  ('{"type":"to_rider","containerType":"round","qty":1,"full":true,"reason":"x"}'::jsonb, 'type'),
  ('{"type":5,"containerType":"round","qty":1,"full":true,"reason":"x"}'::jsonb, 'type'),
  ('{"type":"lost","containerType":"big","qty":1,"full":true,"reason":"x"}'::jsonb, 'containerType'),
  ('{"type":"lost","containerType":"round","qty":0,"full":true,"reason":"x"}'::jsonb, 'qty'),
  ('{"type":"lost","containerType":"round","qty":1.5,"full":true,"reason":"x"}'::jsonb, 'qty'),
  ('{"type":"lost","containerType":"round","qty":"1","full":true,"reason":"x"}'::jsonb, 'qty'),
  ('{"type":"lost","containerType":"round","qty":1,"full":"false","reason":"x"}'::jsonb, 'full'),
  ('{"type":"lost","containerType":"round","qty":1,"reason":"x"}'::jsonb, 'full'),
  ('{"type":"lost","containerType":"round","qty":1,"full":true}'::jsonb, 'reason'),
  ('{"type":"lost","containerType":"round","qty":1,"full":true,"reason":"   "}'::jsonb, 'reason'),
  (jsonb_build_object('type', 'lost', 'containerType', 'round', 'qty', 1, 'full', true, 'reason', repeat('x', 256)), 'reason')
) as b (body, field);

select is(
  pg_temp.call('create_movement', b.body, 'boss', 'owner'),
  b.expected,
  b.description
)
from (values
  (
    '{"type":"damaged","containerType":"round","qty":3,"full":false,"reason":"Broken"}'::jsonb,
    pg_temp.err(422, 'validation', 'Station holds only 2 empty round container(s).', '{"field":"qty","available":2}'),
    'create movement: writing off 3 empty round when the station holds 2 gives 422 with available 2'
  ),
  (
    '{"type":"lost","containerType":"slim","qty":3,"full":true,"reason":"Gone"}'::jsonb,
    pg_temp.err(422, 'validation', 'Station holds only 2 full slim container(s).', '{"field":"qty","available":2}'),
    'create movement: losing 3 full slim when the station holds 2 gives 422 with available 2'
  ),
  (
    '{"type":"retired","containerType":"slim","qty":2,"full":false,"reason":"Old"}'::jsonb,
    pg_temp.err(422, 'validation', 'Station holds only 1 empty slim container(s).', '{"field":"qty","available":1}'),
    'create movement: retiring 2 empty slim when the station holds 1 gives 422 with available 1'
  )
) as b (body, expected, description);

select is(
  pg_temp.station(),
  '[["round",104,2],["slim",2,1]]'::jsonb,
  'refused movements wrote nothing: station stock is unchanged'
);

select is(
  pg_temp.keep('m4', pg_temp.call('create_movement', '{"type":"purchased","containerType":"slim","qty":1000,"full":false,"reason":"  New stock  "}', 'boss', 'owner')) - 'id' - 'refId' - 'updatedAt',
  jsonb_build_object(
    'type', 'purchased', 'containerType', 'slim', 'qty', 1000, 'full', false,
    'fromLocation', 'external', 'toLocation', 'station', 'fromLabel', 'External', 'toLabel', 'Station',
    'riderId', null, 'customerId', null, 'reason', 'New stock', 'refType', 'manual',
    'createdBy', pg_temp.did('boss'), 'createdByName', 'Boss Tester', 'createdAt', '2000-01-20T03:00:00.000Z'
  ),
  'create movement purchased: no stock check (1000 > 1 held), external to station, reason trimmed, refType manual, createdAt from wrs.now'
);

select ok(
  exists (
    select 1
    from public.container_movements m
    where m.id = (pg_temp.res('m4') ->> 'id')::uuid
      and m.ref_id = (pg_temp.res('m4') ->> 'refId')::uuid
      and m.ref_id <> m.id
      and pg_temp.res('m4') ->> 'updatedAt' = app.iso(m.updated_at)
  ),
  'create movement purchased: the returned id, a fresh refId and updatedAt match the stored row'
);

select ok(
  pg_temp.keep('m5', pg_temp.call('create_movement', '{"type":"damaged","containerType":"round","qty":1,"full":false,"reason":"Cracked"}', 'boss', 'owner'))
    @> '{"type":"damaged","containerType":"round","qty":1,"full":false,"fromLocation":"station","toLocation":"external","fromLabel":"Station","toLabel":"External","reason":"Cracked"}',
  'create movement damaged: 1 empty round of the 2 held goes station to external'
);

select is(
  pg_temp.call('create_movement', '{"type":"damaged","containerType":"round","qty":2,"full":false,"reason":"Cracked"}', 'boss', 'owner'),
  pg_temp.err(422, 'validation', 'Station holds only 1 empty round container(s).', '{"field":"qty","available":1}'),
  'create movement: after writing one off the station holds 2 - 1 = 1 empty round, so qty 2 is refused'
);

select ok(
  pg_temp.keep('m7', pg_temp.call('create_movement', '{"type":"lost","containerType":"round","qty":1,"full":true,"reason":"Lost"}', 'boss', 'owner'))
    @> '{"type":"lost","full":true,"qty":1}',
  'create movement lost: a full round is checked against full stock (104) and accepted'
);

select ok(
  pg_temp.keep('m8', pg_temp.call('create_movement', '{"type":"retired","containerType":"slim","qty":1,"full":true,"reason":"Retired"}', 'multi', 'owner'))
    @> jsonb_build_object('type', 'retired', 'createdBy', pg_temp.did('multi'), 'createdByName', 'Multi Tester'),
  'create movement: owner+cashier acting as owner may write movements; createdBy is the actor'
);

select ok(
  pg_temp.keep('m9', pg_temp.call('create_movement', jsonb_build_object('type', 'purchased', 'containerType', 'round', 'qty', 1, 'full', true, 'reason', repeat('x', 255)), 'boss', 'owner'))
    @> jsonb_build_object('reason', repeat('x', 255)),
  'create movement: a 255-character reason is the longest accepted'
);

select is(
  pg_temp.station(),
  '[["round",104,1],["slim",1,1001]]'::jsonb,
  'station after the movements: round full 104 - 1 lost + 1 bought = 104, empty 2 - 1 = 1; slim full 2 - 1 = 1, empty 1 + 1000 = 1001'
);

select set_config('wrs.now', '', true);

select is(
  pg_temp.call('list_movements', '{}', p.persona, p.workspace),
  p.expected,
  format('list movements gate: %s acting as %s', p.persona, coalesce(p.workspace, 'none'))
)
from (values
  ('cash', 'cashier', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('rider1', 'rider', pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.')),
  ('anon', null, '{"error":"42501"}'::jsonb)
) as p (persona, workspace, expected);

select is(
  pg_temp.call('list_movements', q.query, 'boss', 'owner'),
  pg_temp.invalid(q.field),
  format('list movements query %s fails movementListQuerySchema with 400 field %s', q.query, q.field)
)
from (values
  ('{"type":"bogus"}'::jsonb, 'type'),
  ('{"location":"bogus"}'::jsonb, 'location'),
  ('{"customerId":"nope"}'::jsonb, 'customerId'),
  ('{"from":"2000-13-01"}'::jsonb, 'from'),
  ('{"to":"2000/01/01"}'::jsonb, 'to'),
  (jsonb_build_object('q', repeat('q', 101)), 'q'),
  ('{"pageSize":0}'::jsonb, 'pageSize')
) as q (query, field);

select is(
  jsonb_build_array(r.page -> 'total', pg_temp.ids(r.page)),
  jsonb_build_array(4, jsonb_build_array(
    pg_temp.did('rider'),
    greatest(pg_temp.did('buy_rf'), pg_temp.did('buy_re')),
    least(pg_temp.did('buy_rf'), pg_temp.did('buy_re')),
    pg_temp.did('buy_sf')
  )),
  'list movements on Manila 2000-01-05: from 2000-01-04T16:00Z up to 15:59:59.999Z; newest first, equal times by id desc; 16:00Z (adam) is the next day'
)
from (select pg_temp.keep('mv_day', pg_temp.call('list_movements', '{"from":"2000-01-05","to":"2000-01-05"}', 'boss', 'owner')) as page) r;

select is(
  jsonb_build_array(r.page -> 'total', pg_temp.ids(r.page)),
  jsonb_build_array(4, jsonb_build_array(
    pg_temp.did('zero_out'),
    greatest(pg_temp.did('bea'), pg_temp.did('emile')),
    least(pg_temp.did('bea'), pg_temp.did('emile')),
    pg_temp.did('adam')
  )),
  'list movements type to_customer in January 2000'
)
from (select pg_temp.call('list_movements', '{"type":"to_customer","from":"2000-01-01","to":"2000-01-31"}', 'boss', 'owner') as page) r;

select is(
  jsonb_build_array(r.page -> 'total', pg_temp.ids(r.page)),
  jsonb_build_array(1, jsonb_build_array(pg_temp.did('rider'))),
  'list movements location rider in January 2000'
)
from (select pg_temp.call('list_movements', '{"location":"rider","from":"2000-01-01","to":"2000-01-31"}', 'boss', 'owner') as page) r;

select is(
  jsonb_build_array(r.page -> 'total', pg_temp.ids(r.page)),
  jsonb_build_array(5, jsonb_build_array(
    pg_temp.did('zero_back'),
    pg_temp.did('zero_out'),
    greatest(pg_temp.did('bea'), pg_temp.did('emile')),
    least(pg_temp.did('bea'), pg_temp.did('emile')),
    pg_temp.did('adam')
  )),
  'list movements location customer matches either side: zero_back comes from a customer, the rest go to one'
)
from (select pg_temp.call('list_movements', '{"location":"customer","from":"2000-01-01","to":"2000-01-31"}', 'boss', 'owner') as page) r;

select is(
  jsonb_build_array(r.page -> 'total', pg_temp.ids(r.page)),
  jsonb_build_array(2, jsonb_build_array(pg_temp.did('zero_back'), pg_temp.did('zero_out'))),
  'list movements by customerId, with empty type and location meaning absent'
)
from (select pg_temp.call('list_movements', jsonb_build_object('customerId', pg_temp.did('zero'), 'type', '', 'location', ''), 'boss', 'owner') as page) r;

select is(
  jsonb_build_array(r.page -> 'total', r.page -> 'page', r.page -> 'pageSize', pg_temp.ids(r.page)),
  jsonb_build_array(10, 4, 3, jsonb_build_array(pg_temp.did('buy_sf'))),
  'list movements paging: 10 fixtures on 2000-01-01..09, page 4 of size 3 holds the oldest'
)
from (select pg_temp.call('list_movements', '{"from":"2000-01-01","to":"2000-01-09","page":4,"pageSize":3}', 'boss', 'owner') as page) r;

select is(
  pg_temp.call('list_movements', jsonb_build_object('customerId', pg_temp.did('zero')), 'boss', 'owner') -> 'items' -> 0,
  (
    select jsonb_build_object(
      'id', pg_temp.did('zero_back'), 'type', 'collected', 'containerType', 'slim', 'qty', 1, 'full', true,
      'fromLocation', 'customer', 'toLocation', 'station', 'fromLabel', 'Zero Zeta', 'toLabel', 'Station',
      'riderId', null, 'customerId', pg_temp.did('zero'), 'reason', null, 'refType', 'pgtap', 'refId', pg_temp.did('ref_zero_back'),
      'createdBy', pg_temp.did('boss'), 'createdByName', 'Boss Tester', 'createdAt', '2000-01-08T03:00:00.000Z', 'updatedAt', app.iso(m.updated_at)
    )
    from public.container_movements m
    where m.id = pg_temp.did('zero_back')
  ),
  'list movements wire shape: every containerMovementSchema key; a customer side is labelled with the customer full name'
);

select ok(
  pg_temp.res('mv_day') -> 'items' -> 0 @> jsonb_build_object('fromLabel', 'Station', 'toLabel', 'Rider1 Tester', 'riderId', pg_temp.did('rider1'), 'customerId', null),
  'list movements: a rider side is labelled with the rider full name'
);

select is(
  (pg_temp.call('list_movements', '{"type":"purchased","from":"2000-01-20","to":"2000-01-20"}', 'boss', 'owner') -> 'total')::int,
  2,
  'list movements: the two manual purchases of 2000-01-20 are listed'
);

select ok(
  (select bool_and(r.body::text not like '%+00:00%') and count(*) >= 8 from cl_results r),
  'no returned jsonb carries a +00:00 offset'
);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

create temp table cl_before as
select
  (seed.window(2))[3] as today,
  (select count(*) from public.container_counts k where k.date = (seed.window(2))[3]) as today_counts,
  (select count(*) from public.container_movements m where m.reason = 'Cracked during washing') as damaged,
  (select count(*) from public.container_movements m where m.ref_type = 'container_return') as returns;

select is(
  (select jsonb_build_array(h.name, h.day_fn, h.after_fn) from seed.hooks h where h.idx = 4),
  '["container_counts","seed.hook_container_counts_day(date,boolean,uuid)",null]'::jsonb,
  'hook 40 is registered at fixed PRNG index 4 with a day function and no after function'
);

select lives_ok(
  'select seed.run_history(2, array[4])',
  'seed.run_history over 3 days with only hook 4 runs'
);

select is(
  (select p.state from seed.prng p where p.idx = 4),
  1135788950::bigint,
  'PRNG stream 4 made exactly 10 draws (mulberry32(4) golden from the TS copy: day 1 0.9236 no return, 0.3330 no write-off, 2 count draws; day 2 0.2340, 0.5085, 2 count draws; today 0.6220, 0.6908): 4 + 10 x 0x6d2b79f5 mod 2^32'
);

select is(
  (
    select jsonb_agg(
      jsonb_build_array(k.date - (seed.window(2))[1], k.container_type, k."full", k.empty, k.expected_full, k.expected_empty)
      order by k.date, k.container_type
    )
    from public.container_counts k
    where k.date in ((seed.window(2))[1], (seed.window(2))[2]) and k.created_by = seed.scoped_id(1, 2)
  ),
  '[[0,"round",104,1,104,1],[0,"slim",1,1000,1,1001],[1,"round",104,0,104,1],[1,"slim",1,1001,1,1001]]'::jsonb,
  'hook 40 counts every past day: full = held; empty draws (day 1 round 0.2217 keep, slim 0.0818 minus 1; day 2 round 0.0774 minus 1, slim 0.9739 keep) give 1, 1001 - 1 = 1000, 1 - 1 = 0, 1001'
);

select ok(
  (
    select bool_and(k.created_at = (k.date + time '18:30') at time zone 'Asia/Manila') and count(*) = 4
    from public.container_counts k
    where k.date in ((seed.window(2))[1], (seed.window(2))[2]) and k.created_by = seed.scoped_id(1, 2)
  ),
  'hook 40 counts are stamped 18:30 Manila by the seed cashier'
);

select is(
  (
    select jsonb_build_array(
      (select count(*) from public.container_counts k where k.date = b.today) - b.today_counts,
      (select count(*) from public.container_movements m where m.reason = 'Cracked during washing') - b.damaged,
      (select count(*) from public.container_movements m where m.ref_type = 'container_return') - b.returns
    )
    from cl_before b
  ),
  '[0,0,0]'::jsonb,
  'the 3-day run counts nothing today and, per the golden draws, returns nothing and writes nothing off'
);

create temp table cl_pick as
select (array(select c.id from public.customers c where seed.in_scope(c.id) order by c.id))[floor(0.3429913413710892::double precision * (select count(*) from public.customers c where seed.in_scope(c.id)))::int + 1] as id;

insert into public.container_movements (id, created_at, type, container_type, qty, "full", from_location, to_location, customer_id, ref_type, ref_id, created_by)
select gen_random_uuid(), '2000-01-31T03:00:00Z', 'to_customer', 'round',
  3 - coalesce((select sum(h."full" + h.empty) from app.container_holdings() h where h.location_kind = 'customer' and h.location_id = p.id and h.container_type = 'round'), 0),
  true, 'external', 'customer', p.id, 'pgtap', gen_random_uuid(), pg_temp.did('boss')
from cl_pick p;

update seed.prng set state = 118 where idx = 4;

select lives_ok(
  'select seed.hook_container_counts_day(date ''2000-02-01'', true, null)',
  'forced draws (state 118: 0.062 < 0.15 return, pick 0.343, 0.0005 < 0.06 write-off) on a today run'
);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

select is(
  (select p.state from seed.prng p where p.idx = 4),
  1199730261::bigint,
  'forced run made 3 draws and no count draws because the day is today: 118 + 3 x 0x6d2b79f5 mod 2^32'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(m.type, m.container_type, m.qty, m."full", m.from_location, m.to_location, m.created_by = seed.scoped_id(1, 2), app.iso(m.created_at)))
    from public.container_movements m
    where m.customer_id = (select p.id from cl_pick p) and m.ref_type = 'container_return' and m.created_at >= '2000-02-01T00:00:00Z' and m.created_at < '2000-02-02T00:00:00Z'
  ),
  '[["returned","round",1,false,"customer","station",true,"2000-02-01T06:00:00.000Z"]]'::jsonb,
  'return branch: the picked customer held 3 round (>= 2), so the seed cashier takes 1 back at 14:00 Manila'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(m.type, m.container_type, m.qty, m."full", m.from_location, m.to_location, m.ref_type, m.created_by = seed.scoped_id(1, 1), app.iso(m.created_at)))
    from public.container_movements m
    where m.reason = 'Cracked during washing' and m.created_at >= '2000-02-01T00:00:00Z' and m.created_at < '2000-02-02T00:00:00Z'
  ),
  '[["damaged","round",1,false,"station","external","manual",true,"2000-02-01T04:00:00.000Z"]]'::jsonb,
  'write-off branch: the station held empty round, so the seed owner writes 1 off at 12:00 Manila'
);

select is(
  pg_temp.station(),
  '[["round",104,1],["slim",1,1001]]'::jsonb,
  'station round empty: 1 + 1 returned - 1 written off = 1'
);

insert into public.container_movements (id, created_at, type, container_type, qty, "full", from_location, to_location, customer_id, ref_type, ref_id, created_by)
select gen_random_uuid(), '2000-01-31T03:00:00Z', 'lost', 'round', 1, true, 'customer', 'external', p.id, 'pgtap', gen_random_uuid(), pg_temp.did('boss')
from cl_pick p;

insert into public.container_movements (id, created_at, type, container_type, qty, "full", from_location, to_location, ref_type, ref_id, created_by)
values (gen_random_uuid(), '2000-01-31T03:00:00Z', 'lost', 'round', 1, false, 'station', 'external', 'pgtap', gen_random_uuid(), pg_temp.did('boss'));

update seed.prng set state = 118 where idx = 4;

select lives_ok(
  'select seed.hook_container_counts_day(date ''2000-02-02'', true, null)',
  'same forced draws with the customer holding 1 round and the station holding no empty round'
);

select pg_temp.as_postgres();
select set_config('wrs.now', '', true);

select is(
  (
    select jsonb_build_array(
      (select count(*) from public.container_movements m where m.created_at >= '2000-02-01T16:00:00Z' and m.created_at < '2000-02-02T16:00:00Z'),
      (select p.state from seed.prng p where p.idx = 4)
    )
  ),
  '[0,1199730261]'::jsonb,
  'held 1 < 2 skips the return and station empty 0 skips the write-off: nothing is written on Manila 2000-02-02, same 3 draws'
);

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;

select plan(47);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table drawer_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into drawer_ids (label) values (did.label) on conflict do nothing;
  select i.id from drawer_ids i where i.label = did.label;
$$;

create temp table drawer_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from drawer_results r where r.label = res.label
$$;

create function pg_temp.rpc(persona text, active_role text, statement text)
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
  elsif persona = 'postgres' then
    perform pg_temp.as_postgres();
  else
    perform pg_temp.as_employee(pg_temp.did(persona), active_role);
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

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.iso_now()
returns text
language sql
stable
as $$
  select to_char(now()::timestamptz(3) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create temp table drawer_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into drawer_people (label, role, username)
select p.label, p.role::public.role, 'Drawer_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('alpha', 'cashier'),
  ('bravo', 'cashier'),
  ('recorder', 'cashier'),
  ('lister', 'cashier'),
  ('owner', 'owner')
) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from drawer_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from drawer_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from drawer_people p;

select is(
  pg_temp.rpc('anon', null, $$select api.open_drawer('{"openingCash":100}')$$),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.open_drawer: execute is granted to authenticated only'
);

select is(
  pg_temp.rpc('alpha', 'cashier', format('select app.drawer_breakdown(%L)', gen_random_uuid())),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.drawer_breakdown: it has no grant'
);

select is(
  pg_temp.rpc('alpha', 'owner', $$select api.get_current_drawer()$$),
  '{"error":"auth.role_not_held","status":403,"message":"You don''t hold that role."}'::jsonb,
  'get_current_drawer: a cashier sending x-active-role owner gets 403 auth.role_not_held (gate runs first)'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.open_drawer('{"openingCash":100}')$$),
  '{"error":"auth.role_forbidden","status":403,"message":"Your role can''t do this."}'::jsonb,
  'open_drawer: routes/drawer.ts allows cashier only, so active owner gets 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.close_drawer('{"countedCash":100}')$$),
  '{"error":"auth.role_forbidden","status":403,"message":"Your role can''t do this."}'::jsonb,
  'close_drawer: cashier only, active owner gets 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.list_drawer_sessions()$$),
  '{"error":"auth.role_forbidden","status":403,"message":"Your role can''t do this."}'::jsonb,
  'list_drawer_sessions: owner only, active cashier gets 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.get_current_drawer()$$),
  null,
  'get_current_drawer with no open session returns null (drawer-session.ts: if (!row) return null)'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.close_drawer('{"countedCash":0}')$$),
  '{"error":"drawer.not_open","status":409,"message":"Open your drawer first."}'::jsonb,
  'close_drawer with no open session: requireOpen raises 409 drawer.not_open'
);

select is(
  pg_temp.rpc('alpha', 'cashier', format('select api.open_drawer(%L)', c.body)),
  pg_temp.invalid('openingCash'),
  format('open_drawer body %s fails moneySchema.min(0) (int, 0..2147483647) with 400 field openingCash', c.body)
)
from (values
  ('{}'),
  ('{"openingCash":-1}'),
  ('{"openingCash":"100"}'),
  ('{"openingCash":1.5}'),
  ('{"openingCash":2147483648}')
) as c (body);

insert into drawer_results (label, body)
values ('open_alpha', pg_temp.rpc('alpha', 'cashier', $$select api.open_drawer('{"openingCash":200000}')$$));

insert into drawer_ids (label, id)
values ('s_alpha', (pg_temp.res('open_alpha') ->> 'id')::uuid);

select is(
  pg_temp.res('open_alpha') - 'id' - 'openedAt' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'cashierId', pg_temp.did('alpha'),
    'cashierName', 'Alpha Tester',
    'openingCash', 200000,
    'closedAt', null,
    'countedCash', null,
    'expectedCash', 200000,
    'variance', null
  ),
  'open_drawer returns the session: open, so expectedCash = live breakdown = opening 200000 + no entries = 200000'
);

select is(
  jsonb_build_array(pg_temp.res('open_alpha') ->> 'openedAt', pg_temp.res('open_alpha') ->> 'createdAt'),
  jsonb_build_array(pg_temp.iso_now(), pg_temp.iso_now()),
  'openedAt and createdAt are ctx.now as ISO-8601 UTC with milliseconds and a Z suffix'
);

select is(
  (select s.cashier_id from public.drawer_sessions s where s.id = pg_temp.did('s_alpha') and s.closed_at is null),
  pg_temp.did('alpha'),
  'open_drawer inserted an open drawer_sessions row owned by the actor'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.open_drawer('{"openingCash":100}')$$),
  jsonb_build_object(
    'error', 'drawer.open_exists',
    'status', 409,
    'message', 'You already have an open drawer.',
    'details', jsonb_build_object('drawerSessionId', pg_temp.did('s_alpha'))
  ),
  'second open in strict mode: ctx.violation raises 409 drawer.open_exists with details.drawerSessionId'
);

insert into drawer_results (label, body)
values ('open_recorder_1', pg_temp.rpc('recorder', 'cashier', $$select api.open_drawer('{"openingCash":500}')$$));

select set_config('wrs.mode', 'record', true);
select set_config('wrs.violations', '[]', true);

insert into drawer_results (label, body)
values ('open_recorder_2', pg_temp.rpc('recorder', 'cashier', $$select api.open_drawer('{"openingCash":500}')$$));

select is(
  (select count(*)::int from public.drawer_sessions s where s.cashier_id = pg_temp.did('recorder') and s.closed_at is null),
  2,
  'record mode: drawer.open_exists is recorded, not raised, and the insert still runs (1 existing + 1 new = 2 open)'
);

select is(
  current_setting('wrs.violations')::jsonb,
  jsonb_build_array(jsonb_build_object(
    'code', 'drawer.open_exists',
    'message', 'You already have an open drawer.',
    'details', jsonb_build_object('drawerSessionId', pg_temp.res('open_recorder_1') -> 'id')
  )),
  'record mode appends the violation with the existing session id to wrs.violations'
);

select set_config('wrs.mode', '', true);
select set_config('wrs.violations', '', true);

insert into public.container_types (code, deliverable, deposit_amount)
values ('drawer_pgtap', true, 15000);

insert into public.customers (id, first_name, last_name, phone, address)
values (pg_temp.did('customer'), 'Drawer', 'Customer', '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address');

insert into public.walk_in_sales (id, drawer_session_id, amount, payment_type, voided_at)
values
  (pg_temp.did('w_cash'), pg_temp.did('s_alpha'), 5000, 'cash', null),
  (pg_temp.did('w_voided'), pg_temp.did('s_alpha'), 7000, 'cash', now()),
  (pg_temp.did('w_wallet'), pg_temp.did('s_alpha'), 3000, 'e_wallet', null);

insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by, method, drawer_session_id)
values
  (gen_random_uuid(), pg_temp.did('customer'), 'drawer_pgtap', 1, 20000, 'collected', pg_temp.did('alpha'), 'cash', pg_temp.did('s_alpha')),
  (gen_random_uuid(), pg_temp.did('customer'), 'drawer_pgtap', 1, 15000, 'collected', pg_temp.did('alpha'), 'e_wallet', pg_temp.did('s_alpha')),
  (gen_random_uuid(), pg_temp.did('customer'), 'drawer_pgtap', 1, 15000, 'refunded', pg_temp.did('alpha'), 'cash', pg_temp.did('s_alpha')),
  (gen_random_uuid(), pg_temp.did('customer'), 'drawer_pgtap', 1, 500, 'refunded', pg_temp.did('alpha'), 'e_wallet', pg_temp.did('s_alpha')),
  (gen_random_uuid(), pg_temp.did('customer'), 'drawer_pgtap', 1, 300, 'forfeited', pg_temp.did('alpha'), 'cash', pg_temp.did('s_alpha'));

insert into public.payments (id, customer_id, amount, collected_by, source, drawer_session_id, method, voided_at)
values
  (gen_random_uuid(), pg_temp.did('customer'), 4000, pg_temp.did('alpha'), 'drawer', pg_temp.did('s_alpha'), 'cash', null),
  (gen_random_uuid(), pg_temp.did('customer'), 1000, pg_temp.did('alpha'), 'drawer', pg_temp.did('s_alpha'), 'cash', now()),
  (gen_random_uuid(), pg_temp.did('customer'), 2500, pg_temp.did('alpha'), 'drawer', pg_temp.did('s_alpha'), 'e_wallet', null);

insert into public.trips (id, rider_id, created_by, status, loaded_at, cash_remitted, received_drawer_session_id)
values
  (gen_random_uuid(), pg_temp.did('owner'), pg_temp.did('alpha'), 'returned', now(), 30000, pg_temp.did('s_alpha')),
  (gen_random_uuid(), pg_temp.did('owner'), pg_temp.did('alpha'), 'returned', now(), null, pg_temp.did('s_alpha'));

insert into public.expense_categories (id, name)
values (pg_temp.did('category'), 'Drawer test category');

insert into public.expenses (id, category_id, amount, date, paid_by, source, drawer_session_id, note, deleted_at, deleted_by, created_at, updated_at)
values
  (pg_temp.did('e_early'), pg_temp.did('category'), 4000, date '2026-03-10', pg_temp.did('alpha'), 'drawer', pg_temp.did('s_alpha'), null, null, null, '2026-03-10 01:00:00+00', '2026-03-10 01:00:00+00'),
  (pg_temp.did('e_late'), pg_temp.did('category'), 2000, date '2026-03-10', pg_temp.did('alpha'), 'drawer', pg_temp.did('s_alpha'), 'Ice', null, null, '2026-03-10 02:00:00+00', '2026-03-10 02:30:00+00'),
  (pg_temp.did('e_deleted'), pg_temp.did('category'), 500, date '2026-03-10', pg_temp.did('alpha'), 'drawer', pg_temp.did('s_alpha'), null, now(), pg_temp.did('owner'), '2026-03-10 03:00:00+00', '2026-03-10 03:00:00+00'),
  (pg_temp.did('e_owner'), pg_temp.did('category'), 800, date '2026-03-10', pg_temp.did('alpha'), 'owner', pg_temp.did('s_alpha'), null, null, null, '2026-03-10 04:00:00+00', '2026-03-10 04:00:00+00');

insert into public.voids (id, ref_type, ref_id, reason, requested_by, status, amount)
values (pg_temp.did('void'), 'walk_in_sale', pg_temp.did('w_voided'), 'Wrong item', pg_temp.did('alpha'), 'approved', 1200);

insert into public.void_refunds (id, void_id, amount, method, drawer_session_id, created_by)
values
  (gen_random_uuid(), pg_temp.did('void'), 1200, 'cash', pg_temp.did('s_alpha'), pg_temp.did('alpha')),
  (gen_random_uuid(), pg_temp.did('void'), 900, 'e_wallet', pg_temp.did('s_alpha'), pg_temp.did('alpha'));

insert into drawer_results (label, body)
values ('current_alpha', pg_temp.rpc('alpha', 'cashier', $$select api.get_current_drawer()$$));

select is(
  pg_temp.res('current_alpha') -> 'breakdown',
  '{"opening":200000,"cashWalkIns":5000,"cashDeposits":20000,"cashPayments":4000,"riderRemittances":30000,"drawerExpenses":6000,"depositRefunds":15000,"voidRefunds":1200,"expected":236800}'::jsonb,
  'breakdown worked case: cash walk-ins 5000 (voided 7000 and e-wallet 3000 out), collected cash deposits 20000, cash payments 4000 (voided 1000, e-wallet 2500 out), remittances 30000 (null ignored), drawer expenses 4000+2000 (deleted 500, owner 800 out), cash refunds 15000, cash void refunds 1200; expected = 200000+5000+20000+4000+30000-6000-15000-1200 = 236800'
);

select is(
  pg_temp.res('current_alpha') #> '{session,expectedCash}',
  '236800'::jsonb,
  'current session is open, so drawerSummary computes expectedCash from the live breakdown: 236800'
);

select is(
  jsonb_path_query_array(pg_temp.res('current_alpha'), '$.expenses[*].id'),
  jsonb_build_array(pg_temp.did('e_late'), pg_temp.did('e_early')),
  'current expenses: source drawer, not deleted, this session only, newest createdAt first (02:00 before 01:00)'
);

select is(
  pg_temp.res('current_alpha') #> '{expenses,0}',
  jsonb_build_object(
    'id', pg_temp.did('e_late'),
    'categoryId', pg_temp.did('category'),
    'categoryName', 'Drawer test category',
    'amount', 2000,
    'date', '2026-03-10',
    'paidBy', pg_temp.did('alpha'),
    'paidByName', 'Alpha Tester',
    'source', 'drawer',
    'drawerSessionId', pg_temp.did('s_alpha'),
    'receiptFileId', null,
    'note', 'Ice',
    'consumableId', null,
    'qty', null,
    'refType', null,
    'refId', null,
    'deletedAt', null,
    'deletedBy', null,
    'createdAt', '2026-03-10T02:00:00.000Z',
    'updatedAt', '2026-03-10T02:30:00.000Z'
  ),
  'expense wire shape matches expenseSchema: camelCase keys, joined category and payer names, ISO timestamps, date as YYYY-MM-DD'
);

select is(
  pg_temp.rpc('postgres', null, format('select app.drawer_breakdown(%L)', gen_random_uuid())),
  '{"error":"not_found","status":404,"message":"Drawer session not found."}'::jsonb,
  'drawer_breakdown on an unknown session raises 404 not_found (drawer.ts notFound)'
);

select is(
  pg_temp.rpc('postgres', null, format('select app.load_drawer_session(%L)', gen_random_uuid())),
  '{"error":"not_found","status":404,"message":"Drawer session not found."}'::jsonb,
  'load_drawer_session on an unknown id raises 404 not_found (drawer.ts findSession)'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.close_drawer('{"countedCash":-1}')$$),
  pg_temp.invalid('countedCash'),
  'close_drawer countedCash -1 fails moneySchema.min(0) with 400 field countedCash'
);

insert into drawer_results (label, body)
values ('close_alpha', pg_temp.rpc('alpha', 'cashier', $$select api.close_drawer('{"countedCash":230000}')$$));

select is(
  pg_temp.res('close_alpha') - 'openedAt' - 'createdAt' - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.did('s_alpha'),
    'cashierId', pg_temp.did('alpha'),
    'cashierName', 'Alpha Tester',
    'openingCash', 200000,
    'closedAt', pg_temp.iso_now(),
    'countedCash', 230000,
    'expectedCash', 236800,
    'variance', -6800
  ),
  'close_drawer: expected 236800, counted 230000, variance = 230000 - 236800 = -6800, closedAt = ctx.now'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('employeeId', s.employee_id, 'source', s.source, 'cash', s.cash, 'containers', s.containers))
    from public.shortages s
    where s.ref_id = pg_temp.did('s_alpha')
  ),
  jsonb_build_array(jsonb_build_object('employeeId', pg_temp.did('alpha'), 'source', 'drawer', 'cash', 6800, 'containers', 0)),
  'negative variance inserts one drawer shortage for the cashier: cash = -(-6800) = 6800, containers 0'
);

select is(
  pg_temp.rpc('alpha', 'cashier', $$select api.get_current_drawer()$$),
  null,
  'after close the cashier has no current drawer'
);

insert into public.walk_in_sales (id, drawer_session_id, amount, payment_type)
values (gen_random_uuid(), pg_temp.did('s_alpha'), 999, 'cash');

select is(
  (
    select jsonb_build_object('expectedCash', r #> '{items,0,expectedCash}', 'total', r -> 'total')
    from pg_temp.rpc('owner', 'owner', format('select api.list_drawer_sessions(%L)', jsonb_build_object('cashierId', pg_temp.did('alpha')))) as r
  ),
  '{"expectedCash":236800,"total":1}'::jsonb,
  'closed session with stored expected_cash: drawerSummary returns the stored 236800, not the live 236800 + 999 late cash sale'
);

insert into drawer_results (label, body)
values ('open_bravo', pg_temp.rpc('bravo', 'cashier', $$select api.open_drawer('{"openingCash":1000}')$$));

insert into drawer_results (label, body)
values ('close_bravo', pg_temp.rpc('bravo', 'cashier', $$select api.close_drawer('{"countedCash":1500}')$$));

select is(
  jsonb_build_object(
    'expectedCash', pg_temp.res('close_bravo') -> 'expectedCash',
    'countedCash', pg_temp.res('close_bravo') -> 'countedCash',
    'variance', pg_temp.res('close_bravo') -> 'variance'
  ),
  '{"expectedCash":1000,"countedCash":1500,"variance":500}'::jsonb,
  'close over the expected: variance = 1500 - 1000 = 500'
);

select is(
  (select count(*)::int from public.shortages s where s.ref_id = (pg_temp.res('open_bravo') ->> 'id')::uuid),
  0,
  'variance 500 is not < 0, so no shortage row'
);

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash, closed_at, counted_cash, expected_cash, variance, created_at, updated_at)
values
  (pg_temp.did('l1'), pg_temp.did('lister'), '2026-03-01 15:30:00+00', 1000, '2026-03-01 15:40:00+00', 1000, 1000, 0, '2026-03-01 15:30:00+00', '2026-03-01 15:40:00+00'),
  (pg_temp.did('l2'), pg_temp.did('lister'), '2026-03-01 16:00:00+00', 2000, '2026-03-02 10:00:00+00', 1900, 2000, -100, '2026-03-01 16:00:00+00', '2026-03-02 10:00:00+00'),
  (pg_temp.did('l3'), pg_temp.did('lister'), '2026-03-02 15:59:59.999+00', 50000, '2026-03-03 01:00:00+00', 50000, null, null, '2026-03-02 15:59:59.999+00', '2026-03-03 01:00:00+00'),
  (pg_temp.did('l4'), pg_temp.did('lister'), '2026-03-02 16:00:00+00', 3000, '2026-03-02 17:00:00+00', 3000, 3000, 0, '2026-03-02 16:00:00+00', '2026-03-02 17:00:00+00'),
  (pg_temp.did('l5'), pg_temp.did('lister'), '2026-03-05 02:00:00+00', 4000, '2026-03-05 10:00:00+00', 4000, 4000, 0, '2026-03-05 02:00:00+00', '2026-03-05 10:00:00+00'),
  (pg_temp.did('l6'), pg_temp.did('lister'), '2026-03-05 02:00:00+00', 4000, '2026-03-05 10:00:00+00', 4000, 4000, 0, '2026-03-05 02:00:00+00', '2026-03-05 10:00:00+00');

insert into drawer_results (label, body)
values (
  'list_range',
  pg_temp.rpc('owner', 'owner', format('select api.list_drawer_sessions(%L)', jsonb_build_object('from', '2026-03-02', 'to', '2026-03-02', 'cashierId', pg_temp.did('lister'))))
);

select is(
  jsonb_build_object(
    'ids', jsonb_path_query_array(pg_temp.res('list_range'), '$.items[*].id'),
    'total', pg_temp.res('list_range') -> 'total',
    'page', pg_temp.res('list_range') -> 'page',
    'pageSize', pg_temp.res('list_range') -> 'pageSize'
  ),
  jsonb_build_object('ids', jsonb_build_array(pg_temp.did('l3'), pg_temp.did('l2')), 'total', 2, 'page', 1, 'pageSize', 25),
  'from/to 2026-03-02 = Manila [2026-03-01T16:00Z, 2026-03-02T16:00Z): l1 (15:30Z) and l4 (16:00Z, end exclusive) out; openedAt desc gives l3, l2; defaults page 1, pageSize 25'
);

select is(
  pg_temp.res('list_range') #> '{items,1}',
  jsonb_build_object(
    'id', pg_temp.did('l2'),
    'cashierId', pg_temp.did('lister'),
    'cashierName', 'Lister Tester',
    'openedAt', '2026-03-01T16:00:00.000Z',
    'openingCash', 2000,
    'closedAt', '2026-03-02T10:00:00.000Z',
    'countedCash', 1900,
    'expectedCash', 2000,
    'variance', -100,
    'createdAt', '2026-03-01T16:00:00.000Z',
    'updatedAt', '2026-03-02T10:00:00.000Z'
  ),
  'list item wire shape matches drawerSessionSchema; closed with stored expected 2000 keeps it'
);

select is(
  pg_temp.res('list_range') #> '{items,0,expectedCash}',
  '50000'::jsonb,
  'closed session whose expected_cash is null falls back to the live breakdown: opening 50000 + no entries = 50000'
);

select is(
  (
    select jsonb_build_object('ids', jsonb_path_query_array(r, '$.items[*].id'), 'total', r -> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize')
    from pg_temp.rpc('owner', 'owner', format('select api.list_drawer_sessions(%L)', jsonb_build_object('from', '2026-03-02', 'to', '2026-03-02', 'cashierId', pg_temp.did('lister'), 'page', '2', 'pageSize', '1'))) as r
  ),
  jsonb_build_object('ids', jsonb_build_array(pg_temp.did('l2')), 'total', 2, 'page', 2, 'pageSize', 1),
  'paging: page "2", pageSize "1" as querystring strings skips (2-1)*1 = 1 row and returns l2; total stays 2'
);

select is(
  (
    select jsonb_build_object('ids', jsonb_path_query_array(r, '$.items[*].id'), 'total', r -> 'total')
    from pg_temp.rpc('owner', 'owner', format('select api.list_drawer_sessions(%L)', jsonb_build_object('cashierId', pg_temp.did('lister')))) as r
  ),
  jsonb_build_object(
    'ids', (select jsonb_agg(to_jsonb(t.id) order by t.id desc) from unnest(array[pg_temp.did('l5'), pg_temp.did('l6')]) as t (id))
      || jsonb_build_array(pg_temp.did('l4'), pg_temp.did('l3'), pg_temp.did('l2'), pg_temp.did('l1')),
    'total', 6
  ),
  'cashierId filter only: openedAt desc, l5 and l6 share openedAt so the id desc tie-breaker orders them; then l4, l3, l2, l1'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.list_drawer_sessions(%L)', jsonb_build_object('cashierId', gen_random_uuid()))),
  '{"items":[],"total":0,"page":1,"pageSize":25}'::jsonb,
  'empty list returns items [] with total 0 and default paging'
);

select is(
  jsonb_typeof(pg_temp.rpc('owner', 'owner', $$select api.list_drawer_sessions('{"from":"","to":"","cashierId":"","q":"","page":"","pageSize":""}')$$) -> 'items'),
  'array',
  'empty strings in query mean absent: no validation error'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.list_drawer_sessions(%L)', c.query)),
  pg_temp.invalid(c.field),
  format('list_drawer_sessions query %s is rejected with 400 field %s', c.query, c.field)
)
from (values
  ('{"pageSize":"101"}', 'pageSize'),
  ('{"from":"03/02/2026"}', 'from'),
  ('{"to":"2026-02-30"}', 'to'),
  ('{"cashierId":"not-a-uuid"}', 'cashierId'),
  (jsonb_build_object('q', repeat('x', 101))::text, 'q')
) as c (query, field);

create temp table drawer_seed_days (
  day date primary key,
  session_id uuid not null
);

select seed.reset_prng();

do $$
declare
  run_day date;
begin
  for run_day in select g::date from generate_series(date '2026-01-10', date '2026-01-13', interval '1 day') as g loop
    insert into drawer_seed_days (day, session_id) values (run_day, seed.hook_drawer_open(run_day, false));
    perform seed.hook_drawer_close(run_day, (select d.session_id from drawer_seed_days d where d.day = run_day));
  end loop;
end
$$;

select pg_temp.as_postgres();

select is(
  (
    select array_agg(s.counted_cash order by d.day)
    from drawer_seed_days d
    join public.drawer_sessions s on s.id = d.session_id
  ),
  array[200000, 197000, 195000, 200000],
  'seed close draws seed.rand(0) like 20_history.ts drawerRand: mulberry32(0) gives 0.2664 (no shortfall), 0.00033 then between 1..10 = 3, 0.1462 then 5, 0.5450 (none); counted = 200000 - [0, 3000, 5000, 0]'
);

select is(
  (
    select array_agg(x.cash order by d.day)
    from drawer_seed_days d
    join public.shortages x on x.ref_id = d.session_id
  ),
  array[3000, 5000],
  'seed shortfalls become drawer shortages through close_drawer: 3000 and 5000'
);

select is(
  (
    select jsonb_build_array(app.iso(s.opened_at), app.iso(s.closed_at), s.opening_cash, s.cashier_id)
    from drawer_seed_days d
    join public.drawer_sessions s on s.id = d.session_id
    where d.day = date '2026-01-10'
  ),
  jsonb_build_array('2026-01-09T23:00:00.000Z', '2026-01-10T11:00:00.000Z', 200000, seed.scoped_id(1, 2)),
  'seed day 2026-01-10: SEED_ACTOR.cashier opens at 07:00 Manila (23:00Z prior day) with 200000 and closes at 19:00 Manila (11:00Z)'
);

select * from finish();
rollback;

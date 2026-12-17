begin;
create extension if not exists pgtap with schema extensions;

select plan(28);

create temp table core_fixtures (
  label text primary key,
  id uuid not null default gen_random_uuid(),
  code text
);

insert into core_fixtures (label, code)
values
  ('cashier', null),
  ('rider', null),
  ('customer', null),
  ('drawer', null),
  ('stranger', null),
  ('type_a', 'cc_a_' || substr(md5(random()::text), 1, 8)),
  ('type_b', 'cc_b_' || substr(md5(random()::text), 1, 8)),
  ('ref_move_1', null),
  ('ref_move_2', null),
  ('ref_move_3', null),
  ('ref_move_4', null),
  ('ref_draw_1', null),
  ('ref_draw_2', null),
  ('ref_draw_3', null),
  ('ref_draw_4', null),
  ('ref_deposit_1', null),
  ('ref_deposit_2', null),
  ('ref_deposit_3', null);

create function pg_temp.fixture_id(fixture_label text)
returns uuid
language sql
stable
as $$
  select f.id from core_fixtures f where f.label = fixture_label
$$;

create function pg_temp.fixture_code(fixture_label text)
returns text
language sql
stable
as $$
  select f.code from core_fixtures f where f.label = fixture_label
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
        'details', (error_message::jsonb ->> 'details')::jsonb,
        'status', error_detail::jsonb -> 'status'
      )
      else jsonb_build_object('state', error_state, 'message', error_message)
    end;
end;
$$;

create function pg_temp.as_definer_caller(p_id uuid)
returns void
language plpgsql
as $$
begin
  perform pg_temp.as_employee(p_id);
  set local role postgres;
end;
$$;

create function pg_temp.movements_of(ref uuid)
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'type', cm.type,
    'containerType', cm.container_type,
    'qty', cm.qty,
    'full', cm."full",
    'from', cm.from_location,
    'to', cm.to_location,
    'riderId', cm.rider_id,
    'customerId', cm.customer_id,
    'reason', cm.reason,
    'refType', cm.ref_type,
    'createdBy', cm.created_by,
    'createdAt', app.iso(cm.created_at)
  ) order by cm.type, cm.to_location), '[]'::jsonb)
  from public.container_movements cm
  where cm.ref_id = ref
$$;

create function pg_temp.deposits_of(ref uuid)
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'customerId', de.customer_id,
    'containerType', de.container_type,
    'qty', de.qty,
    'amount', de.amount,
    'kind', de.kind,
    'method', de.method,
    'tripId', de.trip_id,
    'drawerSessionId', de.drawer_session_id,
    'refType', de.ref_type,
    'createdBy', de.created_by,
    'createdAt', app.iso(de.created_at)
  ) order by de.container_type), '[]'::jsonb)
  from public.deposit_entries de
  where de.ref_id = ref
$$;

create function pg_temp.holdings_of(type_label text, as_of timestamptz default null)
returns jsonb
language sql
stable
as $$
  select coalesce(jsonb_agg(jsonb_build_array(h.location_kind, h.location_id, h."full", h.empty) order by h.location_kind), '[]'::jsonb)
  from app.container_holdings(as_of) h
  where h.container_type = pg_temp.fixture_code(type_label)
$$;

do $$
declare
  fixture record;
begin
  for fixture in select f.id, f.label from core_fixtures f where f.label in ('cashier', 'rider') loop
    perform app.auth_user_create(fixture.id, 'Core_' || fixture.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || fixture.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select f.id, u.email, date '2026-01-05', initcap(f.label), 'Core'
from core_fixtures f
join auth.users u on u.id = f.id;

insert into public.employee_roles (employee_id, role)
values (pg_temp.fixture_id('cashier'), 'cashier'), (pg_temp.fixture_id('rider'), 'rider');

insert into public.customers (id, first_name, last_name, phone, address)
values (pg_temp.fixture_id('customer'), 'Core', 'Customer', 'cc-' || substr(md5(random()::text), 1, 12), 'Core street');

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
values (pg_temp.fixture_id('drawer'), pg_temp.fixture_id('cashier'), timestamptz '2026-03-01 00:00:00Z', 0);

insert into public.container_types (code, deliverable, deposit_amount)
values (pg_temp.fixture_code('type_a'), true, 150), (pg_temp.fixture_code('type_b'), true, 150);

insert into public.container_movements (id, created_at, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, created_by)
values
  (gen_random_uuid(), timestamptz '2026-03-01 08:00:00Z', 'purchased', pg_temp.fixture_code('type_a'), 10, false, 'external', 'station', null, null, pg_temp.fixture_id('cashier')),
  (gen_random_uuid(), timestamptz '2026-03-01 09:00:00Z', 'filled', pg_temp.fixture_code('type_a'), 4, true, 'station', 'station', null, null, pg_temp.fixture_id('cashier')),
  (gen_random_uuid(), timestamptz '2026-03-01 10:00:00Z', 'to_rider', pg_temp.fixture_code('type_a'), 3, true, 'station', 'rider', pg_temp.fixture_id('rider'), null, pg_temp.fixture_id('cashier')),
  (gen_random_uuid(), timestamptz '2026-03-01 11:00:00Z', 'to_customer', pg_temp.fixture_code('type_a'), 2, true, 'rider', 'customer', pg_temp.fixture_id('rider'), pg_temp.fixture_id('customer'), pg_temp.fixture_id('cashier')),
  (gen_random_uuid(), timestamptz '2026-03-01 12:00:00Z', 'collected', pg_temp.fixture_code('type_a'), 2, false, 'customer', 'rider', pg_temp.fixture_id('rider'), pg_temp.fixture_id('customer'), pg_temp.fixture_id('cashier'));

select is(
  pg_temp.holdings_of('type_a'),
  jsonb_build_array(
    jsonb_build_array('station', null, 1, 6),
    jsonb_build_array('rider', pg_temp.fixture_id('rider'), 1, 2),
    jsonb_build_array('customer', pg_temp.fixture_id('customer'), 2, -2),
    jsonb_build_array('external', null, 0, -10)
  ),
  'container_holdings: purchased 10 empty ext->station, filled 4, to_rider 3 full, rider->customer 2 full, customer->rider 2 empty: station full 4-3=1 empty 10-4=6 (filled from-side counts as empty), rider full 3-2=1 empty +2, customer full 2 empty -2, external empty -10'
);

select is(
  pg_temp.holdings_of('type_a', timestamptz '2026-03-01 10:00:00Z'),
  jsonb_build_array(
    jsonb_build_array('station', null, 1, 6),
    jsonb_build_array('rider', pg_temp.fixture_id('rider'), 3, 0),
    jsonb_build_array('external', null, 0, -10)
  ),
  'container_holdings as_of 10:00 includes the 10:00 row (created_at <= as_of): station 1 full 6 empty, rider 3 full, no customer row yet'
);

select is(
  pg_temp.holdings_of('type_a', timestamptz '2026-03-01 08:30:00Z'),
  jsonb_build_array(
    jsonb_build_array('station', null, 0, 10),
    jsonb_build_array('external', null, 0, -10)
  ),
  'container_holdings as_of 08:30: only the purchase, station 0 full 10 empty, external -10 empty'
);

select is(
  pg_temp.holdings_of('type_a', timestamptz '2026-03-01 07:00:00Z'),
  '[]'::jsonb,
  'container_holdings as_of before the first movement: no rows'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(s.container_type, s."full", s.empty) order by s.ordinality)
    from app.station_holdings() with ordinality s
    where s.container_type in (pg_temp.fixture_code('type_a'), pg_temp.fixture_code('type_b'))
  ),
  jsonb_build_array(
    jsonb_build_array(pg_temp.fixture_code('type_a'), 1, 6),
    jsonb_build_array(pg_temp.fixture_code('type_b'), 0, 0)
  ),
  'station_holdings: one row per container type ordered by code, type with no movements coalesces to 0 full 0 empty'
);

select is(
  (
    select jsonb_build_array(s."full", s.empty)
    from app.station_holdings(timestamptz '2026-03-01 08:30:00Z') s
    where s.container_type = pg_temp.fixture_code('type_a')
  ),
  '[0, 10]'::jsonb,
  'station_holdings as_of 08:30: station holds the 10 purchased empties'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('cashier'));
select set_config('wrs.now', '2026-04-01T02:00:00.000Z', true);

select set_config(
  'core_test.move_id',
  app.move(pg_temp.fixture_code('type_b'), 2, false, 'customer', pg_temp.fixture_id('customer'), 'rider', pg_temp.fixture_id('rider'), 'collected', 'delivery', pg_temp.fixture_id('ref_move_1'), 'Dented')::text,
  true
);

select is(
  (select cm.ref_id from public.container_movements cm where cm.id = current_setting('core_test.move_id')::uuid),
  pg_temp.fixture_id('ref_move_1'),
  'move returns the id of the row it inserted'
);

select is(
  pg_temp.movements_of(pg_temp.fixture_id('ref_move_1')),
  jsonb_build_array(jsonb_build_object(
    'type', 'collected', 'containerType', pg_temp.fixture_code('type_b'), 'qty', 2, 'full', false, 'from', 'customer', 'to', 'rider',
    'riderId', pg_temp.fixture_id('rider'), 'customerId', pg_temp.fixture_id('customer'), 'reason', 'Dented', 'refType', 'delivery',
    'createdBy', pg_temp.fixture_id('cashier'), 'createdAt', '2026-04-01T02:00:00.000Z'
  )),
  'move customer->rider: riderId from to.id, customerId from from.id, reason kept, createdBy actor, createdAt app.now()'
);

select app.move(pg_temp.fixture_code('type_b'), 1, true, 'rider', pg_temp.fixture_id('rider'), 'customer', pg_temp.fixture_id('customer'), 'to_customer', 'delivery', pg_temp.fixture_id('ref_move_2'));

select is(
  pg_temp.movements_of(pg_temp.fixture_id('ref_move_2')) -> 0 -> 'riderId',
  to_jsonb(pg_temp.fixture_id('rider')),
  'move rider->customer: riderId taken from from.id'
);

select is(
  pg_temp.movements_of(pg_temp.fixture_id('ref_move_2')) -> 0 -> 'reason',
  'null'::jsonb,
  'move without reason stores null (reason ?? null)'
);

select app.move(pg_temp.fixture_code('type_b'), 1, false, 'station', null, 'external', null, 'lost', 'manual', pg_temp.fixture_id('ref_move_3'), 'Lost');

select is(
  (select jsonb_build_array(m -> 'riderId', m -> 'customerId') from jsonb_array_elements(pg_temp.movements_of(pg_temp.fixture_id('ref_move_3'))) m),
  '[null, null]'::jsonb,
  'move station->external: no rider or customer side, both ids null'
);

select app.move(pg_temp.fixture_code('type_b'), 1, true, 'rider', null, 'rider', pg_temp.fixture_id('rider'), 'to_rider', 'manual', pg_temp.fixture_id('ref_move_4'));

select is(
  pg_temp.movements_of(pg_temp.fixture_id('ref_move_4')) -> 0 -> 'riderId',
  'null'::jsonb,
  'move idAt precedence: from.kind matches first, so from.id (null) wins over to.id'
);

select lives_ok(
  format('select app.lock_container_type(%L)', pg_temp.fixture_code('type_a')),
  'lock_container_type on an existing code locks and returns'
);

select is(
  pg_temp.error_of($$select app.lock_container_type('zz_missing')$$),
  '{"state":"PGRST","code":"reference.not_found","message":"Container type zz_missing does not exist.","details":{"field":"containerType"},"status":422}'::jsonb,
  'lock_container_type on an unknown code raises 422 reference.not_found with field containerType'
);

select app.draw_full(pg_temp.fixture_code('type_a'), 1, 'rider', pg_temp.fixture_id('rider'), 'to_rider', 'trip', pg_temp.fixture_id('ref_draw_1'));

select is(
  pg_temp.movements_of(pg_temp.fixture_id('ref_draw_1')),
  jsonb_build_array(jsonb_build_object(
    'type', 'to_rider', 'containerType', pg_temp.fixture_code('type_a'), 'qty', 1, 'full', true, 'from', 'station', 'to', 'rider',
    'riderId', pg_temp.fixture_id('rider'), 'customerId', null, 'reason', null, 'refType', 'trip',
    'createdBy', pg_temp.fixture_id('cashier'), 'createdAt', '2026-04-01T02:00:00.000Z'
  )),
  'draw_full qty 1 with station full 1: qty > full is false, so no filled row, one full move station->rider'
);

select app.draw_full(pg_temp.fixture_code('type_a'), 4, 'customer', pg_temp.fixture_id('customer'), 'to_customer', 'walk_in_sale', pg_temp.fixture_id('ref_draw_2'));

select is(
  (select jsonb_agg(jsonb_build_array(m ->> 'type', (m ->> 'qty')::integer, (m ->> 'full')::boolean, m ->> 'from', m ->> 'to', m -> 'customerId')) from jsonb_array_elements(pg_temp.movements_of(pg_temp.fixture_id('ref_draw_2'))) m),
  jsonb_build_array(
    jsonb_build_array('to_customer', 4, true, 'station', 'customer', pg_temp.fixture_id('customer')),
    jsonb_build_array('filled', 4, true, 'station', 'station', null)
  ),
  'draw_full qty 4 with station full 0 empty 6: fills 4-0=4 station->station, then moves 4 full station->customer'
);

select is(
  (select jsonb_build_array(s."full", s.empty) from app.station_holdings() s where s.container_type = pg_temp.fixture_code('type_a')),
  '[0, 2]'::jsonb,
  'station after both draws: full 1-1+4-4=0, empty 6-4=2'
);

select is(
  pg_temp.error_of(format(
    'select app.draw_full(%L, 3, %L, %L, %L, %L, %L)',
    pg_temp.fixture_code('type_a'), 'rider', pg_temp.fixture_id('rider'), 'to_rider', 'trip', pg_temp.fixture_id('ref_draw_3')
  )),
  jsonb_build_object(
    'state', 'PGRST',
    'code', 'container.station_short',
    'message', format('Station holds only 2 %s container(s).', pg_temp.fixture_code('type_a')),
    'details', jsonb_build_object('containerType', pg_temp.fixture_code('type_a'), 'available', 2),
    'status', 422
  ),
  'draw_full qty 3 with station full 0 + empty 2 = 2: 3 > 2 raises 422 container.station_short with available 2'
);

select is(
  pg_temp.movements_of(pg_temp.fixture_id('ref_draw_3')),
  '[]'::jsonb,
  'draw_full station_short writes no movement'
);

select app.draw_full(pg_temp.fixture_code('type_a'), 2, 'rider', pg_temp.fixture_id('rider'), 'to_rider', 'trip', pg_temp.fixture_id('ref_draw_4'));

select is(
  (select jsonb_build_array(s."full", s.empty) from app.station_holdings() s where s.container_type = pg_temp.fixture_code('type_a')),
  '[0, 0]'::jsonb,
  'draw_full qty 2 = full 0 + empty 2 is not short: fills 2 then moves 2, station ends 0 full 0 empty'
);

select is(
  pg_temp.error_of($$select app.draw_full('zz_missing', 1, 'rider', null, 'to_rider', 'trip', null)$$) ->> 'code',
  'reference.not_found',
  'draw_full on an unknown container type raises reference.not_found from lock_container_type'
);

select app.record_deposit(
  pg_temp.fixture_id('customer'), 'collected', 'cash', null, pg_temp.fixture_id('drawer'), 'payment', pg_temp.fixture_id('ref_deposit_1'),
  jsonb_build_array(
    jsonb_build_object('containerType', pg_temp.fixture_code('type_a'), 'qty', 2, 'amount', 300),
    jsonb_build_object('containerType', pg_temp.fixture_code('type_b'), 'qty', 1, 'amount', 150)
  )
);

select is(
  pg_temp.deposits_of(pg_temp.fixture_id('ref_deposit_1')),
  jsonb_build_array(
    jsonb_build_object(
      'customerId', pg_temp.fixture_id('customer'), 'containerType', pg_temp.fixture_code('type_a'), 'qty', 2, 'amount', 300, 'kind', 'collected',
      'method', 'cash', 'tripId', null, 'drawerSessionId', pg_temp.fixture_id('drawer'), 'refType', 'payment',
      'createdBy', pg_temp.fixture_id('cashier'), 'createdAt', '2026-04-01T02:00:00.000Z'
    ),
    jsonb_build_object(
      'customerId', pg_temp.fixture_id('customer'), 'containerType', pg_temp.fixture_code('type_b'), 'qty', 1, 'amount', 150, 'kind', 'collected',
      'method', 'cash', 'tripId', null, 'drawerSessionId', pg_temp.fixture_id('drawer'), 'refType', 'payment',
      'createdBy', pg_temp.fixture_id('cashier'), 'createdAt', '2026-04-01T02:00:00.000Z'
    )
  ),
  'record_deposit writes one deposit_entries row per line (2 x 150 = 300, 1 x 150 = 150) with the shared kind, method, drawer session, ref and actor'
);

select app.record_deposit(
  pg_temp.fixture_id('customer'), 'refunded', null, null, null, 'container_return', pg_temp.fixture_id('ref_deposit_2'),
  jsonb_build_array(jsonb_build_object('containerType', pg_temp.fixture_code('type_a'), 'qty', -1, 'amount', -150))
);

select is(
  (select jsonb_build_array(d -> 'method', d -> 'tripId', d -> 'drawerSessionId', d -> 'qty', d -> 'amount', d -> 'kind') from jsonb_array_elements(pg_temp.deposits_of(pg_temp.fixture_id('ref_deposit_2'))) d),
  '[null, null, null, -1, -150, "refunded"]'::jsonb,
  'record_deposit with method, tripId and drawerSessionId absent stores null (?? null) and keeps the signed qty and amount as given'
);

select app.record_deposit(pg_temp.fixture_id('customer'), 'collected', 'cash', null, null, 'payment', pg_temp.fixture_id('ref_deposit_3'), '[]'::jsonb);

select is(
  pg_temp.deposits_of(pg_temp.fixture_id('ref_deposit_3')),
  '[]'::jsonb,
  'record_deposit with no lines writes nothing'
);

select pg_temp.as_definer_caller(pg_temp.fixture_id('stranger'));

select is(
  pg_temp.error_of(format(
    'select app.move(%L, 1, true, %L, null, %L, null, %L, %L, null)',
    pg_temp.fixture_code('type_b'), 'station', 'external', 'lost', 'manual'
  )) - 'details',
  '{"state":"PGRST","code":"unauthorized","message":"Your session has expired. Log in again.","status":401}'::jsonb,
  'move with no active employee raises 401 unauthorized (createdBy needs the actor)'
);

select is(
  pg_temp.error_of(format(
    'select app.record_deposit(%L, %L, null, null, null, %L, null, %L)',
    pg_temp.fixture_id('customer'), 'collected', 'payment', '[]'
  )) ->> 'code',
  'unauthorized',
  'record_deposit with no active employee raises 401 unauthorized'
);

select pg_temp.as_postgres();

select is(
  (
    select jsonb_object_agg(p.proname, jsonb_build_array(p.prosecdef, p.provolatile, p.proconfig))
    from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname in ('container_holdings', 'station_holdings', 'move', 'lock_container_type', 'draw_full', 'record_deposit')
  ),
  '{
    "container_holdings": [false, "s", ["search_path=\"\""]],
    "station_holdings": [false, "s", ["search_path=\"\""]],
    "move": [true, "v", ["search_path=\"\""]],
    "lock_container_type": [true, "v", ["search_path=\"\""]],
    "draw_full": [true, "v", ["search_path=\"\""]],
    "record_deposit": [true, "v", ["search_path=\"\""]]
  }'::jsonb,
  'holdings readers are stable security invoker, writers are volatile security definer, all pin search_path to empty'
);

select is(
  (
    select count(*) filter (where has_function_privilege(grantee.name, p.oid, 'execute'))
    from pg_proc p
    cross join (values ('anon'), ('authenticated'), ('public')) as grantee (name)
    where p.pronamespace = 'app'::regnamespace
      and p.proname in ('container_holdings', 'station_holdings', 'move', 'lock_container_type', 'draw_full', 'record_deposit')
  ),
  0::bigint,
  'no container core helper is executable by anon, authenticated or public'
);

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;

select plan(76);

create temp table cas_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into cas_ids (label) values (cid.label) on conflict do nothing;
  select i.id from cas_ids i where i.label = cid.label;
$$;

create temp table cas_token (value text not null);

insert into cas_token (value) values ('ca' || substr(md5(random()::text), 1, 10));

create function pg_temp.tok()
returns text
language sql
stable
as $$
  select t.value from cas_token t
$$;

create temp table cas_out (
  label text primary key,
  body jsonb
);

create function pg_temp.out(label text)
returns jsonb
language sql
stable
as $$
  select o.body from cas_out o where o.label = out.label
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
            'status', (error_detail::jsonb ->> 'status')::int,
            'message', error_message::jsonb ->> 'message'
          )
          || case
            when error_message::jsonb ->> 'details' is null then '{}'::jsonb
            else jsonb_build_object('details', (error_message::jsonb ->> 'details')::jsonb)
          end
        else jsonb_build_object('error', error_state, 'message', error_message)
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
    perform pg_temp.as_employee(pg_temp.cid(persona), active_role);
  end if;

  result := pg_temp.try(statement);

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.release(persona text, active_role text, label text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(release.persona, release.active_role, format('select api.release_customer(%L::uuid, %L::jsonb)', pg_temp.cid(release.label), release.body))
$$;

create function pg_temp.history(persona text, active_role text, label text, query jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(history.persona, history.active_role, format('select api.list_customer_ownerships(%L::uuid, %L::jsonb)', pg_temp.cid(history.label), history.query))
$$;

create function pg_temp.preview(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(preview.persona, preview.active_role, format('select api.preview_distribution(%L::jsonb)', preview.body))
$$;

create function pg_temp.assign(persona text, active_role text, body jsonb)
returns jsonb
language sql
as $$
  select pg_temp.rpc(assign.persona, assign.active_role, format('select ''"ok"''::jsonb from (select api.commit_distribution(%L::jsonb)) s', assign.body))
$$;

create function pg_temp.aging(persona text, active_role text)
returns jsonb
language sql
as $$
  select pg_temp.rpc(aging.persona, aging.active_role, 'select api.get_credit_aging()')
$$;

create function pg_temp.ids(variadic labels text[])
returns jsonb
language sql
as $$
  select jsonb_agg(pg_temp.cid(l.label) order by l.n)
  from unnest(labels) with ordinality as l (label, n)
$$;

create function pg_temp.pairs(variadic labels text[])
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'assignments',
    jsonb_agg(jsonb_build_object('customerId', pg_temp.cid(labels[2 * p.n - 1]), 'riderId', pg_temp.cid(labels[2 * p.n])) order by p.n)
  )
  from generate_series(1, cardinality(labels) / 2) as p (n)
$$;

create function pg_temp.pick(obj jsonb, variadic keys text[])
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_object_agg(k, coalesce(obj -> k, 'null'::jsonb)), '{}'::jsonb)
  from unnest(keys) as u (k)
$$;

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.forbidden()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'auth.role_forbidden', 'status', 403, 'message', 'Your role can''t do this.')
$$;

create function pg_temp.not_found()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'not_found', 'status', 404, 'message', 'Customer not found.')
$$;

create function pg_temp.rider_refused(field text, label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'error', 'reference.not_found',
    'status', 422,
    'message', 'The selected rider can''t take customers.',
    'details', jsonb_build_object('field', rider_refused.field, 'riderId', pg_temp.cid(rider_refused.label))
  )
$$;

create function pg_temp.customer_missing(field text, label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'error', 'reference.not_found',
    'status', 422,
    'message', 'The selected customer does not exist.',
    'details', jsonb_build_object('field', customer_missing.field, 'customerId', pg_temp.cid(customer_missing.label))
  )
$$;

create function pg_temp.same_rider(field text, label text, rider_name text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'error', 'reference.not_found',
    'status', 422,
    'message', same_rider.rider_name || ' already has this customer.',
    'details', jsonb_build_object('field', same_rider.field, 'riderId', pg_temp.cid(same_rider.label))
  )
$$;

create function pg_temp.ownerships(label text)
returns jsonb
language sql
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('event', o.event, 'riderId', o.rider_id, 'by', o.by_employee_id, 'createdAt', app.iso(o.created_at))
      order by o.created_at, o.event::text
    ),
    '[]'::jsonb
  )
  from public.customer_ownerships o
  where o.customer_id = pg_temp.cid(label)
$$;

create function pg_temp.ownership(event text, rider_label text, by_label text, created_at text default '2030-06-15T04:00:00.000Z')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'event', ownership.event,
    'riderId', case when ownership.rider_label is null then null else pg_temp.cid(ownership.rider_label) end,
    'by', pg_temp.cid(ownership.by_label),
    'createdAt', ownership.created_at
  )
$$;

create function pg_temp.rider_of(label text)
returns uuid
language sql
as $$
  select c.rider_id from public.customers c where c.id = pg_temp.cid(label)
$$;

create function pg_temp.full_name(label text)
returns text
language sql
as $$
  select app.full_name(e.first_name, e.last_name) from public.employees e where e.id = pg_temp.cid(label)
$$;

create function pg_temp.customer_name(label text)
returns text
language sql
as $$
  select app.full_name(c.first_name, c.last_name) from public.customers c where c.id = pg_temp.cid(label)
$$;

create function pg_temp.proposal(customer_label text, from_label text, to_label text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'customerId', pg_temp.cid(proposal.customer_label),
    'customerName', pg_temp.customer_name(proposal.customer_label),
    'fromRiderName', case when proposal.from_label is null then null else pg_temp.full_name(proposal.from_label) end,
    'toRiderId', pg_temp.cid(proposal.to_label),
    'toRiderName', pg_temp.full_name(proposal.to_label)
  )
$$;

create function pg_temp.history_item(label text, customer_label text, event text, rider_label text, by_label text, created_at text)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'id', pg_temp.cid(history_item.label),
    'customerId', pg_temp.cid(history_item.customer_label),
    'event', history_item.event,
    'riderId', case when history_item.rider_label is null then null else pg_temp.cid(history_item.rider_label) end,
    'riderName', case when history_item.rider_label is null then null else pg_temp.full_name(history_item.rider_label) end,
    'byId', pg_temp.cid(history_item.by_label),
    'byName', pg_temp.full_name(history_item.by_label),
    'createdAt', history_item.created_at
  )
$$;

create function pg_temp.mine_by_bucket(aging jsonb)
returns jsonb
language sql
as $$
  select jsonb_object_agg(
    bk.value ->> 'bucket',
    coalesce(
      (
        select jsonb_agg(i.label order by c.n)
        from jsonb_array_elements(bk.value -> 'customers') with ordinality as c (value, n)
        join cas_ids i on i.id = (c.value ->> 'id')::uuid
        where i.label like 'ag\_%'
      ),
      '[]'::jsonb
    )
  )
  from jsonb_array_elements(aging -> 'buckets') as bk
$$;

create temp table cas_people (
  label text primary key,
  role public.role not null,
  first_name text not null,
  last_name text not null,
  is_active boolean not null
);

insert into cas_people (label, role, first_name, last_name, is_active)
values
  ('owner', 'owner', 'Olive', pg_temp.tok(), true),
  ('owner_rider', 'owner', 'Opal', pg_temp.tok(), true),
  ('cashier', 'cashier', 'Cass', pg_temp.tok(), true),
  ('rider_a', 'rider', 'Ramon', pg_temp.tok(), true),
  ('rider_b', 'rider', 'Rita', pg_temp.tok(), true),
  ('rider_x', 'rider', 'Xena', pg_temp.tok(), true),
  ('rider_y', 'rider', 'Yuri', pg_temp.tok(), true),
  ('rider_z', 'rider', 'Zoe', pg_temp.tok(), true),
  ('rider_off', 'rider', 'Otto', pg_temp.tok(), false),
  ('washer', 'washer', 'Wade', pg_temp.tok(), true);

do $$
declare
  person record;
begin
  for person in select p.label from cas_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Cas_' || person.label || '_' || substr(md5(random()::text), 1, 8), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active)
select pg_temp.cid(p.label), 'Cas_' || p.label || '_' || substr(md5(random()::text), 1, 8), date '2026-01-05', p.first_name, p.last_name, p.is_active
from cas_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.cid(p.label), p.role
from cas_people p
union all
select pg_temp.cid('owner_rider'), 'rider';

insert into public.trips (id, rider_id, created_by, loaded_at)
values (pg_temp.cid('trip'), pg_temp.cid('rider_a'), pg_temp.cid('cashier'), '2030-04-01T00:00:00.000Z');

create temp table cas_customers (
  label text primary key,
  first_name text not null,
  last_name text not null,
  rider_label text,
  interval_days integer
);

insert into cas_customers (label, first_name, last_name, rider_label, interval_days)
values
  ('rel_open', 'Ona', pg_temp.tok(), null, 7),
  ('rel_early', 'Ela', pg_temp.tok(), 'rider_a', 7),
  ('rel_due', 'Dan', pg_temp.tok(), 'rider_a', 7),
  ('rel_over', 'Ovi', pg_temp.tok(), 'rider_a', 7),
  ('rel_never', 'Nev', pg_temp.tok(), 'rider_a', 7),
  ('rel_confirm', 'Cora', pg_temp.tok(), 'rider_a', 7),
  ('rel_rec', 'Rec', pg_temp.tok(), 'rider_a', 1),
  ('hist', 'Hilda', pg_temp.tok(), null, null),
  ('dx1', 'Dex', pg_temp.tok(), 'rider_x', null),
  ('dx2', 'Dax', pg_temp.tok(), 'rider_x', null),
  ('dy1', 'Dyl', pg_temp.tok(), 'rider_y', null),
  ('n1', 'Nia', pg_temp.tok(), null, null),
  ('n2', 'Nod', pg_temp.tok(), null, null),
  ('n3', 'Nox', pg_temp.tok(), null, null),
  ('ag_cur', 'Gus', pg_temp.tok() || 'cur', null, null),
  ('ag_fifo', 'Gus', pg_temp.tok() || 'fifo', null, null),
  ('ag_7a', 'Gus', 'Zeta' || pg_temp.tok(), null, null),
  ('ag_7b', 'Gus', 'alpha' || pg_temp.tok(), null, null),
  ('ag_7c', 'Gus', pg_temp.tok() || '7c', null, null),
  ('ag_15', 'Gus', pg_temp.tok() || '15', null, null),
  ('ag_30', 'Gus', pg_temp.tok() || '30', null, null),
  ('ag_paid', 'Gus', pg_temp.tok() || 'paid', null, null);

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status, delivery_interval_days)
select
  pg_temp.cid(c.label),
  c.first_name,
  c.last_name,
  pg_temp.tok() || '-' || c.label,
  'Purok ' || c.label,
  case when c.rider_label is null then null else pg_temp.cid(c.rider_label) end,
  'active',
  c.interval_days
from cas_customers c;

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at)
values
  (pg_temp.cid('d_early'), pg_temp.cid('trip'), pg_temp.cid('rel_early'), 100, 'cash', '2030-06-14T00:00:00.000Z'),
  (pg_temp.cid('d_due'), pg_temp.cid('trip'), pg_temp.cid('rel_due'), 100, 'cash', '2030-06-08T00:00:00.000Z'),
  (pg_temp.cid('d_over'), pg_temp.cid('trip'), pg_temp.cid('rel_over'), 100, 'cash', '2030-06-01T00:00:00.000Z'),
  (pg_temp.cid('d_confirm'), pg_temp.cid('trip'), pg_temp.cid('rel_confirm'), 100, 'cash', '2030-06-14T00:00:00.000Z'),
  (pg_temp.cid('d_rec'), pg_temp.cid('trip'), pg_temp.cid('rel_rec'), 100, 'cash', '2030-06-15T00:00:00.000Z');

insert into cas_ids (label, id)
select o.label, (p.prefix || '-0000-4000-8000-00000000000' || o.n)::uuid
from (values ('o1', 1), ('o2', 2), ('o3', 3)) as o (label, n)
cross join (select substr(md5(random()::text), 1, 8) as prefix) p;

insert into public.customer_ownerships (id, customer_id, event, rider_id, by_employee_id, created_at)
values
  (pg_temp.cid('o1'), pg_temp.cid('hist'), 'created', pg_temp.cid('rider_a'), pg_temp.cid('owner'), '2030-06-01T00:00:00.000Z'),
  (pg_temp.cid('o2'), pg_temp.cid('hist'), 'reassigned', pg_temp.cid('rider_b'), pg_temp.cid('owner'), '2030-06-10T00:00:00.000Z'),
  (pg_temp.cid('o3'), pg_temp.cid('hist'), 'released', null, pg_temp.cid('cashier'), '2030-06-10T00:00:00.000Z');

select set_config('wrs.now', '2030-06-15T04:00:00.000Z', true);

select is(
  pg_temp.release('washer', 'washer', 'rel_early', '{}'),
  pg_temp.forbidden(),
  'release_customer gate: washer -> 403 auth.role_forbidden'
);

select is(
  pg_temp.release('cashier', 'cashier', 'rel_early', '{}'),
  pg_temp.forbidden(),
  'release_customer gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.release('rider_a', 'rider', 'rel_early', '{}'),
  pg_temp.forbidden(),
  'release_customer gate: rider outside apply_op (wrs.mode unset = strict) -> 403 auth.role_forbidden, same as the route gate [owner]'
);

select is(
  pg_temp.release('cashier', 'owner', 'rel_early', '{}'),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'release_customer gate: cashier sending x-active-role owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.release('anon', null, 'rel_early', '{}') ->> 'error',
  '42501',
  'release_customer gate: anon has no execute -> 42501'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_early', '[]'),
  pg_temp.invalid('body'),
  'release_customer validation: body not an object -> 400 field body'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_early', '{"confirmEarly": "yes"}'),
  pg_temp.invalid('confirmEarly'),
  'release_customer validation: confirmEarly "yes" is not a boolean -> 400 field confirmEarly'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_early', '{"confirmEarly": null}'),
  pg_temp.invalid('confirmEarly'),
  'release_customer validation: confirmEarly null (z.boolean().optional() rejects null) -> 400 field confirmEarly'
);

select is(
  pg_temp.release('owner', 'owner', 'ghost', '{}'),
  pg_temp.not_found(),
  'release_customer: unknown id -> 404 not_found "Customer not found."'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_open', '{}'),
  pg_temp.rpc('owner', 'owner', format('select api.get_customer(%L::uuid)', pg_temp.cid('rel_open'))),
  'release_customer: riderId already null -> returns the customer unchanged (customer-assignment.ts:85-87)'
);

select is(
  pg_temp.ownerships('rel_open'),
  '[]'::jsonb,
  'release_customer: already open -> no ownership row'
);

select is(
  pg_temp.pick(pg_temp.release('owner', 'owner', 'rel_early', '{}'), 'riderId', 'riderName', 'nextDueOn', 'dueStatus'),
  '{"riderId": null, "riderName": null, "nextDueOn": "2030-06-21", "dueStatus": "not_due"}'::jsonb,
  'release_customer early without confirmEarly: delivered 2030-06-14 Manila + 7 days = nextDueOn 2030-06-21 > today 2030-06-15; TS never raises customer.release_not_due, so the release goes through and riderId is cleared'
);

select is(
  pg_temp.ownerships('rel_early'),
  jsonb_build_array(pg_temp.ownership('released_early', null, 'owner')),
  'release_customer early: isEarlyRelease("2030-06-21" > "2030-06-15") -> ownership released_early, riderId null, by actor, createdAt = wrs.now'
);

select is(
  pg_temp.pick(pg_temp.release('owner', 'owner', 'rel_due', '{}'), 'riderId', 'nextDueOn', 'dueStatus'),
  '{"riderId": null, "nextDueOn": "2030-06-15", "dueStatus": "due"}'::jsonb,
  'release_customer due today: delivered 2030-06-08 Manila + 7 = 2030-06-15, not > today'
);

select is(
  pg_temp.ownerships('rel_due'),
  jsonb_build_array(pg_temp.ownership('released', null, 'owner')),
  'release_customer due today: "2030-06-15" > "2030-06-15" is false -> released'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_over', '{}') ->> 'dueStatus',
  'overdue',
  'release_customer overdue: delivered 2030-06-01 + 7 = 2030-06-08 < today'
);

select is(
  pg_temp.ownerships('rel_over'),
  jsonb_build_array(pg_temp.ownership('released', null, 'owner')),
  'release_customer overdue: "2030-06-08" > "2030-06-15" is false -> released'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_never', '{}') -> 'nextDueOn',
  'null'::jsonb,
  'release_customer never delivered: nextDueOn null'
);

select is(
  pg_temp.ownerships('rel_never'),
  jsonb_build_array(pg_temp.ownership('released', null, 'owner')),
  'release_customer never delivered: isEarlyRelease(null) is false -> released'
);

select is(
  pg_temp.release('owner', 'owner', 'rel_confirm', '{"confirmEarly": true}') -> 'riderId',
  'null'::jsonb,
  'release_customer confirmEarly true: accepted and ignored, as in TS'
);

select is(
  pg_temp.ownerships('rel_confirm'),
  jsonb_build_array(pg_temp.ownership('released_early', null, 'owner')),
  'release_customer confirmEarly true: event still from isEarlyRelease (2030-06-21 > 2030-06-15) -> released_early'
);

select is(
  (select pg_temp.release('owner', 'owner', 'rel_early', '{}') -> 'riderId') || pg_temp.ownerships('rel_early'),
  jsonb_build_array(null, pg_temp.ownership('released_early', null, 'owner')),
  'release_customer twice: second call finds riderId null and writes no second ownership row'
);

select set_config('wrs.mode', 'record', true);

select is(
  pg_temp.rpc(
    'rider_a',
    'rider',
    format('select app.release_customer(%L::uuid, ''{}''::jsonb, ''2030-06-16T01:00:00.000Z''::timestamptz)', pg_temp.cid('rel_rec'))
  ) -> 'riderId',
  'null'::jsonb,
  'release_customer via apply_op: rider in wrs.mode record passes the gate and clears riderId'
);

select is(
  pg_temp.ownerships('rel_rec'),
  jsonb_build_array(pg_temp.ownership('released_early', null, 'rider_a', '2030-06-16T01:00:00.000Z')),
  'release_customer appliedAt: event from business now (delivered 2030-06-15 Manila + 1 = 2030-06-16 > 2030-06-15 -> released_early; at appliedAt 2030-06-16 09:00 Manila it would be released), row createdAt = appliedAt'
);

select is(
  current_setting('wrs.now', true),
  '2030-06-15T04:00:00.000Z',
  'release_customer appliedAt: wrs.now is restored to the business now after the ownership row'
);

select set_config('wrs.mode', '', true);

select is(
  pg_temp.history('cashier', 'cashier', 'hist', '{}'),
  pg_temp.forbidden(),
  'list_customer_ownerships gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.history('owner', 'owner', 'ghost', '{}'),
  pg_temp.not_found(),
  'list_customer_ownerships: unknown customer -> 404 not_found'
);

select is(
  pg_temp.history('owner', 'owner', 'ghost', '{"pageSize": 101}'),
  pg_temp.invalid('pageSize'),
  'list_customer_ownerships: pageSize 101 -> 400 field pageSize, before the customer lookup (zod runs first)'
);

select is(
  pg_temp.history('owner', 'owner', 'hist', '{"page": 0}'),
  pg_temp.invalid('page'),
  'list_customer_ownerships: page 0 -> 400 field page'
);

select is(
  pg_temp.history('owner', 'owner', 'hist', '{"page": 1, "pageSize": 2}'),
  jsonb_build_object(
    'items', jsonb_build_array(
      pg_temp.history_item('o3', 'hist', 'released', null, 'cashier', '2030-06-10T00:00:00.000Z'),
      pg_temp.history_item('o2', 'hist', 'reassigned', 'rider_b', 'owner', '2030-06-10T00:00:00.000Z')
    ),
    'total', 3,
    'page', 1,
    'pageSize', 2
  ),
  'list_customer_ownerships page 1 of 2: createdAt desc, id desc (o3 and o2 share 2030-06-10, o3 id > o2 id); riderName null for a release, byName from the actor'
);

select is(
  pg_temp.history('owner', 'owner', 'hist', '{"page": "2", "pageSize": "2"}'),
  jsonb_build_object(
    'items', jsonb_build_array(pg_temp.history_item('o1', 'hist', 'created', 'rider_a', 'owner', '2030-06-01T00:00:00.000Z')),
    'total', 3,
    'page', 2,
    'pageSize', 2
  ),
  'list_customer_ownerships page "2" (string, z.coerce) of size "2": skip 2 -> the oldest row only'
);

select is(
  (
    select jsonb_build_object(
      'ids', (select jsonb_agg(i.value -> 'id' order by i.n) from jsonb_array_elements(r.body -> 'items') with ordinality as i (value, n)),
      'total', r.body -> 'total',
      'page', r.body -> 'page',
      'pageSize', r.body -> 'pageSize'
    )
    from (select pg_temp.history('owner', 'owner', 'hist', '{}') as body) r
  ),
  jsonb_build_object('ids', pg_temp.ids('o3', 'o2', 'o1'), 'total', 3, 'page', 1, 'pageSize', 25),
  'list_customer_ownerships default query: page 1, pageSize 25, all 3 rows newest first'
);

select is(
  pg_temp.history('owner', 'owner', 'hist', '{"page": 3, "pageSize": 2}'),
  '{"items": [], "total": 3, "page": 3, "pageSize": 2}'::jsonb,
  'list_customer_ownerships past the last page: items [] and total still 3'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.list_customer_ownerships(%L::uuid)', pg_temp.cid('hist'))) -> 'total',
  '3'::jsonb,
  'list_customer_ownerships: query defaults to {} when omitted'
);

select is(
  pg_temp.preview('cashier', 'cashier', jsonb_build_object('customerIds', pg_temp.ids('n1'), 'riderIds', pg_temp.ids('rider_x'))),
  pg_temp.forbidden(),
  'preview_distribution gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.preview('owner', 'owner', '[]'),
  pg_temp.invalid('body'),
  'preview_distribution validation: body not an object -> 400 field body'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('riderIds', pg_temp.ids('rider_x'))),
  pg_temp.invalid('customerIds'),
  'preview_distribution validation: customerIds missing -> 400 field customerIds'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', '[]'::jsonb, 'riderIds', pg_temp.ids('rider_x'))),
  pg_temp.invalid('customerIds'),
  'preview_distribution validation: customerIds [] (min 1) -> 400 field customerIds'
);

select is(
  pg_temp.preview('owner', 'owner', '{"customerIds": ["nope"], "riderIds": []}'),
  pg_temp.invalid('customerIds'),
  'preview_distribution validation: customerIds ["nope"] and riderIds [] both invalid -> customerIds reported first'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1'), 'riderIds', '[]'::jsonb)),
  pg_temp.invalid('riderIds'),
  'preview_distribution validation: riderIds [] (min 1) -> 400 field riderIds'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1'), 'riderIds', '[123]'::jsonb)),
  pg_temp.invalid('riderIds'),
  'preview_distribution validation: riderIds [123] (not a uuid string) -> 400 field riderIds'
);

select is(
  pg_temp.preview('owner_rider', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1'), 'riderIds', pg_temp.ids('rider_x', 'owner_rider'))),
  pg_temp.rider_refused('riderIds', 'owner_rider'),
  'preview_distribution: actor in riderIds (an active owner+rider) -> 422 reference.not_found {field riderIds, riderId actor} (customer-assignment.ts:31-33)'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1'), 'riderIds', pg_temp.ids('rider_x', 'rider_off'))),
  pg_temp.rider_refused('riderIds', 'rider_off'),
  'preview_distribution: inactive rider -> 422 with field remapped from riderId to riderIds (customer-assignment.ts:37-41)'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1'), 'riderIds', pg_temp.ids('rider_x', 'washer'))),
  pg_temp.rider_refused('riderIds', 'washer'),
  'preview_distribution: non-rider (washer) -> 422 {field riderIds, riderId washer}'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('ghost'), 'riderIds', pg_temp.ids('rider_off'))),
  pg_temp.rider_refused('riderIds', 'rider_off'),
  'preview_distribution: riders are checked before customers (loadTargets then loadCustomers)'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1', 'ghost'), 'riderIds', pg_temp.ids('rider_x'))),
  pg_temp.customer_missing('customerIds', 'ghost'),
  'preview_distribution: unknown customer -> 422 reference.not_found "The selected customer does not exist." {field customerIds, customerId}'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('dx1'), 'riderIds', pg_temp.ids('rider_x'))),
  pg_temp.same_rider('riderIds', 'rider_x', pg_temp.full_name('rider_x')),
  'preview_distribution: the only rider already holds the customer -> 422 "<rider> already has this customer." {field riderIds, riderId}'
);

select is(
  pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('n1', 'n2', 'n3'), 'riderIds', pg_temp.ids('rider_z', 'rider_y', 'rider_z'))),
  jsonb_build_array(
    pg_temp.proposal('n1', null, 'rider_z'),
    pg_temp.proposal('n2', null, 'rider_z'),
    pg_temp.proposal('n3', null, 'rider_y')
  ),
  'preview_distribution duplicate rider ids share one load (Map by id): loads z 0, y 1; n1 -> z (z 1); n2 z 1 vs y 1 tie keeps first -> z (z 2); n3 z 2 vs y 1 -> y'
);

insert into cas_out (label, body)
values ('proposal', pg_temp.preview('owner', 'owner', jsonb_build_object('customerIds', pg_temp.ids('dx1', 'n1', 'n2', 'dy1'), 'riderIds', pg_temp.ids('rider_x', 'rider_y', 'rider_z'))));

select is(
  pg_temp.out('proposal'),
  jsonb_build_array(
    pg_temp.proposal('dx1', 'rider_x', 'rider_z'),
    pg_temp.proposal('n1', null, 'rider_y'),
    pg_temp.proposal('n2', null, 'rider_z'),
    pg_temp.proposal('dy1', 'rider_y', 'rider_x')
  ),
  'preview_distribution worked case: loads x 2, y 1, z 0; dx1 skips x, y 1 vs z 0 -> z (z 1); n1 x 2, y 1, z 1 tie keeps y (y 2); n2 x 2, y 2, z 1 -> z (z 2); dy1 skips y, x 2 vs z 2 tie keeps x'
);

select is(
  jsonb_build_array(pg_temp.rider_of('n1'), pg_temp.rider_of('dx1')) || pg_temp.ownerships('n1'),
  jsonb_build_array(null, pg_temp.cid('rider_x')),
  'preview_distribution writes nothing: n1 still open, dx1 still with rider_x, no ownership rows'
);

select is(
  pg_temp.assign('cashier', 'cashier', pg_temp.pairs('n1', 'rider_x')),
  pg_temp.forbidden(),
  'commit_distribution gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.assign('owner', 'owner', '{}'),
  pg_temp.invalid('assignments'),
  'commit_distribution validation: assignments missing -> 400 field assignments'
);

select is(
  pg_temp.assign('owner', 'owner', '{"assignments": []}'),
  pg_temp.invalid('assignments'),
  'commit_distribution validation: assignments [] (min 1) -> 400 field assignments'
);

select is(
  pg_temp.assign('owner', 'owner', jsonb_build_object('assignments', jsonb_build_array(jsonb_build_object('customerId', pg_temp.cid('n1'))))),
  pg_temp.invalid('assignments'),
  'commit_distribution validation: an assignment without riderId -> 400 field assignments'
);

select is(
  pg_temp.assign('owner', 'owner', '{"assignments": ["x"]}'),
  pg_temp.invalid('assignments'),
  'commit_distribution validation: an assignment that is not an object -> 400 field assignments'
);

select is(
  pg_temp.assign('owner_rider', 'owner', pg_temp.pairs('n1', 'owner_rider')),
  pg_temp.rider_refused('assignments', 'owner_rider'),
  'commit_distribution: actor as target rider -> 422 reference.not_found {field assignments, riderId actor}'
);

select is(
  pg_temp.assign('owner', 'owner', pg_temp.pairs('n1', 'rider_x', 'n2', 'rider_off')),
  pg_temp.rider_refused('assignments', 'rider_off'),
  'commit_distribution: inactive rider -> 422 {field assignments, riderId rider_off}'
);

select is(
  pg_temp.assign('owner', 'owner', pg_temp.pairs('n1', 'rider_x', 'ghost', 'rider_y')),
  pg_temp.customer_missing('assignments', 'ghost'),
  'commit_distribution: unknown customer -> 422 "The selected customer does not exist." {field assignments, customerId}'
);

select is(
  pg_temp.assign('owner', 'owner', pg_temp.pairs('n1', 'rider_x', 'dy1', 'rider_y')),
  pg_temp.same_rider('assignments', 'rider_y', pg_temp.full_name('rider_y')),
  'commit_distribution: dy1 to its current rider -> 422 "<rider> already has this customer." {field assignments, riderId}'
);

select is(
  jsonb_build_array(pg_temp.rider_of('n1')) || pg_temp.ownerships('n1'),
  jsonb_build_array(null),
  'commit_distribution is all-or-nothing: the failed call left n1 open with no ownership row'
);

select is(
  pg_temp.assign(
    'owner',
    'owner',
    jsonb_build_object(
      'assignments',
      (
        select jsonb_agg(jsonb_build_object('customerId', p.value -> 'customerId', 'riderId', p.value -> 'toRiderId') order by p.n)
        from jsonb_array_elements(pg_temp.out('proposal')) with ordinality as p (value, n)
      )
    )
  ),
  '"ok"'::jsonb,
  'commit_distribution worked case: the preview proposal is accepted and the call returns void'
);

select is(
  jsonb_build_array(pg_temp.rider_of('dx1'), pg_temp.rider_of('n1'), pg_temp.rider_of('n2'), pg_temp.rider_of('dy1')),
  (select jsonb_agg(p.value -> 'toRiderId' order by p.n) from jsonb_array_elements(pg_temp.out('proposal')) with ordinality as p (value, n)),
  'commit_distribution worked case: every customer now has the rider the preview proposed (dx1 z, n1 y, n2 z, dy1 x)'
);

select is(
  pg_temp.ownerships('dx1') || pg_temp.ownerships('n1') || pg_temp.ownerships('n2') || pg_temp.ownerships('dy1'),
  jsonb_build_array(
    pg_temp.ownership('reassigned', 'rider_z', 'owner'),
    pg_temp.ownership('assigned', 'rider_y', 'owner'),
    pg_temp.ownership('assigned', 'rider_z', 'owner'),
    pg_temp.ownership('reassigned', 'rider_x', 'owner')
  ),
  'commit_distribution worked case: had a rider -> reassigned, was open -> assigned; by actor at wrs.now'
);

select is(
  pg_temp.assign('owner', 'owner', pg_temp.pairs('n3', 'rider_x', 'n3', 'rider_y')),
  '"ok"'::jsonb,
  'commit_distribution same customer twice in one call is accepted (no dedupe in TS)'
);

select is(
  jsonb_build_array(pg_temp.rider_of('n3'))
  || (
    select jsonb_agg(o.event::text || ':' || case o.rider_id when pg_temp.cid('rider_x') then 'x' when pg_temp.cid('rider_y') then 'y' end order by 1)
    from public.customer_ownerships o
    where o.customer_id = pg_temp.cid('n3')
  ),
  jsonb_build_array(pg_temp.cid('rider_y'), 'assigned:x', 'assigned:y'),
  'commit_distribution same customer twice: both events come from the locked snapshot (riderId null -> assigned, assigned); the last assignment wins'
);

select is(
  pg_temp.aging('cashier', 'cashier'),
  pg_temp.forbidden(),
  'get_credit_aging gate: cashier -> 403 auth.role_forbidden (route roles [owner])'
);

select is(
  pg_temp.aging('rider_a', 'rider'),
  pg_temp.forbidden(),
  'get_credit_aging gate: rider -> 403 auth.role_forbidden'
);

insert into cas_out (label, body)
values ('aging_before', pg_temp.aging('owner', 'owner'));

insert into public.deliveries (id, trip_id, customer_id, amount, payment_type, created_at)
values
  (pg_temp.cid('g_cur'), pg_temp.cid('trip'), pg_temp.cid('ag_cur'), 300, 'credit', '2030-06-12T00:00:00.000Z'),
  (pg_temp.cid('g_fifo_old'), pg_temp.cid('trip'), pg_temp.cid('ag_fifo'), 300, 'credit', '2030-05-01T00:00:00.000Z'),
  (pg_temp.cid('g_fifo_new'), pg_temp.cid('trip'), pg_temp.cid('ag_fifo'), 300, 'credit', '2030-06-10T00:00:00.000Z'),
  (pg_temp.cid('g_7a'), pg_temp.cid('trip'), pg_temp.cid('ag_7a'), 500, 'credit', '2030-06-08T00:00:00.000Z'),
  (pg_temp.cid('g_7b'), pg_temp.cid('trip'), pg_temp.cid('ag_7b'), 200, 'credit', '2030-06-08T00:00:00.000Z'),
  (pg_temp.cid('g_7c'), pg_temp.cid('trip'), pg_temp.cid('ag_7c'), 100, 'credit', '2030-06-05T00:00:00.000Z'),
  (pg_temp.cid('g_15'), pg_temp.cid('trip'), pg_temp.cid('ag_15'), 1000, 'credit', '2030-05-31T00:00:00.000Z'),
  (pg_temp.cid('g_30'), pg_temp.cid('trip'), pg_temp.cid('ag_30'), 700, 'credit', '2030-05-01T00:00:00.000Z'),
  (pg_temp.cid('g_paid'), pg_temp.cid('trip'), pg_temp.cid('ag_paid'), 400, 'credit', '2030-05-01T00:00:00.000Z');

insert into public.payments (id, customer_id, amount, collected_by, source, trip_id, created_at)
values
  (pg_temp.cid('p_fifo'), pg_temp.cid('ag_fifo'), 300, pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip'), '2030-06-11T00:00:00.000Z'),
  (pg_temp.cid('p_30'), pg_temp.cid('ag_30'), 200, pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip'), '2030-06-11T00:00:00.000Z'),
  (pg_temp.cid('p_paid'), pg_temp.cid('ag_paid'), 400, pg_temp.cid('rider_a'), 'trip', pg_temp.cid('trip'), '2030-06-11T00:00:00.000Z');

insert into cas_out (label, body)
values ('aging_after', pg_temp.aging('owner', 'owner'));

select is(
  (
    select jsonb_agg(b.value ->> 'bucket' order by b.n)
    from jsonb_array_elements(pg_temp.out('aging_after') -> 'buckets') with ordinality as b (value, n)
  ),
  '["current", "7", "15", "30+"]'::jsonb,
  'get_credit_aging: four buckets in BUCKETS order current, 7, 15, 30+'
);

select is(
  (
    select jsonb_object_agg(a.value ->> 'bucket', (a.value ->> 'total')::bigint - (b.value ->> 'total')::bigint)
    from jsonb_array_elements(pg_temp.out('aging_after') -> 'buckets') with ordinality as a (value, n)
    join jsonb_array_elements(pg_temp.out('aging_before') -> 'buckets') with ordinality as b (value, n) on b.n = a.n
  )
  || jsonb_build_object('grandTotal', (pg_temp.out('aging_after') ->> 'grandTotal')::bigint - (pg_temp.out('aging_before') ->> 'grandTotal')::bigint),
  '{"current": 600, "7": 800, "15": 1000, "30+": 500, "grandTotal": 2900}'::jsonb,
  'get_credit_aging worked totals (today 2030-06-15): current = ag_cur 300 (3 days) + ag_fifo 300 (FIFO: payment 300 clears the 05-01 debt, oldest unpaid 06-10, 5 days); 7 = 500 + 200 (8 Jun, 7 days) + 100 (5 Jun, 10 days); 15 = 1000 (31 May, 15 days); 30+ = 700 - 200 paid = 500 (1 May, 45 days); ag_paid balance 0 excluded; grandTotal 2900'
);

select is(
  pg_temp.mine_by_bucket(pg_temp.out('aging_after')),
  '{"current": ["ag_fifo", "ag_cur"], "7": ["ag_7c", "ag_7b", "ag_7a"], "15": ["ag_15"], "30+": ["ag_30"]}'::jsonb,
  'get_credit_aging order: oldestUnpaidOn asc (06-10 before 06-12; 06-05 before 06-08), then lastName localeCompare ("alpha…" before "Zeta…", which byte order would reverse); ag_paid absent'
);

select ok(
  (
    select bool_and(
      (b.value ->> 'total')::bigint = (
        select coalesce(sum((c.value ->> 'creditBalance')::bigint), 0)
        from jsonb_array_elements(b.value -> 'customers') as c
      )
    )
    and (pg_temp.out('aging_after') ->> 'grandTotal')::bigint = sum((b.value ->> 'total')::bigint)
    from jsonb_array_elements(pg_temp.out('aging_after') -> 'buckets') as b
  ),
  'get_credit_aging: every bucket total = sum of its customers creditBalance, grandTotal = sum of bucket totals'
);

select is(
  (
    select c.value
    from jsonb_array_elements(pg_temp.out('aging_after') -> 'buckets') as b, jsonb_array_elements(b.value -> 'customers') as c
    where c.value ->> 'id' = pg_temp.cid('ag_30')::text
  ),
  pg_temp.rpc('owner', 'owner', format('select api.get_customer(%L::uuid)', pg_temp.cid('ag_30'))),
  'get_credit_aging: each entry is the full TCustomer (same as get_customer)'
);

select is(
  pg_temp.pick(pg_temp.rpc('owner', 'owner', format('select api.get_customer(%L::uuid)', pg_temp.cid('ag_30'))), 'creditBalance', 'agingBucket'),
  '{"creditBalance": 500, "agingBucket": "30+"}'::jsonb,
  'get_credit_aging: ag_30 creditBalance 700 - 200 = 500 in bucket 30+'
);

select is(
  (
    select jsonb_object_agg(p.proname, jsonb_build_array(p.prosecdef, p.provolatile, coalesce(p.proconfig, '{}')))
    from pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname in (
        'distribution_id_list', 'distribution_targets', 'distribution_customers', 'raise_same_rider',
        'release_customer', 'list_customer_ownerships', 'preview_distribution', 'commit_distribution', 'get_credit_aging'
      )
  ),
  '{
    "distribution_id_list": [false, "s", ["search_path=\"\""]],
    "distribution_targets": [true, "s", ["search_path=\"\""]],
    "distribution_customers": [true, "v", ["search_path=\"\""]],
    "raise_same_rider": [false, "s", ["search_path=\"\""]],
    "release_customer": [true, "v", ["search_path=\"\""]],
    "list_customer_ownerships": [true, "s", ["search_path=\"\""]],
    "preview_distribution": [true, "s", ["search_path=\"\""]],
    "commit_distribution": [true, "v", ["search_path=\"\""]],
    "get_credit_aging": [true, "s", ["search_path=\"\""]]
  }'::jsonb,
  'app functions: [security definer, volatility, search_path = ""]'
);

select is(
  (
    select jsonb_object_agg(p.proname, jsonb_build_array(p.prosecdef, p.provolatile, format_type(p.prorettype, null), coalesce(p.proconfig, '{}')))
    from pg_proc p
    where p.pronamespace = 'api'::regnamespace
      and p.proname in ('release_customer', 'list_customer_ownerships', 'preview_distribution', 'commit_distribution', 'get_credit_aging')
  ),
  '{
    "release_customer": [false, "v", "jsonb", ["search_path=\"\""]],
    "list_customer_ownerships": [false, "s", "jsonb", ["search_path=\"\""]],
    "preview_distribution": [false, "s", "jsonb", ["search_path=\"\""]],
    "commit_distribution": [false, "v", "void", ["search_path=\"\""]],
    "get_credit_aging": [false, "s", "jsonb", ["search_path=\"\""]]
  }'::jsonb,
  'api wrappers: security invoker, volatility equal to the app function, jsonb (void for commit_distribution), search_path = ""'
);

select is(
  (
    select jsonb_object_agg(f, jsonb_build_array(has_function_privilege('authenticated', f, 'execute'), has_function_privilege('anon', f, 'execute')))
    from unnest(array[
      'api.release_customer(uuid, jsonb)', 'api.list_customer_ownerships(uuid, jsonb)', 'api.preview_distribution(jsonb)',
      'api.commit_distribution(jsonb)', 'api.get_credit_aging()',
      'app.release_customer(uuid, jsonb, timestamptz)', 'app.list_customer_ownerships(uuid, jsonb)', 'app.preview_distribution(jsonb)',
      'app.commit_distribution(jsonb)', 'app.get_credit_aging()',
      'app.distribution_id_list(jsonb, text, text)', 'app.distribution_targets(uuid[], text)',
      'app.distribution_customers(uuid[], text, boolean)', 'app.raise_same_rider(text, uuid, text)'
    ]) as u (f)
  ),
  '{
    "api.release_customer(uuid, jsonb)": [true, false],
    "api.list_customer_ownerships(uuid, jsonb)": [true, false],
    "api.preview_distribution(jsonb)": [true, false],
    "api.commit_distribution(jsonb)": [true, false],
    "api.get_credit_aging()": [true, false],
    "app.release_customer(uuid, jsonb, timestamptz)": [true, false],
    "app.list_customer_ownerships(uuid, jsonb)": [true, false],
    "app.preview_distribution(jsonb)": [true, false],
    "app.commit_distribution(jsonb)": [true, false],
    "app.get_credit_aging()": [true, false],
    "app.distribution_id_list(jsonb, text, text)": [false, false],
    "app.distribution_targets(uuid[], text)": [false, false],
    "app.distribution_customers(uuid[], text, boolean)": [false, false],
    "app.raise_same_rider(text, uuid, text)": [false, false]
  }'::jsonb,
  'execute: authenticated on the 5 api wrappers and the app functions they call; internal helpers and anon get nothing'
);

select * from finish();
rollback;

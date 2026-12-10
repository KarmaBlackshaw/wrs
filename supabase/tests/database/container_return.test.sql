begin;
create extension if not exists pgtap with schema extensions;

select plan(71);

create temp table cr_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into cr_ids (label) values (did.label) on conflict do nothing;
  select i.id from cr_ids i where i.label = did.label;
$$;

create temp table cr_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from cr_results r where r.label = res.label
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

create function pg_temp.call(fn text, body jsonb, persona text default 'alpha', active_role text default 'cashier')
returns jsonb
language sql
as $$
  select pg_temp.rpc(call.persona, call.active_role, format('select api.%s(%L)', call.fn, call.body))
$$;

create function pg_temp.body(customer text, lines jsonb)
returns jsonb
language sql
as $$
  select jsonb_build_object('customerId', pg_temp.did(body.customer), 'lines', body.lines)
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

create function pg_temp.hold(customer text, container_type text, qty integer)
returns void
language sql
as $$
  insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, customer_id, ref_type, ref_id, created_by)
  values (gen_random_uuid(), 'to_customer', hold.container_type, hold.qty, true, 'station', 'customer', pg_temp.did(hold.customer), 'pgtap', gen_random_uuid(), pg_temp.did('alpha'));
$$;

create function pg_temp.hand_back(customer text, container_type text, qty integer)
returns void
language sql
as $$
  insert into public.container_movements (id, type, container_type, qty, "full", from_location, to_location, customer_id, ref_type, ref_id, created_by)
  values (gen_random_uuid(), 'returned', hand_back.container_type, hand_back.qty, false, 'customer', 'station', pg_temp.did(hand_back.customer), 'pgtap', gen_random_uuid(), pg_temp.did('alpha'));
$$;

create function pg_temp.deposit(customer text, container_type text, kind text, qty integer, amount integer)
returns void
language sql
as $$
  insert into public.deposit_entries (id, customer_id, container_type, qty, amount, kind, created_by, ref_type, ref_id)
  values (gen_random_uuid(), pg_temp.did(deposit.customer), deposit.container_type, deposit.qty, deposit.amount, deposit.kind::public.deposit_entry_kind, pg_temp.did('alpha'), 'pgtap', gen_random_uuid());
$$;

create function pg_temp.return_rows(customer text)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(jsonb_build_array(m.container_type, m.qty) order by m.container_type), '[]'::jsonb)
  from public.container_movements m
  where m.customer_id = pg_temp.did(return_rows.customer) and m.ref_type = 'container_return'
$$;

create function pg_temp.refund_rows(customer text)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(jsonb_build_array(d.container_type, d.qty, d.amount) order by d.container_type), '[]'::jsonb)
  from public.deposit_entries d
  where d.customer_id = pg_temp.did(refund_rows.customer) and d.ref_type = 'container_return'
$$;

create function pg_temp.held(customer text, container_type text)
returns bigint
language sql
as $$
  select coalesce(sum(h."full" + h.empty), 0)
  from app.container_holdings() h
  where h.location_kind = 'customer' and h.location_id = pg_temp.did(held.customer) and h.container_type = held.container_type
$$;

create temp table cr_people (
  label text primary key,
  role public.role not null,
  username text not null
);

insert into cr_people (label, role, username)
select p.label, p.role::public.role, 'Ret_' || p.label || '_' || substr(md5(random()::text), 1, 8)
from (values
  ('alpha', 'cashier'),
  ('bravo', 'cashier'),
  ('boss', 'owner')
) as p (label, role);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from cr_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from cr_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), p.role
from cr_people p;

insert into public.container_types (code, deliverable, deposit_amount)
values ('round', true, 20000), ('slim', false, 15000)
on conflict (code) do update set deposit_amount = excluded.deposit_amount;

insert into public.customers (id, first_name, last_name, phone, address, deposit_waived)
select pg_temp.did(c.label), 'Return', initcap(c.label), '09' || lpad(floor(random() * 1000000000)::bigint::text, 9, '0'), 'Test address', c.is_waived
from (values
  ('a', false),
  ('b', true),
  ('c', false),
  ('d', false),
  ('e', false),
  ('f', false)
) as c (label, is_waived);

select pg_temp.hold('a', 'round', 7);
select pg_temp.hand_back('a', 'round', 2);
select pg_temp.hold('a', 'slim', 2);
select pg_temp.deposit('a', 'round', 'collected', 3, 60000);
select pg_temp.deposit('a', 'round', 'refunded', 1, 20000);
select pg_temp.deposit('a', 'slim', 'collected', 2, 30000);
select pg_temp.deposit('a', 'slim', 'waived', 1, 7777);
select pg_temp.deposit('a', 'slim', 'forfeited', 1, 5000);

select pg_temp.hold('b', 'round', 2);
select pg_temp.deposit('b', 'round', 'collected', 1, 20000);

select pg_temp.hold('c', 'slim', 1);
select pg_temp.deposit('c', 'slim', 'collected', 1, 10000);
select pg_temp.deposit('c', 'slim', 'refunded', 2, 30000);

select pg_temp.hold('e', 'round', 2);
select pg_temp.hold('e', 'slim', 1);
select pg_temp.deposit('e', 'round', 'collected', 1, 20000);

select pg_temp.hold('f', 'slim', 1);
select pg_temp.deposit('f', 'slim', 'collected', 1, 15000);

select is(
  pg_temp.rpc('anon', null, format('select api.quote_container_return(%L)', pg_temp.body('a', '[{"containerType":"round","qty":1}]'))),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.quote_container_return: execute is granted to authenticated only'
);

select is(
  pg_temp.rpc('alpha', 'cashier', format('select app.prepare_return(%L)', pg_temp.body('a', '[{"containerType":"round","qty":1}]'))),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.prepare_return: it has no grant'
);

select is(
  pg_temp.rpc('alpha', 'cashier', format('select app.return_containers(%L)', pg_temp.body('a', '[{"containerType":"round","qty":1}]'))),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute app.return_containers: it has no grant (the seed hook calls it as postgres)'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":1}]'), 'alpha', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'quote: a cashier sending x-active-role owner gets 403 auth.role_not_held'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('a', '[{"containerType":"round","qty":1}]'), 'alpha', 'owner'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'confirm: a cashier sending x-active-role owner gets 403 auth.role_not_held'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":1}]'), 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'quote: routes/container-return.ts allows cashier only, so active owner gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('a', '[{"containerType":"round","qty":1}]'), 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'confirm: cashier only, so active owner gets 403 auth.role_forbidden'
);

select is(
  pg_temp.call('commit_container_return', '{}', 'boss', 'owner'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'confirm: the role gate runs before body validation, so an invalid body from an owner is still 403'
);

select is(
  pg_temp.call(f.fn, c.body::jsonb),
  pg_temp.invalid(c.field),
  format('%s with body %s fails containerReturnBodySchema with 400 field %s', f.fn, c.body, c.field)
)
from (values
  ('{}', 'customerId'),
  ('[]', 'customerId'),
  ('{"customerId":5,"lines":[{"containerType":"round","qty":1}]}', 'customerId'),
  ('{"customerId":"not-a-uuid","lines":[{"containerType":"round","qty":1}]}', 'customerId'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111"}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":"round"}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[]}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[1]}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[{"containerType":"big","qty":1}]}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[{"containerType":"round","qty":0}]}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[{"containerType":"round","qty":1.5}]}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[{"containerType":"round","qty":"1"}]}', 'lines'),
  ('{"customerId":"11111111-1111-4111-8111-111111111111","lines":[{"containerType":"round"}]}', 'lines')
) as c (body, field)
cross join (values ('quote_container_return'), ('commit_container_return')) as f (fn);

select is(
  pg_temp.call('quote_container_return', jsonb_build_object('customerId', '11111111-1111-4111-8111-111111111111', 'lines', '[{"containerType":"round","qty":1},{"containerType":"round","qty":2}]'::jsonb)),
  pg_temp.err(422, 'validation', 'Each container type can appear only once.', '{"field":"lines"}'),
  'quote: two round lines give 422 validation field lines, raised before the customer lookup (the customer here does not exist)'
);

select is(
  pg_temp.call('quote_container_return', jsonb_build_object('customerId', '11111111-1111-4111-8111-111111111111', 'lines', '[{"containerType":"round","qty":1}]'::jsonb)),
  pg_temp.err(422, 'reference.not_found', 'Customer not found.', '{"field":"customerId"}'),
  'quote: an unknown customer gives 422 reference.not_found field customerId'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":6}]')),
  pg_temp.err(422, 'validation', 'Customer holds only 5 round container(s).', '{"field":"lines","containerType":"round","held":5}'),
  'quote: customer a holds round 7 full - 2 empty handed back = 5, so qty 6 gives 422 with held 5'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('d', '[{"containerType":"slim","qty":1}]')),
  pg_temp.err(422, 'validation', 'Customer holds only 0 slim container(s).', '{"field":"lines","containerType":"slim","held":0}'),
  'quote: customer d holds nothing, so held is 0 and qty 1 gives 422'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":6},{"containerType":"slim","qty":3}]')),
  pg_temp.err(422, 'validation', 'Customer holds only 5 round container(s).', '{"field":"lines","containerType":"round","held":5}'),
  'quote: both lines exceed holdings (5 round, 2 slim); the first line in order is the one reported'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"slim","qty":1},{"containerType":"round","qty":6}]')),
  pg_temp.err(422, 'validation', 'Customer holds only 5 round container(s).', '{"field":"lines","containerType":"round","held":5}'),
  'quote: slim 1 of 2 is fine, the round line (6 of 5) is the one reported'
);

insert into cr_results (label, body)
values ('quote_a', pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":3},{"containerType":"slim","qty":1}]')));

select is(
  pg_temp.res('quote_a'),
  '{"lines":[{"containerType":"round","qty":3,"refund":40000},{"containerType":"slim","qty":1,"refund":15000}],"refund":55000,"depositOnFile":65000,"isWaived":false}'::jsonb,
  'quote worked case, no drawer open: round file = 60000 - 20000 = 40000, refund min(3 x 20000, 40000) = 40000; slim file = 30000 + 0 (waived) - 5000 = 25000, refund min(1 x 15000, 25000) = 15000; total 55000, on file 40000 + 25000 = 65000'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":1}]')),
  '{"lines":[{"containerType":"round","qty":1,"refund":20000}],"refund":20000,"depositOnFile":40000,"isWaived":false}'::jsonb,
  'quote: round 1 x 20000 = 20000 is below the 40000 on file, so refund 20000 and depositOnFile stays 40000'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":5}]')),
  '{"lines":[{"containerType":"round","qty":5,"refund":40000}],"refund":40000,"depositOnFile":40000,"isWaived":false}'::jsonb,
  'quote: returning exactly what is held (5) is allowed; 5 x 20000 = 100000 is capped at the 40000 on file'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"slim","qty":1},{"containerType":"round","qty":1}]')),
  '{"lines":[{"containerType":"slim","qty":1,"refund":15000},{"containerType":"round","qty":1,"refund":20000}],"refund":35000,"depositOnFile":65000,"isWaived":false}'::jsonb,
  'quote: lines keep the request order (slim then round); refund 15000 + 20000 = 35000, on file 25000 + 40000 = 65000'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('b', '[{"containerType":"round","qty":1}]')),
  '{"lines":[{"containerType":"round","qty":1,"refund":0}],"refund":0,"depositOnFile":20000,"isWaived":true}'::jsonb,
  'quote: customer b has the deposit waived, so refund 0 even with 20000 on file, and isWaived is true'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('c', '[{"containerType":"slim","qty":1}]')),
  '{"lines":[{"containerType":"slim","qty":1,"refund":0}],"refund":0,"depositOnFile":0,"isWaived":false}'::jsonb,
  'quote: customer c collected 10000 but refunded 30000, net -20000 is floored at 0 on file, so refund min(15000, 0) = 0'
);

select is(
  jsonb_build_array(pg_temp.return_rows('a'), pg_temp.refund_rows('a')),
  '[[],[]]'::jsonb,
  'quote wrote nothing: customer a has no container_return movement and no container_return deposit entry'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('a', '[{"containerType":"round","qty":3},{"containerType":"slim","qty":1}]')),
  pg_temp.err(409, 'drawer.not_open', 'Open your drawer first.'),
  'confirm with no open drawer: requireOpen raises 409 drawer.not_open'
);

insert into cr_results (label, body)
values ('open_alpha', pg_temp.call('open_drawer', '{"openingCash":100000}'));

select is(
  pg_temp.res('open_alpha') ->> 'openingCash',
  '100000',
  'fixture: cashier alpha opened a drawer with 100000'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('a', '[{"containerType":"round","qty":3},{"containerType":"slim","qty":1}]'), 'bravo'),
  pg_temp.err(409, 'drawer.not_open', 'Open your drawer first.'),
  'confirm by cashier bravo: only alpha has an open drawer, the drawer is per actor'
);

insert into cr_results (label, body)
values ('commit_a', pg_temp.call('commit_container_return', pg_temp.body('a', '[{"containerType":"round","qty":3},{"containerType":"slim","qty":1}]')));

select is(
  pg_temp.res('commit_a'),
  pg_temp.res('quote_a'),
  'confirm returns the same quote as the earlier quote on the worked case: 55000 refund, 65000 on file'
);

select is(
  pg_temp.return_rows('a'),
  '[["round",3],["slim",1]]'::jsonb,
  'confirm wrote one returned movement per line: round 3, slim 1'
);

select ok(
  (
    select count(distinct m.ref_id) = 1
      and bool_and(m.type = 'returned' and not m."full" and m.from_location = 'customer' and m.to_location = 'station' and m.customer_id = pg_temp.did('a') and m.created_by = pg_temp.did('alpha'))
    from public.container_movements m
    where m.customer_id = pg_temp.did('a') and m.ref_type = 'container_return'
  ),
  'movements: one shared ref_id, type returned, empty, customer a to station, created by the acting cashier'
);

select is(
  pg_temp.refund_rows('a'),
  '[["round",3,40000],["slim",1,15000]]'::jsonb,
  'confirm recorded one refunded deposit entry per line with the quoted amounts: round 3 x 40000, slim 1 x 15000'
);

select ok(
  (
    select count(distinct d.ref_id) = 1
      and bool_and(
        d.kind = 'refunded' and d.method = 'cash' and d.trip_id is null
        and d.drawer_session_id = (pg_temp.res('open_alpha') ->> 'id')::uuid
        and d.created_by = pg_temp.did('alpha')
        and d.ref_id = (select m.ref_id from public.container_movements m where m.customer_id = pg_temp.did('a') and m.ref_type = 'container_return' limit 1)
      )
    from public.deposit_entries d
    where d.customer_id = pg_temp.did('a') and d.ref_type = 'container_return'
  ),
  'deposit entries: refunded by cash into the open drawer session, no trip, same ref_id as the movements'
);

select is(
  jsonb_build_array(pg_temp.held('a', 'round'), pg_temp.held('a', 'slim')),
  '[2,1]'::jsonb,
  'holdings after confirm: round 5 - 3 = 2, slim 2 - 1 = 1'
);

select is(
  pg_temp.call('quote_container_return', pg_temp.body('a', '[{"containerType":"round","qty":2}]')),
  '{"lines":[{"containerType":"round","qty":2,"refund":0}],"refund":0,"depositOnFile":0,"isWaived":false}'::jsonb,
  'quote after the confirm: round on file = 60000 - 20000 - 40000 refunded = 0, so refund 0'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('a', '[{"containerType":"round","qty":3}]')),
  pg_temp.err(422, 'validation', 'Customer holds only 2 round container(s).', '{"field":"lines","containerType":"round","held":2}'),
  'confirm after the confirm: only 2 round are left, so qty 3 gives 422 with held 2'
);

select is(
  pg_temp.call('commit_container_return', jsonb_build_object('customerId', '11111111-1111-4111-8111-111111111111', 'lines', '[{"containerType":"round","qty":1},{"containerType":"round","qty":2}]'::jsonb)),
  pg_temp.err(422, 'validation', 'Each container type can appear only once.', '{"field":"lines"}'),
  'confirm: duplicate round lines give 422 validation field lines'
);

select is(
  pg_temp.call('commit_container_return', jsonb_build_object('customerId', '11111111-1111-4111-8111-111111111111', 'lines', '[{"containerType":"round","qty":1}]'::jsonb)),
  pg_temp.err(422, 'reference.not_found', 'Customer not found.', '{"field":"customerId"}'),
  'confirm: an unknown customer gives 422 reference.not_found field customerId'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('d', '[{"containerType":"round","qty":1}]')),
  pg_temp.err(422, 'validation', 'Customer holds only 0 round container(s).', '{"field":"lines","containerType":"round","held":0}'),
  'confirm: customer d holds nothing, so 422 with held 0'
);

select is(
  jsonb_build_array(pg_temp.return_rows('d'), pg_temp.refund_rows('d')),
  '[[],[]]'::jsonb,
  'a refused confirm wrote no movement and no deposit entry'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('b', '[{"containerType":"round","qty":1}]')),
  '{"lines":[{"containerType":"round","qty":1,"refund":0}],"refund":0,"depositOnFile":20000,"isWaived":true}'::jsonb,
  'confirm for waived customer b: refund 0, depositOnFile 20000, isWaived true'
);

select is(
  jsonb_build_array(pg_temp.return_rows('b'), pg_temp.refund_rows('b'), pg_temp.held('b', 'round')),
  '[[["round",1]],[],1]'::jsonb,
  'waived confirm: the container moves back (holds 2 - 1 = 1) but no refund entry is written'
);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('c', '[{"containerType":"slim","qty":1}]')),
  '{"lines":[{"containerType":"slim","qty":1,"refund":0}],"refund":0,"depositOnFile":0,"isWaived":false}'::jsonb,
  'confirm for customer c with net -20000 on file: refund 0'
);

select is(
  jsonb_build_array(pg_temp.return_rows('c'), pg_temp.refund_rows('c')),
  '[[["slim",1]],[]]'::jsonb,
  'zero-refund confirm: one movement, no deposit entry (only refund > 0 lines are recorded)'
);

select set_config('wrs.now', '2026-03-02T05:00:00Z', true);

select is(
  pg_temp.call('commit_container_return', pg_temp.body('e', '[{"containerType":"round","qty":1},{"containerType":"slim","qty":1}]')),
  '{"lines":[{"containerType":"round","qty":1,"refund":20000},{"containerType":"slim","qty":1,"refund":0}],"refund":20000,"depositOnFile":20000,"isWaived":false}'::jsonb,
  'confirm for customer e: round refund min(1 x 20000, 20000) = 20000; slim file 0 so refund 0; on file 20000 + 0'
);

select set_config('wrs.now', '', true);

select is(
  jsonb_build_array(pg_temp.return_rows('e'), pg_temp.refund_rows('e')),
  '[[["round",1],["slim",1]],[["round",1,20000]]]'::jsonb,
  'mixed confirm: two movements but only the round line (refund 20000 > 0) gets a deposit entry'
);

select ok(
  (
    select count(*) = 2 and min(m.created_at) = max(m.created_at) and min(m.created_at) = timestamptz '2026-03-02T05:00:00Z'
    from public.container_movements m
    where m.customer_id = pg_temp.did('e') and m.ref_type = 'container_return'
  ),
  'movements take created_at from the wrs.now clock'
);

select pg_temp.as_postgres();
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.did('alpha'), 'role', 'authenticated')::text, true);
select set_config('request.headers', '{"x-active-role":"cashier"}', true);

select is(
  app.return_containers(pg_temp.body('f', '[{"containerType":"slim","qty":1}]')),
  '{"lines":[{"containerType":"slim","qty":1,"refund":15000}],"refund":15000,"depositOnFile":15000,"isWaived":false}'::jsonb,
  'app.return_containers called directly (the seed hook path) with the actor claims: slim refund min(1 x 15000, 15000) = 15000'
);

select is(
  pg_temp.refund_rows('f'),
  '[["slim",1,15000]]'::jsonb,
  'the direct helper call wrote the refund entry for customer f'
);

select * from finish();
rollback;

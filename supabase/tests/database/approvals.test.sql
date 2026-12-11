begin;
create extension if not exists pgtap with schema extensions;

select plan(59);

create temp table ap_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

insert into ap_ids (label, id)
values
  ('k_tie_a', 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('k_tie_b', 'aaaaaaaa-0000-4000-8000-000000000002');

create function pg_temp.cid(label text)
returns uuid
language sql
as $$
  insert into ap_ids (label) values (cid.label) on conflict do nothing;
  select i.id from ap_ids i where i.label = cid.label;
$$;

create temp table ap_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from ap_results r where r.label = res.label
$$;

create function pg_temp.keep(label text, body jsonb)
returns jsonb
language sql
as $$
  insert into ap_results (label, body) values (keep.label, keep.body)
  on conflict (label) do update set body = excluded.body
  returning ap_results.body;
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
        else jsonb_build_object('error', error_state)
      end;
  end;

  return result;
end;
$$;

grant execute on function pg_temp.try(text) to anon, authenticated;

create function pg_temp.rpc(persona text, workspace text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result jsonb;
begin
  if persona = 'anon' then
    perform pg_temp.as_anon();
  else
    perform pg_temp.as_employee(pg_temp.cid(persona), workspace);
  end if;

  result := pg_temp.try(statement);

  perform pg_temp.as_postgres();

  return result;
end;
$$;

create function pg_temp.list(persona text, workspace text, query jsonb default '{}')
returns jsonb
language sql
as $$
  select pg_temp.rpc(list.persona, list.workspace, format('select api.list_approvals(%L::jsonb)', list.query))
$$;

create function pg_temp.owner_list(query jsonb default '{}')
returns jsonb
language sql
as $$
  select pg_temp.list('owner', 'owner', owner_list.query)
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

create function pg_temp.ids_of(page jsonb)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(
    (select i.label from ap_ids i where i.id = (e.value ->> 'id')::uuid)
    order by e.position
  ), '[]'::jsonb)
  from jsonb_array_elements(ids_of.page -> 'items') with ordinality as e (value, position)
$$;

create function pg_temp.entry(label text)
returns jsonb
language sql
as $$
  select e.value
  from jsonb_array_elements(pg_temp.res('all') -> 'items') as e (value)
  where e.value ->> 'id' = pg_temp.cid(entry.label)::text
$$;

create function pg_temp.entries(labels text[])
returns jsonb
language sql
as $$
  select jsonb_object_agg(l.label, pg_temp.entry(l.label) - 'item')
  from unnest(entries.labels) as l (label)
$$;

create function pg_temp.items(labels text[])
returns jsonb
language sql
as $$
  select jsonb_object_agg(l.label, pg_temp.entry(l.label) -> 'item')
  from unnest(items.labels) as l (label)
$$;

select set_config('ap.sfx', substr(md5(random()::text), 1, 8), true);

create temp table ap_people (
  label text primary key,
  roles public.role[] not null,
  first_name text not null,
  is_active boolean not null
);

insert into ap_people (label, roles, first_name, is_active)
values
  ('owner', '{owner}', 'Olive', true),
  ('cashier', '{cashier}', 'Cass', true),
  ('rider', '{rider}', 'Ramon', true),
  ('washer', '{washer}', 'Wade', true),
  ('multi', '{owner,rider}', 'Mia', true),
  ('gone', '{owner}', 'Gina', false);

do $$
declare
  person record;
begin
  for person in select p.label from ap_people p loop
    perform app.auth_user_create(pg_temp.cid(person.label), 'Ap_' || person.label || '_' || current_setting('ap.sfx'), 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active, role_id)
select pg_temp.cid(p.label), 'Ap_' || p.label || '_' || current_setting('ap.sfx'), date '2026-01-05', p.first_name, 'Aptester', p.is_active, pg_temp.role_id_for(variadic p.roles)
from ap_people p;

select pg_temp.give_roles(pg_temp.cid(p.label), variadic p.roles)
from ap_people p
where cardinality(p.roles) > 1;

select pg_temp.keep('base_all', pg_temp.owner_list('{"pageSize": 1}'));
select pg_temp.keep('base_pending', pg_temp.owner_list('{"pageSize": 1, "status": "pending"}'));
select pg_temp.keep('base_handled', pg_temp.owner_list('{"pageSize": 1, "status": "handled"}'));

select is(
  (
    select jsonb_build_array(
      (select count(*) from jsonb_object_keys(pg_temp.res('base_all'))),
      pg_temp.res('base_all') ? 'items', pg_temp.res('base_all') ? 'total', pg_temp.res('base_all') ? 'page', pg_temp.res('base_all') ? 'pageSize'
    )
  ),
  jsonb_build_array(4, true, true, true, true),
  'baseline: an owner reads the feed before any fixture exists and gets the page envelope {items, total, page, pageSize}'
);

select is(
  (
    select count(*)::int
    from unnest(array['app.list_approvals(jsonb)', 'api.list_approvals(jsonb)']) as f (sig)
    where has_function_privilege('anon', f.sig, 'execute') or not has_function_privilege('authenticated', f.sig, 'execute')
  ),
  0,
  'grants: api.list_approvals and the app.list_approvals it calls are executable by authenticated and not by anon'
);

select is(
  (
    select jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_array(p.provolatile, p.prosecdef, l.lanname, p.prorettype::regtype::text))
    from pg_proc p
    join pg_language l on l.oid = p.prolang
    where p.oid in ('api.list_approvals(jsonb)'::regprocedure, 'app.list_approvals(jsonb)'::regprocedure)
  ),
  jsonb_build_object(
    'api.list_approvals(jsonb)', jsonb_build_array('s', false, 'sql', 'jsonb'),
    'app.list_approvals(jsonb)', jsonb_build_array('s', true, 'plpgsql', 'jsonb')
  ),
  'volatility: both are stable and return jsonb; the api wrapper is a security invoker sql function, the app function a plpgsql security definer'
);

select is(
  (
    select jsonb_build_array(a.args, a.default_count)
    from (
      select pg_get_function_arguments('api.list_approvals(jsonb)'::regprocedure) as args, p.pronargdefaults as default_count
      from pg_proc p
      where p.oid = 'api.list_approvals(jsonb)'::regprocedure
    ) a
  ),
  jsonb_build_array('query jsonb DEFAULT ''{}''::jsonb', 1),
  'api.list_approvals(query jsonb default {}) keeps the UI service argument name query'
);

select is(
  pg_temp.list('washer', 'washer'),
  pg_temp.forbidden(),
  'gate: washer is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.list('rider', 'rider'),
  pg_temp.forbidden(),
  'gate: rider is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.list('cashier', 'cashier'),
  pg_temp.forbidden(),
  'gate: cashier is not in [owner] -> 403 auth.role_forbidden'
);

select is(
  pg_temp.list('cashier', 'owner'),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'gate: cashier sending x-workspace owner -> 403 auth.role_not_held'
);

select is(
  pg_temp.list('owner', null),
  jsonb_build_object('error', 'auth.role_not_held', 'status', 403, 'message', 'You don''t hold that role.'),
  'gate: an owner sending no x-workspace header holds no active role -> 403 auth.role_not_held'
);

select is(
  pg_temp.list('multi', 'rider') ->> 'page',
  '1',
  'permission gate (DB11): an owner+rider acting in the rider workspace holds owner permissions and reads the feed'
);

select is(
  pg_temp.list('multi', 'owner') ->> 'page',
  '1',
  'activeRole branch: an owner+rider acting as owner reads the feed'
);

select is(
  pg_temp.list('gone', 'owner'),
  jsonb_build_object('error', 'unauthorized', 'status', 401, 'message', 'Your session has expired. Log in again.'),
  'gate: an inactive owner -> 401 unauthorized'
);

select is(
  pg_temp.list('anon', null),
  jsonb_build_object('error', '42501'),
  'anon: execute on api.list_approvals is revoked -> 42501'
);

select is(
  pg_temp.list('cashier', 'cashier', '{"page": 0}'),
  pg_temp.forbidden(),
  'gate before validation: a cashier with an invalid page gets 403, not 400'
);

select is(
  pg_temp.owner_list('{"page": 0}'),
  pg_temp.invalid('page'),
  'validation: page 0 is below min 1 -> 400 field page'
);

select is(
  pg_temp.owner_list('{"page": "abc"}'),
  pg_temp.invalid('page'),
  'validation: a non-numeric page -> 400 field page'
);

select is(
  pg_temp.owner_list('{"page": 1.5}'),
  pg_temp.invalid('page'),
  'validation: a fractional page is not an int -> 400 field page'
);

select is(
  pg_temp.owner_list('{"pageSize": 0}'),
  pg_temp.invalid('pageSize'),
  'validation: pageSize 0 is below min 1 -> 400 field pageSize'
);

select is(
  pg_temp.owner_list('{"pageSize": 101}'),
  pg_temp.invalid('pageSize'),
  'validation: pageSize 101 is above max 100 -> 400 field pageSize'
);

select is(
  pg_temp.owner_list('{"page": 0, "pageSize": 0, "q": "x", "status": "bogus"}'),
  pg_temp.invalid('page'),
  'validation order: with several bad fields the first schema key (page) is reported'
);

select is(
  pg_temp.owner_list(jsonb_build_object('q', repeat('x', 101))),
  pg_temp.invalid('q'),
  'validation: q of 101 characters exceeds max 100 -> 400 field q'
);

select is(
  pg_temp.owner_list(jsonb_build_object('q', repeat('x', 101), 'status', 'bogus')),
  pg_temp.invalid('q'),
  'validation order: q is reported before status'
);

select is(
  pg_temp.owner_list(jsonb_build_object('q', '  ' || repeat('x', 100) || '  ')) ->> 'page',
  '1',
  'validation: q is trimmed before the length check, 100 characters padded with spaces passes'
);

select is(
  pg_temp.owner_list('{"status": "bogus"}'),
  pg_temp.invalid('status'),
  'validation: a status outside pending|handled -> 400 field status'
);

select is(
  pg_temp.owner_list('{"status": "approved"}'),
  pg_temp.invalid('status'),
  'validation: a decision value is not a status -> 400 field status'
);

select is(
  (
    select jsonb_build_array(r ->> 'page', r ->> 'pageSize', r ->> 'total')
    from (select pg_temp.owner_list('{"page": "", "pageSize": "", "status": "", "q": ""}') as r) x
  ),
  jsonb_build_array('1', '25', pg_temp.res('base_all') ->> 'total'),
  'absent: empty strings in query mean absent -> page 1, default pageSize 25, no status filter'
);

select is(
  pg_temp.owner_list('{}') ->> 'pageSize',
  '25',
  'paging default: no pageSize -> 25'
);

select is(
  pg_temp.owner_list('{"pageSize": 100}') ->> 'pageSize',
  '100',
  'paging bound: pageSize 100 is accepted and echoed'
);

insert into public.customers (id, first_name, last_name, phone, address, rider_id, status, created_at)
select pg_temp.cid(v.label), v.first_name, 'Aptester', 'ap' || current_setting('ap.sfx') || '-' || v.label, 'Purok ' || v.label, null, v.status::public.customer_status, v.created_at::timestamptz
from (values
  ('c_pend', 'Pia', 'pending', '2031-03-01T01:00:00Z'),
  ('c_noown', 'Nora', 'pending', '2031-03-01T00:30:00Z'),
  ('c_act', 'Ana', 'active', '2031-03-01T00:10:00Z')
) as v (label, first_name, status, created_at);

insert into public.customer_ownerships (id, customer_id, rider_id, event, by_employee_id)
values
  (gen_random_uuid(), pg_temp.cid('c_pend'), null, 'created', pg_temp.cid('rider')),
  (gen_random_uuid(), pg_temp.cid('c_pend'), pg_temp.cid('rider'), 'assigned', pg_temp.cid('cashier'));

insert into public.voids (id, ref_type, ref_id, reason, requested_by, status, approved_by, decided_at, amount, decision_reason, created_at)
values
  (pg_temp.cid('v_pend'), 'payment', gen_random_uuid(), 'Wrong amount', pg_temp.cid('cashier'), 'pending', null, null, 5000, null, '2031-03-01T02:00:00Z'),
  (pg_temp.cid('v_appr'), 'payment', gen_random_uuid(), 'Duplicate', pg_temp.cid('cashier'), 'approved', pg_temp.cid('owner'), '2031-03-01T04:00:00Z', 7000, null, '2031-03-01T03:00:00Z'),
  (pg_temp.cid('v_rej'), 'payment', gen_random_uuid(), 'Mistake', pg_temp.cid('cashier'), 'rejected', pg_temp.cid('owner'), '2031-03-01T05:00:00Z', 2000, 'No receipt', '2031-03-01T04:30:00Z'),
  (pg_temp.cid('v_flat'), 'payment', gen_random_uuid(), 'Same instant', pg_temp.cid('cashier'), 'approved', pg_temp.cid('owner'), '2031-03-01T05:30:00Z', 1000, null, '2031-03-01T05:30:00Z'),
  (pg_temp.cid('v_null'), 'payment', gen_random_uuid(), 'No decision time', pg_temp.cid('cashier'), 'approved', pg_temp.cid('owner'), null, 1000, null, '2031-03-01T05:45:00Z');

insert into public.void_refunds (id, void_id, amount, method, drawer_session_id, created_by, created_at)
values (gen_random_uuid(), pg_temp.cid('v_appr'), 7000, 'cash', null, pg_temp.cid('owner'), '2031-03-01T04:00:00Z');

insert into public.loans (id, employee_id, type, principal, rate_pct, method, term_months, status, approved_by, released_at, decided_at, decision_reason, created_at)
values
  (pg_temp.cid('l_req'), pg_temp.cid('rider'), 'advance', 5000, 0, null, null, 'requested', null, null, null, null, '2031-03-01T06:00:00Z'),
  (pg_temp.cid('l_appr'), pg_temp.cid('rider'), 'advance', 4000, 0, null, null, 'approved', pg_temp.cid('owner'), null, '2031-03-01T07:30:00Z', null, '2031-03-01T07:00:00Z'),
  (pg_temp.cid('l_rel'), pg_temp.cid('rider'), 'loan', 3000, 0, 'flat', 3, 'released', pg_temp.cid('owner'), '2031-03-01T08:30:00Z', '2031-03-01T08:30:00Z', null, '2031-03-01T08:00:00Z'),
  (pg_temp.cid('l_paid'), pg_temp.cid('rider'), 'advance', 2000, 0, null, null, 'paid', pg_temp.cid('owner'), '2031-03-01T09:15:00Z', '2031-03-01T09:30:00Z', null, '2031-03-01T09:00:00Z'),
  (pg_temp.cid('l_rej'), pg_temp.cid('rider'), 'advance', 1000, 0, null, null, 'rejected', pg_temp.cid('owner'), null, '2031-03-01T10:30:00Z', 'Too early', '2031-03-01T10:00:00Z');

insert into public.installments (loan_id, seq, due, principal_part, interest_part, paid)
values
  (pg_temp.cid('l_rel'), 1, date '2031-04-15', 1000, 0, true),
  (pg_temp.cid('l_rel'), 2, date '2031-05-15', 1000, 0, false),
  (pg_temp.cid('l_rel'), 3, date '2031-06-15', 1000, 0, false);

insert into public.approval_requests (id, kind, customer_id, requested_by, status, decision_reason, decided_by, decided_at, created_at)
values
  (pg_temp.cid('w_pend'), 'waiver', pg_temp.cid('c_act'), pg_temp.cid('rider'), 'pending', null, null, null, '2031-03-01T11:00:00Z'),
  (pg_temp.cid('w_appr'), 'waiver', pg_temp.cid('c_act'), pg_temp.cid('rider'), 'approved', null, pg_temp.cid('owner'), '2031-03-01T12:30:00Z', '2031-03-01T12:00:00Z'),
  (pg_temp.cid('w_rej'), 'waiver', pg_temp.cid('c_act'), pg_temp.cid('rider'), 'rejected', 'Not eligible', pg_temp.cid('owner'), '2031-03-01T13:30:00Z', '2031-03-01T13:00:00Z');

insert into public.client_ops (id, employee_id, kind, status)
select pg_temp.cid('op_' || v.label), pg_temp.cid('rider'), 'trip.end', 'conflict'
from unnest(array['k_pend', 'k_acc', 'k_void', 'k_tie_a', 'k_tie_b']) as v (label);

insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload, ref_type, ref_id, status, decided_by, decided_at, decision_reason, created_at)
values
  (pg_temp.cid('k_pend'), pg_temp.cid('op_k_pend'), pg_temp.cid('rider'), 'payment.create', '["payment.over_balance"]',
    jsonb_build_object('opId', gen_random_uuid(), 'occurredAt', '2031-03-01T13:50:00Z', 'kind', 'payment.create', 'payload', jsonb_build_object('customerId', pg_temp.cid('c_act'))),
    null, null, 'pending', null, null, null, '2031-03-01T14:00:00Z'),
  (pg_temp.cid('k_acc'), pg_temp.cid('op_k_acc'), pg_temp.cid('rider'), 'payment.create', '["payment.over_balance"]',
    jsonb_build_object('opId', gen_random_uuid(), 'occurredAt', '2031-03-01T14:50:00Z', 'kind', 'payment.create', 'payload', jsonb_build_object('customerId', pg_temp.cid('c_act'))),
    null, null, 'accepted', pg_temp.cid('owner'), '2031-03-01T15:30:00Z', null, '2031-03-01T15:00:00Z'),
  (pg_temp.cid('k_void'), pg_temp.cid('op_k_void'), pg_temp.cid('rider'), 'payment.create', '["payment.over_balance"]',
    jsonb_build_object('opId', gen_random_uuid(), 'occurredAt', '2031-03-01T15:50:00Z', 'kind', 'payment.create', 'payload', jsonb_build_object('customerId', pg_temp.cid('c_act'))),
    null, null, 'voided', pg_temp.cid('owner'), '2031-03-01T16:30:00Z', 'Duplicate', '2031-03-01T16:00:00Z'),
  (pg_temp.cid('k_tie_a'), pg_temp.cid('op_k_tie_a'), pg_temp.cid('rider'), 'trip.end', '["trip.not_open"]',
    jsonb_build_object('opId', gen_random_uuid(), 'occurredAt', '2031-03-01T16:50:00Z', 'kind', 'trip.end', 'payload', '{}'::jsonb),
    'trip', gen_random_uuid(), 'pending', null, null, null, '2031-03-01T17:00:00Z'),
  (pg_temp.cid('k_tie_b'), pg_temp.cid('op_k_tie_b'), pg_temp.cid('rider'), 'trip.end', '["trip.not_open"]',
    jsonb_build_object('opId', gen_random_uuid(), 'occurredAt', '2031-03-01T16:50:00Z', 'kind', 'trip.end', 'payload', '{}'::jsonb),
    'trip', gen_random_uuid(), 'pending', null, null, null, '2031-03-01T17:00:00Z');

select pg_temp.keep('all', pg_temp.owner_list('{"pageSize": 18}'));
select pg_temp.keep('pending', pg_temp.owner_list('{"pageSize": 8, "status": "pending"}'));
select pg_temp.keep('handled', pg_temp.owner_list('{"pageSize": 10, "status": "handled"}'));

select is(
  pg_temp.ids_of(pg_temp.res('all')),
  jsonb_build_array(
    'k_tie_b', 'k_tie_a', 'k_void', 'k_acc', 'k_pend', 'w_rej', 'w_appr', 'w_pend', 'l_rej', 'l_paid', 'l_rel', 'l_appr', 'l_req', 'v_rej', 'v_appr', 'v_pend', 'c_pend', 'c_noown'
  ),
  'feed order: created_at desc across all five kinds (17:00 ... 00:30); the two 17:00 conflicts tie and break by id desc (...0002 before ...0001)'
);

select is(
  jsonb_build_array(pg_temp.res('all') ->> 'total', pg_temp.res('all') ->> 'page', pg_temp.res('all') ->> 'pageSize', jsonb_array_length(pg_temp.res('all') -> 'items')),
  jsonb_build_array(((pg_temp.res('base_all') ->> 'total')::int + 18)::text, '1', '18', 18),
  'feed total: 18 fixtures added to the baseline (2 customers + 3 voids + 5 loans + 3 waivers + 5 conflicts); excluded rows add none'
);

select is(
  (
    select count(*)::int
    from jsonb_array_elements(pg_temp.res('all') -> 'items') as e (value)
    where (e.value ->> 'id')::uuid in (pg_temp.cid('v_flat'), pg_temp.cid('v_null'), pg_temp.cid('c_act'))
  ),
  0,
  'feed filter: a void decided at its creation instant (v_flat), a non-pending void with no decided_at (v_null) and an active customer (c_act) are not in the feed'
);

select is(
  pg_temp.ids_of(pg_temp.res('pending')),
  jsonb_build_array('k_tie_b', 'k_tie_a', 'k_pend', 'w_pend', 'l_req', 'v_pend', 'c_pend', 'c_noown'),
  'status=pending: only pending void/requested loan/pending waiver/pending customer/pending conflict, newest first'
);

select is(
  jsonb_build_array(pg_temp.res('pending') ->> 'total', pg_temp.res('pending') ->> 'pageSize'),
  jsonb_build_array(((pg_temp.res('base_pending') ->> 'total')::int + 8)::text, '8'),
  'status=pending total: baseline + 8 pending fixtures'
);

select is(
  pg_temp.ids_of(pg_temp.res('handled')),
  jsonb_build_array('k_void', 'k_acc', 'w_rej', 'w_appr', 'l_rej', 'l_paid', 'l_rel', 'l_appr', 'v_rej', 'v_appr'),
  'status=handled: decided void/loan (approved, released, paid, rejected)/waiver/conflict, newest first; a customer is never handled'
);

select is(
  pg_temp.res('handled') ->> 'total',
  ((pg_temp.res('base_handled') ->> 'total')::int + 10)::text,
  'status=handled total: baseline + 10 handled fixtures'
);

select is(
  (
    select jsonb_agg(e.value ->> 'status')
    from jsonb_array_elements(pg_temp.res('pending') -> 'items') as e (value)
  ),
  jsonb_build_array('pending', 'pending', 'pending', 'pending', 'pending', 'pending', 'pending', 'pending'),
  'status=pending: every returned envelope status is pending'
);

select is(
  pg_temp.ids_of(pg_temp.owner_list('{"page": 2, "pageSize": 5}')),
  jsonb_build_array('w_rej', 'w_appr', 'w_pend', 'l_rej', 'l_paid'),
  'paging: page 2 of size 5 skips 5 and returns items 6-10 of the feed order'
);

select is(
  pg_temp.ids_of(pg_temp.owner_list('{"page": "2", "pageSize": "5"}')),
  jsonb_build_array('w_rej', 'w_appr', 'w_pend', 'l_rej', 'l_paid'),
  'paging: page and pageSize sent as strings behave as numbers'
);

select is(
  pg_temp.ids_of(pg_temp.owner_list('{"page": 3, "pageSize": 4, "status": "handled"}')) -> 0,
  '"v_rej"'::jsonb,
  'paging with a filter: handled page 3 of size 4 starts at the 9th handled row (v_rej)'
);

select is(
  (
    select jsonb_build_array(r -> 'items', r ->> 'total', r ->> 'page', r ->> 'pageSize')
    from (select pg_temp.owner_list('{"page": 1000000, "pageSize": 100}') as r) x
  ),
  jsonb_build_array('[]'::jsonb, ((pg_temp.res('base_all') ->> 'total')::int + 18)::text, '1000000', '100'),
  'paging: a page past the end returns an empty items array and the full total'
);

select is(
  pg_temp.ids_of(pg_temp.owner_list('{"pageSize": 18, "q": "zzzz-no-match"}')),
  pg_temp.ids_of(pg_temp.res('all')),
  'q is validated but does not filter the feed'
);

select is(
  pg_temp.res('all')::text like '%+00:00%',
  false,
  'wire: no timestamp in the feed carries +00:00'
);

select is(
  (
    select count(*)::int
    from jsonb_array_elements(pg_temp.res('all') -> 'items') as e (value)
    where (select array_agg(k order by k) from jsonb_object_keys(e.value) as k)
      is distinct from array['createdAt', 'decidedAt', 'decidedByName', 'decision', 'decisionReason', 'id', 'item', 'kind', 'requestedByName', 'status']
  ),
  0,
  'envelope keys: every entry is exactly {kind, id, createdAt, requestedByName, status, decision, decidedByName, decidedAt, decisionReason, item}'
);

select is(
  pg_temp.entries(array['v_pend', 'v_appr', 'v_rej']),
  jsonb_build_object(
    'v_pend', jsonb_build_object(
      'kind', 'void', 'id', pg_temp.cid('v_pend'), 'createdAt', '2031-03-01T02:00:00.000Z', 'requestedByName', 'Cass Aptester',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    ),
    'v_appr', jsonb_build_object(
      'kind', 'void', 'id', pg_temp.cid('v_appr'), 'createdAt', '2031-03-01T03:00:00.000Z', 'requestedByName', 'Cass Aptester',
      'status', 'handled', 'decision', 'approved', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T04:00:00.000Z', 'decisionReason', null
    ),
    'v_rej', jsonb_build_object(
      'kind', 'void', 'id', pg_temp.cid('v_rej'), 'createdAt', '2031-03-01T04:30:00.000Z', 'requestedByName', 'Cass Aptester',
      'status', 'handled', 'decision', 'rejected', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T05:00:00.000Z', 'decisionReason', 'No receipt'
    )
  ),
  'void envelope: requestedByName = requester, decidedByName = approvedByName, decision approved/rejected from item.status, pending void has null decision fields'
);

select is(
  pg_temp.entries(array['l_req', 'l_appr', 'l_rel', 'l_paid', 'l_rej']),
  jsonb_build_object(
    'l_req', jsonb_build_object(
      'kind', 'loan', 'id', pg_temp.cid('l_req'), 'createdAt', '2031-03-01T06:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    ),
    'l_appr', jsonb_build_object(
      'kind', 'loan', 'id', pg_temp.cid('l_appr'), 'createdAt', '2031-03-01T07:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'approved', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T07:30:00.000Z', 'decisionReason', null
    ),
    'l_rel', jsonb_build_object(
      'kind', 'loan', 'id', pg_temp.cid('l_rel'), 'createdAt', '2031-03-01T08:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'approved', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T08:30:00.000Z', 'decisionReason', null
    ),
    'l_paid', jsonb_build_object(
      'kind', 'loan', 'id', pg_temp.cid('l_paid'), 'createdAt', '2031-03-01T09:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'approved', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T09:30:00.000Z', 'decisionReason', null
    ),
    'l_rej', jsonb_build_object(
      'kind', 'loan', 'id', pg_temp.cid('l_rej'), 'createdAt', '2031-03-01T10:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'rejected', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T10:30:00.000Z', 'decisionReason', 'Too early'
    )
  ),
  'loan envelope: requestedByName = employeeName, decidedByName = approvedByName; requested -> pending/null, approved, released and paid all decide "approved", rejected -> "rejected"'
);

select is(
  pg_temp.entries(array['w_pend', 'w_appr', 'w_rej']),
  jsonb_build_object(
    'w_pend', jsonb_build_object(
      'kind', 'waiver', 'id', pg_temp.cid('w_pend'), 'createdAt', '2031-03-01T11:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    ),
    'w_appr', jsonb_build_object(
      'kind', 'waiver', 'id', pg_temp.cid('w_appr'), 'createdAt', '2031-03-01T12:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'approved', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T12:30:00.000Z', 'decisionReason', null
    ),
    'w_rej', jsonb_build_object(
      'kind', 'waiver', 'id', pg_temp.cid('w_rej'), 'createdAt', '2031-03-01T13:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'rejected', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T13:30:00.000Z', 'decisionReason', 'Not eligible'
    )
  ),
  'waiver envelope: the decision fields are the waiver request''s own requestedByName/decidedByName/decidedAt/decisionReason; pending/approved/rejected map to null/approved/rejected'
);

select is(
  pg_temp.entries(array['c_pend', 'c_noown']),
  jsonb_build_object(
    'c_pend', jsonb_build_object(
      'kind', 'customer', 'id', pg_temp.cid('c_pend'), 'createdAt', '2031-03-01T01:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    ),
    'c_noown', jsonb_build_object(
      'kind', 'customer', 'id', pg_temp.cid('c_noown'), 'createdAt', '2031-03-01T00:30:00.000Z', 'requestedByName', '',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    )
  ),
  'customer envelope: requestedByName is the employee on the "created" ownership event (the later "assigned" event by Cass is ignored); no created event -> ""; always pending with null decision fields'
);

select is(
  pg_temp.entries(array['k_pend', 'k_acc', 'k_void', 'k_tie_a']),
  jsonb_build_object(
    'k_pend', jsonb_build_object(
      'kind', 'sync_conflict', 'id', pg_temp.cid('k_pend'), 'createdAt', '2031-03-01T14:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    ),
    'k_acc', jsonb_build_object(
      'kind', 'sync_conflict', 'id', pg_temp.cid('k_acc'), 'createdAt', '2031-03-01T15:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'accepted', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T15:30:00.000Z', 'decisionReason', null
    ),
    'k_void', jsonb_build_object(
      'kind', 'sync_conflict', 'id', pg_temp.cid('k_void'), 'createdAt', '2031-03-01T16:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'handled', 'decision', 'voided', 'decidedByName', 'Olive Aptester', 'decidedAt', '2031-03-01T16:30:00.000Z', 'decisionReason', 'Duplicate'
    ),
    'k_tie_a', jsonb_build_object(
      'kind', 'sync_conflict', 'id', pg_temp.cid('k_tie_a'), 'createdAt', '2031-03-01T17:00:00.000Z', 'requestedByName', 'Ramon Aptester',
      'status', 'pending', 'decision', null, 'decidedByName', null, 'decidedAt', null, 'decisionReason', null
    )
  ),
  'sync_conflict envelope: requestedByName = riderName, decision fields come from the conflict row (decided_by/decided_at/decision_reason); pending/accepted/voided map to null/accepted/voided'
);

select is(
  pg_temp.items(array['v_pend', 'v_appr', 'v_rej']),
  (select jsonb_object_agg(l.label, app.get_void(pg_temp.cid(l.label))) from unnest(array['v_pend', 'v_appr', 'v_rej']) as l (label)),
  'void item: the same wire shape as the void detail read (voidQuery + withVoidRefunds)'
);

select is(
  (
    select jsonb_build_object(
      'summary', i ->> 'summary', 'amount', i -> 'amount', 'status', i ->> 'status', 'requestedByName', i ->> 'requestedByName',
      'approvedByName', i ->> 'approvedByName', 'reason', i ->> 'reason', 'decisionReason', i -> 'decisionReason',
      'refund', jsonb_build_object('amount', i -> 'refund' -> 'amount', 'method', i -> 'refund' -> 'method', 'createdByName', i -> 'refund' -> 'createdByName', 'voidId', i -> 'refund' ->> 'voidId')
    )
    from (select pg_temp.entry('v_appr') -> 'item' as i) x
  ),
  jsonb_build_object(
    'summary', '', 'amount', 7000, 'status', 'approved', 'requestedByName', 'Cass Aptester',
    'approvedByName', 'Olive Aptester', 'reason', 'Duplicate', 'decisionReason', null,
    'refund', jsonb_build_object('amount', 7000, 'method', 'cash', 'createdByName', 'Olive Aptester', 'voidId', pg_temp.cid('v_appr'))
  ),
  'void item worked example: an approved 7000 void with no resolvable record has summary "" and carries its one cash refund of 7000 made by Olive'
);

select is(
  pg_temp.entry('v_pend') -> 'item' -> 'refund',
  'null'::jsonb,
  'void item: a void with no refund row has refund null'
);

select is(
  pg_temp.items(array['l_req', 'l_appr', 'l_rel', 'l_paid', 'l_rej']),
  (select jsonb_object_agg(l.label, app.get_loan(pg_temp.cid(l.label))) from unnest(array['l_req', 'l_appr', 'l_rel', 'l_paid', 'l_rej']) as l (label)),
  'loan item: the same wire shape as the loan detail read (loanQuery + withInstallments)'
);

select is(
  (pg_temp.entry('l_rel') -> 'item') - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.cid('l_rel'), 'employeeId', pg_temp.cid('rider'), 'employeeName', 'Ramon Aptester', 'type', 'loan', 'principal', 3000,
    'ratePct', 0, 'method', 'flat', 'termMonths', 3, 'status', 'released', 'authorizationFileId', null,
    'approvedById', pg_temp.cid('owner'), 'approvedByName', 'Olive Aptester',
    'releasedAt', '2031-03-01T08:30:00.000Z', 'decidedAt', '2031-03-01T08:30:00.000Z', 'decisionReason', null, 'createdAt', '2031-03-01T08:00:00.000Z',
    'balance', 2000,
    'nextInstallment', jsonb_build_object(
      'loanId', pg_temp.cid('l_rel'), 'seq', 2, 'due', '2031-05-15', 'principalPart', 1000, 'interestPart', 0, 'paid', false, 'payRunId', null
    ),
    'preview', jsonb_build_object('totalInterest', 0, 'installment', 1000)
  ),
  'loan item worked example: 3000 flat over 3 months, installment 1 paid (1000): balance 3000 - 1000 = 2000, next installment seq 2 due 2031-05-15, preview interest 0 and installment round(3000 / 3) = 1000'
);

select is(
  pg_temp.items(array['w_pend', 'w_appr', 'w_rej']),
  (select jsonb_object_agg(l.label, app.get_waiver_request(pg_temp.cid(l.label))) from unnest(array['w_pend', 'w_appr', 'w_rej']) as l (label)),
  'waiver item: the same wire shape as the waiver request read'
);

select is(
  (pg_temp.entry('w_appr') -> 'item') - 'updatedAt',
  jsonb_build_object(
    'id', pg_temp.cid('w_appr'), 'customerId', pg_temp.cid('c_act'), 'customerName', 'Ana Aptester', 'requestedById', pg_temp.cid('rider'),
    'requestedByName', 'Ramon Aptester', 'status', 'approved', 'decisionReason', null, 'decidedByName', 'Olive Aptester',
    'decidedAt', '2031-03-01T12:30:00.000Z', 'createdAt', '2031-03-01T12:00:00.000Z'
  ),
  'waiver item worked example: Ramon''s waiver for Ana, approved by Olive at 12:30 after being created at 12:00'
);

select is(
  pg_temp.items(array['c_pend', 'c_noown']),
  (
    select jsonb_object_agg(l.label, app.to_customer(v))
    from unnest(array['c_pend', 'c_noown']) as l (label)
    join app.customer_v v on v.id = pg_temp.cid(l.label)
  ),
  'customer item: the same wire shape as the customer read (customerQuery + toCustomer)'
);

select is(
  (
    select jsonb_build_object('firstName', i ->> 'firstName', 'lastName', i ->> 'lastName', 'status', i ->> 'status', 'riderId', i -> 'riderId', 'createdAt', i ->> 'createdAt')
    from (select pg_temp.entry('c_pend') -> 'item' as i) x
  ),
  jsonb_build_object('firstName', 'Pia', 'lastName', 'Aptester', 'status', 'pending', 'riderId', null, 'createdAt', '2031-03-01T01:00:00.000Z'),
  'customer item worked example: the pending customer Pia, unassigned, created at 01:00'
);

select is(
  pg_temp.items(array['k_pend', 'k_acc', 'k_void', 'k_tie_a', 'k_tie_b']),
  (select jsonb_object_agg(l.label, app.get_sync_conflict(pg_temp.cid(l.label))) from unnest(array['k_pend', 'k_acc', 'k_void', 'k_tie_a', 'k_tie_b']) as l (label)),
  'sync_conflict item: the same wire shape as the conflict read (syncConflictQuery + toSyncConflict)'
);

select is(
  jsonb_build_array(pg_temp.entry('k_pend') -> 'item', pg_temp.entry('k_tie_a') -> 'item'),
  jsonb_build_array(
    jsonb_build_object(
      'conflictId', pg_temp.cid('k_pend'), 'opKind', 'payment.create', 'codes', jsonb_build_array('payment.over_balance'), 'riderName', 'Ramon Aptester',
      'occurredAt', '2031-03-01T13:50:00Z', 'summary', 'Ana Aptester · payment', 'refType', null, 'refId', null, 'status', 'pending', 'canVoid', true
    ),
    jsonb_build_object(
      'conflictId', pg_temp.cid('k_tie_a'), 'opKind', 'trip.end', 'codes', jsonb_build_array('trip.not_open'), 'riderName', 'Ramon Aptester',
      'occurredAt', '2031-03-01T16:50:00Z', 'summary', 'trip end', 'refType', 'trip',
      'refId', (select s.ref_id from public.sync_conflicts s where s.id = pg_temp.cid('k_tie_a')), 'status', 'pending', 'canVoid', false
    )
  ),
  'sync_conflict item worked example: a payment conflict with no record is voidable and named by its payload customer; a trip.end conflict on a trip ref is not voidable; the item carries no decision fields'
);

select * from finish();
rollback;

begin;
create extension if not exists pgtap with schema extensions;

select plan(81);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table ln_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into ln_ids (label) values (did.label) on conflict do nothing;
  select i.id from ln_ids i where i.label = did.label;
$$;

create temp table ln_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from ln_results r where r.label = res.label
$$;

create function pg_temp.keep(label text, body jsonb)
returns jsonb
language sql
as $$
  insert into ln_results (label, body) values (keep.label, keep.body)
  on conflict (label) do update set body = excluded.body
  returning ln_results.body;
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

create function pg_temp.invalid(field text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('error', 'validation', 'status', 400, 'message', 'Some fields are invalid.', 'details', jsonb_build_object('field', invalid.field))
$$;

create function pg_temp.err(status int, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

create function pg_temp.lid(label text)
returns uuid
language sql
stable
as $$
  select (pg_temp.res(lid.label) ->> 'id')::uuid
$$;

create function pg_temp.installment(loan_label text, seq int, due text, principal_part int, interest_part int, is_paid boolean default false)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'loanId', pg_temp.lid(installment.loan_label),
    'seq', installment.seq,
    'due', installment.due,
    'principalPart', installment.principal_part,
    'interestPart', installment.interest_part,
    'paid', installment.is_paid,
    'payRunId', null
  )
$$;

select set_config('ln.sfx', substr(md5(random()::text), 1, 8), true);

create temp table ln_people (
  label text primary key,
  roles public.role[] not null,
  username text not null,
  is_active boolean not null
);

insert into ln_people (label, roles, username, is_active)
select p.label, p.roles::public.role[], 'Loan_' || p.label || '_' || current_setting('ln.sfx'), p.is_active
from (values
  ('owner', '{owner}', true),
  ('cashier', '{cashier}', true),
  ('rider', '{rider}', true),
  ('other', '{rider}', true),
  ('multi', '{owner,rider}', true),
  ('capped', '{cashier}', true),
  ('gone', '{cashier}', false)
) as p (label, roles, is_active);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from ln_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name, active, role_id)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester', p.is_active, pg_temp.role_id_for(variadic p.roles)
from ln_people p;

select pg_temp.give_roles(pg_temp.did(p.label), variadic p.roles)
from ln_people p
where cardinality(p.roles) > 1;

insert into public.pay_plans (id, employee_id, frequency, rate_basis, base_rate, effective_from, max_loan_amount_override)
values (pg_temp.did('capped_plan'), pg_temp.did('capped'), 'semi_monthly', 'per_period', 45000, date '2031-01-01', 50000);

insert into public.settings (key, value, effective_from)
values
  ('loan.maxAmount', '800000'::jsonb, '2031-01-01T00:00:00.000Z'),
  ('loan.maxTermMonths', '6'::jsonb, '2031-01-01T00:00:00.000Z'),
  ('loan.interestRatePct', '2.5'::jsonb, '2031-01-01T00:00:00.000Z'),
  ('loan.interestMethod', '"diminishing"'::jsonb, '2031-01-01T00:00:00.000Z');

insert into public.files (id, original_name, mime, size, uploaded_by)
values
  (pg_temp.did('iou_rider'), 'iou-rider.jpg', 'image/jpeg', 1024, pg_temp.did('owner')),
  (pg_temp.did('iou_cash'), 'iou-cash.jpg', 'image/jpeg', 1024, pg_temp.did('owner'));

select set_config('wrs.now', '2031-01-31T01:00:00.000Z', true);

select is(
  pg_temp.rpc('anon', null, $$select api.list_loans('{}')$$),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.list_loans: execute is granted to authenticated only'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select app.get_loan(%L)', gen_random_uuid())),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.get_loan: it has no grant'
);

select is(
  (
    select jsonb_object_agg(n.nspname || '.' || p.proname, jsonb_build_array(p.prosecdef, p.provolatile, p.proconfig))
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('app', 'request_loan'), ('app', 'list_loans'), ('app', 'get_loan_schedule'), ('app', 'release_loan'), ('app', 'reject_loan'),
      ('api', 'request_loan'), ('api', 'list_loans'), ('api', 'get_loan_schedule'), ('api', 'release_loan'), ('api', 'reject_loan')
    )
  ),
  jsonb_build_object(
    'app.request_loan', jsonb_build_array(true, 'v', array['search_path=""']),
    'app.list_loans', jsonb_build_array(true, 's', array['search_path=""']),
    'app.get_loan_schedule', jsonb_build_array(true, 's', array['search_path=""']),
    'app.release_loan', jsonb_build_array(true, 'v', array['search_path=""']),
    'app.reject_loan', jsonb_build_array(true, 'v', array['search_path=""']),
    'api.request_loan', jsonb_build_array(false, 'v', array['search_path=""']),
    'api.list_loans', jsonb_build_array(false, 's', array['search_path=""']),
    'api.get_loan_schedule', jsonb_build_array(false, 's', array['search_path=""']),
    'api.release_loan', jsonb_build_array(false, 'v', array['search_path=""']),
    'api.reject_loan', jsonb_build_array(false, 'v', array['search_path=""'])
  ),
  'app loan functions are security definer, api wrappers security invoker, writes volatile and reads stable, all with an empty search_path'
);

select is(
  pg_temp.rpc('cashier', 'owner', $$select api.list_loans('{}')$$),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'list_loans: a cashier sending x-workspace owner gets 403 auth.role_not_held'
);

select is(
  pg_temp.rpc(c.persona, c.workspace, c.statement),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  format('gate: %s as %s gets 403 auth.role_forbidden (%s)', c.persona, c.workspace, c.statement)
)
from (values
  ('cashier', 'cashier', $$select api.list_loans('{}')$$),
  ('rider', 'rider', $$select api.list_loans('{}')$$),
  ('rider', 'rider', format('select api.release_loan(%L, %L)', gen_random_uuid(), jsonb_build_object('authorizationFileId', gen_random_uuid()))),
  ('rider', 'rider', format('select api.reject_loan(%L, %L)', gen_random_uuid(), '{"reason":"no"}'))
) as c (persona, workspace, statement);

select is(
  pg_temp.rpc('gone', 'cashier', $$select api.request_loan('{"type":"advance","principal":100}')$$),
  pg_temp.err(401, 'unauthorized', 'Your session has expired. Log in again.'),
  'request_loan: an inactive employee gets 401 unauthorized (route has no role list, only an active session)'
);

select is(
  pg_temp.rpc('rider', 'rider', format('select api.request_loan(%L)', c.body)),
  pg_temp.invalid(c.field),
  format('request_loan body %s is rejected with 400 field %s', c.body, c.field)
)
from (values
  ('[]'::jsonb, 'body'),
  ('{"principal":100}'::jsonb, 'type'),
  ('{"type":"gift","principal":100}'::jsonb, 'type'),
  ('{"type":"loan"}'::jsonb, 'principal'),
  ('{"type":"loan","principal":0}'::jsonb, 'principal'),
  ('{"type":"loan","principal":1.5}'::jsonb, 'principal'),
  ('{"type":"loan","principal":"100"}'::jsonb, 'principal'),
  ('{"type":"loan","principal":2147483648}'::jsonb, 'principal'),
  ('{"type":"loan","principal":100,"termMonths":0}'::jsonb, 'termMonths'),
  ('{"type":"loan","principal":100,"termMonths":1.5}'::jsonb, 'termMonths'),
  ('{"type":"loan","principal":100,"termMonths":null}'::jsonb, 'termMonths'),
  ('{"type":"advance","principal":100,"termMonths":"3"}'::jsonb, 'termMonths')
) as c (body, field);

select set_config('wrs.now', '2024-06-01T00:00:00.000Z', true);

select is(
  pg_temp.rpc('rider', 'rider', $$select api.request_loan('{"type":"advance","principal":100}')$$),
  pg_temp.err(422, 'setting.not_set', 'Setting loan.maxAmount is not set.', '{"key":"loan.maxAmount"}'),
  'request_loan before any loan.maxAmount row and with no pay plan gets 422 setting.not_set (requireValueAt, loan.ts:131)'
);

select set_config('wrs.now', '2031-01-31T01:00:00.000Z', true);

select is(
  pg_temp.rpc(c.persona, c.workspace, format('select api.request_loan(%L)', c.body)),
  pg_temp.err(422, c.code, c.message, c.details),
  c.description
)
from (values
  (
    'rider', 'rider', '{"type":"advance","principal":800001}'::jsonb, 'loan.over_max', 'The amount is over the maximum you can borrow.',
    '{"field":"principal","max":800000}'::jsonb,
    'request_loan: 800001 > setting loan.maxAmount 800000 gets 422 loan.over_max (checked before the advance branch)'
  ),
  (
    'capped', 'cashier', '{"type":"advance","principal":50001}'::jsonb, 'loan.over_max', 'The amount is over the maximum you can borrow.',
    '{"field":"principal","max":50000}'::jsonb,
    'request_loan: the pay plan maxLoanAmountOverride 50000 wins over the 800000 setting, so 50001 gets 422 loan.over_max max 50000'
  ),
  (
    'rider', 'rider', '{"type":"loan","principal":1000}'::jsonb, 'validation', 'A loan needs a term.',
    '{"field":"termMonths"}'::jsonb,
    'request_loan: a loan without termMonths gets 422 validation "A loan needs a term."'
  ),
  (
    'rider', 'rider', '{"type":"loan","principal":1000,"termMonths":7}'::jsonb, 'loan.over_max', 'The term is longer than the maximum allowed.',
    '{"field":"termMonths","max":6}'::jsonb,
    'request_loan: termMonths 7 > loan.maxTermMonths 6 gets 422 loan.over_max field termMonths'
  )
) as c (persona, workspace, body, code, message, details, description);

select is(
  (select count(*) from public.loans l where l.employee_id in (pg_temp.did('rider'), pg_temp.did('capped'))),
  0::bigint,
  'no refused request inserted a loan'
);

select set_config('wrs.now', '2031-01-31T01:01:00.000Z', true);
select pg_temp.keep('l_rider', pg_temp.rpc('rider', 'rider', $$select api.request_loan('{"type":"loan","principal":100000,"termMonths":3}')$$));

select set_config('wrs.now', '2031-01-31T01:02:00.000Z', true);
select pg_temp.keep('l_cash', pg_temp.rpc('cashier', 'owner', $$select api.request_loan('{"type":"advance","principal":20000,"termMonths":4}')$$));

select set_config('wrs.now', '2031-01-31T01:03:00.000Z', true);
select pg_temp.keep('l_other', pg_temp.rpc('other', 'rider', $$select api.request_loan('{"type":"loan","principal":300000,"termMonths":3}')$$));

select set_config('wrs.now', '2031-01-31T01:04:00.000Z', true);
select pg_temp.keep('l_rej', pg_temp.rpc('rider', 'rider', $$select api.request_loan('{"type":"advance","principal":5000}')$$));

select set_config('wrs.now', '2031-01-31T01:05:00.000Z', true);
select pg_temp.keep('l_cap', pg_temp.rpc('capped', 'cashier', $$select api.request_loan('{"type":"advance","principal":50000}')$$));

select is(
  pg_temp.res('l_rider') - 'id' - 'updatedAt',
  jsonb_build_object(
    'employeeId', pg_temp.did('rider'),
    'employeeName', 'Rider Tester',
    'type', 'loan',
    'principal', 100000,
    'ratePct', 2.5,
    'method', 'diminishing',
    'termMonths', 3,
    'status', 'requested',
    'balance', 100000,
    'nextInstallment', null,
    'preview', jsonb_build_object('totalInterest', 5000, 'installment', 35000),
    'authorizationFileId', null,
    'approvedById', null,
    'approvedByName', null,
    'releasedAt', null,
    'decidedAt', null,
    'decisionReason', null,
    'createdAt', '2031-01-31T01:01:00.000Z'
  ),
  'request_loan diminishing 2.5% on 100000 x 3: part floor(100000/3) = 33333; interest round(100000*2.5/100) = 2500, round(66667*0.025 = 1666.675) = 1667, round(33334*0.025 = 833.35) = 833; totalInterest 5000; installment round(105000/3) = 35000; balance = principal (no installments yet)'
);

select ok(
  pg_temp.res('l_rider') ->> 'updatedAt' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$' and pg_temp.res('l_rider')::text not like '%+00:00%',
  'request_loan returns updatedAt as an ISO Z timestamp and no +00:00 anywhere'
);

select is(
  pg_temp.res('l_cash') - 'id' - 'updatedAt',
  jsonb_build_object(
    'employeeId', pg_temp.did('cashier'),
    'employeeName', 'Cashier Tester',
    'type', 'advance',
    'principal', 20000,
    'ratePct', 0,
    'method', null,
    'termMonths', null,
    'status', 'requested',
    'balance', 20000,
    'nextInstallment', null,
    'preview', jsonb_build_object('totalInterest', 0, 'installment', 20000),
    'authorizationFileId', null,
    'approvedById', null,
    'approvedByName', null,
    'releasedAt', null,
    'decidedAt', null,
    'decisionReason', null,
    'createdAt', '2031-01-31T01:02:00.000Z'
  ),
  'request_loan advance: a cashier sending an unheld x-workspace is not refused (no role list; activeRole falls back), termMonths 4 is ignored, rate 0, method/term null; preview one part: interest 0, installment 20000'
);

select is(
  pg_temp.res('l_other') -> 'preview',
  '{"totalInterest":15000,"installment":105000}'::jsonb,
  'preview diminishing 2.5% on 300000 x 3: interest 7500 + 5000 + 2500 = 15000; installment round(315000/3) = 105000'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(s.seq, s.principal_part, s.interest_part) order by s.seq)
    from app.schedule(c.principal, c.rate_pct, c.method::public.loan_method, c.term_months) s
  ),
  c.expected,
  c.description
)
from (values
  (100000, 2.5, 'flat', 3, '[[1,33333,2500],[2,33333,2500],[3,33334,2500]]'::jsonb, 'schedule flat 2.5% on 100000 x 3: interest on the full principal each month round(2500) = 2500; last part takes the remainder 100000 - 2*33333 = 33334'),
  (101, 50, 'flat', 1, '[[1,101,51]]'::jsonb, 'schedule rounds half up like Math.round: 101 * 50 / 100 = 50.5 -> 51'),
  (7000, 0, null, 2, '[[1,7000,0]]'::jsonb, 'schedule with no method is one part of the whole principal and no interest, whatever the term')
) as c (principal, rate_pct, method, term_months, expected, description);

select set_config('wrs.now', '2031-01-31T02:00:00.000Z', true);

select is(
  pg_temp.rpc(c.persona, c.workspace, format('select api.get_loan_schedule(%L)', pg_temp.lid('l_rider'))),
  jsonb_build_array(
    pg_temp.installment('l_rider', 1, '2031-02-28', 33333, 2500),
    pg_temp.installment('l_rider', 2, '2031-03-31', 33333, 1667),
    pg_temp.installment('l_rider', 3, '2031-04-30', 33334, 833)
  ),
  c.description
)
from (values
  ('rider', 'rider', 'get_loan_schedule ★ own: the borrower sees the dated preview of an unreleased loan; Manila today 2031-01-31 + 1/2/3 months clamps to month end: 02-28, 03-31, 04-30'),
  ('owner', 'owner', 'get_loan_schedule ★ owner: the owner sees another employee''s schedule'),
  ('multi', 'owner', 'get_loan_schedule ★ owner: a multi-role employee acting as owner sees another employee''s schedule'),
  ('multi', 'rider', 'get_loan_schedule ★ permission (DB11): a multi-role owner acting in rider workspace holds payroll.view and sees another employee''s schedule')
) as c (persona, workspace, description);

select is(
  pg_temp.rpc(c.persona, c.workspace, format('select api.get_loan_schedule(%L)', pg_temp.lid('l_rider'))),
  pg_temp.err(403, 'auth.role_forbidden', 'This loan belongs to another employee.'),
  c.description
)
from (values
  ('other', 'rider', 'get_loan_schedule ★ other: a rider reading another employee''s loan gets 403 auth.role_forbidden')
) as c (persona, workspace, description);

select is(
  pg_temp.rpc('rider', 'rider', format('select api.get_loan_schedule(%L)', gen_random_uuid())),
  pg_temp.err(404, 'not_found', 'Loan not found.'),
  'get_loan_schedule of an unknown id gets 404 not_found before the ownership check'
);

select is(
  pg_temp.rpc('anon', null, format('select api.get_loan_schedule(%L)', pg_temp.lid('l_rider'))),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.get_loan_schedule'
);

select is(
  pg_temp.rpc('cashier', 'cashier', format('select api.get_loan_schedule(%L)', pg_temp.lid('l_cash'))),
  jsonb_build_array(pg_temp.installment('l_cash', 1, '2031-01-31', 20000, 0)),
  'get_loan_schedule of an advance: one part due today (addMonths by 0 when termMonths is null), interest 0'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.list_loans('{"status":"requested","page":2,"pageSize":2}')$$) - 'items' - 'total',
  '{"page":2,"pageSize":2}'::jsonb,
  'list_loans echoes page 2 and pageSize 2'
);

select is(
  (
    select jsonb_build_object(
      'ids', (select jsonb_agg(i ->> 'id') from jsonb_array_elements(r -> 'items') i),
      'total', (r ->> 'total')::bigint
    )
    from pg_temp.rpc('owner', 'owner', $$select api.list_loans('{"status":"requested","page":2,"pageSize":2}')$$) r
  ),
  jsonb_build_object(
    'ids', jsonb_build_array(pg_temp.lid('l_other'), pg_temp.lid('l_cash')),
    'total', (select count(*) from public.loans l where l.status = 'requested')
  ),
  'list_loans status requested, newest first (01:05 cap, 01:04 rej | 01:03 other, 01:02 cash | ...): page 2 of size 2 is other, cash; total counts every requested loan'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.list_loans('{"status":"requested","page":2,"pageSize":2}')$$) -> 'items' -> 1,
  pg_temp.res('l_cash'),
  'list_loans items carry the same shape as request_loan (balance, nextInstallment, preview)'
);

select is(
  pg_temp.rpc('owner', 'owner', $$select api.list_loans('{"status":"","pageSize":"1"}')$$) #>> '{items,0,id}',
  pg_temp.lid('l_cap')::text,
  'list_loans: status "" means absent and pageSize arrives as a string; the newest loan comes first'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.list_loans(%L)', c.query)),
  pg_temp.invalid(c.field),
  format('list_loans query %s is rejected with 400 field %s', c.query, c.field)
)
from (values
  ('{"page":0}'::jsonb, 'page'),
  ('{"pageSize":101}'::jsonb, 'pageSize'),
  (jsonb_build_object('q', repeat('x', 101)), 'q'),
  ('{"status":"open"}'::jsonb, 'status')
) as c (query, field);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', c.loan_id, c.body)),
  pg_temp.invalid(c.field),
  c.description
)
from (values
  (pg_temp.lid('l_rider'), '[]'::jsonb, 'body', 'release_loan body [] gets 400 field body'),
  (pg_temp.lid('l_rider'), '{}'::jsonb, 'authorizationFileId', 'release_loan without authorizationFileId gets 400'),
  (pg_temp.lid('l_rider'), '{"authorizationFileId":"nope"}'::jsonb, 'authorizationFileId', 'release_loan with a non-uuid authorizationFileId gets 400'),
  (gen_random_uuid(), '{}'::jsonb, 'authorizationFileId', 'release_loan validates the body before looking up the loan (400, not 404)')
) as c (loan_id, body, field, description);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', gen_random_uuid(), jsonb_build_object('authorizationFileId', pg_temp.did('iou_rider')))),
  pg_temp.err(404, 'not_found', 'Loan not found.'),
  'release_loan of an unknown id gets 404 not_found'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', pg_temp.lid('l_rider'), jsonb_build_object('authorizationFileId', gen_random_uuid()))),
  pg_temp.err(422, 'loan.authorization_required', 'Attach the signed IOU photo before releasing.', '{"field":"authorizationFileId"}'),
  'release_loan with an unknown file gets 422 loan.authorization_required'
);

create temp table ln_category as
select c.id, c.name from public.expense_categories c where lower(c.name) = 'loans and advances';

update public.expense_categories c set name = 'Loan payouts ' || current_setting('ln.sfx') where c.id in (select x.id from ln_category x);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', pg_temp.lid('l_rider'), jsonb_build_object('authorizationFileId', pg_temp.did('iou_rider')))),
  pg_temp.err(422, 'reference.not_found', 'The "Loans and advances" expense category is missing.', '{"field":"categoryId"}'),
  'release_loan without a "Loans and advances" category gets 422 reference.not_found field categoryId'
);

select is(
  (select l.status::text from public.loans l where l.id = pg_temp.lid('l_rider')),
  'requested',
  'a refused release leaves the loan requested'
);

update public.expense_categories c set name = 'LOANS AND ADVANCES' where c.id in (select x.id from ln_category x);

select pg_temp.keep('rel_rider', pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', pg_temp.lid('l_rider'), jsonb_build_object('authorizationFileId', pg_temp.did('iou_rider')))));

select is(
  pg_temp.res('rel_rider') - 'updatedAt',
  (pg_temp.res('l_rider') - 'updatedAt') || jsonb_build_object(
    'status', 'released',
    'authorizationFileId', pg_temp.did('iou_rider'),
    'approvedById', pg_temp.did('owner'),
    'approvedByName', 'Owner Tester',
    'releasedAt', '2031-01-31T02:00:00.000Z',
    'decidedAt', '2031-01-31T02:00:00.000Z',
    'balance', 100000,
    'nextInstallment', pg_temp.installment('l_rider', 1, '2031-02-28', 33333, 2500)
  ),
  'release_loan: released by the owner at now, the category matches case-insensitively, balance still 100000 (nothing paid), next installment seq 1 due 2031-02-28'
);

select is(
  (
    select jsonb_agg(app.to_installment(i) order by i.seq)
    from public.installments i
    where i.loan_id = pg_temp.lid('l_rider')
  ),
  jsonb_build_array(
    pg_temp.installment('l_rider', 1, '2031-02-28', 33333, 2500),
    pg_temp.installment('l_rider', 2, '2031-03-31', 33333, 1667),
    pg_temp.installment('l_rider', 3, '2031-04-30', 33334, 833)
  ),
  'release_loan stores the dated schedule from Manila today 2031-01-31'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(x.category_id, x.amount, x.note, x.source, x.paid_by, x.date, x.drawer_session_id))
    from public.expenses x
    where x.note = 'Loan — Rider Tester'
  ),
  jsonb_build_array(jsonb_build_array((select c.id from ln_category c), 100000, 'Loan — Rider Tester', 'owner', pg_temp.did('owner'), '2031-01-31', null)),
  'release_loan books one owner expense of the principal in "Loans and advances", note "Loan — <employee>", dated Manila today'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', pg_temp.lid('l_rider'), jsonb_build_object('authorizationFileId', pg_temp.did('iou_rider')))),
  pg_temp.err(409, 'approval.not_pending', 'This request has already been decided.', '{"status":"released"}'),
  'release_loan twice gets 409 approval.not_pending with the current status'
);

update public.expense_categories c set name = x.name from ln_category x where c.id = x.id;

select pg_temp.keep('rel_cash', pg_temp.rpc('owner', 'owner', format('select api.release_loan(%L, %L)', pg_temp.lid('l_cash'), jsonb_build_object('authorizationFileId', pg_temp.did('iou_cash')))));

select is(
  jsonb_build_array(
    pg_temp.res('rel_cash') -> 'nextInstallment',
    (select x.note from public.expenses x where x.note = 'Advance — Cashier Tester' and x.amount = 20000)
  ),
  jsonb_build_array(pg_temp.installment('l_cash', 1, '2031-01-31', 20000, 0), 'Advance — Cashier Tester'),
  'release_loan of an advance: one installment due today with no interest, expense note "Advance — <employee>"'
);

update public.installments i set paid = true where i.loan_id = pg_temp.lid('l_rider') and i.seq = 1;

select is(
  pg_temp.rpc('rider', 'rider', format('select api.get_loan_schedule(%L)', pg_temp.lid('l_rider'))) -> 0,
  pg_temp.installment('l_rider', 1, '2031-02-28', 33333, 2500, true),
  'get_loan_schedule of a released loan returns the stored installments (seq 1 now paid), not a fresh preview'
);

select is(
  (
    select jsonb_build_object('ids', jsonb_agg(i ->> 'id'), 'rider', (array_agg(i))[2] -> 'balance', 'next', (array_agg(i))[2] #> '{nextInstallment,seq}')
    from jsonb_array_elements(pg_temp.rpc('owner', 'owner', $$select api.list_loans('{"status":"released","pageSize":2}')$$) -> 'items') i
  ),
  jsonb_build_object('ids', jsonb_build_array(pg_temp.lid('l_cash'), pg_temp.lid('l_rider')), 'rider', 66667, 'next', 2),
  'list_loans released: cash (created 01:02) before rider (01:01); rider balance 100000 - paid 33333 = 66667 and the next unpaid installment is seq 2'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.reject_loan(%L, %L)', pg_temp.lid('l_rej'), c.body)),
  pg_temp.invalid(c.field),
  format('reject_loan body %s is rejected with 400 field %s', left(c.body::text, 40), c.field)
)
from (values
  ('[]'::jsonb, 'body'),
  ('{}'::jsonb, 'reason'),
  ('{"reason":"   "}'::jsonb, 'reason'),
  (jsonb_build_object('reason', repeat('x', 256)), 'reason')
) as c (body, field);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.reject_loan(%L, %L)', gen_random_uuid(), '{"reason":"no"}')),
  pg_temp.err(404, 'not_found', 'Loan not found.'),
  'reject_loan of an unknown id gets 404 not_found'
);

select set_config('wrs.now', '2031-01-31T03:00:00.000Z', true);

select is(
  pg_temp.rpc('multi', 'owner', format('select api.reject_loan(%L, %L)', pg_temp.lid('l_rej'), '{"reason":"  Too soon  "}')) - 'updatedAt',
  (pg_temp.res('l_rej') - 'updatedAt') || jsonb_build_object(
    'status', 'rejected',
    'decisionReason', 'Too soon',
    'approvedById', pg_temp.did('multi'),
    'approvedByName', 'Multi Tester',
    'decidedAt', '2031-01-31T03:00:00.000Z'
  ),
  'reject_loan: trimmed reason, decided by the acting owner at now, releasedAt stays null and no installments (balance 5000, preview 0 / 5000)'
);

select is(
  pg_temp.rpc(c.persona, 'owner', c.statement),
  pg_temp.err(409, 'approval.not_pending', 'This request has already been decided.', '{"status":"rejected"}'),
  c.description
)
from (values
  ('owner', format('select api.reject_loan(%L, %L)', pg_temp.lid('l_rej'), '{"reason":"again"}'), 'reject_loan twice gets 409 approval.not_pending status rejected'),
  ('owner', format('select api.release_loan(%L, %L)', pg_temp.lid('l_rej'), jsonb_build_object('authorizationFileId', pg_temp.did('iou_cash'))), 'release_loan of a rejected loan gets 409 approval.not_pending')
) as c (persona, statement, description);

select is(
  (select count(*) from public.installments i where i.loan_id = pg_temp.lid('l_rej')),
  0::bigint,
  'a rejected loan has no installments'
);

select pg_temp.as_postgres();

select is(
  (select jsonb_build_array(h.name, h.day_fn, h.after_fn::regprocedure::text) from seed.hooks h where h.idx = 11),
  jsonb_build_array('loans', null, 'seed.hook_loans_after(date[],date)'),
  'hook 80 is registered at fixed PRNG index 11 with an after function only (the TS hook has no day)'
);

create temp table ln_pre_loans as select l.id from public.loans l;
create temp table ln_pre_expenses as select x.id from public.expenses x;

insert into storage.objects (bucket_id, name, owner_id, metadata)
select
  'files',
  seed.scoped_id(34, n)::text,
  seed.scoped_id(1, 1)::text,
  jsonb_build_object(
    'mimetype', 'application/pdf',
    'size', octet_length(convert_to(E'%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'UTF8'))
  )
from generate_series(3, 4) as n
where not exists (select 1 from storage.objects o where o.bucket_id = 'files' and o.name = seed.scoped_id(34, n)::text);

select lives_ok(
  $$select seed.run_history(2, array[11])$$,
  'run_history(2, [11]) runs the loans hook without error'
);

create temp view ln_seeded as
select l.* from public.loans l where l.id not in (select p.id from ln_pre_loans p);

select is(
  (
    select jsonb_agg(jsonb_build_array(s.employee_id, s.type, s.principal, s.term_months, s.status, s.approved_by, s.decision_reason) order by s.employee_id, s.type)
    from ln_seeded s
  ),
  jsonb_build_array(
    jsonb_build_array(seed.scoped_id(1, 2), 'advance', 100000, null, 'released', seed.scoped_id(1, 1), null),
    jsonb_build_array(seed.scoped_id(1, 2), 'loan', 500000, 6, 'requested', null, null),
    jsonb_build_array(seed.scoped_id(1, 3), 'advance', 150000, null, 'requested', null, null),
    jsonb_build_array(seed.scoped_id(1, 4), 'loan', 300000, 3, 'released', seed.scoped_id(1, 1), null),
    jsonb_build_array(seed.scoped_id(1, 7), 'advance', 250000, null, 'rejected', seed.scoped_id(1, 1), 'Already has an advance this pay period')
  ),
  'hook 80 requests the 5 TS loans: rider2 loan released, cashier advance released, multi advance rejected, rider1 advance and cashier 6-month loan pending'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(s.employee_id, f.id, f.original_name, f.mime = o.metadata ->> 'mimetype', f.size = (o.metadata ->> 'size')::bigint, f.uploaded_by) order by f.id)
    from ln_seeded s
    join public.files f on f.id = s.authorization_file_id
    join storage.objects o on o.bucket_id = 'files' and o.name = f.id::text
  ),
  jsonb_build_array(
    jsonb_build_array(seed.scoped_id(1, 4), seed.scoped_id(34, 3), 'IOU Ramil Bautista.pdf', true, true, seed.scoped_id(1, 1)),
    jsonb_build_array(seed.scoped_id(1, 2), seed.scoped_id(34, 4), 'IOU Ligaya Santos.pdf', true, true, seed.scoped_id(1, 1))
  ),
  'each released seed loan carries an owner-uploaded IOU file (fixed ids 34/3 and 34/4 after the two lab-report files) whose mime and size come from its storage object'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(s.employee_id, i.seq, i.due - (seed.window(2))[1], i.principal_part, i.paid) order by s.employee_id, i.seq)
    from ln_seeded s
    join public.installments i on i.loan_id = s.id
  ),
  jsonb_build_array(
    jsonb_build_array(seed.scoped_id(1, 2), 1, 0, 100000, false),
    jsonb_build_array(seed.scoped_id(1, 4), 1, ((seed.window(2))[1] + interval '1 month')::date - (seed.window(2))[1], 100000, false),
    jsonb_build_array(seed.scoped_id(1, 4), 2, ((seed.window(2))[1] + interval '2 months')::date - (seed.window(2))[1], 100000, false),
    jsonb_build_array(seed.scoped_id(1, 4), 3, ((seed.window(2))[1] + interval '3 months')::date - (seed.window(2))[1], 100000, false)
  ),
  'released seed loans get dated schedules: on a 2-day window every past date clamps to the first day, the advance is due that day, the 300000 x 3 loan pays 100000 a month'
);

select is(
  (
    select jsonb_agg(jsonb_build_array(x.note, x.amount, x.category_id, x.paid_by, x.source) order by x.amount)
    from public.expenses x
    where x.id not in (select p.id from ln_pre_expenses p)
  ),
  jsonb_build_array(
    jsonb_build_array('Advance — Ligaya Santos', 100000, seed.id(8, 7), seed.scoped_id(1, 1), 'owner'),
    jsonb_build_array('Loan — Ramil Bautista', 300000, seed.id(8, 7), seed.scoped_id(1, 1), 'owner')
  ),
  'each seed release books an owner expense in "Loans and advances" for the principal'
);

select ok(
  (select bool_and(app.to_loan(q)::text not like '%+00:00%') from app.loan_query q where q.id in (select s.id from ln_seeded s)),
  'seeded loans render with no +00:00 timestamps'
);


select * from finish();
rollback;

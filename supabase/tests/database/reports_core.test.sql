begin;
create extension if not exists pgtap with schema extensions;

select plan(69);

create temp table rc_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into rc_ids (label) values (did.label) on conflict do nothing;
  select i.id from rc_ids i where i.label = did.label;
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

create function pg_temp.rpc_text(persona text, active_role text, statement text)
returns jsonb
language plpgsql
as $$
declare
  result_text text;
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
    execute statement into result_text;
    result := jsonb_build_object('text', result_text);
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

create function pg_temp.err(status integer, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

do $$
begin
  perform set_config('wrs.now', '2026-12-10T04:00:00.000Z', true);

  perform app.auth_user_create(pg_temp.did('owner'), 'rc_owner', 'pass-owner');
  perform app.auth_user_create(pg_temp.did('cashier'), 'rc_cashier', 'pass-cashier');
  perform app.auth_user_create(pg_temp.did('rider'), 'rc_rider', 'pass-rider');

  insert into public.employees (id, username, first_name, last_name, phone, hire_date, active)
  values
    (pg_temp.did('owner'), 'rc_owner', 'Olga', 'Owner', '09170000301', '2024-01-01', true),
    (pg_temp.did('cashier'), 'rc_cashier', 'Cora', 'Cashier', '09170000302', '2024-01-01', true),
    (pg_temp.did('rider'), 'rc_rider', 'Rico', 'Rider', '09170000303', '2024-01-01', true);

  insert into public.employee_roles (employee_id, role)
  values
    (pg_temp.did('owner'), 'owner'),
    (pg_temp.did('owner'), 'cashier'),
    (pg_temp.did('cashier'), 'cashier'),
    (pg_temp.did('rider'), 'rider');
end;
$$;

select is(app.label('stock_status', 'ok'), 'OK', 'label stock_status ok');
select is(app.label('stock_status', 'soon'), 'Reorder soon', 'label stock_status soon');
select is(app.label('stock_status', 'reorder'), 'Reorder now', 'label stock_status reorder');
select is(app.label('container_type', 'round'), 'Round', 'label container_type round');
select is(app.label('container_type', 'slim'), 'Slim', 'label container_type slim');
select is(app.label('aging', 'current'), 'Current', 'label aging current');
select is(app.label('aging', '7'), '7 days', 'label aging 7');
select is(app.label('aging', '15'), '15 days', 'label aging 15');
select is(app.label('aging', '30+'), '30+ days', 'label aging 30+');
select is(app.label('expense_source', 'drawer'), 'Drawer', 'label expense_source drawer');
select is(app.label('expense_source', 'owner'), 'Owner', 'label expense_source owner');
select is(app.label('loan_status', 'requested'), 'Requested', 'label loan_status requested');
select is(app.label('loan_status', 'approved'), 'Approved', 'label loan_status approved');
select is(app.label('loan_status', 'released'), 'Released', 'label loan_status released');
select is(app.label('loan_status', 'paid'), 'Paid', 'label loan_status paid');
select is(app.label('loan_status', 'rejected'), 'Rejected', 'label loan_status rejected');
select is(app.label('loan_type', 'advance'), 'Advance', 'label loan_type advance');
select is(app.label('loan_type', 'loan'), 'Loan', 'label loan_type loan');
select is(app.label('maintenance_status', 'ok'), 'OK', 'label maintenance_status ok');
select is(app.label('maintenance_status', 'due'), 'Due soon', 'label maintenance_status due');
select is(app.label('maintenance_status', 'overdue'), 'Overdue', 'label maintenance_status overdue');
select is(app.label('payment', 'cash'), 'Cash', 'label payment cash');
select is(app.label('payment', 'e_wallet'), 'E-wallet', 'label payment e_wallet');
select is(app.label('payment', 'credit'), 'Credit', 'label payment credit');
select is(app.label('sale_source', 'walk_in'), 'Walk-in', 'label sale_source walk_in');
select is(app.label('sale_source', 'delivery'), 'Delivery', 'label sale_source delivery');
select is(app.label('shortage_source', 'trip'), 'Trip', 'label shortage_source trip');
select is(app.label('shortage_source', 'drawer'), 'Drawer', 'label shortage_source drawer');
select is(app.label('trip_status', 'open'), 'Open', 'label trip_status open');
select is(app.label('trip_status', 'returning'), 'Returning', 'label trip_status returning');
select is(app.label('trip_status', 'returned'), 'Returned', 'label trip_status returned');
select is(app.label('trip_status', 'reconciled'), 'Reconciled', 'label trip_status reconciled');
select is(app.label('unknown_domain', 'raw_val'), 'raw_val', 'label unknown domain returns input value');

select is(
  (select jsonb_build_object('from', r.from_date::text, 'to', r.to_date::text) from app.report_range('{}'::jsonb) r),
  '{"from":"2026-11-11","to":"2026-12-10"}'::jsonb,
  'report_range defaults to 30 inclusive days ending manila_today (2026-12-10 -> 2026-11-11)'
);

select is(
  (select jsonb_build_object('from', r.from_date::text, 'to', r.to_date::text) from app.report_range('{"from":"","to":""}'::jsonb) r),
  '{"from":"2026-11-11","to":"2026-12-10"}'::jsonb,
  'report_range treats empty strings as absent'
);

select is(
  (select jsonb_build_object('from', r.from_date::text, 'to', r.to_date::text) from app.report_range('{"to":"2026-09-30"}'::jsonb) r),
  '{"from":"2026-09-01","to":"2026-09-30"}'::jsonb,
  'report_range explicit to defaults from to 29 days earlier'
);

select is(
  (select jsonb_build_object('from', r.from_date::text, 'to', r.to_date::text) from app.report_range('{"from":"2026-09-10","to":"2026-12-10"}'::jsonb) r),
  '{"from":"2026-09-10","to":"2026-12-10"}'::jsonb,
  'report_range allows exact 92 inclusive days (to - from = 91)'
);

select is(
  pg_temp.rpc('postgres', null, 'select to_jsonb(app.report_range(''{"from":"2026-09-09","to":"2026-12-10"}''::jsonb))'),
  pg_temp.err(400, 'validation', 'The date range can''t be longer than 92 days.', '{"field":"from"}'::jsonb),
  'report_range rejects 93 inclusive days (to - from = 92) with 400 validation'
);

select is(
  pg_temp.rpc('postgres', null, 'select to_jsonb(app.report_range(''{"from":"2026-02-30"}''::jsonb))'),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"from"}'::jsonb),
  'report_range rejects invalid calendar date in from'
);

select is(
  pg_temp.rpc('postgres', null, 'select to_jsonb(app.report_range(''{"to":"not-a-date"}''::jsonb))'),
  pg_temp.err(400, 'validation', 'Some fields are invalid.', '{"field":"to"}'::jsonb),
  'report_range rejects malformed to date'
);

select is(
  app.to_csv(
    jsonb_build_object(
      'columns', jsonb_build_array(
        jsonb_build_object('key', 'name', 'label', 'Name, "Full"', 'align', 'left', 'format', 'text'),
        jsonb_build_object('key', 'amount', 'label', 'Amount', 'align', 'right', 'format', 'money'),
        jsonb_build_object('key', 'qty', 'label', 'Qty', 'align', 'right', 'format', 'number'),
        jsonb_build_object('key', 'day', 'label', 'Day', 'align', 'left', 'format', 'date'),
        jsonb_build_object('key', 'at', 'label', 'When', 'align', 'left', 'format', 'datetime')
      ),
      'rows', jsonb_build_array(
        jsonb_build_object('name', '=cmd|''/C calc''!A0', 'amount', 15000, 'qty', 12.50, 'day', '2026-09-05', 'at', '2026-12-10T18:30:00.000Z'),
        jsonb_build_object('name', 'Doe, "Jane"', 'amount', -125, 'qty', 0, 'day', '2026-09-05T17:00:00.000Z', 'at', null),
        jsonb_build_object('name', '+1-2', 'amount', -5, 'qty', 42, 'day', null, 'at', '=bad'),
        jsonb_build_object('name', '@mention', 'amount', 0, 'qty', null)
      )
    )
  ),
  '"Name, ""Full""",Amount,Qty,Day,When' || E'\r\n'
  || '''=cmd|''/C calc''!A0,150.00,12.5,2026-09-05,2026-12-11 02:30' || E'\r\n'
  || '"Doe, ""Jane""",-1.25,0,2026-09-06,' || E'\r\n'
  || '''+1-2,-0.05,42,,''=bad' || E'\r\n'
  || '''@mention,0.00,,,' || E'\r\n',
  'to_csv matches toCsv.ts byte-for-byte on formula prefix, quotes, money, numbers, dates, datetimes, nulls, CRLF'
);

select is(
  app.to_csv(
    jsonb_build_object(
      'columns', jsonb_build_array(
        jsonb_build_object('key', 'a', 'label', 'A', 'align', 'left', 'format', 'text'),
        jsonb_build_object('key', 'b', 'label', 'B', 'align', 'left', 'format', 'text')
      ),
      'rows', '[]'::jsonb
    )
  ),
  'A,B' || E'\r\n',
  'to_csv on empty rows returns header followed by CRLF'
);

select is(
  app.to_csv(
    jsonb_build_object(
      'columns', jsonb_build_array(
        jsonb_build_object('key', 'a', 'label', 'A', 'align', 'left', 'format', 'text'),
        jsonb_build_object('key', 'b', 'label', 'B', 'align', 'left', 'format', 'text')
      ),
      'rows', jsonb_build_array(
        jsonb_build_object('a', '-minus', 'b', E'\ttab')
      )
    )
  ),
  'A,B' || E'\r\n' || '''-minus,' || '''' || E'\ttab' || E'\r\n',
  'to_csv prefixes leading minus and tab with single quote'
);

select is(
  pg_temp.rpc('cashier', 'cashier', 'select api.list_report_summaries(''{}''::jsonb)'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'list_report_summaries rejects cashier active role with 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('rider', 'rider', 'select api.get_report(''sales'', ''{}''::jsonb)'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'get_report rejects rider active role with 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc_text('cashier', 'owner', 'select api.report_csv(''sales'', ''{}''::jsonb)'),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'report_csv rejects non-owner claiming owner with 403 auth.role_not_held'
);

select is(
  pg_temp.rpc('owner', 'cashier', 'select api.get_report(''sales'', ''{}''::jsonb)'),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  'get_report rejects owner acting as cashier with 403 auth.role_forbidden'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.get_report(''no-such-report'', ''{"from":"2020-01-01","to":"2026-12-10"}''::jsonb)'),
  pg_temp.err(404, 'not_found', 'Report not found.', '{"slug":"no-such-report"}'::jsonb),
  'get_report checks slug before range and raises 404 not_found for unknown slug'
);

select is(
  pg_temp.rpc_text('owner', 'owner', 'select api.report_csv(''no-such-report'', ''{}''::jsonb)'),
  pg_temp.err(404, 'not_found', 'Report not found.', '{"slug":"no-such-report"}'::jsonb),
  'report_csv raises 404 not_found for unknown slug'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.get_report(''sales'', ''{"from":"2026-09-09","to":"2026-12-10"}''::jsonb)'),
  pg_temp.err(400, 'validation', 'The date range can''t be longer than 92 days.', '{"field":"from"}'::jsonb),
  'get_report validates 92-day max range for valid slug'
);

select is(
  pg_temp.rpc('owner', 'owner', 'select api.list_report_summaries(''{"from":"2026-09-09","to":"2026-12-10"}''::jsonb)'),
  pg_temp.err(400, 'validation', 'The date range can''t be longer than 92 days.', '{"field":"from"}'::jsonb),
  'list_report_summaries validates 92-day max range'
);

select is(
  (
    select count(*)
    from unnest(array[
      'rider-reconciliation',
      'shortages',
      'cashier-variance',
      'sales',
      'credit-aging',
      'containers-held',
      'container-count-variance',
      'stock-reorder',
      'maintenance-due',
      'water-quality',
      'expenses',
      'payroll-summary',
      'loan-balances',
      'monthly-profit'
    ]) as s(slug)
    where jsonb_typeof(pg_temp.rpc('owner', 'owner', format('select api.get_report(%L, ''{}''::jsonb)', s.slug)) -> 'columns') = 'array'
      and jsonb_typeof(pg_temp.rpc('owner', 'owner', format('select api.get_report(%L, ''{}''::jsonb)', s.slug)) -> 'rows') = 'array'
  ),
  14::bigint,
  'get_report dispatches all 14 report slugs and returns columns and rows arrays'
);

select ok(has_function_privilege('authenticated', 'api.list_report_summaries(jsonb)', 'execute'), 'authenticated can execute api.list_report_summaries');
select ok(has_function_privilege('authenticated', 'api.get_report(text, jsonb)', 'execute'), 'authenticated can execute api.get_report');
select ok(has_function_privilege('authenticated', 'api.report_csv(text, jsonb)', 'execute'), 'authenticated can execute api.report_csv');
select ok(not has_function_privilege('anon', 'api.list_report_summaries(jsonb)', 'execute'), 'anon cannot execute api.list_report_summaries');
select ok(not has_function_privilege('anon', 'api.get_report(text, jsonb)', 'execute'), 'anon cannot execute api.get_report');
select ok(not has_function_privilege('anon', 'api.report_csv(text, jsonb)', 'execute'), 'anon cannot execute api.report_csv');
select ok(not has_function_privilege('authenticated', 'app.label(text, text)', 'execute'), 'authenticated cannot execute app.label');
select ok(not has_function_privilege('authenticated', 'app.report_range(jsonb)', 'execute'), 'authenticated cannot execute app.report_range');
select ok(not has_function_privilege('authenticated', 'app.csv_quote(text)', 'execute'), 'authenticated cannot execute app.csv_quote');
select ok(not has_function_privilege('authenticated', 'app.to_csv(jsonb)', 'execute'), 'authenticated cannot execute app.to_csv');
select ok(has_function_privilege('authenticated', 'app.list_report_summaries(jsonb)', 'execute'), 'authenticated can execute app.list_report_summaries');
select ok(has_function_privilege('authenticated', 'app.get_report(text, jsonb)', 'execute'), 'authenticated can execute app.get_report');
select ok(has_function_privilege('authenticated', 'app.report_csv(text, jsonb)', 'execute'), 'authenticated can execute app.report_csv');
select ok(not has_function_privilege('anon', 'app.list_report_summaries(jsonb)', 'execute'), 'anon cannot execute app.list_report_summaries');
select ok(not has_function_privilege('anon', 'app.get_report(text, jsonb)', 'execute'), 'anon cannot execute app.get_report');
select ok(not has_function_privilege('anon', 'app.report_csv(text, jsonb)', 'execute'), 'anon cannot execute app.report_csv');
select ok(not has_function_privilege('anon', 'app.to_csv(jsonb)', 'execute'), 'anon cannot execute app.to_csv');

select * from finish();
rollback;

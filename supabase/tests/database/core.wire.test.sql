begin;
create extension if not exists pgtap with schema extensions;

select plan(66);

create function pg_temp.wire_error(statement text)
returns jsonb
language plpgsql
as $$
declare
  error_state text;
  error_message text;
  error_detail text;
begin
  execute statement;

  return null;
exception when others then
  get stacked diagnostics error_state = returned_sqlstate, error_message = message_text, error_detail = pg_exception_detail;

  return jsonb_build_object('sqlstate', error_state, 'body', error_message::jsonb, 'detail', error_detail::jsonb);
end;
$$;

select is(
  (select extnamespace::regnamespace::text from pg_extension where extname = 'unaccent'),
  'extensions',
  'unaccent is installed in schema extensions'
);

select is(pg_get_function_arguments('app.iso(timestamptz)'::regprocedure) || ' -> ' || pg_get_function_result('app.iso(timestamptz)'::regprocedure), 'ts timestamp with time zone -> text', 'app.iso(ts timestamptz) returns text');
select is(pg_get_function_arguments('app.camel_keys(jsonb)'::regprocedure) || ' -> ' || pg_get_function_result('app.camel_keys(jsonb)'::regprocedure), '"row" jsonb -> jsonb', 'app.camel_keys(row jsonb) returns jsonb');
select is(pg_get_function_arguments('app.raise_error(integer, text, text, jsonb)'::regprocedure) || ' -> ' || pg_get_function_result('app.raise_error(integer, text, text, jsonb)'::regprocedure), 'status integer, code text, message text, details jsonb DEFAULT NULL::jsonb -> void', 'app.raise_error(status, code, message, details default null) returns void');
select is(pg_get_function_arguments('app.violation_status(text)'::regprocedure) || ' -> ' || pg_get_function_result('app.violation_status(text)'::regprocedure), 'code text -> integer', 'app.violation_status(code text) returns int');
select is(pg_get_function_arguments('app.violation(text, text, jsonb)'::regprocedure) || ' -> ' || pg_get_function_result('app.violation(text, text, jsonb)'::regprocedure), 'code text, message text, details jsonb DEFAULT NULL::jsonb -> void', 'app.violation(code, message, details default null) returns void');
select is(pg_get_function_arguments('app.page_bounds(jsonb)'::regprocedure) || ' -> ' || pg_get_function_result('app.page_bounds(jsonb)'::regprocedure), 'query jsonb, OUT page integer, OUT page_size integer, OUT skip integer -> record', 'app.page_bounds(query jsonb, out page, out page_size, out skip)');
select is(pg_get_function_arguments('app.page_json(jsonb, bigint, integer, integer)'::regprocedure) || ' -> ' || pg_get_function_result('app.page_json(jsonb, bigint, integer, integer)'::regprocedure), 'items jsonb, total bigint, page integer, page_size integer -> jsonb', 'app.page_json(items, total, page, page_size) returns jsonb');
select is(pg_get_function_arguments('app.matches(text, text)'::regprocedure) || ' -> ' || pg_get_function_result('app.matches(text, text)'::regprocedure), 'haystack text, q text -> boolean', 'app.matches(haystack text, q text) returns boolean');
select is(pg_get_function_arguments('app.full_name(text, text)'::regprocedure) || ' -> ' || pg_get_function_result('app.full_name(text, text)'::regprocedure), 'first_name text, last_name text -> text', 'app.full_name(first_name text, last_name text) returns text');
select is(pg_get_function_arguments('app.js_round(numeric)'::regprocedure) || ' -> ' || pg_get_function_result('app.js_round(numeric)'::regprocedure), 'x numeric -> bigint', 'app.js_round(x numeric) returns bigint');

create temp table wire_functions (fn regprocedure);

insert into wire_functions (fn) values
  ('app.iso(timestamptz)'),
  ('app.camel_keys(jsonb)'),
  ('app.raise_error(integer, text, text, jsonb)'),
  ('app.violation_status(text)'),
  ('app.violation(text, text, jsonb)'),
  ('app.page_bounds(jsonb)'),
  ('app.page_json(jsonb, bigint, integer, integer)'),
  ('app.matches(text, text)'),
  ('app.full_name(text, text)'),
  ('app.js_round(numeric)');

select is(
  (select count(*) from wire_functions cross join (values ('anon'), ('authenticated')) as grantee (role_name) where has_function_privilege(grantee.role_name, wire_functions.fn, 'execute')),
  0::bigint,
  'no wire helper is executable by anon or authenticated (10 helpers x 2 roles = 20 checks, 0 allowed)'
);

select is(
  (select count(*) from wire_functions join pg_proc on pg_proc.oid = wire_functions.fn where pg_proc.proconfig = array['search_path=""']),
  10::bigint,
  'all 10 wire helpers pin search_path to empty'
);

select is(app.iso('2026-12-10 05:47:31.123+00'), '2026-12-10T05:47:31.123Z', 'iso: 05:47:31.123 UTC -> 2026-12-10T05:47:31.123Z (Date.toISOString)');
select is(app.iso('2026-12-10 13:47:31.120+08'), '2026-12-10T05:47:31.120Z', 'iso: 13:47:31.120+08 -> 05:47:31.120Z, converted to UTC and keeps the trailing zero ms');
select is(app.iso('2026-01-02 03:04:00+00'), '2026-01-02T03:04:00.000Z', 'iso: 03:04:00 UTC -> 2026-01-02T03:04:00.000Z, never …:00+00:00');
select is(app.iso('2026-12-31 23:59:59.999-08'), '2027-01-01T07:59:59.999Z', 'iso: 23:59:59.999-08 rolls into 2027-01-01T07:59:59.999Z');
select is(app.iso(null), null, 'iso: null in -> null out');
select is(position('+00:00' in app.iso(now())), 0, 'iso: output of now() never contains +00:00');

select is(app.camel_keys('{"created_at": "x", "a_b_c": 1}'), '{"createdAt": "x", "aBC": 1}'::jsonb, 'camel_keys: created_at -> createdAt, a_b_c -> aBC (/_([a-z])/g uppercases each letter after _)');
select is(app.camel_keys('{"_id": 1, "a__b": 2, "x_Y": 3, "tail_": 4, "plain": 5, "line_2": 6}'), '{"Id": 1, "a_B": 2, "x_Y": 3, "tail_": 4, "plain": 5, "line_2": 6}'::jsonb, 'camel_keys: _id -> Id, a__b -> a_B, x_Y/tail_/line_2 unchanged (only _ before a-z matches)');
select is(app.camel_keys('{"outer_key": {"inner_key": 1}, "list_items": [{"deep_key": 2}]}'), '{"outerKey": {"inner_key": 1}, "listItems": [{"deep_key": 2}]}'::jsonb, 'camel_keys: shallow, nested keys keep snake_case (toCamelRow maps top-level entries only)');
select is(app.camel_keys('{}'), '{}'::jsonb, 'camel_keys: {} -> {}');
select is(app.camel_keys(null), null, 'camel_keys: null in -> null out');

select throws_ok(
  $$select app.raise_error(409, 'trip.open_exists', 'A trip is already open.', '{"tripId": "t1"}')$$,
  'PGRST',
  null,
  'raise_error: raises SQLSTATE PGRST'
);
select is(
  pg_temp.wire_error($$select app.raise_error(409, 'trip.open_exists', 'A trip is already open.', '{"tripId": "t1"}')$$),
  '{"sqlstate": "PGRST", "body": {"code": "trip.open_exists", "message": "A trip is already open.", "details": "{\"tripId\": \"t1\"}", "hint": null}, "detail": {"status": 409, "headers": {}}}'::jsonb,
  'raise_error: message = {code, message, details as JSON string {"tripId": "t1"}, hint null}, detail = {status 409, headers {}}'
);
select is(
  pg_temp.wire_error($$select app.raise_error(400, 'validation', 'Some fields are invalid.')$$),
  '{"sqlstate": "PGRST", "body": {"code": "validation", "message": "Some fields are invalid.", "details": null, "hint": null}, "detail": {"status": 400, "headers": {}}}'::jsonb,
  'raise_error: omitted details -> details null, status 400'
);

create temp table violation_map (code text, status integer);

insert into violation_map (code, status) values
  ('trip.open_exists', 409),
  ('trip.not_open', 409),
  ('trip.not_returning', 409),
  ('trip.not_returned', 409),
  ('delivery.duplicate', 409),
  ('drawer.open_exists', 409),
  ('drawer.not_open', 409),
  ('customer.duplicate_phone', 409),
  ('customer.duplicate_name', 409),
  ('customer.release_not_due', 409),
  ('payroll.overlap', 409),
  ('payroll.finalized', 409),
  ('shortage.not_in_run', 409),
  ('shortage.already_deducted', 409),
  ('void.already_voided', 409),
  ('approval.not_pending', 409),
  ('expense.session_closed', 409),
  ('credit.not_enabled', 422),
  ('credit.over_limit', 422),
  ('deposit.required', 422),
  ('trip.over_remaining', 422),
  ('product.not_deliverable', 422),
  ('payment.over_balance', 422),
  ('price.changed', 422),
  ('meter.below_last', 422),
  ('loan.over_max', 422),
  ('loan.authorization_required', 422),
  ('customer.interval_required', 422),
  ('setting.not_set', 422),
  ('file.type_not_allowed', 422),
  ('file.too_large', 422),
  ('reference.not_found', 422);

select is((select count(*) from violation_map), 32::bigint, 'violation_status: fixture holds all 32 VIOLATION_STATUS entries (17 x 409, 15 x 422)');
select is((select count(*) from violation_map where app.violation_status(code) is distinct from status), 0::bigint, 'violation_status: every VIOLATION_STATUS code maps to its TS status');
select is(app.violation_status('auth.role_forbidden'), 500, 'violation_status: unknown code -> 500 (TS statusCode undefined -> reply.code throws FST_ERR_BAD_STATUS_CODE -> 500)');
select is((select provolatile from pg_proc where oid = 'app.raise_error(integer, text, text, jsonb)'::regprocedure), 's', 'app.raise_error is STABLE');

select is(
  pg_temp.wire_error($$select app.violation('trip.open_exists', 'A trip is already open.')$$),
  '{"sqlstate": "PGRST", "body": {"code": "trip.open_exists", "message": "A trip is already open.", "details": null, "hint": null}, "detail": {"status": 409, "headers": {}}}'::jsonb,
  'violation: wrs.mode unset -> strict, raises 409 trip.open_exists'
);

set local wrs.mode = 'strict';

select is(
  pg_temp.wire_error($$select app.violation('credit.over_limit', 'Over the credit limit.', '{"limit": 500}')$$),
  '{"sqlstate": "PGRST", "body": {"code": "credit.over_limit", "message": "Over the credit limit.", "details": "{\"limit\": 500}", "hint": null}, "detail": {"status": 422, "headers": {}}}'::jsonb,
  'violation: wrs.mode strict -> raises 422 credit.over_limit with details {"limit": 500}'
);

set local wrs.mode = 'record';
set local wrs.violations = '';

select lives_ok($$select app.violation('trip.not_open', 'm1')$$, 'violation: record mode does not raise');
select lives_ok($$select app.violation('loan.over_max', 'm2', '{"max": 5}')$$, 'violation: record mode appends a second violation');
select is(
  current_setting('wrs.violations')::jsonb,
  '[{"code": "trip.not_open", "message": "m1", "details": null}, {"code": "loan.over_max", "message": "m2", "details": {"max": 5}}]'::jsonb,
  'violation: record mode collects [{trip.not_open, m1}, {loan.over_max, m2, {max 5}}] in push order starting from empty'
);

set local wrs.mode = '';
set local wrs.violations = '';

select is((select to_jsonb(bounds) from app.page_bounds('{}') as bounds), '{"page": 1, "page_size": 25, "skip": 0}'::jsonb, 'page_bounds: {} -> page 1, size 25, skip (1-1)*25 = 0');
select is((select to_jsonb(bounds) from app.page_bounds(null) as bounds), '{"page": 1, "page_size": 25, "skip": 0}'::jsonb, 'page_bounds: null query -> defaults 1/25/0');
select is((select to_jsonb(bounds) from app.page_bounds('{"page": "", "pageSize": ""}') as bounds), '{"page": 1, "page_size": 25, "skip": 0}'::jsonb, 'page_bounds: empty strings are absent -> defaults 1/25/0');
select is((select to_jsonb(bounds) from app.page_bounds('{"page": null, "pageSize": null}') as bounds), '{"page": 1, "page_size": 25, "skip": 0}'::jsonb, 'page_bounds: JSON nulls are absent -> defaults 1/25/0');
select is((select to_jsonb(bounds) from app.page_bounds('{"page": "2", "pageSize": 10}') as bounds), '{"page": 2, "page_size": 10, "skip": 10}'::jsonb, 'page_bounds: page "2" (string), pageSize 10 -> skip (2-1)*10 = 10');
select is((select to_jsonb(bounds) from app.page_bounds('{"page": 3, "pageSize": "100"}') as bounds), '{"page": 3, "page_size": 100, "skip": 200}'::jsonb, 'page_bounds: page 3, pageSize "100" (max) -> skip (3-1)*100 = 200');
select is(pg_temp.wire_error($$select app.page_bounds('{"page": 0}')$$) -> 'body', '{"code": "validation", "message": "Some fields are invalid.", "details": "{\"field\": \"page\"}", "hint": null}'::jsonb, 'page_bounds: page 0 < min(1) -> 400 validation, field page');
select is(pg_temp.wire_error($$select app.page_bounds('{"page": 0}')$$) -> 'detail', '{"status": 400, "headers": {}}'::jsonb, 'page_bounds: page 0 -> status 400');
select is(pg_temp.wire_error($$select app.page_bounds('{"pageSize": 101}')$$) -> 'body' ->> 'details', '{"field": "pageSize"}', 'page_bounds: pageSize 101 > max(100) -> 400, field pageSize');
select is(pg_temp.wire_error($$select app.page_bounds('{"pageSize": "0"}')$$) -> 'body' ->> 'details', '{"field": "pageSize"}', 'page_bounds: pageSize "0" < min(1) -> 400, field pageSize');
select is(pg_temp.wire_error($$select app.page_bounds('{"page": 1.5}')$$) -> 'body' ->> 'details', '{"field": "page"}', 'page_bounds: page 1.5 fails int() -> 400, field page');
select is(pg_temp.wire_error($$select app.page_bounds('{"page": "abc"}')$$) -> 'body' ->> 'details', '{"field": "page"}', 'page_bounds: page "abc" -> Number NaN -> 400, field page');
select is(pg_temp.wire_error($$select app.page_bounds('{"page": "Infinity"}')$$) -> 'body' ->> 'details', '{"field": "page"}', 'page_bounds: page "Infinity" fails int() -> 400, field page');

select is(app.page_json('[{"id": 1}]', 7, 2, 25), '{"items": [{"id": 1}], "total": 7, "page": 2, "pageSize": 25}'::jsonb, 'page_json: -> {items, total 7, page 2, pageSize 25}');
select is(app.page_json(null, 0, 1, 25), '{"items": [], "total": 0, "page": 1, "pageSize": 25}'::jsonb, 'page_json: null items -> []');

select is(app.matches('Peña', 'pena'), true, 'matches: Peña contains pena (accent- and case-insensitive)');
select is(app.matches('JUAN PEÑA', 'peñA'), true, 'matches: JUAN PEÑA contains peñA');
select is(app.matches('x', ''), true, 'matches: empty q -> true');
select is(app.matches('x', null), true, 'matches: null q -> true');
select is(app.matches('abc', 'zz'), false, 'matches: abc does not contain zz');
select is(app.matches('axb', 'a_b'), false, 'matches: _ in q is literal, so axb does not match a_b');
select is(app.matches('1000', '0%'), false, 'matches: % in q is literal, so 1000 does not match 0%');
select is(app.matches('100%', '0%'), true, 'matches: 100% contains literal 0%');
select is(app.matches('a_b', 'a\_b'), false, 'matches: \ in q is literal, so a_b does not contain a\_b');
select is(app.matches('a\_b', 'a\_b'), true, 'matches: a\_b contains literal a\_b');

select is(app.full_name('Juan', 'Dela Cruz'), 'Juan Dela Cruz', 'full_name: concat(Juan, space, Dela Cruz) -> Juan Dela Cruz');
select is(app.full_name(null, 'Cruz'), null, 'full_name: MySQL concat with a null part -> null');

select is(app.js_round(2.5), 3::bigint, 'js_round: Math.round(2.5) = 3');
select is(app.js_round(-2.5), -2::bigint, 'js_round: Math.round(-2.5) = -2 (floor(-2.5 + 0.5))');
select is(app.js_round(0.49999), 0::bigint, 'js_round: Math.round(0.49999) = 0');

select * from finish();
rollback;

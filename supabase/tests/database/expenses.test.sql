begin;
create extension if not exists pgtap with schema extensions;

select plan(88);

do $$
begin
  perform pg_temp.use_own_seed_scope();
end
$$;

create temp table ex_ids (
  label text primary key,
  id uuid not null default gen_random_uuid()
);

create function pg_temp.did(label text)
returns uuid
language sql
as $$
  insert into ex_ids (label) values (did.label) on conflict do nothing;
  select i.id from ex_ids i where i.label = did.label;
$$;

create temp table ex_results (
  label text primary key,
  body jsonb
);

create function pg_temp.res(label text)
returns jsonb
language sql
stable
as $$
  select r.body from ex_results r where r.label = res.label
$$;

create function pg_temp.keep(label text, body jsonb)
returns jsonb
language sql
as $$
  insert into ex_results (label, body) values (keep.label, keep.body)
  on conflict (label) do update set body = excluded.body
  returning ex_results.body;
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

create function pg_temp.err(status int, code text, message text, details jsonb default null)
returns jsonb
language sql
immutable
as $$
  select jsonb_strip_nulls(jsonb_build_object('error', err.code, 'status', err.status, 'message', err.message, 'details', err.details))
$$;

create function pg_temp.iso_now()
returns text
language sql
stable
as $$
  select to_char(now()::timestamptz(3) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

select set_config('ex.sfx', substr(md5(random()::text), 1, 8), true);

create temp table ex_people (
  label text primary key,
  roles public.role[] not null,
  username text not null
);

insert into ex_people (label, roles, username)
select p.label, p.roles::public.role[], 'Expense_' || p.label || '_' || current_setting('ex.sfx')
from (values
  ('owner', '{owner}'),
  ('cashier', '{cashier}'),
  ('idle', '{cashier}'),
  ('multi', '{owner,cashier}'),
  ('rider', '{rider}')
) as p (label, roles);

do $$
declare
  person record;
begin
  for person in select p.label, p.username from ex_people p loop
    perform app.auth_user_create(pg_temp.did(person.label), person.username, 'pass-' || person.label);
  end loop;
end
$$;

insert into public.employees (id, username, hire_date, first_name, last_name)
select pg_temp.did(p.label), p.username, date '2026-01-05', initcap(p.label), 'Tester'
from ex_people p;

insert into public.employee_roles (employee_id, role)
select pg_temp.did(p.label), r.role
from ex_people p
cross join lateral unnest(p.roles) as r (role);

insert into public.expense_categories (id, name, created_at, updated_at)
values
  (pg_temp.did('cat_a'), 'alpha exp ' || current_setting('ex.sfx'), '2026-01-02T03:04:05.678Z', '2026-01-02T03:04:05.678Z'),
  (pg_temp.did('cat_z'), 'Zeta exp ' || current_setting('ex.sfx'), '2026-01-02T03:04:05.678Z', '2026-01-02T03:04:05.678Z'),
  (pg_temp.did('cat_l'), 'list exp ' || current_setting('ex.sfx'), '2026-01-02T03:04:05.678Z', '2026-01-02T03:04:05.678Z');

insert into public.consumables (id, name, unit, kind)
values (pg_temp.did('cons'), 'Expense test cap ' || current_setting('ex.sfx'), 'pc', 'per_unit');

insert into public.files (id, original_name, mime, size, uploaded_by)
values (pg_temp.did('file'), 'receipt.jpg', 'image/jpeg', 1024, pg_temp.did('owner'));

select set_config('wrs.now', '2026-03-15T16:30:00.000Z', true);

select is(
  pg_temp.rpc('anon', null, $$select api.list_expenses('{}')$$),
  '{"error":"42501"}'::jsonb,
  'anon cannot execute api.list_expenses: execute is granted to authenticated only'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select app.load_expense(%L)', gen_random_uuid())),
  '{"error":"42501"}'::jsonb,
  'authenticated cannot execute the internal helper app.load_expense: it has no grant'
);

select is(
  pg_temp.rpc('cashier', 'owner', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100))),
  pg_temp.err(403, 'auth.role_not_held', 'You don''t hold that role.'),
  'create_expense: a cashier sending x-active-role owner gets 403 auth.role_not_held'
);

select is(
  pg_temp.rpc(c.persona, c.active_role, c.statement),
  pg_temp.err(403, 'auth.role_forbidden', 'Your role can''t do this.'),
  format('gate: %s as %s gets 403 auth.role_forbidden (%s)', c.persona, c.active_role, c.statement)
)
from (values
  ('rider', 'rider', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100))),
  ('cashier', 'cashier', $$select api.list_expenses('{}')$$),
  ('cashier', 'cashier', format('select api.update_expense(%L, %L)', gen_random_uuid(), '{}')),
  ('cashier', 'cashier', format('select api.delete_expense(%L)', gen_random_uuid())),
  ('rider', 'rider', $$select api.list_expense_categories()$$)
) as c (persona, active_role, statement);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.create_expense(%L)', c.body)),
  pg_temp.invalid(c.field),
  format('create_expense body %s is rejected with 400 field %s', c.body, c.field)
)
from (
  select v.body, v.field
  from (values
    ('[]'::jsonb, 'body'),
    ('{"amount":100}'::jsonb, 'categoryId'),
    (jsonb_build_object('categoryId', 'not-a-uuid', 'amount', 100), 'categoryId'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 0), 'amount'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 1.5), 'amount'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 2147483648), 'amount'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', '100'), 'amount'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'note', '   '), 'note'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'note', repeat('x', 256)), 'note'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'note', null), 'note'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'consumableId', 'x', 'qty', 1), 'consumableId'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'consumableId', pg_temp.did('cons'), 'qty', 0), 'qty'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'consumableId', pg_temp.did('cons'), 'qty', '2'), 'qty'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'consumableId', pg_temp.did('cons')), 'qty'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'qty', 2), 'qty'),
    (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'receiptFileId', 'nope'), 'receiptFileId')
  ) as v (body, field)
) as c;

select is(
  pg_temp.rpc('idle', 'cashier', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100))),
  pg_temp.err(409, 'drawer.not_open', 'Open your drawer first.'),
  'create_expense ★ cashier branch: a cashier without an open drawer gets 409 drawer.not_open (requireOpen runs before any lookup, expense.ts:57)'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.create_expense(%L)', c.body)),
  pg_temp.err(422, 'reference.not_found', c.message, jsonb_build_object('field', c.field)),
  format('create_expense with an unknown %s gets 422 reference.not_found', c.field)
)
from (values
  (jsonb_build_object('categoryId', gen_random_uuid(), 'amount', 100), 'categoryId', 'Referenced record not found.'),
  (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'receiptFileId', gen_random_uuid()), 'receiptFileId', 'Referenced record not found.'),
  (jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 100, 'consumableId', gen_random_uuid(), 'qty', 1, 'note', 'ghost restock'), 'consumableId', 'Consumable not found.')
) as c (body, field, message);

select is(
  (select count(*) from public.expenses x where x.note = 'ghost restock'),
  0::bigint,
  'create_expense with an unknown consumable inserts no expense (addStockEntry raises before insertRecord)'
);

select pg_temp.keep('c_owner', pg_temp.rpc('owner', 'owner', format('select api.create_expense(%L)', jsonb_build_object(
  'categoryId', pg_temp.did('cat_a'),
  'amount', 150000,
  'note', '  Ice bags  ',
  'receiptFileId', pg_temp.did('file')
))));

select is(
  pg_temp.res('c_owner') - 'id',
  jsonb_build_object(
    'categoryId', pg_temp.did('cat_a'),
    'categoryName', 'alpha exp ' || current_setting('ex.sfx'),
    'amount', 150000,
    'date', '2026-03-16',
    'paidBy', pg_temp.did('owner'),
    'paidByName', 'Owner Tester',
    'source', 'owner',
    'drawerSessionId', null,
    'receiptFileId', pg_temp.did('file'),
    'note', 'Ice bags',
    'consumableId', null,
    'qty', null,
    'refType', null,
    'refId', null,
    'deletedAt', null,
    'deletedBy', null,
    'createdAt', '2026-03-15T16:30:00.000Z',
    'updatedAt', pg_temp.iso_now()
  ),
  'create_expense ★ owner branch: source owner, no drawer; date = manilaToday(now): 2026-03-15T16:30Z is 2026-03-16 00:30 Manila; note "  Ice bags  " trimmed to "Ice bags"'
);

select ok(app.is_uuid(pg_temp.res('c_owner') ->> 'id'), 'create_expense returns a generated uuid id');

select pg_temp.keep('drawer_cashier', pg_temp.rpc('cashier', 'cashier', $$select api.open_drawer('{"openingCash":100000}')$$));
select pg_temp.keep('drawer_multi', pg_temp.rpc('multi', 'cashier', $$select api.open_drawer('{"openingCash":100000}')$$));

select pg_temp.keep('e_drawer', pg_temp.rpc('cashier', 'cashier', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 2000, 'note', 'drawer one'))));

select is(
  jsonb_build_array(pg_temp.res('e_drawer') ->> 'source', pg_temp.res('e_drawer') ->> 'drawerSessionId', pg_temp.res('e_drawer') ->> 'paidBy'),
  jsonb_build_array('drawer', pg_temp.res('drawer_cashier') ->> 'id', pg_temp.did('cashier')),
  'create_expense ★ cashier branch: source drawer on the cashier''s open session, paid by the cashier'
);

select is(
  (
    select jsonb_build_array(r ->> 'source', r ->> 'drawerSessionId')
    from pg_temp.rpc('multi', 'cashier', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 300))) as r
  ),
  jsonb_build_array('drawer', pg_temp.res('drawer_multi') ->> 'id'),
  'create_expense ★ follows activeRole, not held roles: an owner+cashier acting as cashier records a drawer expense on their own session'
);

select is(
  (
    select jsonb_build_array(r ->> 'source', r ->> 'drawerSessionId')
    from pg_temp.rpc('multi', 'owner', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 300))) as r
  ),
  jsonb_build_array('owner', null),
  'create_expense ★ the same owner+cashier acting as owner records an owner expense with no drawer session despite the open drawer'
);

select pg_temp.keep('e_stock', pg_temp.rpc('owner', 'owner', format('select api.create_expense(%L)', jsonb_build_object(
  'categoryId', pg_temp.did('cat_a'),
  'amount', 5000,
  'consumableId', pg_temp.did('cons'),
  'qty', 500
))));

select is(
  jsonb_build_array(pg_temp.res('e_stock') -> 'consumableId', pg_temp.res('e_stock') -> 'qty'),
  jsonb_build_array(pg_temp.did('cons'), 500),
  'create_expense with consumable + qty stores both on the expense'
);

select is(
  (
    select jsonb_agg(jsonb_build_object('kind', s.kind, 'qty', trim_scale(s.qty), 'refType', s.ref_type, 'createdBy', s.created_by))
    from public.stock_entries s
    where s.ref_id = (pg_temp.res('e_stock') ->> 'id')::uuid
  ),
  jsonb_build_array(jsonb_build_object('kind', 'restock', 'qty', 500, 'refType', 'expense', 'createdBy', pg_temp.did('owner'))),
  'create_expense with consumable + qty adds one restock stock entry of +500 referencing the expense (expense.ts:66-68)'
);

select pg_temp.keep('e_owner', pg_temp.rpc('owner', 'owner', format('select api.create_expense(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_a'), 'amount', 1000))));

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_owner') ->> 'id', c.body)),
  pg_temp.invalid(c.field),
  format('update_expense body %s is rejected with 400 field %s', c.body, c.field)
)
from (values
  ('[]'::jsonb, 'body'),
  ('{"categoryId":null}'::jsonb, 'categoryId'),
  ('{"amount":0}'::jsonb, 'amount'),
  ('{"note":""}'::jsonb, 'note'),
  ('{"consumableId":null}'::jsonb, 'consumableId'),
  ('{"qty":-1}'::jsonb, 'qty'),
  ('{"receiptFileId":"x"}'::jsonb, 'receiptFileId')
) as c (body, field);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', gen_random_uuid(), '{"amount":5}')),
  pg_temp.err(404, 'not_found', 'Expense not found.'),
  'update_expense on an unknown id gets 404 not_found'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', gen_random_uuid(), '{"amount":0}')),
  pg_temp.invalid('amount'),
  'update_expense validates the body before the row lookup (zod runs before the handler)'
);

select is(
  (pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_drawer') ->> 'id', '{"amount":2500}'))) -> 'amount',
  '2500'::jsonb,
  'update_expense: a drawer expense amount can change while its session is open (2000 -> 2500)'
);

select pg_temp.keep('close_cashier', pg_temp.rpc('cashier', 'cashier', $$select api.close_drawer('{"countedCash":0}')$$));

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_drawer') ->> 'id', c.body)),
  pg_temp.err(409, 'expense.session_closed', 'This drawer session is closed. Only category, note and receipt can change.'),
  format('update_expense on a drawer expense of a closed session with %s gets 409 expense.session_closed', c.body)
)
from (values
  ('{"amount":2600}'::jsonb),
  (jsonb_build_object('consumableId', pg_temp.did('cons'), 'qty', 1))
) as c (body);

select is(
  (
    select jsonb_build_array(r -> 'amount', r -> 'note', r -> 'categoryName')
    from pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_drawer') ->> 'id', jsonb_build_object(
      'amount', 2500,
      'note', 'late note',
      'categoryId', pg_temp.did('cat_z')
    ))) as r
  ),
  jsonb_build_array(2500, 'late note', 'Zeta exp ' || current_setting('ex.sfx')),
  'update_expense on a closed session still changes category and note; resending the same amount (2500 = current) is not an amount change'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_owner') ->> 'id', c.body)),
  pg_temp.err(422, 'validation', 'Consumable and qty go together.', jsonb_build_object('field', c.field)),
  format('update_expense %s on an expense without restock gets 422 validation field %s', c.body, c.field)
)
from (values
  (jsonb_build_object('consumableId', pg_temp.did('cons')), 'qty'),
  ('{"qty":3}'::jsonb, 'consumableId')
) as c (body, field);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_owner') ->> 'id', c.body)),
  pg_temp.err(422, 'reference.not_found', 'Referenced record not found.', jsonb_build_object('field', c.field)),
  format('update_expense with an unknown %s gets 422 reference.not_found', c.field)
)
from (values
  (jsonb_build_object('categoryId', gen_random_uuid()), 'categoryId'),
  (jsonb_build_object('receiptFileId', gen_random_uuid()), 'receiptFileId')
) as c (body, field);

select is(
  (
    select jsonb_build_array(r -> 'note', r -> 'receiptFileId')
    from pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_owner') ->> 'id', jsonb_build_object(
      'note', '  fixed  ',
      'receiptFileId', pg_temp.did('file')
    ))) as r
  ),
  jsonb_build_array('fixed', pg_temp.did('file')),
  'update_expense sets a trimmed note and a receipt'
);

select is(
  (
    select jsonb_build_array(r -> 'note', r -> 'receiptFileId', r -> 'amount')
    from pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_owner') ->> 'id', '{"note":null,"receiptFileId":null}')) as r
  ),
  '[null, null, 1000]'::jsonb,
  'update_expense clears note and receipt with null and leaves absent fields as they were'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_owner') ->> 'id', '{"foo":1}')),
  app.load_expense((pg_temp.res('e_owner') ->> 'id')::uuid),
  'update_expense with no known fields updates nothing and returns the current expense (unknown keys are stripped like zod)'
);

select is(
  (pg_temp.rpc('owner', 'owner', format('select api.update_expense(%L, %L)', pg_temp.res('e_stock') ->> 'id', '{"qty":400}'))) -> 'qty',
  '400'::jsonb,
  'update_expense changes the restock qty 500 -> 400'
);

select is(
  (
    select array_agg(format('%s:%s', s.kind, trim_scale(s.qty)) order by s.kind::text, s.qty)
    from public.stock_entries s
    where s.ref_id = (pg_temp.res('e_stock') ->> 'id')::uuid
  ),
  array['expense_reversal:-500', 'restock:400', 'restock:500'],
  'update_expense restock change reverses the old entry (-500) and books the new one (+400) (expense.ts:181-186)'
);

select set_config('wrs.now', '2026-03-20T01:00:00.000Z', true);

select is(
  (
    select jsonb_build_array(r -> 'deletedAt', r -> 'deletedBy', r -> 'amount')
    from pg_temp.rpc('owner', 'owner', format('select api.delete_expense(%L)', pg_temp.res('e_stock') ->> 'id')) as r
  ),
  jsonb_build_array('2026-03-20T01:00:00.000Z', pg_temp.did('owner'), 5000),
  'delete_expense soft-deletes: deletedAt = now (ISO Z), deletedBy = the owner, row returned'
);

select is(
  (select sum(s.qty) from public.stock_entries s where s.ref_id = (pg_temp.res('e_stock') ->> 'id')::uuid),
  0::numeric,
  'delete_expense reverses the live restock: +500 -500 +400 -400 = 0 on hand from this expense'
);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.%s', c.call)),
  pg_temp.err(404, 'not_found', 'Expense not found.'),
  format('a deleted expense is not live: %s gets 404', c.call)
)
from (values
  (format('delete_expense(%L)', pg_temp.res('e_stock') ->> 'id')),
  (format('update_expense(%L, %L)', pg_temp.res('e_stock') ->> 'id', '{"note":"x"}'))
) as c (call);

select ok(
  (pg_temp.rpc('owner', 'owner', format('select api.delete_expense(%L)', pg_temp.res('e_drawer') ->> 'id'))) ->> 'deletedAt' is not null,
  'delete_expense of a drawer expense in a closed session is allowed (deleteExpense has no session check)'
);

do $$
declare
  fixture record;
begin
  for fixture in
    select *
    from (values
      ('L1', 100, '2026-01-31T15:59:59.000Z'),
      ('L2', 200, '2026-01-31T16:00:00.000Z'),
      ('L3', 300, '2026-02-10T01:00:00.000Z'),
      ('L4', 400, '2026-02-10T02:00:00.000Z'),
      ('L5', 500, '2026-02-10T03:00:00.000Z')
    ) as f (note, amount, at)
  loop
    perform set_config('wrs.now', fixture.at, true);
    perform pg_temp.keep(fixture.note, pg_temp.rpc('owner', 'owner', format('select api.create_expense(%L)', jsonb_build_object(
      'categoryId', pg_temp.did('cat_l'),
      'amount', fixture.amount,
      'note', fixture.note
    ))));
  end loop;
end
$$;

select pg_temp.rpc('owner', 'owner', format('select api.delete_expense(%L)', pg_temp.res('L5') ->> 'id'));

select is(
  (
    select jsonb_build_object('notes', jsonb_path_query_array(r, '$.items[*].note'), 'total', r -> 'total', 'page', r -> 'page', 'pageSize', r -> 'pageSize', 'totals', r -> 'totals')
    from pg_temp.rpc('owner', 'owner', format('select api.list_expenses(%L)', c.query)) as r
  ),
  c.expected,
  format('list_expenses %s: %s', c.query, c.why)
)
from (values
  (
    jsonb_build_object('categoryId', pg_temp.did('cat_l')),
    '{"notes":["L4","L3","L2","L1"],"total":4,"page":1,"pageSize":25,"totals":{"amount":1000}}'::jsonb,
    'deleted L5 excluded; date desc then createdAt desc; totals 100+200+300+400 = 1000'
  ),
  (
    jsonb_build_object('categoryId', pg_temp.did('cat_l'), 'month', '2026-02'),
    '{"notes":["L4","L3","L2"],"total":3,"page":1,"pageSize":25,"totals":{"amount":900}}'::jsonb,
    'L2 created 2026-01-31T16:00Z is 2026-02-01 Manila, so February totals 200+300+400 = 900'
  ),
  (
    jsonb_build_object('categoryId', pg_temp.did('cat_l'), 'month', '2026-01'),
    '{"notes":["L1"],"total":1,"page":1,"pageSize":25,"totals":{"amount":100}}'::jsonb,
    'L1 created 2026-01-31T15:59:59Z is 23:59:59 Manila on Jan 31'
  ),
  (
    jsonb_build_object('categoryId', pg_temp.did('cat_l'), 'page', 2, 'pageSize', 3),
    '{"notes":["L1"],"total":4,"page":2,"pageSize":3,"totals":{"amount":1000}}'::jsonb,
    'page 2 of size 3 skips 3 rows; totals ignore paging'
  ),
  (
    jsonb_build_object('categoryId', pg_temp.did('cat_l'), 'page', '3', 'pageSize', '3'),
    '{"notes":[],"total":4,"page":3,"pageSize":3,"totals":{"amount":1000}}'::jsonb,
    'page past the end returns items [] (page numbers may arrive as strings)'
  ),
  (
    jsonb_build_object('categoryId', pg_temp.did('cat_l'), 'month', '', 'q', ''),
    '{"notes":["L4","L3","L2","L1"],"total":4,"page":1,"pageSize":25,"totals":{"amount":1000}}'::jsonb,
    'empty strings mean absent filters'
  ),
  (
    jsonb_build_object('categoryId', gen_random_uuid()),
    '{"notes":[],"total":0,"page":1,"pageSize":25,"totals":{"amount":0}}'::jsonb,
    'an unknown category gives an empty page with totals 0'
  )
) as c (query, expected, why);

select is(
  pg_temp.rpc('owner', 'owner', format('select api.list_expenses(%L)', c.query)),
  pg_temp.invalid(c.field),
  format('list_expenses query %s is rejected with 400 field %s', c.query, c.field)
)
from (values
  ('{"page":0}', 'page'),
  ('{"pageSize":"101"}', 'pageSize'),
  (jsonb_build_object('q', repeat('x', 101))::text, 'q'),
  ('{"month":"2026-13"}', 'month'),
  ('{"month":"2026-1"}', 'month'),
  ('{"categoryId":"not-a-uuid"}', 'categoryId')
) as c (query, field);

select pg_temp.keep('list_l', pg_temp.rpc('owner', 'owner', format('select api.list_expenses(%L)', jsonb_build_object('categoryId', pg_temp.did('cat_l')))));

select is(
  pg_temp.res('list_l') -> 'items' -> 0,
  app.load_expense((pg_temp.res('L4') ->> 'id')::uuid),
  'list_expenses items have the same wire shape as a single expense'
);

select is(
  (pg_temp.res('list_l') -> 'items' -> 0) - 'id' - 'updatedAt',
  jsonb_build_object(
    'categoryId', pg_temp.did('cat_l'),
    'categoryName', 'list exp ' || current_setting('ex.sfx'),
    'amount', 400,
    'date', '2026-02-10',
    'paidBy', pg_temp.did('owner'),
    'paidByName', 'Owner Tester',
    'source', 'owner',
    'drawerSessionId', null,
    'receiptFileId', null,
    'note', 'L4',
    'consumableId', null,
    'qty', null,
    'refType', null,
    'refId', null,
    'deletedAt', null,
    'deletedBy', null,
    'createdAt', '2026-02-10T02:00:00.000Z'
  ),
  'list_expenses item L4: createdAt 2026-02-10T02:00Z = 10:00 Manila, date 2026-02-10'
);

select ok(
  pg_temp.res('list_l')::text not like '%+00:00%',
  'list_expenses output has no +00:00 timestamps'
);

select pg_temp.keep('cats_cashier', pg_temp.rpc('cashier', 'cashier', $$select api.list_expense_categories()$$));

select ok(
  (
    select a.n < z.n
    from jsonb_array_elements(pg_temp.res('cats_cashier')) with ordinality as a (item, n),
      jsonb_array_elements(pg_temp.res('cats_cashier')) with ordinality as z (item, n)
    where a.item ->> 'id' = pg_temp.did('cat_a')::text and z.item ->> 'id' = pg_temp.did('cat_z')::text
  ),
  'list_expense_categories orders by name case-insensitively like MySQL _ai_ci: "alpha exp" before "Zeta exp" (byte order would put Z first)'
);

select is(
  (select e.item from jsonb_array_elements(pg_temp.res('cats_cashier')) as e (item) where e.item ->> 'id' = pg_temp.did('cat_a')::text),
  jsonb_build_object(
    'id', pg_temp.did('cat_a'),
    'name', 'alpha exp ' || current_setting('ex.sfx'),
    'active', true,
    'createdAt', '2026-01-02T03:04:05.678Z',
    'updatedAt', '2026-01-02T03:04:05.678Z'
  ),
  'list_expense_categories item shape: id, name, active, ISO createdAt/updatedAt'
);

select is(
  jsonb_typeof(pg_temp.rpc('owner', 'owner', $$select api.list_expense_categories()$$)),
  'array',
  'list_expense_categories is open to the owner too'
);

select throws_ok(
  format('insert into public.expense_categories (id, name) values (%L, %L)', gen_random_uuid(), 'ALPHA EXP ' || upper(current_setting('ex.sfx'))),
  '23505',
  'duplicate key value violates unique constraint "expense_categories_name_unique"',
  'a category name differing only in case hits expense_categories_name_unique (the UI maps it to 409 expense_category.duplicate_name)'
);

select pg_temp.as_postgres();

select is(
  (select jsonb_build_array(h.name, h.day_fn::regprocedure::text, h.after_fn) from seed.hooks h where h.idx = 7),
  jsonb_build_array('expenses', 'seed.hook_expenses_day(date,boolean,uuid)', null),
  'hook 60 is registered at fixed PRNG index 7 with a day function and no after function'
);

create temp table ex_pre_expenses as
select x.id from public.expenses x;

select lives_ok(
  $$select seed.run_history(4, array[7])$$,
  'run_history(4, [7]) runs the expenses hook for 5 days without error'
);

create temp view ex_seeded as
select x.* from public.expenses x where x.id not in (select p.id from ex_pre_expenses p);

select is(
  (
    select jsonb_agg(jsonb_build_array((seed.window(4))[5] - s.date, s.source, s.category_id, s.amount, s.note, s.paid_by) order by s.date, s.source)
    from ex_seeded s
  ),
  jsonb_build_array(
    jsonb_build_array(4, 'owner', seed.id(8, 5), 37400, 'Pump repair', seed.scoped_id(1, 1)),
    jsonb_build_array(3, 'owner', seed.id(8, 8), 1500000, 'Monthly rent', seed.scoped_id(1, 1)),
    jsonb_build_array(0, 'drawer', seed.id(8, 9), 23100, 'Ice bags', seed.scoped_id(1, 2)),
    jsonb_build_array(0, 'owner', seed.id(8, 3), 131100, 'Source water delivery', seed.scoped_id(1, 1))
  ),
  'hook 60 on window indexes 0..4 (run_history sets wrs.seed_days) with mulberry32(7): idx 0 rand 0.0117 < 0.05 -> repairs 300 + floor(0.0620 * 1201) = 374 pesos, drawer 0.9769 skips; idx 1 (1 % 15 = 1) rent 15000, 0.6990 and 0.5215 skip; idx 2 and 3 skip; idx 4 (4 % 10 = 4) water 1311, drawer 0.1559 < 0.25 -> Ice bags 231'
);

select is(
  (
    select s.drawer_session_id = d.id and d.closed_at is null
    from ex_seeded s
    join public.drawer_sessions d on d.cashier_id = seed.scoped_id(1, 2) and d.closed_at is null
    where s.source = 'drawer'
  ),
  true,
  'the seeded cashier expense sits on today''s open drawer session of SEED_ACTOR.cashier'
);

select ok(
  (select bool_and(app.to_expense(v)::text not like '%+00:00%') from app.expense_v v where v.id in (select s.id from ex_seeded s)),
  'seeded expenses render with no +00:00 timestamps'
);

select * from finish();
rollback;

create view app.drawer_session_query
with (security_invoker = true)
as
select
  s.id,
  s.cashier_id,
  app.full_name(e.first_name, e.last_name) as cashier_name,
  s.opened_at,
  s.opening_cash,
  s.closed_at,
  s.counted_cash,
  s.expected_cash,
  s.variance,
  s.created_at,
  s.updated_at
from public.drawer_sessions s
join public.employees e on e.id = s.cashier_id;

create view app.expense_v
with (security_invoker = true)
as
select
  x.id,
  x.category_id,
  c.name as category_name,
  x.amount,
  x.date,
  x.paid_by,
  app.full_name(e.first_name, e.last_name) as paid_by_name,
  x.source,
  x.drawer_session_id,
  x.receipt_file_id,
  x.note,
  x.consumable_id,
  x.qty,
  x.ref_type,
  x.ref_id,
  x.deleted_at,
  x.deleted_by,
  x.created_at,
  x.updated_at
from public.expenses x
join public.expense_categories c on c.id = x.category_id
join public.employees e on e.id = x.paid_by;

create function app.drawer_breakdown(session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  terms record;
begin
  select
    s.opening_cash::bigint as opening,
    (
      select coalesce(sum(w.amount), 0)
      from public.walk_in_sales w
      where w.drawer_session_id = s.id and w.payment_type = 'cash' and w.voided_at is null
    ) as cash_walk_ins,
    (
      select coalesce(sum(d.amount), 0)
      from public.deposit_entries d
      where d.drawer_session_id = s.id and d.kind = 'collected' and d.method = 'cash'
    ) as cash_deposits,
    (
      select coalesce(sum(p.amount), 0)
      from public.payments p
      where p.drawer_session_id = s.id and p.method = 'cash' and p.voided_at is null
    ) as cash_payments,
    (
      select coalesce(sum(t.cash_remitted), 0)
      from public.trips t
      where t.received_drawer_session_id = s.id
    ) as rider_remittances,
    (
      select coalesce(sum(x.amount), 0)
      from public.expenses x
      where x.drawer_session_id = s.id and x.source = 'drawer' and x.deleted_at is null
    ) as drawer_expenses,
    (
      select coalesce(sum(d.amount), 0)
      from public.deposit_entries d
      where d.drawer_session_id = s.id and d.kind = 'refunded' and d.method = 'cash'
    ) as deposit_refunds,
    (
      select coalesce(sum(v.amount), 0)
      from public.void_refunds v
      where v.drawer_session_id = s.id and v.method = 'cash'
    ) as void_refunds
  into terms
  from public.drawer_sessions s
  where s.id = drawer_breakdown.session_id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Drawer session not found.');
  end if;

  return app.camel_keys(jsonb_build_object(
    'opening', terms.opening,
    'cash_walk_ins', terms.cash_walk_ins,
    'cash_deposits', terms.cash_deposits,
    'cash_payments', terms.cash_payments,
    'rider_remittances', terms.rider_remittances,
    'drawer_expenses', terms.drawer_expenses,
    'deposit_refunds', terms.deposit_refunds,
    'void_refunds', terms.void_refunds,
    'expected', terms.opening + terms.cash_walk_ins + terms.cash_deposits + terms.cash_payments + terms.rider_remittances
      - terms.drawer_expenses - terms.deposit_refunds - terms.void_refunds
  ));
end;
$$;

create function app.drawer_summary(session app.drawer_session_query)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected bigint := session.expected_cash;
begin
  if session.closed_at is null or session.expected_cash is null then
    expected := (app.drawer_breakdown(session.id) ->> 'expected')::bigint;
  end if;

  return app.camel_keys(to_jsonb(session) || jsonb_build_object(
    'expected_cash', expected,
    'opened_at', app.iso(session.opened_at),
    'closed_at', app.iso(session.closed_at),
    'created_at', app.iso(session.created_at),
    'updated_at', app.iso(session.updated_at)
  ));
end;
$$;

create function app.load_drawer_session(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  session app.drawer_session_query;
begin
  select v.* into session
  from app.drawer_session_query v
  where v.id = load_drawer_session.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Drawer session not found.');
  end if;

  return app.drawer_summary(session);
end;
$$;

create function app.require_open()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  open_id uuid;
begin
  select s.id into open_id
  from public.drawer_sessions s
  where s.cashier_id = actor.id and s.closed_at is null
  limit 1
  for update;

  if open_id is null then
    perform app.raise_error(409, 'drawer.not_open', 'Open your drawer first.');
  end if;

  return app.load_drawer_session(open_id);
end;
$$;

create function app.drawer_cash_field(body jsonb, field text)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  raw jsonb := body -> field;
  amount numeric;
begin
  if jsonb_typeof(raw) = 'number' then
    amount := raw::numeric;
  end if;

  if amount is null or amount <> trunc(amount) or amount < 0 or amount > 2147483647 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  return amount;
end;
$$;

create function app.get_current_drawer()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('cashier');
  session app.drawer_session_query;
begin
  select v.* into session
  from app.drawer_session_query v
  where v.cashier_id = actor.id and v.closed_at is null
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'session', app.drawer_summary(session),
    'breakdown', app.drawer_breakdown(session.id),
    'expenses', (
      select coalesce(
        jsonb_agg(
          app.camel_keys(to_jsonb(x) || jsonb_build_object(
            'deleted_at', app.iso(x.deleted_at),
            'created_at', app.iso(x.created_at),
            'updated_at', app.iso(x.updated_at)
          ))
          order by x.created_at desc, x.id desc
        ),
        '[]'::jsonb
      )
      from app.expense_v x
      where x.drawer_session_id = session.id and x.source = 'drawer' and x.deleted_at is null
    )
  );
end;
$$;

create function app.open_drawer(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('cashier');
  cash integer := app.drawer_cash_field(body, 'openingCash');
  existing_id uuid;
  new_id uuid := gen_random_uuid();
begin
  perform 1 from public.employees e where e.id = actor.id for update;

  select s.id into existing_id
  from public.drawer_sessions s
  where s.cashier_id = actor.id and s.closed_at is null
  limit 1;

  if existing_id is not null then
    perform app.violation('drawer.open_exists', 'You already have an open drawer.', jsonb_build_object('drawerSessionId', existing_id));
  end if;

  insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
  values (new_id, actor.id, app.now(), cash);

  return app.load_drawer_session(new_id);
end;
$$;

create function app.close_drawer(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  counted integer;
  open_session jsonb;
  session_id uuid;
  expected bigint;
  cash_variance bigint;
begin
  perform app.require_role('cashier');

  counted := app.drawer_cash_field(body, 'countedCash');
  open_session := app.require_open();
  session_id := (open_session ->> 'id')::uuid;
  expected := (open_session ->> 'expectedCash')::bigint;
  cash_variance := counted - expected;

  update public.drawer_sessions s
  set closed_at = app.now(), counted_cash = counted, expected_cash = expected, variance = cash_variance
  where s.id = session_id;

  if cash_variance < 0 then
    insert into public.shortages (id, employee_id, source, ref_id, cash, containers)
    values (gen_random_uuid(), (open_session ->> 'cashierId')::uuid, 'drawer', session_id, -cash_variance, 0);
  end if;

  return app.load_drawer_session(session_id);
end;
$$;

create function app.list_drawer_sessions(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  field text;
  raw text;
  from_day date;
  to_day date;
  cashier_filter uuid;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  if length(app.js_trim(query ->> 'q')) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  foreach field in array array['from', 'to'] loop
    raw := nullif(query ->> field, '');

    if raw is not null and not (raw ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(raw, 'date')) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  raw := nullif(query ->> 'cashierId', '');

  if raw is not null and not app.is_uuid(raw) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'cashierId'));
  end if;

  from_day := nullif(query ->> 'from', '')::date;
  to_day := nullif(query ->> 'to', '')::date;
  cashier_filter := raw::uuid;

  with filtered as (
    select v
    from app.drawer_session_query v
    where (from_day is null or v.opened_at >= app.manila_day_start(from_day))
      and (to_day is null or v.opened_at < app.manila_day_start(to_day) + interval '1 day')
      and (cashier_filter is null or v.cashier_id = cashier_filter)
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.drawer_summary(paged.v) order by (paged.v).opened_at desc, (paged.v).id desc)
      from (
        select f.v
        from filtered f
        order by (f.v).opened_at desc, (f.v).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function api.get_current_drawer()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_current_drawer()
$$;

create function api.open_drawer(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.open_drawer(body)
$$;

create function api.close_drawer(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.close_drawer(body)
$$;

create function api.list_drawer_sessions(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_drawer_sessions(query)
$$;

revoke all on app.drawer_session_query, app.expense_v from public, anon, authenticated;

revoke execute on function
  app.drawer_breakdown(uuid),
  app.drawer_summary(app.drawer_session_query),
  app.load_drawer_session(uuid),
  app.require_open(),
  app.drawer_cash_field(jsonb, text)
from public, anon, authenticated;

revoke execute on function
  app.get_current_drawer(),
  app.open_drawer(jsonb),
  app.close_drawer(jsonb),
  app.list_drawer_sessions(jsonb),
  api.get_current_drawer(),
  api.open_drawer(jsonb),
  api.close_drawer(jsonb),
  api.list_drawer_sessions(jsonb)
from public, anon;

grant execute on function
  app.get_current_drawer(),
  app.open_drawer(jsonb),
  app.close_drawer(jsonb),
  app.list_drawer_sessions(jsonb),
  api.get_current_drawer(),
  api.open_drawer(jsonb),
  api.close_drawer(jsonb),
  api.list_drawer_sessions(jsonb)
to authenticated;

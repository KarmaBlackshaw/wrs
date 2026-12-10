create function app.require_exists(table_name text, id uuid, field text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  is_found boolean;
begin
  execute format('select exists (select 1 from public.%I t where t.id = $1)', require_exists.table_name)
  into is_found
  using require_exists.id;

  if not is_found then
    perform app.raise_error(422, 'reference.not_found', 'Referenced record not found.', jsonb_build_object('field', require_exists.field));
  end if;
end;
$$;

create function app.to_expense(expense app.expense_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    to_jsonb(expense) || jsonb_build_object(
      'deleted_at', app.iso(expense.deleted_at),
      'created_at', app.iso(expense.created_at),
      'updated_at', app.iso(expense.updated_at)
    )
  )
$$;

create function app.load_expense(id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select app.to_expense(x)
  from app.expense_v x
  where x.id = load_expense.id
$$;

create function app.expense_input(body jsonb, is_update boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  input jsonb := '{}'::jsonb;
  note_text text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if not is_update or jsonb_exists(body, 'categoryId') then
    input := input || jsonb_build_object('categoryId', app.require_uuid(body -> 'categoryId', 'categoryId'));
  end if;

  if not is_update or jsonb_exists(body, 'amount') then
    if not app.is_json_number(body -> 'amount', 1, 2147483647, true) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'amount'));
    end if;

    input := input || jsonb_build_object('amount', (body ->> 'amount')::numeric::integer);
  end if;

  if jsonb_exists(body, 'note') then
    if is_update and jsonb_typeof(body -> 'note') = 'null' then
      input := input || jsonb_build_object('note', null);
    else
      note_text := case when jsonb_typeof(body -> 'note') = 'string' then app.js_trim(body ->> 'note') end;

      if note_text is null or char_length(note_text) not between 1 and 255 then
        perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'note'));
      end if;

      input := input || jsonb_build_object('note', note_text);
    end if;
  end if;

  if jsonb_exists(body, 'consumableId') then
    input := input || jsonb_build_object('consumableId', app.require_uuid(body -> 'consumableId', 'consumableId'));
  end if;

  if jsonb_exists(body, 'qty') then
    if not (case when jsonb_typeof(body -> 'qty') = 'number' then (body ->> 'qty')::numeric > 0 else false end) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'qty'));
    end if;

    input := input || jsonb_build_object('qty', body -> 'qty');
  end if;

  if jsonb_exists(body, 'receiptFileId') then
    if is_update and jsonb_typeof(body -> 'receiptFileId') = 'null' then
      input := input || jsonb_build_object('receiptFileId', null);
    else
      input := input || jsonb_build_object('receiptFileId', app.require_uuid(body -> 'receiptFileId', 'receiptFileId'));
    end if;
  end if;

  if not is_update and jsonb_exists(input, 'consumableId') <> jsonb_exists(input, 'qty') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'qty'));
  end if;

  return input;
end;
$$;

create function app.require_live_expense(id uuid)
returns public.expenses
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  live public.expenses;
begin
  select x.* into live
  from public.expenses x
  where x.id = require_live_expense.id and x.deleted_at is null
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Expense not found.');
  end if;

  return live;
end;
$$;

create function app.require_amount_editable(expense public.expenses)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  has_session boolean := false;
  session_closed_at timestamptz;
begin
  if expense.source = 'owner' then
    return;
  end if;

  if expense.drawer_session_id is not null then
    select s.closed_at into session_closed_at
    from public.drawer_sessions s
    where s.id = expense.drawer_session_id
    for update;

    has_session := found;
  end if;

  if not has_session or session_closed_at is not null then
    perform app.raise_error(409, 'expense.session_closed', 'This drawer session is closed. Only category, note and receipt can change.');
  end if;
end;
$$;

create function app.reverse_restock(expense public.expenses)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if expense.consumable_id is not null and expense.qty is not null then
    perform app.add_stock_entry(expense.consumable_id, 'expense_reversal', -expense.qty, null, 'expense', expense.id);
  end if;
end;
$$;

create function app.create_expense(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner', 'cashier');
  input jsonb := app.expense_input(body, false);
  is_drawer boolean := actor.active_role = 'cashier';
  expense_id uuid := gen_random_uuid();
  session_id uuid;
  restock_consumable_id uuid := (input ->> 'consumableId')::uuid;
  restock_qty numeric := (input ->> 'qty')::numeric;
  receipt_id uuid := (input ->> 'receiptFileId')::uuid;
begin
  if is_drawer then
    session_id := (app.require_open() ->> 'id')::uuid;
  end if;

  perform app.require_exists('expense_categories', (input ->> 'categoryId')::uuid, 'categoryId');

  if receipt_id is not null then
    perform app.require_exists('files', receipt_id, 'receiptFileId');
  end if;

  if restock_consumable_id is not null and restock_qty is not null then
    perform app.add_stock_entry(restock_consumable_id, 'restock', restock_qty, null, 'expense', expense_id);
  end if;

  insert into public.expenses (id, category_id, amount, date, paid_by, source, drawer_session_id, receipt_file_id, note, consumable_id, qty)
  values (
    expense_id,
    (input ->> 'categoryId')::uuid,
    (input ->> 'amount')::integer,
    app.manila_today(),
    actor.id,
    case when is_drawer then 'drawer' else 'owner' end::public.expense_source,
    session_id,
    receipt_id,
    input ->> 'note',
    restock_consumable_id,
    restock_qty
  );

  return app.load_expense(expense_id);
end;
$$;

create function app.list_expenses(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  month_filter text := nullif(query ->> 'month', '');
  category_text text := nullif(query ->> 'categoryId', '');
  category_filter uuid;
  total bigint;
  total_amount bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  perform app.search_term(query);

  if month_filter is not null and month_filter !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'month'));
  end if;

  if category_text is not null and not app.is_uuid(category_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'categoryId'));
  end if;

  category_filter := category_text::uuid;

  with filtered as (
    select x
    from app.expense_v x
    where x.deleted_at is null
      and (month_filter is null or to_char(x.date, 'YYYY-MM') = month_filter)
      and (category_filter is null or x.category_id = category_filter)
  )
  select
    (select count(*) from filtered),
    (select coalesce(sum((f.x).amount), 0) from filtered f),
    (
      select jsonb_agg(app.to_expense(paged.x) order by (paged.x).date desc, (paged.x).created_at desc, (paged.x).id desc)
      from (
        select f.x
        from filtered f
        order by (f.x).date desc, (f.x).created_at desc, (f.x).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, total_amount, items;

  return app.page_json(items, total, bounds.page, bounds.page_size) || jsonb_build_object('totals', jsonb_build_object('amount', total_amount));
end;
$$;

create function app.update_expense(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  fields jsonb;
  current_row public.expenses;
  next_amount integer;
  next_consumable_id uuid;
  next_qty numeric;
  is_restock_changed boolean;
begin
  perform app.require_role('owner');

  fields := app.expense_input(body, true);
  current_row := app.require_live_expense(update_expense.id);
  next_amount := coalesce((fields ->> 'amount')::integer, current_row.amount);
  next_consumable_id := coalesce((fields ->> 'consumableId')::uuid, current_row.consumable_id);
  next_qty := coalesce((fields ->> 'qty')::numeric, current_row.qty);
  is_restock_changed := next_consumable_id is distinct from current_row.consumable_id or next_qty is distinct from current_row.qty;

  if is_restock_changed or next_amount <> current_row.amount then
    perform app.require_amount_editable(current_row);
  end if;

  if (next_consumable_id is null) <> (next_qty is null) then
    perform app.raise_error(
      422,
      'validation',
      'Consumable and qty go together.',
      jsonb_build_object('field', case when next_consumable_id is null then 'consumableId' else 'qty' end)
    );
  end if;

  if jsonb_exists(fields, 'categoryId') then
    perform app.require_exists('expense_categories', (fields ->> 'categoryId')::uuid, 'categoryId');
  end if;

  if fields ->> 'receiptFileId' is not null then
    perform app.require_exists('files', (fields ->> 'receiptFileId')::uuid, 'receiptFileId');
  end if;

  if is_restock_changed then
    perform app.reverse_restock(current_row);

    if next_consumable_id is not null and next_qty is not null then
      perform app.add_stock_entry(next_consumable_id, 'restock', next_qty, null, 'expense', current_row.id);
    end if;
  end if;

  if fields <> '{}'::jsonb then
    update public.expenses x
    set
      category_id = case when jsonb_exists(fields, 'categoryId') then (fields ->> 'categoryId')::uuid else x.category_id end,
      amount = case when jsonb_exists(fields, 'amount') then (fields ->> 'amount')::integer else x.amount end,
      note = case when jsonb_exists(fields, 'note') then fields ->> 'note' else x.note end,
      consumable_id = case when jsonb_exists(fields, 'consumableId') then (fields ->> 'consumableId')::uuid else x.consumable_id end,
      qty = case when jsonb_exists(fields, 'qty') then (fields ->> 'qty')::numeric else x.qty end,
      receipt_file_id = case when jsonb_exists(fields, 'receiptFileId') then (fields ->> 'receiptFileId')::uuid else x.receipt_file_id end
    where x.id = current_row.id;
  end if;

  return app.load_expense(current_row.id);
end;
$$;

create function app.delete_expense(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  current_row public.expenses := app.require_live_expense(delete_expense.id);
begin
  perform app.reverse_restock(current_row);

  update public.expenses x
  set deleted_at = app.now(), deleted_by = actor.id
  where x.id = current_row.id;

  return app.load_expense(current_row.id);
end;
$$;

create function app.list_expense_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner', 'cashier');

  return (
    select coalesce(
      jsonb_agg(
        app.camel_keys(jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'active', c.active,
          'created_at', app.iso(c.created_at),
          'updated_at', app.iso(c.updated_at)
        ))
        order by c.name collate "und-x-icu", c.id
      ),
      '[]'::jsonb
    )
    from public.expense_categories c
  );
end;
$$;

create function api.list_expenses(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_expenses(query)
$$;

create function api.create_expense(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_expense(body)
$$;

create function api.update_expense(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_expense(id, body)
$$;

create function api.delete_expense(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_expense(id)
$$;

create function api.list_expense_categories()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_expense_categories()
$$;

revoke execute on function
  app.require_exists(text, uuid, text),
  app.to_expense(app.expense_v),
  app.load_expense(uuid),
  app.expense_input(jsonb, boolean),
  app.require_live_expense(uuid),
  app.require_amount_editable(public.expenses),
  app.reverse_restock(public.expenses)
from public, anon, authenticated;

revoke execute on function
  app.create_expense(jsonb),
  app.list_expenses(jsonb),
  app.update_expense(uuid, jsonb),
  app.delete_expense(uuid),
  app.list_expense_categories(),
  api.list_expenses(jsonb),
  api.create_expense(jsonb),
  api.update_expense(uuid, jsonb),
  api.delete_expense(uuid),
  api.list_expense_categories()
from public, anon;

grant execute on function
  app.create_expense(jsonb),
  app.list_expenses(jsonb),
  app.update_expense(uuid, jsonb),
  app.delete_expense(uuid),
  app.list_expense_categories(),
  api.list_expenses(jsonb),
  api.create_expense(jsonb),
  api.update_expense(uuid, jsonb),
  api.delete_expense(uuid),
  api.list_expense_categories()
to authenticated;

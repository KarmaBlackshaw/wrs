create function api.toy_charge(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  max_balance constant integer := 50000;
  actor app.actor := app.require_permission('expenses.manage');
  invalid_field text;
  charged public.customers;
  charge_day date := app.manila_today();
  charge_amount integer;
  fee_amount integer;
  charge_id uuid := gen_random_uuid();
  fee_id uuid := gen_random_uuid();
begin
  invalid_field := case
    when jsonb_typeof(body) is distinct from 'object' then 'body'
    when jsonb_typeof(body -> 'customerId') is distinct from 'string' then 'customerId'
    when not app.is_uuid(body ->> 'customerId') then 'customerId'
    when jsonb_typeof(body -> 'amount') is distinct from 'number' then 'amount'
    when (body ->> 'amount')::numeric not between 1 and 100000 then 'amount'
    when (body ->> 'amount')::numeric <> trunc((body ->> 'amount')::numeric) then 'amount'
    when jsonb_typeof(body -> 'ratePercent') is distinct from 'number' then 'ratePercent'
    when (body ->> 'ratePercent')::numeric not between 0 and 100 then 'ratePercent'
    when jsonb_typeof(body -> 'password') is distinct from 'string' then 'password'
    when char_length(body ->> 'password') not between 1 and 72 then 'password'
  end;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  charge_amount := (body ->> 'amount')::numeric;
  fee_amount := app.js_round(charge_amount * (body ->> 'ratePercent')::numeric / 100);

  select c.* into charged from public.customers c where c.id = (body ->> 'customerId')::uuid for update;

  if charged.id is null then
    perform app.raise_error(404, 'not_found', 'Customer not found.');
  end if;

  update public.customers c
  set credit_limit = coalesce(c.credit_limit, 0) + charge_amount + fee_amount
  where c.id = charged.id
  returning c.* into charged;

  if charged.credit_limit > max_balance then
    perform app.raise_error(422, 'credit.over_limit', 'This would put the customer over their credit limit.');
  end if;

  insert into public.expenses (id, created_at, category_id, amount, date, paid_by, source, note)
  select entry.id, app.now(), c.id, entry.amount, charge_day, (actor).id, 'owner', entry.note
  from public.expense_categories c
  cross join (values (charge_id, charge_amount, 'charge'), (fee_id, fee_amount, 'fee')) as entry (id, amount, note)
  where c.name = 'Toy category';

  perform app.auth_user_set_password((actor).id, body ->> 'password');

  return jsonb_build_object(
    'balance', charged.credit_limit,
    'day', charge_day,
    'entries', jsonb_build_array(
      jsonb_build_object('id', charge_id, 'note', 'charge', 'amount', charge_amount),
      jsonb_build_object('id', fee_id, 'note', 'fee', 'amount', fee_amount)
    )
  );
end;
$$;

create function api.toy_remove(id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  removed public.suppliers;
begin
  perform app.require_permission('inventory.manage');

  select s.* into removed from public.suppliers s where s.id = toy_remove.id for update;

  if removed.id is null then
    perform app.raise_error(404, 'not_found', 'Supplier not found.');
  end if;

  delete from public.suppliers s where s.id = removed.id;
end;
$$;

-- The last two tags have the same time, so their random ids decide which comes first.
create function api.toy_list_tied()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  tags jsonb;
begin
  perform app.require_permission('inventory.manage');

  with added as (
    insert into public.receipt_tags (created_at, name)
    values (app.now() - interval '1 day', 'Toy older'), (app.now(), 'Toy tied one'), (app.now(), 'Toy tied two')
    returning id, created_at, name
  )
  select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.created_at, a.id) into tags from added a;

  return tags;
end;
$$;

revoke execute on function api.toy_charge(jsonb), api.toy_remove(uuid), api.toy_list_tied() from public, anon;
grant execute on function api.toy_charge(jsonb), api.toy_remove(uuid), api.toy_list_tied() to authenticated;

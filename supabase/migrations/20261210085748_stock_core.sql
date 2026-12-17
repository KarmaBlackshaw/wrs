create function app.round_qty(value numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select app.js_round(value * 1000)::numeric / 1000
$$;

create function app.stock_status(on_hand numeric, reorder_level numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when on_hand <= reorder_level then 'reorder'
    when on_hand <= reorder_level * 1.5 then 'soon'
    else 'ok'
  end
$$;

create view app.stock_on_hand_v
with (security_invoker = true)
as
select c.id as consumable_id, coalesce(sum(e.qty), 0) as on_hand
from public.consumables c
left join public.stock_entries e on e.consumable_id = c.id
group by c.id;

create function app.add_stock_entry(
  consumable_id uuid,
  kind public.stock_entry_kind,
  qty numeric,
  reason text default null,
  ref_type text default null,
  ref_id uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.actor()).id;
  entry_id uuid := gen_random_uuid();
begin
  if not exists (select 1 from public.consumables c where c.id = add_stock_entry.consumable_id) then
    perform app.raise_error(422, 'reference.not_found', 'Consumable not found.', jsonb_build_object('field', 'consumableId'));
  end if;

  insert into public.stock_entries (id, consumable_id, kind, qty, reason, ref_type, ref_id, created_by)
  values (entry_id, add_stock_entry.consumable_id, add_stock_entry.kind, add_stock_entry.qty, add_stock_entry.reason, add_stock_entry.ref_type, add_stock_entry.ref_id, actor_id);

  return entry_id;
end;
$$;

create function app.deduct_usage(product_id uuid, qty numeric, ref_type text, ref_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (app.actor()).id;
begin
  insert into public.stock_entries (id, consumable_id, kind, qty, reason, ref_type, ref_id, created_by)
  select gen_random_uuid(), u.consumable_id, 'usage', app.round_qty(-u.qty_per_unit * deduct_usage.qty), null, deduct_usage.ref_type, deduct_usage.ref_id, actor_id
  from public.product_usages u
  where u.product_id = deduct_usage.product_id;
end;
$$;

revoke all on app.stock_on_hand_v from public, anon, authenticated;
revoke execute on function app.round_qty(numeric) from public, anon, authenticated;
revoke execute on function app.stock_status(numeric, numeric) from public, anon, authenticated;
revoke execute on function app.add_stock_entry(uuid, public.stock_entry_kind, numeric, text, text, uuid) from public, anon, authenticated;
revoke execute on function app.deduct_usage(uuid, numeric, text, uuid) from public, anon, authenticated;

create function app.send_purchase_order(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  order_row public.purchase_orders;
begin
  perform app.require_role('owner');

  order_row := app.lock_purchase_order(send_purchase_order.id);

  if order_row.status <> 'draft' then
    perform app.raise_error(409, 'purchase_order.invalid_status', 'Only a draft purchase order can be sent.', jsonb_build_object('status', order_row.status));
  end if;

  if not exists (select 1 from public.suppliers s where s.id = order_row.supplier_id and s.active) then
    perform app.raise_error(422, 'validation', 'This supplier is inactive.', jsonb_build_object('field', 'supplierId'));
  end if;

  update public.purchase_orders po
  set status = 'ordered', ordered_at = app.now()
  where po.id = order_row.id;

  return app.purchase_order_json(order_row.id);
end;
$$;

create function app.cancel_purchase_order(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  order_row public.purchase_orders;
begin
  perform app.require_role('owner');

  order_row := app.lock_purchase_order(cancel_purchase_order.id);

  if order_row.status not in ('draft', 'ordered') then
    perform app.raise_error(409, 'purchase_order.invalid_status', 'Only a draft or ordered purchase order can be cancelled.', jsonb_build_object('status', order_row.status));
  end if;

  update public.purchase_orders po
  set status = 'cancelled', closed_at = app.now()
  where po.id = order_row.id;

  return app.purchase_order_json(order_row.id);
end;
$$;

create function app.close_purchase_order(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  order_row public.purchase_orders;
begin
  perform app.require_role('owner');

  order_row := app.lock_purchase_order(close_purchase_order.id);

  if order_row.status <> 'partly_received' then
    perform app.raise_error(409, 'purchase_order.invalid_status', 'Only a partly received purchase order can be closed.', jsonb_build_object('status', order_row.status));
  end if;

  update public.purchase_orders po
  set status = 'received', closed_at = app.now()
  where po.id = order_row.id;

  return app.purchase_order_json(order_row.id);
end;
$$;

create function api.send_purchase_order(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.send_purchase_order(id)
$$;

create function api.cancel_purchase_order(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.cancel_purchase_order(id)
$$;

create function api.close_purchase_order(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.close_purchase_order(id)
$$;

revoke execute on function
  app.send_purchase_order(uuid),
  app.cancel_purchase_order(uuid),
  app.close_purchase_order(uuid),
  api.send_purchase_order(uuid),
  api.cancel_purchase_order(uuid),
  api.close_purchase_order(uuid)
from public, anon;

grant execute on function
  app.send_purchase_order(uuid),
  app.cancel_purchase_order(uuid),
  app.close_purchase_order(uuid),
  api.send_purchase_order(uuid),
  api.cancel_purchase_order(uuid),
  api.close_purchase_order(uuid)
to authenticated;

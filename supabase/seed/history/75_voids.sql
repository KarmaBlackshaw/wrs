create or replace function seed.hook_voids_reason()
returns text
language sql
set search_path = ''
as $$
  select seed.pick(10, array['Customer cancelled the order', 'Rung up the wrong product', 'Entered twice by mistake'])
$$;

create or replace function seed.hook_voids_pending_bulk(p_day date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  sale jsonb;
begin
  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '10:30'));
  sale := app.record_sale(jsonb_build_object(
    'lines', jsonb_build_array(jsonb_build_object('productId', seed.id(4, 5), 'qty', 50, 'borrowed', 0, 'returned', 0)),
    'paymentType', 'cash'
  ));

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '10:45'));

  return app.request_void('walk_in_sale', (sale ->> 'id')::uuid, seed.hook_voids_reason());
end;
$$;

create or replace function seed.hook_voids_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  days_ago int := (seed.run_now() at time zone 'Asia/Manila')::date - p_day;
  pending jsonb;
  sale_id uuid;
begin
  if p_is_today then
    perform seed.hook_voids_pending_bulk(p_day);

    return;
  end if;

  if days_ago = 2 then
    pending := seed.hook_voids_pending_bulk(p_day);
    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_day, '18:30'));
    perform app.reject_void((pending ->> 'id')::uuid, jsonb_build_object('reason', 'The sale went through, keep it'));

    return;
  end if;

  if days_ago = 9 then
    pending := seed.hook_voids_pending_bulk(p_day);
    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_day, '18:30'));
    perform app.apply_void((pending ->> 'id')::uuid);

    return;
  end if;

  if seed.rand(10) >= 0.15 then
    return;
  end if;

  select w.id into sale_id
  from public.walk_in_sales w
  where w.drawer_session_id = p_session_id and w.voided_at is null
  order by w.created_at desc, w.id desc
  limit 1;

  if sale_id is not null then
    perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '18:00'));
    perform app.request_void('walk_in_sale', sale_id, seed.hook_voids_reason());
  end if;
end;
$$;

revoke all on function
  seed.hook_voids_reason(),
  seed.hook_voids_pending_bulk(date),
  seed.hook_voids_day(date, boolean, uuid)
from public, anon, authenticated;

select seed.register_hook(10, 'voids', 'seed.hook_voids_day(date, boolean, uuid)');

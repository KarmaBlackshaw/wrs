create function app.credit_fifo(as_of timestamptz default null)
returns table (customer_id uuid, ref_type text, ref_id uuid, created_at timestamptz, amount integer, unpaid bigint)
language sql
stable
set search_path = ''
as $$
  select
    i.customer_id,
    i.ref_type,
    i.ref_id,
    i.created_at,
    i.amount,
    least(i.amount, greatest(0, sum(i.amount) over (partition by i.customer_id order by i.created_at, i.ref_id) - coalesce(p.paid, 0)))
  from (
    select d.customer_id, 'delivery'::text as ref_type, d.id as ref_id, d.created_at, d.amount
    from public.deliveries d
    where d.payment_type = 'credit'
      and d.voided_at is null
      and (credit_fifo.as_of is null or d.created_at <= credit_fifo.as_of)
    union all
    select w.customer_id, 'walk_in_sale'::text, w.id, w.created_at, w.amount
    from public.walk_in_sales w
    where w.payment_type = 'credit'
      and w.voided_at is null
      and w.customer_id is not null
      and (credit_fifo.as_of is null or w.created_at <= credit_fifo.as_of)
  ) i
  left join (
    select pm.customer_id, sum(pm.amount) as paid
    from public.payments pm
    where pm.voided_at is null
      and (credit_fifo.as_of is null or pm.created_at <= credit_fifo.as_of)
    group by pm.customer_id
  ) p on p.customer_id = i.customer_id
$$;

create view app.customer_balances_v
with (security_invoker = true)
as
select
  c.id as customer_id,
  coalesce(d.credit, 0) + coalesce(w.credit, 0) - coalesce(p.paid, 0) as credit_balance,
  coalesce(e.deposit, 0) as deposit_on_file,
  coalesce(h.held_by_type, '{}'::jsonb) as held_by_type,
  coalesce(h.total, 0) as containers_held,
  d.last_delivered_at,
  app.manila_date(d.last_delivered_at) + c.delivery_interval_days as next_due_on,
  u.oldest_unpaid_on
from public.customers c
left join (
  select
    dl.customer_id,
    sum(case when dl.payment_type = 'credit' then dl.amount else 0 end) as credit,
    max(dl.created_at) as last_delivered_at
  from public.deliveries dl
  where dl.voided_at is null
  group by dl.customer_id
) d on d.customer_id = c.id
left join (
  select ws.customer_id, sum(ws.amount) as credit
  from public.walk_in_sales ws
  where ws.payment_type = 'credit' and ws.voided_at is null and ws.customer_id is not null
  group by ws.customer_id
) w on w.customer_id = c.id
left join (
  select pm.customer_id, sum(pm.amount) as paid
  from public.payments pm
  where pm.voided_at is null
  group by pm.customer_id
) p on p.customer_id = c.id
left join (
  select
    de.customer_id,
    sum(case de.kind when 'collected' then de.amount when 'waived' then 0 else -de.amount end) as deposit
  from public.deposit_entries de
  group by de.customer_id
) e on e.customer_id = c.id
left join (
  select t.customer_id, jsonb_object_agg(t.container_type, t.qty) as held_by_type, sum(t.qty)::bigint as total
  from (
    select
      cm.customer_id,
      cm.container_type,
      sum(case when cm.to_location = 'customer' then cm.qty when cm.from_location = 'customer' then -cm.qty else 0 end) as qty
    from public.container_movements cm
    where cm.customer_id is not null
    group by cm.customer_id, cm.container_type
  ) t
  group by t.customer_id
) h on h.customer_id = c.id
left join (
  select f.customer_id, min(app.manila_date(f.created_at)) as oldest_unpaid_on
  from app.credit_fifo(null) f
  where f.unpaid > 0
  group by f.customer_id
) u on u.customer_id = c.id;

create view app.customer_v
with (security_invoker = true)
as
select
  c.id,
  c.first_name,
  c.last_name,
  c.phone,
  c.address,
  c.status,
  c.rider_id,
  app.full_name(r.first_name, r.last_name) as rider_name,
  c.delivery_interval_days,
  c.credit_enabled,
  c.credit_limit as credit_limit_override,
  c.deposit_waived,
  b.held_by_type,
  b.containers_held,
  b.deposit_on_file,
  b.credit_balance,
  case
    when b.credit_balance <= 0 or b.oldest_unpaid_on is null then null
    when t.today - b.oldest_unpaid_on >= 30 then '30+'
    when t.today - b.oldest_unpaid_on >= 15 then '15'
    when t.today - b.oldest_unpaid_on >= 7 then '7'
    else 'current'
  end as aging_bucket,
  b.last_delivered_at,
  b.next_due_on,
  b.oldest_unpaid_on,
  t.setting_credit_limit,
  t.today,
  cv.covering_rider_id,
  cv.covering_rider_name,
  cv.coverage_from,
  cv.coverage_until,
  c.created_at,
  c.updated_at
from public.customers c
cross join (
  select
    app.manila_today() as today,
    (app.value_at('customer.creditLimit', app.now()) #>> '{}')::numeric::integer as setting_credit_limit
) t
join app.customer_balances_v b on b.customer_id = c.id
left join public.employees r on r.id = c.rider_id
left join lateral (
  select
    ca.covering_rider_id,
    app.full_name(cr.first_name, cr.last_name) as covering_rider_name,
    a."from" as coverage_from,
    a."to" as coverage_until
  from public.coverage_assignments ca
  join public.absences a on a.id = ca.absence_id
  join public.employees cr on cr.id = ca.covering_rider_id
  where ca.customer_id = c.id and a."to" >= t.today
  order by a."from", a.id
  limit 1
) cv on true;

create function app.to_customer(customer app.customer_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', customer.id,
    'first_name', customer.first_name,
    'last_name', customer.last_name,
    'phone', customer.phone,
    'address', customer.address,
    'status', customer.status,
    'rider_id', customer.rider_id,
    'rider_name', customer.rider_name,
    'delivery_interval_days', customer.delivery_interval_days,
    'credit_enabled', customer.credit_enabled,
    'credit_limit_override', customer.credit_limit_override,
    'credit_limit', coalesce(customer.credit_limit_override, customer.setting_credit_limit),
    'deposit_waived', customer.deposit_waived,
    'held_by_type', jsonb_build_object('round', 0, 'slim', 0) || customer.held_by_type,
    'containers_held', customer.containers_held,
    'deposit_on_file', customer.deposit_on_file,
    'credit_balance', customer.credit_balance,
    'aging_bucket', customer.aging_bucket,
    'last_delivered_at', app.iso(customer.last_delivered_at),
    'next_due_on', customer.next_due_on,
    'due_status', case
      when customer.next_due_on is null or customer.next_due_on = customer.today then 'due'
      when customer.next_due_on < customer.today then 'overdue'
      else 'not_due'
    end,
    'coverage', case
      when customer.covering_rider_id is not null
        and customer.covering_rider_name is not null
        and customer.coverage_from is not null
        and customer.coverage_until is not null
      then jsonb_build_object(
        'coveringRiderId', customer.covering_rider_id,
        'coveringRiderName', customer.covering_rider_name,
        'from', customer.coverage_from,
        'until', customer.coverage_until
      )
    end,
    'created_at', app.iso(customer.created_at),
    'updated_at', app.iso(customer.updated_at)
  ))
$$;

create function app.get_customer(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  customer jsonb;
begin
  perform app.require_role('owner', 'cashier', 'rider');

  select app.to_customer(v) into customer
  from app.customer_v v
  where v.id = get_customer.id;

  if customer is null then
    perform app.raise_error(404, 'not_found', 'Customer not found.');
  end if;

  return customer;
end;
$$;

create function app.list_customers(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner', 'cashier', 'rider');
  bounds record;
  search text;
  scope_value text := nullif(query ->> 'scope', '');
  show_value text := nullif(query ->> 'show', '');
  rider_text text := nullif(query ->> 'riderId', '');
  balance_value text := nullif(query ->> 'balance', '');
  aging_value text := nullif(query ->> 'aging', '');
  rider_filter uuid;
  total bigint;
  items jsonb;
begin
  select * into bounds from app.page_bounds(query);

  search := app.js_trim(query ->> 'q');

  if length(search) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  search := nullif(search, '');

  if scope_value is not null and not scope_value = any (array['mine', 'all']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'scope'));
  end if;

  if show_value is not null and not show_value = any (array['all', 'open', 'pending', 'overdue']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'show'));
  end if;

  if rider_text is not null
    and not app.is_uuid(rider_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'riderId'));
  end if;

  if balance_value is not null and not balance_value = any (array['any', 'owing']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'balance'));
  end if;

  if aging_value is not null and not aging_value = any (array['current', '7', '15', '30+']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'aging'));
  end if;

  rider_filter := rider_text::uuid;

  with filtered as (
    select v
    from app.customer_v v
    where (scope_value is distinct from 'mine' or v.rider_id = actor.id)
      and (show_value is distinct from 'open' or v.rider_id is null)
      and (show_value is distinct from 'pending' or v.status = 'pending')
      and (show_value is distinct from 'overdue' or v.next_due_on < v.today)
      and (rider_filter is null or v.rider_id = rider_filter)
      and (balance_value is distinct from 'owing' or v.credit_balance > 0)
      and (aging_value is null or v.aging_bucket = aging_value)
      and (
        search is null
        or app.matches(app.full_name(v.first_name, v.last_name), search)
        or app.matches(v.phone, search)
        or app.matches(v.address, search)
        or app.matches(v.rider_name, search)
      )
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(app.to_customer(paged.v) order by (paged.v).created_at desc, (paged.v).id desc)
      from (
        select f.v
        from filtered f
        order by (f.v).created_at desc, (f.v).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function api.list_customers(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_customers(query)
$$;

create function api.get_customer(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_customer(id)
$$;

revoke all on app.customer_balances_v, app.customer_v from public, anon, authenticated;

revoke execute on function
  app.credit_fifo(timestamptz),
  app.to_customer(app.customer_v)
from public, anon, authenticated;

revoke execute on function
  app.get_customer(uuid),
  app.list_customers(jsonb),
  api.list_customers(jsonb),
  api.get_customer(uuid)
from public, anon;

grant execute on function
  app.get_customer(uuid),
  app.list_customers(jsonb),
  api.list_customers(jsonb),
  api.get_customer(uuid)
to authenticated;

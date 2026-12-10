create function app.reject_reason(body jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if jsonb_typeof(body -> 'reason') is distinct from 'string'
    or char_length(app.js_trim(body ->> 'reason')) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
  end if;

  return app.js_trim(body ->> 'reason');
end;
$$;

create type app.void_target as (
  amount integer,
  payment_type text,
  drawer_session_id uuid,
  trip_received_session_id uuid,
  is_trip_back boolean
);

create view app.void_query
with (security_invoker = true)
as
select
  v.id,
  v.ref_type,
  v.ref_id,
  v.amount,
  coalesce(
    case v.ref_type
      when 'delivery' then (
        select app.full_name(c.first_name, c.last_name) || ' · '
          || string_agg(l.qty || '× ' || p.name, ', ' order by p.name collate "und-x-icu", l.product_id)
        from public.deliveries d
        join public.customers c on c.id = d.customer_id
        join public.delivery_lines l on l.delivery_id = d.id
        join public.products p on p.id = l.product_id
        where d.id = v.ref_id
        group by d.id, c.id
      )
      when 'walk_in_sale' then (
        select coalesce(app.full_name(c.first_name, c.last_name), 'Walk-in') || ' · '
          || string_agg(l.qty || '× ' || p.name, ', ' order by p.name collate "und-x-icu", l.product_id)
        from public.walk_in_sales w
        left join public.customers c on c.id = w.customer_id
        join public.walk_in_sale_lines l on l.sale_id = w.id
        join public.products p on p.id = l.product_id
        where w.id = v.ref_id
        group by w.id, c.id
      )
      when 'payment' then (
        select app.full_name(c.first_name, c.last_name) || ' · payment'
        from public.payments y
        join public.customers c on c.id = y.customer_id
        where y.id = v.ref_id
      )
    end,
    ''
  ) as summary,
  v.reason,
  v.requested_by as requested_by_id,
  app.full_name(rb.first_name, rb.last_name) as requested_by_name,
  v.status,
  v.approved_by as approved_by_id,
  app.full_name(ab.first_name, ab.last_name) as approved_by_name,
  v.decided_at,
  v.decision_reason,
  v.created_at,
  v.updated_at
from public.voids v
join public.employees rb on rb.id = v.requested_by
left join public.employees ab on ab.id = v.approved_by;

create function app.to_void(void_row app.void_query)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', void_row.id,
    'ref_type', void_row.ref_type,
    'ref_id', void_row.ref_id,
    'amount', void_row.amount,
    'summary', void_row.summary,
    'reason', void_row.reason,
    'requested_by_id', void_row.requested_by_id,
    'requested_by_name', void_row.requested_by_name,
    'status', void_row.status,
    'approved_by_id', void_row.approved_by_id,
    'approved_by_name', void_row.approved_by_name,
    'decided_at', app.iso(void_row.decided_at),
    'decision_reason', void_row.decision_reason,
    'created_at', app.iso(void_row.created_at),
    'updated_at', app.iso(void_row.updated_at)
  ))
$$;

create function app.with_void_refunds(rows jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      r.value || jsonb_build_object('refund', (
        select app.camel_keys(jsonb_build_object(
          'id', f.id,
          'void_id', f.void_id,
          'amount', f.amount,
          'method', f.method,
          'drawer_session_id', f.drawer_session_id,
          'created_by', f.created_by,
          'created_by_name', app.full_name(e.first_name, e.last_name),
          'created_at', app.iso(f.created_at),
          'updated_at', app.iso(f.updated_at)
        ))
        from public.void_refunds f
        join public.employees e on e.id = f.created_by
        where f.void_id = (r.value ->> 'id')::uuid
        order by f.created_at, f.id
        limit 1
      ))
      order by r.position
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(with_void_refunds.rows) with ordinality as r (value, position)
$$;

create function app.get_void(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  void_row jsonb;
begin
  select app.to_void(v) into void_row
  from app.void_query v
  where v.id = get_void.id;

  if void_row is null then
    perform app.raise_error(404, 'not_found', 'Void not found.');
  end if;

  return app.with_void_refunds(jsonb_build_array(void_row)) -> 0;
end;
$$;

create function app.lock_void_target(ref_type text, ref_id uuid)
returns app.void_target
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target app.void_target;
  trip_id uuid;
  voided_at timestamptz;
begin
  if lock_void_target.ref_type = 'delivery' then
    select d.amount, d.payment_type::text, d.trip_id, d.voided_at
    into target.amount, target.payment_type, trip_id, voided_at
    from public.deliveries d
    where d.id = lock_void_target.ref_id
    for update;
  elsif lock_void_target.ref_type = 'walk_in_sale' then
    select w.amount, w.payment_type::text, w.drawer_session_id, w.voided_at
    into target.amount, target.payment_type, target.drawer_session_id, voided_at
    from public.walk_in_sales w
    where w.id = lock_void_target.ref_id
    for update;
  elsif lock_void_target.ref_type = 'payment' then
    select y.amount, y.method::text, y.drawer_session_id, y.trip_id, y.voided_at
    into target.amount, target.payment_type, target.drawer_session_id, trip_id, voided_at
    from public.payments y
    where y.id = lock_void_target.ref_id
    for update;
  end if;

  if target.amount is null then
    perform app.raise_error(422, 'reference.not_found', 'The record to void doesn''t exist.', jsonb_build_object('field', 'refId'));
  end if;

  target.is_trip_back := false;

  if trip_id is not null then
    select t.received_drawer_session_id, coalesce(t.status in ('returned', 'reconciled'), false)
    into target.trip_received_session_id, target.is_trip_back
    from public.trips t
    where t.id = trip_id
    for update;
  end if;

  if voided_at is not null then
    perform app.raise_error(409, 'void.already_voided', 'This record is already voided or has a pending void.');
  end if;

  return target;
end;
$$;

create function app.is_open_drawer_session(id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  session_closed_at timestamptz;
begin
  select s.closed_at into session_closed_at
  from public.drawer_sessions s
  where s.id = is_open_drawer_session.id
  for update;

  return found and session_closed_at is null;
end;
$$;

create function app.void_refund_drawer(requested_by uuid)
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  select s.id
  from public.drawer_sessions s
  where s.closed_at is null
  order by (s.cashier_id = void_refund_drawer.requested_by) desc, s.opened_at desc, s.id
  limit 1
  for update
$$;

create function app.reverse_void(void_id uuid, ref_type text, ref_id uuid, target app.void_target, requested_by uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  stock_entry record;
  deposit record;
  is_on_unreceived_trip boolean;
  refund_session_id uuid;
begin
  if reverse_void.ref_type = 'delivery' then
    update public.deliveries d set voided_at = app.now() where d.id = reverse_void.ref_id;
  elsif reverse_void.ref_type = 'walk_in_sale' then
    update public.walk_in_sales w set voided_at = app.now() where w.id = reverse_void.ref_id;
  elsif reverse_void.ref_type = 'payment' then
    update public.payments y set voided_at = app.now() where y.id = reverse_void.ref_id;
  end if;

  insert into public.container_movements (
    id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, reason, ref_type, ref_id, created_by
  )
  select
    gen_random_uuid(),
    m.type,
    m.container_type,
    m.qty,
    m."full",
    case when (reverse_void.target).is_trip_back and m.to_location = 'rider' then 'station' else m.to_location end,
    case when (reverse_void.target).is_trip_back and m.from_location = 'rider' then 'station' else m.from_location end,
    case when (reverse_void.target).is_trip_back then null else m.rider_id end,
    m.customer_id,
    null,
    'void',
    reverse_void.void_id,
    actor_id
  from public.container_movements m
  where m.ref_type = reverse_void.ref_type and m.ref_id = reverse_void.ref_id and m.type <> 'filled'
  order by m.created_at, m.id;

  for stock_entry in
    select e.consumable_id, e.qty
    from public.stock_entries e
    where e.ref_type = reverse_void.ref_type and e.ref_id = reverse_void.ref_id
    order by e.created_at, e.id
  loop
    perform app.add_stock_entry(stock_entry.consumable_id, 'void', -stock_entry.qty, null, 'void', reverse_void.void_id);
  end loop;

  for deposit in
    select e.customer_id, e.container_type, e.qty, e.amount, e.method, e.trip_id, e.drawer_session_id
    from public.deposit_entries e
    where e.ref_type = reverse_void.ref_type and e.ref_id = reverse_void.ref_id and e.kind = 'collected'
    order by e.created_at, e.id
  loop
    is_on_unreceived_trip := deposit.trip_id is not null and (reverse_void.target).trip_received_session_id is null;
    refund_session_id := null;

    if deposit.method = 'cash' and not is_on_unreceived_trip then
      if deposit.drawer_session_id is not null and app.is_open_drawer_session(deposit.drawer_session_id) then
        refund_session_id := deposit.drawer_session_id;
      else
        refund_session_id := app.void_refund_drawer(reverse_void.requested_by);
      end if;
    end if;

    perform app.record_deposit(
      deposit.customer_id,
      'refunded',
      deposit.method,
      case when is_on_unreceived_trip then deposit.trip_id end,
      refund_session_id,
      'void',
      reverse_void.void_id,
      jsonb_build_array(jsonb_build_object('containerType', deposit.container_type, 'qty', deposit.qty, 'amount', deposit.amount))
    );
  end loop;

  if (reverse_void.target).payment_type = 'credit' or (reverse_void.target).amount = 0 then
    return;
  end if;

  if coalesce((reverse_void.target).drawer_session_id, (reverse_void.target).trip_received_session_id) is null then
    return;
  end if;

  if (reverse_void.target).drawer_session_id is not null and app.is_open_drawer_session((reverse_void.target).drawer_session_id) then
    return;
  end if;

  if (reverse_void.target).payment_type = 'cash' then
    refund_session_id := app.void_refund_drawer(reverse_void.requested_by);
  else
    refund_session_id := null;
  end if;

  insert into public.void_refunds (id, void_id, amount, method, drawer_session_id, created_by)
  values (
    gen_random_uuid(),
    reverse_void.void_id,
    (reverse_void.target).amount,
    (reverse_void.target).payment_type::public.payment_method,
    refund_session_id,
    actor_id
  );
end;
$$;

create function app.request_void(ref_type text, ref_id uuid, reason text, bypass_threshold boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  target app.void_target := app.lock_void_target(request_void.ref_type, request_void.ref_id);
  threshold numeric;
  is_applied boolean;
  new_void_id uuid := gen_random_uuid();
begin
  if exists (
    select 1
    from public.voids v
    where v.ref_type = request_void.ref_type and v.ref_id = request_void.ref_id and v.status = 'pending'
  ) then
    perform app.raise_error(409, 'void.already_voided', 'This record is already voided or has a pending void.');
  end if;

  threshold := (app.require_value_at('void.approvalThreshold', app.now()) #>> '{}')::numeric;
  is_applied := coalesce(request_void.bypass_threshold, false) or target.amount < threshold;

  insert into public.voids (id, ref_type, ref_id, reason, amount, requested_by, status, approved_by, decided_at)
  values (
    new_void_id,
    request_void.ref_type,
    request_void.ref_id,
    request_void.reason,
    target.amount,
    actor.id,
    case when is_applied then 'approved' else 'pending' end::public.approval_status,
    case when is_applied then actor.id end,
    case when is_applied then app.now() end
  );

  if is_applied then
    perform app.reverse_void(new_void_id, request_void.ref_type, request_void.ref_id, target, actor.id);
  end if;

  return app.get_void(new_void_id);
end;
$$;

create function app.lock_pending_void(id uuid)
returns public.voids
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  pending public.voids;
begin
  select v.* into pending
  from public.voids v
  where v.id = lock_pending_void.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Void not found.');
  end if;

  if pending.status <> 'pending' then
    perform app.raise_error(409, 'approval.not_pending', 'This request has already been decided.', jsonb_build_object('status', pending.status));
  end if;

  return pending;
end;
$$;

create function app.apply_void(void_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  pending public.voids := app.lock_pending_void(apply_void.void_id);
  target app.void_target := app.lock_void_target(pending.ref_type, pending.ref_id);
begin
  update public.voids v
  set status = 'approved', approved_by = actor.id, decided_at = app.now()
  where v.id = apply_void.void_id;

  perform app.reverse_void(apply_void.void_id, pending.ref_type, pending.ref_id, target, pending.requested_by);

  return app.get_void(apply_void.void_id);
end;
$$;

create function app.create_void(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  trimmed_reason text;
begin
  perform app.require_role('cashier', 'owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  trimmed_reason := app.reject_reason(body);

  if jsonb_typeof(body -> 'refType') is distinct from 'string'
    or (body ->> 'refType') not in ('delivery', 'walk_in_sale') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'refType'));
  end if;

  if jsonb_typeof(body -> 'refId') is distinct from 'string' or not app.is_uuid(body ->> 'refId') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'refId'));
  end if;

  return app.request_void(body ->> 'refType', (body ->> 'refId')::uuid, trimmed_reason);
end;
$$;

create function app.approve_void(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return app.apply_void(approve_void.id);
end;
$$;

create function app.reject_void(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  trimmed_reason text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  trimmed_reason := app.reject_reason(body);

  perform app.lock_pending_void(reject_void.id);

  update public.voids v
  set status = 'rejected', approved_by = actor.id, decided_at = app.now(), decision_reason = trimmed_reason
  where v.id = reject_void.id;

  return app.get_void(reject_void.id);
end;
$$;

create function api.create_void(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_void(body)
$$;

create function api.approve_void(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.approve_void(id)
$$;

create function api.reject_void(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.reject_void(id, body)
$$;

revoke execute on function app.reject_reason(jsonb) from public, anon, authenticated;

revoke all on app.void_query from public, anon, authenticated;

revoke execute on function
  app.to_void(app.void_query),
  app.with_void_refunds(jsonb),
  app.get_void(uuid),
  app.lock_void_target(text, uuid),
  app.is_open_drawer_session(uuid),
  app.void_refund_drawer(uuid),
  app.reverse_void(uuid, text, uuid, app.void_target, uuid),
  app.request_void(text, uuid, text, boolean),
  app.lock_pending_void(uuid),
  app.apply_void(uuid)
from public, anon, authenticated;

revoke execute on function
  app.create_void(jsonb),
  app.approve_void(uuid),
  app.reject_void(uuid, jsonb),
  api.create_void(jsonb),
  api.approve_void(uuid),
  api.reject_void(uuid, jsonb)
from public, anon;

grant execute on function
  app.create_void(jsonb),
  app.approve_void(uuid),
  app.reject_void(uuid, jsonb),
  api.create_void(jsonb),
  api.approve_void(uuid),
  api.reject_void(uuid, jsonb)
to authenticated;

create view app.sync_conflict_v
with (security_invoker = true)
as
select
  s.id as conflict_id,
  s.op_kind,
  s.codes,
  app.full_name(e.first_name, e.last_name) as rider_name,
  s.payload ->> 'occurredAt' as occurred_at,
  concat_ws(
    ' · ',
    coalesce(
      (select app.full_name(c.first_name, c.last_name) from public.customers c where c.id = k.customer_id),
      nullif(concat_ws(' ', s.payload #>> '{payload,firstName}', s.payload #>> '{payload,lastName}'), '')
    ),
    case s.op_kind
      when 'delivery.create' then (
        select string_agg(l.qty || '× ' || p.name, ', ' order by p.name collate "und-x-icu", l.product_id)
        from public.delivery_lines l
        join public.products p on p.id = l.product_id
        where l.delivery_id = s.ref_id
      )
      when 'payment.create' then 'payment'
      when 'customer.create' then s.payload #>> '{payload,phone}'
      when 'customer.release' then 'release'
      when 'waiver_request.create' then 'deposit waiver'
      when 'trip.end' then 'trip end'
    end
  ) as summary,
  s.ref_type,
  s.ref_id,
  s.status,
  app.full_name(dc.first_name, dc.last_name) as decided_by_name,
  s.decided_at,
  s.decision_reason
from public.sync_conflicts s
join public.employees e on e.id = s.employee_id
left join public.employees dc on dc.id = s.decided_by
cross join lateral (
  select coalesce(
    (select d.customer_id from public.deliveries d where s.ref_type = 'delivery' and d.id = s.ref_id),
    (select y.customer_id from public.payments y where s.ref_type = 'payment' and y.id = s.ref_id),
    case when s.ref_type = 'customer' then s.ref_id end,
    app.resolve_customer_id(
      case when app.is_uuid(s.payload #>> '{payload,customerId}') then (s.payload #>> '{payload,customerId}')::uuid end
    )
  ) as customer_id
) k;

create function app.is_sync_conflict_voidable(ref_type text, ref_id uuid, codes jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    is_sync_conflict_voidable.ref_id is null
      or is_sync_conflict_voidable.ref_type in ('delivery', 'payment')
      or (is_sync_conflict_voidable.ref_type = 'customer' and is_sync_conflict_voidable.codes ? 'customer.duplicate_phone'),
    false
  )
$$;

create function app.to_sync_conflict(conflict_row app.sync_conflict_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'conflict_id', conflict_row.conflict_id,
    'op_kind', conflict_row.op_kind,
    'codes', conflict_row.codes,
    'rider_name', conflict_row.rider_name,
    'occurred_at', conflict_row.occurred_at,
    'summary', conflict_row.summary,
    'ref_type', conflict_row.ref_type,
    'ref_id', conflict_row.ref_id,
    'status', conflict_row.status,
    'can_void', app.is_sync_conflict_voidable(conflict_row.ref_type, conflict_row.ref_id, conflict_row.codes)
  ))
$$;

create function app.get_sync_conflict(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  conflict jsonb;
begin
  select app.to_sync_conflict(v) into conflict
  from app.sync_conflict_v v
  where v.conflict_id = get_sync_conflict.id;

  if conflict is null then
    perform app.raise_error(404, 'not_found', 'Sync conflict not found.');
  end if;

  return conflict;
end;
$$;

create function app.lock_pending_sync_conflict(id uuid)
returns public.sync_conflicts
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  pending public.sync_conflicts;
begin
  select s.* into pending
  from public.sync_conflicts s
  where s.id = lock_pending_sync_conflict.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Sync conflict not found.');
  end if;

  if pending.status <> 'pending' then
    perform app.raise_error(409, 'approval.not_pending', 'This conflict has already been handled.', jsonb_build_object('status', pending.status));
  end if;

  return pending;
end;
$$;

create function app.void_conflict_record(ref_type text, ref_id uuid, reason text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  record_voided_at timestamptz;
  pending_void_id uuid;
begin
  if void_conflict_record.ref_type = 'delivery' then
    select d.voided_at into record_voided_at
    from public.deliveries d
    where d.id = void_conflict_record.ref_id
    for update;
  else
    select y.voided_at into record_voided_at
    from public.payments y
    where y.id = void_conflict_record.ref_id
    for update;
  end if;

  if record_voided_at is not null then
    return;
  end if;

  select v.id into pending_void_id
  from public.voids v
  where v.ref_type = void_conflict_record.ref_type and v.ref_id = void_conflict_record.ref_id and v.status = 'pending'
  limit 1
  for update;

  if pending_void_id is not null then
    perform app.apply_void(pending_void_id);

    return;
  end if;

  perform app.request_void(void_conflict_record.ref_type, void_conflict_record.ref_id, void_conflict_record.reason, true);
end;
$$;

create function app.accept_sync_conflict(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  pending public.sync_conflicts := app.lock_pending_sync_conflict(accept_sync_conflict.id);
begin
  if pending.ref_id is null then
    perform app.raise_error(409, 'conflict', 'Nothing was recorded for this conflict. It can only be voided.');
  end if;

  update public.sync_conflicts s
  set status = 'accepted', decided_by = actor.id, decided_at = app.now()
  where s.id = accept_sync_conflict.id;

  return app.get_sync_conflict(accept_sync_conflict.id);
end;
$$;

create function app.void_sync_conflict(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  trimmed_reason text;
  pending public.sync_conflicts;
  target record;
  target_ids uuid[] := '{}';
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  trimmed_reason := app.reject_reason(body);
  pending := app.lock_pending_sync_conflict(void_sync_conflict.id);

  if not app.is_sync_conflict_voidable(pending.ref_type, pending.ref_id, pending.codes) then
    perform app.raise_error(409, 'conflict', 'This conflict has nothing to void. Accept it instead.', jsonb_build_object('refType', pending.ref_type));
  end if;

  if pending.ref_id is not null then
    for target in
      select pending.ref_type::text as ref_type, pending.ref_id as ref_id, 0 as source, null::timestamptz as created_at, null::uuid as op_id
      where pending.ref_type in ('delivery', 'payment')
      union all
      select 'delivery', x.id, 1, o.created_at, o.id
      from public.deliveries x
      join public.client_ops o on o.ref_id = x.id
      where pending.ref_type not in ('delivery', 'payment') and o.customer_id = pending.client_op_id and o.ref_type = 'delivery'
      union all
      select 'payment', x.id, 2, o.created_at, o.id
      from public.payments x
      join public.client_ops o on o.ref_id = x.id
      where pending.ref_type not in ('delivery', 'payment') and o.customer_id = pending.client_op_id and o.ref_type = 'payment'
      order by source, created_at, op_id
    loop
      perform app.void_conflict_record(target.ref_type, target.ref_id, trimmed_reason);
      target_ids := target_ids || target.ref_id;
    end loop;
  end if;

  update public.sync_conflicts s
  set status = 'voided', decided_by = actor.id, decided_at = app.now(), decision_reason = trimmed_reason
  where s.id = void_sync_conflict.id or (s.status = 'pending' and s.ref_id = any (target_ids));

  return app.get_sync_conflict(void_sync_conflict.id);
end;
$$;

create function api.accept_sync_conflict(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.accept_sync_conflict(id)
$$;

create function api.void_sync_conflict(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.void_sync_conflict(id, body)
$$;

revoke all on app.sync_conflict_v from public, anon, authenticated;

revoke execute on function
  app.is_sync_conflict_voidable(text, uuid, jsonb),
  app.to_sync_conflict(app.sync_conflict_v),
  app.get_sync_conflict(uuid),
  app.lock_pending_sync_conflict(uuid),
  app.void_conflict_record(text, uuid, text)
from public, anon, authenticated;

revoke execute on function
  app.accept_sync_conflict(uuid),
  app.void_sync_conflict(uuid, jsonb),
  api.accept_sync_conflict(uuid),
  api.void_sync_conflict(uuid, jsonb)
from public, anon;

grant execute on function
  app.accept_sync_conflict(uuid),
  app.void_sync_conflict(uuid, jsonb),
  api.accept_sync_conflict(uuid),
  api.void_sync_conflict(uuid, jsonb)
to authenticated;

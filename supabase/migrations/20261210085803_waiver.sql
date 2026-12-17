create view app.waiver_request_query
with (security_invoker = true)
as
select
  a.id,
  a.customer_id,
  app.full_name(c.first_name, c.last_name) as customer_name,
  a.requested_by as requested_by_id,
  app.full_name(rb.first_name, rb.last_name) as requested_by_name,
  a.status,
  a.decision_reason,
  app.full_name(db.first_name, db.last_name) as decided_by_name,
  a.decided_at,
  a.created_at
from public.approval_requests a
join public.customers c on c.id = a.customer_id
join public.employees rb on rb.id = a.requested_by
left join public.employees db on db.id = a.decided_by
where a.kind = 'waiver';

create function app.to_waiver_request(request app.waiver_request_query)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', request.id,
    'customer_id', request.customer_id,
    'customer_name', request.customer_name,
    'requested_by_id', request.requested_by_id,
    'requested_by_name', request.requested_by_name,
    'status', request.status,
    'decision_reason', request.decision_reason,
    'decided_by_name', request.decided_by_name,
    'decided_at', app.iso(request.decided_at),
    'created_at', app.iso(request.created_at)
  ))
$$;

create function app.get_waiver_request(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  request jsonb;
begin
  select app.to_waiver_request(v) into request
  from app.waiver_request_query v
  where v.id = get_waiver_request.id;

  if request is null then
    perform app.raise_error(404, 'not_found', 'Waiver request not found.');
  end if;

  return request;
end;
$$;

create function app.request_waiver(id uuid, customer_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  pending_id uuid;
  request_id uuid;
begin
  if request_waiver.id is not null
    and exists (select 1 from public.approval_requests a where a.id = request_waiver.id) then
    return app.get_waiver_request(request_waiver.id);
  end if;

  perform 1
  from public.customers c
  where c.id = request_waiver.customer_id
  for update;

  if not found then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The selected customer doesn''t exist.',
      jsonb_build_object('field', 'customerId', 'customerId', request_waiver.customer_id)
    );
  end if;

  select a.id into pending_id
  from public.approval_requests a
  where a.kind = 'waiver' and a.customer_id = request_waiver.customer_id and a.status = 'pending'
  order by a.created_at, a.id
  limit 1;

  if pending_id is not null then
    return app.get_waiver_request(pending_id);
  end if;

  request_id := coalesce(request_waiver.id, gen_random_uuid());

  insert into public.approval_requests (id, kind, customer_id, requested_by, status)
  values (request_id, 'waiver', request_waiver.customer_id, actor.id, 'pending');

  return app.get_waiver_request(request_id);
end;
$$;

create function app.lock_pending_waiver_request(id uuid)
returns public.approval_requests
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  request public.approval_requests;
begin
  select a.* into request
  from public.approval_requests a
  where a.id = lock_pending_waiver_request.id and a.kind = 'waiver'
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Waiver request not found.');
  end if;

  if request.status <> 'pending' then
    perform app.raise_error(409, 'approval.not_pending', 'This request has already been decided.', jsonb_build_object('status', request.status));
  end if;

  return request;
end;
$$;

create function app.create_waiver_request(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if body -> 'id' is not null
    and (jsonb_typeof(body -> 'id') <> 'string' or not app.is_uuid(body ->> 'id')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  if jsonb_typeof(body -> 'customerId') is distinct from 'string' or not app.is_uuid(body ->> 'customerId') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerId'));
  end if;

  return app.request_waiver((body ->> 'id')::uuid, (body ->> 'customerId')::uuid);
end;
$$;

create function app.approve_waiver_request(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  request public.approval_requests := app.lock_pending_waiver_request(approve_waiver_request.id);
  customer jsonb := app.get_customer(request.customer_id);
  lines jsonb;
begin
  select coalesce(jsonb_agg(line.body order by line.code), '[]'::jsonb) into lines
  from (
    select
      t.container_type ->> 'code' as code,
      jsonb_build_object(
        'containerType', t.container_type ->> 'code',
        'qty', held.qty,
        'amount', held.qty::bigint * (t.container_type ->> 'depositAmount')::bigint
      ) as body
    from jsonb_array_elements(app.list_container_types()) as t (container_type)
    cross join lateral (select coalesce((customer -> 'heldByType' ->> (t.container_type ->> 'code'))::integer, 0) as qty) held
    where held.qty > 0
  ) line;

  update public.approval_requests a
  set status = 'approved', decided_by = actor.id, decided_at = app.now()
  where a.id = approve_waiver_request.id;

  perform app.set_customer_deposit_waiver(request.customer_id, jsonb_build_object('waived', true));

  perform app.record_deposit(request.customer_id, 'waived', null, null, null, 'waiver_request', approve_waiver_request.id, lines);

  return app.get_waiver_request(approve_waiver_request.id);
end;
$$;

create function app.reject_waiver_request(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  reason text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'reason') is distinct from 'string'
    or char_length(app.js_trim(body ->> 'reason')) not between 1 and 255 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'reason'));
  end if;

  reason := app.js_trim(body ->> 'reason');

  perform app.lock_pending_waiver_request(reject_waiver_request.id);

  update public.approval_requests a
  set status = 'rejected', decision_reason = reason, decided_by = actor.id, decided_at = app.now()
  where a.id = reject_waiver_request.id;

  return app.get_waiver_request(reject_waiver_request.id);
end;
$$;

create function api.create_waiver_request(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_waiver_request(body)
$$;

create function api.approve_waiver_request(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.approve_waiver_request(id)
$$;

create function api.reject_waiver_request(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.reject_waiver_request(id, body)
$$;

revoke all on app.waiver_request_query from public, anon, authenticated;

revoke execute on function
  app.to_waiver_request(app.waiver_request_query),
  app.get_waiver_request(uuid),
  app.request_waiver(uuid, uuid),
  app.lock_pending_waiver_request(uuid)
from public, anon, authenticated;

revoke execute on function
  app.create_waiver_request(jsonb),
  app.approve_waiver_request(uuid),
  app.reject_waiver_request(uuid, jsonb),
  api.create_waiver_request(jsonb),
  api.approve_waiver_request(uuid),
  api.reject_waiver_request(uuid, jsonb)
from public, anon;

grant execute on function
  app.create_waiver_request(jsonb),
  app.approve_waiver_request(uuid),
  app.reject_waiver_request(uuid, jsonb),
  api.create_waiver_request(jsonb),
  api.approve_waiver_request(uuid),
  api.reject_waiver_request(uuid, jsonb)
to authenticated;

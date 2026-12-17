create function app.is_iso_datetime(value text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    value ~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$' and pg_input_is_valid(left(value, 10), 'date'),
    false
  )
$$;

create function app.resolve_customer_id(id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select o.ref_id from public.client_ops o where o.id = resolve_customer_id.id and o.kind = 'customer.create'),
    resolve_customer_id.id
  )
$$;

create function app.assert_held_at_occurred_at(customer_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  customer_rider_id uuid;
  held_rider_id uuid;
begin
  select c.rider_id into customer_rider_id
  from public.customers c
  where c.id = assert_held_at_occurred_at.customer_id
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
  end if;

  if customer_rider_id = actor_id then
    return;
  end if;

  select o.rider_id into held_rider_id
  from public.customer_ownerships o
  where o.customer_id = assert_held_at_occurred_at.customer_id and o.created_at <= app.now()
  order by o.created_at desc, o.id desc
  limit 1;

  if held_rider_id is distinct from actor_id then
    perform app.raise_error(
      403,
      'customer.not_owner',
      'This customer wasn''t yours when you released it.',
      jsonb_build_object('customerId', assert_held_at_occurred_at.customer_id)
    );
  end if;
end;
$$;

create function app.dispatch_op(op jsonb, server_now timestamptz, out ref_type text, out ref_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  payload jsonb := op -> 'payload';
  customer_id uuid;
begin
  if op ->> 'kind' in ('customer.release', 'delivery.create', 'payment.create', 'waiver_request.create') then
    customer_id := app.resolve_customer_id(app.require_uuid(payload -> 'customerId', 'customerId'));
  end if;

  case op ->> 'kind'
    when 'customer.create' then
      ref_type := 'customer';
      ref_id := (app.create_customer(payload) ->> 'id')::uuid;
    when 'customer.release' then
      perform app.assert_held_at_occurred_at(customer_id);
      perform app.release_customer(customer_id, payload, server_now);
      ref_type := 'customer';
      ref_id := customer_id;
    when 'delivery.create' then
      ref_type := 'delivery';
      ref_id := (app.record_delivery(payload || jsonb_build_object('customerId', customer_id)) ->> 'id')::uuid;
    when 'payment.create' then
      ref_type := 'payment';
      ref_id := (app.record_payment(payload || jsonb_build_object('customerId', customer_id)) ->> 'id')::uuid;
    when 'waiver_request.create' then
      ref_type := 'waiver_request';
      ref_id := (app.request_waiver(case when payload ? 'id' then app.require_uuid(payload -> 'id', 'id') end, customer_id) ->> 'id')::uuid;
    when 'trip.end' then
      ref_type := 'trip';
      ref_id := app.require_uuid(payload -> 'tripId', 'tripId');
      perform app.end_trip(ref_id);
    else
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
  end case;
end;
$$;

create function app.claim_op(op jsonb, status public.client_op_status)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  payload jsonb := op -> 'payload';
begin
  insert into public.client_ops (id, employee_id, kind, status, customer_id)
  values (
    (op ->> 'opId')::uuid,
    app.employee_id(),
    op ->> 'kind',
    claim_op.status,
    case
      when op ->> 'kind' = 'customer.create' then app.require_uuid(payload -> 'id', 'id')
      when payload ? 'customerId' then app.require_uuid(payload -> 'customerId', 'customerId')
    end
  );
end;
$$;

create function app.write_conflict(op jsonb, codes jsonb, ref_type text default null, ref_id uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  conflict_id uuid := gen_random_uuid();
begin
  insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload, ref_type, ref_id)
  values (conflict_id, (op ->> 'opId')::uuid, app.employee_id(), op ->> 'kind', codes, op, write_conflict.ref_type, write_conflict.ref_id);

  return jsonb_build_object('opId', op ->> 'opId', 'status', 'conflict', 'conflictId', conflict_id, 'codes', codes);
end;
$$;

create function app.stored_outcome(op_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.id is null then jsonb_build_object('opId', o.id, 'status', o.status)
    else jsonb_build_object('opId', o.id, 'status', o.status, 'conflictId', s.id, 'codes', s.codes)
  end
  from public.client_ops o
  left join public.sync_conflicts s on s.client_op_id = o.id
  where o.id = stored_outcome.op_id
  limit 1
$$;

create function app.apply_op(op jsonb, server_now timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  op_id uuid := (op ->> 'opId')::uuid;
  prior_now text := coalesce(current_setting('wrs.now', true), '');
  prior_mode text := coalesce(current_setting('wrs.mode', true), '');
  prior_violations text := coalesce(current_setting('wrs.violations', true), '');
  trip_loaded_at timestamptz;
  ref record;
  codes jsonb;
  hard_code text;
  error_state text;
  error_constraint text;
  error_message text;
  error_detail text;
  result jsonb;
begin
  if op -> 'payload' ? 'tripId' then
    select t.loaded_at into trip_loaded_at
    from public.trips t
    where t.id = app.require_uuid(op #> '{payload,tripId}', 'tripId');
  else
    select t.loaded_at into trip_loaded_at
    from public.trips t
    where t.rider_id = actor.id
    order by t.loaded_at desc
    limit 1;
  end if;

  perform set_config('wrs.now', app.iso(least(greatest((op ->> 'occurredAt')::timestamptz, trip_loaded_at), server_now)), true);
  perform set_config('wrs.mode', 'record', true);
  perform set_config('wrs.violations', '[]', true);

  begin
    perform app.claim_op(op, 'applied');

    select * into ref from app.dispatch_op(op, server_now);

    select coalesce(jsonb_agg(v.code order by v.first_seen), '[]'::jsonb) into codes
    from (
      select e.value ->> 'code' as code, min(e.n) as first_seen
      from jsonb_array_elements(current_setting('wrs.violations')::jsonb) with ordinality as e (value, n)
      group by e.value ->> 'code'
    ) v;

    update public.client_ops o
    set ref_type = ref.ref_type,
      ref_id = ref.ref_id,
      status = case when jsonb_array_length(codes) > 0 then 'conflict' else 'applied' end::public.client_op_status
    where o.id = op_id;

    result := case
      when jsonb_array_length(codes) > 0 then app.write_conflict(op, codes, ref.ref_type, ref.ref_id)
      else jsonb_build_object('opId', op ->> 'opId', 'status', 'applied')
    end;
  exception
    when others then
      get stacked diagnostics
        error_state = returned_sqlstate,
        error_constraint = constraint_name,
        error_message = message_text,
        error_detail = pg_exception_detail;

      if error_state = '23505' and error_constraint = 'client_ops_pkey' then
        result := app.stored_outcome(op_id);
      else
        hard_code := case
          when error_state = 'PGRST' and (error_detail::jsonb ->> 'status')::integer <> 400 then error_message::jsonb ->> 'code'
          when error_state = '23503' then 'reference.not_found'
          when error_state = '23505' then 'conflict'
        end;

        if hard_code is null then
          raise;
        end if;
      end if;
  end;

  if hard_code is not null then
    begin
      perform app.claim_op(op, 'conflict');

      result := app.write_conflict(op, jsonb_build_array(hard_code));
    exception
      when unique_violation then
        get stacked diagnostics error_constraint = constraint_name;

        if error_constraint is distinct from 'client_ops_pkey' then
          raise;
        end if;

        result := app.stored_outcome(op_id);
    end;
  end if;

  perform set_config('wrs.now', prior_now, true);
  perform set_config('wrs.mode', prior_mode, true);
  perform set_config('wrs.violations', prior_violations, true);

  return result;
end;
$$;

create function app.push_ops(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  op jsonb;
  results jsonb := '[]'::jsonb;
begin
  perform app.require_role('rider');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'ops') is distinct from 'array' or jsonb_array_length(body -> 'ops') > 50 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'ops'));
  end if;

  for op in select e.value from jsonb_array_elements(body -> 'ops') with ordinality as e (value, n) order by e.n loop
    if jsonb_typeof(op) is distinct from 'object' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'ops'));
    end if;

    perform app.require_uuid(op -> 'opId', 'opId');

    if jsonb_typeof(op -> 'kind') is distinct from 'string'
      or not (op ->> 'kind') = any (array['customer.create', 'customer.release', 'delivery.create', 'payment.create', 'waiver_request.create', 'trip.end']) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
    end if;

    if jsonb_typeof(op -> 'occurredAt') is distinct from 'string' or not app.is_iso_datetime(op ->> 'occurredAt') then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'occurredAt'));
    end if;

    if jsonb_typeof(op -> 'payload') is distinct from 'object' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'payload'));
    end if;
  end loop;

  for op in select e.value from jsonb_array_elements(body -> 'ops') with ordinality as e (value, n) order by e.n loop
    results := results || jsonb_build_array(app.apply_op(op, now()));
  end loop;

  return jsonb_build_object('results', results);
end;
$$;

create function app.pull_snapshot(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('rider');
  cursor_text text := nullif(query ->> 'cursor', '');
  since timestamptz;
  is_limit_changed boolean := false;
  current_trip_id uuid;
  customers jsonb;
begin
  if cursor_text is not null and not app.is_iso_datetime(cursor_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'cursor'));
  end if;

  since := cursor_text::timestamptz;

  if since is not null then
    is_limit_changed := exists (
      select 1
      from public.settings s
      where s.key = 'customer.creditLimit' and s.effective_from > since and s.effective_from <= now()
    );
  end if;

  select t.id into current_trip_id
  from public.trips t
  where t.rider_id = actor.id and t.status in ('open', 'returning')
  order by t.loaded_at desc, t.id desc
  limit 1;

  select coalesce(jsonb_agg(app.to_customer(v) order by v.created_at desc, v.id desc), '[]'::jsonb) into customers
  from app.customer_v v
  where since is null
    or is_limit_changed
    or v.id in (
      select c.id from public.customers c where c.updated_at > since
      union all
      select d.customer_id from public.deliveries d where d.updated_at > since
      union all
      select w.customer_id from public.walk_in_sales w where w.updated_at > since and w.customer_id is not null
      union all
      select p.customer_id from public.payments p where p.updated_at > since
      union all
      select de.customer_id from public.deposit_entries de where de.updated_at > since
      union all
      select m.customer_id from public.container_movements m where m.updated_at > since and m.customer_id is not null
      union all
      select o.customer_id from public.customer_ownerships o where o.updated_at > since
      union all
      select ca.customer_id
      from public.coverage_assignments ca
      join public.absences a on a.id = ca.absence_id
      where a.updated_at > since
    );

  return jsonb_build_object(
    'cursor', app.iso(now() - interval '30 seconds'),
    'trip', case when current_trip_id is not null then app.get_trip_detail(current_trip_id) end,
    'customers', customers,
    'products', app.list_products('{}'),
    'containerTypes', app.list_container_types()
  );
end;
$$;

create function api.push_ops(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.push_ops(body)
$$;

create function api.pull_snapshot(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.pull_snapshot(query)
$$;

revoke execute on function
  app.is_iso_datetime(text),
  app.resolve_customer_id(uuid),
  app.assert_held_at_occurred_at(uuid),
  app.dispatch_op(jsonb, timestamptz),
  app.claim_op(jsonb, public.client_op_status),
  app.write_conflict(jsonb, jsonb, text, uuid),
  app.stored_outcome(uuid),
  app.apply_op(jsonb, timestamptz)
from public, anon, authenticated;

revoke execute on function
  app.push_ops(jsonb),
  app.pull_snapshot(jsonb),
  api.push_ops(jsonb),
  api.pull_snapshot(jsonb)
from public, anon;

grant execute on function
  app.push_ops(jsonb),
  app.pull_snapshot(jsonb),
  api.push_ops(jsonb),
  api.pull_snapshot(jsonb)
to authenticated;

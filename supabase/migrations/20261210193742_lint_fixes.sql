create or replace function app.distribution_id_list(items jsonb, field text, key text default null)
returns uuid[]
language plpgsql
stable
set search_path = ''
as $$
declare
  ids uuid[] := array[]::uuid[];
  element jsonb;
  id_value jsonb;
begin
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) = 0 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  for element in select e.value from jsonb_array_elements(items) with ordinality as e (value, n) order by e.n loop
    id_value := case when key is null then element else element -> key end;

    if jsonb_typeof(id_value) is distinct from 'string'
      or not app.is_uuid(id_value #>> '{}') then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;

    ids := ids || (id_value #>> '{}')::uuid;
  end loop;

  return ids;
end;
$$;

create or replace function app.raise_same_rider(field text, rider_id uuid, rider_name text)
returns void
language sql
stable
set search_path = ''
as $$
  select app.raise_error(
    422,
    'reference.not_found',
    format('%s already has this customer.', coalesce(rider_name, 'This rider')),
    jsonb_build_object('field', field, 'riderId', rider_id)
  )
$$;

create or replace function app.distribution_customers_read(customer_ids uuid[], field text)
returns table (id uuid, rider_id uuid, name text, rider_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  missing uuid;
begin
  select u.customer_id into missing
  from unnest(distribution_customers_read.customer_ids) with ordinality as u (customer_id, n)
  where not exists (select 1 from public.customers c where c.id = u.customer_id)
  order by u.n
  limit 1;

  if missing is not null then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The selected customer does not exist.',
      jsonb_build_object('field', field, 'customerId', missing)
    );
  end if;

  return query
  select c.id, c.rider_id, app.full_name(c.first_name, c.last_name), app.full_name(r.first_name, r.last_name)
  from unnest(distribution_customers_read.customer_ids) with ordinality as u (customer_id, n)
  join public.customers c on c.id = u.customer_id
  left join public.employees r on r.id = c.rider_id
  order by u.n;
end;
$$;

create or replace function app.preview_distribution(body jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  customer_ids uuid[];
  rider_ids uuid[];
  target_ids uuid[];
  target_names text[];
  loads bigint[];
  customer record;
  best integer;
  proposal jsonb := '[]'::jsonb;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  customer_ids := app.distribution_id_list(body -> 'customerIds', 'customerIds');
  rider_ids := app.distribution_id_list(body -> 'riderIds', 'riderIds');

  select array_agg(t.id order by t.n), array_agg(t.name order by t.n)
  into target_ids, target_names
  from app.distribution_targets(rider_ids, 'riderIds') with ordinality as t (id, name, n);

  select array_agg(coalesce(l.total, 0) order by u.n)
  into loads
  from unnest(target_ids) with ordinality as u (rider_id, n)
  left join (
    select c.rider_id, count(*) as total
    from public.customers c
    where c.rider_id = any (target_ids)
    group by c.rider_id
  ) l on l.rider_id = u.rider_id;

  for customer in select * from app.distribution_customers_read(customer_ids, 'customerIds') loop
    best := null;

    for i in 1 .. cardinality(target_ids) loop
      if target_ids[i] is distinct from customer.rider_id and (best is null or loads[i] < loads[best]) then
        best := i;
      end if;
    end loop;

    if best is null then
      perform app.raise_same_rider('riderIds', customer.rider_id, customer.rider_name);
    end if;

    loads[best] := loads[best] + 1;

    proposal := proposal || jsonb_build_array(app.camel_keys(jsonb_build_object(
      'customer_id', customer.id,
      'customer_name', customer.name,
      'from_rider_name', customer.rider_name,
      'to_rider_id', target_ids[best],
      'to_rider_name', target_names[best]
    )));
  end loop;

  return proposal;
end;
$$;

create or replace function app.void_sync_conflict(id uuid, body jsonb)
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
  target_ids uuid[] := array[]::uuid[];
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

revoke execute on function
  app.distribution_id_list(jsonb, text, text),
  app.raise_same_rider(text, uuid, text),
  app.distribution_customers_read(uuid[], text)
from public, anon, authenticated;

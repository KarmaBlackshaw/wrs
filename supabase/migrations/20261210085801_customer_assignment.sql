create function app.distribution_id_list(items jsonb, field text, key text default null)
returns uuid[]
language plpgsql
set search_path = ''
as $$
declare
  ids uuid[] := '{}';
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

create function app.distribution_targets(rider_ids uuid[], field text)
returns table (id uuid, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  error_message text;
  refused_rider_id text;
begin
  if actor_id = any (distribution_targets.rider_ids) then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The selected rider can''t take customers.',
      jsonb_build_object('field', field, 'riderId', actor_id)
    );
  end if;

  begin
    return query
    select t.rider_id, t.rider_name
    from (
      select r.rider_id, r.rider_name, min(r.n) as n
      from app.assert_eligible_riders(distribution_targets.rider_ids) with ordinality as r (rider_id, rider_name, n)
      group by r.rider_id, r.rider_name
    ) t
    order by t.n;
  exception
    when sqlstate 'PGRST' then
      get stacked diagnostics error_message = message_text;

      refused_rider_id := (error_message::jsonb ->> 'details')::jsonb ->> 'riderId';

      if refused_rider_id is null then
        raise;
      end if;

      perform app.raise_error(
        422,
        'reference.not_found',
        'The selected rider can''t take customers.',
        jsonb_build_object('field', field, 'riderId', refused_rider_id)
      );
  end;
end;
$$;

create function app.distribution_customers(customer_ids uuid[], field text, should_lock boolean)
returns table (id uuid, rider_id uuid, name text, rider_name text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  missing uuid;
begin
  if should_lock then
    perform 1
    from public.customers c
    where c.id = any (distribution_customers.customer_ids)
    order by c.id
    for update;
  end if;

  select u.customer_id into missing
  from unnest(distribution_customers.customer_ids) with ordinality as u (customer_id, n)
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
  from unnest(distribution_customers.customer_ids) with ordinality as u (customer_id, n)
  join public.customers c on c.id = u.customer_id
  left join public.employees r on r.id = c.rider_id
  order by u.n;
end;
$$;

create function app.raise_same_rider(field text, rider_id uuid, rider_name text)
returns void
language sql
set search_path = ''
as $$
  select app.raise_error(
    422,
    'reference.not_found',
    format('%s already has this customer.', coalesce(rider_name, 'This rider')),
    jsonb_build_object('field', field, 'riderId', rider_id)
  )
$$;

create function app.release_customer(id uuid, body jsonb, applied_at timestamptz default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner', 'rider');
  business_now text := current_setting('wrs.now', true);
  customer jsonb;
  ownership_event public.customer_ownership_event;
begin
  if actor.active_role = 'rider' and current_setting('wrs.mode', true) is distinct from 'record' then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if body -> 'confirmEarly' is not null and jsonb_typeof(body -> 'confirmEarly') <> 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'confirmEarly'));
  end if;

  perform app.lock_customer(release_customer.id);

  customer := app.get_customer(release_customer.id);

  if customer ->> 'riderId' is null then
    return customer;
  end if;

  ownership_event := app.ownership_event_for_release(customer);

  update public.customers c
  set rider_id = null
  where c.id = release_customer.id;

  if applied_at is not null then
    perform set_config('wrs.now', applied_at::text, true);
  end if;

  perform app.record_ownership(release_customer.id, ownership_event, null);
  perform set_config('wrs.now', coalesce(business_now, ''), true);

  return app.get_customer(release_customer.id);
end;
$$;

create function app.list_customer_ownerships(id uuid, query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  perform app.get_customer(list_customer_ownerships.id);

  select count(*) into total
  from public.customer_ownerships o
  where o.customer_id = list_customer_ownerships.id;

  select jsonb_agg(
    app.camel_keys(jsonb_build_object(
      'id', paged.id,
      'customer_id', paged.customer_id,
      'event', paged.event,
      'rider_id', paged.rider_id,
      'rider_name', paged.rider_name,
      'by_id', paged.by_id,
      'by_name', paged.by_name,
      'created_at', app.iso(paged.created_at)
    ))
    order by paged.created_at desc, paged.id desc
  ) into items
  from (
    select
      o.id,
      o.customer_id,
      o.event,
      o.rider_id,
      app.full_name(r.first_name, r.last_name) as rider_name,
      o.by_employee_id as by_id,
      app.full_name(b.first_name, b.last_name) as by_name,
      o.created_at
    from public.customer_ownerships o
    left join public.employees r on r.id = o.rider_id
    join public.employees b on b.id = o.by_employee_id
    where o.customer_id = list_customer_ownerships.id
    order by o.created_at desc, o.id desc
    offset bounds.skip
    limit bounds.page_size
  ) paged;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.preview_distribution(body jsonb)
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

  for customer in select * from app.distribution_customers(customer_ids, 'customerIds', false) loop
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

create function app.commit_distribution(body jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  customer_ids uuid[];
  rider_ids uuid[];
  assignment record;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  customer_ids := app.distribution_id_list(body -> 'assignments', 'assignments', 'customerId');
  rider_ids := app.distribution_id_list(body -> 'assignments', 'assignments', 'riderId');

  perform 1 from app.distribution_targets(rider_ids, 'assignments');

  for assignment in
    select c.id as customer_id, c.rider_id as current_rider_id, c.rider_name, r.rider_id
    from app.distribution_customers(customer_ids, 'assignments', true) with ordinality as c (id, rider_id, name, rider_name, n)
    join unnest(rider_ids) with ordinality as r (rider_id, n) on r.n = c.n
    order by c.n
  loop
    if assignment.current_rider_id = assignment.rider_id then
      perform app.raise_same_rider('assignments', assignment.rider_id, assignment.rider_name);
    end if;

    update public.customers c
    set rider_id = assignment.rider_id
    where c.id = assignment.customer_id;

    perform app.record_ownership(
      assignment.customer_id,
      (case when assignment.current_rider_id is null then 'assigned' else 'reassigned' end)::public.customer_ownership_event,
      assignment.rider_id
    );
  end loop;
end;
$$;

create function app.get_credit_aging()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  aging jsonb;
begin
  perform app.require_role('owner');

  with owing as materialized (
    select v
    from app.customer_v v
    where v.credit_balance > 0
  ),
  buckets as (
    select
      b.bucket,
      b.n,
      (select coalesce(sum((o.v).credit_balance), 0)::bigint from owing o where (o.v).aging_bucket = b.bucket) as total,
      (
        select coalesce(
          jsonb_agg(
            app.to_customer(o.v)
            order by (o.v).oldest_unpaid_on, (o.v).last_name collate "und-x-icu", (o.v).first_name collate "und-x-icu", (o.v).id
          ),
          '[]'::jsonb
        )
        from owing o
        where (o.v).aging_bucket = b.bucket
      ) as customers
    from unnest(array['current', '7', '15', '30+']) with ordinality as b (bucket, n)
  )
  select jsonb_build_object(
    'buckets', jsonb_agg(jsonb_build_object('bucket', b.bucket, 'total', b.total, 'customers', b.customers) order by b.n),
    'grandTotal', sum(b.total)
  ) into aging
  from buckets b;

  return aging;
end;
$$;

create function api.release_customer(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.release_customer(id, body)
$$;

create function api.list_customer_ownerships(id uuid, query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_customer_ownerships(id, query)
$$;

create function api.preview_distribution(body jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.preview_distribution(body)
$$;

create function api.commit_distribution(body jsonb)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.commit_distribution(body)
$$;

create function api.get_credit_aging()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_credit_aging()
$$;

revoke execute on function
  app.distribution_id_list(jsonb, text, text),
  app.distribution_targets(uuid[], text),
  app.distribution_customers(uuid[], text, boolean),
  app.raise_same_rider(text, uuid, text)
from public, anon, authenticated;

revoke execute on function
  app.release_customer(uuid, jsonb, timestamptz),
  app.list_customer_ownerships(uuid, jsonb),
  app.preview_distribution(jsonb),
  app.commit_distribution(jsonb),
  app.get_credit_aging(),
  api.release_customer(uuid, jsonb),
  api.list_customer_ownerships(uuid, jsonb),
  api.preview_distribution(jsonb),
  api.commit_distribution(jsonb),
  api.get_credit_aging()
from public, anon;

grant execute on function
  app.release_customer(uuid, jsonb, timestamptz),
  app.list_customer_ownerships(uuid, jsonb),
  app.preview_distribution(jsonb),
  app.commit_distribution(jsonb),
  app.get_credit_aging(),
  api.release_customer(uuid, jsonb),
  api.list_customer_ownerships(uuid, jsonb),
  api.preview_distribution(jsonb),
  api.commit_distribution(jsonb),
  api.get_credit_aging()
to authenticated;

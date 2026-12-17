create function app.customer_input(
  body jsonb,
  is_update boolean,
  out id uuid,
  out first_name text,
  out last_name text,
  out phone text,
  out address text,
  out rider_id uuid,
  out delivery_interval_days integer,
  out is_duplicate_name_allowed boolean
)
language plpgsql
set search_path = ''
as $$
declare
  field text;
  value jsonb;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if not is_update and body -> 'id' is not null
    and (jsonb_typeof(body -> 'id') <> 'string' or not app.is_uuid(body ->> 'id')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'id'));
  end if;

  foreach field in array array['firstName', 'lastName', 'phone', 'address'] loop
    value := body -> field;

    if value is null and is_update then
      continue;
    end if;

    if value is null
      or jsonb_typeof(value) <> 'string'
      or char_length(app.js_trim(value #>> '{}')) not between 1 and (case field when 'phone' then 32 when 'address' then 2147483647 else 255 end) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  if body -> 'riderId' is not null
    and not (is_update and jsonb_typeof(body -> 'riderId') = 'null')
    and (jsonb_typeof(body -> 'riderId') <> 'string' or not app.is_uuid(body ->> 'riderId')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'riderId'));
  end if;

  if body -> 'deliveryIntervalDays' is not null and not app.is_json_number(body -> 'deliveryIntervalDays', 1, 365, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'deliveryIntervalDays'));
  end if;

  if not is_update and body -> 'allowDuplicateName' is not null and jsonb_typeof(body -> 'allowDuplicateName') <> 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'allowDuplicateName'));
  end if;

  id := case when not is_update then (body ->> 'id')::uuid end;
  first_name := app.js_trim(body ->> 'firstName');
  last_name := app.js_trim(body ->> 'lastName');
  phone := app.js_trim(body ->> 'phone');
  address := app.js_trim(body ->> 'address');
  rider_id := (body ->> 'riderId')::uuid;
  delivery_interval_days := (body ->> 'deliveryIntervalDays')::numeric::integer;
  is_duplicate_name_allowed := not is_update and coalesce((body ->> 'allowDuplicateName')::boolean, false);
end;
$$;

create function app.lock_customer(id uuid)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer public.customers;
begin
  select c.* into customer
  from public.customers c
  where c.id = lock_customer.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Customer not found.');
  end if;

  return customer;
end;
$$;

create function app.assert_eligible_riders(rider_ids uuid[])
returns table (id uuid, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  missing uuid;
begin
  select r.rider_id into missing
  from unnest(assert_eligible_riders.rider_ids) with ordinality as r (rider_id, n)
  where not exists (
    select 1
    from public.employees e
    join public.employee_roles er on er.employee_id = e.id
    where e.id = r.rider_id and e.active and er.role = 'rider'
  )
  order by r.n
  limit 1;

  if missing is not null then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The selected rider can''t take customers.',
      jsonb_build_object('field', 'riderId', 'riderId', missing)
    );
  end if;

  return query
  select e.id, app.full_name(e.first_name, e.last_name)
  from unnest(assert_eligible_riders.rider_ids) with ordinality as r (rider_id, n)
  join public.employees e on e.id = r.rider_id
  order by r.n;
end;
$$;

create function app.ownership_event_for_release(customer jsonb)
returns public.customer_ownership_event
language sql
stable
set search_path = ''
as $$
  select (case
    when (customer ->> 'nextDueOn')::date > app.manila_today() then 'released_early'
    else 'released'
  end)::public.customer_ownership_event
$$;

create function app.record_ownership(customer_id uuid, event public.customer_ownership_event, rider_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.customer_ownerships (id, customer_id, event, rider_id, by_employee_id)
  values (gen_random_uuid(), record_ownership.customer_id, record_ownership.event, record_ownership.rider_id, app.employee_id())
$$;

create function app.create_customer(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner', 'cashier', 'rider');
  is_record_mode boolean := current_setting('wrs.mode', true) is not distinct from 'record';
  input record;
  existing_id uuid;
  matches jsonb;
  assigned_rider_id uuid;
  new_customer_id uuid;
begin
  if actor.active_role = 'rider' and not is_record_mode then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  select * into input from app.customer_input(body, false);

  select c.id into existing_id
  from public.customers c
  where c.phone = input.phone;

  if existing_id is not null then
    perform app.violation('customer.duplicate_phone', 'A customer with this phone number already exists.', jsonb_build_object('customerId', existing_id));

    return app.get_customer(existing_id);
  end if;

  if not is_record_mode and not input.is_duplicate_name_allowed then
    select jsonb_agg(
      app.camel_keys(jsonb_build_object('id', c.id, 'first_name', c.first_name, 'last_name', c.last_name, 'phone', c.phone, 'address', c.address))
      order by c.created_at, c.id
    ) into matches
    from public.customers c
    where lower(c.first_name) = lower(input.first_name) and lower(c.last_name) = lower(input.last_name);

    if matches is not null then
      perform app.raise_error(
        409,
        'customer.duplicate_name',
        format('A customer named %s %s already exists.', input.first_name, input.last_name),
        jsonb_build_object('matches', matches)
      );
    end if;
  end if;

  if actor.active_role = 'rider' and input.delivery_interval_days is null then
    perform app.violation('customer.interval_required', 'Set a delivery interval for this customer.');
  end if;

  assigned_rider_id := case actor.active_role when 'rider' then actor.id when 'owner' then input.rider_id end;

  if assigned_rider_id is not null and actor.active_role = 'owner' then
    perform app.assert_eligible_riders(array[assigned_rider_id]);
  end if;

  insert into public.customers (id, first_name, last_name, phone, address, rider_id, delivery_interval_days, status)
  values (
    coalesce(input.id, gen_random_uuid()),
    input.first_name,
    input.last_name,
    input.phone,
    input.address,
    assigned_rider_id,
    input.delivery_interval_days,
    (case actor.active_role when 'owner' then 'active' else 'pending' end)::public.customer_status
  )
  returning customers.id into new_customer_id;

  perform app.record_ownership(new_customer_id, 'created', assigned_rider_id);

  return app.get_customer(new_customer_id);
end;
$$;

create function app.update_customer(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  input record;
  customer public.customers;
  existing_id uuid;
  is_rider_change boolean;
  ownership_event public.customer_ownership_event;
begin
  perform app.require_role('owner');

  select * into input from app.customer_input(body, true);

  customer := app.lock_customer(update_customer.id);

  if input.phone is not null then
    select c.id into existing_id
    from public.customers c
    where c.phone = input.phone;

    if existing_id is not null and existing_id <> update_customer.id then
      perform app.raise_error(409, 'customer.duplicate_phone', 'A customer with this phone number already exists.', jsonb_build_object('customerId', existing_id));
    end if;
  end if;

  is_rider_change := jsonb_exists(body, 'riderId') and input.rider_id is distinct from customer.rider_id;

  if is_rider_change and input.rider_id is not null then
    perform app.assert_eligible_riders(array[input.rider_id]);
  end if;

  if is_rider_change then
    ownership_event := case
      when input.rider_id is null then app.ownership_event_for_release(app.get_customer(update_customer.id))
      when customer.rider_id is null then 'assigned'
      else 'reassigned'
    end;
  end if;

  if is_rider_change or jsonb_exists_any(body, array['firstName', 'lastName', 'phone', 'address', 'deliveryIntervalDays']) then
    update public.customers c
    set
      first_name = case when jsonb_exists(body, 'firstName') then input.first_name else c.first_name end,
      last_name = case when jsonb_exists(body, 'lastName') then input.last_name else c.last_name end,
      phone = case when jsonb_exists(body, 'phone') then input.phone else c.phone end,
      address = case when jsonb_exists(body, 'address') then input.address else c.address end,
      delivery_interval_days = case when jsonb_exists(body, 'deliveryIntervalDays') then input.delivery_interval_days else c.delivery_interval_days end,
      rider_id = case when is_rider_change then input.rider_id else c.rider_id end
    where c.id = update_customer.id;
  end if;

  if is_rider_change then
    perform app.record_ownership(update_customer.id, ownership_event, input.rider_id);
  end if;

  return app.get_customer(update_customer.id);
end;
$$;

create function app.approve_customer(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');
  perform app.lock_customer(approve_customer.id);

  update public.customers c
  set status = 'active'
  where c.id = approve_customer.id;

  return app.get_customer(approve_customer.id);
end;
$$;

create function app.set_customer_credit(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'enabled') is distinct from 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'enabled'));
  end if;

  if jsonb_typeof(body -> 'limitOverride') is distinct from 'null'
    and not app.is_json_number(body -> 'limitOverride', 0, 2147483647, true) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'limitOverride'));
  end if;

  perform app.lock_customer(set_customer_credit.id);

  update public.customers c
  set
    credit_enabled = (body ->> 'enabled')::boolean,
    credit_limit = (body ->> 'limitOverride')::numeric::integer
  where c.id = set_customer_credit.id;

  return app.get_customer(set_customer_credit.id);
end;
$$;

create function app.set_customer_deposit_waiver(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'waived') is distinct from 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'waived'));
  end if;

  perform app.lock_customer(set_customer_deposit_waiver.id);

  update public.customers c
  set deposit_waived = (body ->> 'waived')::boolean
  where c.id = set_customer_deposit_waiver.id;

  return app.get_customer(set_customer_deposit_waiver.id);
end;
$$;

create function app.assert_credit(customer_id uuid, amount integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  customer jsonb;
  block_code text;
begin
  perform app.lock_customer(assert_credit.customer_id);

  customer := app.get_customer(assert_credit.customer_id);

  block_code := case
    when not (customer ->> 'creditEnabled')::boolean then 'credit.not_enabled'
    when customer ->> 'creditLimit' is null then 'setting.not_set'
    when (customer ->> 'creditBalance')::bigint + assert_credit.amount > (customer ->> 'creditLimit')::bigint then 'credit.over_limit'
  end;

  if block_code is not null then
    perform app.violation(
      block_code,
      case block_code
        when 'credit.not_enabled' then 'Credit is not enabled for this customer.'
        when 'credit.over_limit' then 'This would put the customer over their credit limit.'
        else 'The default credit limit is not set.'
      end,
      jsonb_build_object(
        'customerId', assert_credit.customer_id,
        'amount', assert_credit.amount,
        'creditBalance', customer -> 'creditBalance',
        'creditLimit', customer -> 'creditLimit'
      )
    );
  end if;
end;
$$;

create function app.deposit_due(customer_id uuid, borrowed jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  customer jsonb;
  required bigint;
begin
  perform app.lock_customer(deposit_due.customer_id);

  customer := app.get_customer(deposit_due.customer_id);

  if (customer ->> 'depositWaived')::boolean then
    return 0;
  end if;

  select coalesce(sum(greatest(0, coalesce((customer -> 'heldByType' ->> ct.code)::integer, 0) + coalesce(b.qty, 0)) * ct.deposit_amount), 0)
  into required
  from public.container_types ct
  left join (
    select x."containerType" as code, sum(x.qty) as qty
    from jsonb_to_recordset(coalesce(deposit_due.borrowed, '[]'::jsonb)) as x ("containerType" text, qty integer)
    group by x."containerType"
  ) b on b.code = ct.code;

  return greatest(0, required - (customer ->> 'depositOnFile')::bigint);
end;
$$;

create function api.create_customer(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_customer(body)
$$;

create function api.update_customer(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_customer(id, body)
$$;

create function api.approve_customer(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.approve_customer(id)
$$;

create function api.set_customer_credit(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_customer_credit(id, body)
$$;

create function api.set_customer_deposit_waiver(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_customer_deposit_waiver(id, body)
$$;

revoke execute on function
  app.customer_input(jsonb, boolean),
  app.lock_customer(uuid),
  app.assert_eligible_riders(uuid[]),
  app.ownership_event_for_release(jsonb),
  app.record_ownership(uuid, public.customer_ownership_event, uuid),
  app.assert_credit(uuid, integer),
  app.deposit_due(uuid, jsonb)
from public, anon, authenticated;

revoke execute on function
  app.create_customer(jsonb),
  app.update_customer(uuid, jsonb),
  app.approve_customer(uuid),
  app.set_customer_credit(uuid, jsonb),
  app.set_customer_deposit_waiver(uuid, jsonb),
  api.create_customer(jsonb),
  api.update_customer(uuid, jsonb),
  api.approve_customer(uuid),
  api.set_customer_credit(uuid, jsonb),
  api.set_customer_deposit_waiver(uuid, jsonb)
from public, anon;

grant execute on function
  app.create_customer(jsonb),
  app.update_customer(uuid, jsonb),
  app.approve_customer(uuid),
  app.set_customer_credit(uuid, jsonb),
  app.set_customer_deposit_waiver(uuid, jsonb),
  api.create_customer(jsonb),
  api.update_customer(uuid, jsonb),
  api.approve_customer(uuid),
  api.set_customer_credit(uuid, jsonb),
  api.set_customer_deposit_waiver(uuid, jsonb)
to authenticated;

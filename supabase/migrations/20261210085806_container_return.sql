create function app.validate_container_return(body jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  line jsonb;
begin
  if jsonb_typeof(body) is distinct from 'object'
    or jsonb_typeof(body -> 'customerId') is distinct from 'string'
    or not app.is_uuid(body ->> 'customerId') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'customerId'));
  end if;

  if jsonb_typeof(body -> 'lines') is distinct from 'array' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
  end if;

  if jsonb_array_length(body -> 'lines') = 0 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
  end if;

  for line in select e.value from jsonb_array_elements(body -> 'lines') as e loop
    if jsonb_typeof(line) is distinct from 'object'
      or not coalesce((line ->> 'containerType') = any (array['round', 'slim']), false)
      or not app.is_json_number(line -> 'qty', 1, 9007199254740991, true) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'lines'));
    end if;
  end loop;
end;
$$;

create function app.prepare_return(input jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject_id uuid := (input ->> 'customerId')::uuid;
  is_waived boolean;
  line record;
  line_type text;
  line_qty bigint;
  held_qty bigint;
  unit_amount integer;
  file_amount bigint;
  line_refund bigint;
  priced jsonb := '[]'::jsonb;
  total_refund bigint := 0;
  total_on_file bigint := 0;
begin
  if (
    select count(distinct l.value ->> 'containerType') <> count(*)
    from jsonb_array_elements(input -> 'lines') as l
  ) then
    perform app.raise_error(422, 'validation', 'Each container type can appear only once.', jsonb_build_object('field', 'lines'));
  end if;

  select c.deposit_waived into is_waived
  from public.customers c
  where c.id = subject_id
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Customer not found.', jsonb_build_object('field', 'customerId'));
  end if;

  for line in
    select e.value as body
    from jsonb_array_elements(input -> 'lines') with ordinality as e (value, position)
    order by e.position
  loop
    line_type := line.body ->> 'containerType';
    line_qty := (line.body ->> 'qty')::numeric::bigint;

    select coalesce(sum(h."full" + h.empty), 0) into held_qty
    from app.container_holdings() h
    where h.location_kind = 'customer' and h.location_id = subject_id and h.container_type = line_type;

    if line_qty > held_qty then
      perform app.raise_error(
        422,
        'validation',
        format('Customer holds only %s %s container(s).', held_qty, line_type),
        jsonb_build_object('field', 'lines', 'containerType', line_type, 'held', held_qty)
      );
    end if;

    select ct.deposit_amount into unit_amount
    from public.container_types ct
    where ct.code = line_type;

    select greatest(coalesce(sum(case d.kind when 'collected' then d.amount when 'waived' then 0 else -d.amount end), 0), 0) into file_amount
    from public.deposit_entries d
    where d.customer_id = subject_id and d.container_type = line_type;

    line_refund := case when is_waived then 0 else least(line_qty * coalesce(unit_amount, 0), file_amount) end;

    priced := priced || jsonb_build_array(jsonb_build_object('containerType', line_type, 'qty', line_qty, 'refund', line_refund));
    total_refund := total_refund + line_refund;
    total_on_file := total_on_file + file_amount;
  end loop;

  return jsonb_build_object('lines', priced, 'refund', total_refund, 'depositOnFile', total_on_file, 'isWaived', is_waived);
end;
$$;

create function app.quote_container_return(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier');
  perform app.validate_container_return(body);

  return app.prepare_return(body);
end;
$$;

create function app.return_containers(input jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  drawer jsonb := app.require_open();
  quote jsonb := app.prepare_return(input);
  customer_id uuid := (input ->> 'customerId')::uuid;
  return_id uuid := gen_random_uuid();
  line jsonb;
  refunds jsonb;
begin
  for line in select e.value from jsonb_array_elements(quote -> 'lines') with ordinality as e (value, position) order by e.position loop
    perform app.move(
      line ->> 'containerType',
      (line ->> 'qty')::integer,
      false,
      'customer',
      customer_id,
      'station',
      null,
      'returned',
      'container_return',
      return_id
    );
  end loop;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('containerType', l.value ->> 'containerType', 'qty', l.value -> 'qty', 'amount', l.value -> 'refund')
      order by l.position
    ),
    '[]'::jsonb
  )
  into refunds
  from jsonb_array_elements(quote -> 'lines') with ordinality as l (value, position)
  where (l.value ->> 'refund')::bigint > 0;

  if jsonb_array_length(refunds) > 0 then
    perform app.record_deposit(customer_id, 'refunded', 'cash', null, (drawer ->> 'id')::uuid, 'container_return', return_id, refunds);
  end if;

  return quote;
end;
$$;

create function app.commit_container_return(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier');
  perform app.validate_container_return(body);

  return app.return_containers(body);
end;
$$;

create function api.quote_container_return(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.quote_container_return(body)
$$;

create function api.commit_container_return(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.commit_container_return(body)
$$;

revoke execute on function
  app.validate_container_return(jsonb),
  app.prepare_return(jsonb),
  app.return_containers(jsonb)
from public, anon, authenticated;

revoke execute on function
  app.quote_container_return(jsonb),
  app.commit_container_return(jsonb),
  api.quote_container_return(jsonb),
  api.commit_container_return(jsonb)
from public, anon;

grant execute on function
  app.quote_container_return(jsonb),
  app.commit_container_return(jsonb),
  api.quote_container_return(jsonb),
  api.commit_container_return(jsonb)
to authenticated;

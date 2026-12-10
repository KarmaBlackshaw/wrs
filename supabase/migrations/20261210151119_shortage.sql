create function app.shortage_status(deducted_run_id uuid, dismissed_at timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when deducted_run_id is not null then 'deducted'
    when dismissed_at is not null then 'dismissed'
    else 'pending'
  end
$$;

create view app.shortage_v
with (security_invoker = true)
as
select
  s.id,
  s.employee_id,
  app.full_name(e.first_name, e.last_name) as employee_name,
  s.source,
  s.ref_id,
  s.cash,
  s.containers,
  app.shortage_status(s.deducted_run_id, s.dismissed_at) as status,
  s.excluded_run_id,
  s.exclusion_reason,
  s.deducted_run_id,
  s.dismissed_at,
  s.dismiss_reason,
  s.dismissed_by as dismissed_by_id,
  app.full_name(d.first_name, d.last_name) as dismissed_by_name,
  s.created_at,
  s.updated_at
from public.shortages s
join public.employees e on e.id = s.employee_id
left join public.employees d on d.id = s.dismissed_by;

create function app.to_shortage(shortage app.shortage_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    to_jsonb(shortage) || jsonb_build_object(
      'dismissed_at', app.iso(shortage.dismissed_at),
      'created_at', app.iso(shortage.created_at),
      'updated_at', app.iso(shortage.updated_at)
    )
  )
$$;

create function app.deductible_shortages(employee_id uuid, run_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(app.to_shortage(v) order by v.created_at, v.id), '[]'::jsonb)
  from app.shortage_v v
  where v.employee_id = deductible_shortages.employee_id
    and v.deducted_run_id is null
    and v.dismissed_at is null
    and (v.excluded_run_id is null or v.excluded_run_id <> deductible_shortages.run_id)
$$;

create function app.record_shortage(input jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  invalid_field text;
  trip_id uuid;
  shortage_cash integer;
  shortage_containers integer;
  trip_rider_id uuid;
  trip_status public.trip_status;
  existing_id uuid;
  shortage_id uuid := gen_random_uuid();
  shortage jsonb;
begin
  if jsonb_typeof(record_shortage.input) is distinct from 'object' then
    invalid_field := 'body';
  elsif record_shortage.input -> 'source' is distinct from '"trip"'::jsonb then
    invalid_field := 'source';
  elsif jsonb_typeof(record_shortage.input -> 'refId') is distinct from 'string' or not app.is_uuid(record_shortage.input ->> 'refId') then
    invalid_field := 'refId';
  elsif not app.is_json_number(record_shortage.input -> 'cash', 0, 2147483647, true) then
    invalid_field := 'cash';
  elsif not app.is_json_number(record_shortage.input -> 'containers', 0, 9007199254740991, true) then
    invalid_field := 'containers';
  end if;

  if invalid_field is not null then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', invalid_field));
  end if;

  trip_id := (record_shortage.input ->> 'refId')::uuid;
  shortage_cash := (record_shortage.input ->> 'cash')::numeric::integer;
  shortage_containers := (record_shortage.input ->> 'containers')::numeric::integer;

  if shortage_cash = 0 and shortage_containers = 0 then
    perform app.raise_error(422, 'validation', 'A shortage needs cash or containers.', jsonb_build_object('field', 'cash'));
  end if;

  select t.rider_id, t.status into trip_rider_id, trip_status
  from public.trips t
  where t.id = trip_id
  for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Trip not found.', jsonb_build_object('field', 'refId'));
  end if;

  if trip_status not in ('returned', 'reconciled') then
    perform app.violation('trip.not_returned', 'A shortage can only be recorded on a received trip.', jsonb_build_object('status', trip_status));
  end if;

  select s.id into existing_id
  from public.shortages s
  where s.source = 'trip' and s.ref_id = trip_id and s.dismissed_at is null
  order by s.created_at, s.id
  limit 1;

  if existing_id is not null then
    perform app.raise_error(409, 'conflict', 'A shortage is already recorded for this trip.', jsonb_build_object('shortageId', existing_id));
  end if;

  insert into public.shortages (id, employee_id, source, ref_id, cash, containers)
  values (shortage_id, trip_rider_id, 'trip', trip_id, shortage_cash, shortage_containers);

  select app.to_shortage(v) into shortage
  from app.shortage_v v
  where v.id = shortage_id;

  return shortage;
end;
$$;

create function app.create_shortage(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform app.require_role('cashier', 'owner');

  return app.record_shortage(body);
end;
$$;

create function api.create_shortage(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_shortage(body)
$$;

revoke all on app.shortage_v from public, anon, authenticated;

revoke execute on function
  app.shortage_status(uuid, timestamptz),
  app.to_shortage(app.shortage_v),
  app.deductible_shortages(uuid, uuid),
  app.record_shortage(jsonb)
from public, anon, authenticated;

revoke execute on function
  app.create_shortage(jsonb),
  api.create_shortage(jsonb)
from public, anon;

grant execute on function
  app.create_shortage(jsonb),
  api.create_shortage(jsonb)
to authenticated;

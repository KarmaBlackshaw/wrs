create function app.container_holdings(as_of timestamptz default null)
returns table (location_kind public.container_location, location_id uuid, container_type text, "full" integer, empty integer)
language sql
stable
set search_path = ''
as $$
  select
    m.location_kind,
    m.location_id,
    m.container_type,
    sum(case when m.is_full then m.qty else 0 end)::integer,
    sum(case when m.is_full then 0 else m.qty end)::integer
  from (
    select
      cm.to_location as location_kind,
      case cm.to_location when 'rider' then cm.rider_id when 'customer' then cm.customer_id end as location_id,
      cm.container_type::text as container_type,
      cm."full" as is_full,
      cm.qty
    from public.container_movements cm
    where container_holdings.as_of is null or cm.created_at <= container_holdings.as_of
    union all
    select
      cm.from_location,
      case cm.from_location when 'rider' then cm.rider_id when 'customer' then cm.customer_id end,
      cm.container_type::text,
      case when cm.type = 'filled' then false else cm."full" end,
      -1 * cm.qty
    from public.container_movements cm
    where container_holdings.as_of is null or cm.created_at <= container_holdings.as_of
  ) m
  group by m.location_kind, m.location_id, m.container_type
$$;

create function app.station_holdings(as_of timestamptz default null)
returns table (container_type text, "full" integer, empty integer)
language sql
stable
set search_path = ''
as $$
  select t.code::text, coalesce(h."full", 0), coalesce(h.empty, 0)
  from public.container_types t
  left join app.container_holdings(station_holdings.as_of) h on h.container_type = t.code and h.location_kind = 'station'
  order by t.code
$$;

create function app.move(
  container_type text,
  qty integer,
  is_full boolean,
  from_kind public.container_location,
  from_id uuid,
  to_kind public.container_location,
  to_id uuid,
  type public.container_movement_type,
  ref_type text,
  ref_id uuid,
  reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  movement_id uuid := gen_random_uuid();
begin
  insert into public.container_movements (
    id, type, container_type, qty, "full", from_location, to_location, rider_id, customer_id, reason, ref_type, ref_id, created_by
  ) values (
    movement_id,
    move.type,
    move.container_type,
    move.qty,
    move.is_full,
    move.from_kind,
    move.to_kind,
    case when move.from_kind = 'rider' then move.from_id when move.to_kind = 'rider' then move.to_id end,
    case when move.from_kind = 'customer' then move.from_id when move.to_kind = 'customer' then move.to_id end,
    move.reason,
    move.ref_type,
    move.ref_id,
    app.employee_id()
  );

  return movement_id;
end;
$$;

create function app.lock_container_type(code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.container_types t where t.code = lock_container_type.code for update;

  if not found then
    perform app.raise_error(
      422,
      'reference.not_found',
      format('Container type %s does not exist.', lock_container_type.code),
      jsonb_build_object('field', 'containerType')
    );
  end if;
end;
$$;

create function app.draw_full(
  container_type text,
  qty integer,
  to_kind public.container_location,
  to_id uuid,
  type public.container_movement_type,
  ref_type text,
  ref_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  station_full integer;
  station_empty integer;
begin
  perform app.lock_container_type(draw_full.container_type);

  select coalesce(sum(h."full"), 0), coalesce(sum(h.empty), 0) into station_full, station_empty
  from app.station_holdings() h
  where h.container_type = draw_full.container_type;

  if draw_full.qty > station_full + station_empty then
    perform app.raise_error(
      422,
      'container.station_short',
      format('Station holds only %s %s container(s).', station_full + station_empty, draw_full.container_type),
      jsonb_build_object('containerType', draw_full.container_type, 'available', station_full + station_empty)
    );
  end if;

  if draw_full.qty > station_full then
    perform app.move(draw_full.container_type, draw_full.qty - station_full, true, 'station', null, 'station', null, 'filled', draw_full.ref_type, draw_full.ref_id);
  end if;

  perform app.move(draw_full.container_type, draw_full.qty, true, 'station', null, draw_full.to_kind, draw_full.to_id, draw_full.type, draw_full.ref_type, draw_full.ref_id);
end;
$$;

create function app.record_deposit(
  customer_id uuid,
  kind public.deposit_entry_kind,
  method public.payment_method,
  trip_id uuid,
  drawer_session_id uuid,
  ref_type text,
  ref_id uuid,
  lines jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
begin
  insert into public.deposit_entries (
    id, customer_id, container_type, qty, amount, kind, method, trip_id, drawer_session_id, ref_type, ref_id, created_by
  )
  select
    gen_random_uuid(),
    record_deposit.customer_id,
    line."containerType",
    line.qty,
    line.amount,
    record_deposit.kind,
    record_deposit.method,
    record_deposit.trip_id,
    record_deposit.drawer_session_id,
    record_deposit.ref_type,
    record_deposit.ref_id,
    actor_id
  from jsonb_to_recordset(record_deposit.lines) as line ("containerType" text, qty integer, amount integer);
end;
$$;

revoke execute on function app.container_holdings(timestamptz) from public, anon, authenticated;
revoke execute on function app.station_holdings(timestamptz) from public, anon, authenticated;
revoke execute on function app.move(text, integer, boolean, public.container_location, uuid, public.container_location, uuid, public.container_movement_type, text, uuid, text) from public, anon, authenticated;
revoke execute on function app.lock_container_type(text) from public, anon, authenticated;
revoke execute on function app.draw_full(text, integer, public.container_location, uuid, public.container_movement_type, text, uuid) from public, anon, authenticated;
revoke execute on function app.record_deposit(uuid, public.deposit_entry_kind, public.payment_method, uuid, uuid, text, uuid, jsonb) from public, anon, authenticated;

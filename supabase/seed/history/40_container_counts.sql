create or replace function seed.hook_container_counts_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  customer_id uuid;
  held_round integer;
  station_empty integer;
  holding record;
  counts jsonb := '[]'::jsonb;
begin
  if seed.rand(4) < 0.15 then
    customer_id := seed.pick(4, array(select c.id from public.customers c where seed.in_scope(c.id) order by c.id));

    if customer_id is not null then
      perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '14:00'));
      held_round := coalesce((app.get_customer(customer_id) -> 'heldByType' ->> 'round')::integer, 0);

      if held_round >= 2 then
        perform app.return_containers(jsonb_build_object(
          'customerId', customer_id,
          'lines', jsonb_build_array(jsonb_build_object('containerType', 'round', 'qty', 1))
        ));
      end if;
    end if;
  end if;

  if seed.rand(4) < 0.06 then
    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_day, '12:00'));

    select h.empty into station_empty
    from app.station_holdings() h
    where h.container_type = 'round';

    if station_empty > 0 then
      perform app.create_movement(jsonb_build_object(
        'type', 'damaged',
        'containerType', 'round',
        'qty', 1,
        'full', false,
        'reason', 'Cracked during washing'
      ));
    end if;
  end if;

  if p_is_today then
    return;
  end if;

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '18:30'));

  for holding in
    select h.container_type, h."full", h.empty
    from app.station_holdings() h
    order by h.container_type
  loop
    counts := counts || jsonb_build_array(jsonb_build_object(
      'containerType', holding.container_type,
      'full', holding."full",
      'empty', greatest(0, holding.empty - case when seed.rand(4) < 0.1 then 1 else 0 end)
    ));
  end loop;

  perform app.submit_counts(jsonb_build_object('counts', counts));
end;
$$;

revoke all on function seed.hook_container_counts_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(4, 'container_counts', 'seed.hook_container_counts_day(date, boolean, uuid)');

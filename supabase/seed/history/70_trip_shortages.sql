create or replace function seed.hook_trip_shortages_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  trip_ids uuid[];
  trip_id uuid;
  shortage_cash integer;
begin
  if not p_is_today and seed.rand(9) >= 0.12 then
    return;
  end if;

  trip_ids := array(
    select t.id
    from public.trips t
    where t.status in ('returned', 'reconciled')
      and seed.in_scope(t.rider_id)
      and t.loaded_at >= app.manila_day_start(p_day)
      and t.loaded_at < app.manila_day_start(p_day + 1)
    order by t.loaded_at, t.id
  );

  trip_id := trip_ids[seed.between(9, 0, cardinality(trip_ids) - 1) + 1];

  if trip_id is null then
    return;
  end if;

  shortage_cash := seed.pick(9, array[0, 2000, 3500, 5000]);

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '17:20'));
  perform app.record_shortage(jsonb_build_object(
    'source', 'trip',
    'refId', trip_id,
    'cash', shortage_cash,
    'containers', case
      when shortage_cash = 0 then 1
      when seed.rand(9) < 0.3 then 1
      else 0
    end
  ));
end;
$$;

revoke all on function seed.hook_trip_shortages_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(9, 'trip_shortages', 'seed.hook_trip_shortages_day(date, boolean, uuid)');

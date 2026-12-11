create or replace function seed.hook_meter_water_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  meter_start constant integer := 100000;
  liters_per_day constant integer := 1000;
  out_of_range_day constant integer := 38;
  out_of_range_tds constant integer := 14;
  day_index int := coalesce(array_position(seed.window(), p_day), 0) - 1;
  reading_time text;
  tds integer;
begin
  foreach reading_time in array array['08:30', '15:30'] loop
    tds := case
      when (day_index = out_of_range_day and reading_time = '08:30') or (p_is_today and reading_time = '15:30') then out_of_range_tds
      else seed.between(5, 2, 8)
    end;

    perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, reading_time));
    perform app.create_water_reading(jsonb_build_object('tds', tds, 'ph', seed.between(5, 65, 75)::numeric / 10));
  end loop;

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '18:00'));
  perform app.log_meter_reading(meter_start + liters_per_day * (day_index + 1));
end;
$$;

revoke all on function seed.hook_meter_water_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(5, 'meter_water', 'seed.hook_meter_water_day(date, boolean, uuid)');

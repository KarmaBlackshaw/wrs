create or replace function seed.hook_maintenance_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  day_index int := coalesce(array_position(seed.window(), p_day), 0) - 1;
  replaced_ids uuid[];
  replaced_id uuid;
begin
  replaced_ids := case day_index
    when 0 then array[seed.id(5, 6)]
    when 1 then array[seed.id(5, 5)]
    when 2 then array[seed.id(5, 3)]
    when 3 then array[seed.id(5, 4)]
    when 15 then array[seed.id(5, 3)]
    when 28 then array[seed.id(5, 3)]
    else array[]::uuid[]
  end;

  foreach replaced_id in array replaced_ids loop
    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_day, '18:30'));
    perform app.log_replacement(replaced_id, app.now(), coalesce(app.latest_meter_reading(), 0));
  end loop;
end;
$$;

revoke all on function seed.hook_maintenance_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(6, 'maintenance', 'seed.hook_maintenance_day(date, boolean, uuid)');

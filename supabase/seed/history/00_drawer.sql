create or replace function seed.hook_drawer_open(p_day date, p_is_today boolean)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  session jsonb;
begin
  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '07:00'));
  session := app.open_drawer(jsonb_build_object('openingCash', 200000));

  return (session ->> 'id')::uuid;
end;
$$;

create or replace function seed.hook_drawer_close(p_day date, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  expected bigint;
  shortfall integer := 0;
begin
  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '19:00'));
  expected := (app.drawer_breakdown(p_session_id) ->> 'expected')::bigint;

  if seed.rand(0) < 0.15 then
    shortfall := seed.between(0, 1, 10) * 1000;
  end if;

  perform app.close_drawer(jsonb_build_object('countedCash', greatest(0, expected - shortfall)));
end;
$$;

revoke all on function seed.hook_drawer_open(date, boolean), seed.hook_drawer_close(date, uuid) from public, anon, authenticated;

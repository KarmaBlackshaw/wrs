create function pg_temp.as_employee(p_id uuid, p_role text default null)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config(
    'request.headers',
    case
      when p_role is null then '{}'
      else jsonb_build_object('x-workspace', case when p_role in ('washer', 'helper') then 'staff' else p_role end)::text
    end,
    true
  );
  set local role authenticated;
end;
$$;

create function pg_temp.as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('request.headers', '{}', true);
  set local role anon;
end;
$$;

create function pg_temp.as_postgres()
returns void
language plpgsql
as $$
begin
  set local role postgres;
  set local search_path = "$user", public, extensions;
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('request.headers', '{}', true);
end;
$$;

grant execute on function pg_temp.as_employee(uuid, text), pg_temp.as_anon(), pg_temp.as_postgres() to anon, authenticated;

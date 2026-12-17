drop function if exists seed.register_hook(int, text, regprocedure, regprocedure);

create or replace function seed.register_hook(idx int, name text, day_fn text, after_fn text default null)
returns void
language sql
set search_path = ''
as $$
  insert into seed.hooks (idx, name, day_fn, after_fn)
  values (
    register_hook.idx,
    register_hook.name,
    case when register_hook.day_fn is null then null else register_hook.day_fn::regprocedure::text end,
    case when register_hook.after_fn is null then null else register_hook.after_fn::regprocedure::text end
  )
  on conflict (idx) do update set name = excluded.name, day_fn = excluded.day_fn, after_fn = excluded.after_fn
$$;

revoke all on function seed.register_hook(int, text, text, text) from public, anon, authenticated;

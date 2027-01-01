create table auth.sessions (
  id uuid primary key,
  user_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz,
  updated_at timestamptz
);

alter table auth.identities add column email text generated always as (lower(identity_data ->> 'email')) stored;

grant select, insert, update, delete on storage.objects, storage.buckets to anon, authenticated;
grant execute on all functions in schema extensions to anon, authenticated;
alter default privileges in schema extensions grant execute on functions to anon, authenticated;

do $$
declare
  locked regclass;
begin
  for locked in select t.tgrelid::regclass from pg_trigger t where t.tgname = 'zz_parity_locks' loop
    execute format('alter table %s disable trigger zz_parity_locks', locked);
  end loop;
end;
$$;

create function parity.trigger_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from pg_trigger where not tgisinternal
$$;

create function parity.send(kind text, payload jsonb) returns void
language plpgsql stable set search_path = '' as $$
begin
  raise notice using message = 'PARITY ' || (jsonb_build_object('kind', send.kind) || send.payload)::text;
end;
$$;

-- Stable, so that it reads the rows the called function sees: a stable function does not see what its caller's statement wrote.
create function parity.start_call(fn text, args jsonb, depth int) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare
  changes jsonb := parity.net_changes();
  state_hash text := md5(changes::text);
begin
  if state_hash is distinct from current_setting('parity.sent_state', true) then
    perform parity.send('state', jsonb_build_object('hash', state_hash, 'changes', changes));
    perform set_config('parity.sent_state', state_hash, false);
  end if;

  perform parity.send('start', jsonb_build_object(
    'fn', start_call.fn,
    'args', start_call.args,
    'claims', jsonb_strip_nulls(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb),
    'headers', jsonb_strip_nulls(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb),
    'now', app.now(),
    'transactionTime', now(),
    'mode', coalesce(current_setting('wrs.mode', true), ''),
    'sequences', (select coalesce(jsonb_object_agg(s.sequencename, s.last_value), '{}') from pg_sequences s where s.schemaname = 'public'),
    'triggerCount', parity.trigger_count(),
    'hasOrphanLogin', exists (select 1 from auth.users u where not exists (select 1 from public.employees e where e.id = u.id)),
    'depth', start_call.depth,
    'stateHash', state_hash
  ));

  return parity.mark();
end;
$$;

create function parity.end_call(mark bigint, result jsonb) returns void
language sql volatile security definer set search_path = '' as $$
  select parity.send('end', jsonb_build_object(
    'outcome', jsonb_build_object('kind', 'ok', 'result', end_call.result),
    'changes', parity.net_changes(end_call.mark)
  ))
$$;

create function parity.fail_call(sqlstate_code text, message text, detail text, constraint_name text) returns void
language sql stable set search_path = '' as $$
  select parity.send('end', jsonb_build_object(
    'outcome', jsonb_build_object('kind', 'error', 'error', jsonb_strip_nulls(jsonb_build_object(
      'sqlstate', fail_call.sqlstate_code,
      'message', fail_call.message,
      'detail', nullif(fail_call.detail, ''),
      'constraint', nullif(fail_call.constraint_name, '')
    ))),
    'changes', '[]'::jsonb
  ))
$$;

create schema parity_orig;
grant usage on schema parity_orig to public;

do $$
declare
  target record;
begin
  for target in
    select
      p.proname as name,
      p.oid::regprocedure as signature,
      pg_get_function_arguments(p.oid) as parameters,
      pg_get_function_result(p.oid) as result_type,
      case p.provolatile when 'i' then 'immutable' when 's' then 'stable' else 'volatile' end as volatility,
      arguments.recorded,
      arguments.passed
    from pg_proc p
    cross join lateral (
      select
        coalesce(string_agg(format('%L, to_jsonb(%I.%I)', a.name, p.proname, a.name), ', ' order by a.position), '') as recorded,
        coalesce(string_agg(format('%I => %I.%I', a.name, p.proname, a.name), ', ' order by a.position), '') as passed
      from unnest(p.proargnames) with ordinality a (name, position)
    ) arguments
    where p.pronamespace = 'api'::regnamespace
  loop
    execute format('alter function %s set schema parity_orig', target.signature);

    execute format(
      $create$
        create function api.%1$I(%2$s) returns %3$s
        language plpgsql %4$s as $wrapper$
        declare
          depth int := coalesce(nullif(current_setting('parity.depth', true), ''), '0')::int;
          mark bigint := parity.start_call(%1$L, jsonb_build_object(%5$s), depth);
          result %6$s;
          sqlstate_code text;
          error_message text;
          error_detail text;
          error_constraint text;
        begin
          begin
            perform set_config('parity.depth', (depth + 1)::text, true);
            %7$s parity_orig.%1$I(%8$s);
            perform set_config('parity.depth', depth::text, true);
          exception when others then
            get stacked diagnostics
              sqlstate_code = returned_sqlstate,
              error_message = message_text,
              error_detail = pg_exception_detail,
              error_constraint = constraint_name;

            perform parity.fail_call(sqlstate_code, error_message, error_detail, error_constraint);

            raise;
          end;

          perform parity.end_call(mark, to_jsonb(result));

          %9$s;
        end;
        $wrapper$
      $create$,
      target.name,
      target.parameters,
      target.result_type,
      target.volatility,
      target.recorded,
      case target.result_type when 'void' then 'jsonb' else target.result_type end,
      case target.result_type when 'void' then 'perform' else 'result :=' end,
      target.passed,
      case target.result_type when 'void' then 'return' else 'return result' end
    );
  end loop;
end;
$$;

grant execute on all functions in schema parity, parity_orig to public;
grant execute on all functions in schema api to anon, authenticated;

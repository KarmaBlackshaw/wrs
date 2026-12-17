alter table public.sync_conflicts add column message varchar(255);

create or replace view app.sync_conflict_v
with (security_invoker = true)
as
select
  s.id as conflict_id,
  s.op_kind,
  s.codes,
  app.full_name(e.first_name, e.last_name) as rider_name,
  s.payload ->> 'occurredAt' as occurred_at,
  concat_ws(
    ' · ',
    coalesce(
      (select app.full_name(c.first_name, c.last_name) from public.customers c where c.id = k.customer_id),
      nullif(concat_ws(' ', s.payload #>> '{payload,firstName}', s.payload #>> '{payload,lastName}'), '')
    ),
    case s.op_kind
      when 'delivery.create' then (
        select string_agg(l.qty || '× ' || p.name, ', ' order by p.name collate "und-x-icu", l.product_id)
        from public.delivery_lines l
        join public.products p on p.id = l.product_id
        where l.delivery_id = s.ref_id
      )
      when 'payment.create' then 'payment'
      when 'customer.create' then s.payload #>> '{payload,phone}'
      when 'customer.release' then 'release'
      when 'waiver_request.create' then 'deposit waiver'
      when 'trip.end' then 'trip end'
      when 'rpc.call' then concat_ws(
        ': ',
        upper(left(replace(s.payload #>> '{payload,fn}', '_', ' '), 1)) || substr(replace(s.payload #>> '{payload,fn}', '_', ' '), 2),
        s.message
      )
    end
  ) as summary,
  s.ref_type,
  s.ref_id,
  s.status,
  app.full_name(dc.first_name, dc.last_name) as decided_by_name,
  s.decided_at,
  s.decision_reason
from public.sync_conflicts s
join public.employees e on e.id = s.employee_id
left join public.employees dc on dc.id = s.decided_by
cross join lateral (
  select coalesce(
    (select d.customer_id from public.deliveries d where s.ref_type = 'delivery' and d.id = s.ref_id),
    (select y.customer_id from public.payments y where s.ref_type = 'payment' and y.id = s.ref_id),
    case when s.ref_type = 'customer' then s.ref_id end,
    app.resolve_customer_id(
      case when app.is_uuid(s.payload #>> '{payload,customerId}') then (s.payload #>> '{payload,customerId}')::uuid end
    )
  ) as customer_id
) k;

create function app.offline_api_functions()
returns table (name text, oid oid, is_write boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.proname::text, p.oid, p.provolatile = 'v' and p.proname !~ '^(get|list|quote|preview)_'
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'api'
    and p.proname <> 'push_ops'
    and has_function_privilege('authenticated', p.oid, 'EXECUTE')
$$;

create function app.get_offline_functions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role(variadic enum_range(null::public.role));

  return (
    select jsonb_build_object(
      'reads', coalesce(jsonb_agg(distinct f.name) filter (where not f.is_write), '[]'::jsonb),
      'writes', coalesce(jsonb_agg(distinct f.name) filter (where f.is_write), '[]'::jsonb)
    )
    from app.offline_api_functions() f
  );
end;
$$;

create function app.call_api(fn text, args jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target record;
  arg_list text;
begin
  select p.oid, p.proargnames[1:p.pronargs] as arg_names, p.proargtypes::oid[] as arg_types into target
  from app.offline_api_functions() f
  join pg_catalog.pg_proc p on p.oid = f.oid
  where f.name = call_api.fn
    and f.is_write
    and not exists (
      select 1 from jsonb_object_keys(call_api.args) as k (key)
      where not k.key = any (coalesce(p.proargnames[1:p.pronargs], '{}'))
    )
    and not exists (
      select 1 from generate_series(1, p.pronargs - p.pronargdefaults) as i (n)
      where not call_api.args ? p.proargnames[i.n]
    )
  limit 1;

  if target.oid is null then
    perform app.raise_error(400, 'validation', 'This change can''t be synced.', jsonb_build_object('field', 'fn'));
  end if;

  select string_agg(
    format(
      '%I => %s',
      a.name,
      case
        when a.type = 'jsonb'::regtype then format('$1 -> %L', a.name)
        when t.typcategory = 'A' then format(
          'case when jsonb_typeof($1 -> %1$L) = ''array'' then array(select jsonb_array_elements_text($1 -> %1$L))::%2$s end',
          a.name,
          format_type(a.type, null)
        )
        else format('($1 ->> %L)::%s', a.name, format_type(a.type, null))
      end
    ),
    ', '
    order by a.n
  ) into arg_list
  from unnest(target.arg_names, target.arg_types) with ordinality as a (name, type, n)
  join pg_catalog.pg_type t on t.oid = a.type
  where call_api.args ? a.name;

  execute format('select api.%I(%s)', call_api.fn, coalesce(arg_list, '')) using call_api.args;
end;
$$;

create function app.apply_rpc_op(op jsonb, server_now timestamptz)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  op_id uuid := (op ->> 'opId')::uuid;
  payload jsonb := op -> 'payload';
  prior_now text := coalesce(current_setting('wrs.now', true), '');
  prior_headers text := coalesce(current_setting('request.headers', true), '');
  error_state text;
  error_constraint text;
  error_message text;
  hard_code text;
  hard_message text;
  conflict_id uuid;
  result jsonb;
begin
  perform set_config('wrs.now', app.iso(least((op ->> 'occurredAt')::timestamptz, server_now)), true);

  if jsonb_typeof(payload -> 'role') = 'string' then
    perform set_config(
      'request.headers',
      (coalesce(nullif(prior_headers, '')::jsonb, '{}'::jsonb) || jsonb_build_object('x-active-role', payload ->> 'role'))::text,
      true
    );
  end if;

  begin
    perform app.claim_op(op, 'applied');
    perform app.call_api(payload ->> 'fn', payload -> 'args');

    result := jsonb_build_object('opId', op ->> 'opId', 'status', 'applied');
  exception
    when others then
      get stacked diagnostics
        error_state = returned_sqlstate,
        error_constraint = constraint_name,
        error_message = message_text;

      if error_state = '23505' and error_constraint = 'client_ops_pkey' then
        result := app.stored_outcome(op_id);
      elsif error_state = 'PGRST' then
        hard_code := error_message::jsonb ->> 'code';
        hard_message := error_message::jsonb ->> 'message';
      elsif error_state = '23503' then
        hard_code := 'reference.not_found';
        hard_message := 'A referenced record does not exist.';
      elsif error_state = '23505' then
        hard_code := 'conflict';
        hard_message := 'This record already exists.';
      else
        raise;
      end if;
  end;

  if hard_code is not null then
    begin
      perform app.claim_op(op, 'conflict');

      conflict_id := gen_random_uuid();

      insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload, message)
      values (conflict_id, op_id, app.employee_id(), 'rpc.call', jsonb_build_array(hard_code), op, left(hard_message, 255));

      result := jsonb_build_object(
        'opId', op ->> 'opId',
        'status', 'conflict',
        'conflictId', conflict_id,
        'codes', jsonb_build_array(hard_code),
        'message', left(hard_message, 255)
      );
    exception
      when unique_violation then
        get stacked diagnostics error_constraint = constraint_name;

        if error_constraint is distinct from 'client_ops_pkey' then
          raise;
        end if;

        result := app.stored_outcome(op_id);
    end;
  end if;

  perform set_config('wrs.now', prior_now, true);
  perform set_config('request.headers', prior_headers, true);

  return result;
end;
$$;

create or replace function app.stored_outcome(op_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object('opId', o.id, 'status', o.status, 'conflictId', s.id, 'codes', s.codes, 'message', s.message))
  from public.client_ops o
  left join public.sync_conflicts s on s.client_op_id = o.id
  where o.id = stored_outcome.op_id
  limit 1
$$;

create or replace function app.push_ops(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  op jsonb;
  results jsonb := '[]'::jsonb;
begin
  perform app.require_role(variadic enum_range(null::public.role));

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'ops') is distinct from 'array' or jsonb_array_length(body -> 'ops') > 50 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'ops'));
  end if;

  for op in select e.value from jsonb_array_elements(body -> 'ops') with ordinality as e (value, n) order by e.n loop
    if jsonb_typeof(op) is distinct from 'object' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'ops'));
    end if;

    perform app.require_uuid(op -> 'opId', 'opId');

    if jsonb_typeof(op -> 'kind') is distinct from 'string'
      or not (op ->> 'kind') = any (array['customer.create', 'customer.release', 'delivery.create', 'payment.create', 'waiver_request.create', 'trip.end', 'rpc.call']) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'kind'));
    end if;

    if jsonb_typeof(op -> 'occurredAt') is distinct from 'string' or not app.is_iso_datetime(op ->> 'occurredAt') then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'occurredAt'));
    end if;

    if jsonb_typeof(op -> 'payload') is distinct from 'object' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'payload'));
    end if;

    if op ->> 'kind' = 'rpc.call'
      and (jsonb_typeof(op #> '{payload,fn}') is distinct from 'string' or jsonb_typeof(op #> '{payload,args}') is distinct from 'object') then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'payload'));
    end if;
  end loop;

  if exists (select 1 from jsonb_array_elements(body -> 'ops') as e (value) where e.value ->> 'kind' <> 'rpc.call') then
    perform app.require_role('rider');
  end if;

  for op in select e.value from jsonb_array_elements(body -> 'ops') with ordinality as e (value, n) order by e.n loop
    results := results || jsonb_build_array(
      case when op ->> 'kind' = 'rpc.call' then app.apply_rpc_op(op, now()) else app.apply_op(op, now()) end
    );
  end loop;

  return jsonb_build_object('results', results);
end;
$$;

create function api.get_offline_functions()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_offline_functions()
$$;

revoke execute on function
  app.offline_api_functions(),
  app.call_api(text, jsonb),
  app.apply_rpc_op(jsonb, timestamptz)
from public, anon, authenticated;

revoke execute on function app.get_offline_functions(), api.get_offline_functions() from public, anon;

grant execute on function app.get_offline_functions(), api.get_offline_functions() to authenticated;

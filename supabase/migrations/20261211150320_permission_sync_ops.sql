create or replace function app.get_offline_functions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_workspace();

  return (
    select jsonb_build_object(
      'reads', coalesce(jsonb_agg(distinct f.name) filter (where not f.is_write), '[]'::jsonb),
      'writes', coalesce(jsonb_agg(distinct f.name) filter (where f.is_write), '[]'::jsonb)
    )
    from app.offline_api_functions() f
  );
end;
$$;

create or replace function app.apply_rpc_op(op jsonb, server_now timestamptz)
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

  if jsonb_typeof(payload -> 'workspace') = 'string' then
    perform set_config(
      'request.headers',
      (coalesce(nullif(prior_headers, '')::jsonb, '{}'::jsonb) || jsonb_build_object('x-workspace', payload ->> 'workspace'))::text,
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
  perform app.require_workspace();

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
    perform app.require_permission('trips.drive');
  end if;

  for op in select e.value from jsonb_array_elements(body -> 'ops') with ordinality as e (value, n) order by e.n loop
    results := results || jsonb_build_array(
      case when op ->> 'kind' = 'rpc.call' then app.apply_rpc_op(op, now()) else app.apply_op(op, now()) end
    );
  end loop;

  return jsonb_build_object('results', results);
end;
$$;

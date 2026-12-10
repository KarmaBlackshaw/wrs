create extension if not exists unaccent with schema extensions;

create function app.iso(ts timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create function app.camel_keys("row" jsonb)
returns jsonb
language sql
immutable
strict
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(
      (
        select string_agg(case when part.ordinality = 1 then part.piece else upper(left(part.piece, 1)) || substr(part.piece, 2) end, '' order by part.ordinality)
        from regexp_split_to_table(entry.key, '_(?=[a-z])') with ordinality as part (piece, ordinality)
      ),
      entry.value
    ),
    '{}'::jsonb
  )
  from jsonb_each($1) as entry
$$;

create function app.raise_error(status integer, code text, message text, details jsonb default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise sqlstate 'PGRST' using
    message = json_build_object('code', code, 'message', message, 'details', details::text, 'hint', null)::text,
    detail = json_build_object('status', status)::text;
end;
$$;

create function app.violation_status(code text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case code
    when 'trip.open_exists' then 409
    when 'trip.not_open' then 409
    when 'trip.not_returning' then 409
    when 'trip.not_returned' then 409
    when 'delivery.duplicate' then 409
    when 'drawer.open_exists' then 409
    when 'drawer.not_open' then 409
    when 'customer.duplicate_phone' then 409
    when 'customer.duplicate_name' then 409
    when 'customer.release_not_due' then 409
    when 'payroll.overlap' then 409
    when 'payroll.finalized' then 409
    when 'shortage.not_in_run' then 409
    when 'shortage.already_deducted' then 409
    when 'void.already_voided' then 409
    when 'approval.not_pending' then 409
    when 'expense.session_closed' then 409
    when 'credit.not_enabled' then 422
    when 'credit.over_limit' then 422
    when 'deposit.required' then 422
    when 'trip.over_remaining' then 422
    when 'product.not_deliverable' then 422
    when 'payment.over_balance' then 422
    when 'price.changed' then 422
    when 'meter.below_last' then 422
    when 'loan.over_max' then 422
    when 'loan.authorization_required' then 422
    when 'customer.interval_required' then 422
    when 'setting.not_set' then 422
    when 'file.type_not_allowed' then 422
    when 'file.too_large' then 422
    when 'reference.not_found' then 422
    else 500
  end
$$;

create function app.violation(code text, message text, details jsonb default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('wrs.mode', true) = 'record' then
    perform set_config(
      'wrs.violations',
      (
        coalesce(nullif(current_setting('wrs.violations', true), '')::jsonb, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object('code', code, 'message', message, 'details', details))
      )::text,
      true
    );

    return;
  end if;

  perform app.raise_error(app.violation_status(code), code, message, details);
end;
$$;

create function app.page_bounds(query jsonb, out page integer, out page_size integer, out skip integer)
language plpgsql
stable
set search_path = ''
as $$
declare
  page_text text := coalesce(nullif(query ->> 'page', ''), '1');
  page_size_text text := coalesce(nullif(query ->> 'pageSize', ''), '25');
  page_value numeric;
  page_size_value numeric;
begin
  if pg_input_is_valid(page_text, 'numeric') then
    page_value := page_text::numeric;
  end if;

  if pg_input_is_valid(page_size_text, 'numeric') then
    page_size_value := page_size_text::numeric;
  end if;

  if page_value is null or not (page_value >= 1 and page_value <= 2147483647 and page_value = trunc(page_value)) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'page'));
  end if;

  if page_size_value is null or not (page_size_value >= 1 and page_size_value <= 100 and page_size_value = trunc(page_size_value)) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'pageSize'));
  end if;

  page := page_value;
  page_size := page_size_value;
  skip := (page - 1) * page_size;
end;
$$;

create function app.page_json(items jsonb, total bigint, page integer, page_size integer)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('items', coalesce(items, '[]'::jsonb), 'total', total, 'page', page, 'pageSize', page_size)
$$;

create function app.matches(haystack text, q text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select q is null
    or q = ''
    or extensions.unaccent('extensions.unaccent'::regdictionary, lower(haystack))
      like '%' || replace(replace(replace(extensions.unaccent('extensions.unaccent'::regdictionary, lower(q)), '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;

create function app.full_name(first_name text, last_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select first_name || ' ' || last_name
$$;

create function app.js_round(x numeric)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select floor(x + 0.5)::bigint
$$;

revoke execute on function app.iso(timestamptz) from public, anon, authenticated;
revoke execute on function app.camel_keys(jsonb) from public, anon, authenticated;
revoke execute on function app.raise_error(integer, text, text, jsonb) from public, anon, authenticated;
revoke execute on function app.violation_status(text) from public, anon, authenticated;
revoke execute on function app.violation(text, text, jsonb) from public, anon, authenticated;
revoke execute on function app.page_bounds(jsonb) from public, anon, authenticated;
revoke execute on function app.page_json(jsonb, bigint, integer, integer) from public, anon, authenticated;
revoke execute on function app.matches(text, text) from public, anon, authenticated;
revoke execute on function app.full_name(text, text) from public, anon, authenticated;
revoke execute on function app.js_round(numeric) from public, anon, authenticated;

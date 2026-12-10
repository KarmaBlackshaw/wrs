create function app.label(domain text, value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case domain
    when 'stock_status' then case value
      when 'ok' then 'OK'
      when 'soon' then 'Reorder soon'
      when 'reorder' then 'Reorder now'
      else value
    end
    when 'container_type' then case value
      when 'round' then 'Round'
      when 'slim' then 'Slim'
      else value
    end
    when 'aging' then case value
      when 'current' then 'Current'
      when '7' then '7 days'
      when '15' then '15 days'
      when '30+' then '30+ days'
      else value
    end
    when 'expense_source' then case value
      when 'drawer' then 'Drawer'
      when 'owner' then 'Owner'
      else value
    end
    when 'loan_status' then case value
      when 'requested' then 'Requested'
      when 'approved' then 'Approved'
      when 'released' then 'Released'
      when 'paid' then 'Paid'
      when 'rejected' then 'Rejected'
      else value
    end
    when 'loan_type' then case value
      when 'advance' then 'Advance'
      when 'loan' then 'Loan'
      else value
    end
    when 'maintenance_status' then case value
      when 'ok' then 'OK'
      when 'due' then 'Due soon'
      when 'overdue' then 'Overdue'
      else value
    end
    when 'payment' then case value
      when 'cash' then 'Cash'
      when 'e_wallet' then 'E-wallet'
      when 'credit' then 'Credit'
      else value
    end
    when 'sale_source' then case value
      when 'walk_in' then 'Walk-in'
      when 'delivery' then 'Delivery'
      else value
    end
    when 'shortage_source' then case value
      when 'trip' then 'Trip'
      when 'drawer' then 'Drawer'
      else value
    end
    when 'trip_status' then case value
      when 'open' then 'Open'
      when 'returning' then 'Returning'
      when 'returned' then 'Returned'
      when 'reconciled' then 'Reconciled'
      else value
    end
    else value
  end
$$;

create function app.report_range(
  query jsonb default '{}',
  out from_date date,
  out to_date date
)
language plpgsql
stable
set search_path = ''
as $$
declare
  q jsonb := coalesce(report_range.query, '{}'::jsonb);
  from_text text;
  to_text text;
begin
  if jsonb_typeof(q) <> 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'query'));
  end if;

  if q ? 'from' and jsonb_typeof(q -> 'from') not in ('null', 'string') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'from'));
  end if;

  if q ? 'to' and jsonb_typeof(q -> 'to') not in ('null', 'string') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'to'));
  end if;

  from_text := nullif(q ->> 'from', '');
  to_text := nullif(q ->> 'to', '');

  if from_text is not null and not app.is_iso_date(from_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'from'));
  end if;

  if to_text is not null and not app.is_iso_date(to_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'to'));
  end if;

  to_date := coalesce(to_text::date, app.manila_today());
  from_date := coalesce(from_text::date, to_date - 29);

  if to_date - from_date >= 92 then
    perform app.raise_error(400, 'validation', 'The date range can''t be longer than 92 days.', jsonb_build_object('field', 'from'));
  end if;
end;
$$;

create function app.csv_quote(val text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when val ~ E'[",\r\n]' then '"' || replace(val, '"', '""') || '"'
    else val
  end
$$;

create function app.to_csv(report_table jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  columns jsonb := coalesce(report_table -> 'columns', '[]'::jsonb);
  rows jsonb := coalesce(report_table -> 'rows', '[]'::jsonb);
  header_line text;
  row_elem jsonb;
  col_elem jsonb;
  cell jsonb;
  cell_type text;
  col_format text;
  str_val text;
  cell_text text;
  line_parts text[];
  result_text text;
begin
  select coalesce(string_agg(app.csv_quote(c.elem ->> 'label'), ',' order by c.ord), '')
  into header_line
  from jsonb_array_elements(columns) with ordinality as c (elem, ord);

  result_text := header_line || E'\r\n';

  for row_elem in select value from jsonb_array_elements(rows) loop
    line_parts := '{}'::text[];

    for col_elem in select value from jsonb_array_elements(columns) loop
      cell := row_elem -> (col_elem ->> 'key');
      cell_type := jsonb_typeof(cell);
      col_format := col_elem ->> 'format';

      if cell is null or cell_type = 'null' then
        cell_text := '';
      elsif cell_type = 'string' then
        str_val := cell #>> '{}';

        if col_format = 'datetime' and str_val ~ '^\d{4}-\d{2}-\d{2}' and pg_input_is_valid(str_val, 'timestamptz') then
          cell_text := to_char(str_val::timestamptz at time zone 'Asia/Manila', 'YYYY-MM-DD HH24:MI');
        elsif col_format = 'date' and str_val !~ '^\d{4}-\d{2}-\d{2}$' and str_val ~ '^\d{4}-\d{2}-\d{2}' and pg_input_is_valid(str_val, 'timestamptz') then
          cell_text := to_char(app.manila_date(str_val::timestamptz), 'YYYY-MM-DD');
        elsif str_val ~ E'^[=+@\t\r-]' then
          cell_text := '''' || str_val;
        else
          cell_text := str_val;
        end if;
      elsif cell_type = 'number' then
        if col_format = 'money' then
          cell_text := to_char(round((cell #>> '{}')::numeric / 100.0, 2), 'FM999999999999990.00');
        else
          cell_text := trim_scale((cell #>> '{}')::numeric)::text;
        end if;
      else
        cell_text := cell #>> '{}';
      end if;

      line_parts := array_append(line_parts, app.csv_quote(cell_text));
    end loop;

    result_text := result_text || array_to_string(line_parts, ',') || E'\r\n';
  end loop;

  return result_text;
end;
$$;

create function app.get_report(slug text, query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  range_query jsonb;
begin
  perform app.require_role('owner');

  if slug is null or slug not in (
    'rider-reconciliation',
    'shortages',
    'cashier-variance',
    'sales',
    'credit-aging',
    'containers-held',
    'container-count-variance',
    'stock-reorder',
    'maintenance-due',
    'water-quality',
    'expenses',
    'payroll-summary',
    'loan-balances',
    'monthly-profit'
  ) then
    perform app.raise_error(404, 'not_found', 'Report not found.', jsonb_build_object('slug', slug));
  end if;

  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
  range_query := jsonb_build_object('from', range_from::text, 'to', range_to::text);

  return case slug
    when 'rider-reconciliation' then app.report_rider_reconciliation(range_query)
    when 'shortages' then app.report_shortages(range_query)
    when 'cashier-variance' then app.report_cashier_variance(range_query)
    when 'sales' then app.report_sales(range_query)
    when 'credit-aging' then app.report_credit_aging(range_query)
    when 'containers-held' then app.report_containers_held(range_query)
    when 'container-count-variance' then app.report_container_count_variance(range_query)
    when 'stock-reorder' then app.report_stock_reorder(range_query)
    when 'maintenance-due' then app.report_maintenance_due(range_query)
    when 'water-quality' then app.report_water_quality(range_query)
    when 'expenses' then app.report_expenses(range_query)
    when 'payroll-summary' then app.report_payroll_summary(range_query)
    when 'loan-balances' then app.report_loan_balances(range_query)
    when 'monthly-profit' then app.report_monthly_profit(range_query)
  end;
end;
$$;

create function app.list_report_summaries(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  range_query jsonb;
begin
  perform app.require_role('owner');

  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
  range_query := jsonb_build_object('from', range_from::text, 'to', range_to::text);

  return jsonb_build_array(
    app.report_rider_reconciliation_summary(range_query),
    app.report_shortages_summary(range_query),
    app.report_cashier_variance_summary(range_query),
    app.report_sales_summary(range_query),
    app.report_credit_aging_summary(range_query),
    app.report_containers_held_summary(range_query),
    app.report_container_count_variance_summary(range_query),
    app.report_stock_reorder_summary(range_query),
    app.report_maintenance_due_summary(range_query),
    app.report_water_quality_summary(range_query),
    app.report_expenses_summary(range_query),
    app.report_payroll_summary_summary(range_query),
    app.report_loan_balances_summary(range_query),
    app.report_monthly_profit_summary(range_query)
  );
end;
$$;

create function app.report_csv(slug text, query jsonb default '{}')
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return app.to_csv(app.get_report(slug, query));
end;
$$;

create function api.list_report_summaries(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_report_summaries(query)
$$;

create function api.get_report(slug text, query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_report(slug, query)
$$;

create function api.report_csv(slug text, query jsonb default '{}')
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select app.report_csv(slug, query)
$$;

revoke execute on function app.label(text, text) from public, anon, authenticated;
revoke execute on function app.report_range(jsonb) from public, anon, authenticated;
revoke execute on function app.csv_quote(text) from public, anon, authenticated;
revoke execute on function app.to_csv(jsonb) from public, anon, authenticated;

revoke execute on function app.get_report(text, jsonb) from public, anon;
revoke execute on function app.list_report_summaries(jsonb) from public, anon;
revoke execute on function app.report_csv(text, jsonb) from public, anon;
grant execute on function app.get_report(text, jsonb) to authenticated;
grant execute on function app.list_report_summaries(jsonb) to authenticated;
grant execute on function app.report_csv(text, jsonb) to authenticated;

revoke execute on function api.list_report_summaries(jsonb) from public, anon;
revoke execute on function api.get_report(text, jsonb) from public, anon;
revoke execute on function api.report_csv(text, jsonb) from public, anon;
grant execute on function api.list_report_summaries(jsonb) to authenticated;
grant execute on function api.get_report(text, jsonb) to authenticated;
grant execute on function api.report_csv(text, jsonb) to authenticated;

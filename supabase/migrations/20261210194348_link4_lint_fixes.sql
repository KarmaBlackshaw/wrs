create or replace function app.leave_days(
  employee_id uuid,
  period_start date,
  period_end date,
  plans app.pay_plan_v[],
  out paid integer,
  out unpaid integer
)
language plpgsql
stable
set search_path = ''
as $$
declare
  year_start date;
  year_end date;
  range_from date;
  range_to date;
  allowance integer;
  through_period integer;
  in_period integer;
  covered integer;
begin
  paid := 0;
  unpaid := 0;

  for yr in extract(year from leave_days.period_start)::integer .. extract(year from leave_days.period_end)::integer loop
    year_start := make_date(yr, 1, 1);
    year_end := make_date(yr, 12, 31);
    range_from := greatest(leave_days.period_start, year_start);
    range_to := least(leave_days.period_end, year_end);
    allowance := ((app.pto_balance(leave_days.employee_id, yr)) ->> 'allowance')::integer;

    select
      coalesce(sum(app.working_days(greatest(a."from", year_start), least(a."to", range_to), leave_days.plans)), 0)::integer,
      coalesce(sum(app.working_days(greatest(a."from", range_from), least(a."to", range_to), leave_days.plans)), 0)::integer
    into through_period, in_period
    from public.absences a
    where a.employee_id = leave_days.employee_id
      and a."from" <= range_to
      and a."to" >= year_start;

    covered := least(in_period, greatest(0, allowance - (through_period - in_period)));
    paid := paid + covered;
    unpaid := unpaid + (in_period - covered);
  end loop;
end;
$$;

create or replace function app.to_csv(report_table jsonb)
returns text
language plpgsql
stable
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

create or replace function app.report_loan_balances(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  end_ts timestamptz;
  rows jsonb;
begin
  select r.to_date into range_to from app.report_range(query) r;
  end_ts := app.manila_day_start(range_to + 1);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'employee', b.employee_name,
        'type', app.label('loan_type', b.type::text),
        'principal', b.principal,
        'status', app.label('loan_status', b.status::text),
        'balance', b.balance
      )
      order by b.released_at desc, b.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select
      l.id,
      l.employee_name,
      l.type,
      l.principal,
      l.status,
      l.released_at,
      l.principal::bigint - coalesce(
        (
          select sum(i.principal_part)
          from public.installments i
          left join public.pay_runs r on r.id = i.pay_run_id
          where i.loan_id = l.id
            and i.paid
            and (r.finalized_at is null or r.finalized_at < end_ts)
        ),
        0
      )::bigint as balance
    from app.loan_query l
    where l.released_at < end_ts
  ) b
  where b.balance > 0;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'employee', 'label', 'Employee', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'type', 'label', 'Type', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'principal', 'label', 'Principal', 'align', 'right', 'format', 'money'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'balance', 'label', 'Balance', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

create or replace function app.report_maintenance_due(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  as_of timestamptz;
  items jsonb;
  rows jsonb;
begin
  select r.to_date into range_to from app.report_range(query) r;
  as_of := least(app.manila_day_start(range_to + 1) - interval '1 millisecond', app.now());
  items := app.maintenance_as_of(as_of);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'item', i.elem ->> 'name',
        'lastReplaced', i.elem -> 'lastReplacedAt',
        'litersSince', i.elem -> 'litersSince',
        'daysSince', i.elem -> 'daysSince',
        'status', app.label('maintenance_status', i.elem ->> 'status')
      )
      order by i.ord
    ),
    '[]'::jsonb
  )
  into rows
  from jsonb_array_elements(items) with ordinality as i (elem, ord);

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'item', 'label', 'Item', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'lastReplaced', 'label', 'Last replaced', 'align', 'left', 'format', 'datetime'),
      jsonb_build_object('key', 'litersSince', 'label', 'Liters since', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'daysSince', 'label', 'Days since', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text')
    ),
    'rows', rows
  );
end;
$$;

create or replace function app.report_maintenance_due_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  as_of timestamptz;
  items jsonb;
  due_count bigint;
begin
  select r.to_date into range_to from app.report_range(query) r;
  as_of := least(app.manila_day_start(range_to + 1) - interval '1 millisecond', app.now());
  items := app.maintenance_as_of(as_of);

  select count(*)
  into due_count
  from jsonb_array_elements(items) as i (elem)
  where i.elem ->> 'status' <> 'ok';

  return jsonb_build_object(
    'slug', 'maintenance-due',
    'value', due_count,
    'count', jsonb_array_length(items),
    'tone', case when due_count > 0 then 'warn' else 'default' end
  );
end;
$$;

create or replace function app.report_containers_held(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  as_of timestamptz;
  rows jsonb;
begin
  select r.to_date into range_to from app.report_range(query) r;
  as_of := app.manila_day_start(range_to + 1) - interval '1 millisecond';

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'location', h.label,
        'type', app.label('container_type', h.container_type),
        'full', case when h.location_kind = 'customer' then null else h."full" end,
        'empty', case when h.location_kind = 'customer' then null else h.empty end,
        'total', h."full" + h.empty
      )
      order by h.location_kind::text, h.label collate "und-x-icu", h.container_type, h.location_id
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select
      ch.location_kind,
      ch.location_id,
      app.location_label(ch.location_kind, app.full_name(r.first_name, r.last_name), app.full_name(c.first_name, c.last_name)) as label,
      ch.container_type,
      ch."full",
      ch.empty
    from app.container_holdings(as_of) ch
    left join public.employees r on r.id = ch.location_id
    left join public.customers c on c.id = ch.location_id
    where (ch."full" <> 0 or ch.empty <> 0)
      and ch.location_kind <> 'external'
  ) h;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'location', 'label', 'Location', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'type', 'label', 'Type', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'full', 'label', 'Full', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'empty', 'label', 'Empty', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'total', 'label', 'Total', 'align', 'right', 'format', 'number')
    ),
    'rows', rows
  );
end;
$$;

create or replace function app.report_containers_held_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  as_of timestamptz;
  total_qty bigint;
  total_count bigint;
begin
  select r.to_date into range_to from app.report_range(query) r;
  as_of := app.manila_day_start(range_to + 1) - interval '1 millisecond';

  select coalesce(sum(ch."full" + ch.empty), 0)::bigint, count(*)
  into total_qty, total_count
  from app.container_holdings(as_of) ch
  where (ch."full" <> 0 or ch.empty <> 0)
    and ch.location_kind <> 'external';

  return jsonb_build_object('slug', 'containers-held', 'value', total_qty, 'count', total_count, 'tone', 'default');
end;
$$;

create or replace function app.report_stock_reorder(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  end_ts timestamptz;
  rows jsonb;
begin
  select r.to_date into range_to from app.report_range(query) r;
  end_ts := app.manila_day_start(range_to + 1);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'item', s.name || ' (' || s.unit || ')',
        'onHand', trim_scale(s.on_hand),
        'reorderLevel', trim_scale(s.reorder_level),
        'status', app.label('stock_status', app.stock_status(s.on_hand, s.reorder_level))
      )
      order by s.created_at, s.id
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select
      c.id,
      c.name,
      c.unit,
      c.reorder_level,
      c.created_at,
      coalesce(e.on_hand, 0) as on_hand
    from public.consumables c
    left join (
      select se.consumable_id, sum(se.qty) as on_hand
      from public.stock_entries se
      where se.created_at < end_ts
      group by se.consumable_id
    ) e on e.consumable_id = c.id
    where c.created_at < end_ts
  ) s;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'item', 'label', 'Item', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'onHand', 'label', 'On hand', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'reorderLevel', 'label', 'Reorder level', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'status', 'label', 'Status', 'align', 'left', 'format', 'text')
    ),
    'rows', rows
  );
end;
$$;

create or replace function app.report_stock_reorder_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  end_ts timestamptz;
  reorder_count bigint;
  total_count bigint;
begin
  select r.to_date into range_to from app.report_range(query) r;
  end_ts := app.manila_day_start(range_to + 1);

  select
    count(*) filter (where app.stock_status(coalesce(e.on_hand, 0), c.reorder_level) = 'reorder'),
    count(*)
  into reorder_count, total_count
  from public.consumables c
  left join (
    select se.consumable_id, sum(se.qty) as on_hand
    from public.stock_entries se
    where se.created_at < end_ts
    group by se.consumable_id
  ) e on e.consumable_id = c.id
  where c.created_at < end_ts;

  return jsonb_build_object(
    'slug', 'stock-reorder',
    'value', reorder_count,
    'count', total_count,
    'tone', case when reorder_count > 0 then 'warn' else 'default' end
  );
end;
$$;

create or replace function app.report_credit_aging(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_to date;
  as_of timestamptz;
  rows jsonb;
begin
  select r.to_date into range_to from app.report_range(query) r;
  as_of := app.manila_day_start(range_to + 1) - interval '1 millisecond';

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'customer', a.customer,
        'rider', a.rider,
        'bucket', app.label(
          'aging',
          case a.bucket_rank
            when 0 then 'current'
            when 1 then '7'
            when 2 then '15'
            else '30+'
          end
        ),
        'balance', a.balance
      )
      order by a.bucket_rank, a.oldest_unpaid_on, a.last_name collate "und-x-icu", a.first_name collate "und-x-icu", a.customer_id
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select
      c.id as customer_id,
      c.first_name,
      c.last_name,
      app.full_name(c.first_name, c.last_name) as customer,
      app.full_name(r.first_name, r.last_name) as rider,
      sum(f.unpaid)::bigint as balance,
      min(app.manila_date(f.created_at)) as oldest_unpaid_on,
      case
        when range_to - min(app.manila_date(f.created_at)) < 7 then 0
        when range_to - min(app.manila_date(f.created_at)) < 15 then 1
        when range_to - min(app.manila_date(f.created_at)) < 30 then 2
        else 3
      end as bucket_rank
    from app.credit_fifo(as_of) f
    join public.customers c on c.id = f.customer_id
    left join public.employees r on r.id = c.rider_id
    where f.unpaid > 0
    group by c.id, c.first_name, c.last_name, r.first_name, r.last_name
  ) a;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'customer', 'label', 'Customer', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'rider', 'label', 'Rider', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'bucket', 'label', 'Bucket', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'balance', 'label', 'Balance', 'align', 'right', 'format', 'money')
    ),
    'rows', rows
  );
end;
$$;

revoke execute on function app.leave_days(uuid, date, date, app.pay_plan_v[]) from public, anon, authenticated;
revoke execute on function app.to_csv(jsonb) from public, anon, authenticated;
revoke execute on function app.report_loan_balances(jsonb) from public, anon, authenticated;
revoke execute on function app.report_maintenance_due(jsonb) from public, anon, authenticated;
revoke execute on function app.report_maintenance_due_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_containers_held(jsonb) from public, anon, authenticated;
revoke execute on function app.report_containers_held_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_stock_reorder(jsonb) from public, anon, authenticated;
revoke execute on function app.report_stock_reorder_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_credit_aging(jsonb) from public, anon, authenticated;

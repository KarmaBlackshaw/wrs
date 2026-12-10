create function app.maintenance_as_of(as_of timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with clock as (
    select
      app.manila_date(date_trunc('milliseconds', maintenance_as_of.as_of)) as today,
      date_trunc('milliseconds', maintenance_as_of.as_of) as now_ms,
      coalesce(app.latest_meter_reading(maintenance_as_of.as_of), 0) as meter_liters
  ),
  measured as (
    select
      c.id,
      c.name,
      c.interval_liters,
      c.interval_days,
      c.created_at,
      last_log.at as last_at,
      case when last_log.at is not null then greatest(0, clock.meter_liters - last_log.meter_liters) end as liters_since,
      case when last_log.at is not null then greatest(0, clock.today - app.manila_date(last_log.at)) end as days_since
    from public.consumables c
    cross join clock
    left join lateral (
      select l.at, l.meter_liters
      from public.maintenance_logs l
      where l.consumable_id = c.id and l.at <= clock.now_ms
      order by l.at desc, l.created_at desc, l.id desc
      limit 1
    ) last_log on true
    where c.kind = 'maintenance'
  ),
  rated as (
    select
      m.*,
      greatest(
        coalesce(m.liters_since::numeric / nullif(m.interval_liters, 0), 0),
        coalesce(m.days_since::numeric / nullif(m.interval_days, 0), 0)
      ) as ratio
    from measured m
  )
  select coalesce(
    jsonb_agg(
      app.camel_keys(jsonb_build_object(
        'consumable_id', r.id,
        'name', r.name,
        'interval_liters', r.interval_liters,
        'interval_days', r.interval_days,
        'last_replaced_at', app.iso(r.last_at),
        'liters_since', r.liters_since,
        'days_since', r.days_since,
        'status', case
          when r.last_at is null or r.ratio >= 1 then 'overdue'
          when r.ratio >= 0.8 then 'due'
          else 'ok'
        end
      ))
      order by r.created_at, r.id
    ),
    '[]'::jsonb
  )
  from rated r
$$;

create function app.report_maintenance_due(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  as_of timestamptz;
  items jsonb;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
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

create function app.report_maintenance_due_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  as_of timestamptz;
  items jsonb;
  due_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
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

create function app.report_water_quality(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', wr.body ->> 'at',
        'tds', wr.body -> 'tds',
        'ph', wr.body -> 'ph',
        'outOfRange', case when (wr.body ->> 'isOutOfRange')::boolean then 'Yes' else 'No' end,
        'by', wr.body ->> 'loggedByName'
      )
      order by wr.at desc, wr.id desc
    ),
    '[]'::jsonb
  )
  into rows
  from (
    select w.id, w.at, app.water_reading_json(w.id) as body
    from public.water_readings w
    where w.at >= app.manila_day_start(range_from)
      and w.at < app.manila_day_start(range_to + 1)
  ) wr;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'date', 'label', 'Date', 'align', 'left', 'format', 'datetime'),
      jsonb_build_object('key', 'tds', 'label', 'TDS', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'ph', 'label', 'pH', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'outOfRange', 'label', 'Out of range', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'by', 'label', 'Logged by', 'align', 'left', 'format', 'text')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_water_quality_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  total_count bigint;
  latest_id uuid;
  latest jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select count(*)
  into total_count
  from public.water_readings w
  where w.at >= app.manila_day_start(range_from)
    and w.at < app.manila_day_start(range_to + 1);

  select w.id
  into latest_id
  from public.water_readings w
  where w.at >= app.manila_day_start(range_from)
    and w.at < app.manila_day_start(range_to + 1)
  order by w.at desc, w.id desc
  limit 1;

  if latest_id is not null then
    latest := app.water_reading_json(latest_id);
  end if;

  return jsonb_build_object(
    'slug', 'water-quality',
    'value', case when latest is not null then latest -> 'tds' else 'null'::jsonb end,
    'count', total_count,
    'tone', case when coalesce((latest ->> 'isOutOfRange')::boolean, false) then 'warn' else 'default' end
  );
end;
$$;

create function app.report_container_count_variance(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', k.date::text,
        'type', app.label('container_type', k.container_type),
        'countedFull', k."full",
        'expectedFull', k.expected_full,
        'varianceFull', k.variance_full,
        'countedEmpty', k.empty,
        'expectedEmpty', k.expected_empty,
        'varianceEmpty', k.variance_empty
      )
      order by k.date desc, k.container_type, k.id
    ),
    '[]'::jsonb
  )
  into rows
  from app.container_count_v k
  where k.date >= range_from
    and k.date <= range_to;

  return jsonb_build_object(
    'columns', jsonb_build_array(
      jsonb_build_object('key', 'date', 'label', 'Date', 'align', 'left', 'format', 'date'),
      jsonb_build_object('key', 'type', 'label', 'Type', 'align', 'left', 'format', 'text'),
      jsonb_build_object('key', 'countedFull', 'label', 'Counted full', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'expectedFull', 'label', 'Expected full', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'varianceFull', 'label', 'Variance full', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'countedEmpty', 'label', 'Counted empty', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'expectedEmpty', 'label', 'Expected empty', 'align', 'right', 'format', 'number'),
      jsonb_build_object('key', 'varianceEmpty', 'label', 'Variance empty', 'align', 'right', 'format', 'number')
    ),
    'rows', rows
  );
end;
$$;

create function app.report_container_count_variance_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  off_count bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;

  select
    count(*) filter (where k.variance_full <> 0 or k.variance_empty <> 0),
    count(*)
  into off_count, total_count
  from app.container_count_v k
  where k.date >= range_from
    and k.date <= range_to;

  return jsonb_build_object(
    'slug', 'container-count-variance',
    'value', off_count,
    'count', total_count,
    'tone', case when off_count > 0 then 'warn' else 'default' end
  );
end;
$$;

create function app.report_containers_held(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  as_of timestamptz;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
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

create function app.report_containers_held_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  as_of timestamptz;
  total_qty bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
  as_of := app.manila_day_start(range_to + 1) - interval '1 millisecond';

  select coalesce(sum(ch."full" + ch.empty), 0)::bigint, count(*)
  into total_qty, total_count
  from app.container_holdings(as_of) ch
  where (ch."full" <> 0 or ch.empty <> 0)
    and ch.location_kind <> 'external';

  return jsonb_build_object('slug', 'containers-held', 'value', total_qty, 'count', total_count, 'tone', 'default');
end;
$$;

create function app.report_stock_reorder(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  end_ts timestamptz;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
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

create function app.report_stock_reorder_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  end_ts timestamptz;
  reorder_count bigint;
  total_count bigint;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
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

create function app.report_credit_aging(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  range_from date;
  range_to date;
  as_of timestamptz;
  rows jsonb;
begin
  select r.from_date, r.to_date into range_from, range_to from app.report_range(query) r;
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

create function app.report_credit_aging_summary(query jsonb default '{}')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  rows jsonb;
  total_balance bigint;
begin
  rows := app.report_credit_aging(query) -> 'rows';

  select coalesce(sum((r.elem ->> 'balance')::bigint), 0)::bigint
  into total_balance
  from jsonb_array_elements(rows) as r (elem);

  return jsonb_build_object(
    'slug', 'credit-aging',
    'value', total_balance,
    'count', jsonb_array_length(rows),
    'tone', 'default'
  );
end;
$$;

revoke execute on function app.maintenance_as_of(timestamptz) from public, anon, authenticated;
revoke execute on function app.report_maintenance_due(jsonb) from public, anon, authenticated;
revoke execute on function app.report_maintenance_due_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_water_quality(jsonb) from public, anon, authenticated;
revoke execute on function app.report_water_quality_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_container_count_variance(jsonb) from public, anon, authenticated;
revoke execute on function app.report_container_count_variance_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_containers_held(jsonb) from public, anon, authenticated;
revoke execute on function app.report_containers_held_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_stock_reorder(jsonb) from public, anon, authenticated;
revoke execute on function app.report_stock_reorder_summary(jsonb) from public, anon, authenticated;
revoke execute on function app.report_credit_aging(jsonb) from public, anon, authenticated;
revoke execute on function app.report_credit_aging_summary(jsonb) from public, anon, authenticated;

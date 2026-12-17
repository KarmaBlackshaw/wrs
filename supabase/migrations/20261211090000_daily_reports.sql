create index walk_in_sales_created_at_index on public.walk_in_sales (created_at);
create index deliveries_created_at_index on public.deliveries (created_at);
create index payments_created_at_index on public.payments (created_at);
create index container_movements_created_at_index on public.container_movements (created_at);
create index drawer_sessions_opened_at_index on public.drawer_sessions (opened_at);
create index expenses_date_index on public.expenses (date);

create function app.daily_report_date(query jsonb)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  raw text := nullif(query ->> 'date', '');
begin
  if raw is null then
    return app.manila_today();
  end if;

  if not (raw ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(raw, 'date')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'date'));
  end if;

  return raw::date;
end;
$$;

create function app.get_daily_sales_report(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  report_day date;
  day_start timestamptz;
  day_end timestamptz;
  report jsonb;
begin
  perform app.require_role('owner');

  report_day := app.daily_report_date(query);
  day_start := app.manila_day_start(report_day);
  day_end := day_start + interval '1 day';

  with facts as (
    select
      'walk_in'::text as channel,
      w.id as txn_id,
      l.product_id,
      l.qty,
      l.qty::bigint * l.unit_price as line_amount,
      w.payment_type,
      ds.cashier_id as employee_id
    from public.walk_in_sales w
    join public.walk_in_sale_lines l on l.sale_id = w.id
    join public.drawer_sessions ds on ds.id = w.drawer_session_id
    where w.created_at >= day_start and w.created_at < day_end and w.voided_at is null
    union all
    select
      'delivery',
      d.id,
      l.product_id,
      l.qty,
      l.qty::bigint * l.unit_price,
      d.payment_type,
      t.rider_id
    from public.deliveries d
    join public.delivery_lines l on l.delivery_id = d.id
    join public.trips t on t.id = d.trip_id
    where d.created_at >= day_start and d.created_at < day_end and d.voided_at is null
  )
  select jsonb_build_object(
    'date', report_day,
    'totals', (
      select jsonb_build_object(
        'transactions', count(distinct f.txn_id),
        'units', coalesce(sum(f.qty), 0),
        'amount', coalesce(sum(f.line_amount), 0)
      )
      from facts f
    ),
    'byChannel', (
      select jsonb_agg(
        jsonb_build_object(
          'channel', c.channel,
          'transactions', (select count(distinct f.txn_id) from facts f where f.channel = c.channel),
          'units', (select coalesce(sum(f.qty), 0) from facts f where f.channel = c.channel),
          'amount', (select coalesce(sum(f.line_amount), 0) from facts f where f.channel = c.channel)
        )
        order by c.position
      )
      from (values ('walk_in', 1), ('delivery', 2)) as c (channel, position)
    ),
    'byPayment', (
      select jsonb_agg(
        jsonb_build_object(
          'paymentType', p.payment_type,
          'transactions', (select count(distinct f.txn_id) from facts f where f.payment_type = p.payment_type),
          'amount', (select coalesce(sum(f.line_amount), 0) from facts f where f.payment_type = p.payment_type)
        )
        order by p.position
      )
      from (
        select e.payment_type, e.position
        from unnest(enum_range(null::public.payment_type)) with ordinality as e (payment_type, position)
      ) p
    ),
    'byProduct', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'productId', g.product_id,
            'parentId', g.parent_id,
            'name', g.name,
            'variationLabel', g.variation_label,
            'walkInQty', g.walk_in_qty,
            'deliveryQty', g.delivery_qty,
            'qty', g.walk_in_qty + g.delivery_qty,
            'walkInAmount', g.walk_in_amount,
            'deliveryAmount', g.delivery_amount,
            'amount', g.walk_in_amount + g.delivery_amount
          )
          order by g.family_amount desc, g.family_name, g.family_id, g.parent_id nulls first, g.variation_label, g.product_id
        ),
        '[]'::jsonb
      )
      from (
        select
          v.*,
          sum(v.walk_in_amount + v.delivery_amount) over (partition by v.family_id) as family_amount
        from (
          select
            f.product_id,
            p.parent_id,
            p.name,
            p.variation_label,
            coalesce(p.parent_id, p.id) as family_id,
            coalesce(parent.name, p.name) as family_name,
            coalesce(sum(f.qty) filter (where f.channel = 'walk_in'), 0) as walk_in_qty,
            coalesce(sum(f.qty) filter (where f.channel = 'delivery'), 0) as delivery_qty,
            coalesce(sum(f.line_amount) filter (where f.channel = 'walk_in'), 0) as walk_in_amount,
            coalesce(sum(f.line_amount) filter (where f.channel = 'delivery'), 0) as delivery_amount
          from facts f
          join public.products p on p.id = f.product_id
          left join public.products parent on parent.id = p.parent_id
          group by f.product_id, p.id, p.parent_id, p.name, p.variation_label, parent.name
        ) v
      ) g
    ),
    'byCashier', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('employeeId', g.employee_id, 'name', g.name, 'transactions', g.transactions, 'units', g.units, 'amount', g.amount)
          order by g.amount desc, g.name, g.employee_id
        ),
        '[]'::jsonb
      )
      from (
        select
          f.employee_id,
          app.full_name(e.first_name, e.last_name) as name,
          count(distinct f.txn_id) as transactions,
          sum(f.qty) as units,
          sum(f.line_amount) as amount
        from facts f
        join public.employees e on e.id = f.employee_id
        where f.channel = 'walk_in'
        group by f.employee_id, e.first_name, e.last_name
      ) g
    ),
    'byRider', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object('employeeId', g.employee_id, 'name', g.name, 'transactions', g.transactions, 'units', g.units, 'amount', g.amount)
          order by g.amount desc, g.name, g.employee_id
        ),
        '[]'::jsonb
      )
      from (
        select
          f.employee_id,
          app.full_name(e.first_name, e.last_name) as name,
          count(distinct f.txn_id) as transactions,
          sum(f.qty) as units,
          sum(f.line_amount) as amount
        from facts f
        join public.employees e on e.id = f.employee_id
        where f.channel = 'delivery'
        group by f.employee_id, e.first_name, e.last_name
      ) g
    )
  )
  into report;

  return report;
end;
$$;

create function app.get_daily_closing_report(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  report_day date;
  day_start timestamptz;
  day_end timestamptz;
  report jsonb;
begin
  perform app.require_role('owner');

  report_day := app.daily_report_date(query);
  day_start := app.manila_day_start(report_day);
  day_end := day_start + interval '1 day';

  with per_session as (
    select
      ds.id,
      ds.cashier_id,
      app.full_name(e.first_name, e.last_name) as cashier_name,
      ds.opened_at,
      ds.closed_at,
      ds.opening_cash,
      ds.counted_cash,
      ds.variance,
      (b.j ->> 'cashWalkIns')::bigint as cash_walk_ins,
      (b.j ->> 'cashDeposits')::bigint as cash_deposits,
      (b.j ->> 'cashPayments')::bigint as cash_payments,
      (b.j ->> 'riderRemittances')::bigint as rider_remittances,
      (b.j ->> 'drawerExpenses')::bigint as drawer_expenses,
      (b.j ->> 'depositRefunds')::bigint as deposit_refunds,
      (b.j ->> 'voidRefunds')::bigint as void_refunds,
      case
        when ds.closed_at is null or ds.expected_cash is null then (b.j ->> 'expected')::bigint
        else ds.expected_cash::bigint
      end as expected_cash,
      ws.sale_count,
      ws.sale_cash,
      ws.sale_e_wallet,
      ws.sale_credit,
      pay.payment_count,
      pay.payment_cash,
      pay.payment_e_wallet,
      cont.containers_out,
      cont.containers_in
    from public.drawer_sessions ds
    join public.employees e on e.id = ds.cashier_id
    cross join lateral (select app.drawer_breakdown(ds.id) as j) b
    cross join lateral (
      select
        count(*) as sale_count,
        coalesce(sum(w.amount) filter (where w.payment_type = 'cash'), 0) as sale_cash,
        coalesce(sum(w.amount) filter (where w.payment_type = 'e_wallet'), 0) as sale_e_wallet,
        coalesce(sum(w.amount) filter (where w.payment_type = 'credit'), 0) as sale_credit
      from public.walk_in_sales w
      where w.drawer_session_id = ds.id and w.voided_at is null
    ) ws
    cross join lateral (
      select
        count(*) as payment_count,
        coalesce(sum(p.amount) filter (where p.method = 'cash'), 0) as payment_cash,
        coalesce(sum(p.amount) filter (where p.method = 'e_wallet'), 0) as payment_e_wallet
      from public.payments p
      where p.drawer_session_id = ds.id and p.voided_at is null
    ) pay
    cross join lateral (
      select
        coalesce(sum(m.qty) filter (where m.from_location = 'station' and m.to_location <> 'station'), 0) as containers_out,
        coalesce(sum(m.qty) filter (where m.to_location = 'station' and m.from_location <> 'station'), 0) as containers_in
      from public.container_movements m
      where m.created_by = ds.cashier_id
        and m.created_at >= ds.opened_at
        and (m.created_at <= ds.closed_at or (ds.closed_at is null and m.created_at < day_end))
    ) cont
    where ds.opened_at >= day_start and ds.opened_at < day_end
  )
  select jsonb_build_object(
    'date', report_day,
    'sessions', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', s.id,
            'cashierId', s.cashier_id,
            'cashierName', s.cashier_name,
            'openedAt', app.iso(s.opened_at),
            'closedAt', app.iso(s.closed_at),
            'openingCash', s.opening_cash,
            'cashWalkIns', s.cash_walk_ins,
            'cashDeposits', s.cash_deposits,
            'cashPayments', s.cash_payments,
            'riderRemittances', s.rider_remittances,
            'drawerExpenses', s.drawer_expenses,
            'depositRefunds', s.deposit_refunds,
            'voidRefunds', s.void_refunds,
            'expectedCash', s.expected_cash,
            'countedCash', s.counted_cash,
            'variance', s.variance,
            'walkInSales', jsonb_build_object(
              'count', s.sale_count,
              'cash', s.sale_cash,
              'eWallet', s.sale_e_wallet,
              'credit', s.sale_credit,
              'total', s.sale_cash + s.sale_e_wallet + s.sale_credit
            ),
            'collections', jsonb_build_object(
              'count', s.payment_count,
              'cash', s.payment_cash,
              'eWallet', s.payment_e_wallet,
              'total', s.payment_cash + s.payment_e_wallet
            ),
            'containersOut', s.containers_out,
            'containersIn', s.containers_in
          )
          order by s.opened_at, s.id
        ),
        '[]'::jsonb
      )
      from per_session s
    ),
    'station', (
      select jsonb_build_object(
        'sessions', count(*),
        'openSessions', count(*) filter (where s.closed_at is null),
        'openingCash', coalesce(sum(s.opening_cash), 0),
        'walkInSales', jsonb_build_object(
          'count', coalesce(sum(s.sale_count), 0),
          'cash', coalesce(sum(s.sale_cash), 0),
          'eWallet', coalesce(sum(s.sale_e_wallet), 0),
          'credit', coalesce(sum(s.sale_credit), 0),
          'total', coalesce(sum(s.sale_cash + s.sale_e_wallet + s.sale_credit), 0)
        ),
        'deliverySales', (
          select jsonb_build_object(
            'count', count(*),
            'cash', coalesce(sum(d.amount) filter (where d.payment_type = 'cash'), 0),
            'eWallet', coalesce(sum(d.amount) filter (where d.payment_type = 'e_wallet'), 0),
            'credit', coalesce(sum(d.amount) filter (where d.payment_type = 'credit'), 0),
            'total', coalesce(sum(d.amount), 0)
          )
          from public.deliveries d
          where d.created_at >= day_start and d.created_at < day_end and d.voided_at is null
        ),
        'collections', jsonb_build_object(
          'count', coalesce(sum(s.payment_count), 0),
          'cash', coalesce(sum(s.payment_cash), 0),
          'eWallet', coalesce(sum(s.payment_e_wallet), 0),
          'total', coalesce(sum(s.payment_cash + s.payment_e_wallet), 0)
        ),
        'ownerCollections', (
          select jsonb_build_object(
            'count', count(*),
            'cash', coalesce(sum(p.amount) filter (where p.method = 'cash'), 0),
            'eWallet', coalesce(sum(p.amount) filter (where p.method = 'e_wallet'), 0),
            'total', coalesce(sum(p.amount), 0)
          )
          from public.payments p
          where p.source = 'owner' and p.created_at >= day_start and p.created_at < day_end and p.voided_at is null
        ),
        'cashWalkIns', coalesce(sum(s.cash_walk_ins), 0),
        'cashDeposits', coalesce(sum(s.cash_deposits), 0),
        'cashPayments', coalesce(sum(s.cash_payments), 0),
        'riderRemittances', coalesce(sum(s.rider_remittances), 0),
        'drawerExpenses', coalesce(sum(s.drawer_expenses), 0),
        'ownerExpenses', (
          select coalesce(sum(x.amount), 0)
          from public.expenses x
          where x.date = report_day and x.source = 'owner' and x.deleted_at is null
        ),
        'depositRefunds', coalesce(sum(s.deposit_refunds), 0),
        'voidRefunds', coalesce(sum(s.void_refunds), 0),
        'expectedCash', coalesce(sum(s.expected_cash), 0),
        'countedCash', coalesce(sum(s.counted_cash), 0),
        'variance', coalesce(sum(s.variance), 0),
        'containersOut', coalesce(sum(s.containers_out), 0),
        'containersIn', coalesce(sum(s.containers_in), 0)
      )
      from per_session s
    ),
    'containers', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'containerType', t.code,
            'openingFull', o."full",
            'openingEmpty', o.empty,
            'out', coalesce(m.out_qty, 0),
            'in', coalesce(m.in_qty, 0),
            'closingFull', c."full",
            'closingEmpty', c.empty
          )
          order by t.code
        ),
        '[]'::jsonb
      )
      from public.container_types t
      join app.station_holdings(day_start - interval '1 millisecond') o on o.container_type = t.code
      join app.station_holdings(day_end - interval '1 millisecond') c on c.container_type = t.code
      left join (
        select
          cm.container_type,
          sum(cm.qty) filter (where cm.from_location = 'station' and cm.to_location <> 'station') as out_qty,
          sum(cm.qty) filter (where cm.to_location = 'station' and cm.from_location <> 'station') as in_qty
        from public.container_movements cm
        where cm.created_at >= day_start and cm.created_at < day_end
        group by cm.container_type
      ) m on m.container_type = t.code
    )
  )
  into report;

  return report;
end;
$$;

create function api.get_daily_sales_report(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_daily_sales_report(query)
$$;

create function api.get_daily_closing_report(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_daily_closing_report(query)
$$;

revoke execute on function app.daily_report_date(jsonb) from public, anon, authenticated;

revoke execute on function
  app.get_daily_sales_report(jsonb),
  app.get_daily_closing_report(jsonb),
  api.get_daily_sales_report(jsonb),
  api.get_daily_closing_report(jsonb)
from public, anon;

grant execute on function
  app.get_daily_sales_report(jsonb),
  app.get_daily_closing_report(jsonb),
  api.get_daily_sales_report(jsonb),
  api.get_daily_closing_report(jsonb)
to authenticated;

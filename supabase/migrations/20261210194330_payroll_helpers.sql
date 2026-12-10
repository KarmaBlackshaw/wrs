create view app.pay_adjustments_v
with (security_invoker = true)
as
select
  a.id,
  a.run_id,
  a.employee_id,
  app.full_name(e.first_name, e.last_name) as employee_name,
  a.amount,
  a.reason,
  a.created_by as created_by_id,
  app.full_name(c.first_name, c.last_name) as created_by_name,
  a.created_at,
  a.updated_at
from public.pay_line_adjustments a
join public.employees e on e.id = a.employee_id
join public.employees c on c.id = a.created_by;

create function app.to_pay_adjustment(adjustment app.pay_adjustments_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    to_jsonb(adjustment) || jsonb_build_object(
      'created_at', app.iso(adjustment.created_at),
      'updated_at', app.iso(adjustment.updated_at)
    )
  )
$$;

create function app.manila_day_month(ts timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select
    extract(day from app.manila_date(ts))::integer::text
    || ' '
    || (array['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'])[extract(month from app.manila_date(ts))::integer]
$$;

create function app.rider_outstanding(employee_id uuid, as_of timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(f.unpaid), 0)::bigint
  from app.credit_fifo(rider_outstanding.as_of) f
  join public.deliveries d on d.id = f.ref_id
  join public.trips t on t.id = d.trip_id
  where f.ref_type = 'delivery'
    and t.rider_id = rider_outstanding.employee_id
$$;

create function app.rider_trip_days(employee_id uuid, period_start date, period_end date)
returns table (day date, delivered bigint)
language sql
stable
set search_path = ''
as $$
  select
    app.manila_date(t.loaded_at) as day,
    coalesce(
      sum(
        (
          select coalesce(sum(l.qty), 0)
          from public.delivery_lines l
          join public.deliveries d on d.id = l.delivery_id
          join public.products p on p.id = l.product_id
          where d.trip_id = t.id
            and d.voided_at is null
            and p.container_type is not null
        )
      ),
      0
    )::bigint as delivered
  from public.trips t
  where t.rider_id = rider_trip_days.employee_id
    and t.status = 'reconciled'
    and t.loaded_at >= app.manila_day_start(rider_trip_days.period_start)
    and t.loaded_at < app.manila_day_start(rider_trip_days.period_end + 1)
  group by app.manila_date(t.loaded_at)
  order by 1
$$;

create function app.rider_credit(
  employee_id uuid,
  run_id uuid,
  period_start date,
  period_end date,
  out delta bigint,
  out given bigint
)
language plpgsql
stable
set search_path = ''
as $$
declare
  period_end_at timestamptz := app.manila_day_start(rider_credit.period_end + 1) - interval '1 millisecond';
  outstanding bigint;
  applied bigint;
begin
  outstanding := app.rider_outstanding(rider_credit.employee_id, period_end_at);

  select coalesce(sum(d.amount), 0)::bigint
  into given
  from public.deliveries d
  join public.trips t on t.id = d.trip_id
  where t.rider_id = rider_credit.employee_id
    and d.payment_type = 'credit'
    and d.voided_at is null
    and d.created_at >= app.manila_day_start(rider_credit.period_start)
    and d.created_at <= period_end_at;

  select coalesce(sum(l.credit_held - l.credit_recovered), 0)::bigint
  into applied
  from public.pay_lines l
  join public.pay_runs r on r.id = l.run_id
  where l.employee_id = rider_credit.employee_id
    and r.status = 'finalized'
    and r.id is distinct from rider_credit.run_id;

  delta := outstanding - applied;
end;
$$;

create function app.leave_days(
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
  yr integer;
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

create function app.debts_due(
  employee_id uuid,
  run_id uuid,
  period_start date,
  period_end date
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  prev_carried_over integer := 0;
  carry_over_debts jsonb;
  advance_debts jsonb;
  loan_debts jsonb;
  shortage_debts jsonb;
begin
  select coalesce(l.carried_over, 0)
  into prev_carried_over
  from public.pay_lines l
  join public.pay_runs r on r.id = l.run_id
  where l.employee_id = debts_due.employee_id
    and r.status = 'finalized'
    and r.period_end < debts_due.period_start
  order by r.period_end desc, r.id desc
  limit 1;

  carry_over_debts := case
    when coalesce(prev_carried_over, 0) > 0 then jsonb_build_array(
      jsonb_build_object(
        'kind', 'carry_over',
        'amount', prev_carried_over,
        'refId', null,
        'note', 'From previous run'
      )
    )
    else '[]'::jsonb
  end;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'kind', 'advance',
        'amount', i.principal_part + i.interest_part,
        'refId', i.loan_id,
        'note', 'Advance'
      )
      order by i.due, i.loan_id, i.seq
    ),
    '[]'::jsonb
  )
  into advance_debts
  from public.installments i
  join public.loans n on n.id = i.loan_id
  where n.employee_id = debts_due.employee_id
    and n.status = 'released'
    and n.type = 'advance'
    and i.paid = false
    and i.due <= debts_due.period_end;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'kind', 'loan',
        'amount', i.principal_part + i.interest_part,
        'refId', i.loan_id,
        'note', 'Installment ' || i.seq::text || ' of ' || (
          select count(*) from public.installments x where x.loan_id = i.loan_id
        )::text
      )
      order by i.due, i.loan_id, i.seq
    ),
    '[]'::jsonb
  )
  into loan_debts
  from public.installments i
  join public.loans n on n.id = i.loan_id
  where n.employee_id = debts_due.employee_id
    and n.status = 'released'
    and n.type = 'loan'
    and i.paid = false
    and i.due <= debts_due.period_end;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'kind', 'shortage',
        'amount', (s.elem ->> 'cash')::integer,
        'refId', s.elem ->> 'id',
        'note', (
          case s.elem ->> 'source'
            when 'trip' then 'Trip'
            when 'drawer' then 'Drawer'
            else s.elem ->> 'source'
          end
        ) || ' · ' || app.manila_day_month((s.elem ->> 'createdAt')::timestamptz)
      )
      order by s.ord
    ),
    '[]'::jsonb
  )
  into shortage_debts
  from jsonb_array_elements(app.deductible_shortages(debts_due.employee_id, debts_due.run_id)) with ordinality as s (elem, ord);

  return carry_over_debts || advance_debts || loan_debts || shortage_debts;
end;
$$;

revoke execute on function app.to_pay_adjustment(app.pay_adjustments_v) from public, anon, authenticated;
revoke execute on function app.manila_day_month(timestamptz) from public, anon, authenticated;
revoke execute on function app.rider_outstanding(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function app.rider_trip_days(uuid, date, date) from public, anon, authenticated;
revoke execute on function app.rider_credit(uuid, uuid, date, date) from public, anon, authenticated;
revoke execute on function app.leave_days(uuid, date, date, app.pay_plan_v[]) from public, anon, authenticated;
revoke execute on function app.debts_due(uuid, uuid, date, date) from public, anon, authenticated;

create view app.employee_v
with (security_invoker = true)
as
select
  e.id,
  e.username,
  e.first_name,
  e.last_name,
  e.phone,
  e.hire_date,
  e.active,
  coalesce(
    (select array_agg(er.role order by er.role) from public.employee_roles er where er.employee_id = e.id),
    '{}'::public.role[]
  ) as roles,
  e.created_at,
  e.updated_at
from public.employees e;

create view app.pay_plan_v
with (security_invoker = true)
as
select
  pp.id,
  pp.employee_id,
  app.full_name(e.first_name, e.last_name) as employee_name,
  pp.frequency,
  pp.rate_basis,
  pp.base_rate,
  pp.quota,
  pp.incentive_per_container,
  pp.deduction_cap_pct,
  pp.rest_weekday,
  pp.pto_days_override,
  pp.max_loan_amount_override,
  pp.effective_from,
  pp.effective_to,
  pp.created_at,
  pp.updated_at
from public.pay_plans pp
join public.employees e on e.id = pp.employee_id;

create function app.to_employee(employee app.employee_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', employee.id,
    'username', employee.username,
    'first_name', employee.first_name,
    'last_name', employee.last_name,
    'phone', employee.phone,
    'hire_date', employee.hire_date,
    'active', employee.active,
    'roles', to_jsonb(employee.roles),
    'created_at', app.iso(employee.created_at),
    'updated_at', app.iso(employee.updated_at)
  ))
$$;

create function app.to_pay_plan(plan app.pay_plan_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', plan.id,
    'employee_id', plan.employee_id,
    'employee_name', plan.employee_name,
    'frequency', plan.frequency,
    'rate_basis', plan.rate_basis,
    'base_rate', plan.base_rate,
    'quota', plan.quota,
    'incentive_per_container', plan.incentive_per_container,
    'deduction_cap_pct', plan.deduction_cap_pct,
    'rest_weekday', plan.rest_weekday,
    'pto_days_override', plan.pto_days_override,
    'max_loan_amount_override', plan.max_loan_amount_override,
    'effective_from', plan.effective_from,
    'effective_to', plan.effective_to,
    'created_at', app.iso(plan.created_at),
    'updated_at', app.iso(plan.updated_at)
  ))
$$;

create function app.list_pay_plans(employee_id uuid)
returns setof app.pay_plan_v
language sql
stable
set search_path = ''
as $$
  select p.*
  from app.pay_plan_v p
  where p.employee_id = list_pay_plans.employee_id
  order by p.effective_from desc, p.id desc
$$;

create function app.plan_in_effect(employee_id uuid, at date)
returns app.pay_plan_v
language sql
stable
set search_path = ''
as $$
  select p
  from app.pay_plan_v p
  where p.employee_id = plan_in_effect.employee_id
    and p.effective_from <= plan_in_effect.at
    and (p.effective_to is null or p.effective_to >= plan_in_effect.at)
  order by p.effective_from desc, p.id desc
  limit 1
$$;

create function app.plan_on(plans app.pay_plan_v[], on_date date)
returns app.pay_plan_v
language sql
immutable
set search_path = ''
as $$
  select plan_on.plans[g.i]
  from generate_subscripts(plan_on.plans, 1) as g (i)
  where (plan_on.plans[g.i]).effective_from <= plan_on.on_date
    and ((plan_on.plans[g.i]).effective_to is null or (plan_on.plans[g.i]).effective_to >= plan_on.on_date)
  order by g.i
  limit 1
$$;

create function app.working_days(from_date date, to_date date, plans app.pay_plan_v[])
returns integer
language sql
immutable
set search_path = ''
as $$
  select count(*)::integer
  from generate_series(working_days.from_date::timestamp, working_days.to_date::timestamp, interval '1 day') as g (d)
  where (app.plan_on(working_days.plans, g.d::date)).rest_weekday is distinct from extract(dow from g.d)::smallint
$$;

create function app.pto_balance(employee_id uuid, year integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  year_start date := make_date(pto_balance.year, 1, 1);
  year_end date := make_date(pto_balance.year, 12, 31);
  today date := app.manila_today();
  at_date date := least(today, year_end);
  employee_hire_date date;
  plans app.pay_plan_v[];
  plan_override smallint;
  full_allowance numeric;
  months_remaining integer;
  allowance integer;
  used bigint;
begin
  select e.hire_date into employee_hire_date
  from public.employees e
  where e.id = pto_balance.employee_id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  plans := array(select p from app.list_pay_plans(pto_balance.employee_id) p);
  plan_override := (app.plan_on(plans, at_date)).pto_days_override;

  if plan_override is not null then
    full_allowance := plan_override;
  else
    full_allowance := (
      app.require_value_at(
        'pto.daysPerYear',
        case when today < year_end then app.now() else app.manila_day_start(year_end) end
      ) #>> '{}'
    )::numeric;
  end if;

  months_remaining := case
    when extract(year from employee_hire_date)::integer < pto_balance.year then 12
    when extract(year from employee_hire_date)::integer = pto_balance.year then 13 - extract(month from employee_hire_date)::integer
    else 0
  end;

  allowance := floor(full_allowance * months_remaining / 12)::integer;

  select coalesce(sum(app.working_days(greatest(a."from", year_start), least(a."to", year_end), plans)), 0)
  into used
  from public.absences a
  where a.employee_id = pto_balance.employee_id
    and a."from" <= year_end
    and a."to" >= year_start;

  return jsonb_build_object(
    'year', pto_balance.year,
    'allowance', allowance,
    'used', used,
    'remaining', greatest(0, allowance - used)
  );
end;
$$;

create function app.get_employee_detail(id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  employee jsonb;
  today date := app.manila_today();
  plan_history app.pay_plan_v[];
  current_plan app.pay_plan_v;
begin
  select app.to_employee(v) into employee
  from app.employee_v v
  where v.id = get_employee_detail.id;

  if employee is null then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  plan_history := array(select p from app.list_pay_plans(get_employee_detail.id) p);
  current_plan := app.plan_on(plan_history, today);

  return employee || jsonb_build_object(
    'currentPlan', case when current_plan.id is null then null else app.to_pay_plan(current_plan) end,
    'planHistory', coalesce(
      (select jsonb_agg(app.to_pay_plan(plan_history[g.i]) order by g.i) from generate_subscripts(plan_history, 1) as g (i)),
      '[]'::jsonb
    ),
    'pto', app.pto_balance(get_employee_detail.id, extract(year from today)::integer),
    'absences', coalesce(
      (
        select jsonb_agg(
          app.camel_keys(jsonb_build_object(
            'id', a.id,
            'employee_id', a.employee_id,
            'employee_name', app.full_name(e.first_name, e.last_name),
            'from', a."from",
            'to', a."to",
            'days', app.working_days(a."from", a."to", plan_history),
            'created_by_name', app.full_name(c.first_name, c.last_name),
            'created_at', app.iso(a.created_at)
          ))
          order by a."from" desc, a.id desc
        )
        from public.absences a
        join public.employees e on e.id = a.employee_id
        join public.employees c on c.id = a.created_by
        where a.employee_id = get_employee_detail.id
      ),
      '[]'::jsonb
    )
  );
end;
$$;

create function app.get_employee(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return app.get_employee_detail(get_employee.id);
end;
$$;

create function app.list_employees(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  search text;
  role_text text := nullif(query ->> 'role', '');
  active_text text := nullif(query ->> 'active', '');
  role_filter public.role;
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  search := nullif(app.search_term(query), '');

  if role_text is not null and not role_text = any (enum_range(null::public.role)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'role'));
  end if;

  if active_text is not null and not active_text = any (array['active', 'inactive', 'all']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
  end if;

  role_filter := role_text::public.role;

  with filtered as (
    select v
    from app.employee_v v
    where (
        search is null
        or app.matches(app.full_name(v.first_name, v.last_name), search)
        or app.matches(v.username, search)
        or app.matches(v.phone, search)
      )
      and (role_filter is null or role_filter = any (v.roles))
      and (active_text is null or active_text = 'all' or v.active = (active_text = 'active'))
  )
  select
    (select count(*) from filtered),
    (
      select jsonb_agg(
        app.to_employee(paged.v)
        order by (paged.v).last_name collate "und-x-icu", (paged.v).first_name collate "und-x-icu", (paged.v).id
      )
      from (
        select f.v
        from filtered f
        order by (f.v).last_name collate "und-x-icu", (f.v).first_name collate "und-x-icu", (f.v).id
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, items;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.list_employee_options(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  role_text text := nullif(query ->> 'role', '');
  scope_text text := nullif(query ->> 'scope', '');
  option_role public.role;
begin
  perform app.require_role('owner', 'cashier');

  if role_text is not null and not role_text = any (enum_range(null::public.role)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'role'));
  end if;

  if scope_text is not null and not scope_text = any (array['all', 'available_for_trip']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'scope'));
  end if;

  option_role := case when scope_text = 'available_for_trip' then 'rider'::public.role else role_text::public.role end;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object('id', e.id, 'name', app.full_name(e.first_name, e.last_name))
        order by e.last_name collate "und-x-icu", e.first_name collate "und-x-icu", e.id
      )
      from public.employees e
      where e.active
        and (
          option_role is null
          or exists (select 1 from public.employee_roles er where er.employee_id = e.id and er.role = option_role)
        )
        and (
          scope_text is distinct from 'available_for_trip'
          or not exists (select 1 from public.trips t where t.rider_id = e.id and t.status in ('open', 'returning'))
        )
    ),
    '[]'::jsonb
  );
end;
$$;

create function api.list_employees(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_employees(query)
$$;

create function api.list_employee_options(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_employee_options(query)
$$;

create function api.get_employee(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_employee(id)
$$;

revoke all on app.employee_v, app.pay_plan_v from public, anon, authenticated;

revoke execute on function
  app.to_employee(app.employee_v),
  app.to_pay_plan(app.pay_plan_v),
  app.list_pay_plans(uuid),
  app.plan_in_effect(uuid, date),
  app.plan_on(app.pay_plan_v[], date),
  app.working_days(date, date, app.pay_plan_v[]),
  app.pto_balance(uuid, integer),
  app.get_employee_detail(uuid)
from public, anon, authenticated;

revoke execute on function
  app.get_employee(uuid),
  app.list_employees(jsonb),
  app.list_employee_options(jsonb),
  api.list_employees(jsonb),
  api.list_employee_options(jsonb),
  api.get_employee(uuid)
from public, anon;

grant execute on function
  app.get_employee(uuid),
  app.list_employees(jsonb),
  app.list_employee_options(jsonb),
  api.list_employees(jsonb),
  api.list_employee_options(jsonb),
  api.get_employee(uuid)
to authenticated;

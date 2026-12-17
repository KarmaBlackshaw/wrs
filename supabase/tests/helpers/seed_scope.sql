create function pg_temp.use_own_seed_scope()
returns text
language plpgsql
as $$
declare
  scope text := left(gen_random_uuid()::text, 8);
  reference_employee_ids uuid[] := array(select seed.id(1, n) from generate_series(1, 7) as n);
  reference_customer_ids uuid[] := array(select seed.id(3, n) from generate_series(1, 15) as n);
begin
  insert into seed.scope_excluded (id)
  select e.id from public.employees e
  union
  select c.id from public.customers c
  on conflict (id) do nothing;

  perform set_config('wrs.seed_scope', scope, true);

  perform app.auth_user_create(seed.scoped(e.id), e.username || '-' || scope, 'pass-' || scope)
  from public.employees e
  where e.id = any (reference_employee_ids);

  insert into public.employees (id, username, phone, active, hire_date, first_name, last_name, role_id)
  select seed.scoped(e.id), e.username || '-' || scope, e.phone, e.active, e.hire_date, e.first_name, e.last_name, e.role_id
  from public.employees e
  where e.id = any (reference_employee_ids);

  insert into public.employee_permission_overrides (employee_id, permission, effect)
  select seed.scoped(o.employee_id), o.permission, o.effect
  from public.employee_permission_overrides o
  where o.employee_id = any (reference_employee_ids);

  insert into public.pay_plans (
    id, employee_id, frequency, rate_basis, base_rate, quota, incentive_per_container, deduction_cap_pct,
    effective_from, effective_to, rest_weekday, pto_days_override, max_loan_amount_override
  )
  select
    seed.scoped(p.id), seed.scoped(p.employee_id), p.frequency, p.rate_basis, p.base_rate, p.quota, p.incentive_per_container, p.deduction_cap_pct,
    p.effective_from, p.effective_to, p.rest_weekday, p.pto_days_override, p.max_loan_amount_override
  from public.pay_plans p
  where p.employee_id = any (reference_employee_ids);

  insert into public.customers (
    id, created_at, updated_at, first_name, last_name, phone, address, rider_id, status, delivery_interval_days,
    credit_enabled, credit_limit, deposit_waived, customer_type
  )
  select
    seed.scoped(c.id), c.created_at, c.updated_at, c.first_name, c.last_name, seed.scoped_phone(c.phone), c.address, seed.scoped(c.rider_id), c.status, c.delivery_interval_days,
    c.credit_enabled, c.credit_limit, c.deposit_waived, c.customer_type
  from public.customers c
  where c.id = any (reference_customer_ids);

  insert into public.customer_ownerships (id, created_at, updated_at, customer_id, rider_id, event, by_employee_id)
  select seed.scoped(o.id), o.created_at, o.updated_at, seed.scoped(o.customer_id), seed.scoped(o.rider_id), o.event, seed.scoped(o.by_employee_id)
  from public.customer_ownerships o
  where o.customer_id = any (reference_customer_ids);

  insert into public.customer_prices (customer_id, product_id, amount, effective_from)
  select seed.scoped(p.customer_id), p.product_id, p.amount, p.effective_from
  from public.customer_prices p
  where p.customer_id = any (reference_customer_ids);

  return scope;
end;
$$;

create function pg_temp.clear_pay_runs(frequencies public.pay_frequency[])
returns void
language plpgsql
as $$
declare
  run_ids uuid[] := array(select r.id from public.pay_runs r where r.frequency = any (clear_pay_runs.frequencies));
begin
  update public.installments i set pay_run_id = null where i.pay_run_id = any (run_ids);
  update public.shortages s set deducted_run_id = null where s.deducted_run_id = any (run_ids);
  update public.shortages s set excluded_run_id = null where s.excluded_run_id = any (run_ids);
  delete from public.pay_line_adjustments a where a.run_id = any (run_ids);
  delete from public.pay_lines l where l.run_id = any (run_ids);
  delete from public.pay_runs r where r.id = any (run_ids);
end;
$$;

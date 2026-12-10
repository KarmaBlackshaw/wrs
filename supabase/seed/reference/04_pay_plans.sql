insert into public.pay_plans (
  id, employee_id, frequency, rate_basis, base_rate, quota, incentive_per_container, rest_weekday, effective_from
)
select
  p.id, p.employee_id, p.frequency::public.pay_frequency, p.rate_basis::public.pay_plan_rate_basis,
  p.base_rate, p.quota, p.incentive_per_container, p.rest_weekday, p.effective_from::date
from (
  values
    (seed.id(2, 1), seed.id(1, 1), 'semi_monthly', 'per_period', 1500000, null::int, null::int, null::smallint, '2026-01-01'),
    (seed.id(2, 2), seed.id(1, 2), 'semi_monthly', 'per_period', 45000, null, null, 0, '2026-01-01'),
    (seed.id(2, 3), seed.id(1, 3), 'daily', 'per_day', 55000, 100, 500, 0, '2026-01-01'),
    (seed.id(2, 4), seed.id(1, 4), 'daily', 'per_day', 55000, 100, 500, 0, '2026-01-01'),
    (seed.id(2, 5), seed.id(1, 5), 'semi_monthly', 'per_period', 40000, null, null, 0, '2026-01-01'),
    (seed.id(2, 6), seed.id(1, 6), 'semi_monthly', 'per_period', 38000, null, null, 0, '2026-01-01'),
    (seed.id(2, 7), seed.id(1, 7), 'daily', 'per_day', 55000, 100, 500, 0, '2026-06-15')
) as p (id, employee_id, frequency, rate_basis, base_rate, quota, incentive_per_container, rest_weekday, effective_from)
on conflict (id) do nothing;

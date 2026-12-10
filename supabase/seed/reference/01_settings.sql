insert into public.settings (key, value, effective_from)
select s.key, s.value, '2024-12-31T16:00:00.000Z'::timestamptz
from (
  values
    ('rider.dailyQuota', '100'::jsonb),
    ('rider.incentivePerContainer', '500'::jsonb),
    ('pay.frequency', '"semi_monthly"'::jsonb),
    ('pay.baseRate', '{"rider": 55000, "cashier": 45000, "washer": 40000, "helper": 38000}'::jsonb),
    ('pay.deductionCapPct', '30'::jsonb),
    ('loan.interestRatePct', '2'::jsonb),
    ('loan.interestMethod', '"flat"'::jsonb),
    ('loan.maxAmount', '1000000'::jsonb),
    ('loan.maxTermMonths', '6'::jsonb),
    ('customer.creditLimit', '50000'::jsonb),
    ('void.approvalThreshold', '50000'::jsonb),
    ('water.tdsRangePpm', '{"min": 0, "max": 10}'::jsonb),
    ('labTest.reminderDays', '7'::jsonb),
    ('digest.sendTime', '"20:00"'::jsonb),
    ('pto.daysPerYear', '5'::jsonb)
) as s (key, value)
on conflict (key, effective_from) do nothing;

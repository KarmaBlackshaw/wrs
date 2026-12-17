create or replace function seed.hook_payroll_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  total_days int := cardinality(p_dates);
  period_days int;
  freq text;
  period record;
  created jsonb;
begin
  if total_days < 3 then
    raise exception 'history window too short for payroll periods';
  end if;

  period_days := case when total_days >= 31 then 15 else greatest(1, floor(total_days::numeric / 3)::int) end;

  foreach freq in array array['daily', 'semi_monthly'] loop
    for period in
      select p.period_start, p.period_end, p.is_final
      from (
        values
          (1, p_dates[1], p_dates[period_days], true),
          (2, p_dates[period_days + 1], p_dates[period_days * 2], true),
          (3, p_dates[period_days * 2 + 1], p_dates[total_days], false)
      ) as p (ord, period_start, period_end, is_final)
      order by p.ord
    loop
      if period.period_start is null or period.period_end is null then
        raise exception 'history window too short for payroll periods';
      end if;

      perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(period.period_end, '20:00'));

      created := app.create_pay_run(
        jsonb_build_object(
          'frequency', freq,
          'periodStart', period.period_start::text,
          'periodEnd', period.period_end::text
        )
      );

      if period.is_final then
        perform app.finalize_pay_run((created ->> 'id')::uuid);
      end if;
    end loop;
  end loop;
end;
$$;

revoke all on function seed.hook_payroll_after(date[], date) from public, anon, authenticated;

select seed.register_hook(15, 'payroll', null, 'seed.hook_payroll_after(date[], date)');

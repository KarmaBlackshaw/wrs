create or replace function seed.hook_credit_adjustments_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  customer_id uuid;
  owed bigint;
  n integer := 0;
  adjustment_id uuid;
  amount integer;
  reason text;
begin
  perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_dates[greatest(1, cardinality(p_dates) - 1)], '09:30'));

  for customer_id, owed in
    select c.id, (app.get_customer(c.id) ->> 'creditBalance')::bigint
    from public.customers c
    where c.credit_enabled and seed.in_scope(c.id)
    order by c.id
  loop
    continue when owed <= 0;

    n := n + 1;

    exit when n > 3;

    adjustment_id := seed.scoped_id(60, n);

    continue when exists (select 1 from public.credit_adjustments a where a.id = adjustment_id);

    if n = 2 then
      amount := -least(owed, 100)::integer;
      reason := 'Goodwill discount';
    elsif n = 3 then
      amount := 50;
      reason := 'Re-delivery fee';
    else
      amount := 25;
      reason := 'Late payment fee';
    end if;

    perform app.create_credit_adjustment(jsonb_build_object(
      'id', adjustment_id,
      'customerId', customer_id,
      'amount', amount,
      'reason', reason
    ));
  end loop;
end;
$$;

revoke all on function seed.hook_credit_adjustments_after(date[], date) from public, anon, authenticated;

select seed.register_hook(50, 'credit_adjustments', null, 'seed.hook_credit_adjustments_after(date[], date)');

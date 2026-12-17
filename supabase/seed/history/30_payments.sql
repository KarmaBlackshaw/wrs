create or replace function seed.hook_payments_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  customer_id uuid;
  owed bigint;
  amount bigint;
begin
  for customer_id in
    select c.id
    from public.customers c
    where c.credit_enabled and seed.in_scope(c.id)
    order by c.id
  loop
    perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, seed.clock(seed.between(3, 10 * 60, 17 * 60))));
    owed := (app.get_customer(customer_id) ->> 'creditBalance')::bigint;

    if owed > 0 and seed.rand(3) < 0.2 then
      if seed.rand(3) < 0.6 then
        amount := owed;
      else
        amount := greatest(100, app.js_round(owed::numeric / 200) * 100);
      end if;

      perform app.record_payment(jsonb_build_object(
        'id', seed.next_id(seed.id_group('payment')),
        'customerId', customer_id,
        'amount', amount,
        'method', seed.pick(3, array['cash', 'cash', 'e_wallet'])
      ));
    end if;
  end loop;
end;
$$;

revoke all on function seed.hook_payments_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(3, 'payments', 'seed.hook_payments_day(date, boolean, uuid)');

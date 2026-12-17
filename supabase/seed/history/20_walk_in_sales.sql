create or replace function seed.hook_walk_in_sales_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  customer_ids uuid[] := array(select c.id from public.customers c where seed.in_scope(c.id) order by c.id);
  sale_count int;
  times int[] := '{}';
  sale_time int;
  customer_id uuid;
  customer jsonb;
  qty int;
  max_qty int;
  qtys int[];
  option_index int;
  product_ids uuid[] := array[seed.id(4, 5), seed.id(4, 6), seed.id(4, 2), seed.id(4, 1), seed.id(4, 1), seed.id(4, 6), seed.id(4, 2), seed.id(4, 5)];
  option_starts int[] := array[1, 2, 3, 4, 5, 7];
  option_ends int[] := array[1, 2, 3, 4, 6, 8];
  lines jsonb;
  quote jsonb;
  amount bigint;
  can_credit boolean;
  payment_type text;
  body jsonb;
begin
  sale_count := seed.between(2, 6, 12);

  for i in 1..sale_count loop
    times := times || seed.between(2, 8 * 60, 18 * 60);
  end loop;

  times := array(select t from unnest(times) as t order by t);

  foreach sale_time in array times loop
    perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, seed.clock(sale_time)));
    customer_id := null;

    if seed.rand(2) < 0.35 then
      customer_id := customer_ids[1 + floor(seed.rand(2) * cardinality(customer_ids))::int];
    end if;

    if customer_id is not null then
      customer := app.get_customer(customer_id);
      qty := seed.between(2, 1, 2);
      lines := jsonb_build_array(jsonb_build_object(
        'productId', seed.id(4, 1),
        'qty', qty,
        'borrowed', qty,
        'returned', least(coalesce((customer -> 'heldByType' ->> 'round')::int, 0), qty)
      ));
      quote := app.quote_sale(jsonb_build_object('customerId', customer_id, 'lines', lines, 'paymentType', 'cash'));
      amount := (quote ->> 'amount')::bigint;
      can_credit := (customer ->> 'creditEnabled')::boolean
        and customer ->> 'creditLimit' is not null
        and (customer ->> 'creditBalance')::bigint + amount <= (customer ->> 'creditLimit')::bigint;
      payment_type := 'cash';

      if can_credit then
        if seed.rand(2) < 0.4 then
          payment_type := 'credit';
        end if;
      end if;

      body := jsonb_build_object('customerId', customer_id, 'lines', lines, 'paymentType', payment_type);

      if (quote ->> 'depositDue')::bigint > 0 then
        body := body || jsonb_build_object('deposit', jsonb_build_object('method', 'cash', 'lines', quote -> 'depositLines'));
      end if;
    else
      qtys := '{}';

      foreach max_qty in array array[6, 3, 2, 3, 2, 2, 2, 4] loop
        qtys := qtys || seed.between(2, 1, max_qty);
      end loop;

      option_index := 1 + floor(seed.rand(2) * 6)::int;

      select jsonb_agg(jsonb_build_object('productId', product_ids[g], 'qty', qtys[g], 'borrowed', 0, 'returned', 0) order by g)
      into lines
      from generate_series(option_starts[option_index], option_ends[option_index]) as g;

      payment_type := seed.pick(2, array['cash', 'cash', 'cash', 'e_wallet']);
      body := jsonb_build_object('lines', lines, 'paymentType', payment_type);
    end if;

    perform app.record_sale(body);
  end loop;
end;
$$;

revoke all on function seed.hook_walk_in_sales_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(2, 'walk_in_sales', 'seed.hook_walk_in_sales_day(date, boolean, uuid)');

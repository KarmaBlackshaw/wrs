create or replace function seed.hook_expenses_day(p_day date, p_is_today boolean, p_session_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  day_index int := coalesce(array_position(seed.window(), p_day), 0) - 1;
  drawer_option int;
begin
  perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_day, '12:00'));

  if day_index % 15 = 1 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 8), 'amount', 15000 * 100, 'note', 'Monthly rent'));
  end if;

  if day_index % 15 = 7 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 2), 'amount', seed.between(7, 6000, 9000) * 100, 'note', 'Meralco bill'));
  end if;

  if day_index % 10 = 4 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 3), 'amount', seed.between(7, 800, 1500) * 100, 'note', 'Source water delivery'));
  end if;

  if day_index = 12 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 1), 'amount', 1800 * 100, 'consumableId', seed.id(5, 1), 'qty', 500, 'note', 'Caps restock'));
  end if;

  if day_index = 13 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 1), 'amount', 1200 * 100, 'consumableId', seed.id(5, 2), 'qty', 400, 'note', 'Seals restock'));
  end if;

  if day_index = 30 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 1), 'amount', 1800 * 100, 'consumableId', seed.id(5, 1), 'qty', 500, 'note', 'Caps restock'));
  end if;

  if seed.rand(7) < 0.05 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 5), 'amount', seed.between(7, 300, 1500) * 100, 'note', 'Pump repair'));
  end if;

  perform seed.act(seed.scoped_id(1, 2), 'cashier', seed.at(p_day, '11:00'));

  if day_index = 20 then
    perform app.create_expense(jsonb_build_object('categoryId', seed.id(8, 1), 'amount', 480 * 100, 'consumableId', seed.id(5, 7), 'qty', 2, 'note', 'Sanitizer'));

    return;
  end if;

  if seed.rand(7) < 0.25 then
    drawer_option := seed.pick(7, array[1, 2, 3]);

    perform app.create_expense(jsonb_build_object(
      'categoryId', (array[seed.id(8, 4), seed.id(8, 9), seed.id(8, 9)])[drawer_option],
      'amount', seed.between(7, 50, 400) * 100,
      'note', (array['Delivery fuel', 'Cleaning supplies', 'Ice bags'])[drawer_option]
    ));
  end if;
end;
$$;

revoke all on function seed.hook_expenses_day(date, boolean, uuid) from public, anon, authenticated;

select seed.register_hook(7, 'expenses', 'seed.hook_expenses_day(date, boolean, uuid)');

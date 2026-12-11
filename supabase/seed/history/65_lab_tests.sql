create or replace function seed.hook_lab_tests_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  test record;
  uploaded jsonb;
begin
  for test in
    select *
    from (
      values
        (1, 'Bacteriological (coliform)', p_dates[3], 'Negative, safe to drink', p_today + 5),
        (2, 'Physical-chemical', p_dates[31], 'Within standards', p_today + 60)
    ) as t (file_n, type, test_date, result, next_due)
    order by t.file_n
  loop
    continue when test.test_date is null;

    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(test.test_date, '10:00'));
    uploaded := app.create_file(jsonb_build_object('id', seed.scoped_id(34, test.file_n), 'originalName', test.type || '.pdf'));

    perform app.create_lab_test(jsonb_build_object(
      'type', test.type,
      'date', test.test_date,
      'result', test.result,
      'fileId', uploaded ->> 'id',
      'nextDue', test.next_due
    ));
  end loop;
end;
$$;

revoke all on function seed.hook_lab_tests_after(date[], date) from public, anon, authenticated;

select seed.register_hook(8, 'lab_tests', null, 'seed.hook_lab_tests_after(date[], date)');

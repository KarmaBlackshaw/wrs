create or replace function seed.hook_loans_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  last_index int := cardinality(p_dates);
  entry record;
  loan jsonb;
  file_id uuid;
  release_count int := 0;
begin
  for entry in
    select l.actor_id, l.active_role, l.days_ago, l.body, l.decision, l.reason
    from (
      values
        (1, seed.scoped_id(1, 4), 'rider', 20, '{"type": "loan", "principal": 300000, "termMonths": 3}'::jsonb, 'release', null),
        (2, seed.scoped_id(1, 2), 'cashier', 8, '{"type": "advance", "principal": 100000}'::jsonb, 'release', null),
        (3, seed.scoped_id(1, 7), 'rider', 12, '{"type": "advance", "principal": 250000}'::jsonb, 'reject', 'Already has an advance this pay period'),
        (4, seed.scoped_id(1, 3), 'rider', 0, '{"type": "advance", "principal": 150000}'::jsonb, null, null),
        (5, seed.scoped_id(1, 2), 'cashier', 0, '{"type": "loan", "principal": 500000, "termMonths": 6}'::jsonb, null, null)
    ) as l (position, actor_id, active_role, days_ago, body, decision, reason)
    order by l.position
  loop
    perform seed.act(entry.actor_id, entry.active_role, seed.at(p_dates[greatest(1, last_index - entry.days_ago)], '08:30'));
    loan := app.request_loan(entry.body);

    if entry.decision is null then
      continue;
    end if;

    perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_dates[greatest(1, last_index - entry.days_ago + 1)], '10:00'));

    if entry.decision = 'reject' then
      perform app.reject_loan((loan ->> 'id')::uuid, jsonb_build_object('reason', entry.reason));

      continue;
    end if;

    release_count := release_count + 1;
    file_id := seed.scoped_id(seed.id_group('file'), 2 + release_count);

    perform app.create_file(jsonb_build_object('id', file_id, 'originalName', 'IOU ' || (loan ->> 'employeeName') || '.pdf'));
    perform app.release_loan((loan ->> 'id')::uuid, jsonb_build_object('authorizationFileId', file_id));
  end loop;
end;
$$;

revoke all on function seed.hook_loans_after(date[], date) from public, anon, authenticated;

select seed.register_hook(11, 'loans', null, 'seed.hook_loans_after(date[], date)');

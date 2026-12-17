create or replace function seed.hook_absences_create(p_employee_id uuid, p_from date, p_to date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  body jsonb := jsonb_build_object('employeeId', p_employee_id, 'from', p_from, 'to', p_to);
  proposal jsonb;
begin
  perform seed.act(seed.scoped_id(1, 1), 'owner', seed.at(p_from, '06:30'));

  proposal := app.preview_absence(body);

  perform app.create_absence(
    body || jsonb_build_object(
      'coverage',
      coalesce(
        (
          select jsonb_agg(jsonb_build_object('customerId', a.item -> 'customerId', 'coveringRiderId', a.item -> 'coveringRiderId') order by a.n)
          from jsonb_array_elements(proposal -> 'assignments') with ordinality as a (item, n)
        ),
        '[]'::jsonb
      )
    )
  );
end;
$$;

create or replace function seed.hook_absences_after(p_dates date[], p_today date)
returns void
language plpgsql
set search_path = ''
as $$
declare
  past_sunday date;
begin
  select d.day into past_sunday
  from unnest(p_dates[1:greatest(cardinality(p_dates) - 3, 0)]) with ordinality as d (day, n)
  where extract(dow from d.day) = 0
  order by d.n desc
  limit 1;

  if past_sunday is not null then
    perform seed.hook_absences_create(seed.scoped_id(1, 3), past_sunday, past_sunday);
  end if;

  perform seed.hook_absences_create(seed.scoped_id(1, 4), p_today, p_today + 1);
end;
$$;

revoke all on function
  seed.hook_absences_create(uuid, date, date),
  seed.hook_absences_after(date[], date)
from public, anon, authenticated;

select seed.register_hook(12, 'absences', null, 'seed.hook_absences_after(date[], date)');

create function app.absence_input(body jsonb, has_coverage boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  absent_id uuid;
  from_text text;
  to_text text;
  coverage jsonb := '[]'::jsonb;
  entry jsonb;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  absent_id := app.require_uuid(body -> 'employeeId', 'employeeId');

  from_text := case when jsonb_typeof(body -> 'from') = 'string' then body ->> 'from' end;

  if from_text is null or not app.is_iso_date(from_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'from'));
  end if;

  to_text := case when jsonb_typeof(body -> 'to') = 'string' then body ->> 'to' end;

  if to_text is null or not app.is_iso_date(to_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'to'));
  end if;

  if has_coverage then
    if jsonb_typeof(body -> 'coverage') is distinct from 'array' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'coverage'));
    end if;

    for entry in select e.item from jsonb_array_elements(body -> 'coverage') as e (item) loop
      if jsonb_typeof(entry) is distinct from 'object'
        or jsonb_typeof(entry -> 'customerId') is distinct from 'string'
        or not app.is_uuid(entry ->> 'customerId')
        or jsonb_typeof(entry -> 'coveringRiderId') is distinct from 'string'
        or not app.is_uuid(entry ->> 'coveringRiderId') then
        perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'coverage'));
      end if;

      coverage := coverage || jsonb_build_array(
        jsonb_build_object('customerId', entry ->> 'customerId', 'coveringRiderId', entry ->> 'coveringRiderId')
      );
    end loop;
  end if;

  if from_text::date > to_text::date then
    perform app.raise_error(422, 'validation', 'The absence must end on or after its first day.', jsonb_build_object('field', 'to'));
  end if;

  return jsonb_build_object('employeeId', absent_id, 'from', from_text, 'to', to_text, 'coverage', coverage);
end;
$$;

create function app.covering_riders(employee_id uuid, first_day date, last_day date)
returns table (seq integer, id uuid, name text)
language sql
stable
set search_path = ''
as $$
  select
    (row_number() over (order by e.last_name collate "und-x-icu", e.first_name collate "und-x-icu", e.id))::integer,
    e.id,
    app.full_name(e.first_name, e.last_name)
  from public.employees e
  where e.active
    and exists (select 1 from public.employee_roles er where er.employee_id = e.id and er.role = 'rider')
    and e.id <> covering_riders.employee_id
    and not exists (
      select 1
      from public.absences a
      where a.employee_id = e.id
        and a."from" <= covering_riders.last_day
        and a."to" >= covering_riders.first_day
    )
    and (app.plan_in_effect(e.id, covering_riders.first_day)).rest_weekday
      is distinct from extract(dow from covering_riders.first_day)::smallint
  order by 1
$$;

create function app.preview_absence(body jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  input jsonb;
  absent_id uuid;
  first_day date;
  last_day date;
  due jsonb;
  riders jsonb;
  rider_count integer;
begin
  perform app.require_role('owner');

  input := app.absence_input(body, false);
  absent_id := (input ->> 'employeeId')::uuid;
  first_day := (input ->> 'from')::date;
  last_day := (input ->> 'to')::date;

  if not exists (select 1 from public.employees e where e.id = absent_id) then
    perform app.raise_error(422, 'reference.not_found', 'Employee not found.', jsonb_build_object('field', 'employeeId'));
  end if;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', c.id, 'name', c.first_name || ' ' || c.last_name) order by c.id),
    '[]'::jsonb
  )
  into due
  from public.customers c
  join app.customer_balances_v b on b.customer_id = c.id
  where c.rider_id = absent_id
    and (b.next_due_on is null or b.next_due_on <= last_day);

  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name) order by r.seq), '[]'::jsonb)
  into riders
  from app.covering_riders(absent_id, first_day, last_day) r;

  rider_count := jsonb_array_length(riders);

  if jsonb_array_length(due) > 0 and rider_count = 0 then
    perform app.raise_error(
      409,
      'conflict',
      'No other rider is working that day.',
      jsonb_build_object('customers', jsonb_array_length(due))
    );
  end if;

  return jsonb_build_object(
    'assignments',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'customerId', d.item -> 'id',
            'customerName', d.item -> 'name',
            'coveringRiderId', r.item -> 'id',
            'coveringRiderName', r.item -> 'name'
          )
          order by d.n
        )
        from jsonb_array_elements(due) with ordinality as d (item, n)
        join jsonb_array_elements(riders) with ordinality as r (item, n) on r.n = (d.n - 1) % rider_count + 1
      ),
      '[]'::jsonb
    ),
    'riders', riders
  );
end;
$$;

create function app.create_absence(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor;
  input jsonb;
  absent_id uuid;
  first_day date;
  last_day date;
  coverage jsonb;
  overlap record;
  customer_ids text[];
  missing_customer text;
  missing_rider text;
  new_absence_id uuid := gen_random_uuid();
  plans app.pay_plan_v[];
begin
  actor := app.require_role('owner');

  input := app.absence_input(body, true);
  absent_id := (input ->> 'employeeId')::uuid;
  first_day := (input ->> 'from')::date;
  last_day := (input ->> 'to')::date;
  coverage := input -> 'coverage';

  perform 1 from public.employees e where e.id = absent_id for update;

  if not found then
    perform app.raise_error(422, 'reference.not_found', 'Employee not found.', jsonb_build_object('field', 'employeeId'));
  end if;

  select a.id, a."from", a."to"
  into overlap
  from public.absences a
  where a.employee_id = absent_id and a."from" <= last_day and a."to" >= first_day
  order by a."from", a.id
  limit 1;

  if found then
    perform app.raise_error(
      409,
      'conflict',
      'This employee is already absent on some of these days.',
      jsonb_build_object('absenceId', overlap.id, 'from', overlap."from", 'to', overlap."to")
    );
  end if;

  customer_ids := array(select e.item ->> 'customerId' from jsonb_array_elements(coverage) as e (item));

  if cardinality(customer_ids) <> (select count(distinct x) from unnest(customer_ids) as x) then
    perform app.raise_error(422, 'validation', 'A customer can only be covered by one rider.', jsonb_build_object('field', 'coverage'));
  end if;

  select e.item ->> 'customerId'
  into missing_customer
  from jsonb_array_elements(coverage) with ordinality as e (item, n)
  where not exists (
    select 1 from public.customers c where c.rider_id = absent_id and c.id::text = e.item ->> 'customerId'
  )
  order by e.n
  limit 1;

  if found then
    perform app.raise_error(
      422,
      'reference.not_found',
      'This customer isn''t assigned to the absent rider.',
      jsonb_build_object('field', 'coverage', 'customerId', missing_customer)
    );
  end if;

  select e.item ->> 'coveringRiderId'
  into missing_rider
  from jsonb_array_elements(coverage) with ordinality as e (item, n)
  where not exists (
    select 1 from app.covering_riders(absent_id, first_day, last_day) r where r.id::text = e.item ->> 'coveringRiderId'
  )
  order by e.n
  limit 1;

  if found then
    perform app.raise_error(
      422,
      'reference.not_found',
      'The selected rider can''t cover that day.',
      jsonb_build_object('field', 'coverage', 'coveringRiderId', missing_rider)
    );
  end if;

  insert into public.absences (id, employee_id, "from", "to", created_by)
  values (new_absence_id, absent_id, first_day, last_day, actor.id);

  insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id)
  select new_absence_id, (e.item ->> 'customerId')::uuid, (e.item ->> 'coveringRiderId')::uuid
  from jsonb_array_elements(coverage) as e (item);

  plans := array(select p from app.list_pay_plans(absent_id) p);

  return (
    select app.camel_keys(jsonb_build_object(
      'id', a.id,
      'employee_id', a.employee_id,
      'employee_name', app.full_name(e.first_name, e.last_name),
      'from', a."from",
      'to', a."to",
      'days', app.working_days(a."from", a."to", plans),
      'created_by_name', app.full_name(c.first_name, c.last_name),
      'created_at', app.iso(a.created_at)
    ))
    from public.absences a
    join public.employees e on e.id = a.employee_id
    join public.employees c on c.id = a.created_by
    where a.id = new_absence_id
  );
end;
$$;

create function api.preview_absence(body jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.preview_absence(body)
$$;

create function api.create_absence(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_absence(body)
$$;

revoke execute on function
  app.absence_input(jsonb, boolean),
  app.covering_riders(uuid, date, date)
from public, anon, authenticated;

revoke execute on function
  app.preview_absence(jsonb),
  app.create_absence(jsonb),
  api.preview_absence(jsonb),
  api.create_absence(jsonb)
from public, anon;

grant execute on function
  app.preview_absence(jsonb),
  app.create_absence(jsonb),
  api.preview_absence(jsonb),
  api.create_absence(jsonb)
to authenticated;

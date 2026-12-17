create function app.password_input(body jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'password') is distinct from 'string' or char_length(body ->> 'password') < 8 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'password'));
  end if;

  return body ->> 'password';
end;
$$;

create function app.employee_input(
  body jsonb,
  is_update boolean,
  out first_name text,
  out last_name text,
  out phone text,
  out has_phone boolean,
  out username text,
  out password text,
  out roles public.role[],
  out is_active boolean,
  out hire_date date
)
language plpgsql
stable
set search_path = ''
as $$
declare
  field text;
  value jsonb;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  foreach field in array case when is_update then array['firstName', 'lastName', 'phone'] else array['firstName', 'lastName', 'phone', 'username'] end loop
    value := body -> field;

    if value is null and (is_update or field = 'phone') then
      continue;
    end if;

    if jsonb_typeof(value) is distinct from 'string'
      or char_length(app.js_trim(value #>> '{}')) not between (case field when 'phone' then 0 else 1 end) and (case field when 'phone' then 32 when 'username' then 64 else 255 end) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
    end if;
  end loop;

  if not is_update then
    password := app.password_input(body);
  end if;

  value := body -> 'roles';

  if not (value is null and is_update)
    and (case
      when jsonb_typeof(value) is distinct from 'array' then true
      when jsonb_array_length(value) = 0 then true
      else exists (
        select 1
        from jsonb_array_elements(value) as r (item)
        where jsonb_typeof(r.item) <> 'string' or not (r.item #>> '{}') = any (enum_range(null::public.role)::text[])
      )
    end) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'roles'));
  end if;

  if is_update and body -> 'active' is not null and jsonb_typeof(body -> 'active') <> 'boolean' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
  end if;

  value := body -> 'hireDate';

  if not (value is null and is_update)
    and (jsonb_typeof(value) is distinct from 'string' or not app.is_iso_date(value #>> '{}')) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'hireDate'));
  end if;

  first_name := app.js_trim(body ->> 'firstName');
  last_name := app.js_trim(body ->> 'lastName');
  has_phone := body -> 'phone' is not null;
  phone := nullif(app.js_trim(body ->> 'phone'), '');
  username := case when not is_update then app.js_trim(body ->> 'username') end;
  roles := case
    when body -> 'roles' is not null then array(
      select (r.item #>> '{}')::public.role
      from jsonb_array_elements(body -> 'roles') with ordinality as r (item, n)
      order by r.n
    )
  end;
  is_active := case when is_update then (body ->> 'active')::boolean end;
  hire_date := (body ->> 'hireDate')::date;
end;
$$;

create function app.lock_employee(id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform 1
  from public.employees e
  where e.id = lock_employee.id
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;
end;
$$;

create function app.create_employee(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  input record;
  new_employee_id uuid := gen_random_uuid();
  clash text;
begin
  perform app.require_role('owner');

  select * into input from app.employee_input(body, false);

  begin
    perform app.auth_user_create(new_employee_id, input.username, input.password);
  exception
    when unique_violation then
      get stacked diagnostics clash = constraint_name;
      if clash <> 'users_email_partial_key' then
        raise;
      end if;
  end;

  insert into public.employees (id, username, phone, active, hire_date, first_name, last_name)
  values (new_employee_id, input.username, input.phone, true, input.hire_date, input.first_name, input.last_name);

  insert into public.employee_roles (employee_id, role)
  select new_employee_id, r.role
  from unnest(input.roles) as r (role);

  return (select app.to_employee(v) from app.employee_v v where v.id = new_employee_id);
end;
$$;

create function app.update_employee(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  input record;
begin
  perform app.require_role('owner');

  select * into input from app.employee_input(body, true);

  perform 1
  from public.employee_roles er
  where er.role = 'owner'
  for update;

  perform app.lock_employee(update_employee.id);

  update public.employees e
  set
    first_name = coalesce(input.first_name, e.first_name),
    last_name = coalesce(input.last_name, e.last_name),
    phone = case when input.has_phone then input.phone else e.phone end,
    active = coalesce(input.is_active, e.active),
    hire_date = coalesce(input.hire_date, e.hire_date)
  where e.id = update_employee.id;

  if input.roles is not null then
    delete from public.employee_roles er where er.employee_id = update_employee.id;

    insert into public.employee_roles (employee_id, role)
    select update_employee.id, r.role
    from unnest(input.roles) as r (role);
  end if;

  if not exists (
    select 1
    from public.employee_roles er
    join public.employees e on e.id = er.employee_id
    where er.role = 'owner' and e.active
  ) then
    perform app.raise_error(409, 'employee.last_owner', 'At least one active owner is required.');
  end if;

  return (select app.to_employee(v) from app.employee_v v where v.id = update_employee.id);
end;
$$;

create function app.set_employee_password(id uuid, body jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  password text;
begin
  perform app.require_role('owner');

  password := app.password_input(body);

  perform app.lock_employee(set_employee_password.id);

  perform app.auth_user_set_password(set_employee_password.id, password);
end;
$$;

create function app.create_pay_plan(employee_id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  spec record;
  effective_from_text text := body ->> 'effectiveFrom';
  plan_start date;
  latest app.pay_plan_v;
  new_plan_id uuid := gen_random_uuid();
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if jsonb_typeof(body -> 'frequency') is distinct from 'string' or not (body ->> 'frequency') = any (enum_range(null::public.pay_frequency)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'frequency'));
  end if;

  if jsonb_typeof(body -> 'rateBasis') is distinct from 'string' or not (body ->> 'rateBasis') = any (enum_range(null::public.pay_plan_rate_basis)::text[]) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'rateBasis'));
  end if;

  for spec in
    select *
    from (
      values
        ('baseRate', 2147483647::numeric, true, true),
        ('quota', 2147483647, true, false),
        ('incentivePerContainer', 2147483647, true, false),
        ('deductionCapPct', 100, false, false),
        ('restWeekday', 6, true, false),
        ('ptoDaysOverride', 32767, true, false),
        ('maxLoanAmountOverride', 2147483647, true, false)
    ) as s (field, max_value, is_integer, is_required)
  loop
    if (spec.is_required or body -> spec.field is not null)
      and not app.is_json_number(body -> spec.field, 0, spec.max_value, spec.is_integer) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', spec.field));
    end if;
  end loop;

  if jsonb_typeof(body -> 'effectiveFrom') is distinct from 'string'
    or not app.is_iso_date(effective_from_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'effectiveFrom'));
  end if;

  plan_start := effective_from_text::date;

  perform app.lock_employee(create_pay_plan.employee_id);

  select * into latest
  from app.list_pay_plans(create_pay_plan.employee_id)
  limit 1;

  if latest.id is not null and latest.effective_from >= plan_start then
    perform app.raise_error(
      409,
      'conflict',
      'A pay plan already starts on or after this date.',
      jsonb_build_object('effectiveFrom', latest.effective_from)
    );
  end if;

  if latest.id is not null and latest.effective_to is null then
    update public.pay_plans pp
    set effective_to = plan_start - 1
    where pp.id = latest.id;
  end if;

  insert into public.pay_plans (
    id, employee_id, frequency, rate_basis, base_rate, quota, incentive_per_container,
    deduction_cap_pct, rest_weekday, pto_days_override, max_loan_amount_override, effective_from
  ) values (
    new_plan_id,
    create_pay_plan.employee_id,
    (body ->> 'frequency')::public.pay_frequency,
    (body ->> 'rateBasis')::public.pay_plan_rate_basis,
    (body ->> 'baseRate')::numeric::integer,
    (body ->> 'quota')::numeric::integer,
    (body ->> 'incentivePerContainer')::numeric::integer,
    (body ->> 'deductionCapPct')::numeric,
    (body ->> 'restWeekday')::numeric::smallint,
    (body ->> 'ptoDaysOverride')::numeric::smallint,
    (body ->> 'maxLoanAmountOverride')::numeric::integer,
    plan_start
  );

  return (select app.to_pay_plan(p) from app.pay_plan_v p where p.id = new_plan_id);
end;
$$;

create function api.create_employee(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_employee(body)
$$;

create function api.update_employee(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_employee(id, body)
$$;

create function api.set_employee_password(id uuid, body jsonb)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.set_employee_password(id, body)
$$;

create function api.create_pay_plan(employee_id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_pay_plan(employee_id, body)
$$;

revoke execute on function
  app.password_input(jsonb),
  app.employee_input(jsonb, boolean),
  app.lock_employee(uuid)
from public, anon, authenticated;

revoke execute on function
  app.create_employee(jsonb),
  app.update_employee(uuid, jsonb),
  app.set_employee_password(uuid, jsonb),
  app.create_pay_plan(uuid, jsonb),
  api.create_employee(jsonb),
  api.update_employee(uuid, jsonb),
  api.set_employee_password(uuid, jsonb),
  api.create_pay_plan(uuid, jsonb)
from public, anon;

grant execute on function
  app.create_employee(jsonb),
  app.update_employee(uuid, jsonb),
  app.set_employee_password(uuid, jsonb),
  app.create_pay_plan(uuid, jsonb),
  api.create_employee(jsonb),
  api.update_employee(uuid, jsonb),
  api.set_employee_password(uuid, jsonb),
  api.create_pay_plan(uuid, jsonb)
to authenticated;

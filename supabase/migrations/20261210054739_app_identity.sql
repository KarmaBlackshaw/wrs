create type app.actor as (id uuid, name text, roles public.role[], active_role public.role);

create function app.employee_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
begin
  select e.id into actor_id
  from public.employees e
  where e.id = (select auth.uid()) and e.active;

  if actor_id is null then
    perform app.raise_error(401, 'unauthorized', 'Your session has expired. Log in again.');
  end if;

  return actor_id;
end;
$$;

create function app.actor()
returns app.actor
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  actor_name text;
  held_roles public.role[];
  header_role text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-active-role';
  active_role public.role;
begin
  select app.full_name(e.first_name, e.last_name) into actor_name
  from public.employees e
  where e.id = actor_id;

  select coalesce(array_agg(er.role order by er.role), '{}') into held_roles
  from public.employee_roles er
  where er.employee_id = actor_id;

  active_role := coalesce(
    (select held.role from unnest(held_roles) as held (role) where held.role::text = header_role),
    held_roles[1]
  );

  if active_role is null then
    perform app.raise_error(401, 'unauthorized', 'Your session has expired. Log in again.');
  end if;

  return row(actor_id, actor_name, held_roles, active_role)::app.actor;
end;
$$;

create function app.require_role(variadic allowed public.role[])
returns app.actor
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid := app.employee_id();
  header_role text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-active-role';
  held_role public.role;
begin
  select er.role into held_role
  from public.employee_roles er
  where er.employee_id = actor_id and er.role::text = header_role;

  if held_role is null then
    perform app.raise_error(403, 'auth.role_not_held', 'You don''t hold that role.');
  end if;

  if not held_role = any (allowed) then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  return app.actor();
end;
$$;

create function app.has_role(r public.role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees e
    join public.employee_roles er on er.employee_id = e.id
    where e.id = (select auth.uid()) and e.active and er.role = has_role.r
  )
$$;

create function app.is_active_employee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees e
    where e.id = (select auth.uid()) and e.active
  )
$$;

create function app.manila_date(ts timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select (ts at time zone 'Asia/Manila')::date
$$;

create function app.manila_today()
returns date
language sql
stable
set search_path = ''
as $$
  select app.manila_date(app.now())
$$;

create function app.manila_day_start(d date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select d::timestamp at time zone 'Asia/Manila'
$$;

create function app.username_email(username text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(username)) || '@wrs.invalid'
$$;

create function app.auth_user_create(id uuid, username text, password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  email text := app.username_email(username);
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', auth_user_create.id, 'authenticated', 'authenticated', email,
    extensions.crypt(password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', ''
  );

  insert into auth.identities (user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (
    auth_user_create.id, auth_user_create.id::text, 'email',
    jsonb_build_object('sub', auth_user_create.id::text, 'email', email, 'email_verified', true, 'phone_verified', false),
    now(), now(), now()
  );
end;
$$;

create function app.auth_user_set_password(id uuid, password text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update auth.users u
  set encrypted_password = extensions.crypt(password, extensions.gen_salt('bf')), updated_at = now()
  where u.id = auth_user_set_password.id;
end;
$$;

revoke execute on function app.employee_id() from public, anon;
revoke execute on function app.actor() from public, anon;
revoke execute on function app.has_role(public.role) from public, anon;
revoke execute on function app.is_active_employee() from public, anon;
revoke execute on function app.require_role(public.role[]) from public, anon, authenticated;
revoke execute on function app.manila_date(timestamptz) from public, anon, authenticated;
revoke execute on function app.manila_today() from public, anon, authenticated;
revoke execute on function app.manila_day_start(date) from public, anon, authenticated;
revoke execute on function app.username_email(text) from public, anon, authenticated;
revoke execute on function app.auth_user_create(uuid, text, text) from public, anon, authenticated;
revoke execute on function app.auth_user_set_password(uuid, text) from public, anon, authenticated;

grant usage on schema app, api to authenticated;
grant execute on function app.employee_id() to authenticated;
grant execute on function app.actor() to authenticated;
grant execute on function app.has_role(public.role) to authenticated;
grant execute on function app.is_active_employee() to authenticated;

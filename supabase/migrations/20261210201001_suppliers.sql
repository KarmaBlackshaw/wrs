create table public.suppliers (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(255) not null,
  contact_name varchar(255),
  phone varchar(32),
  email varchar(255),
  terms varchar(255),
  active boolean not null default true
);

create index suppliers_updated_at_index on public.suppliers (updated_at);
create unique index suppliers_name_unique on public.suppliers (lower(name));

create trigger touch_updated_at before update on public.suppliers for each row execute function app.touch_updated_at();

alter table public.suppliers enable row level security;
revoke all on public.suppliers from anon, authenticated;
grant select on public.suppliers to authenticated;
create policy suppliers_select on public.suppliers
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
  );

create function app.purchasing_text(value jsonb, field text, max_length integer, is_required boolean default false)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  trimmed text;
begin
  if value is null or jsonb_typeof(value) = 'null' then
    trimmed := null;
  elsif jsonb_typeof(value) = 'string' then
    trimmed := nullif(app.js_trim(value #>> '{}'), '');
  else
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  if (is_required and trimmed is null) or char_length(coalesce(trimmed, '')) > max_length then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  return trimmed;
end;
$$;

create function app.supplier_fields(body jsonb, is_create boolean)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  fields jsonb := '{}';
  contact_email text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if is_create or jsonb_exists(body, 'name') then
    fields := fields || jsonb_build_object('name', app.purchasing_text(body -> 'name', 'name', 255, true));
  end if;

  if jsonb_exists(body, 'contactName') then
    fields := fields || jsonb_build_object('contact_name', app.purchasing_text(body -> 'contactName', 'contactName', 255));
  end if;

  if jsonb_exists(body, 'phone') then
    fields := fields || jsonb_build_object('phone', app.purchasing_text(body -> 'phone', 'phone', 32));
  end if;

  if jsonb_exists(body, 'email') then
    contact_email := app.purchasing_text(body -> 'email', 'email', 255);

    if contact_email is not null and contact_email !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'email'));
    end if;

    fields := fields || jsonb_build_object('email', contact_email);
  end if;

  if jsonb_exists(body, 'terms') then
    fields := fields || jsonb_build_object('terms', app.purchasing_text(body -> 'terms', 'terms', 255));
  end if;

  if jsonb_exists(body, 'active') then
    if jsonb_typeof(body -> 'active') is distinct from 'boolean' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'active'));
    end if;

    fields := fields || jsonb_build_object('active', (body ->> 'active')::boolean);
  end if;

  return fields;
end;
$$;

create function app.to_supplier(supplier public.suppliers)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(jsonb_build_object(
    'id', supplier.id,
    'name', supplier.name,
    'contact_name', supplier.contact_name,
    'phone', supplier.phone,
    'email', supplier.email,
    'terms', supplier.terms,
    'active', supplier.active,
    'created_at', app.iso(supplier.created_at),
    'updated_at', app.iso(supplier.updated_at)
  ))
$$;

create function app.list_suppliers(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  include_inactive_text text := nullif(query ->> 'includeInactive', '');
  search text := app.js_trim(query ->> 'q');
  total bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  if include_inactive_text is not null and not include_inactive_text = any (array['yes', 'no']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'includeInactive'));
  end if;

  if char_length(search) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  with matched as (
    select s.*
    from public.suppliers s
    where (include_inactive_text = 'yes' or s.active)
      and (coalesce(search, '') = '' or app.matches(s.name || ' ' || coalesce(s.contact_name, ''), search))
  ),
  paged as (
    select m.id
    from matched m
    order by lower(m.name) collate "und-x-icu", m.id
    offset bounds.skip
    limit bounds.page_size
  )
  select
    (select count(*) from matched),
    coalesce(jsonb_agg(app.to_supplier(s) order by lower(s.name) collate "und-x-icu", s.id), '[]'::jsonb)
  into total, items
  from public.suppliers s
  join paged p on p.id = s.id;

  return app.page_json(items, total, bounds.page, bounds.page_size);
end;
$$;

create function app.list_supplier_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by lower(s.name) collate "und-x-icu", s.id), '[]'::jsonb)
    from public.suppliers s
    where s.active
  );
end;
$$;

create function app.create_supplier(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  fields jsonb;
  supplier public.suppliers;
begin
  perform app.require_role('owner');

  fields := app.supplier_fields(body, true);

  begin
    insert into public.suppliers (id, name, contact_name, phone, email, terms, active)
    values (
      gen_random_uuid(),
      fields ->> 'name',
      fields ->> 'contact_name',
      fields ->> 'phone',
      fields ->> 'email',
      fields ->> 'terms',
      coalesce((fields ->> 'active')::boolean, true)
    )
    returning * into supplier;
  exception when unique_violation then
    perform app.raise_error(409, 'supplier.duplicate_name', 'A supplier with this name already exists.', jsonb_build_object('field', 'name'));
  end;

  return app.to_supplier(supplier);
end;
$$;

create function app.update_supplier(id uuid, body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  fields jsonb;
  supplier public.suppliers;
begin
  perform app.require_role('owner');

  fields := app.supplier_fields(body, false);

  select s.* into supplier from public.suppliers s where s.id = update_supplier.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Supplier not found.', jsonb_build_object('id', update_supplier.id));
  end if;

  begin
    update public.suppliers s
    set
      name = case when jsonb_exists(fields, 'name') then fields ->> 'name' else s.name end,
      contact_name = case when jsonb_exists(fields, 'contact_name') then fields ->> 'contact_name' else s.contact_name end,
      phone = case when jsonb_exists(fields, 'phone') then fields ->> 'phone' else s.phone end,
      email = case when jsonb_exists(fields, 'email') then fields ->> 'email' else s.email end,
      terms = case when jsonb_exists(fields, 'terms') then fields ->> 'terms' else s.terms end,
      active = case when jsonb_exists(fields, 'active') then (fields ->> 'active')::boolean else s.active end
    where s.id = update_supplier.id
    returning * into supplier;
  exception when unique_violation then
    perform app.raise_error(409, 'supplier.duplicate_name', 'A supplier with this name already exists.', jsonb_build_object('field', 'name'));
  end;

  return app.to_supplier(supplier);
end;
$$;

create function api.list_suppliers(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_suppliers(query)
$$;

create function api.list_supplier_options()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_supplier_options()
$$;

create function api.create_supplier(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_supplier(body)
$$;

create function api.update_supplier(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_supplier(id, body)
$$;

revoke execute on function
  app.purchasing_text(jsonb, text, integer, boolean),
  app.supplier_fields(jsonb, boolean),
  app.to_supplier(public.suppliers)
from public, anon, authenticated;

revoke execute on function
  app.list_suppliers(jsonb),
  app.list_supplier_options(),
  app.create_supplier(jsonb),
  app.update_supplier(uuid, jsonb),
  api.list_suppliers(jsonb),
  api.list_supplier_options(),
  api.create_supplier(jsonb),
  api.update_supplier(uuid, jsonb)
from public, anon;

grant execute on function
  app.list_suppliers(jsonb),
  app.list_supplier_options(),
  app.create_supplier(jsonb),
  app.update_supplier(uuid, jsonb),
  api.list_suppliers(jsonb),
  api.list_supplier_options(),
  api.create_supplier(jsonb),
  api.update_supplier(uuid, jsonb)
to authenticated;

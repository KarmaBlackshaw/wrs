create table public.attachment_record_types (
  record_type text primary key,
  record_table text not null,
  view_roles public.role[] not null,
  edit_roles public.role[] not null,
  owner_column text,
  self_can_edit boolean not null default false
);

insert into public.attachment_record_types (record_type, record_table, view_roles, edit_roles, owner_column, self_can_edit)
values
  ('customer', 'customers', array['owner', 'cashier', 'rider']::public.role[], array['owner', 'cashier']::public.role[], null, false),
  ('delivery', 'deliveries', array['owner', 'cashier']::public.role[], array['owner', 'cashier']::public.role[], null, false),
  ('payment', 'payments', array['owner', 'cashier']::public.role[], array['owner', 'cashier']::public.role[], 'collected_by', true),
  ('expense', 'expenses', array['owner']::public.role[], array['owner']::public.role[], 'paid_by', true),
  ('consumable', 'consumables', array['owner', 'cashier']::public.role[], array['owner', 'cashier']::public.role[], null, false),
  ('walk_in_sale', 'walk_in_sales', array['owner', 'cashier']::public.role[], array['owner', 'cashier']::public.role[], null, false),
  ('trip', 'trips', array['owner', 'cashier']::public.role[], array['owner', 'cashier']::public.role[], 'rider_id', true),
  ('drawer_session', 'drawer_sessions', array['owner']::public.role[], array['owner']::public.role[], 'cashier_id', true),
  ('loan', 'loans', array['owner']::public.role[], array['owner']::public.role[], 'employee_id', false),
  ('employee', 'employees', array['owner']::public.role[], array['owner']::public.role[], null, false),
  ('purchase_order', 'purchase_orders', array['owner']::public.role[], array['owner']::public.role[], null, false),
  ('supplier', 'suppliers', array['owner']::public.role[], array['owner']::public.role[], null, false);

alter table public.attachment_record_types enable row level security;
revoke all on public.attachment_record_types from anon, authenticated;
grant select on public.attachment_record_types to authenticated;
create policy attachment_record_types_select on public.attachment_record_types
  for select
  to authenticated
  using (
    (select app.is_active_employee())
  );

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  record_type text not null references public.attachment_record_types (record_type),
  record_id uuid not null,
  file_id uuid not null references public.files (id),
  created_by uuid not null references public.employees (id),
  deleted_at timestamptz(3),
  deleted_by uuid references public.employees (id)
);

create index attachments_updated_at_index on public.attachments (updated_at);
create index attachments_record_index on public.attachments (record_type, record_id);
create index attachments_file_id_index on public.attachments (file_id);
create index attachments_created_by_index on public.attachments (created_by);
create index attachments_deleted_by_index on public.attachments (deleted_by);
create unique index attachments_record_file_unique on public.attachments (record_type, record_id, file_id) where deleted_at is null;

create trigger touch_updated_at before update on public.attachments for each row execute function app.touch_updated_at();

create function app.attachment_record_access(record_type text, record_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := (select auth.uid());
  config public.attachment_record_types;
  held_roles public.role[];
  is_found boolean;
  is_self boolean;
begin
  select t.* into config
  from public.attachment_record_types t
  where t.record_type = attachment_record_access.record_type;

  if not found then
    return 'none';
  end if;

  select coalesce(array_agg(er.role), '{}') into held_roles
  from public.employees e
  join public.employee_roles er on er.employee_id = e.id
  where e.id = viewer and e.active;

  if cardinality(held_roles) = 0 then
    return 'none';
  end if;

  execute format(
    'select true, %s from public.%I where id = $1',
    case when config.owner_column is null then 'false' else format('%I = $2', config.owner_column) end,
    config.record_table
  )
  into is_found, is_self
  using attachment_record_access.record_id, viewer;

  if is_found is not true then
    return 'none';
  end if;

  if held_roles && config.edit_roles or (is_self and config.self_can_edit) then
    return 'edit';
  end if;

  if held_roles && config.view_roles or is_self then
    return 'view';
  end if;

  return 'none';
end;
$$;

revoke execute on function app.attachment_record_access(text, uuid) from public, anon;
grant execute on function app.attachment_record_access(text, uuid) to authenticated;

alter table public.attachments enable row level security;
revoke all on public.attachments from anon, authenticated;
grant select on public.attachments to authenticated;
create policy attachments_select on public.attachments
  for select
  to authenticated
  using (
    (select app.has_role('owner'))
    or (
      deleted_at is null
      and (created_by = (select auth.uid()) or app.attachment_record_access(record_type, record_id) <> 'none')
    )
  );

create policy files_attached_select on storage.objects
for select to authenticated
using (
  bucket_id = 'files'
  and exists (select 1 from public.attachments a where a.file_id::text = objects.name)
);

create view app.attachment_v
with (security_invoker = true)
as
select
  a.id,
  a.record_type,
  a.record_id,
  a.file_id,
  f.original_name,
  f.mime,
  f.size,
  a.created_by,
  app.full_name(e.first_name, e.last_name) as created_by_name,
  a.created_at,
  a.deleted_at
from public.attachments a
join public.files f on f.id = a.file_id
join public.employees e on e.id = a.created_by;

create function app.to_attachment(attachment app.attachment_v, can_remove boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select app.camel_keys(
    (to_jsonb(attachment) - 'deleted_at') || jsonb_build_object(
      'created_at', app.iso(attachment.created_at),
      'can_remove', to_attachment.can_remove
    )
  )
$$;

create function app.require_attachment_type(value jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  if jsonb_typeof(value) is distinct from 'string'
    or not exists (select 1 from public.attachment_record_types t where t.record_type = value #>> '{}') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'recordType'));
  end if;

  return value #>> '{}';
end;
$$;

create function app.list_attachments(query jsonb default '{}')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  list_type text;
  list_record_id uuid;
  access text;
  can_remove_any boolean;
begin
  if jsonb_typeof(list_attachments.query) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.');
  end if;

  list_type := app.require_attachment_type(list_attachments.query -> 'recordType');
  list_record_id := app.require_uuid(list_attachments.query -> 'recordId', 'recordId');
  access := app.attachment_record_access(list_type, list_record_id);

  if access = 'none' then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  can_remove_any := access = 'edit' and 'owner' = any (actor.roles);

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(app.to_attachment(v, access = 'edit' and (can_remove_any or v.created_by = actor.id)) order by v.created_at, v.id)
      from app.attachment_v v
      where v.record_type = list_type and v.record_id = list_record_id and v.deleted_at is null
    ), '[]'::jsonb),
    'canAdd', access = 'edit'
  );
end;
$$;

create function app.create_attachment(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  new_type text;
  new_record_id uuid;
  new_file_id uuid;
  access text;
  new_id uuid;
begin
  if jsonb_typeof(create_attachment.body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.');
  end if;

  new_type := app.require_attachment_type(create_attachment.body -> 'recordType');
  new_record_id := app.require_uuid(create_attachment.body -> 'recordId', 'recordId');
  new_file_id := app.require_uuid(create_attachment.body -> 'fileId', 'fileId');
  access := app.attachment_record_access(new_type, new_record_id);

  if access = 'none' then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  if access <> 'edit' then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  if not exists (select 1 from public.files f where f.id = new_file_id and f.uploaded_by = actor.id) then
    perform app.raise_error(422, 'reference.not_found', 'Referenced record not found.', jsonb_build_object('field', 'fileId'));
  end if;

  begin
    insert into public.attachments (record_type, record_id, file_id, created_by)
    values (new_type, new_record_id, new_file_id, actor.id)
    returning id into new_id;
  exception
    when unique_violation then
      perform app.raise_error(409, 'conflict', 'This record already exists.');
  end;

  return (select app.to_attachment(v, true) from app.attachment_v v where v.id = new_id);
end;
$$;

create function app.delete_attachment(id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  target public.attachments;
  access text;
begin
  select a.* into target
  from public.attachments a
  where a.id = delete_attachment.id and a.deleted_at is null
  for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  access := app.attachment_record_access(target.record_type, target.record_id);

  if access = 'none' and target.created_by is distinct from actor.id then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  if access <> 'edit' or not ('owner' = any (actor.roles) or target.created_by = actor.id) then
    perform app.raise_error(403, 'auth.role_forbidden', 'Your role can''t do this.');
  end if;

  update public.attachments a
  set deleted_at = app.now(), deleted_by = actor.id
  where a.id = target.id;

  return (select app.to_attachment(v, false) from app.attachment_v v where v.id = target.id);
end;
$$;

create function api.list_attachments(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_attachments(query)
$$;

create function api.create_attachment(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_attachment(body)
$$;

create function api.delete_attachment(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_attachment(id)
$$;

revoke execute on function
  app.to_attachment(app.attachment_v, boolean),
  app.require_attachment_type(jsonb),
  app.list_attachments(jsonb),
  app.create_attachment(jsonb),
  app.delete_attachment(uuid),
  api.list_attachments(jsonb),
  api.create_attachment(jsonb),
  api.delete_attachment(uuid)
from public, anon;

grant execute on function
  app.list_attachments(jsonb),
  app.create_attachment(jsonb),
  app.delete_attachment(uuid),
  api.list_attachments(jsonb),
  api.create_attachment(jsonb),
  api.delete_attachment(uuid)
to authenticated;

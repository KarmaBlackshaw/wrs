create function app.receipt_name_input(body jsonb, max_length integer)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  name text;
begin
  if jsonb_typeof(body) is distinct from 'object' or jsonb_typeof(body -> 'name') is distinct from 'string' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'name'));
  end if;

  name := app.js_trim(body ->> 'name');

  if char_length(name) not between 1 and max_length then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'name'));
  end if;

  return name;
end;
$$;

create function app.list_receipt_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  return jsonb_build_object(
    'businesses',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', b.id,
          'name', b.name,
          'receiptCount', (select count(*) from public.receipts r where r.business_id = b.id)
        )
        order by lower(b.name), b.id
      )
      from public.receipt_businesses b
    ), '[]'::jsonb),
    'categories',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'receiptCount', (
            select count(*)
            from public.receipts r
            where r.category_id = c.id
              or r.category_id in (select s.id from public.receipt_categories s where s.parent_id = c.id)
          ),
          'children', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', s.id,
                'name', s.name,
                'receiptCount', (select count(*) from public.receipts r where r.category_id = s.id)
              )
              order by lower(s.name), s.id
            )
            from public.receipt_categories s
            where s.parent_id = c.id
          ), '[]'::jsonb)
        )
        order by lower(c.name), c.id
      )
      from public.receipt_categories c
      where c.parent_id is null
    ), '[]'::jsonb),
    'tags',
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'name', t.name,
          'receiptCount', (select count(*) from public.receipt_tag_links l where l.tag_id = t.id)
        )
        order by lower(t.name), t.id
      )
      from public.receipt_tags t
    ), '[]'::jsonb)
  );
end;
$$;

create function app.create_receipt_business(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business public.receipt_businesses;
begin
  perform app.require_role('owner');

  insert into public.receipt_businesses (name)
  values (app.receipt_name_input(body, 100))
  returning * into business;

  return jsonb_build_object('id', business.id, 'name', business.name, 'receiptCount', 0);
end;
$$;

create function app.update_receipt_business(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business public.receipt_businesses;
begin
  perform app.require_role('owner');

  update public.receipt_businesses b
  set name = app.receipt_name_input(body, 100)
  where b.id = update_receipt_business.id
  returning * into business;

  if not found then
    perform app.raise_error(404, 'not_found', 'Business not found.');
  end if;

  return jsonb_build_object(
    'id', business.id,
    'name', business.name,
    'receiptCount', (select count(*) from public.receipts r where r.business_id = business.id)
  );
end;
$$;

create function app.delete_receipt_business(id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  if not exists (select 1 from public.receipt_businesses b where b.id = delete_receipt_business.id) then
    perform app.raise_error(404, 'not_found', 'Business not found.');
  end if;

  if exists (select 1 from public.receipts r where r.business_id = delete_receipt_business.id) then
    perform app.raise_error(409, 'receipt.business_in_use', 'This business still has receipts.');
  end if;

  delete from public.receipt_businesses b where b.id = delete_receipt_business.id;
end;
$$;

create function app.create_receipt_category(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent uuid;
  category public.receipt_categories;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) = 'object' and body -> 'parentId' is not null and jsonb_typeof(body -> 'parentId') <> 'null' then
    parent := app.require_uuid(body -> 'parentId', 'parentId');

    if not exists (select 1 from public.receipt_categories c where c.id = parent and c.parent_id is null) then
      perform app.raise_error(
        422,
        'reference.not_found',
        'The selected category can''t have subcategories.',
        jsonb_build_object('field', 'parentId')
      );
    end if;
  end if;

  insert into public.receipt_categories (parent_id, name)
  values (parent, app.receipt_name_input(body, 100))
  returning * into category;

  return jsonb_build_object('id', category.id, 'parentId', category.parent_id, 'name', category.name, 'receiptCount', 0);
end;
$$;

create function app.update_receipt_category(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  category public.receipt_categories;
begin
  perform app.require_role('owner');

  update public.receipt_categories c
  set name = app.receipt_name_input(body, 100)
  where c.id = update_receipt_category.id
  returning * into category;

  if not found then
    perform app.raise_error(404, 'not_found', 'Category not found.');
  end if;

  return jsonb_build_object(
    'id', category.id,
    'parentId', category.parent_id,
    'name', category.name,
    'receiptCount', (
      select count(*)
      from public.receipts r
      where r.category_id = category.id
        or r.category_id in (select s.id from public.receipt_categories s where s.parent_id = category.id)
    )
  );
end;
$$;

create function app.delete_receipt_category(id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  delete from public.receipt_categories c where c.id = delete_receipt_category.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Category not found.');
  end if;
end;
$$;

create function app.create_receipt_tag(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tag public.receipt_tags;
begin
  perform app.require_role('owner');

  insert into public.receipt_tags (name)
  values (app.receipt_name_input(body, 50))
  returning * into tag;

  return jsonb_build_object('id', tag.id, 'name', tag.name, 'receiptCount', 0);
end;
$$;

create function app.update_receipt_tag(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tag public.receipt_tags;
begin
  perform app.require_role('owner');

  update public.receipt_tags t
  set name = app.receipt_name_input(body, 50)
  where t.id = update_receipt_tag.id
  returning * into tag;

  if not found then
    perform app.raise_error(404, 'not_found', 'Tag not found.');
  end if;

  return jsonb_build_object(
    'id', tag.id,
    'name', tag.name,
    'receiptCount', (select count(*) from public.receipt_tag_links l where l.tag_id = tag.id)
  );
end;
$$;

create function app.delete_receipt_tag(id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.require_role('owner');

  delete from public.receipt_tags t where t.id = delete_receipt_tag.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Tag not found.');
  end if;
end;
$$;

create function api.list_receipt_options()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_receipt_options()
$$;

create function api.create_receipt_business(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_receipt_business(body)
$$;

create function api.update_receipt_business(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_receipt_business(id, body)
$$;

create function api.delete_receipt_business(id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_receipt_business(id)
$$;

create function api.create_receipt_category(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_receipt_category(body)
$$;

create function api.update_receipt_category(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_receipt_category(id, body)
$$;

create function api.delete_receipt_category(id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_receipt_category(id)
$$;

create function api.create_receipt_tag(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_receipt_tag(body)
$$;

create function api.update_receipt_tag(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_receipt_tag(id, body)
$$;

create function api.delete_receipt_tag(id uuid)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_receipt_tag(id)
$$;

revoke execute on function app.receipt_name_input(jsonb, integer) from public, anon, authenticated;

revoke execute on function
  app.list_receipt_options(),
  app.create_receipt_business(jsonb),
  app.update_receipt_business(uuid, jsonb),
  app.delete_receipt_business(uuid),
  app.create_receipt_category(jsonb),
  app.update_receipt_category(uuid, jsonb),
  app.delete_receipt_category(uuid),
  app.create_receipt_tag(jsonb),
  app.update_receipt_tag(uuid, jsonb),
  app.delete_receipt_tag(uuid),
  api.list_receipt_options(),
  api.create_receipt_business(jsonb),
  api.update_receipt_business(uuid, jsonb),
  api.delete_receipt_business(uuid),
  api.create_receipt_category(jsonb),
  api.update_receipt_category(uuid, jsonb),
  api.delete_receipt_category(uuid),
  api.create_receipt_tag(jsonb),
  api.update_receipt_tag(uuid, jsonb),
  api.delete_receipt_tag(uuid)
from public, anon;

grant execute on function
  app.list_receipt_options(),
  app.create_receipt_business(jsonb),
  app.update_receipt_business(uuid, jsonb),
  app.delete_receipt_business(uuid),
  app.create_receipt_category(jsonb),
  app.update_receipt_category(uuid, jsonb),
  app.delete_receipt_category(uuid),
  app.create_receipt_tag(jsonb),
  app.update_receipt_tag(uuid, jsonb),
  app.delete_receipt_tag(uuid),
  api.list_receipt_options(),
  api.create_receipt_business(jsonb),
  api.update_receipt_business(uuid, jsonb),
  api.delete_receipt_business(uuid),
  api.create_receipt_category(jsonb),
  api.update_receipt_category(uuid, jsonb),
  api.delete_receipt_category(uuid),
  api.create_receipt_tag(jsonb),
  api.update_receipt_tag(uuid, jsonb),
  api.delete_receipt_tag(uuid)
to authenticated;

create view app.receipt_v
with (security_invoker = true)
as
select
  r.id,
  r.file_id,
  r.business_id,
  b.name as business_name,
  r.category_id,
  c.parent_id as category_parent_id,
  case when p.id is null then c.name else p.name || ' › ' || c.name end as category_label,
  r.merchant,
  r.receipt_date,
  r.total,
  r.tax,
  r.note,
  r.created_by,
  app.full_name(e.first_name, e.last_name) as created_by_name,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by lower(t.name), t.id)
    from public.receipt_tag_links l
    join public.receipt_tags t on t.id = l.tag_id
    where l.receipt_id = r.id
  ), '[]'::jsonb) as tags,
  r.created_at,
  r.updated_at
from public.receipts r
left join public.receipt_businesses b on b.id = r.business_id
left join public.receipt_categories c on c.id = r.category_id
left join public.receipt_categories p on p.id = c.parent_id
join public.employees e on e.id = r.created_by;

revoke all on app.receipt_v from public, anon, authenticated;

create function app.to_receipt(v app.receipt_v)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', v.id,
    'fileId', v.file_id,
    'businessId', v.business_id,
    'businessName', v.business_name,
    'categoryId', v.category_id,
    'categoryLabel', v.category_label,
    'tags', v.tags,
    'merchant', v.merchant,
    'date', v.receipt_date,
    'total', v.total,
    'tax', v.tax,
    'note', v.note,
    'createdBy', v.created_by,
    'createdByName', v.created_by_name,
    'createdAt', app.iso(v.created_at),
    'updatedAt', app.iso(v.updated_at)
  )
$$;

create function app.receipt_date_filter(value text, field text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if value is null then
    return null;
  end if;

  if value !~ '^\d{4}-\d{2}-\d{2}$' or not pg_input_is_valid(value, 'date') then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', field));
  end if;

  return value::date;
end;
$$;

create function app.search_receipts(query jsonb)
returns setof app.receipt_v
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  search text := nullif(app.js_trim(query ->> 'q'), '');
  scope_value text := coalesce(nullif(query ->> 'scope', ''), 'all');
  business_text text := nullif(query ->> 'businessId', '');
  category_text text := nullif(query ->> 'categoryId', '');
  tag_text text := nullif(query ->> 'tagId', '');
  from_date date := app.receipt_date_filter(nullif(query ->> 'from', ''), 'from');
  to_date date := app.receipt_date_filter(nullif(query ->> 'to', ''), 'to');
begin
  if length(search) > 100 then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'q'));
  end if;

  if not scope_value = any (array['all', 'personal', 'business']) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'scope'));
  end if;

  if business_text is not null and not app.is_uuid(business_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'businessId'));
  end if;

  if category_text is not null and not app.is_uuid(category_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'categoryId'));
  end if;

  if tag_text is not null and not app.is_uuid(tag_text) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'tagId'));
  end if;

  if from_date is not null and to_date is not null and from_date > to_date then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'to'));
  end if;

  return query
  select v.*
  from app.receipt_v v
  where (search is null or app.matches(v.merchant || ' ' || coalesce(v.note, '') || ' ' || coalesce(v.business_name, ''), search))
    and (scope_value <> 'personal' or v.business_id is null)
    and (scope_value <> 'business' or v.business_id is not null)
    and (business_text is null or v.business_id = business_text::uuid)
    and (from_date is null or v.receipt_date >= from_date)
    and (to_date is null or v.receipt_date <= to_date)
    and (category_text is null or v.category_id = category_text::uuid or v.category_parent_id = category_text::uuid)
    and (
      tag_text is null
      or exists (
        select 1 from public.receipt_tag_links l where l.receipt_id = v.id and l.tag_id = tag_text::uuid
      )
    );
end;
$$;

create function app.list_receipts(query jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  bounds record;
  total bigint;
  sum_total bigint;
  sum_tax bigint;
  items jsonb;
begin
  perform app.require_role('owner');

  select * into bounds from app.page_bounds(query);

  with filtered as materialized (
    select s as v from app.search_receipts(query) s
  )
  select
    (select count(*) from filtered),
    (select coalesce(sum((fl.v).total), 0) from filtered fl),
    (select coalesce(sum((fl.v).tax), 0) from filtered fl),
    (
      select jsonb_agg(app.to_receipt(paged.v) order by (paged.v).receipt_date desc, (paged.v).created_at desc, (paged.v).id desc)
      from (
        select fl.v
        from filtered fl
        order by (fl.v).receipt_date desc, (fl.v).created_at desc, (fl.v).id desc
        offset bounds.skip
        limit bounds.page_size
      ) paged
    )
  into total, sum_total, sum_tax, items;

  return app.page_json(items, total, bounds.page, bounds.page_size)
    || jsonb_build_object('totals', jsonb_build_object('total', sum_total, 'tax', sum_tax));
end;
$$;

create function app.get_receipt(id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  found_receipt app.receipt_v;
begin
  perform app.require_role('owner');

  select v.* into found_receipt from app.receipt_v v where v.id = get_receipt.id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Receipt not found.');
  end if;

  return app.to_receipt(found_receipt);
end;
$$;

create function app.receipt_input(
  body jsonb,
  is_update boolean,
  out file_id uuid,
  out business_id uuid,
  out category_id uuid,
  out merchant text,
  out receipt_date date,
  out total integer,
  out tax integer,
  out note text,
  out tag_ids uuid[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  value jsonb;
  tag_value jsonb;
  file_mime text;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  if not is_update then
    file_id := app.require_uuid(body -> 'fileId', 'fileId');

    select f.mime into file_mime from public.files f where f.id = receipt_input.file_id;

    if not found then
      perform app.raise_error(422, 'reference.not_found', 'The receipt photo was not found.', jsonb_build_object('field', 'fileId'));
    end if;

    if file_mime <> all (array['image/jpeg', 'image/png', 'image/webp']) then
      perform app.raise_error(422, 'file.type_not_allowed', 'Receipt photos must be JPEG, PNG or WebP images.', jsonb_build_object('field', 'fileId'));
    end if;
  end if;

  if jsonb_exists(body, 'businessId') and jsonb_typeof(body -> 'businessId') <> 'null' then
    business_id := app.require_uuid(body -> 'businessId', 'businessId');

    if not exists (select 1 from public.receipt_businesses b where b.id = receipt_input.business_id) then
      perform app.raise_error(422, 'reference.not_found', 'The selected business was not found.', jsonb_build_object('field', 'businessId'));
    end if;
  end if;

  if jsonb_exists(body, 'categoryId') and jsonb_typeof(body -> 'categoryId') <> 'null' then
    category_id := app.require_uuid(body -> 'categoryId', 'categoryId');

    if not exists (select 1 from public.receipt_categories c where c.id = receipt_input.category_id) then
      perform app.raise_error(422, 'reference.not_found', 'The selected category was not found.', jsonb_build_object('field', 'categoryId'));
    end if;
  end if;

  value := body -> 'merchant';

  if not (is_update and value is null)
    and (jsonb_typeof(value) is distinct from 'string' or char_length(app.js_trim(value #>> '{}')) not between 1 and 255) then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'merchant'));
  end if;

  merchant := app.js_trim(value #>> '{}');

  value := body -> 'date';

  if not (is_update and value is null) then
    if jsonb_typeof(value) is distinct from 'string'
      or (value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$'
      or not pg_input_is_valid(value #>> '{}', 'date')
      or (value #>> '{}')::date > app.manila_today()
      or (value #>> '{}')::date < date '2000-01-01' then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'date'));
    end if;

    receipt_date := (value #>> '{}')::date;
  end if;

  value := body -> 'total';

  if not (is_update and value is null) then
    if not app.is_json_number(value, 1, 2147483647, true) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'total'));
    end if;

    total := (value #>> '{}')::numeric::integer;
  end if;

  value := body -> 'tax';

  if value is not null and jsonb_typeof(value) <> 'null' then
    if not app.is_json_number(value, 0, 2147483647, true) then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'tax'));
    end if;

    tax := (value #>> '{}')::numeric::integer;
  end if;

  value := body -> 'note';

  if value is not null and jsonb_typeof(value) <> 'null' then
    if jsonb_typeof(value) <> 'string' or char_length(app.js_trim(value #>> '{}')) > 1000 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'note'));
    end if;

    note := nullif(app.js_trim(value #>> '{}'), '');
  end if;

  value := body -> 'tagIds';

  if value is not null and jsonb_typeof(value) <> 'null' then
    if jsonb_typeof(value) <> 'array' or jsonb_array_length(value) > 20 then
      perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'tagIds'));
    end if;

    tag_ids := '{}';

    for tag_value in select e from jsonb_array_elements(value) e loop
      tag_ids := tag_ids || app.require_uuid(tag_value, 'tagIds');
    end loop;

    select coalesce(array_agg(distinct t), '{}') into tag_ids from unnest(tag_ids) t;

    if (select count(*) from public.receipt_tags rt where rt.id = any (tag_ids)) <> cardinality(tag_ids) then
      perform app.raise_error(422, 'reference.not_found', 'A selected tag was not found.', jsonb_build_object('field', 'tagIds'));
    end if;
  end if;
end;
$$;

create function app.create_receipt(body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.require_role('owner');
  input record;
  receipt_id uuid;
  created app.receipt_v;
begin
  select * into input from app.receipt_input(body, false);

  if coalesce(input.tax, 0) > input.total then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'tax'));
  end if;

  insert into public.receipts (file_id, business_id, category_id, merchant, receipt_date, total, tax, note, created_by)
  values (
    input.file_id,
    input.business_id,
    input.category_id,
    input.merchant,
    input.receipt_date,
    input.total,
    coalesce(input.tax, 0),
    input.note,
    actor.id
  )
  returning id into receipt_id;

  insert into public.receipt_tag_links (receipt_id, tag_id)
  select receipt_id, t from unnest(coalesce(input.tag_ids, '{}')) t;

  select v.* into created from app.receipt_v v where v.id = receipt_id;

  return app.to_receipt(created);
end;
$$;

create function app.update_receipt(id uuid, body jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  input record;
  existing public.receipts;
  next_total integer;
  next_tax integer;
  updated app.receipt_v;
begin
  perform app.require_role('owner');

  select r.* into existing from public.receipts r where r.id = update_receipt.id for update;

  if not found then
    perform app.raise_error(404, 'not_found', 'Receipt not found.');
  end if;

  select * into input from app.receipt_input(body, true);

  next_total := coalesce(input.total, existing.total);
  next_tax := case when jsonb_exists(body, 'tax') then coalesce(input.tax, 0) else existing.tax end;

  if next_tax > next_total then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'tax'));
  end if;

  update public.receipts r
  set
    business_id = case when jsonb_exists(body, 'businessId') then input.business_id else r.business_id end,
    category_id = case when jsonb_exists(body, 'categoryId') then input.category_id else r.category_id end,
    merchant = coalesce(input.merchant, r.merchant),
    receipt_date = coalesce(input.receipt_date, r.receipt_date),
    total = next_total,
    tax = next_tax,
    note = case when jsonb_exists(body, 'note') then input.note else r.note end
  where r.id = update_receipt.id;

  if jsonb_exists(body, 'tagIds') then
    delete from public.receipt_tag_links l where l.receipt_id = update_receipt.id;

    insert into public.receipt_tag_links (receipt_id, tag_id)
    select update_receipt.id, t from unnest(coalesce(input.tag_ids, '{}')) t;
  end if;

  select v.* into updated from app.receipt_v v where v.id = update_receipt.id;

  return app.to_receipt(updated);
end;
$$;

create function app.delete_receipt(id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_file_id uuid;
begin
  perform app.require_role('owner');

  delete from public.receipts r where r.id = delete_receipt.id returning r.file_id into removed_file_id;

  if not found then
    perform app.raise_error(404, 'not_found', 'Receipt not found.');
  end if;

  begin
    delete from public.files f where f.id = removed_file_id;
  exception when foreign_key_violation then
    return jsonb_build_object('fileId', null);
  end;

  return jsonb_build_object('fileId', removed_file_id);
end;
$$;

create function app.is_unregistered_file(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.files f where f.id::text = object_name)
$$;

revoke execute on function app.is_unregistered_file(text) from public, anon;
grant execute on function app.is_unregistered_file(text) to authenticated;

create policy files_unregistered_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'files'
  and (select app.has_role('owner'))
  and app.is_unregistered_file(name)
);

create function api.list_receipts(query jsonb default '{}')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.list_receipts(query)
$$;

create function api.get_receipt(id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.get_receipt(id)
$$;

create function api.create_receipt(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_receipt(body)
$$;

create function api.update_receipt(id uuid, body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.update_receipt(id, body)
$$;

create function api.delete_receipt(id uuid)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.delete_receipt(id)
$$;

revoke execute on function
  app.to_receipt(app.receipt_v),
  app.receipt_date_filter(text, text),
  app.search_receipts(jsonb),
  app.receipt_input(jsonb, boolean)
from public, anon, authenticated;

revoke execute on function
  app.list_receipts(jsonb),
  app.get_receipt(uuid),
  app.create_receipt(jsonb),
  app.update_receipt(uuid, jsonb),
  app.delete_receipt(uuid),
  api.list_receipts(jsonb),
  api.get_receipt(uuid),
  api.create_receipt(jsonb),
  api.update_receipt(uuid, jsonb),
  api.delete_receipt(uuid)
from public, anon;

grant execute on function
  app.list_receipts(jsonb),
  app.get_receipt(uuid),
  app.create_receipt(jsonb),
  app.update_receipt(uuid, jsonb),
  app.delete_receipt(uuid),
  api.list_receipts(jsonb),
  api.get_receipt(uuid),
  api.create_receipt(jsonb),
  api.update_receipt(uuid, jsonb),
  api.delete_receipt(uuid)
to authenticated;

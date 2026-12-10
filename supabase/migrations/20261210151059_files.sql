create function app.is_iso_date(value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value ~ '^\d{4}-\d{2}-\d{2}$' and pg_input_is_valid(value, 'date');
$$;

revoke execute on function app.is_iso_date(text) from public, anon, authenticated;

create function app.create_file(body jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor app.actor := app.actor();
  file_id uuid;
  object_mime text;
  object_size bigint;
  file_created_at timestamptz;
begin
  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.');
  end if;

  file_id := app.require_uuid(body -> 'id', 'id');

  if jsonb_typeof(body -> 'originalName') is distinct from 'string' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'originalName'));
  end if;

  select
    o.metadata ->> 'mimetype',
    case when pg_input_is_valid(o.metadata ->> 'size', 'bigint') then (o.metadata ->> 'size')::bigint end
  into object_mime, object_size
  from storage.objects o
  where o.bucket_id = 'files' and o.name = file_id::text;

  if not found or object_size is null then
    perform app.raise_error(404, 'not_found', 'Not found.');
  end if;

  if object_mime is null or not object_mime = any (array['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'application/pdf']) then
    perform app.raise_error(422, 'file.type_not_allowed', 'Only images (PNG, JPEG, WebP, HEIC) and PDFs can be uploaded.');
  end if;

  if object_size > 10485760 then
    perform app.raise_error(422, 'file.too_large', 'The file is larger than 10 MB.');
  end if;

  begin
    insert into public.files (id, original_name, mime, size, uploaded_by)
    values (file_id, left(body ->> 'originalName', 255), object_mime, object_size::integer, actor.id)
    returning created_at into file_created_at;
  exception
    when unique_violation then
      perform app.raise_error(409, 'conflict', 'This record already exists.');
  end;

  return app.camel_keys(jsonb_build_object(
    'id', file_id,
    'original_name', left(body ->> 'originalName', 255),
    'mime', object_mime,
    'size', object_size,
    'uploaded_by', actor.id,
    'uploaded_by_name', actor.name,
    'created_at', app.iso(file_created_at)
  ));
end;
$$;

create function api.create_file(body jsonb)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  select app.create_file(body)
$$;

revoke execute on function
  app.create_file(jsonb),
  api.create_file(jsonb)
from public, anon;

grant execute on function
  app.create_file(jsonb),
  api.create_file(jsonb)
to authenticated;

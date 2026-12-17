create function app.authorize_receipt_scan(body jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  file_id uuid;
  file_mime text;
begin
  perform app.require_role('owner');

  if jsonb_typeof(body) is distinct from 'object' then
    perform app.raise_error(400, 'validation', 'Some fields are invalid.', jsonb_build_object('field', 'body'));
  end if;

  file_id := app.require_uuid(body -> 'fileId', 'fileId');

  select f.mime into file_mime from public.files f where f.id = authorize_receipt_scan.file_id;

  if not found then
    perform app.raise_error(404, 'not_found', 'File not found.');
  end if;

  if file_mime <> all (array['image/jpeg', 'image/png', 'image/webp']) then
    perform app.raise_error(422, 'file.type_not_allowed', 'Receipt photos must be JPEG, PNG or WebP images.', jsonb_build_object('field', 'fileId'));
  end if;

  return jsonb_build_object('fileId', file_id, 'mime', file_mime);
end;
$$;

create function api.authorize_receipt_scan(body jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select app.authorize_receipt_scan(body)
$$;

revoke execute on function app.authorize_receipt_scan(jsonb), api.authorize_receipt_scan(jsonb) from public, anon;
grant execute on function app.authorize_receipt_scan(jsonb), api.authorize_receipt_scan(jsonb) to authenticated;

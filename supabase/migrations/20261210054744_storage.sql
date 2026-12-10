drop policy if exists address_photos_select on storage.objects;
drop policy if exists address_photos_insert on storage.objects;
drop policy if exists address_photos_update on storage.objects;
drop policy if exists address_photos_delete on storage.objects;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('files', 'files', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy files_select on storage.objects
for select to authenticated
using (
  bucket_id = 'files'
  and ((select app.has_role('owner')) or owner_id = (select auth.uid())::text)
);

create policy files_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'files'
  and (select app.is_active_employee())
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);

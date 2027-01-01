// Tables with no twin in the oracle. Columns are in the order of the target table.
const SOURCE_QUERIES = new Map([
  [
    "employee_credentials",
    "select u.id as employee_id, u.encrypted_password as password_hash, u.updated_at::timestamptz(3) from auth.users u join public.employees e on e.id = u.id",
  ],
  [
    "file_objects",
    "select name::uuid as id, created_at::timestamptz(3), owner_id::uuid as uploaded_by, coalesce(metadata ->> 'mimetype', '') as mime, (metadata ->> 'size')::int as size from storage.objects where bucket_id = 'files'",
  ],
  ["sessions", "select where false"],
]);

export const toSourceQuery = (table: string) => SOURCE_QUERIES.get(table) ?? `select * from public.${table}`;

# Legacy v0 prototype

The migration `supabase/migrations/20261210054726_legacy_v0.sql` moves the old prototype's public
tables, enum types and functions into the non-exposed schema `legacy_v0` with `ALTER ... SET
SCHEMA`. No rows are deleted. It moves these tables: booking_items, booking_template_items,
booking_templates, bookings, branches, container_movements, container_types, customer_addresses,
customer_price_overrides, customers, employee_attendance, employees, items, maintenance_logs,
maintenance_tasks, operational_expenses, product_pricing, products, salary_records, sale_lines,
sale_payments, sales, settings, streets, tenants, users, vehicles. It moves these types:
attendance_status, booking_cadence, booking_status, container_movement_type, customer_type,
expense_category, maintenance_scope, payment_method, sale_source, sale_status, schedule_kind,
subscription_plan, tenant_status, user_role. It moves these functions: insert_default_settings(uuid,
uuid), my_tenant_access(), superadmin_tenant_overview(uuid). The 12 old migration versions are
marked reverted in the migration history (history only). The bucket `customer-address-photos` row
is untouched.

The migration `supabase/migrations/20261210054744_storage.sql` drops the 4 policies below because
each reads the prototype `users` table, which is `legacy_v0.users` after the move. The signed-in
role cannot read that table, and Postgres checks that permission for every policy on
`storage.objects`, so every Storage upload and download would fail. The bucket had 0 objects when
the policies were dropped.

The policies originally read `public.users`; after the move that table is `legacy_v0.users`, so
this block uses `legacy_v0.users`:

```sql
create policy address_photos_select on storage.objects as permissive for select to public using ((bucket_id = 'customer-address-photos'::text) and ((storage.foldername(name))[1] in (select (users.tenant_id)::text as tenant_id from legacy_v0.users where (users.id = auth.uid()))));
create policy address_photos_insert on storage.objects as permissive for insert to public with check ((bucket_id = 'customer-address-photos'::text) and ((storage.foldername(name))[1] in (select (users.tenant_id)::text as tenant_id from legacy_v0.users where (users.id = auth.uid()))));
create policy address_photos_update on storage.objects as permissive for update to public using ((bucket_id = 'customer-address-photos'::text) and ((storage.foldername(name))[1] in (select (users.tenant_id)::text as tenant_id from legacy_v0.users where (users.id = auth.uid()))));
create policy address_photos_delete on storage.objects as permissive for delete to public using ((bucket_id = 'customer-address-photos'::text) and ((storage.foldername(name))[1] in (select (users.tenant_id)::text as tenant_id from legacy_v0.users where (users.id = auth.uid()))));
```

Recreating them also needs the signed-in role to read `legacy_v0.users`, which would break the new
`files` bucket again; a full pre-migration backup exists outside the repo with the owner.

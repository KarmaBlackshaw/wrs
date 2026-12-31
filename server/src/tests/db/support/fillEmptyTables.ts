import { sql, type Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";

const ONE_ROW_EACH = [
  "insert into public.sessions (token_hash, employee_id, created_at, last_used_at) select sha256('readable'), id, now(), now() from public.employees limit 1",
  "insert into public.attachments (created_at, record_type, record_id, file_id, created_by) select now(), t.record_type, gen_random_uuid(), f.id, e.id from public.attachment_record_types t, public.files f, public.employees e limit 1",
  "insert into public.receipts (created_at, file_id, merchant, receipt_date, total, created_by) select now(), f.id, 'Test', current_date, 1, e.id from public.files f, public.employees e limit 1",
  "insert into public.receipt_tag_links (receipt_id, tag_id) select r.id, t.id from public.receipts r, public.receipt_tags t limit 1",
  "insert into public.pay_line_adjustments (id, created_at, run_id, employee_id, amount, reason, created_by) select gen_random_uuid(), now(), r.id, e.id, 1, 'Test', e.id from public.pay_runs r, public.employees e limit 1",
  "insert into public.purchase_receipts (id, created_at, purchase_order_id, received_by) select gen_random_uuid(), now(), o.id, e.id from public.purchase_orders o, public.employees e limit 1",
  "insert into public.purchase_receipt_lines (id, created_at, purchase_receipt_id, purchase_order_line_id, qty, unit_cost) select gen_random_uuid(), now(), r.id, l.id, 1, 0 from public.purchase_receipts r, public.purchase_order_lines l limit 1",
  "insert into public.void_refunds (id, created_at, void_id, amount, method, created_by) select gen_random_uuid(), now(), v.id, 1, (enum_range(null::public.payment_method))[1], e.id from public.voids v, public.employees e limit 1",
];

export const fillEmptyTables = async (db: Kysely<TDatabase>) => {
  for (const statement of ONE_ROW_EACH) {
    await sql.raw(statement).execute(db);
  }
};

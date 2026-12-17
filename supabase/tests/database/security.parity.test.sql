begin;
create extension if not exists pgtap with schema extensions;

select plan(6);

create function pg_temp.holders(codes text[])
returns text
language sql
stable
as $$
  select coalesce(
    string_agg(
      case r.builtin_key when 'owner' then 'O' when 'cashier' then 'C' when 'rider' then 'R' when 'washer' then 'W' when 'helper' then 'H' end,
      '' order by r.builtin_key
    ),
    '-'
  )
  from public.roles r
  where r.builtin_key is not null
    and exists (select 1 from public.role_permissions rp where rp.role_id = r.id and rp.permission = any (holders.codes))
$$;

create function pg_temp.workspace_holders()
returns text
language sql
stable
as $$
  select coalesce(
    string_agg(
      case r.builtin_key when 'owner' then 'O' when 'cashier' then 'C' when 'rider' then 'R' when 'washer' then 'W' when 'helper' then 'H' end,
      '' order by r.builtin_key
    ),
    '-'
  )
  from public.roles r
  where r.builtin_key is not null
    and cardinality(app.workspaces(array(select rp.permission from public.role_permissions rp where rp.role_id = r.id))) > 0
$$;

create function pg_temp.quoted_codes(arguments text)
returns text[]
language sql
immutable
as $$
  select array(
    select quoted.match[1] collate "default"
    from regexp_matches(quoted_codes.arguments collate "default", '''([^'']*)''', 'g') with ordinality as quoted (match, position)
    order by quoted.position
  )
$$;

create function pg_temp.gate_calls(fn text)
returns text[]
language sql
stable
as $$
  select array(
    select case gate.match[1]
      when 'require_workspace' then 'workspace => ' || pg_temp.workspace_holders()
      else array_to_string(pg_temp.quoted_codes(gate.match[2]), ', ') || ' => ' || pg_temp.holders(pg_temp.quoted_codes(gate.match[2]))
    end
    from pg_catalog.pg_proc p
    cross join lateral regexp_matches(p.prosrc collate "default", 'app\.(require_permission|require_workspace)\(([^)]*)\)', 'g') with ordinality as gate (match, position)
    where p.pronamespace = 'app'::regnamespace and p.proname = gate_calls.fn
    order by gate.position
  )
$$;

select is(
  (
    select array_agg(
      (p.proname::text collate "default") || ' => ' || pg_temp.holders(pg_temp.quoted_codes((regexp_match(p.prosrc collate "default", 'app\.require_permission\(([^)]*)\)'))[1]))
      order by p.proname::text collate "C"
    )
    from pg_catalog.pg_proc p
    where p.pronamespace = 'app'::regnamespace
      and p.proname <> 'push_ops'
      and (select count(*) from regexp_matches(p.prosrc, 'app\.require_permission\(', 'g')) = 1
  ),
  (
    select array_agg(gate.fn || ' => ' || gate.old_letters order by gate.fn collate "C")
    from (
      values
      ('accept_sync_conflict', 'O'),
      ('add_pay_adjustment', 'O'),
      ('approve_customer', 'O'),
      ('approve_void', 'O'),
      ('approve_waiver_request', 'O'),
      ('authorize_receipt_scan', 'O'),
      ('cancel_purchase_order', 'O'),
      ('close_drawer', 'C'),
      ('close_purchase_order', 'O'),
      ('commit_container_return', 'C'),
      ('commit_distribution', 'O'),
      ('create_absence', 'O'),
      ('create_consumable', 'O'),
      ('create_counts', 'C'),
      ('create_credit_adjustment', 'O'),
      ('create_expense', 'OC'),
      ('create_lab_test', 'O'),
      ('create_maintenance_log', 'O'),
      ('create_meter_reading', 'OCWH'),
      ('create_movement', 'O'),
      ('create_pay_plan', 'O'),
      ('create_pay_run', 'O'),
      ('create_payment', 'C'),
      ('create_price', 'O'),
      ('create_product', 'O'),
      ('create_purchase_order', 'O'),
      ('create_receipt', 'O'),
      ('create_receipt_business', 'O'),
      ('create_receipt_category', 'O'),
      ('create_receipt_tag', 'O'),
      ('create_setting', 'O'),
      ('create_shortage', 'OC'),
      ('create_stock_entry', 'OC'),
      ('create_supplier', 'O'),
      ('create_variation', 'O'),
      ('create_void', 'OC'),
      ('create_waiver_request', 'C'),
      ('create_walk_in_sale', 'C'),
      ('create_water_reading', 'OCWH'),
      ('customer_pricing', 'O'),
      ('delete_expense', 'O'),
      ('delete_receipt', 'O'),
      ('delete_receipt_business', 'O'),
      ('delete_receipt_category', 'O'),
      ('delete_receipt_tag', 'O'),
      ('dismiss_pay_run_shortage', 'O'),
      ('exclude_pay_run_shortage', 'O'),
      ('finalize_pay_run', 'O'),
      ('get_credit_aging', 'O'),
      ('get_current_drawer', 'C'),
      ('get_customer', 'OCR'),
      ('get_customer_ledger', 'O'),
      ('get_customer_statement', 'O'),
      ('get_daily_closing_report', 'O'),
      ('get_daily_sales_report', 'O'),
      ('get_dashboard', 'O'),
      ('get_employee', 'O'),
      ('get_pay_run', 'O'),
      ('get_purchase_order', 'O'),
      ('get_receipt', 'O'),
      ('get_receipt_report', 'O'),
      ('get_report', 'O'),
      ('get_trip', 'OCR'),
      ('list_approvals', 'O'),
      ('list_consumables', 'OC'),
      ('list_counts', 'O'),
      ('list_customer_ownerships', 'O'),
      ('list_customers', 'OCR'),
      ('list_deliveries', 'OCR'),
      ('list_deposits', 'O'),
      ('list_digest_days', 'O'),
      ('list_drawer_sessions', 'O'),
      ('list_employee_options', 'OC'),
      ('list_employees', 'O'),
      ('list_expense_categories', 'OC'),
      ('list_expenses', 'O'),
      ('list_holdings', 'OC'),
      ('list_lab_tests', 'O'),
      ('list_loans', 'O'),
      ('list_maintenance', 'O'),
      ('list_meter_readings', 'OCWH'),
      ('list_movements', 'O'),
      ('list_pay_runs', 'O'),
      ('list_payments', 'O'),
      ('list_price_tiers', 'O'),
      ('list_product_prices', 'O'),
      ('list_purchase_orders', 'O'),
      ('list_receipt_options', 'O'),
      ('list_receipts', 'O'),
      ('list_receivables', 'O'),
      ('list_report_summaries', 'O'),
      ('list_sales', 'O'),
      ('list_settings', 'O'),
      ('list_stock_entries', 'O'),
      ('list_supplier_options', 'O'),
      ('list_suppliers', 'O'),
      ('list_trips', 'OCR'),
      ('list_water_readings', 'OCWH'),
      ('load_out_trip', 'C'),
      ('open_drawer', 'C'),
      ('preview_absence', 'O'),
      ('preview_distribution', 'O'),
      ('pull_snapshot', 'R'),
      ('put_consumable_usages', 'O'),
      ('quote_container_return', 'C'),
      ('quote_walk_in_sale', 'C'),
      ('receive_purchase_order', 'O'),
      ('receive_trip', 'C'),
      ('recompute_pay_run', 'O'),
      ('reconcile_trip', 'OC'),
      ('record_receivable_payment', 'O'),
      ('reject_loan', 'O'),
      ('reject_void', 'O'),
      ('reject_waiver_request', 'O'),
      ('release_loan', 'O'),
      ('remove_customer_price', 'O'),
      ('remove_price_tier', 'O'),
      ('report_csv', 'O'),
      ('send_purchase_order', 'O'),
      ('set_customer_credit', 'O'),
      ('set_customer_deposit_waiver', 'O'),
      ('set_customer_price', 'O'),
      ('set_customer_type', 'O'),
      ('set_employee_password', 'O'),
      ('set_price_tier', 'O'),
      ('update_consumable', 'O'),
      ('update_container_type', 'O'),
      ('update_customer', 'O'),
      ('update_employee', 'O'),
      ('update_expense', 'O'),
      ('update_pay_line_days', 'O'),
      ('update_product', 'O'),
      ('update_purchase_order', 'O'),
      ('update_receipt', 'O'),
      ('update_receipt_business', 'O'),
      ('update_receipt_category', 'O'),
      ('update_receipt_tag', 'O'),
      ('update_supplier', 'O'),
      ('void_sync_conflict', 'O'),
      ('create_role', 'O'),
      ('delete_role', 'O'),
      ('get_employee_access', 'O'),
      ('get_role', 'O'),
      ('list_role_options', 'O'),
      ('list_roles', 'O'),
      ('set_employee_access', 'O'),
      ('update_role', 'O')
    ) as gate (fn, old_letters)
  ),
  'criterion 1: every single-gate app function admits exactly the built-in roles of its old require_role gate (139 rows), and the 8 new roles RPCs are Owner-only'
);

select is(
  pg_temp.gate_calls('create_customer'),
  array['trips.drive => R', 'sales.customers_manage, sales.counter => OC'],
  'create_customer (old OCR): record mode admits R, online admits O and C'
);

select is(
  pg_temp.gate_calls('release_customer'),
  array['trips.drive => R', 'sales.customers_manage => O'],
  'release_customer (old OR): record mode admits R, online admits O'
);

select is(
  pg_temp.gate_calls('create_employee'),
  array['staff.manage => O', 'staff.roles => O'],
  'create_employee (old O): both staff.manage and staff.roles, held together only by Owner'
);

select is(
  pg_temp.gate_calls('push_ops'),
  array['workspace => OCRWH', 'trips.drive => R'],
  'push_ops (old any role + R for a legacy kind): any workspace, then trips.drive for legacy kinds'
);

select is(
  pg_temp.gate_calls('get_offline_functions'),
  array['workspace => OCRWH'],
  'get_offline_functions (old any role): any workspace'
);

select * from finish();
rollback;

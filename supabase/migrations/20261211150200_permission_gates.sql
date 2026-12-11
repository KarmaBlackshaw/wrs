do $$
declare
  hand_functions constant text[] := array[
    'create_customer', 'release_customer', 'list_holdings', 'list_deliveries', 'list_trips', 'load_out_trip',
    'push_ops', 'create_expense', 'list_employee_options', 'list_employees', 'create_employee', 'update_employee',
    'release_loan', 'list_approvals', 'create_pay_run', 'get_offline_functions'
  ];
  gate_pattern constant text := 'app\.require_role\(((?:\s*''[a-z]+''\s*,?)+)\)';
  mapping record;
  function_oids oid[];
  definition text;
  match_count integer;
  held_letters text;
  unknown_codes text[];
  rewritten_count integer := 0;
  leftover_functions text[];
begin
  for mapping in
    select gate.fn, gate.old_letters, gate.codes
    from (
      values
        ('create_price', 'O', array['inventory.manage']),
        ('create_product', 'O', array['inventory.manage']),
        ('create_setting', 'O', array['staff.settings']),
        ('list_product_prices', 'O', array['inventory.view']),
        ('list_settings', 'O', array['staff.settings']),
        ('update_container_type', 'O', array['inventory.manage']),
        ('close_drawer', 'C', array['sales.counter']),
        ('get_current_drawer', 'C', array['sales.counter']),
        ('list_drawer_sessions', 'O', array['sales.view']),
        ('open_drawer', 'C', array['sales.counter']),
        ('get_customer', 'OCR', array['sales.customers_view', 'sales.counter', 'receivables.view', 'receivables.collect', 'trips.drive']),
        ('list_customers', 'OCR', array['sales.customers_view', 'sales.counter', 'receivables.collect', 'trips.drive', 'reports.view']),
        ('approve_customer', 'O', array['sales.customers_manage']),
        ('set_customer_credit', 'O', array['sales.customers_manage']),
        ('set_customer_deposit_waiver', 'O', array['sales.customers_manage']),
        ('update_customer', 'O', array['sales.customers_manage']),
        ('commit_distribution', 'O', array['sales.customers_manage']),
        ('get_credit_aging', 'O', array['receivables.view']),
        ('list_customer_ownerships', 'O', array['sales.customers_view']),
        ('approve_waiver_request', 'O', array['sales.customers_manage']),
        ('create_waiver_request', 'C', array['sales.counter']),
        ('reject_waiver_request', 'O', array['sales.customers_manage']),
        ('commit_container_return', 'C', array['sales.counter']),
        ('quote_container_return', 'C', array['sales.counter']),
        ('create_counts', 'C', array['inventory.stock']),
        ('create_movement', 'O', array['inventory.manage']),
        ('list_counts', 'O', array['inventory.view']),
        ('list_movements', 'O', array['inventory.view']),
        ('create_walk_in_sale', 'C', array['sales.counter']),
        ('list_sales', 'O', array['sales.view', 'reports.view']),
        ('quote_walk_in_sale', 'C', array['sales.counter']),
        ('get_trip', 'OCR', array['trips.view', 'trips.dispatch', 'trips.drive']),
        ('receive_trip', 'C', array['trips.dispatch']),
        ('reconcile_trip', 'OC', array['trips.manage', 'trips.dispatch']),
        ('create_payment', 'C', array['receivables.collect']),
        ('list_deposits', 'O', array['receivables.view']),
        ('list_payments', 'O', array['receivables.view']),
        ('create_consumable', 'O', array['inventory.manage']),
        ('create_meter_reading', 'OCWH', array['inventory.manage', 'inventory.logs']),
        ('create_stock_entry', 'OC', array['inventory.manage', 'inventory.stock']),
        ('list_consumables', 'OC', array['inventory.view', 'inventory.stock', 'expenses.view', 'expenses.record', 'reports.view']),
        ('list_meter_readings', 'OCWH', array['inventory.view', 'inventory.logs']),
        ('list_stock_entries', 'O', array['inventory.view']),
        ('put_consumable_usages', 'O', array['inventory.manage']),
        ('update_consumable', 'O', array['inventory.manage']),
        ('delete_expense', 'O', array['expenses.manage']),
        ('list_expense_categories', 'OC', array['expenses.view', 'expenses.record']),
        ('list_expenses', 'O', array['expenses.view']),
        ('update_expense', 'O', array['expenses.manage']),
        ('approve_void', 'O', array['sales.manage']),
        ('create_void', 'OC', array['sales.manage', 'sales.counter']),
        ('reject_void', 'O', array['sales.manage']),
        ('get_employee', 'O', array['staff.view']),
        ('create_pay_plan', 'O', array['payroll.manage']),
        ('set_employee_password', 'O', array['staff.manage']),
        ('create_lab_test', 'O', array['inventory.manage']),
        ('create_maintenance_log', 'O', array['inventory.manage']),
        ('create_water_reading', 'OCWH', array['inventory.manage', 'inventory.logs']),
        ('list_lab_tests', 'O', array['inventory.view']),
        ('list_maintenance', 'O', array['inventory.view']),
        ('list_water_readings', 'OCWH', array['inventory.view', 'inventory.logs']),
        ('create_shortage', 'OC', array['trips.manage', 'trips.dispatch']),
        ('accept_sync_conflict', 'O', array['trips.manage']),
        ('list_loans', 'O', array['payroll.view']),
        ('reject_loan', 'O', array['payroll.manage']),
        ('create_absence', 'O', array['payroll.manage']),
        ('preview_absence', 'O', array['payroll.manage']),
        ('preview_distribution', 'O', array['sales.customers_manage']),
        ('void_sync_conflict', 'O', array['trips.manage']),
        ('get_report', 'O', array['reports.view']),
        ('list_report_summaries', 'O', array['reports.view']),
        ('report_csv', 'O', array['reports.view']),
        ('add_pay_adjustment', 'O', array['payroll.manage']),
        ('dismiss_pay_run_shortage', 'O', array['payroll.manage']),
        ('exclude_pay_run_shortage', 'O', array['payroll.manage']),
        ('finalize_pay_run', 'O', array['payroll.manage']),
        ('get_pay_run', 'O', array['payroll.view']),
        ('list_pay_runs', 'O', array['payroll.view']),
        ('recompute_pay_run', 'O', array['payroll.manage']),
        ('update_pay_line_days', 'O', array['payroll.manage']),
        ('get_dashboard', 'O', array['reports.view']),
        ('list_digest_days', 'O', array['reports.view']),
        ('pull_snapshot', 'R', array['trips.drive']),
        ('create_variation', 'O', array['inventory.manage']),
        ('customer_pricing', 'O', array['sales.customers_view']),
        ('list_price_tiers', 'O', array['inventory.view']),
        ('remove_customer_price', 'O', array['sales.customers_manage']),
        ('remove_price_tier', 'O', array['inventory.manage']),
        ('set_customer_price', 'O', array['sales.customers_manage']),
        ('set_customer_type', 'O', array['sales.customers_manage']),
        ('set_price_tier', 'O', array['inventory.manage']),
        ('update_product', 'O', array['inventory.manage']),
        ('create_supplier', 'O', array['inventory.manage']),
        ('list_supplier_options', 'O', array['inventory.view']),
        ('list_suppliers', 'O', array['inventory.view']),
        ('update_supplier', 'O', array['inventory.manage']),
        ('create_purchase_order', 'O', array['inventory.manage']),
        ('get_purchase_order', 'O', array['inventory.view']),
        ('list_purchase_orders', 'O', array['inventory.view']),
        ('update_purchase_order', 'O', array['inventory.manage']),
        ('cancel_purchase_order', 'O', array['inventory.manage']),
        ('close_purchase_order', 'O', array['inventory.manage']),
        ('send_purchase_order', 'O', array['inventory.manage']),
        ('receive_purchase_order', 'O', array['inventory.manage']),
        ('create_credit_adjustment', 'O', array['receivables.manage']),
        ('list_receivables', 'O', array['receivables.view']),
        ('record_receivable_payment', 'O', array['receivables.manage']),
        ('get_daily_closing_report', 'O', array['reports.view']),
        ('get_daily_sales_report', 'O', array['reports.view']),
        ('get_customer_ledger', 'O', array['receivables.view']),
        ('get_customer_statement', 'O', array['receivables.view']),
        ('create_receipt_business', 'O', array['receipts.manage']),
        ('create_receipt_category', 'O', array['receipts.manage']),
        ('create_receipt_tag', 'O', array['receipts.manage']),
        ('delete_receipt_business', 'O', array['receipts.manage']),
        ('delete_receipt_category', 'O', array['receipts.manage']),
        ('delete_receipt_tag', 'O', array['receipts.manage']),
        ('list_receipt_options', 'O', array['receipts.view']),
        ('update_receipt_business', 'O', array['receipts.manage']),
        ('update_receipt_category', 'O', array['receipts.manage']),
        ('update_receipt_tag', 'O', array['receipts.manage']),
        ('create_receipt', 'O', array['receipts.manage']),
        ('delete_receipt', 'O', array['receipts.manage']),
        ('get_receipt', 'O', array['receipts.view']),
        ('list_receipts', 'O', array['receipts.view']),
        ('update_receipt', 'O', array['receipts.manage']),
        ('get_receipt_report', 'O', array['receipts.view']),
        ('authorize_receipt_scan', 'O', array['receipts.manage'])
    ) as gate (fn, old_letters, codes)
  loop
    select array_agg(p.oid) into function_oids
    from pg_catalog.pg_proc p
    where p.pronamespace = 'app'::regnamespace and p.proname = mapping.fn;

    if coalesce(cardinality(function_oids), 0) <> 1 then
      raise exception 'permission_gates: app.% resolves to % functions', mapping.fn, coalesce(cardinality(function_oids), 0);
    end if;

    definition := pg_catalog.pg_get_functiondef(function_oids[1]);

    select count(*) into match_count
    from regexp_matches(definition, gate_pattern, 'g');

    if match_count <> 1 then
      raise exception 'permission_gates: app.% has % literal require_role calls', mapping.fn, match_count;
    end if;

    select string_agg(letters.letter, '' order by letters.role_order) into held_letters
    from (
      select distinct
        coalesce(substr('OCRWH', role_rank, 1), '?') as letter,
        coalesce(role_rank, 0) as role_order
      from regexp_matches((regexp_match(definition, gate_pattern))[1], '''([a-z]+)''', 'g') as role_literal,
        array_position(array['owner', 'cashier', 'rider', 'washer', 'helper'], role_literal[1]) as role_rank
    ) as letters;

    if held_letters is distinct from mapping.old_letters then
      raise exception 'permission_gates: app.% gate is % but the mapping expects %', mapping.fn, held_letters, mapping.old_letters;
    end if;

    select array_agg(wanted.code) into unknown_codes
    from unnest(mapping.codes) as wanted (code)
    where not exists (select 1 from public.permissions p where p.code = wanted.code);

    if unknown_codes is not null then
      raise exception 'permission_gates: app.% maps to unknown permissions %', mapping.fn, unknown_codes;
    end if;

    execute regexp_replace(
      definition,
      gate_pattern,
      'app.require_permission(' || array_to_string(array(select quote_literal(wanted.code) from unnest(mapping.codes) as wanted (code)), ', ') || ')'
    );

    rewritten_count := rewritten_count + 1;
  end loop;

  if rewritten_count <> 128 then
    raise exception 'permission_gates: rewrote % functions, expected 128', rewritten_count;
  end if;

  select array_agg(p.proname::text order by p.proname) into leftover_functions
  from pg_catalog.pg_proc p
  where p.pronamespace = 'app'::regnamespace
    and p.proname <> 'require_role'
    and p.proname <> all (hand_functions)
    and strpos(p.prosrc, 'app.require_role(') > 0;

  if leftover_functions is not null then
    raise exception 'permission_gates: app functions still call require_role: %', leftover_functions;
  end if;
end;
$$;

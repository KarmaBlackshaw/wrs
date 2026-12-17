begin;
create extension if not exists pgtap with schema extensions;

select plan(675);

create temp table ep_columns (ord serial, tbl name, col name, typ text, is_not_null boolean, default_expr text);

insert into ep_columns (tbl, col, typ, is_not_null, default_expr) values
  ('files', 'id', 'uuid', true, null),
  ('files', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('files', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('files', 'original_name', 'character varying(255)', true, null),
  ('files', 'mime', 'character varying(100)', true, null),
  ('files', 'size', 'integer', true, null),
  ('files', 'uploaded_by', 'uuid', true, null),
  ('expense_categories', 'id', 'uuid', true, null),
  ('expense_categories', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('expense_categories', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('expense_categories', 'name', 'character varying(64)', true, null),
  ('expense_categories', 'active', 'boolean', true, 'true'),
  ('expenses', 'id', 'uuid', true, null),
  ('expenses', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('expenses', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('expenses', 'category_id', 'uuid', true, null),
  ('expenses', 'amount', 'integer', true, null),
  ('expenses', 'date', 'date', true, null),
  ('expenses', 'paid_by', 'uuid', true, null),
  ('expenses', 'source', 'expense_source', true, null),
  ('expenses', 'drawer_session_id', 'uuid', false, null),
  ('expenses', 'consumable_id', 'uuid', false, null),
  ('expenses', 'qty', 'numeric(10,3)', false, null),
  ('expenses', 'ref_type', 'character varying(32)', false, null),
  ('expenses', 'ref_id', 'uuid', false, null),
  ('expenses', 'receipt_file_id', 'uuid', false, null),
  ('expenses', 'note', 'character varying(255)', false, null),
  ('expenses', 'deleted_at', 'timestamp(3) with time zone', false, null),
  ('expenses', 'deleted_by', 'uuid', false, null),
  ('pay_runs', 'id', 'uuid', true, null),
  ('pay_runs', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('pay_runs', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('pay_runs', 'frequency', 'pay_frequency', true, null),
  ('pay_runs', 'period_start', 'date', true, null),
  ('pay_runs', 'period_end', 'date', true, null),
  ('pay_runs', 'status', 'pay_run_status', true, 'draft'),
  ('pay_runs', 'finalized_by', 'uuid', false, null),
  ('pay_runs', 'finalized_at', 'timestamp(3) with time zone', false, null),
  ('pay_lines', 'run_id', 'uuid', true, null),
  ('pay_lines', 'employee_id', 'uuid', true, null),
  ('pay_lines', 'days_worked', 'integer', true, '0'),
  ('pay_lines', 'delivered', 'integer', true, '0'),
  ('pay_lines', 'base', 'integer', true, null),
  ('pay_lines', 'incentive', 'integer', true, '0'),
  ('pay_lines', 'adjustments', 'integer', true, '0'),
  ('pay_lines', 'deductions', 'jsonb', true, null),
  ('pay_lines', 'net', 'integer', true, null),
  ('pay_lines', 'days_worked_override', 'integer', false, null),
  ('pay_lines', 'paid_leave_days', 'smallint', true, '0'),
  ('pay_lines', 'unpaid_leave_days', 'smallint', true, '0'),
  ('pay_lines', 'credit_held', 'integer', true, '0'),
  ('pay_lines', 'credit_recovered', 'integer', true, '0'),
  ('pay_lines', 'carried_over', 'integer', true, '0'),
  ('pay_line_adjustments', 'id', 'uuid', true, null),
  ('pay_line_adjustments', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('pay_line_adjustments', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('pay_line_adjustments', 'run_id', 'uuid', true, null),
  ('pay_line_adjustments', 'employee_id', 'uuid', true, null),
  ('pay_line_adjustments', 'amount', 'integer', true, null),
  ('pay_line_adjustments', 'reason', 'character varying(255)', true, null),
  ('pay_line_adjustments', 'created_by', 'uuid', true, null),
  ('loans', 'id', 'uuid', true, null),
  ('loans', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('loans', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('loans', 'employee_id', 'uuid', true, null),
  ('loans', 'type', 'loan_type', true, null),
  ('loans', 'principal', 'integer', true, null),
  ('loans', 'rate_pct', 'numeric(5,2)', true, '0'),
  ('loans', 'method', 'loan_method', false, null),
  ('loans', 'term_months', 'integer', false, null),
  ('loans', 'status', 'loan_status', true, 'requested'),
  ('loans', 'approved_by', 'uuid', false, null),
  ('loans', 'released_at', 'timestamp(3) with time zone', false, null),
  ('loans', 'authorization_file_id', 'uuid', false, null),
  ('loans', 'decided_at', 'timestamp(3) with time zone', false, null),
  ('loans', 'decision_reason', 'character varying(255)', false, null),
  ('installments', 'loan_id', 'uuid', true, null),
  ('installments', 'seq', 'integer', true, null),
  ('installments', 'due', 'date', true, null),
  ('installments', 'principal_part', 'integer', true, null),
  ('installments', 'interest_part', 'integer', true, null),
  ('installments', 'paid', 'boolean', true, 'false'),
  ('installments', 'pay_run_id', 'uuid', false, null),
  ('voids', 'id', 'uuid', true, null),
  ('voids', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('voids', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('voids', 'ref_type', 'character varying(32)', true, null),
  ('voids', 'ref_id', 'uuid', true, null),
  ('voids', 'reason', 'character varying(255)', true, null),
  ('voids', 'requested_by', 'uuid', true, null),
  ('voids', 'status', 'approval_status', true, null),
  ('voids', 'approved_by', 'uuid', false, null),
  ('voids', 'decided_at', 'timestamp(3) with time zone', false, null),
  ('voids', 'amount', 'integer', true, null),
  ('voids', 'decision_reason', 'character varying(255)', false, null),
  ('void_refunds', 'id', 'uuid', true, null),
  ('void_refunds', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('void_refunds', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('void_refunds', 'void_id', 'uuid', true, null),
  ('void_refunds', 'amount', 'integer', true, null),
  ('void_refunds', 'method', 'payment_method', true, null),
  ('void_refunds', 'drawer_session_id', 'uuid', false, null),
  ('void_refunds', 'created_by', 'uuid', true, null),
  ('approval_requests', 'id', 'uuid', true, null),
  ('approval_requests', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('approval_requests', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('approval_requests', 'kind', 'approval_request_kind', true, null),
  ('approval_requests', 'customer_id', 'uuid', true, null),
  ('approval_requests', 'requested_by', 'uuid', true, null),
  ('approval_requests', 'status', 'approval_status', true, 'pending'),
  ('approval_requests', 'decision_reason', 'character varying(255)', false, null),
  ('approval_requests', 'decided_by', 'uuid', false, null),
  ('approval_requests', 'decided_at', 'timestamp(3) with time zone', false, null),
  ('absences', 'id', 'uuid', true, null),
  ('absences', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('absences', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('absences', 'employee_id', 'uuid', true, null),
  ('absences', 'from', 'date', true, null),
  ('absences', 'to', 'date', true, null),
  ('absences', 'created_by', 'uuid', true, null),
  ('coverage_assignments', 'absence_id', 'uuid', true, null),
  ('coverage_assignments', 'customer_id', 'uuid', true, null),
  ('coverage_assignments', 'covering_rider_id', 'uuid', true, null),
  ('client_ops', 'id', 'uuid', true, null),
  ('client_ops', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('client_ops', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('client_ops', 'employee_id', 'uuid', true, null),
  ('client_ops', 'kind', 'character varying(32)', true, null),
  ('client_ops', 'status', 'client_op_status', true, null),
  ('client_ops', 'ref_type', 'character varying(32)', false, null),
  ('client_ops', 'ref_id', 'uuid', false, null),
  ('client_ops', 'customer_id', 'uuid', false, null),
  ('sync_conflicts', 'id', 'uuid', true, null),
  ('sync_conflicts', 'created_at', 'timestamp(3) with time zone', true, 'app.now()'),
  ('sync_conflicts', 'updated_at', 'timestamp(3) with time zone', true, 'now()'),
  ('sync_conflicts', 'client_op_id', 'uuid', true, null),
  ('sync_conflicts', 'employee_id', 'uuid', true, null),
  ('sync_conflicts', 'op_kind', 'character varying(32)', true, null),
  ('sync_conflicts', 'codes', 'jsonb', true, null),
  ('sync_conflicts', 'payload', 'jsonb', true, null),
  ('sync_conflicts', 'ref_type', 'character varying(32)', false, null),
  ('sync_conflicts', 'ref_id', 'uuid', false, null),
  ('sync_conflicts', 'status', 'sync_conflict_status', true, 'pending'),
  ('sync_conflicts', 'decided_by', 'uuid', false, null),
  ('sync_conflicts', 'decided_at', 'timestamp(3) with time zone', false, null),
  ('sync_conflicts', 'decision_reason', 'character varying(255)', false, null),
  ('sync_conflicts', 'message', 'character varying(255)', false, null);

select has_table('public', t, 'public.' || t || ' exists')
from unnest(array['files', 'expense_categories', 'expenses', 'pay_runs', 'pay_lines', 'pay_line_adjustments', 'loans', 'installments', 'voids', 'void_refunds', 'approval_requests', 'absences', 'coverage_assignments', 'client_ops', 'sync_conflicts']::name[]) as t;

select columns_are('public', tbl, array_agg(col order by ord), 'public.' || tbl || ' has exactly the final Knex columns')
from ep_columns
group by tbl
order by min(ord);

select col_type_is('public', tbl, col, typ, tbl || '.' || col || ' is ' || typ)
from ep_columns
order by ord;

select case
  when is_not_null then col_not_null('public', tbl, col, tbl || '.' || col || ' is not null')
  else col_is_null('public', tbl, col, tbl || '.' || col || ' is nullable')
end
from ep_columns
order by ord;

select case
  when default_expr is null then col_hasnt_default('public', tbl, col, tbl || '.' || col || ' has no default')
  else col_default_is('public', tbl, col, default_expr, tbl || '.' || col || ' defaults to ' || default_expr)
end
from ep_columns
order by ord;

select col_is_pk('public', 'files', array['id']::name[], 'files pk (id)');
select col_is_pk('public', 'expense_categories', array['id']::name[], 'expense_categories pk (id)');
select col_is_pk('public', 'expenses', array['id']::name[], 'expenses pk (id)');
select col_is_pk('public', 'pay_runs', array['id']::name[], 'pay_runs pk (id)');
select col_is_pk('public', 'pay_lines', array['run_id', 'employee_id']::name[], 'pay_lines pk (run_id, employee_id)');
select col_is_pk('public', 'pay_line_adjustments', array['id']::name[], 'pay_line_adjustments pk (id)');
select col_is_pk('public', 'loans', array['id']::name[], 'loans pk (id)');
select col_is_pk('public', 'installments', array['loan_id', 'seq']::name[], 'installments pk (loan_id, seq)');
select col_is_pk('public', 'voids', array['id']::name[], 'voids pk (id)');
select col_is_pk('public', 'void_refunds', array['id']::name[], 'void_refunds pk (id)');
select col_is_pk('public', 'approval_requests', array['id']::name[], 'approval_requests pk (id)');
select col_is_pk('public', 'absences', array['id']::name[], 'absences pk (id)');
select col_is_pk('public', 'coverage_assignments', array['absence_id', 'customer_id']::name[], 'coverage_assignments pk (absence_id, customer_id)');
select col_is_pk('public', 'client_ops', array['id']::name[], 'client_ops pk (id)');
select col_is_pk('public', 'sync_conflicts', array['id']::name[], 'sync_conflicts pk (id)');

select fk_ok('public', 'files', 'uploaded_by', 'public', 'employees', 'id', 'files.uploaded_by references employees');
select fk_ok('public', 'expenses', 'category_id', 'public', 'expense_categories', 'id', 'expenses.category_id references expense_categories');
select fk_ok('public', 'expenses', 'paid_by', 'public', 'employees', 'id', 'expenses.paid_by references employees');
select fk_ok('public', 'expenses', 'drawer_session_id', 'public', 'drawer_sessions', 'id', 'expenses.drawer_session_id references drawer_sessions');
select fk_ok('public', 'expenses', 'consumable_id', 'public', 'consumables', 'id', 'expenses.consumable_id references consumables');
select fk_ok('public', 'expenses', 'receipt_file_id', 'public', 'files', 'id', 'expenses.receipt_file_id references files');
select fk_ok('public', 'expenses', 'deleted_by', 'public', 'employees', 'id', 'expenses.deleted_by references employees');
select fk_ok('public', 'pay_runs', 'finalized_by', 'public', 'employees', 'id', 'pay_runs.finalized_by references employees');
select fk_ok('public', 'pay_lines', 'run_id', 'public', 'pay_runs', 'id', 'pay_lines.run_id references pay_runs');
select fk_ok('public', 'pay_lines', 'employee_id', 'public', 'employees', 'id', 'pay_lines.employee_id references employees');
select fk_ok('public', 'pay_line_adjustments', 'run_id', 'public', 'pay_runs', 'id', 'pay_line_adjustments.run_id references pay_runs');
select fk_ok('public', 'pay_line_adjustments', 'employee_id', 'public', 'employees', 'id', 'pay_line_adjustments.employee_id references employees');
select fk_ok('public', 'pay_line_adjustments', 'created_by', 'public', 'employees', 'id', 'pay_line_adjustments.created_by references employees');
select fk_ok('public', 'loans', 'employee_id', 'public', 'employees', 'id', 'loans.employee_id references employees');
select fk_ok('public', 'loans', 'approved_by', 'public', 'employees', 'id', 'loans.approved_by references employees');
select fk_ok('public', 'loans', 'authorization_file_id', 'public', 'files', 'id', 'loans.authorization_file_id references files');
select fk_ok('public', 'installments', 'loan_id', 'public', 'loans', 'id', 'installments.loan_id references loans');
select fk_ok('public', 'installments', 'pay_run_id', 'public', 'pay_runs', 'id', 'installments.pay_run_id references pay_runs');
select fk_ok('public', 'voids', 'requested_by', 'public', 'employees', 'id', 'voids.requested_by references employees');
select fk_ok('public', 'voids', 'approved_by', 'public', 'employees', 'id', 'voids.approved_by references employees');
select fk_ok('public', 'void_refunds', 'void_id', 'public', 'voids', 'id', 'void_refunds.void_id references voids');
select fk_ok('public', 'void_refunds', 'drawer_session_id', 'public', 'drawer_sessions', 'id', 'void_refunds.drawer_session_id references drawer_sessions');
select fk_ok('public', 'void_refunds', 'created_by', 'public', 'employees', 'id', 'void_refunds.created_by references employees');
select fk_ok('public', 'approval_requests', 'customer_id', 'public', 'customers', 'id', 'approval_requests.customer_id references customers');
select fk_ok('public', 'approval_requests', 'requested_by', 'public', 'employees', 'id', 'approval_requests.requested_by references employees');
select fk_ok('public', 'approval_requests', 'decided_by', 'public', 'employees', 'id', 'approval_requests.decided_by references employees');
select fk_ok('public', 'absences', 'employee_id', 'public', 'employees', 'id', 'absences.employee_id references employees');
select fk_ok('public', 'absences', 'created_by', 'public', 'employees', 'id', 'absences.created_by references employees');
select fk_ok('public', 'coverage_assignments', 'absence_id', 'public', 'absences', 'id', 'coverage_assignments.absence_id references absences');
select fk_ok('public', 'coverage_assignments', 'customer_id', 'public', 'customers', 'id', 'coverage_assignments.customer_id references customers');
select fk_ok('public', 'coverage_assignments', 'covering_rider_id', 'public', 'employees', 'id', 'coverage_assignments.covering_rider_id references employees');
select fk_ok('public', 'client_ops', 'employee_id', 'public', 'employees', 'id', 'client_ops.employee_id references employees');
select fk_ok('public', 'sync_conflicts', 'client_op_id', 'public', 'client_ops', 'id', 'sync_conflicts.client_op_id references client_ops');
select fk_ok('public', 'sync_conflicts', 'employee_id', 'public', 'employees', 'id', 'sync_conflicts.employee_id references employees');
select fk_ok('public', 'sync_conflicts', 'decided_by', 'public', 'employees', 'id', 'sync_conflicts.decided_by references employees');

select fk_ok('public', 'shortages', 'excluded_run_id', 'public', 'pay_runs', 'id', 'deferred FK shortages.excluded_run_id references pay_runs');
select fk_ok('public', 'shortages', 'deducted_run_id', 'public', 'pay_runs', 'id', 'deferred FK shortages.deducted_run_id references pay_runs');
select fk_ok('public', 'lab_tests', 'file_id', 'public', 'files', 'id', 'deferred FK lab_tests.file_id references files');

select is(
  (select confdeltype::text from pg_constraint where conrelid = 'public.coverage_assignments'::regclass and confrelid = 'public.absences'::regclass),
  'c',
  'coverage_assignments.absence_id -> absences is on delete cascade (Knex onDelete CASCADE)'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and conrelid = any (array['public.files', 'public.expense_categories', 'public.expenses', 'public.pay_runs', 'public.pay_lines', 'public.pay_line_adjustments', 'public.loans', 'public.installments', 'public.voids', 'public.void_refunds', 'public.approval_requests', 'public.absences', 'public.coverage_assignments', 'public.client_ops', 'public.sync_conflicts']::regclass[]) and confdeltype <> 'a'),
  1::bigint,
  'only coverage_assignments.absence_id declares a delete rule; every other FK keeps the Knex default (no action)'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and conrelid = any (array['public.files', 'public.expense_categories', 'public.expenses', 'public.pay_runs', 'public.pay_lines', 'public.pay_line_adjustments', 'public.loans', 'public.installments', 'public.voids', 'public.void_refunds', 'public.approval_requests', 'public.absences', 'public.coverage_assignments', 'public.client_ops', 'public.sync_conflicts']::regclass[])),
  35::bigint,
  'the 15 new tables carry exactly the 35 FKs listed above'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and conrelid = any (array['public.shortages', 'public.lab_tests']::regclass[]) and confrelid = any (array['public.pay_runs', 'public.files']::regclass[])),
  3::bigint,
  'shortages.excluded_run_id, shortages.deducted_run_id and lab_tests.file_id are the only deferred FKs, each present once'
);

select is(
  (select count(*) from pg_constraint where contype = 'f' and confrelid = any (array['public.pay_runs', 'public.files', 'public.expense_categories', 'public.loans', 'public.voids', 'public.absences', 'public.client_ops']::regclass[]) and conrelid <> all (array['public.expenses', 'public.pay_lines', 'public.pay_line_adjustments', 'public.loans', 'public.installments', 'public.void_refunds', 'public.coverage_assignments', 'public.sync_conflicts', 'public.shortages', 'public.lab_tests', 'public.attachments', 'public.receipts']::regclass[])),
  0::bigint,
  'no FK to a table of this file comes from outside the 10 child tables, attachments.file_id and receipts.file_id, so no deferred FK is missing'
);

select has_index('public', 'files', 'files_updated_at_index', array['updated_at']::name[], 'files index files_updated_at_index');
select has_index('public', 'expense_categories', 'expense_categories_updated_at_index', array['updated_at']::name[], 'expense_categories index expense_categories_updated_at_index');
select has_index('public', 'expenses', 'expenses_updated_at_index', array['updated_at']::name[], 'expenses index expenses_updated_at_index');
select has_index('public', 'pay_runs', 'pay_runs_updated_at_index', array['updated_at']::name[], 'pay_runs index pay_runs_updated_at_index');
select has_index('public', 'pay_line_adjustments', 'pay_line_adjustments_updated_at_index', array['updated_at']::name[], 'pay_line_adjustments index pay_line_adjustments_updated_at_index');
select has_index('public', 'loans', 'loans_updated_at_index', array['updated_at']::name[], 'loans index loans_updated_at_index');
select has_index('public', 'voids', 'voids_updated_at_index', array['updated_at']::name[], 'voids index voids_updated_at_index');
select has_index('public', 'void_refunds', 'void_refunds_updated_at_index', array['updated_at']::name[], 'void_refunds index void_refunds_updated_at_index');
select has_index('public', 'approval_requests', 'approval_requests_updated_at_index', array['updated_at']::name[], 'approval_requests index approval_requests_updated_at_index');
select has_index('public', 'absences', 'absences_updated_at_index', array['updated_at']::name[], 'absences index absences_updated_at_index');
select has_index('public', 'client_ops', 'client_ops_updated_at_index', array['updated_at']::name[], 'client_ops index client_ops_updated_at_index');
select has_index('public', 'sync_conflicts', 'sync_conflicts_updated_at_index', array['updated_at']::name[], 'sync_conflicts index sync_conflicts_updated_at_index');
select has_index('public', 'files', 'files_uploaded_by_index', array['uploaded_by']::name[], 'files index files_uploaded_by_index');
select has_index('public', 'expenses', 'expenses_category_id_index', array['category_id']::name[], 'expenses index expenses_category_id_index');
select has_index('public', 'expenses', 'expenses_paid_by_index', array['paid_by']::name[], 'expenses index expenses_paid_by_index');
select has_index('public', 'expenses', 'expenses_drawer_session_id_index', array['drawer_session_id']::name[], 'expenses index expenses_drawer_session_id_index');
select has_index('public', 'expenses', 'expenses_consumable_id_index', array['consumable_id']::name[], 'expenses index expenses_consumable_id_index');
select has_index('public', 'expenses', 'expenses_receipt_file_id_index', array['receipt_file_id']::name[], 'expenses index expenses_receipt_file_id_index');
select has_index('public', 'expenses', 'expenses_deleted_by_index', array['deleted_by']::name[], 'expenses index expenses_deleted_by_index');
select has_index('public', 'pay_runs', 'pay_runs_finalized_by_index', array['finalized_by']::name[], 'pay_runs index pay_runs_finalized_by_index');
select has_index('public', 'pay_lines', 'pay_lines_employee_id_index', array['employee_id']::name[], 'pay_lines index pay_lines_employee_id_index');
select has_index('public', 'pay_line_adjustments', 'pay_line_adjustments_run_id_index', array['run_id']::name[], 'pay_line_adjustments index pay_line_adjustments_run_id_index');
select has_index('public', 'pay_line_adjustments', 'pay_line_adjustments_employee_id_index', array['employee_id']::name[], 'pay_line_adjustments index pay_line_adjustments_employee_id_index');
select has_index('public', 'pay_line_adjustments', 'pay_line_adjustments_created_by_index', array['created_by']::name[], 'pay_line_adjustments index pay_line_adjustments_created_by_index');
select has_index('public', 'loans', 'loans_employee_id_index', array['employee_id']::name[], 'loans index loans_employee_id_index');
select has_index('public', 'loans', 'loans_approved_by_index', array['approved_by']::name[], 'loans index loans_approved_by_index');
select has_index('public', 'loans', 'loans_authorization_file_id_index', array['authorization_file_id']::name[], 'loans index loans_authorization_file_id_index');
select has_index('public', 'installments', 'installments_pay_run_id_index', array['pay_run_id']::name[], 'installments index installments_pay_run_id_index');
select has_index('public', 'voids', 'voids_requested_by_index', array['requested_by']::name[], 'voids index voids_requested_by_index');
select has_index('public', 'voids', 'voids_approved_by_index', array['approved_by']::name[], 'voids index voids_approved_by_index');
select has_index('public', 'void_refunds', 'void_refunds_void_id_index', array['void_id']::name[], 'void_refunds index void_refunds_void_id_index');
select has_index('public', 'void_refunds', 'void_refunds_drawer_session_id_index', array['drawer_session_id']::name[], 'void_refunds index void_refunds_drawer_session_id_index');
select has_index('public', 'void_refunds', 'void_refunds_created_by_index', array['created_by']::name[], 'void_refunds index void_refunds_created_by_index');
select has_index('public', 'approval_requests', 'approval_requests_customer_id_index', array['customer_id']::name[], 'approval_requests index approval_requests_customer_id_index');
select has_index('public', 'approval_requests', 'approval_requests_requested_by_index', array['requested_by']::name[], 'approval_requests index approval_requests_requested_by_index');
select has_index('public', 'approval_requests', 'approval_requests_decided_by_index', array['decided_by']::name[], 'approval_requests index approval_requests_decided_by_index');
select has_index('public', 'absences', 'absences_created_by_index', array['created_by']::name[], 'absences index absences_created_by_index');
select has_index('public', 'coverage_assignments', 'coverage_assignments_customer_id_index', array['customer_id']::name[], 'coverage_assignments index coverage_assignments_customer_id_index');
select has_index('public', 'coverage_assignments', 'coverage_assignments_covering_rider_id_index', array['covering_rider_id']::name[], 'coverage_assignments index coverage_assignments_covering_rider_id_index');
select has_index('public', 'client_ops', 'client_ops_employee_id_index', array['employee_id']::name[], 'client_ops index client_ops_employee_id_index');
select has_index('public', 'sync_conflicts', 'sync_conflicts_client_op_id_index', array['client_op_id']::name[], 'sync_conflicts index sync_conflicts_client_op_id_index');
select has_index('public', 'sync_conflicts', 'sync_conflicts_employee_id_index', array['employee_id']::name[], 'sync_conflicts index sync_conflicts_employee_id_index');
select has_index('public', 'sync_conflicts', 'sync_conflicts_decided_by_index', array['decided_by']::name[], 'sync_conflicts index sync_conflicts_decided_by_index');
select has_index('public', 'absences', 'absences_employee_id_from_index', array['employee_id', '"from"']::name[], 'absences index absences_employee_id_from_index');
select has_index('public', 'voids', 'voids_ref_type_ref_id_index', array['ref_type', 'ref_id']::name[], 'voids index voids_ref_type_ref_id_index');
select has_index('public', 'client_ops', 'client_ops_customer_id_index', array['customer_id']::name[], 'client_ops index client_ops_customer_id_index');

select has_index('public', 'pay_lines', 'pay_lines_pkey', array['run_id', 'employee_id']::name[], 'pay_lines.run_id fk is covered by the pk');
select has_index('public', 'installments', 'installments_pkey', array['loan_id', 'seq']::name[], 'installments.loan_id fk is covered by the pk');
select has_index('public', 'coverage_assignments', 'coverage_assignments_pkey', array['absence_id', 'customer_id']::name[], 'coverage_assignments.absence_id fk is covered by the pk');
select has_index('public', 'absences', 'absences_employee_id_from_index', array['employee_id', '"from"']::name[], 'absences.employee_id fk is covered by the (employee_id, from) index');
select has_index('public', 'client_ops', 'client_ops_pkey', array['id']::name[], 'client_ops primary key is named client_ops_pkey');
select index_is_unique('public', 'expense_categories', 'expense_categories_name_unique', 'expense_categories_name_unique is unique');
select is(
  (select pg_get_indexdef(indexrelid) from pg_index where indexrelid = 'public.expense_categories_name_unique'::regclass),
  'CREATE UNIQUE INDEX expense_categories_name_unique ON public.expense_categories USING btree (lower((name)::text))',
  'expense_categories_name_unique is on lower(name) (D20)'
);


select has_trigger('public', t, 'touch_updated_at', t || ' has the touch_updated_at trigger')
from unnest(array['files', 'expense_categories', 'expenses', 'pay_runs', 'pay_line_adjustments', 'loans', 'voids', 'void_refunds', 'approval_requests', 'absences', 'client_ops', 'sync_conflicts']::name[]) as t;

select trigger_is('public', t, 'touch_updated_at', 'app', 'touch_updated_at', t || '.touch_updated_at calls app.touch_updated_at()')
from unnest(array['files', 'expense_categories', 'expenses', 'pay_runs', 'pay_line_adjustments', 'loans', 'voids', 'void_refunds', 'approval_requests', 'absences', 'client_ops', 'sync_conflicts']::name[]) as t;

select hasnt_trigger('public', t, 'touch_updated_at', t || ' has no touch_updated_at trigger (no record columns)')
from unnest(array['pay_lines', 'installments', 'coverage_assignments']::name[]) as t;

select ok(not has_table_privilege('anon', 'public.' || t, 'select,insert,update,delete,references,trigger'), t || ' grants nothing to anon')
from unnest(array['files', 'expense_categories', 'expenses', 'pay_runs', 'pay_lines', 'pay_line_adjustments', 'loans', 'installments', 'voids', 'void_refunds', 'approval_requests', 'absences', 'coverage_assignments', 'client_ops', 'sync_conflicts']::name[]) as t;

select is(
  (select count(*) from pg_constraint where contype = 'c' and conrelid = 'public.files'::regclass),
  1::bigint,
  'files.size carries the unsigned check (Knex integer unsigned)'
);

select is(
  (select count(*) from information_schema.tables where table_schema = 'public'),
  61::bigint,
  'core 11 + permissions 4 + ops 16 + expense_payroll 15 + pricing 2 + purchasing 5 + attachments 2 + receivables 1 + receipts 5 = 61 tables in public'
);

create temp table ep_ids as
select
  gen_random_uuid() as owner_id,
  gen_random_uuid() as customer_id,
  gen_random_uuid() as drawer_id,
  gen_random_uuid() as consumable_id,
  gen_random_uuid() as category_id,
  gen_random_uuid() as expense_id,
  gen_random_uuid() as file_id,
  gen_random_uuid() as run_id,
  gen_random_uuid() as loan_id,
  gen_random_uuid() as void_id,
  gen_random_uuid() as absence_id,
  gen_random_uuid() as op_id,
  gen_random_uuid() as ghost_id,
  md5(random()::text) as name_suffix;

insert into auth.users (id) select owner_id from ep_ids;

insert into public.employees (id, username, hire_date, first_name, last_name, role_id)
select owner_id, 'ep_owner_' || replace(owner_id::text, '-', ''), '2026-01-05', 'Ana', 'Reyes', pg_temp.builtin_role_id('owner') from ep_ids;

insert into public.customers (id, first_name, last_name, phone, address)
select customer_id, 'Liza', 'Cruz', 'ep-' || left(replace(customer_id::text, '-', ''), 20), 'Purok 1' from ep_ids;

insert into public.drawer_sessions (id, cashier_id, opened_at, opening_cash)
select drawer_id, owner_id, '2026-12-09T16:00:00Z', 50000 from ep_ids;

insert into public.consumables (id, name, unit, kind)
select consumable_id, 'Ep filter', 'pc', 'per_unit' from ep_ids;

select set_config('wrs.now', '2026-12-09T16:00:00.000Z', true);

insert into public.files (id, updated_at, original_name, mime, size, uploaded_by)
select file_id, '2000-01-01T00:00:00Z', 'receipt.png', 'image/png', 10485760, owner_id from ep_ids;

select is(
  (select created_at from public.files f join ep_ids i on f.id = i.file_id),
  '2026-12-09 16:00:00+00'::timestamptz,
  'created_at defaults to app.now(): wrs.now 2026-12-09T16:00:00.000Z is the business time'
);

select is(
  (select size from public.files f join ep_ids i on f.id = i.file_id),
  10485760,
  'files.size holds the 10 MiB upload limit (10 * 1024 * 1024 = 10485760)'
);

select throws_ok(
  format('insert into public.files (id, original_name, mime, size, uploaded_by) values (gen_random_uuid(), ''a.png'', ''image/png'', -1, %L)', (select owner_id from ep_ids)),
  '23514',
  null,
  'files.size -1 breaks the unsigned check'
);

update public.files set size = 10485760 where id = (select file_id from ep_ids);

select is(
  (select updated_at from public.files f join ep_ids i on f.id = i.file_id),
  '2000-01-01 00:00:00+00'::timestamptz,
  'a no-op update (size 10485760 -> 10485760) leaves updated_at alone'
);

update public.files set size = 2048 where id = (select file_id from ep_ids);

select ok(
  (select updated_at > '2000-01-01T00:00:00Z' from public.files f join ep_ids i on f.id = i.file_id),
  'a real update (size 10485760 -> 2048) moves updated_at to now()'
);

insert into public.expense_categories (id, name) select category_id, 'Fuel' || name_suffix from ep_ids;

select is(
  (select active from public.expense_categories c join ep_ids i on c.id = i.category_id),
  true,
  'expense_categories.active defaults to true'
);

select throws_ok(
  $$insert into public.expense_categories (id, name) select gen_random_uuid(), 'fuel' || name_suffix from ep_ids$$,
  '23505',
  'duplicate key value violates unique constraint "expense_categories_name_unique"',
  'category fuel collides with Fuel on lower(name), the MySQL _ai_ci case rule (D20)'
);

select throws_ok(
  $$insert into public.expense_categories (id, name) select gen_random_uuid(), 'FUEL' || name_suffix from ep_ids$$,
  '23505',
  'duplicate key value violates unique constraint "expense_categories_name_unique"',
  'category FUEL collides with Fuel on lower(name)'
);

select lives_ok(
  $$insert into public.expense_categories (id, name) select gen_random_uuid(), 'Fuel oil' || name_suffix from ep_ids$$,
  'category Fuel oil is a different name and is accepted'
);

select throws_ok(
  $$insert into public.expense_categories (id, name) values (gen_random_uuid(), repeat('x', 65))$$,
  '22001',
  null,
  'expense_categories.name is varchar(64): 65 characters are refused'
);

insert into public.expenses (id, category_id, amount, date, paid_by, source, qty) select expense_id, category_id, 35000, '2026-12-09', owner_id, 'drawer', 1.2345 from ep_ids;

select is(
  (select qty from public.expenses e join ep_ids i on e.id = i.expense_id),
  1.235::numeric,
  'expenses.qty is numeric(10,3): 1.2345 rounds to 1.235'
);

select is(
  (select deleted_at from public.expenses e join ep_ids i on e.id = i.expense_id),
  null::timestamptz,
  'a fresh expense has no deleted_at (soft delete is opt-in)'
);

select throws_ok(
  format('insert into public.expenses (id, category_id, amount, date, paid_by, source) values (gen_random_uuid(), %L, 2147483648, ''2026-12-09'', %L, ''drawer'')', (select category_id from ep_ids), (select owner_id from ep_ids)),
  '22003',
  null,
  'money past MONEY_MAX 2147483647 overflows expenses.amount'
);

select throws_ok(
  format('insert into public.expenses (id, category_id, amount, date, paid_by, source) values (gen_random_uuid(), %L, 100, ''2026-12-09'', %L, ''petty'')', (select category_id from ep_ids), (select owner_id from ep_ids)),
  '22P02',
  null,
  'expenses.source rejects a value outside expense_source (drawer, owner)'
);

select throws_ok(
  format('insert into public.expenses (id, category_id, amount, date, paid_by, source) values (gen_random_uuid(), %L, 100, ''2026-12-09'', %L, ''drawer'')', (select ghost_id from ep_ids), (select owner_id from ep_ids)),
  '23503',
  null,
  'expenses.category_id rejects a category that does not exist'
);

select throws_ok(
  format('insert into public.expenses (id, category_id, amount, date, paid_by, source, receipt_file_id) values (gen_random_uuid(), %L, 100, ''2026-12-09'', %L, ''drawer'', %L)', (select category_id from ep_ids), (select owner_id from ep_ids), (select ghost_id from ep_ids)),
  '23503',
  null,
  'expenses.receipt_file_id rejects a file that does not exist'
);

insert into public.pay_runs (id, frequency, period_start, period_end) select run_id, 'semi_monthly', '2026-12-01', '2026-12-15' from ep_ids;

select is(
  (select status from public.pay_runs r join ep_ids i on r.id = i.run_id),
  'draft'::pay_run_status,
  'pay_runs.status defaults to draft'
);

select throws_ok(
  format('insert into public.pay_runs (id, frequency, period_start, period_end) values (gen_random_uuid(), ''fortnightly'', ''2026-12-01'', ''2026-12-15'')'),
  '22P02',
  null,
  'pay_runs.frequency rejects a value outside PAY_FREQUENCIES'
);

insert into public.pay_lines (run_id, employee_id, base, deductions, net) select run_id, owner_id, 60000, '{"loan": 500, "shortage": 250}', 59250 from ep_ids;

select is(
  (select (days_worked, delivered, incentive, adjustments, paid_leave_days, unpaid_leave_days, credit_held, credit_recovered, carried_over)::text from public.pay_lines l join ep_ids i on l.run_id = i.run_id),
  '(0,0,0,0,0,0,0,0,0)',
  'pay_lines counters default to 0'
);

select is(
  (select (deductions ->> 'loan')::integer + (deductions ->> 'shortage')::integer from public.pay_lines l join ep_ids i on l.run_id = i.run_id),
  750,
  'pay_lines.deductions keeps the JSON object: loan 500 + shortage 250 = 750'
);

select is(
  (select days_worked_override from public.pay_lines l join ep_ids i on l.run_id = i.run_id),
  null::integer,
  'pay_lines.days_worked_override is null unless the owner sets it'
);

select throws_ok(
  format('insert into public.pay_lines (run_id, employee_id, base, deductions, net) values (%L, %L, 1, ''{}'', 1)', (select run_id from ep_ids), (select owner_id from ep_ids)),
  '23505',
  null,
  'pay_lines pk (run_id, employee_id) rejects a second line for one employee in one run'
);

select throws_ok(
  format('insert into public.pay_lines (run_id, employee_id, base, net) values (%L, %L, 1, 1)', (select run_id from ep_ids), (select owner_id from ep_ids)),
  '23502',
  null,
  'pay_lines.deductions is required'
);

select throws_ok(
  format('insert into public.pay_lines (run_id, employee_id, base, deductions, net, paid_leave_days) values (%L, gen_random_uuid(), 1, ''{}'', 1, 32768)', (select run_id from ep_ids)),
  '22003',
  null,
  'pay_lines.paid_leave_days is smallint: 32768 overflows'
);

insert into public.pay_line_adjustments (id, run_id, employee_id, amount, reason, created_by) select gen_random_uuid(), run_id, owner_id, -300, 'Late', owner_id from ep_ids;

select is(
  (select sum(amount) from public.pay_line_adjustments a join ep_ids i on a.run_id = i.run_id),
  -300::bigint,
  'pay_line_adjustments.amount keeps its sign: a -300 adjustment sums to -300'
);

insert into public.loans (id, employee_id, type, principal) select loan_id, owner_id, 'loan', 500000 from ep_ids;

select is(
  (select (status::text, rate_pct)::text from public.loans l join ep_ids i on l.id = i.loan_id),
  '(requested,0.00)',
  'loans.status defaults to requested and rate_pct to 0 (numeric(5,2) shows 0.00)'
);

select throws_ok(
  format('insert into public.loans (id, employee_id, type, principal, rate_pct) values (gen_random_uuid(), %L, ''loan'', 1000, 1000)', (select owner_id from ep_ids)),
  '22003',
  null,
  'loans.rate_pct is numeric(5,2): 1000 exceeds 999.99'
);

select throws_ok(
  format('insert into public.loans (id, employee_id, type, principal, status) values (gen_random_uuid(), %L, ''loan'', 1000, ''open'')', (select owner_id from ep_ids)),
  '22P02',
  null,
  'loans.status rejects a value outside loan_status'
);

insert into public.installments (loan_id, seq, due, principal_part, interest_part) select loan_id, 1, '2027-01-15', 250000, 7500 from ep_ids;

select is(
  (select paid from public.installments n join ep_ids i on n.loan_id = i.loan_id),
  false,
  'installments.paid defaults to false'
);

select throws_ok(
  format('insert into public.installments (loan_id, seq, due, principal_part, interest_part) values (%L, 1, ''2027-02-15'', 1, 1)', (select loan_id from ep_ids)),
  '23505',
  null,
  'installments pk (loan_id, seq) rejects a second installment 1 on one loan'
);

select throws_ok(
  format('insert into public.installments (loan_id, seq, due, principal_part, interest_part, pay_run_id) values (%L, 2, ''2027-02-15'', 1, 1, %L)', (select loan_id from ep_ids), (select ghost_id from ep_ids)),
  '23503',
  null,
  'installments.pay_run_id rejects a run that does not exist'
);

insert into public.voids (id, ref_type, ref_id, reason, requested_by, status, amount) select void_id, 'delivery', gen_random_uuid(), 'Wrong item', owner_id, 'pending', 7000 from ep_ids;

select throws_ok(
  format('insert into public.voids (id, ref_type, ref_id, reason, requested_by, amount) values (gen_random_uuid(), ''delivery'', gen_random_uuid(), ''Wrong item'', %L, 100)', (select owner_id from ep_ids)),
  '23502',
  null,
  'voids.status has no default: omitting it is refused'
);

insert into public.void_refunds (id, void_id, amount, method, created_by) select gen_random_uuid(), void_id, 7000, 'e_wallet', owner_id from ep_ids;

select is(
  (select count(*) from public.void_refunds r join ep_ids i on r.void_id = i.void_id),
  1::bigint,
  'void_refunds accepts a refund with no drawer session (e-wallet refund)'
);

select throws_ok(
  format('insert into public.void_refunds (id, void_id, amount, method, created_by) values (gen_random_uuid(), %L, 100, ''credit'', %L)', (select void_id from ep_ids), (select owner_id from ep_ids)),
  '22P02',
  null,
  'void_refunds.method rejects credit: only cash and e_wallet exist in payment_method'
);

insert into public.approval_requests (id, kind, customer_id, requested_by) select gen_random_uuid(), 'waiver', customer_id, owner_id from ep_ids;

select is(
  (select status from public.approval_requests a join ep_ids i on a.customer_id = i.customer_id),
  'pending'::approval_status,
  'approval_requests.status defaults to pending'
);

select throws_ok(
  format('insert into public.approval_requests (id, kind, customer_id, requested_by) values (gen_random_uuid(), ''discount'', %L, %L)', (select customer_id from ep_ids), (select owner_id from ep_ids)),
  '22P02',
  null,
  'approval_requests.kind rejects a value outside approval_request_kind (waiver only)'
);

insert into public.absences (id, employee_id, "from", "to", created_by) select absence_id, owner_id, '2026-12-10', '2026-12-12', owner_id from ep_ids;

insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id) select absence_id, customer_id, owner_id from ep_ids;

select is(
  (select ("to" - "from") from public.absences a join ep_ids i on a.id = i.absence_id),
  2,
  'absences.from/to are date columns: 2026-12-10 to 2026-12-12 spans 2 days'
);

select throws_ok(
  format('insert into public.coverage_assignments (absence_id, customer_id, covering_rider_id) values (%L, %L, %L)', (select absence_id from ep_ids), (select customer_id from ep_ids), (select owner_id from ep_ids)),
  '23505',
  null,
  'coverage_assignments pk (absence_id, customer_id) rejects a customer covered twice in one absence'
);

delete from public.absences where id = (select absence_id from ep_ids);

select is(
  (select count(*) from public.coverage_assignments where absence_id = (select absence_id from ep_ids)),
  0::bigint,
  'deleting an absence cascades to its coverage_assignments'
);

insert into public.client_ops (id, employee_id, kind, status) select op_id, owner_id, 'delivery', 'applied' from ep_ids;

select throws_ok(
  format('insert into public.client_ops (id, employee_id, kind, status) values (%L, %L, ''delivery'', ''applied'')', (select op_id from ep_ids), (select owner_id from ep_ids)),
  '23505',
  'duplicate key value violates unique constraint "client_ops_pkey"',
  'a replayed opId hits client_ops_pkey, which the sync claim maps to the stored outcome'
);

select lives_ok(
  format('insert into public.client_ops (id, employee_id, kind, status, customer_id) values (gen_random_uuid(), %L, ''customer'', ''applied'', %L)', (select owner_id from ep_ids), (select ghost_id from ep_ids)),
  'client_ops.customer_id is an indexed plain uuid with no FK: an unknown customer id is accepted'
);

select throws_ok(
  format('insert into public.client_ops (id, employee_id, kind, status) values (gen_random_uuid(), %L, ''delivery'', ''rejected'')', (select owner_id from ep_ids)),
  '22P02',
  null,
  'client_ops.status rejects a value outside client_op_status (applied, conflict)'
);

insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload) select gen_random_uuid(), op_id, owner_id, 'delivery', '["trip.not_open"]', '{"tripId": "t1"}' from ep_ids;

select is(
  (select (status::text, codes ->> 0, payload ->> 'tripId')::text from public.sync_conflicts c join ep_ids i on c.client_op_id = i.op_id),
  '(pending,trip.not_open,t1)',
  'sync_conflicts.status defaults to pending; codes and payload keep their JSON'
);

select throws_ok(
  format('insert into public.sync_conflicts (id, client_op_id, employee_id, op_kind, codes, payload) values (gen_random_uuid(), %L, %L, ''delivery'', ''[]'', ''{}'')', (select ghost_id from ep_ids), (select owner_id from ep_ids)),
  '23503',
  null,
  'sync_conflicts.client_op_id rejects an op that was never claimed'
);

insert into public.shortages (id, employee_id, source, ref_id, excluded_run_id, deducted_run_id) select gen_random_uuid(), owner_id, 'trip', gen_random_uuid(), run_id, run_id from ep_ids;

select is(
  (select count(*) from public.shortages s join ep_ids i on s.excluded_run_id = i.run_id and s.deducted_run_id = i.run_id),
  1::bigint,
  'a shortage can point at a real pay run in both run columns'
);

select throws_ok(
  format('insert into public.shortages (id, employee_id, source, ref_id, excluded_run_id) values (gen_random_uuid(), %L, ''trip'', gen_random_uuid(), %L)', (select owner_id from ep_ids), (select ghost_id from ep_ids)),
  '23503',
  null,
  'shortages.excluded_run_id rejects a run that does not exist'
);

select throws_ok(
  format('insert into public.shortages (id, employee_id, source, ref_id, deducted_run_id) values (gen_random_uuid(), %L, ''trip'', gen_random_uuid(), %L)', (select owner_id from ep_ids), (select ghost_id from ep_ids)),
  '23503',
  null,
  'shortages.deducted_run_id rejects a run that does not exist'
);

insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id) select gen_random_uuid(), 'Bacteriological', '2026-12-01', 'Pass', '2027-06-01', owner_id, file_id from ep_ids;

select is(
  (select count(*) from public.lab_tests t join ep_ids i on t.file_id = i.file_id),
  1::bigint,
  'a lab test can point at a real file'
);

select throws_ok(
  format('insert into public.lab_tests (id, type, date, result, next_due, created_by, file_id) values (gen_random_uuid(), ''Bacteriological'', ''2026-12-01'', ''Pass'', ''2027-06-01'', %L, %L)', (select owner_id from ep_ids), (select ghost_id from ep_ids)),
  '23503',
  null,
  'lab_tests.file_id rejects a file that does not exist'
);

select * from finish();
rollback;

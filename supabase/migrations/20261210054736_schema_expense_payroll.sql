create table public.files (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  original_name varchar(255) not null,
  mime varchar(100) not null,
  size integer not null check (size >= 0),
  uploaded_by uuid not null references public.employees (id)
);

create index files_updated_at_index on public.files (updated_at);
create index files_uploaded_by_index on public.files (uploaded_by);

create table public.expense_categories (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  name varchar(64) not null,
  active boolean not null default true
);

create unique index expense_categories_name_unique on public.expense_categories (lower(name));
create index expense_categories_updated_at_index on public.expense_categories (updated_at);

create table public.expenses (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  category_id uuid not null references public.expense_categories (id),
  amount integer not null,
  date date not null,
  paid_by uuid not null references public.employees (id),
  source public.expense_source not null,
  drawer_session_id uuid references public.drawer_sessions (id),
  consumable_id uuid references public.consumables (id),
  qty numeric(10, 3),
  ref_type varchar(32),
  ref_id uuid,
  receipt_file_id uuid references public.files (id),
  note varchar(255),
  deleted_at timestamptz(3),
  deleted_by uuid references public.employees (id)
);

create index expenses_updated_at_index on public.expenses (updated_at);
create index expenses_category_id_index on public.expenses (category_id);
create index expenses_paid_by_index on public.expenses (paid_by);
create index expenses_drawer_session_id_index on public.expenses (drawer_session_id);
create index expenses_consumable_id_index on public.expenses (consumable_id);
create index expenses_receipt_file_id_index on public.expenses (receipt_file_id);
create index expenses_deleted_by_index on public.expenses (deleted_by);

create table public.pay_runs (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  frequency public.pay_frequency not null,
  period_start date not null,
  period_end date not null,
  status public.pay_run_status not null default 'draft',
  finalized_by uuid references public.employees (id),
  finalized_at timestamptz(3)
);

create index pay_runs_updated_at_index on public.pay_runs (updated_at);
create index pay_runs_finalized_by_index on public.pay_runs (finalized_by);

create table public.pay_lines (
  run_id uuid not null references public.pay_runs (id),
  employee_id uuid not null references public.employees (id),
  days_worked integer not null default 0,
  delivered integer not null default 0,
  base integer not null,
  incentive integer not null default 0,
  adjustments integer not null default 0,
  deductions jsonb not null,
  net integer not null,
  days_worked_override integer,
  paid_leave_days smallint not null default 0,
  unpaid_leave_days smallint not null default 0,
  credit_held integer not null default 0,
  credit_recovered integer not null default 0,
  carried_over integer not null default 0,
  primary key (run_id, employee_id)
);

create index pay_lines_employee_id_index on public.pay_lines (employee_id);

create table public.pay_line_adjustments (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  run_id uuid not null references public.pay_runs (id),
  employee_id uuid not null references public.employees (id),
  amount integer not null,
  reason varchar(255) not null,
  created_by uuid not null references public.employees (id)
);

create index pay_line_adjustments_updated_at_index on public.pay_line_adjustments (updated_at);
create index pay_line_adjustments_run_id_index on public.pay_line_adjustments (run_id);
create index pay_line_adjustments_employee_id_index on public.pay_line_adjustments (employee_id);
create index pay_line_adjustments_created_by_index on public.pay_line_adjustments (created_by);

create table public.loans (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  employee_id uuid not null references public.employees (id),
  type public.loan_type not null,
  principal integer not null,
  rate_pct numeric(5, 2) not null default 0,
  method public.loan_method,
  term_months integer,
  status public.loan_status not null default 'requested',
  approved_by uuid references public.employees (id),
  released_at timestamptz(3),
  authorization_file_id uuid references public.files (id),
  decided_at timestamptz(3),
  decision_reason varchar(255)
);

create index loans_updated_at_index on public.loans (updated_at);
create index loans_employee_id_index on public.loans (employee_id);
create index loans_approved_by_index on public.loans (approved_by);
create index loans_authorization_file_id_index on public.loans (authorization_file_id);

create table public.installments (
  loan_id uuid not null references public.loans (id),
  seq integer not null,
  due date not null,
  principal_part integer not null,
  interest_part integer not null,
  paid boolean not null default false,
  pay_run_id uuid references public.pay_runs (id),
  primary key (loan_id, seq)
);

create index installments_pay_run_id_index on public.installments (pay_run_id);

create table public.voids (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  ref_type varchar(32) not null,
  ref_id uuid not null,
  reason varchar(255) not null,
  requested_by uuid not null references public.employees (id),
  status public.approval_status not null,
  approved_by uuid references public.employees (id),
  decided_at timestamptz(3),
  amount integer not null,
  decision_reason varchar(255)
);

create index voids_updated_at_index on public.voids (updated_at);
create index voids_ref_type_ref_id_index on public.voids (ref_type, ref_id);
create index voids_requested_by_index on public.voids (requested_by);
create index voids_approved_by_index on public.voids (approved_by);

create table public.void_refunds (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  void_id uuid not null references public.voids (id),
  amount integer not null,
  method public.payment_method not null,
  drawer_session_id uuid references public.drawer_sessions (id),
  created_by uuid not null references public.employees (id)
);

create index void_refunds_updated_at_index on public.void_refunds (updated_at);
create index void_refunds_void_id_index on public.void_refunds (void_id);
create index void_refunds_drawer_session_id_index on public.void_refunds (drawer_session_id);
create index void_refunds_created_by_index on public.void_refunds (created_by);

create table public.approval_requests (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  kind public.approval_request_kind not null,
  customer_id uuid not null references public.customers (id),
  requested_by uuid not null references public.employees (id),
  status public.approval_status not null default 'pending',
  decision_reason varchar(255),
  decided_by uuid references public.employees (id),
  decided_at timestamptz(3)
);

create index approval_requests_updated_at_index on public.approval_requests (updated_at);
create index approval_requests_customer_id_index on public.approval_requests (customer_id);
create index approval_requests_requested_by_index on public.approval_requests (requested_by);
create index approval_requests_decided_by_index on public.approval_requests (decided_by);

create table public.absences (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  employee_id uuid not null references public.employees (id),
  "from" date not null,
  "to" date not null,
  created_by uuid not null references public.employees (id)
);

create index absences_updated_at_index on public.absences (updated_at);
create index absences_employee_id_from_index on public.absences (employee_id, "from");
create index absences_created_by_index on public.absences (created_by);

create table public.coverage_assignments (
  absence_id uuid not null references public.absences (id) on delete cascade,
  customer_id uuid not null references public.customers (id),
  covering_rider_id uuid not null references public.employees (id),
  primary key (absence_id, customer_id)
);

create index coverage_assignments_customer_id_index on public.coverage_assignments (customer_id);
create index coverage_assignments_covering_rider_id_index on public.coverage_assignments (covering_rider_id);

create table public.client_ops (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  employee_id uuid not null references public.employees (id),
  kind varchar(32) not null,
  status public.client_op_status not null,
  ref_type varchar(32),
  ref_id uuid,
  customer_id uuid
);

create index client_ops_updated_at_index on public.client_ops (updated_at);
create index client_ops_employee_id_index on public.client_ops (employee_id);
create index client_ops_customer_id_index on public.client_ops (customer_id);

create table public.sync_conflicts (
  id uuid primary key,
  created_at timestamptz(3) not null default app.now(),
  updated_at timestamptz(3) not null default now(),
  client_op_id uuid not null references public.client_ops (id),
  employee_id uuid not null references public.employees (id),
  op_kind varchar(32) not null,
  codes jsonb not null,
  payload jsonb not null,
  ref_type varchar(32),
  ref_id uuid,
  status public.sync_conflict_status not null default 'pending',
  decided_by uuid references public.employees (id),
  decided_at timestamptz(3),
  decision_reason varchar(255)
);

create index sync_conflicts_updated_at_index on public.sync_conflicts (updated_at);
create index sync_conflicts_client_op_id_index on public.sync_conflicts (client_op_id);
create index sync_conflicts_employee_id_index on public.sync_conflicts (employee_id);
create index sync_conflicts_decided_by_index on public.sync_conflicts (decided_by);

alter table public.shortages add constraint shortages_excluded_run_id_fkey foreign key (excluded_run_id) references public.pay_runs (id);
alter table public.shortages add constraint shortages_deducted_run_id_fkey foreign key (deducted_run_id) references public.pay_runs (id);
alter table public.lab_tests add constraint lab_tests_file_id_fkey foreign key (file_id) references public.files (id);

create trigger touch_updated_at before update on public.files for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.expense_categories for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.expenses for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.pay_runs for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.pay_line_adjustments for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.loans for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.voids for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.void_refunds for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.approval_requests for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.absences for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.client_ops for each row execute function app.touch_updated_at();
create trigger touch_updated_at before update on public.sync_conflicts for each row execute function app.touch_updated_at();

CREATE SCHEMA IF NOT EXISTS app;

CREATE EXTENSION unaccent WITH SCHEMA public;

CREATE FUNCTION app.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
begin
  if new is distinct from old then
    new.updated_at := now();
  end if;

  return new;
end;
$$;


CREATE TYPE public.workspace AS ENUM (
    'owner',
    'cashier',
    'rider',
    'staff'
);

CREATE TYPE public.approval_request_kind AS ENUM (
    'waiver'
);

CREATE TYPE public.approval_status AS ENUM (
    'pending',
    'approved',
    'rejected'
);

CREATE TYPE public.cash_source AS ENUM (
    'trip',
    'drawer',
    'owner'
);

CREATE TYPE public.client_op_status AS ENUM (
    'applied',
    'conflict'
);

CREATE TYPE public.consumable_kind AS ENUM (
    'per_unit',
    'maintenance',
    'general'
);

CREATE TYPE public.container_location AS ENUM (
    'station',
    'rider',
    'customer',
    'external'
);

CREATE TYPE public.container_movement_type AS ENUM (
    'purchased',
    'to_rider',
    'to_customer',
    'collected',
    'returned',
    'damaged',
    'lost',
    'retired',
    'filled'
);

CREATE TYPE public.customer_ownership_event AS ENUM (
    'created',
    'claimed_by_delivery',
    'released',
    'released_early',
    'reassigned',
    'assigned'
);

CREATE TYPE public.customer_status AS ENUM (
    'pending',
    'active'
);

CREATE TYPE public.deposit_entry_kind AS ENUM (
    'collected',
    'refunded',
    'forfeited',
    'waived'
);

CREATE TYPE public.expense_source AS ENUM (
    'drawer',
    'owner'
);

CREATE TYPE public.loan_method AS ENUM (
    'flat',
    'diminishing'
);

CREATE TYPE public.loan_status AS ENUM (
    'requested',
    'approved',
    'rejected',
    'released',
    'paid'
);

CREATE TYPE public.loan_type AS ENUM (
    'advance',
    'loan'
);

CREATE TYPE public.pay_frequency AS ENUM (
    'daily',
    'weekly',
    'semi_monthly',
    'monthly'
);

CREATE TYPE public.pay_plan_rate_basis AS ENUM (
    'per_day',
    'per_period'
);

CREATE TYPE public.pay_run_status AS ENUM (
    'draft',
    'finalized'
);

CREATE TYPE public.payment_method AS ENUM (
    'cash',
    'e_wallet'
);

CREATE TYPE public.payment_type AS ENUM (
    'cash',
    'e_wallet',
    'credit'
);

CREATE TYPE public.permission_area AS ENUM (
    'sales',
    'trips',
    'inventory',
    'expenses',
    'receivables',
    'reports',
    'receipts',
    'payroll',
    'staff'
);

CREATE TYPE public.permission_effect AS ENUM (
    'grant',
    'remove'
);

CREATE TYPE public.price_audience AS ENUM (
    'retail',
    'wholesale'
);

CREATE TYPE public.product_kind AS ENUM (
    'refill',
    'container',
    'bottled',
    'other'
);

CREATE TYPE public.purchase_order_status AS ENUM (
    'draft',
    'ordered',
    'partly_received',
    'received',
    'cancelled'
);

CREATE TYPE public.role AS ENUM (
    'owner',
    'cashier',
    'rider',
    'washer',
    'helper'
);

CREATE TYPE public.stock_entry_kind AS ENUM (
    'restock',
    'stock_take',
    'usage',
    'maintenance',
    'void',
    'expense_reversal'
);

CREATE TYPE public.sync_conflict_status AS ENUM (
    'pending',
    'accepted',
    'voided'
);

CREATE TYPE public.trip_status AS ENUM (
    'open',
    'returning',
    'returned',
    'reconciled'
);

CREATE TABLE public.container_types (
    code character varying(16) NOT NULL,
    deliverable boolean NOT NULL,
    deposit_amount integer NOT NULL
);

CREATE TABLE public.employees (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    username character varying(64) NOT NULL,
    phone character varying(32),
    active boolean DEFAULT true NOT NULL,
    hire_date date NOT NULL,
    first_name character varying(255) NOT NULL,
    last_name character varying(255) NOT NULL,
    role_id uuid NOT NULL
);

CREATE TABLE public.loans (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    employee_id uuid NOT NULL,
    type public.loan_type NOT NULL,
    principal integer NOT NULL,
    rate_pct numeric(5,2) DEFAULT 0 NOT NULL,
    method public.loan_method,
    term_months integer,
    status public.loan_status DEFAULT 'requested'::public.loan_status NOT NULL,
    approved_by uuid,
    released_at timestamp(3) with time zone,
    authorization_file_id uuid,
    decided_at timestamp(3) with time zone,
    decision_reason character varying(255)
);

CREATE TABLE public.installments (
    loan_id uuid NOT NULL,
    seq integer NOT NULL,
    due date NOT NULL,
    principal_part integer NOT NULL,
    interest_part integer NOT NULL,
    paid boolean DEFAULT false NOT NULL,
    pay_run_id uuid
);

CREATE TABLE public.customers (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    first_name character varying(255) NOT NULL,
    last_name character varying(255) NOT NULL,
    phone character varying(32) NOT NULL,
    address text NOT NULL,
    rider_id uuid,
    status public.customer_status DEFAULT 'active'::public.customer_status NOT NULL,
    delivery_interval_days integer,
    credit_enabled boolean DEFAULT false NOT NULL,
    credit_limit integer,
    deposit_waived boolean DEFAULT false NOT NULL,
    customer_type public.price_audience DEFAULT 'retail'::public.price_audience NOT NULL,
    CONSTRAINT customers_delivery_interval_days_check CHECK (((delivery_interval_days >= 0) AND (delivery_interval_days <= 65535)))
);

CREATE TABLE public.deliveries (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    trip_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    amount integer NOT NULL,
    payment_type public.payment_type NOT NULL,
    voided_at timestamp(3) with time zone
);

CREATE TABLE public.deposit_entries (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    customer_id uuid NOT NULL,
    container_type character varying(16) NOT NULL,
    qty integer NOT NULL,
    amount integer NOT NULL,
    kind public.deposit_entry_kind NOT NULL,
    created_by uuid NOT NULL,
    method public.payment_method,
    trip_id uuid,
    drawer_session_id uuid,
    ref_type character varying(32),
    ref_id uuid
);

CREATE TABLE public.trips (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    rider_id uuid NOT NULL,
    created_by uuid NOT NULL,
    status public.trip_status DEFAULT 'open'::public.trip_status NOT NULL,
    loaded_at timestamp(3) with time zone NOT NULL,
    returned_at timestamp(3) with time zone,
    cash_remitted integer,
    reconciled_by uuid,
    reconciled_at timestamp(3) with time zone,
    ended_at timestamp(3) with time zone,
    received_by uuid,
    received_drawer_session_id uuid
);

CREATE TABLE public.drawer_sessions (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    cashier_id uuid NOT NULL,
    opened_at timestamp(3) with time zone NOT NULL,
    opening_cash integer NOT NULL,
    closed_at timestamp(3) with time zone,
    counted_cash integer,
    expected_cash integer,
    variance integer
);

CREATE TABLE public.pay_plans (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    employee_id uuid NOT NULL,
    frequency public.pay_frequency NOT NULL,
    rate_basis public.pay_plan_rate_basis NOT NULL,
    base_rate integer NOT NULL,
    quota integer,
    incentive_per_container integer,
    deduction_cap_pct numeric(5,2),
    effective_from date NOT NULL,
    effective_to date,
    rest_weekday smallint,
    pto_days_override smallint,
    max_loan_amount_override integer,
    CONSTRAINT pay_plans_rest_weekday_check CHECK (((rest_weekday >= 0) AND (rest_weekday <= 255)))
);

CREATE TABLE public.pay_runs (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    frequency public.pay_frequency NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    status public.pay_run_status DEFAULT 'draft'::public.pay_run_status NOT NULL,
    finalized_by uuid,
    finalized_at timestamp(3) with time zone
);

CREATE TABLE public.sync_conflicts (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    client_op_id uuid NOT NULL,
    employee_id uuid NOT NULL,
    op_kind character varying(32) NOT NULL,
    codes jsonb NOT NULL,
    payload jsonb NOT NULL,
    ref_type character varying(32),
    ref_id uuid,
    status public.sync_conflict_status DEFAULT 'pending'::public.sync_conflict_status NOT NULL,
    decided_by uuid,
    decided_at timestamp(3) with time zone,
    decision_reason character varying(255),
    message character varying(255)
);

CREATE TABLE public.voids (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    ref_type character varying(32) NOT NULL,
    ref_id uuid NOT NULL,
    reason character varying(255) NOT NULL,
    requested_by uuid NOT NULL,
    status public.approval_status NOT NULL,
    approved_by uuid,
    decided_at timestamp(3) with time zone,
    amount integer NOT NULL,
    decision_reason character varying(255)
);

CREATE TABLE public.approval_requests (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    kind public.approval_request_kind NOT NULL,
    customer_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    status public.approval_status DEFAULT 'pending'::public.approval_status NOT NULL,
    decision_reason character varying(255),
    decided_by uuid,
    decided_at timestamp(3) with time zone
);

CREATE TABLE public.purchase_orders (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    number integer NOT NULL,
    supplier_id uuid NOT NULL,
    status public.purchase_order_status DEFAULT 'draft'::public.purchase_order_status NOT NULL,
    expected_on date,
    notes character varying(500),
    created_by uuid NOT NULL,
    ordered_at timestamp(3) with time zone,
    closed_at timestamp(3) with time zone
);

CREATE TABLE public.expenses (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    category_id uuid NOT NULL,
    amount integer NOT NULL,
    date date NOT NULL,
    paid_by uuid NOT NULL,
    source public.expense_source NOT NULL,
    drawer_session_id uuid,
    consumable_id uuid,
    qty numeric(10,3),
    ref_type character varying(32),
    ref_id uuid,
    receipt_file_id uuid,
    note character varying(255),
    deleted_at timestamp(3) with time zone,
    deleted_by uuid
);

CREATE TABLE public.receipt_businesses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(100) NOT NULL,
    CONSTRAINT receipt_businesses_name_check CHECK ((char_length((name)::text) >= 1))
);

CREATE TABLE public.receipt_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    parent_id uuid,
    name character varying(100) NOT NULL,
    CONSTRAINT receipt_categories_name_check CHECK ((char_length((name)::text) >= 1))
);

CREATE TABLE public.receipt_tag_links (
    receipt_id uuid NOT NULL,
    tag_id uuid NOT NULL
);

CREATE TABLE public.receipt_tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(50) NOT NULL,
    CONSTRAINT receipt_tags_name_check CHECK ((char_length((name)::text) >= 1))
);

CREATE TABLE public.receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    file_id uuid NOT NULL,
    business_id uuid,
    category_id uuid,
    merchant character varying(255) NOT NULL,
    receipt_date date NOT NULL,
    total integer NOT NULL,
    tax integer DEFAULT 0 NOT NULL,
    note character varying(1000),
    created_by uuid NOT NULL,
    CONSTRAINT receipts_check CHECK (((tax >= 0) AND (tax <= total))),
    CONSTRAINT receipts_merchant_check CHECK ((char_length((merchant)::text) >= 1)),
    CONSTRAINT receipts_total_check CHECK ((total > 0))
);

CREATE TABLE public.attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    record_type text NOT NULL,
    record_id uuid NOT NULL,
    file_id uuid NOT NULL,
    created_by uuid NOT NULL,
    deleted_at timestamp(3) with time zone,
    deleted_by uuid
);

CREATE TABLE public.files (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    original_name character varying(255) NOT NULL,
    mime character varying(100) NOT NULL,
    size integer NOT NULL,
    uploaded_by uuid NOT NULL,
    CONSTRAINT files_size_check CHECK ((size >= 0))
);

CREATE TABLE public.container_counts (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    date date NOT NULL,
    container_type character varying(16) NOT NULL,
    "full" integer NOT NULL,
    empty integer NOT NULL,
    expected_full integer NOT NULL,
    expected_empty integer NOT NULL,
    created_by uuid NOT NULL
);

CREATE TABLE public.container_movements (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    type public.container_movement_type NOT NULL,
    container_type character varying(16) NOT NULL,
    qty integer NOT NULL,
    "full" boolean NOT NULL,
    from_location public.container_location NOT NULL,
    to_location public.container_location NOT NULL,
    rider_id uuid,
    customer_id uuid,
    reason character varying(255),
    ref_type character varying(32),
    ref_id uuid,
    created_by uuid NOT NULL
);

CREATE TABLE public.credit_adjustments (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    customer_id uuid NOT NULL,
    amount integer NOT NULL,
    reason character varying(255) NOT NULL,
    created_by uuid NOT NULL,
    seq bigint NOT NULL,
    CONSTRAINT credit_adjustments_amount_check CHECK ((amount <> 0)),
    CONSTRAINT credit_adjustments_reason_check CHECK ((length(btrim((reason)::text)) > 0))
);

CREATE TABLE public.payments (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    customer_id uuid NOT NULL,
    amount integer NOT NULL,
    collected_by uuid NOT NULL,
    source public.cash_source NOT NULL,
    trip_id uuid,
    drawer_session_id uuid,
    method public.payment_method DEFAULT 'cash'::public.payment_method NOT NULL,
    voided_at timestamp(3) with time zone
);

CREATE TABLE public.walk_in_sales (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    drawer_session_id uuid NOT NULL,
    customer_id uuid,
    amount integer NOT NULL,
    payment_type public.payment_type NOT NULL,
    voided_at timestamp(3) with time zone
);

CREATE TABLE public.absences (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    employee_id uuid NOT NULL,
    "from" date NOT NULL,
    "to" date NOT NULL,
    created_by uuid NOT NULL
);

CREATE TABLE public.coverage_assignments (
    absence_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    covering_rider_id uuid NOT NULL
);

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(60) NOT NULL,
    builtin_key public.role
);

CREATE TABLE public.expense_categories (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(64) NOT NULL,
    active boolean DEFAULT true NOT NULL
);

CREATE TABLE public.pay_line_adjustments (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    run_id uuid NOT NULL,
    employee_id uuid NOT NULL,
    amount integer NOT NULL,
    reason character varying(255) NOT NULL,
    created_by uuid NOT NULL
);

CREATE TABLE public.shortages (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    employee_id uuid NOT NULL,
    source public.cash_source NOT NULL,
    ref_id uuid NOT NULL,
    cash integer DEFAULT 0 NOT NULL,
    containers integer DEFAULT 0 NOT NULL,
    excluded_run_id uuid,
    exclusion_reason character varying(255),
    deducted_run_id uuid,
    dismissed_at timestamp(3) with time zone,
    dismiss_reason character varying(255),
    dismissed_by uuid
);

CREATE TABLE public.suppliers (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(255) NOT NULL,
    contact_name character varying(255),
    phone character varying(32),
    email character varying(255),
    terms character varying(255),
    active boolean DEFAULT true NOT NULL
);

CREATE TABLE public.delivery_lines (
    delivery_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty integer NOT NULL,
    unit_price integer NOT NULL,
    empties_collected integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.products (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(255) NOT NULL,
    kind public.product_kind NOT NULL,
    container_type character varying(16),
    active boolean DEFAULT true NOT NULL,
    parent_id uuid,
    variation_label character varying(255),
    CONSTRAINT products_parent_not_self CHECK ((parent_id IS DISTINCT FROM id)),
    CONSTRAINT products_variation_check CHECK (((parent_id IS NULL) = (variation_label IS NULL)))
);

CREATE TABLE public.customer_prices (
    customer_id uuid NOT NULL,
    product_id uuid NOT NULL,
    amount integer,
    effective_from timestamp(3) with time zone NOT NULL,
    CONSTRAINT customer_prices_amount_check CHECK ((amount >= 0))
);

CREATE TABLE public.price_tiers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    customer_type public.price_audience,
    min_qty integer NOT NULL,
    amount integer,
    effective_from timestamp(3) with time zone NOT NULL,
    CONSTRAINT price_tiers_amount_check CHECK ((amount >= 0)),
    CONSTRAINT price_tiers_min_qty_check CHECK ((min_qty >= 1)),
    CONSTRAINT price_tiers_scope_check CHECK (((customer_type IS NOT NULL) OR (min_qty >= 2)))
);

CREATE TABLE public.consumables (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    name character varying(255) NOT NULL,
    unit character varying(16) NOT NULL,
    kind public.consumable_kind NOT NULL,
    reorder_level numeric(10,3) DEFAULT 0 NOT NULL,
    interval_liters integer,
    interval_days integer
);

CREATE TABLE public.stock_entries (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    consumable_id uuid NOT NULL,
    qty numeric(10,3) NOT NULL,
    reason character varying(255),
    ref_id uuid,
    created_by uuid NOT NULL,
    kind public.stock_entry_kind NOT NULL,
    ref_type character varying(32)
);

CREATE TABLE public.attachment_record_types (
    record_type text NOT NULL,
    record_table text NOT NULL,
    owner_column text,
    self_can_edit boolean DEFAULT false NOT NULL,
    view_permissions text[] NOT NULL,
    edit_permissions text[] NOT NULL,
    manage_permissions text[] NOT NULL
);

CREATE TABLE public.client_ops (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    employee_id uuid NOT NULL,
    kind character varying(32) NOT NULL,
    status public.client_op_status NOT NULL,
    ref_type character varying(32),
    ref_id uuid,
    customer_id uuid
);

ALTER TABLE public.credit_adjustments ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.credit_adjustments_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.customer_ownerships (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    customer_id uuid NOT NULL,
    rider_id uuid,
    event public.customer_ownership_event NOT NULL,
    by_employee_id uuid NOT NULL
);

CREATE TABLE public.employee_permission_overrides (
    employee_id uuid NOT NULL,
    permission text NOT NULL,
    effect public.permission_effect NOT NULL
);

CREATE TABLE public.lab_tests (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    type character varying(255) NOT NULL,
    date date NOT NULL,
    result character varying(255) NOT NULL,
    next_due date NOT NULL,
    created_by uuid NOT NULL,
    file_id uuid NOT NULL
);

CREATE TABLE public.maintenance_logs (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    consumable_id uuid NOT NULL,
    at timestamp(3) with time zone NOT NULL,
    meter_liters integer NOT NULL,
    logged_by uuid NOT NULL,
    CONSTRAINT maintenance_logs_meter_liters_check CHECK ((meter_liters >= 0))
);

CREATE TABLE public.meter_readings (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    liters integer NOT NULL,
    at timestamp(3) with time zone NOT NULL,
    logged_by uuid NOT NULL,
    CONSTRAINT meter_readings_liters_check CHECK ((liters >= 0))
);

CREATE TABLE public.pay_lines (
    run_id uuid NOT NULL,
    employee_id uuid NOT NULL,
    days_worked integer DEFAULT 0 NOT NULL,
    delivered integer DEFAULT 0 NOT NULL,
    base integer NOT NULL,
    incentive integer DEFAULT 0 NOT NULL,
    adjustments integer DEFAULT 0 NOT NULL,
    deductions jsonb NOT NULL,
    net integer NOT NULL,
    days_worked_override integer,
    paid_leave_days smallint DEFAULT 0 NOT NULL,
    unpaid_leave_days smallint DEFAULT 0 NOT NULL,
    credit_held integer DEFAULT 0 NOT NULL,
    credit_recovered integer DEFAULT 0 NOT NULL,
    carried_over integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.permissions (
    code text NOT NULL,
    area public.permission_area NOT NULL,
    workspace public.workspace NOT NULL,
    implies text,
    sort_order smallint NOT NULL
);

CREATE TABLE public.prices (
    product_id uuid NOT NULL,
    amount integer NOT NULL,
    effective_from timestamp(3) with time zone NOT NULL
);

CREATE TABLE public.product_usages (
    product_id uuid NOT NULL,
    consumable_id uuid NOT NULL,
    qty_per_unit numeric(10,3) NOT NULL
);

CREATE TABLE public.purchase_order_lines (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    purchase_order_id uuid NOT NULL,
    "position" integer NOT NULL,
    product_id uuid,
    consumable_id uuid,
    qty numeric(10,3) NOT NULL,
    unit_cost integer NOT NULL,
    CONSTRAINT purchase_order_lines_check CHECK (((product_id IS NULL) <> (consumable_id IS NULL))),
    CONSTRAINT purchase_order_lines_position_check CHECK (("position" >= 1)),
    CONSTRAINT purchase_order_lines_qty_check CHECK ((qty > (0)::numeric)),
    CONSTRAINT purchase_order_lines_unit_cost_check CHECK ((unit_cost >= 0))
);

ALTER TABLE public.purchase_orders ALTER COLUMN number ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.purchase_orders_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.purchase_receipt_lines (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    purchase_receipt_id uuid NOT NULL,
    purchase_order_line_id uuid NOT NULL,
    qty numeric(10,3) NOT NULL,
    unit_cost integer NOT NULL,
    CONSTRAINT purchase_receipt_lines_qty_check CHECK ((qty > (0)::numeric)),
    CONSTRAINT purchase_receipt_lines_unit_cost_check CHECK ((unit_cost >= 0))
);

CREATE TABLE public.purchase_receipts (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    purchase_order_id uuid NOT NULL,
    received_by uuid NOT NULL,
    notes character varying(500)
);

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission text NOT NULL
);

CREATE TABLE public.settings (
    key character varying(64) NOT NULL,
    value jsonb NOT NULL,
    effective_from timestamp(3) with time zone NOT NULL
);

CREATE TABLE public.trip_lines (
    trip_id uuid NOT NULL,
    product_id uuid NOT NULL,
    loaded integer NOT NULL,
    returned_full integer,
    returned_empty integer
);

CREATE TABLE public.void_refunds (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    void_id uuid NOT NULL,
    amount integer NOT NULL,
    method public.payment_method NOT NULL,
    drawer_session_id uuid,
    created_by uuid NOT NULL
);

CREATE TABLE public.walk_in_sale_lines (
    sale_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty integer NOT NULL,
    unit_price integer NOT NULL,
    borrowed integer DEFAULT 0 NOT NULL,
    returned integer DEFAULT 0 NOT NULL
);

CREATE TABLE public.water_readings (
    id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone DEFAULT now() NOT NULL,
    tds numeric(8,2) NOT NULL,
    ph numeric(4,2),
    at timestamp(3) with time zone NOT NULL,
    logged_by uuid NOT NULL
);

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.approval_requests
    ADD CONSTRAINT approval_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.attachment_record_types
    ADD CONSTRAINT attachment_record_types_pkey PRIMARY KEY (record_type);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.client_ops
    ADD CONSTRAINT client_ops_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.consumables
    ADD CONSTRAINT consumables_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.container_counts
    ADD CONSTRAINT container_counts_date_container_type_unique UNIQUE (date, container_type);

ALTER TABLE ONLY public.container_counts
    ADD CONSTRAINT container_counts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT container_movements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.container_types
    ADD CONSTRAINT container_types_pkey PRIMARY KEY (code);

ALTER TABLE ONLY public.coverage_assignments
    ADD CONSTRAINT coverage_assignments_pkey PRIMARY KEY (absence_id, customer_id);

ALTER TABLE ONLY public.credit_adjustments
    ADD CONSTRAINT credit_adjustments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.customer_ownerships
    ADD CONSTRAINT customer_ownerships_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.customer_prices
    ADD CONSTRAINT customer_prices_pkey PRIMARY KEY (customer_id, product_id, effective_from);

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_phone_unique UNIQUE (phone);

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.delivery_lines
    ADD CONSTRAINT delivery_lines_pkey PRIMARY KEY (delivery_id, product_id);

ALTER TABLE ONLY public.deposit_entries
    ADD CONSTRAINT deposit_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.drawer_sessions
    ADD CONSTRAINT drawer_sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.employee_permission_overrides
    ADD CONSTRAINT employee_permission_overrides_pkey PRIMARY KEY (employee_id, permission);

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.expense_categories
    ADD CONSTRAINT expense_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.files
    ADD CONSTRAINT files_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.installments
    ADD CONSTRAINT installments_pkey PRIMARY KEY (loan_id, seq);

ALTER TABLE ONLY public.lab_tests
    ADD CONSTRAINT lab_tests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.loans
    ADD CONSTRAINT loans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.maintenance_logs
    ADD CONSTRAINT maintenance_logs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.meter_readings
    ADD CONSTRAINT meter_readings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pay_line_adjustments
    ADD CONSTRAINT pay_line_adjustments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pay_lines
    ADD CONSTRAINT pay_lines_pkey PRIMARY KEY (run_id, employee_id);

ALTER TABLE ONLY public.pay_plans
    ADD CONSTRAINT pay_plans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pay_runs
    ADD CONSTRAINT pay_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (code);

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_sort_order_key UNIQUE (sort_order);

ALTER TABLE ONLY public.price_tiers
    ADD CONSTRAINT price_tiers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.price_tiers
    ADD CONSTRAINT price_tiers_version_unique UNIQUE NULLS NOT DISTINCT (product_id, customer_type, min_qty, effective_from);

ALTER TABLE ONLY public.prices
    ADD CONSTRAINT prices_pkey PRIMARY KEY (product_id, effective_from);

ALTER TABLE ONLY public.product_usages
    ADD CONSTRAINT product_usages_pkey PRIMARY KEY (product_id, consumable_id);

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchase_order_lines
    ADD CONSTRAINT purchase_order_lines_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchase_order_lines
    ADD CONSTRAINT purchase_order_lines_purchase_order_id_position_key UNIQUE (purchase_order_id, "position");

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_number_key UNIQUE (number);

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchase_receipt_lines
    ADD CONSTRAINT purchase_receipt_lines_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT purchase_receipts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.receipt_businesses
    ADD CONSTRAINT receipt_businesses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.receipt_categories
    ADD CONSTRAINT receipt_categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.receipt_tag_links
    ADD CONSTRAINT receipt_tag_links_pkey PRIMARY KEY (receipt_id, tag_id);

ALTER TABLE ONLY public.receipt_tags
    ADD CONSTRAINT receipt_tags_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_file_id_key UNIQUE (file_id);

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission);

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_builtin_key_key UNIQUE (builtin_key);

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (key, effective_from);

ALTER TABLE ONLY public.shortages
    ADD CONSTRAINT shortages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_entries
    ADD CONSTRAINT stock_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.trip_lines
    ADD CONSTRAINT trip_lines_pkey PRIMARY KEY (trip_id, product_id);

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.void_refunds
    ADD CONSTRAINT void_refunds_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.voids
    ADD CONSTRAINT voids_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.walk_in_sale_lines
    ADD CONSTRAINT walk_in_sale_lines_pkey PRIMARY KEY (sale_id, product_id);

ALTER TABLE ONLY public.walk_in_sales
    ADD CONSTRAINT walk_in_sales_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.water_readings
    ADD CONSTRAINT water_readings_pkey PRIMARY KEY (id);

CREATE INDEX absences_created_by_index ON public.absences USING btree (created_by);

CREATE INDEX absences_employee_id_from_index ON public.absences USING btree (employee_id, "from");

CREATE INDEX absences_updated_at_index ON public.absences USING btree (updated_at);

CREATE INDEX approval_requests_customer_id_index ON public.approval_requests USING btree (customer_id);

CREATE INDEX approval_requests_decided_by_index ON public.approval_requests USING btree (decided_by);

CREATE INDEX approval_requests_requested_by_index ON public.approval_requests USING btree (requested_by);

CREATE INDEX approval_requests_updated_at_index ON public.approval_requests USING btree (updated_at);

CREATE INDEX attachments_created_by_index ON public.attachments USING btree (created_by);

CREATE INDEX attachments_deleted_by_index ON public.attachments USING btree (deleted_by);

CREATE INDEX attachments_file_id_index ON public.attachments USING btree (file_id);

CREATE UNIQUE INDEX attachments_record_file_unique ON public.attachments USING btree (record_type, record_id, file_id) WHERE (deleted_at IS NULL);

CREATE INDEX attachments_record_index ON public.attachments USING btree (record_type, record_id);

CREATE INDEX attachments_updated_at_index ON public.attachments USING btree (updated_at);

CREATE INDEX client_ops_customer_id_index ON public.client_ops USING btree (customer_id);

CREATE INDEX client_ops_employee_id_index ON public.client_ops USING btree (employee_id);

CREATE INDEX client_ops_updated_at_index ON public.client_ops USING btree (updated_at);

CREATE INDEX consumables_updated_at_index ON public.consumables USING btree (updated_at);

CREATE INDEX container_counts_container_type_index ON public.container_counts USING btree (container_type);

CREATE INDEX container_counts_created_by_index ON public.container_counts USING btree (created_by);

CREATE INDEX container_counts_updated_at_index ON public.container_counts USING btree (updated_at);

CREATE INDEX container_movements_container_type_index ON public.container_movements USING btree (container_type);

CREATE INDEX container_movements_created_at_index ON public.container_movements USING btree (created_at);

CREATE INDEX container_movements_created_by_index ON public.container_movements USING btree (created_by);

CREATE INDEX container_movements_customer_id_index ON public.container_movements USING btree (customer_id);

CREATE INDEX container_movements_ref_type_ref_id_index ON public.container_movements USING btree (ref_type, ref_id);

CREATE INDEX container_movements_rider_id_index ON public.container_movements USING btree (rider_id);

CREATE INDEX container_movements_updated_at_index ON public.container_movements USING btree (updated_at);

CREATE INDEX coverage_assignments_covering_rider_id_index ON public.coverage_assignments USING btree (covering_rider_id);

CREATE INDEX coverage_assignments_customer_id_index ON public.coverage_assignments USING btree (customer_id);

CREATE INDEX credit_adjustments_created_by_index ON public.credit_adjustments USING btree (created_by);

CREATE INDEX credit_adjustments_customer_id_index ON public.credit_adjustments USING btree (customer_id);

CREATE INDEX credit_adjustments_updated_at_index ON public.credit_adjustments USING btree (updated_at);

CREATE INDEX customer_ownerships_by_employee_id_index ON public.customer_ownerships USING btree (by_employee_id);

CREATE INDEX customer_ownerships_customer_id_index ON public.customer_ownerships USING btree (customer_id);

CREATE INDEX customer_ownerships_rider_id_index ON public.customer_ownerships USING btree (rider_id);

CREATE INDEX customer_ownerships_updated_at_index ON public.customer_ownerships USING btree (updated_at);

CREATE INDEX customer_prices_product_id_index ON public.customer_prices USING btree (product_id);

CREATE INDEX customers_last_name_first_name_index ON public.customers USING btree (last_name, first_name);

CREATE INDEX customers_rider_id_index ON public.customers USING btree (rider_id);

CREATE INDEX customers_updated_at_index ON public.customers USING btree (updated_at);

CREATE INDEX deliveries_created_at_index ON public.deliveries USING btree (created_at);

CREATE INDEX deliveries_customer_id_created_at_index ON public.deliveries USING btree (customer_id, created_at);

CREATE INDEX deliveries_trip_id_customer_id_index ON public.deliveries USING btree (trip_id, customer_id);

CREATE INDEX deliveries_updated_at_index ON public.deliveries USING btree (updated_at);

CREATE INDEX delivery_lines_product_id_index ON public.delivery_lines USING btree (product_id);

CREATE INDEX deposit_entries_container_type_index ON public.deposit_entries USING btree (container_type);

CREATE INDEX deposit_entries_created_by_index ON public.deposit_entries USING btree (created_by);

CREATE INDEX deposit_entries_customer_id_index ON public.deposit_entries USING btree (customer_id);

CREATE INDEX deposit_entries_drawer_session_id_index ON public.deposit_entries USING btree (drawer_session_id);

CREATE INDEX deposit_entries_ref_type_ref_id_index ON public.deposit_entries USING btree (ref_type, ref_id);

CREATE INDEX deposit_entries_trip_id_index ON public.deposit_entries USING btree (trip_id);

CREATE INDEX deposit_entries_updated_at_index ON public.deposit_entries USING btree (updated_at);

CREATE INDEX drawer_sessions_cashier_id_index ON public.drawer_sessions USING btree (cashier_id);

CREATE INDEX drawer_sessions_opened_at_index ON public.drawer_sessions USING btree (opened_at);

CREATE INDEX drawer_sessions_updated_at_index ON public.drawer_sessions USING btree (updated_at);

CREATE INDEX employee_permission_overrides_permission_index ON public.employee_permission_overrides USING btree (permission);

CREATE INDEX employees_last_name_first_name_index ON public.employees USING btree (last_name, first_name);

CREATE INDEX employees_role_id_index ON public.employees USING btree (role_id);

CREATE INDEX employees_updated_at_index ON public.employees USING btree (updated_at);

CREATE UNIQUE INDEX employees_username_unique ON public.employees USING btree (lower((username)::text));

CREATE UNIQUE INDEX expense_categories_name_unique ON public.expense_categories USING btree (lower((name)::text));

CREATE INDEX expense_categories_updated_at_index ON public.expense_categories USING btree (updated_at);

CREATE INDEX expenses_category_id_index ON public.expenses USING btree (category_id);

CREATE INDEX expenses_consumable_id_index ON public.expenses USING btree (consumable_id);

CREATE INDEX expenses_date_index ON public.expenses USING btree (date);

CREATE INDEX expenses_deleted_by_index ON public.expenses USING btree (deleted_by);

CREATE INDEX expenses_drawer_session_id_index ON public.expenses USING btree (drawer_session_id);

CREATE INDEX expenses_paid_by_index ON public.expenses USING btree (paid_by);

CREATE INDEX expenses_receipt_file_id_index ON public.expenses USING btree (receipt_file_id);

CREATE INDEX expenses_updated_at_index ON public.expenses USING btree (updated_at);

CREATE INDEX files_updated_at_index ON public.files USING btree (updated_at);

CREATE INDEX files_uploaded_by_index ON public.files USING btree (uploaded_by);

CREATE INDEX installments_pay_run_id_index ON public.installments USING btree (pay_run_id);

CREATE INDEX lab_tests_created_by_index ON public.lab_tests USING btree (created_by);

CREATE INDEX lab_tests_file_id_index ON public.lab_tests USING btree (file_id);

CREATE INDEX lab_tests_updated_at_index ON public.lab_tests USING btree (updated_at);

CREATE INDEX loans_approved_by_index ON public.loans USING btree (approved_by);

CREATE INDEX loans_authorization_file_id_index ON public.loans USING btree (authorization_file_id);

CREATE INDEX loans_employee_id_index ON public.loans USING btree (employee_id);

CREATE INDEX loans_updated_at_index ON public.loans USING btree (updated_at);

CREATE INDEX maintenance_logs_consumable_id_index ON public.maintenance_logs USING btree (consumable_id);

CREATE INDEX maintenance_logs_logged_by_index ON public.maintenance_logs USING btree (logged_by);

CREATE INDEX maintenance_logs_updated_at_index ON public.maintenance_logs USING btree (updated_at);

CREATE INDEX meter_readings_logged_by_index ON public.meter_readings USING btree (logged_by);

CREATE INDEX meter_readings_updated_at_index ON public.meter_readings USING btree (updated_at);

CREATE INDEX pay_line_adjustments_created_by_index ON public.pay_line_adjustments USING btree (created_by);

CREATE INDEX pay_line_adjustments_employee_id_index ON public.pay_line_adjustments USING btree (employee_id);

CREATE INDEX pay_line_adjustments_run_id_index ON public.pay_line_adjustments USING btree (run_id);

CREATE INDEX pay_line_adjustments_updated_at_index ON public.pay_line_adjustments USING btree (updated_at);

CREATE INDEX pay_lines_employee_id_index ON public.pay_lines USING btree (employee_id);

CREATE INDEX pay_plans_employee_id_index ON public.pay_plans USING btree (employee_id);

CREATE INDEX pay_plans_updated_at_index ON public.pay_plans USING btree (updated_at);

CREATE INDEX pay_runs_finalized_by_index ON public.pay_runs USING btree (finalized_by);

CREATE INDEX pay_runs_updated_at_index ON public.pay_runs USING btree (updated_at);

CREATE INDEX payments_collected_by_index ON public.payments USING btree (collected_by);

CREATE INDEX payments_created_at_index ON public.payments USING btree (created_at);

CREATE INDEX payments_customer_id_index ON public.payments USING btree (customer_id);

CREATE INDEX payments_drawer_session_id_index ON public.payments USING btree (drawer_session_id);

CREATE INDEX payments_trip_id_index ON public.payments USING btree (trip_id);

CREATE INDEX payments_updated_at_index ON public.payments USING btree (updated_at);

CREATE INDEX permissions_implies_index ON public.permissions USING btree (implies);

CREATE INDEX product_usages_consumable_id_index ON public.product_usages USING btree (consumable_id);

CREATE INDEX products_container_type_index ON public.products USING btree (container_type);

CREATE INDEX products_parent_id_index ON public.products USING btree (parent_id);

CREATE INDEX products_updated_at_index ON public.products USING btree (updated_at);

CREATE UNIQUE INDEX products_variation_label_unique ON public.products USING btree (parent_id, lower((variation_label)::text)) WHERE (parent_id IS NOT NULL);

CREATE INDEX purchase_order_lines_consumable_id_index ON public.purchase_order_lines USING btree (consumable_id);

CREATE INDEX purchase_order_lines_product_id_index ON public.purchase_order_lines USING btree (product_id);

CREATE INDEX purchase_order_lines_updated_at_index ON public.purchase_order_lines USING btree (updated_at);

CREATE INDEX purchase_orders_created_by_index ON public.purchase_orders USING btree (created_by);

CREATE INDEX purchase_orders_status_index ON public.purchase_orders USING btree (status);

CREATE INDEX purchase_orders_supplier_id_index ON public.purchase_orders USING btree (supplier_id);

CREATE INDEX purchase_orders_updated_at_index ON public.purchase_orders USING btree (updated_at);

CREATE INDEX purchase_receipt_lines_purchase_order_line_id_index ON public.purchase_receipt_lines USING btree (purchase_order_line_id);

CREATE INDEX purchase_receipt_lines_purchase_receipt_id_index ON public.purchase_receipt_lines USING btree (purchase_receipt_id);

CREATE INDEX purchase_receipt_lines_updated_at_index ON public.purchase_receipt_lines USING btree (updated_at);

CREATE INDEX purchase_receipts_purchase_order_id_index ON public.purchase_receipts USING btree (purchase_order_id);

CREATE INDEX purchase_receipts_received_by_index ON public.purchase_receipts USING btree (received_by);

CREATE INDEX purchase_receipts_updated_at_index ON public.purchase_receipts USING btree (updated_at);

CREATE UNIQUE INDEX receipt_businesses_name_unique ON public.receipt_businesses USING btree (lower((name)::text));

CREATE UNIQUE INDEX receipt_categories_name_unique ON public.receipt_categories USING btree (COALESCE(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower((name)::text));

CREATE INDEX receipt_categories_parent_id_index ON public.receipt_categories USING btree (parent_id);

CREATE INDEX receipt_tag_links_tag_id_index ON public.receipt_tag_links USING btree (tag_id);

CREATE UNIQUE INDEX receipt_tags_name_unique ON public.receipt_tags USING btree (lower((name)::text));

CREATE INDEX receipts_business_id_index ON public.receipts USING btree (business_id);

CREATE INDEX receipts_category_id_index ON public.receipts USING btree (category_id);

CREATE INDEX receipts_created_by_index ON public.receipts USING btree (created_by);

CREATE INDEX receipts_receipt_date_index ON public.receipts USING btree (receipt_date DESC, created_at DESC, id DESC);

CREATE INDEX role_permissions_permission_index ON public.role_permissions USING btree (permission);

CREATE UNIQUE INDEX roles_name_unique ON public.roles USING btree (lower((name)::text));

CREATE INDEX shortages_deducted_run_id_index ON public.shortages USING btree (deducted_run_id);

CREATE INDEX shortages_dismissed_by_index ON public.shortages USING btree (dismissed_by);

CREATE INDEX shortages_employee_id_index ON public.shortages USING btree (employee_id);

CREATE INDEX shortages_excluded_run_id_index ON public.shortages USING btree (excluded_run_id);

CREATE INDEX shortages_updated_at_index ON public.shortages USING btree (updated_at);

CREATE INDEX stock_entries_consumable_id_index ON public.stock_entries USING btree (consumable_id);

CREATE INDEX stock_entries_created_by_index ON public.stock_entries USING btree (created_by);

CREATE INDEX stock_entries_updated_at_index ON public.stock_entries USING btree (updated_at);

CREATE UNIQUE INDEX suppliers_name_unique ON public.suppliers USING btree (lower((name)::text));

CREATE INDEX suppliers_updated_at_index ON public.suppliers USING btree (updated_at);

CREATE INDEX sync_conflicts_client_op_id_index ON public.sync_conflicts USING btree (client_op_id);

CREATE INDEX sync_conflicts_decided_by_index ON public.sync_conflicts USING btree (decided_by);

CREATE INDEX sync_conflicts_employee_id_index ON public.sync_conflicts USING btree (employee_id);

CREATE INDEX sync_conflicts_updated_at_index ON public.sync_conflicts USING btree (updated_at);

CREATE INDEX trip_lines_product_id_index ON public.trip_lines USING btree (product_id);

CREATE INDEX trips_created_by_index ON public.trips USING btree (created_by);

CREATE INDEX trips_received_by_index ON public.trips USING btree (received_by);

CREATE INDEX trips_received_drawer_session_id_index ON public.trips USING btree (received_drawer_session_id);

CREATE INDEX trips_reconciled_by_index ON public.trips USING btree (reconciled_by);

CREATE INDEX trips_rider_id_index ON public.trips USING btree (rider_id);

CREATE INDEX trips_updated_at_index ON public.trips USING btree (updated_at);

CREATE INDEX void_refunds_created_by_index ON public.void_refunds USING btree (created_by);

CREATE INDEX void_refunds_drawer_session_id_index ON public.void_refunds USING btree (drawer_session_id);

CREATE INDEX void_refunds_updated_at_index ON public.void_refunds USING btree (updated_at);

CREATE INDEX void_refunds_void_id_index ON public.void_refunds USING btree (void_id);

CREATE INDEX voids_approved_by_index ON public.voids USING btree (approved_by);

CREATE INDEX voids_ref_type_ref_id_index ON public.voids USING btree (ref_type, ref_id);

CREATE INDEX voids_requested_by_index ON public.voids USING btree (requested_by);

CREATE INDEX voids_updated_at_index ON public.voids USING btree (updated_at);

CREATE INDEX walk_in_sale_lines_product_id_index ON public.walk_in_sale_lines USING btree (product_id);

CREATE INDEX walk_in_sales_created_at_index ON public.walk_in_sales USING btree (created_at);

CREATE INDEX walk_in_sales_customer_id_index ON public.walk_in_sales USING btree (customer_id);

CREATE INDEX walk_in_sales_drawer_session_id_index ON public.walk_in_sales USING btree (drawer_session_id);

CREATE INDEX walk_in_sales_updated_at_index ON public.walk_in_sales USING btree (updated_at);

CREATE INDEX water_readings_logged_by_index ON public.water_readings USING btree (logged_by);

CREATE INDEX water_readings_updated_at_index ON public.water_readings USING btree (updated_at);

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.absences FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.approval_requests FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.attachments FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.client_ops FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.consumables FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.container_counts FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.container_movements FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.credit_adjustments FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.customer_ownerships FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.deliveries FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.deposit_entries FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.drawer_sessions FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.employees FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.expense_categories FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.files FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.lab_tests FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.loans FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.maintenance_logs FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.meter_readings FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.pay_line_adjustments FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.pay_plans FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.pay_runs FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.purchase_order_lines FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.purchase_receipt_lines FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.purchase_receipts FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.receipt_businesses FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.receipt_categories FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.receipt_tags FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.receipts FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.shortages FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.stock_entries FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.sync_conflicts FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.trips FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.void_refunds FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.voids FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.walk_in_sales FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.water_readings FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.absences
    ADD CONSTRAINT absences_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.approval_requests
    ADD CONSTRAINT approval_requests_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.approval_requests
    ADD CONSTRAINT approval_requests_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.approval_requests
    ADD CONSTRAINT approval_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.files(id);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_record_type_fkey FOREIGN KEY (record_type) REFERENCES public.attachment_record_types(record_type);

ALTER TABLE ONLY public.client_ops
    ADD CONSTRAINT client_ops_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.container_counts
    ADD CONSTRAINT container_counts_container_type_fkey FOREIGN KEY (container_type) REFERENCES public.container_types(code);

ALTER TABLE ONLY public.container_counts
    ADD CONSTRAINT container_counts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT container_movements_container_type_fkey FOREIGN KEY (container_type) REFERENCES public.container_types(code);

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT container_movements_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT container_movements_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT container_movements_rider_id_fkey FOREIGN KEY (rider_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.coverage_assignments
    ADD CONSTRAINT coverage_assignments_absence_id_fkey FOREIGN KEY (absence_id) REFERENCES public.absences(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.coverage_assignments
    ADD CONSTRAINT coverage_assignments_covering_rider_id_fkey FOREIGN KEY (covering_rider_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.coverage_assignments
    ADD CONSTRAINT coverage_assignments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.credit_adjustments
    ADD CONSTRAINT credit_adjustments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.credit_adjustments
    ADD CONSTRAINT credit_adjustments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.customer_ownerships
    ADD CONSTRAINT customer_ownerships_by_employee_id_fkey FOREIGN KEY (by_employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.customer_ownerships
    ADD CONSTRAINT customer_ownerships_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.customer_ownerships
    ADD CONSTRAINT customer_ownerships_rider_id_fkey FOREIGN KEY (rider_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.customer_prices
    ADD CONSTRAINT customer_prices_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.customer_prices
    ADD CONSTRAINT customer_prices_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_rider_id_fkey FOREIGN KEY (rider_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.deliveries
    ADD CONSTRAINT deliveries_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(id);

ALTER TABLE ONLY public.delivery_lines
    ADD CONSTRAINT delivery_lines_delivery_id_fkey FOREIGN KEY (delivery_id) REFERENCES public.deliveries(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.delivery_lines
    ADD CONSTRAINT delivery_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.deposit_entries
    ADD CONSTRAINT deposit_entries_container_type_fkey FOREIGN KEY (container_type) REFERENCES public.container_types(code);

ALTER TABLE ONLY public.deposit_entries
    ADD CONSTRAINT deposit_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.deposit_entries
    ADD CONSTRAINT deposit_entries_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.deposit_entries
    ADD CONSTRAINT deposit_entries_drawer_session_id_fkey FOREIGN KEY (drawer_session_id) REFERENCES public.drawer_sessions(id);

ALTER TABLE ONLY public.deposit_entries
    ADD CONSTRAINT deposit_entries_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(id);

ALTER TABLE ONLY public.drawer_sessions
    ADD CONSTRAINT drawer_sessions_cashier_id_fkey FOREIGN KEY (cashier_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.employee_permission_overrides
    ADD CONSTRAINT employee_permission_overrides_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.employee_permission_overrides
    ADD CONSTRAINT employee_permission_overrides_permission_fkey FOREIGN KEY (permission) REFERENCES public.permissions(code);

ALTER TABLE ONLY public.employees
    ADD CONSTRAINT employees_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.expense_categories(id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_consumable_id_fkey FOREIGN KEY (consumable_id) REFERENCES public.consumables(id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_drawer_session_id_fkey FOREIGN KEY (drawer_session_id) REFERENCES public.drawer_sessions(id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_paid_by_fkey FOREIGN KEY (paid_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_receipt_file_id_fkey FOREIGN KEY (receipt_file_id) REFERENCES public.files(id);

ALTER TABLE ONLY public.files
    ADD CONSTRAINT files_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.installments
    ADD CONSTRAINT installments_loan_id_fkey FOREIGN KEY (loan_id) REFERENCES public.loans(id);

ALTER TABLE ONLY public.installments
    ADD CONSTRAINT installments_pay_run_id_fkey FOREIGN KEY (pay_run_id) REFERENCES public.pay_runs(id);

ALTER TABLE ONLY public.lab_tests
    ADD CONSTRAINT lab_tests_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.lab_tests
    ADD CONSTRAINT lab_tests_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.files(id);

ALTER TABLE ONLY public.loans
    ADD CONSTRAINT loans_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.loans
    ADD CONSTRAINT loans_authorization_file_id_fkey FOREIGN KEY (authorization_file_id) REFERENCES public.files(id);

ALTER TABLE ONLY public.loans
    ADD CONSTRAINT loans_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.maintenance_logs
    ADD CONSTRAINT maintenance_logs_consumable_id_fkey FOREIGN KEY (consumable_id) REFERENCES public.consumables(id);

ALTER TABLE ONLY public.maintenance_logs
    ADD CONSTRAINT maintenance_logs_logged_by_fkey FOREIGN KEY (logged_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.meter_readings
    ADD CONSTRAINT meter_readings_logged_by_fkey FOREIGN KEY (logged_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.pay_line_adjustments
    ADD CONSTRAINT pay_line_adjustments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.pay_line_adjustments
    ADD CONSTRAINT pay_line_adjustments_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.pay_line_adjustments
    ADD CONSTRAINT pay_line_adjustments_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.pay_runs(id);

ALTER TABLE ONLY public.pay_lines
    ADD CONSTRAINT pay_lines_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.pay_lines
    ADD CONSTRAINT pay_lines_run_id_fkey FOREIGN KEY (run_id) REFERENCES public.pay_runs(id);

ALTER TABLE ONLY public.pay_plans
    ADD CONSTRAINT pay_plans_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.pay_runs
    ADD CONSTRAINT pay_runs_finalized_by_fkey FOREIGN KEY (finalized_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_collected_by_fkey FOREIGN KEY (collected_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_drawer_session_id_fkey FOREIGN KEY (drawer_session_id) REFERENCES public.drawer_sessions(id);

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(id);

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_implies_fkey FOREIGN KEY (implies) REFERENCES public.permissions(code);

ALTER TABLE ONLY public.price_tiers
    ADD CONSTRAINT price_tiers_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.prices
    ADD CONSTRAINT prices_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.product_usages
    ADD CONSTRAINT product_usages_consumable_id_fkey FOREIGN KEY (consumable_id) REFERENCES public.consumables(id);

ALTER TABLE ONLY public.product_usages
    ADD CONSTRAINT product_usages_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_container_type_fkey FOREIGN KEY (container_type) REFERENCES public.container_types(code);

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.purchase_order_lines
    ADD CONSTRAINT purchase_order_lines_consumable_id_fkey FOREIGN KEY (consumable_id) REFERENCES public.consumables(id);

ALTER TABLE ONLY public.purchase_order_lines
    ADD CONSTRAINT purchase_order_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.purchase_order_lines
    ADD CONSTRAINT purchase_order_lines_purchase_order_id_fkey FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id);

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id);

ALTER TABLE ONLY public.purchase_receipt_lines
    ADD CONSTRAINT purchase_receipt_lines_purchase_order_line_id_fkey FOREIGN KEY (purchase_order_line_id) REFERENCES public.purchase_order_lines(id);

ALTER TABLE ONLY public.purchase_receipt_lines
    ADD CONSTRAINT purchase_receipt_lines_purchase_receipt_id_fkey FOREIGN KEY (purchase_receipt_id) REFERENCES public.purchase_receipts(id);

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT purchase_receipts_purchase_order_id_fkey FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id);

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT purchase_receipts_received_by_fkey FOREIGN KEY (received_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.receipt_categories
    ADD CONSTRAINT receipt_categories_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.receipt_categories(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.receipt_tag_links
    ADD CONSTRAINT receipt_tag_links_receipt_id_fkey FOREIGN KEY (receipt_id) REFERENCES public.receipts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.receipt_tag_links
    ADD CONSTRAINT receipt_tag_links_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES public.receipt_tags(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_business_id_fkey FOREIGN KEY (business_id) REFERENCES public.receipt_businesses(id);

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.receipt_categories(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_file_id_fkey FOREIGN KEY (file_id) REFERENCES public.files(id);

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_fkey FOREIGN KEY (permission) REFERENCES public.permissions(code);

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.shortages
    ADD CONSTRAINT shortages_deducted_run_id_fkey FOREIGN KEY (deducted_run_id) REFERENCES public.pay_runs(id);

ALTER TABLE ONLY public.shortages
    ADD CONSTRAINT shortages_dismissed_by_fkey FOREIGN KEY (dismissed_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.shortages
    ADD CONSTRAINT shortages_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.shortages
    ADD CONSTRAINT shortages_excluded_run_id_fkey FOREIGN KEY (excluded_run_id) REFERENCES public.pay_runs(id);

ALTER TABLE ONLY public.stock_entries
    ADD CONSTRAINT stock_entries_consumable_id_fkey FOREIGN KEY (consumable_id) REFERENCES public.consumables(id);

ALTER TABLE ONLY public.stock_entries
    ADD CONSTRAINT stock_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_client_op_id_fkey FOREIGN KEY (client_op_id) REFERENCES public.client_ops(id);

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.sync_conflicts
    ADD CONSTRAINT sync_conflicts_employee_id_fkey FOREIGN KEY (employee_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.trip_lines
    ADD CONSTRAINT trip_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.trip_lines
    ADD CONSTRAINT trip_lines_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.trips(id);

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_received_by_fkey FOREIGN KEY (received_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_received_drawer_session_id_fkey FOREIGN KEY (received_drawer_session_id) REFERENCES public.drawer_sessions(id);

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_reconciled_by_fkey FOREIGN KEY (reconciled_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.trips
    ADD CONSTRAINT trips_rider_id_fkey FOREIGN KEY (rider_id) REFERENCES public.employees(id);

ALTER TABLE ONLY public.void_refunds
    ADD CONSTRAINT void_refunds_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.void_refunds
    ADD CONSTRAINT void_refunds_drawer_session_id_fkey FOREIGN KEY (drawer_session_id) REFERENCES public.drawer_sessions(id);

ALTER TABLE ONLY public.void_refunds
    ADD CONSTRAINT void_refunds_void_id_fkey FOREIGN KEY (void_id) REFERENCES public.voids(id);

ALTER TABLE ONLY public.voids
    ADD CONSTRAINT voids_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.voids
    ADD CONSTRAINT voids_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.employees(id);

ALTER TABLE ONLY public.walk_in_sale_lines
    ADD CONSTRAINT walk_in_sale_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);

ALTER TABLE ONLY public.walk_in_sale_lines
    ADD CONSTRAINT walk_in_sale_lines_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.walk_in_sales(id);

ALTER TABLE ONLY public.walk_in_sales
    ADD CONSTRAINT walk_in_sales_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customers(id);

ALTER TABLE ONLY public.walk_in_sales
    ADD CONSTRAINT walk_in_sales_drawer_session_id_fkey FOREIGN KEY (drawer_session_id) REFERENCES public.drawer_sessions(id);

ALTER TABLE ONLY public.water_readings
    ADD CONSTRAINT water_readings_logged_by_fkey FOREIGN KEY (logged_by) REFERENCES public.employees(id);

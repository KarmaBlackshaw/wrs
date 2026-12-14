export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  api: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_sync_conflict: { Args: { id: string }; Returns: Json };
      add_pay_adjustment: { Args: { body: Json; id: string }; Returns: Json };
      approve_customer: { Args: { id: string }; Returns: Json };
      approve_void: { Args: { id: string }; Returns: Json };
      approve_waiver_request: { Args: { id: string }; Returns: Json };
      authorize_receipt_scan: { Args: { body: Json }; Returns: Json };
      cancel_purchase_order: { Args: { id: string }; Returns: Json };
      close_drawer: { Args: { body: Json }; Returns: Json };
      close_purchase_order: { Args: { id: string }; Returns: Json };
      commit_container_return: { Args: { body: Json }; Returns: Json };
      commit_distribution: { Args: { body: Json }; Returns: undefined };
      create_absence: { Args: { body: Json }; Returns: Json };
      create_attachment: { Args: { body: Json }; Returns: Json };
      create_consumable: { Args: { body: Json }; Returns: Json };
      create_counts: { Args: { body: Json }; Returns: Json };
      create_credit_adjustment: { Args: { body: Json }; Returns: Json };
      create_customer: { Args: { body: Json }; Returns: Json };
      create_employee: { Args: { body: Json }; Returns: Json };
      create_expense: { Args: { body: Json }; Returns: Json };
      create_file: { Args: { body: Json }; Returns: Json };
      create_lab_test: { Args: { body: Json }; Returns: Json };
      create_maintenance_log: { Args: { body: Json }; Returns: Json };
      create_meter_reading: { Args: { body: Json }; Returns: Json };
      create_movement: { Args: { body: Json }; Returns: Json };
      create_pay_plan: {
        Args: { body: Json; employee_id: string };
        Returns: Json;
      };
      create_pay_run: { Args: { body: Json }; Returns: Json };
      create_payment: { Args: { body: Json }; Returns: Json };
      create_price: { Args: { body: Json; product_id: string }; Returns: Json };
      create_product: { Args: { body: Json }; Returns: Json };
      create_purchase_order: { Args: { body: Json }; Returns: Json };
      create_receipt: { Args: { body: Json }; Returns: Json };
      create_receipt_business: { Args: { body: Json }; Returns: Json };
      create_receipt_category: { Args: { body: Json }; Returns: Json };
      create_receipt_tag: { Args: { body: Json }; Returns: Json };
      create_role: { Args: { body: Json }; Returns: Json };
      create_setting: { Args: { body: Json }; Returns: Json };
      create_shortage: { Args: { body: Json }; Returns: Json };
      create_stock_entry: { Args: { body: Json }; Returns: Json };
      create_supplier: { Args: { body: Json }; Returns: Json };
      create_variation: {
        Args: { body: Json; product_id: string };
        Returns: Json;
      };
      create_void: { Args: { body: Json }; Returns: Json };
      create_waiver_request: { Args: { body: Json }; Returns: Json };
      create_walk_in_sale: { Args: { body: Json }; Returns: Json };
      create_water_reading: { Args: { body: Json }; Returns: Json };
      delete_attachment: { Args: { id: string }; Returns: Json };
      delete_expense: { Args: { id: string }; Returns: Json };
      delete_receipt: { Args: { id: string }; Returns: Json };
      delete_receipt_business: { Args: { id: string }; Returns: undefined };
      delete_receipt_category: { Args: { id: string }; Returns: undefined };
      delete_receipt_tag: { Args: { id: string }; Returns: undefined };
      delete_role: { Args: { id: string }; Returns: undefined };
      dismiss_pay_run_shortage: {
        Args: { body: Json; id: string; shortage_id: string };
        Returns: Json;
      };
      exclude_pay_run_shortage: {
        Args: { body: Json; id: string; shortage_id: string };
        Returns: Json;
      };
      finalize_pay_run: { Args: { id: string }; Returns: Json };
      get_credit_aging: { Args: Record<PropertyKey, never>; Returns: Json };
      get_current_drawer: { Args: Record<PropertyKey, never>; Returns: Json };
      get_customer: { Args: { id: string }; Returns: Json };
      get_customer_ledger: { Args: { id: string; query?: Json }; Returns: Json };
      get_customer_pricing: { Args: { customer_id: string }; Returns: Json };
      get_customer_statement: {
        Args: { id: string; query: Json };
        Returns: Json;
      };
      get_daily_closing_report: { Args: { query?: Json }; Returns: Json };
      get_daily_sales_report: { Args: { query?: Json }; Returns: Json };
      get_dashboard: { Args: Record<PropertyKey, never>; Returns: Json };
      get_employee: { Args: { id: string }; Returns: Json };
      get_employee_access: { Args: { id: string }; Returns: Json };
      get_loan_schedule: { Args: { id: string }; Returns: Json };
      get_me: { Args: Record<PropertyKey, never>; Returns: Json };
      get_me_summary: { Args: Record<PropertyKey, never>; Returns: Json };
      get_my_payslip: { Args: { run_id: string }; Returns: Json };
      get_offline_functions: { Args: Record<PropertyKey, never>; Returns: Json };
      get_pay_run: { Args: { id: string }; Returns: Json };
      get_purchase_order: { Args: { id: string }; Returns: Json };
      get_receipt: { Args: { id: string }; Returns: Json };
      get_receipt_report: { Args: { query?: Json }; Returns: Json };
      get_report: { Args: { query?: Json; slug: string }; Returns: Json };
      get_role: { Args: { id: string }; Returns: Json };
      get_trip: { Args: { id: string }; Returns: Json };
      list_approvals: { Args: { query?: Json }; Returns: Json };
      list_attachments: { Args: { query?: Json }; Returns: Json };
      list_consumables: { Args: Record<PropertyKey, never>; Returns: Json };
      list_container_types: { Args: Record<PropertyKey, never>; Returns: Json };
      list_counts: { Args: { query?: Json }; Returns: Json };
      list_customer_ownerships: {
        Args: { id: string; query?: Json };
        Returns: Json;
      };
      list_customers: { Args: { query?: Json }; Returns: Json };
      list_deliveries: { Args: { query?: Json }; Returns: Json };
      list_deposits: { Args: { query?: Json }; Returns: Json };
      list_digest_days: { Args: { query?: Json }; Returns: Json };
      list_drawer_sessions: { Args: { query?: Json }; Returns: Json };
      list_employee_options: { Args: { query?: Json }; Returns: Json };
      list_employees: { Args: { query?: Json }; Returns: Json };
      list_expense_categories: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      list_expenses: { Args: { query?: Json }; Returns: Json };
      list_holdings: { Args: { query?: Json }; Returns: Json };
      list_lab_tests: { Args: { query?: Json }; Returns: Json };
      list_loans: { Args: { query?: Json }; Returns: Json };
      list_maintenance: { Args: Record<PropertyKey, never>; Returns: Json };
      list_meter_readings: { Args: { query?: Json }; Returns: Json };
      list_movements: { Args: { query?: Json }; Returns: Json };
      list_pay_runs: { Args: Record<PropertyKey, never>; Returns: Json };
      list_payments: { Args: { query?: Json }; Returns: Json };
      list_price_tiers: { Args: { product_id: string }; Returns: Json };
      list_product_prices: { Args: { product_id: string }; Returns: Json };
      list_products: { Args: { query?: Json }; Returns: Json };
      list_purchase_orders: { Args: { query?: Json }; Returns: Json };
      list_receipt_options: { Args: Record<PropertyKey, never>; Returns: Json };
      list_receipts: { Args: { query?: Json }; Returns: Json };
      list_receivables: { Args: { query?: Json }; Returns: Json };
      list_report_summaries: { Args: { query?: Json }; Returns: Json };
      list_role_options: { Args: Record<PropertyKey, never>; Returns: Json };
      list_roles: { Args: { query?: Json }; Returns: Json };
      list_sales: { Args: { query?: Json }; Returns: Json };
      list_settings: { Args: Record<PropertyKey, never>; Returns: Json };
      list_stock_entries: { Args: { query?: Json }; Returns: Json };
      list_supplier_options: { Args: Record<PropertyKey, never>; Returns: Json };
      list_suppliers: { Args: { query?: Json }; Returns: Json };
      list_trips: { Args: { query?: Json }; Returns: Json };
      list_water_readings: { Args: { query?: Json }; Returns: Json };
      load_out_trip: { Args: { body: Json }; Returns: Json };
      open_drawer: { Args: { body: Json }; Returns: Json };
      preview_absence: { Args: { body: Json }; Returns: Json };
      preview_distribution: { Args: { body: Json }; Returns: Json };
      pull_snapshot: { Args: { query?: Json }; Returns: Json };
      push_ops: { Args: { body: Json }; Returns: Json };
      put_consumable_usages: { Args: { body: Json; id: string }; Returns: Json };
      quote_container_return: { Args: { body: Json }; Returns: Json };
      quote_walk_in_sale: { Args: { body: Json }; Returns: Json };
      receive_purchase_order: {
        Args: { body: Json; id: string };
        Returns: Json;
      };
      receive_trip: { Args: { body: Json; id: string }; Returns: Json };
      recompute_pay_run: { Args: { id: string }; Returns: Json };
      reconcile_trip: { Args: { id: string }; Returns: Json };
      record_receivable_payment: { Args: { body: Json }; Returns: Json };
      reject_loan: { Args: { body: Json; id: string }; Returns: Json };
      reject_void: { Args: { body: Json; id: string }; Returns: Json };
      reject_waiver_request: { Args: { body: Json; id: string }; Returns: Json };
      release_customer: { Args: { body: Json; id: string }; Returns: Json };
      release_loan: { Args: { body: Json; id: string }; Returns: Json };
      remove_customer_price: {
        Args: { body: Json; customer_id: string };
        Returns: Json;
      };
      remove_price_tier: {
        Args: { body: Json; product_id: string };
        Returns: Json;
      };
      report_csv: { Args: { query?: Json; slug: string }; Returns: string };
      request_loan: { Args: { body: Json }; Returns: Json };
      send_purchase_order: { Args: { id: string }; Returns: Json };
      set_customer_credit: { Args: { body: Json; id: string }; Returns: Json };
      set_customer_deposit_waiver: {
        Args: { body: Json; id: string };
        Returns: Json;
      };
      set_customer_price: {
        Args: { body: Json; customer_id: string };
        Returns: Json;
      };
      set_customer_type: {
        Args: { body: Json; customer_id: string };
        Returns: Json;
      };
      set_employee_access: { Args: { body: Json; id: string }; Returns: Json };
      set_employee_password: {
        Args: { body: Json; id: string };
        Returns: undefined;
      };
      set_price_tier: {
        Args: { body: Json; product_id: string };
        Returns: Json;
      };
      update_consumable: { Args: { body: Json; id: string }; Returns: Json };
      update_container_type: {
        Args: { body: Json; code: string };
        Returns: Json;
      };
      update_customer: { Args: { body: Json; id: string }; Returns: Json };
      update_employee: { Args: { body: Json; id: string }; Returns: Json };
      update_expense: { Args: { body: Json; id: string }; Returns: Json };
      update_pay_line_days: {
        Args: { body: Json; employee_id: string; id: string };
        Returns: Json;
      };
      update_product: { Args: { body: Json; id: string }; Returns: Json };
      update_purchase_order: { Args: { body: Json; id: string }; Returns: Json };
      update_receipt: { Args: { body: Json; id: string }; Returns: Json };
      update_receipt_business: {
        Args: { body: Json; id: string };
        Returns: Json;
      };
      update_receipt_category: {
        Args: { body: Json; id: string };
        Returns: Json;
      };
      update_receipt_tag: { Args: { body: Json; id: string }; Returns: Json };
      update_role: { Args: { body: Json; id: string }; Returns: Json };
      update_supplier: { Args: { body: Json; id: string }; Returns: Json };
      void_sync_conflict: { Args: { body: Json; id: string }; Returns: Json };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  api: {
    Enums: {},
  },
} as const;

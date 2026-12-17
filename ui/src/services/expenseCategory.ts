import { supabase, unwrap } from "@/lib/supabase";

export function listExpenseCategories(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_expense_categories"), signal);
}

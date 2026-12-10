import type { TExpenseCreate, TExpenseListQuery, TExpenseUpdate } from "@wrs/contract/expense";

import { supabase, unwrap } from "@/lib/supabase";

export function listExpenses(query: TExpenseListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_expenses", { query }), signal);
}

export function createExpense(body: TExpenseCreate) {
  return unwrap(supabase.rpc("create_expense", { body }));
}

export function updateExpense({ id, body }: { id: string; body: TExpenseUpdate }) {
  return unwrap(supabase.rpc("update_expense", { id, body }));
}

export function deleteExpense(id: string) {
  return unwrap(supabase.rpc("delete_expense", { id }));
}

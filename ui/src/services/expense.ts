import type { TExpenseCreate, TExpenseListQuery, TExpenseUpdate } from "@wrs/contract/expense";

import { callRpc } from "@/lib/api/callRpc";

export function listExpenses(query: TExpenseListQuery, signal?: AbortSignal) {
  return callRpc("list_expenses", { query }, { signal });
}

export function createExpense(body: TExpenseCreate) {
  return callRpc("create_expense", { body });
}

export function updateExpense({ id, body }: { id: string; body: TExpenseUpdate }) {
  return callRpc("update_expense", { id, body });
}

export function deleteExpense(id: string) {
  return callRpc("delete_expense", { id });
}

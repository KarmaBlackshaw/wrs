import { callRpc } from "@/lib/api/callRpc";

export function listExpenseCategories(signal?: AbortSignal) {
  return callRpc("list_expense_categories", {}, { signal });
}

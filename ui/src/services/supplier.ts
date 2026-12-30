import type { TSupplierCreate, TSupplierListQuery, TSupplierUpdate } from "@wrs/contract/supplier";

import { callRpc } from "@/lib/api/callRpc";

export function listSuppliers(query: TSupplierListQuery, signal?: AbortSignal) {
  return callRpc("list_suppliers", { query }, { signal });
}

export function listSupplierOptions(signal?: AbortSignal) {
  return callRpc("list_supplier_options", {}, { signal });
}

export function createSupplier(body: TSupplierCreate) {
  return callRpc("create_supplier", { body });
}

export function updateSupplier({ id, body }: { id: string; body: TSupplierUpdate }) {
  return callRpc("update_supplier", { id, body });
}

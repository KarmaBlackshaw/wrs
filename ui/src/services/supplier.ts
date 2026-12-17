import type { TSupplierCreate, TSupplierListQuery, TSupplierUpdate } from "@wrs/contract/supplier";

import { supabase, unwrap } from "@/lib/supabase";

export function listSuppliers(query: TSupplierListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_suppliers", { query }), signal);
}

export function listSupplierOptions(signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_supplier_options"), signal);
}

export function createSupplier(body: TSupplierCreate) {
  return unwrap(supabase.rpc("create_supplier", { body }));
}

export function updateSupplier({ id, body }: { id: string; body: TSupplierUpdate }) {
  return unwrap(supabase.rpc("update_supplier", { id, body }));
}

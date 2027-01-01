import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createSupplier } from "../domain/supplier/createSupplier.ts";
import { listSupplierOptions } from "../domain/supplier/listSupplierOptions.ts";
import { listSuppliers } from "../domain/supplier/listSuppliers.ts";
import { updateSupplier } from "../domain/supplier/updateSupplier.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const supplierRpc = {
  list_suppliers: defineRpc(rpcContract.list_suppliers, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listSuppliers,
  }),
  list_supplier_options: defineRpc(rpcContract.list_supplier_options, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listSupplierOptions,
  }),
  create_supplier: defineRpc(rpcContract.create_supplier, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createSupplier,
  }),
  update_supplier: defineRpc(rpcContract.update_supplier, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: updateSupplier,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;

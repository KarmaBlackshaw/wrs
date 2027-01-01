import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createMaintenanceLog } from "../domain/maintenance/createMaintenanceLog.ts";
import { listMaintenance } from "../domain/maintenance/listMaintenance.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const maintenanceRpc = {
  list_maintenance: defineRpc(rpcContract.list_maintenance, {
    access: { kind: "anyOf", permissions: ["inventory.view"] },
    handle: listMaintenance,
  }),
  create_maintenance_log: defineRpc(rpcContract.create_maintenance_log, {
    access: { kind: "anyOf", permissions: ["inventory.manage"] },
    handle: createMaintenanceLog,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;

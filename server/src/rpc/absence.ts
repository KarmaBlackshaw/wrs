import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createAbsence } from "../domain/absence/createAbsence.ts";
import { previewAbsence } from "../domain/absence/previewAbsence.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const absenceRpc = {
  create_absence: defineRpc(rpcContract.create_absence, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: createAbsence,
  }),
  preview_absence: defineRpc(rpcContract.preview_absence, {
    access: { kind: "anyOf", permissions: ["payroll.manage"] },
    handle: previewAbsence,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;

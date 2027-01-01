import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { z } from "zod";
import { listContainerTypes } from "../domain/containerType/listContainerTypes.ts";
import { updateContainerType } from "../domain/containerType/updateContainerType.ts";
import { parseArgs } from "../lib/validation/parseArgs.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const containerTypeRpc = {
  list_container_types: defineRpc(rpcContract.list_container_types, {
    access: { kind: "activeEmployee", reason: "Every role reads the container types and their deposits." },
    handle: listContainerTypes,
  }),
  update_container_type: defineRpc(
    { args: z.looseObject({ code: z.unknown() }), result: rpcContract.update_container_type.result },
    {
      access: { kind: "anyOf", permissions: ["inventory.manage"] },
      handle: (ctx, raw) => updateContainerType(ctx, { code: raw.code, readBody: () => parseArgs(rpcContract.update_container_type.args, raw).body }),
    }
  ),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;

import type { z } from "zod";
import { attachmentRpc } from "./attachment.ts";
import { employeeRpc } from "./employee.ts";
import { fileRpc } from "./file.ts";
import { identityRpc } from "./identity.ts";
import type { TRpcName } from "./kinds.ts";
import { roleRpc } from "./role.ts";

export const rpcContract = { ...identityRpc, ...employeeRpc, ...roleRpc, ...fileRpc, ...attachmentRpc } satisfies Partial<
  Record<TRpcName, { args: z.ZodType; result: z.ZodType }>
>;

export type TPortedRpcName = keyof typeof rpcContract;
export type TRpcInput<N extends TPortedRpcName> = z.input<(typeof rpcContract)[N]["args"]>;
export type TRpcResult<N extends TPortedRpcName> = z.output<(typeof rpcContract)[N]["result"]>;

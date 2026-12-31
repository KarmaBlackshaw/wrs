import type { z } from "zod";
import { identityRpc } from "./identity.ts";
import type { TRpcName } from "./kinds.ts";

export const rpcContract = { ...identityRpc } satisfies Partial<Record<TRpcName, { args: z.ZodType; result: z.ZodType }>>;

export type TPortedRpcName = keyof typeof rpcContract;
export type TRpcInput<N extends TPortedRpcName> = z.input<(typeof rpcContract)[N]["args"]>;
export type TRpcResult<N extends TPortedRpcName> = z.output<(typeof rpcContract)[N]["result"]>;

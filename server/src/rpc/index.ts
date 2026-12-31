import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import type { TRpcName } from "@wrs/contract/rpc/kinds";
import type { TRpcEntry } from "./defineRpc.ts";
import { identityRpc } from "./identity.ts";

export type TRpcRegistry = Partial<Record<TRpcName, TRpcEntry>>;

export const rpcRegistry: Record<TPortedRpcName, TRpcEntry> = { ...identityRpc };

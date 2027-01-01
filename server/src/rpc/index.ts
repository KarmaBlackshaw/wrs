import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import type { TRpcName } from "@wrs/contract/rpc/kinds";
import { attachmentRpc } from "./attachment.ts";
import type { TRpcEntry } from "./defineRpc.ts";
import { employeeRpc } from "./employee.ts";
import { fileRpc } from "./file.ts";
import { identityRpc } from "./identity.ts";
import { roleRpc } from "./role.ts";

export type TRpcRegistry = Partial<Record<TRpcName, TRpcEntry>>;

export const rpcRegistry: Record<TPortedRpcName, TRpcEntry> = { ...identityRpc, ...employeeRpc, ...roleRpc, ...fileRpc, ...attachmentRpc };

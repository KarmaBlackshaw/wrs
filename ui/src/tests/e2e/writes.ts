import type { TRole } from "@wrs/contract/auth";

import type { TRpc, TRpcArgs } from "./support/rpc.ts";
import type { TE2EUser } from "./support/users.ts";

export type TWriteCapture = { [TFn in TRpc]: { fixture: string; user: TE2EUser; role?: TRole; fn: TFn; args: TRpcArgs<TFn> } }[TRpc];

export const WRITES: TWriteCapture[] = [];

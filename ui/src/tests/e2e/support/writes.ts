import type { TWorkspace } from "@wrs/contract/auth";

import type { TRpc, TRpcArgs } from "./rpc.ts";
import type { TE2EUser } from "./users.ts";

export type TWriteCapture = { [TFn in TRpc]: { fixture: string; user: TE2EUser; workspace?: TWorkspace; fn: TFn; args: TRpcArgs<TFn> } }[TRpc];

import { RPC_KINDS, type TRpcKind } from "@wrs/contract/rpc/kinds";
import type { TOfflineFunctions } from "@wrs/contract/sync";

const namesOfKinds = (kinds: readonly TRpcKind[]) =>
  Object.entries(RPC_KINDS)
    .filter(([, kind]) => kinds.includes(kind))
    .map(([name]) => name)
    .sort();

export const getOfflineFunctions = (): TOfflineFunctions => ({ reads: namesOfKinds(["read", "quote"]), writes: namesOfKinds(["write"]) });

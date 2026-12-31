import { isRpcName, RPC_KINDS } from "@wrs/contract/rpc/kinds";
import { rpcRegistry } from "../../rpc/index.ts";
import type { TParityHandler, TParityTarget } from "./types.ts";

export const parityTarget: TParityTarget = new Map(
  Object.entries(rpcRegistry).flatMap(([fn, entry]): [string, TParityHandler][] =>
    isRpcName(fn) ? [[fn, { kind: RPC_KINDS[fn], run: ({ args, ...call }) => entry.run({ ...call, rawArgs: args }) }]] : []
  )
);

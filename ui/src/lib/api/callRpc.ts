import { backend } from "@/lib/api/backend";
import type { TRpcInput, TRpcName, TRpcResult } from "@/types";

type TRpcOptions = { signal?: AbortSignal };

export function callRpc<N extends TRpcName>(fn: N, args: TRpcInput<N>, options?: TRpcOptions): Promise<TRpcResult<N>>;
export function callRpc(fn: TRpcName, args: TRpcInput<TRpcName>, { signal }: TRpcOptions = {}) {
  return backend.rpc({ fn, args, signal });
}

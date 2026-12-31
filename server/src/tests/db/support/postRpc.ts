import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import type { buildApp } from "../../../app.ts";

export type TPostRpcCall = { fn: TPortedRpcName; payload?: object };

type TPostRpcOptions = TPostRpcCall & { app: ReturnType<typeof buildApp>; cookies: Record<string, string> };

export const postRpc = async ({ app, fn, cookies, payload = {} }: TPostRpcOptions) => {
  const response = await app.inject({ method: "POST", url: `/api/rpc/${fn}`, payload, cookies, headers: { "x-workspace": "owner" } });

  return response;
};

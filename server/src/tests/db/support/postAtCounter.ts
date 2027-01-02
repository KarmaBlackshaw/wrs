import type { buildApp } from "../../../app.ts";
import type { TPostRpcCall } from "./postRpc.ts";

type TPostAtCounterOptions = TPostRpcCall & { app: ReturnType<typeof buildApp>; cookies: Record<string, string> };

export const postAtCounter = async ({ app, fn, cookies, payload = {} }: TPostAtCounterOptions) => {
  const response = await app.inject({ method: "POST", url: `/api/rpc/${fn}`, payload, cookies, headers: { "x-workspace": "cashier" } });

  return response;
};

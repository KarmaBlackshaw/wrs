import type { TApiReturns, TDatabase } from "../../../types/database.ts";
import { scrubJson } from "./qa-support.mjs";

export type TRpc = keyof TApiReturns;

export type TRpcArgs<TFn extends TRpc> = TDatabase["api"]["Functions"][TFn] extends { Args: infer TArgs } ? TArgs : never;

export const READ_RPC = /^(get|list|quote|preview)_|^(pull_snapshot|report_csv)$/;

export function scrubRpc(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(scrubRpc);
  }

  if (value != null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, scrubRpc(entry)]));
  }

  return typeof value === "string" ? scrubJson(value) : value;
}

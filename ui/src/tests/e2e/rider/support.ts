import type { TSyncOp, TSyncPushResult } from "@wrs/contract/sync";

import type { TRpcArgs } from "../support/rpc.ts";
import type { TSupabaseMock } from "../support/test.ts";

export const TRIP_ID = "b7ffaabe-10c2-4f47-b2bc-ea28e051e3d8";
export const ROUND_REFILL_ID = "00000000-0000-4000-8000-000400000001";
export const NAVARRO_ID = "00000000-0000-4000-8000-000300000015";
export const MAGSINO_ID = "00000000-0000-4000-8000-000300000009";
export const MANALO_ID = "00000000-0000-4000-8000-000300000005";
export const HERNANDEZ_ID = "00000000-0000-4000-8000-000300000001";
export const MERCADO_ID = "00000000-0000-4000-8000-000300000012";
export const VILLARUEL_ID = "00000000-0000-4000-8000-000300000002";
export const AQUINO_ID = "00000000-0000-4000-8000-000300000008";
export const PENDING_CUSTOMER_ID = "cea12c0f-527e-4e97-8c48-68b26ada25bc";

function isOp(value: unknown): value is TSyncOp {
  return typeof value === "object" && value != null && "opId" in value && typeof value.opId === "string" && "kind" in value && "payload" in value;
}

function opsOf(body: unknown) {
  if (typeof body !== "object" || body == null || !("ops" in body) || !Array.isArray(body.ops)) {
    return [];
  }

  return body.ops.filter(isOp);
}

export function pushedBatches(supa: TSupabaseMock) {
  return supa.calls("push_ops").map(({ body }) => opsOf(body));
}

export function echoOpIds({ results: [result] }: TSyncPushResult, { body }: TRpcArgs<"push_ops">) {
  return { results: result != null ? opsOf(body).map(({ opId }) => ({ ...result, opId })) : [] };
}

export function pushFixture(fixture: string) {
  return { fixture, transform: echoOpIds };
}

export function isRefresh({ query }: TRpcArgs<"pull_snapshot">) {
  return typeof query === "object" && query != null && !Array.isArray(query) && typeof query.cursor === "string";
}

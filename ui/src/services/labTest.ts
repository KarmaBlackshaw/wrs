import type { TLabTestBody, TLabTestListQuery } from "@wrs/contract/water";

import { callRpc } from "@/lib/api/callRpc";

export function listLabTests(query: TLabTestListQuery, signal?: AbortSignal) {
  return callRpc("list_lab_tests", { query }, { signal });
}

export function createLabTest(body: TLabTestBody) {
  return callRpc("create_lab_test", { body });
}

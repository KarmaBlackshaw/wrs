import type { TLabTestBody, TLabTestListQuery } from "@wrs/contract/water";

import { supabase, unwrap } from "@/lib/supabase";

export function listLabTests(query: TLabTestListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_lab_tests", { query }), signal);
}

export function createLabTest(body: TLabTestBody) {
  return unwrap(supabase.rpc("create_lab_test", { body }));
}

import type { TContainerReturnBody } from "@wrs/contract/container";

import { supabase, unwrap } from "@/lib/supabase";

export function quoteContainerReturn(body: TContainerReturnBody) {
  return unwrap(supabase.rpc("quote_container_return", { body }));
}

export function commitContainerReturn(body: TContainerReturnBody) {
  return unwrap(supabase.rpc("commit_container_return", { body }));
}

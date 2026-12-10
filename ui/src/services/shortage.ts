import type { TShortageBody } from "@wrs/contract/shortage";

import { supabase, unwrap } from "@/lib/supabase";

export function createShortage(body: TShortageBody) {
  return unwrap(supabase.rpc("create_shortage", { body }));
}

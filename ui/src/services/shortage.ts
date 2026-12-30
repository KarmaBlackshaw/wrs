import type { TShortageBody } from "@wrs/contract/shortage";

import { callRpc } from "@/lib/api/callRpc";

export function createShortage(body: TShortageBody) {
  return callRpc("create_shortage", { body });
}

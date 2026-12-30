import type { TContainerReturnBody } from "@wrs/contract/container";

import { callRpc } from "@/lib/api/callRpc";

export function quoteContainerReturn(body: TContainerReturnBody) {
  return callRpc("quote_container_return", { body });
}

export function commitContainerReturn(body: TContainerReturnBody) {
  return callRpc("commit_container_return", { body });
}

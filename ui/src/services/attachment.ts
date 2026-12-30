import type { TAttachmentCreateBody, TAttachmentTarget } from "@wrs/contract/attachment";

import { callRpc } from "@/lib/api/callRpc";

export function listAttachments(query: TAttachmentTarget, signal?: AbortSignal) {
  return callRpc("list_attachments", { query }, { signal });
}

export function createAttachment(body: TAttachmentCreateBody) {
  return callRpc("create_attachment", { body });
}

export function deleteAttachment(id: string) {
  return callRpc("delete_attachment", { id });
}

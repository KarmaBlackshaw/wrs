import type { TAttachmentCreateBody, TAttachmentTarget } from "@wrs/contract/attachment";

import { supabase, unwrap } from "@/lib/supabase";

export function listAttachments(query: TAttachmentTarget, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_attachments", { query }), signal);
}

export function createAttachment(body: TAttachmentCreateBody) {
  return unwrap(supabase.rpc("create_attachment", { body }));
}

export function deleteAttachment(id: string) {
  return unwrap(supabase.rpc("delete_attachment", { id }));
}

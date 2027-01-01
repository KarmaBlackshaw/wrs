import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { FILE_ACCESS } from "../constants/file.ts";
import { createAttachment } from "../domain/attachment/createAttachment.ts";
import { deleteAttachment } from "../domain/attachment/deleteAttachment.ts";
import { listAttachments } from "../domain/attachment/listAttachments.ts";
import { defineObjectArgRpc } from "./defineObjectArgRpc.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const attachmentRpc = {
  list_attachments: defineObjectArgRpc(rpcContract.list_attachments, { objectArg: "query", access: FILE_ACCESS, handle: listAttachments }),
  create_attachment: defineObjectArgRpc(rpcContract.create_attachment, { objectArg: "body", access: FILE_ACCESS, handle: createAttachment }),
  delete_attachment: defineRpc(rpcContract.delete_attachment, { access: FILE_ACCESS, handle: deleteAttachment }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;

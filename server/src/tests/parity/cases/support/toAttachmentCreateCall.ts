import type { TAttachmentRecordType } from "@wrs/contract/attachment";
import { OWNER_ID } from "../../constants/employees.ts";
import type { TRaceCall } from "../../types.ts";

type TAttachmentCreateCallOptions = { recordType: TAttachmentRecordType; recordId: string; fileId: string; actorId?: string };

export const toAttachmentCreateCall = ({ recordType, recordId, fileId, actorId }: TAttachmentCreateCallOptions): TRaceCall => ({
  fn: "create_attachment",
  args: { body: { recordType, recordId, fileId } },
  actorId: actorId ?? OWNER_ID,
  workspace: "owner",
});

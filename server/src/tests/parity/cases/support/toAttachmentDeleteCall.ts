import { OWNER_ID } from "../../constants/employees.ts";
import type { TRaceCall } from "../../types.ts";

type TAttachmentDeleteCallOptions = { id: string; actorId?: string };

export const toAttachmentDeleteCall = ({ id, actorId }: TAttachmentDeleteCallOptions): TRaceCall => ({
  fn: "delete_attachment",
  args: { id },
  actorId: actorId ?? OWNER_ID,
  workspace: "owner",
});

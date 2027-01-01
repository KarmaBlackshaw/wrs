import type { TWaiverRequestRejectBody } from "@wrs/contract/customer";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { lockRequestedLoan } from "./lockRequestedLoan.ts";
import { readLoan } from "./readLoan.ts";

export const rejectLoan = async ({ trx, actor, now }: TCtx, { id, body }: { id: string | null; body: TWaiverRequestRejectBody }) => {
  const loanId = await lockRequestedLoan(trx, id);

  await trx
    .updateTable("loans")
    .set({ status: "rejected", decision_reason: body.reason, approved_by: actor.id, decided_at: now })
    .where("id", "=", loanId)
    .execute();

  return readLoan(trx, loanId);
};

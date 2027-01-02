import type { TCtx } from "../../lib/context/makeCtx.ts";
import { listContainerTypes } from "../containerType/listContainerTypes.ts";
import { lockContainerTypes } from "../containerType/lockContainerTypes.ts";
import { readCustomer } from "../customer/readCustomer.ts";
import { setCustomerDepositWaiver } from "../customer/setCustomerDepositWaiver.ts";
import { recordDeposit } from "../deposit/recordDeposit.ts";
import { lockPendingWaiverRequest } from "./lockPendingWaiverRequest.ts";
import { readWaiverRequest } from "./readWaiverRequest.ts";

export const approveWaiverRequest = async (ctx: TCtx, { id }: { id: string | null }) => {
  const request = await lockPendingWaiverRequest(ctx.trx, id);
  const customer = await readCustomer(ctx, request.customerId);
  const containerTypes = await listContainerTypes(ctx);
  const heldByType = new Map(Object.entries(customer.heldByType));

  const lines = containerTypes.flatMap(({ code, depositAmount }) => {
    const qty = heldByType.get(code) ?? 0;

    return qty > 0 ? [{ containerType: code, qty, amount: qty * depositAmount }] : [];
  });

  await setCustomerDepositWaiver(ctx, { id: request.customerId, body: { waived: true } });
  await lockContainerTypes(ctx.trx, { drawn: [], touched: lines.map(({ containerType }) => containerType) });
  await recordDeposit(ctx, { customerId: request.customerId, kind: "waived", refType: "waiver_request", refId: request.id, lines });

  await ctx.trx
    .updateTable("approval_requests")
    .set({ status: "approved", decided_by: ctx.actor.id, decided_at: ctx.now })
    .where("id", "=", request.id)
    .execute();

  return readWaiverRequest(ctx.trx, request.id);
};

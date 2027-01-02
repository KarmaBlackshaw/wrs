import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isOpenDrawerSession } from "../drawer/isOpenDrawerSession.ts";
import { lockRefundDrawer } from "../drawer/lockRefundDrawer.ts";
import type { TVoidTarget } from "./lockVoidTarget.ts";

export const pickRecordRefund = async (
  trx: Transaction<TDatabase>,
  { target: { amount, paymentType, drawerSessionId, tripReceivedSessionId }, requestedBy }: { target: TVoidTarget; requestedBy: string }
) => {
  if (paymentType === "credit" || amount === 0 || (drawerSessionId ?? tripReceivedSessionId) == null) {
    return undefined;
  }

  const isOwnDrawerOpen = drawerSessionId != null && (await isOpenDrawerSession(trx, drawerSessionId));

  if (isOwnDrawerOpen) {
    return undefined;
  }

  const refundDrawerId = paymentType === "cash" ? await lockRefundDrawer(trx, requestedBy) : null;

  return { amount, method: paymentType, drawerSessionId: refundDrawerId };
};

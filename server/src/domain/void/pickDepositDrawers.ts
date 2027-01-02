import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { isOpenDrawerSession } from "../drawer/isOpenDrawerSession.ts";
import { lockRefundDrawer } from "../drawer/lockRefundDrawer.ts";
import type { TVoidTarget } from "./lockVoidTarget.ts";
import type { readReversalRows } from "./readReversalRows.ts";

type TPickDepositDrawersOptions = {
  deposits: Awaited<ReturnType<typeof readReversalRows>>["deposits"];
  target: TVoidTarget;
  requestedBy: string;
};

export const pickDepositDrawers = async (trx: Transaction<TDatabase>, { deposits, target, requestedBy }: TPickDepositDrawersOptions) => {
  const refunds = [];

  for (const deposit of deposits) {
    const isOnTrip = deposit.tripId != null && target.tripReceivedSessionId == null;
    let drawerSessionId: string | null = null;

    if (deposit.method === "cash" && !isOnTrip) {
      const isOwnDrawerOpen = deposit.drawerSessionId != null && (await isOpenDrawerSession(trx, deposit.drawerSessionId));
      drawerSessionId = isOwnDrawerOpen ? deposit.drawerSessionId : await lockRefundDrawer(trx, requestedBy);
    }

    refunds.push({ ...deposit, tripId: isOnTrip ? deposit.tripId : null, drawerSessionId });
  }

  return refunds;
};

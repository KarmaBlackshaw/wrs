import { toFullName } from "../../lib/strings/toFullName.ts";
import type { selectPurchaseOrders } from "./selectPurchaseOrders.ts";

type TPurchaseOrderRow = Awaited<ReturnType<ReturnType<typeof selectPurchaseOrders>["executeTakeFirstOrThrow"]>>;

export const toPurchaseOrder = <R extends TPurchaseOrderRow>({ firstName, lastName, orderedAt, closedAt, createdAt, updatedAt, ...row }: R) => ({
  ...row,
  createdByName: toFullName({ firstName, lastName }),
  orderedAt: orderedAt?.toISOString() ?? null,
  closedAt: closedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

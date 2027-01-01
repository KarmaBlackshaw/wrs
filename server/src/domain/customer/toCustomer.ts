import { dueStatus } from "@wrs/contract/rules/dueStatus";
import type { selectCustomers } from "./selectCustomers.ts";

type TCustomerRow = Awaited<ReturnType<ReturnType<typeof selectCustomers>["executeTakeFirstOrThrow"]>>;

export const toCustomer = ({ today, oldestUnpaidOn, heldByType, lastDeliveredAt, createdAt, updatedAt, ...row }: TCustomerRow) => ({
  ...row,
  heldByType: { round: 0, slim: 0, ...heldByType },
  lastDeliveredAt: lastDeliveredAt?.toISOString() ?? null,
  dueStatus: dueStatus(row, today),
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

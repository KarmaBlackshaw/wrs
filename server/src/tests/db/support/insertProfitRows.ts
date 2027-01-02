import { insertDelivery } from "./insertDelivery.ts";
import { insertExpense } from "./insertExpense.ts";
import { insertVoid } from "./insertVoid.ts";
import { insertWalkInSale } from "./insertWalkInSale.ts";
import type { TReports } from "./openReports.ts";
import { toReportId } from "./toReportId.ts";

const WALK_INS = [
  { amount: 1, createdAt: "2026-03-14T15:59:59.999Z" },
  { amount: 101, createdAt: "2026-03-14T16:00:00.000Z" },
  { amount: 202, createdAt: "2026-03-31T15:59:59.999Z" },
  { amount: 2_000_000_000, createdAt: "2026-05-31T15:59:59.999Z" },
  { amount: 404, createdAt: "2026-06-10T15:59:59.999Z" },
  { amount: 1000, createdAt: "2026-06-03T04:00:00.000Z", voidedAt: "2026-06-03T05:00:00.000Z" },
  { amount: 5, createdAt: "2026-06-10T16:00:00.000Z" },
];

const PENDING_VOID_ID = toReportId(1501);

const DELIVERIES = [
  { amount: 2_000_000_000, createdAt: "2026-04-30T16:00:00.000Z" },
  { id: PENDING_VOID_ID, amount: 7, createdAt: "2026-06-05T04:00:00.000Z" },
  { amount: 2000, createdAt: "2026-06-04T04:00:00.000Z", voidedAt: "2026-06-04T05:00:00.000Z" },
];

const EXPENSES = [
  { amount: 2, date: "2026-03-14" },
  { amount: 11, date: "2026-03-15" },
  { amount: 22, date: "2026-03-31" },
  { amount: 2, date: "2026-05-01" },
  { amount: 3, date: "2026-05-31" },
  { amount: 2_000_000_000, date: "2026-06-01" },
  { amount: 2_000_000_000, date: "2026-06-10" },
  { amount: 9, date: "2026-06-11" },
  { amount: 8, date: "2026-06-02", deletedAt: "2026-06-03T00:00:00Z" },
];

export const insertProfitRows = async ({ db, ids }: Pick<TReports, "db" | "ids">) => {
  for (const sale of WALK_INS) {
    await insertWalkInSale({ db, ...sale });
  }

  for (const delivery of DELIVERIES) {
    await insertDelivery({ db, customerId: ids.customer, ...delivery });
  }

  await insertVoid({ db, refType: "delivery", refId: PENDING_VOID_ID, status: "pending" });

  for (const [index, expense] of EXPENSES.entries()) {
    await insertExpense({ db, id: toReportId(1511 + index), categoryId: ids.category, paidBy: ids.cora, ...expense });
  }
};

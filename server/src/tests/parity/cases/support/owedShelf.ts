import { toDeliveryStatement } from "./toDeliveryStatement.ts";

export const OWED_SHELF = [
  toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-10T01:00:00.000Z", amount: 1000 }),
  toDeliveryStatement({ n: 2, customer: 2, at: "2026-06-10T02:00:00.000Z", amount: 700 }),
];

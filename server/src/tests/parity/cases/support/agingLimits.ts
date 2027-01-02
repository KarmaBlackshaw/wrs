import { toCustomerStatement } from "./toCustomerStatement.ts";
import { toDeliveryStatement } from "./toDeliveryStatement.ts";

const LIMIT_TIMES = [
  "2026-06-14T16:00:00.000Z",
  "2026-06-08T16:00:00.000Z",
  "2026-06-08T15:59:59.999Z",
  "2026-05-31T16:00:00.000Z",
  "2026-05-31T15:59:59.999Z",
  "2026-05-16T16:00:00.000Z",
  "2026-05-16T15:59:59.999Z",
  "2026-07-01T00:00:00.000Z",
];

export const AGING_LIMITS = LIMIT_TIMES.flatMap((at, index) => [
  toCustomerStatement({ n: index + 11 }),
  toDeliveryStatement({ n: index + 11, customer: index + 11, at, amount: index + 11 }),
]);

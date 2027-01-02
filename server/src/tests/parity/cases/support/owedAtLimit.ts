import { toDeliveryStatement } from "./toDeliveryStatement.ts";

export const OWED_AT_LIMIT = toDeliveryStatement({ n: 1, customer: 1, at: "2026-06-10T01:00:00.000Z", amount: 500 });

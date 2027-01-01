import { sql, type Expression } from "kysely";

export const roundQty = (qty: Expression<number>) => sql<number>`floor((${qty}) * 1000 + 0.5) / 1000`;

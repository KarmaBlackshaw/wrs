import { sql, type Expression } from "kysely";

export const lineTotal = (qty: Expression<number>, unitCost: Expression<number>) => sql<number>`floor(${qty} * ${unitCost} + 0.5)`;

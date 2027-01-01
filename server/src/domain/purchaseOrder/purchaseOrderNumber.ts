import { sql, type Expression } from "kysely";

export const purchaseOrderNumber = (number: Expression<number>) => sql<string>`'PO-' || lpad(${number}::text, 4, '0')`;

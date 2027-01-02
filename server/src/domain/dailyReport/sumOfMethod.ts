import type { TPaymentType } from "@wrs/contract/sale";
import { sql, type Expression } from "kysely";

export type TMethodColumns = { amount: Expression<number>; method: Expression<TPaymentType> };

export const sumOfMethod = ({ amount, method }: TMethodColumns, type: TPaymentType) =>
  sql<number>`coalesce(sum(${amount}) filter (where ${method} = ${type}), 0)`;

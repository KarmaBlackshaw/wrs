import { expressionBuilder, sql } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { sumOfMethod, type TMethodColumns } from "./sumOfMethod.ts";

export const sumsByMethod = (columns: TMethodColumns) => [
  expressionBuilder<TDatabase, never>().fn.countAll<number>().as("count"),
  sumOfMethod(columns, "cash").as("cash"),
  sumOfMethod(columns, "e_wallet").as("eWallet"),
  sql<number>`coalesce(sum(${columns.amount}), 0)`.as("total"),
];

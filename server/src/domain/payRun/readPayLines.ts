import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { selectPayLines } from "./selectPayLines.ts";
import { toPayLine } from "./toPayLine.ts";

export const readPayLines = async (trx: Transaction<TDatabase>, runId: string) => {
  const rows = await selectPayLines(trx)
    .where("l.run_id", "=", runId)
    .orderBy("e.last_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.first_name", (order) => order.collate("und-x-icu"))
    .orderBy("l.employee_id")
    .execute();

  return rows.map(toPayLine);
};

import type { TPayRunDetail } from "@wrs/contract/payroll";
import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { payRunNotFound } from "../../lib/errors/payRunNotFound.ts";
import { readPayLines } from "./readPayLines.ts";
import { selectPayRuns } from "./selectPayRuns.ts";
import { toPayRun } from "./toPayRun.ts";

export const readPayRunDetail = async (trx: Transaction<TDatabase>, id: string): Promise<TPayRunDetail> => {
  const run = await selectPayRuns(trx).where("r.id", "=", id).executeTakeFirst();

  if (!run) {
    throw payRunNotFound();
  }

  const lines = await readPayLines(trx, id);

  return { ...toPayRun(run), lines };
};

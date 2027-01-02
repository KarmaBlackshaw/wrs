import type { TCtx } from "../../lib/context/makeCtx.ts";
import { selectPayRuns } from "./selectPayRuns.ts";
import { toPayRun } from "./toPayRun.ts";

export const listPayRuns = async ({ trx }: TCtx) => {
  const rows = await selectPayRuns(trx).orderBy("r.period_start", "desc").orderBy("r.id").execute();

  return rows.map(toPayRun);
};

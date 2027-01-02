import type { TShortageExcludeBody } from "@wrs/contract/payroll";
import type { Updateable } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { invalidField } from "../../lib/errors/invalidField.ts";
import { lockDraftPayRun } from "./lockDraftPayRun.ts";
import { lockPayRunShortage } from "./lockPayRunShortage.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";
import { recomputePayLine } from "./recomputePayLine.ts";

export type TPayRunShortageArgs = { id: string | null; shortageId: string | null; readBody: () => TShortageExcludeBody };

type TToChanges = (options: { runId: string; reason: string }) => Updateable<TDatabase["shortages"]>;

export const settlePayRunShortage = async (ctx: TCtx, { id, shortageId, readBody, toChanges }: TPayRunShortageArgs & { toChanges: TToChanges }) => {
  const { trx } = ctx;

  if (id == null) {
    throw invalidField("id");
  }

  if (shortageId == null) {
    throw invalidField("shortageId");
  }

  const { reason } = readBody();
  const run = await lockDraftPayRun(trx, id);
  const shortage = await lockPayRunShortage(trx, { runId: run.id, shortageId });

  await trx
    .updateTable("shortages")
    .set(toChanges({ runId: run.id, reason }))
    .where("id", "=", shortage.id)
    .execute();

  await recomputePayLine(ctx, { run, employeeId: shortage.employeeId });

  return readPayRunDetail(trx, run.id);
};

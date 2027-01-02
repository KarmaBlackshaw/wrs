import { randomUUID } from "node:crypto";
import type { TPayRunCreate } from "@wrs/contract/payroll";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { DomainError } from "../../lib/errors/domainError.ts";
import { payRunOverlap } from "../../lib/errors/payRunOverlap.ts";
import { lockPayRunCreation } from "./lockPayRunCreation.ts";
import { readPayRunDetail } from "./readPayRunDetail.ts";
import { recomputePayLines } from "./recomputePayLines.ts";

export const createPayRun = async (ctx: TCtx, { body: { frequency, periodStart, periodEnd } }: { body: TPayRunCreate }) => {
  const { trx, now } = ctx;

  if (periodStart > periodEnd) {
    throw new DomainError({
      statusCode: 422,
      code: "validation",
      message: "The period must start on or before its end.",
      details: { field: "periodEnd" },
    });
  }

  await lockPayRunCreation(trx);

  const overlapping = await trx
    .selectFrom("pay_runs")
    .select("id")
    .where("frequency", "=", frequency)
    .where("period_start", "<=", periodEnd)
    .where("period_end", ">=", periodStart)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();

  if (overlapping) {
    throw payRunOverlap({ message: "This period overlaps another pay run.", runId: overlapping.id });
  }

  const draft = await trx
    .selectFrom("pay_runs")
    .select("id")
    .where("frequency", "=", frequency)
    .where("status", "=", "draft")
    .limit(1)
    .forUpdate()
    .executeTakeFirst();

  if (draft) {
    throw payRunOverlap({ message: "Finalize the open draft run first.", runId: draft.id });
  }

  const id = randomUUID();

  await trx.insertInto("pay_runs").values({ id, created_at: now, frequency, period_start: periodStart, period_end: periodEnd, status: "draft" }).execute();

  await recomputePayLines(ctx, { id, frequency, periodStart, periodEnd });

  return readPayRunDetail(trx, id);
};

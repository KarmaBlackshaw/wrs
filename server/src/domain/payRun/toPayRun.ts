import type { TPayRun } from "@wrs/contract/payroll";
import type { selectPayRuns } from "./selectPayRuns.ts";

type TPayRunRow = Awaited<ReturnType<ReturnType<typeof selectPayRuns>["executeTakeFirstOrThrow"]>>;

export const toPayRun = ({ finalizedAt, createdAt, updatedAt, ...run }: TPayRunRow): TPayRun => ({
  ...run,
  finalizedAt: finalizedAt?.toISOString() ?? null,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});

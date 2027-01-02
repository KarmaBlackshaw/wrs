import type { TReceivable } from "@wrs/contract/receivable";
import type { selectReceivables } from "./selectReceivables.ts";
import { toBuckets } from "./toBuckets.ts";

type TReceivableRow = Awaited<ReturnType<ReturnType<typeof selectReceivables>["executeTakeFirstOrThrow"]>>;

export const toReceivable = ({ current, days7, days15, days30, lastPaymentAt, ...row }: TReceivableRow): TReceivable => ({
  ...row,
  lastPaymentAt: lastPaymentAt?.toISOString() ?? null,
  buckets: toBuckets({ current, days7, days15, days30 }),
});

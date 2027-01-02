import { REPORT_EDGES } from "../../../db/support/reportEdges.ts";
import type { TWrittenCase } from "../../types.ts";
import { CASHIER_ID, RIDER_ID, SECOND_RIDER_ID } from "../support/employeeIds.ts";
import { toInstallmentStatement } from "../support/toInstallmentStatement.ts";
import { toLoanStatement } from "../support/toLoanStatement.ts";
import { toPayRunId } from "../support/toPayRunId.ts";
import { toPayRunStatement } from "../support/toPayRunStatement.ts";
import { toReportCase } from "../support/toReportCase.ts";

const { to, last, after } = REPORT_EDGES;

const EARLIEST = "2026-06-01T04:00:00.000Z";
const EARLIER = "2026-06-02T04:00:00.000Z";
const SHARED = "2026-06-05T04:00:00.000Z";

const PERIOD = { start: "2026-06-01", end: "2026-06-07" };

const toPaid = ({ loan, seq = 1, principalPart, run }: { loan: number; seq?: number; principalPart: number; run?: number }) =>
  toInstallmentStatement({
    loan,
    seq,
    principalPart,
    due: "2026-07-01",
    interestPart: 99,
    isPaid: true,
    payRunId: run === undefined ? undefined : toPayRunId(run),
  });

const ROWS = [
  toPayRunStatement({ ...PERIOD, n: 1, status: "finalized", finalizedAt: last }),
  toPayRunStatement({ ...PERIOD, n: 2, status: "finalized", finalizedAt: after }),
  toPayRunStatement({ ...PERIOD, n: 3 }),
  toLoanStatement({ n: 1, employeeId: RIDER_ID, status: "released", releasedAt: last, principal: 10000 }),
  toPaid({ loan: 1, seq: 1, principalPart: 1000 }),
  toPaid({ loan: 1, seq: 2, principalPart: 200, run: 1 }),
  toPaid({ loan: 1, seq: 3, principalPart: 30, run: 2 }),
  toPaid({ loan: 1, seq: 4, principalPart: 4, run: 3 }),
  toInstallmentStatement({ loan: 1, seq: 5, principalPart: 5000, due: "2026-07-01", interestPart: 99 }),
  toLoanStatement({ n: 2, employeeId: CASHIER_ID, type: "advance", status: "approved", releasedAt: EARLIEST, principal: 500 }),
  toLoanStatement({ n: 3, employeeId: SECOND_RIDER_ID, status: "paid", releasedAt: SHARED, principal: 700 }),
  toPaid({ loan: 3, principalPart: 700, run: 2 }),
  toLoanStatement({ n: 4, employeeId: RIDER_ID, status: "requested", releasedAt: SHARED, principal: 801 }),
  toLoanStatement({ n: 5, employeeId: CASHIER_ID, status: "rejected", releasedAt: EARLIER, principal: 2_147_483_647 }),
  toLoanStatement({ n: 6, status: "released", releasedAt: after }),
  toLoanStatement({ n: 7, status: "paid", releasedAt: EARLIER, principal: 900 }),
  toPaid({ loan: 7, principalPart: 900 }),
  toLoanStatement({ n: 8, status: "released", releasedAt: EARLIER, principal: 100 }),
  toPaid({ loan: 8, principalPart: 150 }),
  toLoanStatement({ n: 9, status: "approved" }),
];

const SLUG = "loan-balances";

export const loanBalancesCases: readonly TWrittenCase[] = [
  toReportCase({ name: "every column", slug: SLUG, query: { from: to, to }, setup: ROWS }),
  toReportCase({ name: "a range without rows", slug: SLUG, query: { from: to, to }, setup: [] }),
];

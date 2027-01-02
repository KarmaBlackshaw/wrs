import { afterAll, beforeAll, expect, test } from "vitest";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { openReports, type TReports } from "../../support/openReports.ts";
import { REPORT_EDGES } from "../../support/reportEdges.ts";
import { toExpectedColumns } from "../../support/toExpectedColumns.ts";
import { toReportId } from "../../support/toReportId.ts";

const { to, noon, last, after } = REPORT_EDGES;

const EARLIEST = "2026-06-01T04:00:00.000Z";
const EARLIER = "2026-06-02T04:00:00.000Z";
const SHARED = "2026-06-05T04:00:00.000Z";

let desk: TReports;

beforeAll(async () => {
  desk = await openReports();
});

afterAll(async () => {
  await desk.db.destroy();
});

test("every loan released by the end of the range shows what was still owed then, newest release first and then by id", async () => {
  const { db, ids } = desk;
  const period = { db, periodStart: "2026-06-01", periodEnd: "2026-06-07" };
  const countedRunId = await insertPayRun({ ...period, status: "finalized", finalizedAt: last });
  const laterRunId = await insertPayRun({ ...period, status: "finalized", finalizedAt: after });
  const draftRunId = await insertPayRun(period);
  const firstId = toReportId(1301);
  const paidId = toReportId(1303);
  const settledId = toReportId(1307);
  const overpaidId = toReportId(1308);

  await insertLoan({ db, id: firstId, employeeId: ids.rico, type: "loan", status: "released", releasedAt: last, principal: 10000 });

  const parts = [
    { principalPart: 1000, paid: true },
    { principalPart: 200, paid: true, payRunId: countedRunId },
    { principalPart: 30, paid: true, payRunId: laterRunId },
    { principalPart: 4, paid: true, payRunId: draftRunId },
    { principalPart: 5000, paid: false },
  ];

  for (const [index, part] of parts.entries()) {
    await insertInstallment({ db, loanId: firstId, seq: index + 1, interestPart: 99, ...part });
  }

  await insertLoan({ db, id: toReportId(1302), employeeId: ids.cora, type: "advance", status: "approved", releasedAt: EARLIEST, principal: 500 });
  await insertLoan({ db, id: paidId, employeeId: ids.ben, type: "loan", status: "paid", releasedAt: SHARED, principal: 700 });
  await insertInstallment({ db, loanId: paidId, seq: 1, principalPart: 700, paid: true, payRunId: laterRunId });
  await insertLoan({ db, id: toReportId(1304), employeeId: ids.rico, type: "loan", status: "requested", releasedAt: SHARED, principal: 801 });
  await insertLoan({ db, id: toReportId(1305), employeeId: ids.cora, type: "loan", status: "rejected", releasedAt: EARLIER, principal: 2_147_483_647 });

  await insertLoan({ db, id: toReportId(1306), employeeId: ids.rico, status: "released", releasedAt: after });
  await insertLoan({ db, id: settledId, employeeId: ids.rico, status: "paid", releasedAt: EARLIER, principal: 900 });
  await insertInstallment({ db, loanId: settledId, seq: 1, principalPart: 900, paid: true });
  await insertLoan({ db, id: overpaidId, employeeId: ids.rico, status: "released", releasedAt: EARLIER, principal: 100 });
  await insertInstallment({ db, loanId: overpaidId, seq: 1, principalPart: 2_000_000_000, paid: true });
  await insertInstallment({ db, loanId: overpaidId, seq: 2, principalPart: 2_000_000_000, paid: true });
  await insertLoan({ db, id: toReportId(1309), employeeId: ids.rico, status: "approved" });

  const report = await desk.read({ slug: "loan-balances", query: { from: to, to } });

  expect(report).toEqual({
    columns: toExpectedColumns([
      ["employee", "Employee", "text"],
      ["type", "Type", "text"],
      ["principal", "Principal", "money"],
      ["status", "Status", "text"],
      ["balance", "Balance", "money"],
    ]),
    rows: [
      { employee: "Rico Santos", type: "Loan", principal: 10000, status: "Released", balance: 8796 },
      { employee: "Rico Santos", type: "Loan", principal: 801, status: "Requested", balance: 801 },
      { employee: "Ben Uy", type: "Loan", principal: 700, status: "Paid", balance: 700 },
      { employee: "Cora Reyes", type: "Loan", principal: 2_147_483_647, status: "Rejected", balance: 2_147_483_647 },
      { employee: "Cora Reyes", type: "Advance", principal: 500, status: "Approved", balance: 500 },
    ],
  });

  const earlyReport = await desk.read({ slug: "loan-balances", query: { from: to, to }, now: noon });

  expect(earlyReport).toEqual(report);
});

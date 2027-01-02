import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { TComputedPayLine } from "../../../../domain/payRun/computePayLine.ts";
import { savePayLine } from "../../../../domain/payRun/savePayLine.ts";
import { addPayEmployee } from "../../support/addPayEmployee.ts";
import { insertPayLine } from "../../support/insertPayLine.ts";
import { insertPayRun } from "../../support/insertPayRun.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { resetPayroll } from "../../support/resetPayroll.ts";

const LINE: TComputedPayLine = {
  daysWorked: 5,
  daysWorkedOverride: 5,
  delivered: 11,
  base: 2500,
  incentive: 300,
  adjustmentsTotal: 40,
  deductions: [],
  creditHeld: 70,
  creditRecovered: 60,
  paidLeaveDays: 1,
  unpaidLeaveDays: 2,
  carriedOver: 80,
  net: 2840,
};

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

beforeAll(async () => {
  seeded = await openSeededDb();
});

beforeEach(async () => {
  await resetPayroll(seeded.db);
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("saving a line again replaces the days changed by hand", async () => {
  const { db } = seeded;
  const employeeId = await addPayEmployee({ db });
  const runId = await insertPayRun({ db, periodStart: "2026-06-01", periodEnd: "2026-06-07" });
  await insertPayLine({ db, runId, employeeId, daysWorkedOverride: 3 });

  await db.transaction().execute((trx) => savePayLine(trx, { runId, employeeId, line: LINE }));

  const stored = await db.selectFrom("pay_lines").select(["days_worked_override as daysWorkedOverride", "net"]).execute();
  expect(stored).toEqual([{ daysWorkedOverride: 5, net: 2840 }]);
});

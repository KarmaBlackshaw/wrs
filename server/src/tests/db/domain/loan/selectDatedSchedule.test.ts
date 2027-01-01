import { afterAll, beforeAll, expect, test } from "vitest";
import { selectDatedSchedule } from "../../../../domain/loan/selectDatedSchedule.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const readSchedule = (loanId: string, startsAt: string) =>
  seeded.db.transaction().execute((trx) => selectDatedSchedule(trx, { loanId, startsAt: new Date(startsAt) }).execute());

beforeAll(async () => {
  seeded = await openSeededDb();
  ownerId = await readEmployeeId({ db: seeded.db, username: "owner" });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test.each([
  { id: 1, startsAt: "2028-01-31T04:00:00Z", termMonths: 3, dues: ["2028-02-29", "2028-03-31", "2028-04-30"] },
  { id: 2, startsAt: "2026-01-31T04:00:00Z", termMonths: 3, dues: ["2026-02-28", "2026-03-31", "2026-04-30"] },
  { id: 3, startsAt: "2026-06-29T15:59:59.999Z", termMonths: 1, dues: ["2026-07-29"] },
  { id: 4, startsAt: "2026-06-29T16:00:00.000Z", termMonths: 1, dues: ["2026-07-30"] },
  { id: 5, startsAt: "2026-11-30T15:59:59.999Z", termMonths: 3, dues: ["2026-12-30", "2027-01-30", "2027-02-28"] },
  { id: 6, startsAt: "2026-03-30T16:00:00.000Z", termMonths: 1, dues: ["2026-04-30"] },
])("a loan of $termMonths months from $startsAt is due on $dues", async ({ id, startsAt, termMonths, dues }) => {
  const loanId = `7a1e0c52-0b0d-4c1e-9d3a-5f00000261${id.toString().padStart(2, "0")}`;
  await insertLoan({ db: seeded.db, id: loanId, employeeId: ownerId, termMonths });

  const rows = await readSchedule(loanId, startsAt);

  expect(rows.map(({ seq, due }) => ({ seq, due }))).toEqual(dues.map((due, index) => ({ seq: index + 1, due })));
});

test("an advance has one payment on the day of release, in Manila", async () => {
  const loanId = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026199";
  await insertLoan({ db: seeded.db, id: loanId, employeeId: ownerId, type: "advance", principal: 1000, ratePct: 0, method: null, termMonths: null });

  const rows = await readSchedule(loanId, "2026-06-29T16:00:00.000Z");

  expect(rows).toEqual([{ loanId, seq: 1, due: "2026-06-30", principalPart: 1000, interestPart: 0, paid: false, payRunId: null }]);
});

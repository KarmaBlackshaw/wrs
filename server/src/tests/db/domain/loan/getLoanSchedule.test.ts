import { afterAll, beforeAll, expect, test } from "vitest";
import { getLoanSchedule } from "../../../../domain/loan/getLoanSchedule.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { insertInstallment } from "../../support/insertInstallment.ts";
import { insertLoan } from "../../support/insertLoan.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";
import { readEmployeeId } from "../../support/readEmployeeId.ts";
import { runHandler } from "../../support/runHandler.ts";

const WASHER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026501";
const OWNERS_LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026502";
const WASHERS_LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026503";
const STORED_LOAN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026504";
const UNKNOWN_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026599";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;
let ownerId: string;

const read = (actorId: string, id: string) =>
  runHandler({ db: seeded.db, actorId, now: new Date("2026-06-15T04:00:00Z"), run: (ctx) => getLoanSchedule(ctx, { id }) });

beforeAll(async () => {
  seeded = await openSeededDb();
  const { db } = seeded;
  ownerId = await readEmployeeId({ db, username: "owner" });
  await insertEmployee({ db, id: WASHER_ID, roleId: BUILTIN_ROLE_IDS.washer });
  await insertLoan({ db, id: OWNERS_LOAN_ID, employeeId: ownerId });
  await insertLoan({ db, id: WASHERS_LOAN_ID, employeeId: WASHER_ID, status: "rejected" });
  await insertLoan({ db, id: STORED_LOAN_ID, employeeId: WASHER_ID, ratePct: 50, status: "released" });
  await insertInstallment({ db, loanId: STORED_LOAN_ID, seq: 2, principalPart: 600, interestPart: 7, due: "2026-09-09" });
  await insertInstallment({ db, loanId: STORED_LOAN_ID, seq: 1, principalPart: 300, interestPart: 11, due: "2026-08-08", paid: true });
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("stored payments are returned in order, not the calculated ones", async () => {
  const rows = await read(ownerId, STORED_LOAN_ID);

  const stored = { loanId: STORED_LOAN_ID, payRunId: null };

  expect(rows).toEqual([
    { ...stored, seq: 1, due: "2026-08-08", principalPart: 300, interestPart: 11, paid: true },
    { ...stored, seq: 2, due: "2026-09-09", principalPart: 600, interestPart: 7, paid: false },
  ]);
});

test("without stored payments the employee sees a preview from today", async () => {
  const rows = await read(WASHER_ID, WASHERS_LOAN_ID);

  const part = { loanId: WASHERS_LOAN_ID, principalPart: 300, interestPart: 18, paid: false, payRunId: null };

  expect(rows).toEqual([
    { ...part, seq: 1, due: "2026-07-15" },
    { ...part, seq: 2, due: "2026-08-15" },
    { ...part, seq: 3, due: "2026-09-15" },
  ]);
});

test("another employee's loan needs payroll.view, and an unknown loan is not found first", async () => {
  await expect(read(WASHER_ID, UNKNOWN_ID)).rejects.toMatchObject({ statusCode: 404, body: { message: "Loan not found." } });

  await expect(read(WASHER_ID, OWNERS_LOAN_ID)).rejects.toMatchObject({
    statusCode: 403,
    body: { code: "auth.role_forbidden", message: "This loan belongs to another employee." },
  });

  await seeded.db.insertInto("employee_permission_overrides").values({ employee_id: WASHER_ID, permission: "payroll.view", effect: "grant" }).execute();

  await expect(read(WASHER_ID, OWNERS_LOAN_ID)).resolves.toHaveLength(3);
});

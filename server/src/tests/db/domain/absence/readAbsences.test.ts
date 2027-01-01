import { afterAll, beforeAll, expect, test } from "vitest";
import { readAbsences } from "../../../../domain/absence/readAbsences.ts";
import { BUILTIN_ROLE_IDS } from "../../support/builtinRoleIds.ts";
import { insertAbsence } from "../../support/insertAbsence.ts";
import { insertEmployee } from "../../support/insertEmployee.ts";
import { openSeededDb } from "../../support/openSeededDb.ts";

const EMPLOYEE_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026901";
const EARLIER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026903";
const LATER_ID = "7a1e0c52-0b0d-4c1e-9d3a-5f0000026902";

let seeded: Awaited<ReturnType<typeof openSeededDb>>;

beforeAll(async () => {
  seeded = await openSeededDb();
});

afterAll(async () => {
  await seeded.db.destroy();
});

test("an employee's absences are listed with the latest first day first", async () => {
  const { db } = seeded;
  await insertEmployee({ db, id: EMPLOYEE_ID, roleId: BUILTIN_ROLE_IDS.rider });
  await insertAbsence({ db, id: EARLIER_ID, employeeId: EMPLOYEE_ID, from: "2026-06-01", to: "2026-06-02" });
  await insertAbsence({ db, id: LATER_ID, employeeId: EMPLOYEE_ID, from: "2026-06-10", to: "2026-06-11" });

  const absences = await db.transaction().execute((trx) => readAbsences(trx, EMPLOYEE_ID));

  expect(absences.map(({ id }) => id)).toEqual([LATER_ID, EARLIER_ID]);
});

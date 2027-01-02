import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { addPayEmployee } from "./addPayEmployee.ts";
import { insertInstallment } from "./insertInstallment.ts";
import { insertLoan } from "./insertLoan.ts";
import { insertShortage } from "./insertShortage.ts";

export const addWorkedPayCase = async (db: Kysely<TDatabase>) => {
  const employeeId = await addPayEmployee({ db, plan: { baseRate: 10_007, deductionCapPct: 37, restWeekday: 0 } });
  const advanceId = randomUUID();
  await insertLoan({ db, id: advanceId, employeeId, type: "advance", method: null, termMonths: null, status: "released" });
  await insertInstallment({ db, loanId: advanceId, seq: 1, principalPart: 1900, due: "2026-06-05" });
  const firstShortageId = await insertShortage({ db, employeeId, cash: 3100, createdAt: "2026-06-02T04:00:00Z" });
  const secondShortageId = await insertShortage({ db, employeeId, cash: 700, createdAt: "2026-06-03T04:00:00Z" });

  return { employeeId, advanceId, firstShortageId, secondShortageId };
};

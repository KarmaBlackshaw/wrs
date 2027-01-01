import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { workingDays } from "../payPlan/workingDays.ts";

export const selectAbsences = (trx: Transaction<TDatabase>) =>
  trx
    .selectFrom("absences as a")
    .innerJoin("employees as e", "e.id", "a.employee_id")
    .innerJoin("employees as c", "c.id", "a.created_by")
    .select((eb) => [
      "a.id",
      "a.employee_id as employeeId",
      "e.first_name as firstName",
      "e.last_name as lastName",
      "a.from",
      "a.to",
      workingDays({ employeeId: eb.ref("a.employee_id"), from: eb.ref("a.from"), to: eb.ref("a.to") }).as("days"),
      "c.first_name as creatorFirstName",
      "c.last_name as creatorLastName",
      "a.created_at as createdAt",
    ]);

import type { Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { workingDays } from "../payPlan/workingDays.ts";

export const readAbsences = async (trx: Transaction<TDatabase>, employeeId: string) => {
  const absences = await trx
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
    ])
    .where("a.employee_id", "=", employeeId)
    .orderBy("a.from", (order) => order.desc())
    .orderBy("a.id", (order) => order.desc())
    .execute();

  return absences.map(({ firstName, lastName, creatorFirstName, creatorLastName, createdAt, ...absence }) => ({
    ...absence,
    employeeName: toFullName({ firstName, lastName }),
    createdByName: toFullName({ firstName: creatorFirstName, lastName: creatorLastName }),
    createdAt: createdAt.toISOString(),
  }));
};

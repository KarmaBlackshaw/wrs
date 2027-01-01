import { sql, type Transaction } from "kysely";
import type { TDatabase } from "../../db/createDb.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { readPermissionHolders } from "../access/readPermissionHolders.ts";
import { planIdOn } from "../payPlan/planIdOn.ts";

export const readCoveringRiders = async (trx: Transaction<TDatabase>, { employeeId, from, to }: { employeeId: string; from: string; to: string }) => {
  const employees = await trx
    .selectFrom("employees as e")
    .leftJoin("pay_plans as p", (join) => join.on((eb) => eb("p.id", "=", planIdOn({ employeeId: eb.ref("e.id"), date: sql.val(from) }))))
    .select(["e.id", "e.first_name as firstName", "e.last_name as lastName"])
    .where("e.active", "=", true)
    .where("e.id", "!=", employeeId)
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom("absences as a").select("a.id").whereRef("a.employee_id", "=", "e.id").where("a.from", "<=", to).where("a.to", ">=", from)))
    )
    .where("p.rest_weekday", "is distinct from", sql<number>`extract(dow from ${from}::date)::smallint`)
    .orderBy("e.last_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.first_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.id")
    .execute();

  const drivers = await readPermissionHolders(trx, "trips.drive");

  return employees.filter(({ id }) => drivers.includes(id)).map((employee) => ({ id: employee.id, name: toFullName(employee) }));
};

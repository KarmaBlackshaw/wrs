import type { TEmployeeOptionsQuery } from "@wrs/contract/employee";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { toFullName } from "../../lib/strings/toFullName.ts";
import { readPermissionHolders } from "../access/readPermissionHolders.ts";

export const listEmployeeOptions = async ({ trx }: TCtx, { query: { permission, scope } }: { query: TEmployeeOptionsQuery }) => {
  const isForTrip = scope === "available_for_trip";
  const required = isForTrip ? "trips.drive" : permission;

  const employees = await trx
    .selectFrom("employees as e")
    .select(["e.id", "e.first_name as firstName", "e.last_name as lastName"])
    .where("e.active", "=", true)
    .$if(isForTrip, (query) =>
      query.where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom("trips as t").select("t.id").whereRef("t.rider_id", "=", "e.id").where("t.status", "in", ["open", "returning"])))
      )
    )
    .orderBy("e.last_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.first_name", (order) => order.collate("und-x-icu"))
    .orderBy("e.id")
    .execute();

  const holders = required ? await readPermissionHolders(trx, required) : undefined;
  const options = holders ? employees.filter(({ id }) => holders.includes(id)) : employees;

  return options.map((employee) => ({ id: employee.id, name: toFullName(employee) }));
};

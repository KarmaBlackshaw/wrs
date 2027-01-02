import { randomUUID } from "node:crypto";
import type { Kysely } from "kysely";
import type { TDatabase } from "../../../db/createDb.ts";
import { BUILTIN_ROLE_IDS } from "./builtinRoleIds.ts";
import { insertEmployee } from "./insertEmployee.ts";
import { insertPayPlan, type TInsertPayPlanOptions } from "./insertPayPlan.ts";

type TAddPayEmployeeOptions = {
  db: Kysely<TDatabase>;
  id?: string;
  role?: keyof typeof BUILTIN_ROLE_IDS;
  firstName?: string;
  lastName?: string;
  hireDate?: string;
  plan?: Omit<TInsertPayPlanOptions, "db" | "employeeId">;
};

export const addPayEmployee = async ({ db, id = randomUUID(), role = "cashier", firstName, lastName, hireDate, plan }: TAddPayEmployeeOptions) => {
  await insertEmployee({ db, id, roleId: BUILTIN_ROLE_IDS[role], firstName, lastName });

  if (hireDate !== undefined) {
    await db.updateTable("employees").set({ hire_date: hireDate }).where("id", "=", id).execute();
  }

  await insertPayPlan({ db, employeeId: id, ...plan });

  return id;
};

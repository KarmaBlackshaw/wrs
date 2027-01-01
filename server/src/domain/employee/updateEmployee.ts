import type { TEmployeeUpdate } from "@wrs/contract/employee";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { assertAdminRemains } from "../access/assertAdminRemains.ts";
import { lockAdminGuard } from "../access/lockAdminGuard.ts";
import { endSessions } from "../auth/endSessions.ts";
import { lockEmployee } from "./lockEmployee.ts";
import { readEmployee } from "./readEmployee.ts";

export const updateEmployee = async ({ trx }: TCtx, { id, body }: { id: string | null; body: TEmployeeUpdate }) => {
  const { firstName, lastName, phone, active, hireDate } = body;

  await lockAdminGuard(trx);

  const employeeId = await lockEmployee(trx, id);

  await trx
    .updateTable("employees")
    .set((eb) => ({
      first_name: firstName ?? eb.ref("first_name"),
      last_name: lastName ?? eb.ref("last_name"),
      phone: phone === undefined ? eb.ref("phone") : phone || null,
      active: active ?? eb.ref("active"),
      hire_date: hireDate ?? eb.ref("hire_date"),
    }))
    .where("id", "=", employeeId)
    .execute();

  if (active === false) {
    await assertAdminRemains(trx);
    await endSessions(trx, employeeId);
  }

  return readEmployee(trx, employeeId);
};

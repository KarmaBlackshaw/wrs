import type { TEmployeePasswordBody } from "@wrs/contract/employee";
import type { TCtx } from "../../lib/context/makeCtx.ts";
import { setPassword } from "../auth/setPassword.ts";

export const setEmployeePassword = async ({ trx }: TCtx, { id, body: { password } }: { id: string | null; body: TEmployeePasswordBody }) => {
  await setPassword(trx, { employeeId: id, password });

  return null;
};

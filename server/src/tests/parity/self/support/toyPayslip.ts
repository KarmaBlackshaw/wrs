import { z } from "zod";
import { DomainError } from "../../../../lib/errors/domainError.ts";
import { EMPLOYEE_ID_PREFIX, OWNER_ID } from "../../constants/employees.ts";
import type { TFunctionCases, TParityHandler, TWrittenCase } from "../../types.ts";
import { requirePermission } from "./requirePermission.ts";

const access = { actorId: OWNER_ID, workspace: "owner", now: "2026-06-01T02:00:00.000Z" };

const toyPayslipArgs = z.object({ id: z.uuid().nullable() });

export const ANOTHER_EMPLOYEE: TWrittenCase = { ...access, name: "another employee", args: { id: `${EMPLOYEE_ID_PREFIX}2` } };

export const toyPayslipCases: TFunctionCases = {
  args: toyPayslipArgs,
  result: z.null(),
  cases: [1, 2, 3, 4, 5].map((day) => ({ ...access, name: `own payslip ${day}`, args: { id: OWNER_ID }, now: `2026-06-0${day}T02:00:00.000Z` })),
  races: [],
};

export const toPayslipHandler = (permission: string): TParityHandler => ({
  kind: "read",
  run: async (call) => {
    await requirePermission(call, "sales.view");
    const { success, data } = toyPayslipArgs.safeParse(call.args);

    if (!success) {
      throw new DomainError({ statusCode: 400, code: "validation", message: "The request is invalid." });
    }

    if (data.id != null && data.id !== call.actorId) {
      await requirePermission(call, permission);
    }
  },
});

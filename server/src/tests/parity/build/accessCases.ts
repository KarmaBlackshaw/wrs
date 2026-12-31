import type { TParityCase } from "../types.ts";
import { EMPLOYEE_ID_PREFIX, OWNER_ID } from "../constants/employees.ts";
import { toActiveStatement } from "./toActiveStatement.ts";
import { toDerivedCase } from "./toDerivedCase.ts";

const WASHER_ID = `${EMPLOYEE_ID_PREFIX}5`;

const ROLE_ACTORS = [
  { role: "owner", actorId: OWNER_ID, workspace: "owner" },
  { role: "cashier", actorId: `${EMPLOYEE_ID_PREFIX}2`, workspace: "cashier" },
  { role: "rider", actorId: `${EMPLOYEE_ID_PREFIX}3`, workspace: "rider" },
  { role: "washer", actorId: WASHER_ID, workspace: "staff" },
  { role: "helper", actorId: `${EMPLOYEE_ID_PREFIX}6`, workspace: "staff" },
];

export const accessCases = (base: TParityCase): TParityCase[] => {
  const toCase = (name: string, changes: Partial<Pick<TParityCase, "actorId" | "workspace" | "setup">>) =>
    toDerivedCase(base, { ...changes, name: `access: ${name}`, source: "access" });

  return [
    toCase("anonymous", { actorId: undefined, workspace: undefined }),
    toCase("inactive", { setup: base.actorId ? [toActiveStatement({ actorId: base.actorId, isActive: false })] : [] }),
    toCase("washer in owner", { actorId: WASHER_ID, workspace: "owner" }),
    toCase("no workspace", { workspace: undefined }),
    ...ROLE_ACTORS.map(({ role, actorId, workspace }) => toCase(role, { actorId, workspace, setup: [toActiveStatement({ actorId, isActive: true })] })),
  ];
};

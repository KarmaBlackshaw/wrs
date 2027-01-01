import type { TWrittenCase } from "../../types.ts";
import { OWNER_ID } from "../../constants/employees.ts";
import { CASHIER_ID, MULTI_ID, RIDER_ID } from "./employeeIds.ts";
import { toOverrideStatements } from "./toOverrideStatements.ts";

type TActorOptions = { actor: { actorId: string; workspace: string }; setup?: readonly string[] };

type TMemberAccessOptions = { permission: string; call: (name: string, options: TActorOptions) => TWrittenCase };

export const toMemberAccessCases = ({ permission, call }: TMemberAccessOptions) => {
  const toGrant = (employeeId: string) => toOverrideStatements({ employeeId, effect: "grant", codes: [permission] });

  return [
    call("the owner from the cashier workspace", { actor: { actorId: OWNER_ID, workspace: "cashier" } }),
    call("a cashier with the permission from the cashier workspace", {
      actor: { actorId: CASHIER_ID, workspace: "cashier" },
      setup: toGrant(CASHIER_ID),
    }),
    call("a rider with the permission from the rider workspace", { actor: { actorId: RIDER_ID, workspace: "rider" }, setup: toGrant(RIDER_ID) }),
    call("an employee with two workspaces and the permission", { actor: { actorId: MULTI_ID, workspace: "rider" }, setup: toGrant(MULTI_ID) }),
    call("a cashier without the permission in the owner workspace", { actor: { actorId: CASHIER_ID, workspace: "owner" } }),
  ];
};

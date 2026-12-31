import { OWNER_ID } from "../constants/employees.ts";
import type { TParityCase, TPermission, TPermissionChange } from "../types.ts";
import { toActiveStatement } from "./toActiveStatement.ts";
import { toDerivedCase } from "./toDerivedCase.ts";
import { toPermissionStatements } from "./toPermissionStatements.ts";

type TPermissionCasesOptions = { origin: TParityCase; isBase: boolean; permissions: readonly TPermission[] };

export const permissionCases = ({ origin, isBase, permissions }: TPermissionCasesOptions): TParityCase[] => {
  const { actorId = OWNER_ID, workspace: originWorkspace } = origin;

  // The old SQL drops the staff workspace of an employee who can also work as a cashier.
  const widestWorkspace = originWorkspace === "staff" ? "cashier" : originWorkspace;

  const toCase = ({ code, kept, workspace }: Pick<TPermissionChange, "code" | "kept"> & { workspace: string | undefined }) =>
    toDerivedCase(origin, {
      name: `access: ${kept} ${code}${isBase ? "" : `, from ${origin.name}`}`,
      source: "access",
      actorId,
      workspace,
      setup: [toActiveStatement({ actorId, isActive: true }), ...toPermissionStatements({ actorId, code, kept })],
      permission: { code, kept, origin: origin.name },
    });

  return permissions.flatMap(({ code, workspace }) => [
    toCase({ code, kept: "all but", workspace: widestWorkspace }),
    toCase({ code, kept: "only", workspace }),
  ]);
};

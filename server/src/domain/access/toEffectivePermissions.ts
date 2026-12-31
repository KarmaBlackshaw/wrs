import type { TPermission } from "@wrs/contract/permission";

export type TPermissionRow = { code: TPermission; implies: TPermission | null; isFromRole: boolean; effect: "grant" | "remove" | null };

export const toEffectivePermissions = (rows: readonly TPermissionRow[]) => {
  const held = new Set(rows.filter(({ isFromRole, effect }) => isFromRole || effect === "grant").map(({ code }) => code));

  for (const code of held) {
    const implied = rows.find((row) => row.code === code)?.implies;

    if (implied) {
      held.add(implied);
    }
  }

  const removed = new Set(rows.filter(({ effect }) => effect === "remove").map(({ code }) => code));

  for (const code of removed) {
    for (const row of rows.filter(({ implies }) => implies === code)) {
      removed.add(row.code);
    }
  }

  return rows.filter(({ code }) => held.has(code) && !removed.has(code)).map(({ code }) => code);
};

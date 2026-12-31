import type { TPermission } from "@wrs/contract/permission";
import { describe, expect, test } from "vitest";
import { toEffectivePermissions } from "../../../../domain/access/toEffectivePermissions.ts";

type TRowsOptions = { role?: readonly TPermission[]; grant?: readonly TPermission[]; remove?: readonly TPermission[] };
type TExample = TRowsOptions & { title: string; expected: TPermission[] };

const PERMISSIONS: { code: TPermission; implies: TPermission | null }[] = [
  { code: "trips.view", implies: null },
  { code: "trips.manage", implies: "trips.view" },
  { code: "staff.view", implies: null },
  { code: "staff.manage", implies: "staff.view" },
  { code: "staff.roles", implies: "staff.view" },
  { code: "staff.settings", implies: "staff.manage" },
  { code: "sales.view", implies: null },
];

const toEffect = (code: TPermission, { grant = [], remove = [] }: TRowsOptions): "grant" | "remove" | null => {
  if (grant.includes(code)) {
    return "grant";
  }

  return remove.includes(code) ? "remove" : null;
};

const toRows = (options: TRowsOptions) =>
  PERMISSIONS.map((permission) => ({
    ...permission,
    isFromRole: options.role?.includes(permission.code) ?? false,
    effect: toEffect(permission.code, options),
  }));

const EXAMPLES: TExample[] = [
  { title: "role permissions and grants in the order of the rows", role: ["sales.view"], grant: ["trips.view"], expected: ["trips.view", "sales.view"] },
  { title: "a role without its removed permission", role: ["sales.view", "trips.view"], remove: ["sales.view"], expected: ["trips.view"] },
  { title: "what a grant implies", grant: ["trips.manage"], expected: ["trips.view", "trips.manage"] },
  { title: "what is implied through two steps", role: ["staff.settings"], expected: ["staff.view", "staff.manage", "staff.settings"] },
  { title: "no permission that implies a removed one", role: ["staff.manage", "staff.roles", "trips.view"], remove: ["staff.view"], expected: ["trips.view"] },
  { title: "nothing above a removed one through two steps", role: ["staff.settings"], remove: ["staff.view"], expected: [] },
  { title: "what a removed permission implied", role: ["trips.manage"], remove: ["trips.manage"], expected: ["trips.view"] },
  { title: "nothing when nothing is given", expected: [] },
];

describe("toEffectivePermissions", () => {
  test.each(EXAMPLES)("holds $title", ({ expected, ...options }) => {
    expect(toEffectivePermissions(toRows(options))).toStrictEqual(expected);
  });
});

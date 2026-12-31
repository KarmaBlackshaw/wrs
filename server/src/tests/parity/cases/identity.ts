import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { EMPLOYEE_ID_PREFIX, OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction } from "../types.ts";

const CASHIER_ID = `${EMPLOYEE_ID_PREFIX}2`;
const RIDER_ID = `${EMPLOYEE_ID_PREFIX}3`;
const WASHER_ID = `${EMPLOYEE_ID_PREFIX}5`;
const MULTI_ID = `${EMPLOYEE_ID_PREFIX}7`;
const UNKNOWN_ID = `${EMPLOYEE_ID_PREFIX}9`;

const CASHIER_PERMISSIONS = ["sales.counter", "trips.dispatch", "inventory.stock", "expenses.record", "receivables.collect"];

const toOverrides = (actorId: string, effect: "grant" | "remove", codes: readonly string[]) =>
  codes.map(
    (code) => `insert into public.employee_permission_overrides (employee_id, permission, effect) values ('${actorId}', '${code}', '${effect}')
      on conflict (employee_id, permission) do update set effect = excluded.effect`
  );

const CHAINED_SETTINGS = "update public.permissions set implies = 'staff.manage' where code = 'staff.settings'";

export const identityCases: TCasesByFunction = {
  get_me: {
    ...rpcContract.get_me,
    races: [],
    cases: [
      { name: "role only", args: {}, actorId: WASHER_ID },
      { name: "a role of its own name", args: {}, actorId: RIDER_ID, setup: ["update public.roles set name = 'Driver' where builtin_key = 'rider'"] },
      { name: "every role and grant", args: {}, actorId: OWNER_ID },
      { name: "grants and role together", args: {}, actorId: MULTI_ID },
      { name: "workspace header is ignored", args: {}, actorId: WASHER_ID, workspace: "owner" },
      { name: "grant that implies another", args: {}, actorId: CASHIER_ID, setup: toOverrides(CASHIER_ID, "grant", ["trips.manage"]) },
      { name: "removed view takes its manage permissions", args: {}, actorId: OWNER_ID, setup: toOverrides(OWNER_ID, "remove", ["staff.view"]) },
      { name: "removed manage keeps the view", args: {}, actorId: OWNER_ID, setup: toOverrides(OWNER_ID, "remove", ["sales.manage"]) },
      {
        name: "grant under a removed parent",
        args: {},
        actorId: CASHIER_ID,
        setup: [...toOverrides(CASHIER_ID, "grant", ["staff.roles"]), ...toOverrides(CASHIER_ID, "remove", ["staff.view"])],
      },
      { name: "implied through two steps", args: {}, actorId: CASHIER_ID, setup: [CHAINED_SETTINGS, ...toOverrides(CASHIER_ID, "grant", ["staff.settings"])] },
      { name: "removed through two steps", args: {}, actorId: OWNER_ID, setup: [CHAINED_SETTINGS, ...toOverrides(OWNER_ID, "remove", ["staff.view"])] },
      { name: "permissions follow sort_order", args: {}, actorId: OWNER_ID, setup: ["update public.permissions set sort_order = 100 - sort_order"] },
      { name: "staff workspace hidden by a cashier permission", args: {}, actorId: WASHER_ID, setup: toOverrides(WASHER_ID, "grant", ["sales.counter"]) },
      { name: "staff workspace without a cashier permission", args: {}, actorId: CASHIER_ID, setup: toOverrides(CASHIER_ID, "remove", CASHIER_PERMISSIONS) },
      { name: "all four workspaces in order", args: {}, actorId: OWNER_ID, setup: toOverrides(OWNER_ID, "remove", CASHIER_PERMISSIONS) },
      { name: "no permissions left", args: {}, actorId: WASHER_ID, setup: toOverrides(WASHER_ID, "remove", ["inventory.logs"]) },
      { name: "no phone", args: {}, actorId: WASHER_ID, setup: [`update public.employees set phone = null where id = '${WASHER_ID}'`] },
      { name: "inactive employee", args: {}, actorId: WASHER_ID, setup: [toActiveStatement({ actorId: WASHER_ID, isActive: false })] },
      { name: "unknown employee", args: {}, actorId: UNKNOWN_ID },
    ],
  },
  get_offline_functions: {
    ...rpcContract.get_offline_functions,
    races: [],
    cases: [
      { name: "owner", args: {}, actorId: OWNER_ID, workspace: "owner" },
      { name: "cashier", args: {}, actorId: CASHIER_ID, workspace: "cashier" },
      { name: "rider", args: {}, actorId: RIDER_ID, workspace: "rider" },
      { name: "staff", args: {}, actorId: WASHER_ID, workspace: "staff" },
      { name: "two workspaces, as cashier", args: {}, actorId: MULTI_ID, workspace: "cashier" },
      { name: "two workspaces, as rider", args: {}, actorId: MULTI_ID, workspace: "rider" },
      { name: "staff hidden by cashier", args: {}, actorId: CASHIER_ID, workspace: "staff" },
      { name: "removed workspace", args: {}, actorId: RIDER_ID, workspace: "rider", setup: toOverrides(RIDER_ID, "remove", ["trips.drive"]) },
      { name: "unknown workspace", args: {}, actorId: OWNER_ID, workspace: "boss" },
      {
        name: "inactive employee",
        args: {},
        actorId: WASHER_ID,
        workspace: "staff",
        setup: [toActiveStatement({ actorId: WASHER_ID, isActive: false })],
      },
      { name: "unknown employee", args: {}, actorId: UNKNOWN_ID, workspace: "owner" },
    ],
  },
};

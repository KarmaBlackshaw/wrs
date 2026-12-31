import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { ASSIGN_BEFORE_DELETE_RACE } from "./support/assignBeforeDeleteRace.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, WASHER_ID } from "./support/employeeIds.ts";
import { FIRST_ADMIN_SETUP } from "./support/firstAdminSetup.ts";
import { INACTIVE_ADMIN_SETUP } from "./support/inactiveAdminSetup.ts";
import {
  CUSTOM_ROLE_ID,
  FIRST_ADMIN_ROLE_ID,
  HELPER_ROLE_ID,
  OTHER_ROLE_ID,
  OWNER_ROLE_ID,
  SECOND_ADMIN_ROLE_ID,
  SYMBOL_ROLE_ID,
  UNKNOWN_ROLE_ID,
  WASHER_ROLE_ID,
} from "./support/roleIds.ts";
import { toAccessCall } from "./support/toAccessCall.ts";
import { toAssignStatement } from "./support/toAssignStatement.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toRoleDeleteCall } from "./support/toRoleDeleteCall.ts";
import { toRoleStatements } from "./support/toRoleStatements.ts";
import { toRoleUpdateCall } from "./support/toRoleUpdateCall.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { TWO_ADMIN_SETUP } from "./support/twoAdminSetup.ts";

const SEARCH_ROLES = [
  ...toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Niño" }),
  ...toRoleStatements({ id: OTHER_ROLE_ID, name: "nino helper" }),
  ...toRoleStatements({ id: FIRST_ADMIN_ROLE_ID, name: "50% share" }),
  ...toRoleStatements({ id: SECOND_ADMIN_ROLE_ID, name: "night_shift" }),
  ...toRoleStatements({ id: SYMBOL_ROLE_ID, name: "in\\out" }),
];

const RENAMED_BUILTINS = [
  "update public.roles set name = 'Zed' where builtin_key = 'owner'",
  "update public.roles set name = 'Yak' where builtin_key = 'cashier'",
  "update public.roles set name = 'Abe' where builtin_key = 'helper'",
];

// "Banana" gets the lower id, so an order by id would put it first.
const MIXED_CASE_ROLES = [...toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Banana" }), ...toRoleStatements({ id: OTHER_ROLE_ID, name: "apple" })];

const UNSORTED_CODE_ROLES = [
  ...toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Analyst", codes: ["staff.settings", "reports.view", "sales.view"] }),
  ...toRoleStatements({ id: OTHER_ROLE_ID, name: "Buyer", codes: ["payroll.view", "inventory.logs", "expenses.record"] }),
];

const DRIVER_ROLE = toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Driver", codes: ["inventory.logs"] });

const USED_DRIVER_ROLE = [...DRIVER_ROLE, toAssignStatement({ employeeId: WASHER_ID, roleId: CUSTOM_ROLE_ID })];

const INACTIVE_WASHER = toActiveStatement({ actorId: WASHER_ID, isActive: false });

const toQueryCase = (name: string, query: TJson, setup?: readonly string[]) => ({ name, args: { query }, setup, ...AS_OWNER });

const toIdCase = (name: string, id: string | null, setup?: readonly string[]) => ({ name, args: { id }, setup, ...AS_OWNER });

const toCreateCase = (name: string, body: TJson, setup?: readonly string[]) => ({ name, args: { body }, setup, ...AS_OWNER });

const toNameCase = (name: string, roleName: TJson, setup?: readonly string[]) => toCreateCase(name, { name: roleName, permissions: ["inventory.logs"] }, setup);

const toUpdateCase = (name: string, id: string | null, body: TJson, setup: readonly string[] = USED_DRIVER_ROLE) => ({
  name,
  args: { id, body },
  setup,
  ...AS_OWNER,
});

export const roleCases: TCasesByFunction = {
  list_roles: {
    ...rpcContract.list_roles,
    races: [],
    cases: [
      ...toPageQueryCases({ numberSearch: 5 }),
      ...toSearchCases({ setup: SEARCH_ROLES }),
      toQueryCase("built-in roles stay first in their own order when renamed", {}, [...RENAMED_BUILTINS, ...MIXED_CASE_ROLES]),
      toQueryCase("apple comes before Banana", {}, MIXED_CASE_ROLES),
      toQueryCase("last page holds only the last custom role", { pageSize: 3, page: 3 }, MIXED_CASE_ROLES),
      toQueryCase("search leaves out the other roles", { q: "an" }, MIXED_CASE_ROLES),
      toQueryCase("employee count includes an inactive employee", {}, [INACTIVE_WASHER]),
      toQueryCase("codes follow sort_order for two roles on one page", {}, UNSORTED_CODE_ROLES),
      toQueryCase("search does not read the built-in key", { q: "owner" }, RENAMED_BUILTINS),
    ],
  },
  list_role_options: {
    ...rpcContract.list_role_options,
    races: [],
    cases: [
      { name: "built-in roles only", args: {}, ...AS_OWNER },
      { name: "built-in roles stay first in their own order when renamed", args: {}, ...AS_OWNER, setup: RENAMED_BUILTINS },
      { name: "apple comes before Banana", args: {}, ...AS_OWNER, setup: MIXED_CASE_ROLES },
      {
        name: "a custom role that sorts before every built-in name comes last",
        args: {},
        ...AS_OWNER,
        setup: toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Aide" }),
      },
      { name: "two custom roles with permissions and an employee", args: {}, ...AS_OWNER, setup: [...UNSORTED_CODE_ROLES, INACTIVE_WASHER] },
      { name: "custom role that manages staff, as its holder", args: {}, ...AS_OWNER, setup: FIRST_ADMIN_SETUP },
    ],
  },
  get_role: {
    ...rpcContract.get_role,
    races: [],
    cases: [
      toIdCase("built-in role", OWNER_ROLE_ID),
      toIdCase("renamed built-in role", HELPER_ROLE_ID, RENAMED_BUILTINS),
      toIdCase("custom role with codes in sort_order and an inactive employee", CUSTOM_ROLE_ID, [
        ...UNSORTED_CODE_ROLES,
        toAssignStatement({ employeeId: WASHER_ID, roleId: CUSTOM_ROLE_ID }),
        INACTIVE_WASHER,
      ]),
      toIdCase("role with no permissions", CUSTOM_ROLE_ID, toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Trainee" })),
      toIdCase("unknown role", UNKNOWN_ROLE_ID),
      toIdCase("null id", null),
    ],
  },
  create_role: {
    ...rpcContract.create_role,
    cases: [
      toNameCase("name is trimmed", "  Driver  "),
      toNameCase("name is trimmed of a no-break space", "\u00a0Driver\u00a0"),
      toCreateCase("permissions bring the ones they include", { name: "Lead", permissions: ["sales.manage", "staff.roles"] }),
      toCreateCase("duplicate codes", { name: "Lead", permissions: ["reports.view", "reports.view"] }),
      toCreateCase("no permissions", { name: "Trainee", permissions: [] }),
      toNameCase("name of 60 emoji", "😀".repeat(60)),
      toNameCase("name of 61 emoji is refused", "😀".repeat(61)),
      toNameCase("name of a built-in role in another case", "OWNER"),
      toNameCase("name of a custom role in another case", "dRIVER", DRIVER_ROLE),
      toNameCase("empty name", ""),
      toNameCase("name of spaces only", "   "),
      toNameCase("name that is not a text", 5),
      toNameCase("null name", null),
      toCreateCase("missing name", { permissions: [] }),
      toCreateCase("missing permissions", { name: "Lead" }),
      toCreateCase("permissions that are not a list", { name: "Lead", permissions: "reports.view" }),
      toCreateCase("permission that is not a text", { name: "Lead", permissions: [5] }),
      toCreateCase("unknown permission", { name: "Lead", permissions: ["sales.fly"] }),
      toCreateCase("bad name is named before bad permissions", { name: "", permissions: "none" }),
      toCreateCase("body that is not an object", "Lead"),
      toCreateCase("null body", null),
    ],
    races: [
      {
        name: "two roles with the same name are created",
        first: { fn: "create_role", args: { body: { name: "Same", permissions: ["inventory.logs"] } }, ...AS_OWNER },
        second: { fn: "create_role", args: { body: { name: "same", permissions: ["inventory.logs"] } }, ...AS_OWNER },
      },
    ],
  },
  update_role: {
    ...rpcContract.update_role,
    cases: [
      toUpdateCase("name only", CUSTOM_ROLE_ID, { name: "  Courier  " }),
      toUpdateCase("permissions only", CUSTOM_ROLE_ID, { permissions: ["reports.view"] }),
      toUpdateCase("permissions bring the ones they include", CUSTOM_ROLE_ID, { permissions: ["sales.manage"] }),
      toUpdateCase("name and permissions", CUSTOM_ROLE_ID, { name: "Courier", permissions: ["trips.drive"] }),
      toUpdateCase("empty body", CUSTOM_ROLE_ID, {}),
      toUpdateCase("same name", CUSTOM_ROLE_ID, { name: "Driver" }),
      toUpdateCase("own name in another case", CUSTOM_ROLE_ID, { name: "DRIVER" }),
      toUpdateCase("empty permissions", CUSTOM_ROLE_ID, { permissions: [] }),
      toUpdateCase("null name", CUSTOM_ROLE_ID, { name: null }),
      toUpdateCase("null permissions", CUSTOM_ROLE_ID, { permissions: null }),
      toUpdateCase("name of 61 characters", CUSTOM_ROLE_ID, { name: "a".repeat(61) }),
      toUpdateCase("unknown permission", CUSTOM_ROLE_ID, { permissions: ["sales.fly"] }),
      toUpdateCase("body that is not an object", CUSTOM_ROLE_ID, "Courier"),
      toUpdateCase("unknown role", UNKNOWN_ROLE_ID, { name: "Courier" }),
      toUpdateCase("null id", null, { name: "Courier" }),
      toUpdateCase("built-in role", WASHER_ROLE_ID, { name: "Courier" }),
      toUpdateCase("name of another role", CUSTOM_ROLE_ID, { name: "washer", permissions: [] }),
      toUpdateCase("unknown id with a bad body is not found", UNKNOWN_ROLE_ID, { name: 5 }),
      toUpdateCase("built-in role with a bad body is refused as built-in", OWNER_ROLE_ID, { name: 5 }),
      toUpdateCase("another admin remains", FIRST_ADMIN_ROLE_ID, { permissions: ["staff.view"] }, TWO_ADMIN_SETUP),
      toUpdateCase("last admin loses the code itself", FIRST_ADMIN_ROLE_ID, { name: "Viewers", permissions: ["staff.view"] }, FIRST_ADMIN_SETUP),
      toUpdateCase("an admin without staff.view does not count", FIRST_ADMIN_ROLE_ID, { permissions: ["staff.view"] }, [
        ...TWO_ADMIN_SETUP,
        ...toOverrideStatements({ employeeId: MULTI_ID, effect: "remove", codes: ["staff.view"] }),
      ]),
      toUpdateCase("an inactive admin does not count", FIRST_ADMIN_ROLE_ID, { permissions: ["staff.view"] }, [...FIRST_ADMIN_SETUP, ...INACTIVE_ADMIN_SETUP]),
    ],
    races: [
      {
        name: "an admin role loses staff.roles while its holder moves the other admin",
        setup: TWO_ADMIN_SETUP,
        first: toRoleUpdateCall({ actorId: OWNER_ID, roleId: SECOND_ADMIN_ROLE_ID, body: { permissions: ["staff.view"] } }),
        second: toAccessCall({ actorId: MULTI_ID, employeeId: OWNER_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
      },
      {
        name: "two admins take staff.roles from each other",
        setup: TWO_ADMIN_SETUP,
        first: toRoleUpdateCall({ actorId: OWNER_ID, roleId: SECOND_ADMIN_ROLE_ID, body: { permissions: ["staff.view"] } }),
        second: toRoleUpdateCall({ actorId: MULTI_ID, roleId: FIRST_ADMIN_ROLE_ID, body: { permissions: ["staff.view"] } }),
      },
      {
        name: "the role is deleted before it is renamed",
        setup: DRIVER_ROLE,
        first: toRoleDeleteCall(CUSTOM_ROLE_ID),
        second: toRoleUpdateCall({ actorId: OWNER_ID, roleId: CUSTOM_ROLE_ID, body: { name: "Courier" } }),
      },
      {
        name: "two roles are renamed to the same name",
        setup: MIXED_CASE_ROLES,
        first: toRoleUpdateCall({ actorId: OWNER_ID, roleId: CUSTOM_ROLE_ID, body: { name: "Same" } }),
        second: toRoleUpdateCall({ actorId: OWNER_ID, roleId: OTHER_ROLE_ID, body: { name: "SAME" } }),
      },
    ],
  },
  delete_role: {
    ...rpcContract.delete_role,
    cases: [
      toIdCase("unused role with permissions", CUSTOM_ROLE_ID, DRIVER_ROLE),
      toIdCase("unused role without permissions", CUSTOM_ROLE_ID, toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Trainee" })),
      toIdCase("in use by an inactive employee only", CUSTOM_ROLE_ID, [...USED_DRIVER_ROLE, INACTIVE_WASHER]),
      toIdCase("in use by two employees", CUSTOM_ROLE_ID, [...USED_DRIVER_ROLE, toAssignStatement({ employeeId: CASHIER_ID, roleId: CUSTOM_ROLE_ID })]),
      toIdCase("built-in role that nobody has", HELPER_ROLE_ID, [toAssignStatement({ employeeId: HELPER_ID, roleId: WASHER_ROLE_ID })]),
      toIdCase("built-in role in use is refused as built-in", WASHER_ROLE_ID),
      toIdCase("unknown role", UNKNOWN_ROLE_ID),
      toIdCase("null id", null),
    ],
    races: [
      ASSIGN_BEFORE_DELETE_RACE,
      {
        name: "the role is deleted before it is assigned",
        setup: DRIVER_ROLE,
        first: toRoleDeleteCall(CUSTOM_ROLE_ID),
        second: toAccessCall({ actorId: OWNER_ID, employeeId: WASHER_ID, roleId: CUSTOM_ROLE_ID, permissions: ["inventory.logs"] }),
      },
      {
        name: "the role is renamed before it is deleted",
        setup: DRIVER_ROLE,
        first: toRoleUpdateCall({ actorId: OWNER_ID, roleId: CUSTOM_ROLE_ID, body: { name: "Courier" } }),
        second: toRoleDeleteCall(CUSTOM_ROLE_ID),
      },
    ],
  },
};

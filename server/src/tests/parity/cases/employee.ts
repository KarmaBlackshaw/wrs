import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject } from "../types.ts";
import { AS_OWNER } from "./support/asOwner.ts";
import { ASSIGN_BEFORE_DELETE_RACE } from "./support/assignBeforeDeleteRace.ts";
import { CASHIER_ID, HELPER_ID, MULTI_ID, RIDER_ID, SECOND_RIDER_ID, UNKNOWN_ID, WASHER_ID } from "./support/employeeIds.ts";
import { FIRST_ADMIN_SETUP } from "./support/firstAdminSetup.ts";
import { INACTIVE_ADMIN_SETUP } from "./support/inactiveAdminSetup.ts";
import {
  CASHIER_ROLE_ID,
  CUSTOM_ROLE_ID,
  FIRST_ADMIN_ROLE_ID,
  HELPER_ROLE_ID,
  OWNER_ROLE_ID,
  RIDER_ROLE_ID,
  UNKNOWN_ROLE_ID,
  WASHER_ROLE_ID,
} from "./support/roleIds.ts";
import { SETUP_TIME } from "./support/setupTime.ts";
import { toAccessCall } from "./support/toAccessCall.ts";
import { toAssignStatement } from "./support/toAssignStatement.ts";
import { toOverrideStatements } from "./support/toOverrideStatements.ts";
import { toPageQueryCases } from "./support/toPageQueryCases.ts";
import { toRoleStatements } from "./support/toRoleStatements.ts";
import { toRoleUpdateCall } from "./support/toRoleUpdateCall.ts";
import { toSearchCases } from "./support/toSearchCases.ts";
import { TWO_ADMIN_SETUP } from "./support/twoAdminSetup.ts";

const CASHIER_CODES = ["sales.counter", "trips.dispatch", "inventory.stock", "inventory.logs", "expenses.record", "receivables.collect"];

const toNameStatement = ({ employeeId, firstName, lastName }: { employeeId: string; firstName?: string; lastName: string }) =>
  `update public.employees set ${firstName ? `first_name = '${firstName}', ` : ""}last_name = '${lastName}' where id = '${employeeId}'`;

const NO_PHONE = `update public.employees set phone = null where id = '${WASHER_ID}'`;

const SEARCH_NAMES = [
  `update public.employees set first_name = 'Niño' where id = '${WASHER_ID}'`,
  `update public.employees set first_name = 'nino' where id = '${HELPER_ID}'`,
  toNameStatement({ employeeId: CASHIER_ID, lastName: "50% Santos" }),
  toNameStatement({ employeeId: RIDER_ID, lastName: "Dela_Cruz" }),
  toNameStatement({ employeeId: MULTI_ID, lastName: "Villa\\nueva" }),
];

const SAME_LAST_NAME = [toNameStatement({ employeeId: RIDER_ID, lastName: "Santos" }), toNameStatement({ employeeId: MULTI_ID, lastName: "Santos" })];

// The higher id is written first, so the order of the rows on disk is not the order of the ids.
const SAME_FULL_NAME = [
  toNameStatement({ employeeId: SECOND_RIDER_ID, firstName: "Juan", lastName: "Cruz" }),
  toNameStatement({ employeeId: RIDER_ID, firstName: "Juan", lastName: "Cruz" }),
];

const ENYE_NAMES = [
  toNameStatement({ employeeId: RIDER_ID, lastName: "Nzales" }),
  toNameStatement({ employeeId: SECOND_RIDER_ID, lastName: "Ñaña" }),
  toNameStatement({ employeeId: HELPER_ID, lastName: "Ocampo" }),
];

const INACTIVE_RIDER = toActiveStatement({ actorId: SECOND_RIDER_ID, isActive: false });

const toTripStatement = ({ number, riderId, status }: { number: number; riderId: string; status: string }) =>
  `insert into public.trips (id, created_at, updated_at, rider_id, created_by, status, loaded_at)
    values ('00000000-0000-4000-b000-00000000000${number}', '${SETUP_TIME}', '${SETUP_TIME}', '${riderId}', '${OWNER_ID}', '${status}', '${SETUP_TIME}')`;

const TRIPS_IN_EVERY_STATUS = [
  "update public.trips set status = 'reconciled'",
  toTripStatement({ number: 1, riderId: RIDER_ID, status: "open" }),
  toTripStatement({ number: 2, riderId: SECOND_RIDER_ID, status: "returning" }),
  toTripStatement({ number: 3, riderId: MULTI_ID, status: "returned" }),
  toTripStatement({ number: 4, riderId: OWNER_ID, status: "reconciled" }),
];

const toQueryCase = (name: string, query: TJson, setup?: readonly string[]) => ({ name, args: { query }, setup, ...AS_OWNER });

const toIdCase = (name: string, id: string | null, setup?: readonly string[]) => ({ name, args: { id }, setup, ...AS_OWNER });

const toBodyCase = (name: string, id: string | null, body: TJson, setup?: readonly string[]) => ({ name, args: { id, body }, setup, ...AS_OWNER });

const toAccess = (roleId: string, permissions: string[]): TJsonObject => ({ roleId, permissions });

export const employeeCases: TCasesByFunction = {
  list_employees: {
    ...rpcContract.list_employees,
    races: [],
    cases: [
      ...toPageQueryCases({ numberSearch: 920456 }),
      ...toSearchCases({ setup: SEARCH_NAMES }),
      toQueryCase("search by username", { q: "rider2" }),
      toQueryCase("search by phone", { q: "0920456" }),
      toQueryCase("search by first and last name with spaces around", { q: "  ligaya santos  " }),
      toQueryCase("search by phone leaves out a null phone", { q: "09" }, [NO_PHONE]),
      toQueryCase("a null phone is listed", {}, [NO_PHONE]),
      toQueryCase("role filter leaves out other roles", { roleId: RIDER_ROLE_ID }),
      toQueryCase("role filter of a role nobody has", { roleId: UNKNOWN_ROLE_ID }),
      toQueryCase("role filter that is not an id", { roleId: "rider" }),
      toQueryCase("active only leaves out an inactive employee", { active: "active" }, [INACTIVE_RIDER]),
      toQueryCase("inactive only", { active: "inactive" }, [INACTIVE_RIDER]),
      toQueryCase("all keeps an inactive employee", { active: "all" }, [INACTIVE_RIDER]),
      toQueryCase("no active filter keeps an inactive employee", {}, [INACTIVE_RIDER]),
      toQueryCase("unknown active filter", { active: "yes" }, [INACTIVE_RIDER]),
      toQueryCase("role and active together", { roleId: RIDER_ROLE_ID, active: "active" }, [INACTIVE_RIDER]),
      toQueryCase("role and inactive together", { roleId: RIDER_ROLE_ID, active: "inactive" }, [INACTIVE_RIDER]),
      toQueryCase("a bad page is named before a bad filter", { page: 0, active: "yes" }),
      toQueryCase("same last name is ordered by first name", {}, SAME_LAST_NAME),
      toQueryCase("same last and first name is ordered by id", {}, SAME_FULL_NAME),
      toQueryCase("same full name split over two pages", { pageSize: 1, page: 2 }, SAME_FULL_NAME),
      toQueryCase("a name with Ñ comes between N and O", {}, ENYE_NAMES),
      toQueryCase("first of three pages", { pageSize: 3 }),
      toQueryCase("second of three pages", { pageSize: 3, page: 2 }),
      toQueryCase("last page is not full", { pageSize: 3, page: 3 }),
    ],
  },
  list_employee_options: {
    ...rpcContract.list_employee_options,
    races: [],
    cases: [
      { name: "no query", args: {}, ...AS_OWNER },
      toQueryCase("null query", null),
      toQueryCase("a text as the query means no filters", "scope"),
      toQueryCase("a list as the query means no filters", ["scope"]),
      toQueryCase("empty permission and scope mean no filters", { permission: "", scope: "" }),
      toQueryCase("null permission and scope mean no filters", { permission: null, scope: null }),
      toQueryCase("no filter leaves out an inactive employee", {}, [toActiveStatement({ actorId: CASHIER_ID, isActive: false })]),
      toQueryCase("permission from a role", { permission: "reports.view" }, [
        ...toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Analyst", codes: ["reports.view"] }),
        toAssignStatement({ employeeId: WASHER_ID, roleId: CUSTOM_ROLE_ID }),
      ]),
      toQueryCase(
        "permission from a grant",
        { permission: "reports.view" },
        toOverrideStatements({ employeeId: HELPER_ID, effect: "grant", codes: ["reports.view"] })
      ),
      toQueryCase(
        "permission through an implied one",
        { permission: "sales.view" },
        toOverrideStatements({ employeeId: HELPER_ID, effect: "grant", codes: ["sales.manage"] })
      ),
      toQueryCase(
        "permission removed from one employee",
        { permission: "inventory.logs" },
        toOverrideStatements({ employeeId: WASHER_ID, effect: "remove", codes: ["inventory.logs"] })
      ),
      toQueryCase("permission gone because the one it includes was removed", { permission: "staff.roles" }, [
        ...toOverrideStatements({ employeeId: HELPER_ID, effect: "grant", codes: ["staff.roles"] }),
        ...toOverrideStatements({ employeeId: HELPER_ID, effect: "remove", codes: ["staff.view"] }),
      ]),
      toQueryCase("inactive employee with the permission is left out", { permission: "trips.drive" }, [INACTIVE_RIDER]),
      toQueryCase("available for a trip with trips in every status", { scope: "available_for_trip" }, TRIPS_IN_EVERY_STATUS),
      toQueryCase("available for a trip ignores the permission filter", { scope: "available_for_trip", permission: "reports.view" }, TRIPS_IN_EVERY_STATUS),
      toQueryCase("scope all keeps riders on a trip", { scope: "all", permission: "trips.drive" }, TRIPS_IN_EVERY_STATUS),
      toQueryCase(
        "nobody holds the permission",
        { permission: "staff.settings" },
        toOverrideStatements({ employeeId: OWNER_ID, effect: "remove", codes: ["staff.settings"] })
      ),
      toQueryCase("same names are ordered by id", {}, SAME_FULL_NAME),
      toQueryCase("a name with Ñ comes between N and O", {}, ENYE_NAMES),
      toQueryCase("unknown permission", { permission: "sales.fly" }),
      toQueryCase("permission as a number", { permission: 5 }),
      toQueryCase("unknown scope", { scope: "nearby" }),
      toQueryCase("unknown permission is named before unknown scope", { permission: "sales.fly", scope: "nearby" }),
    ],
  },
  get_employee_access: {
    ...rpcContract.get_employee_access,
    races: [],
    cases: [
      toIdCase("role only", WASHER_ID),
      toIdCase("own access", OWNER_ID),
      toIdCase("grant that implies another", WASHER_ID, toOverrideStatements({ employeeId: WASHER_ID, effect: "grant", codes: ["sales.manage"] })),
      toIdCase("removing staff.view also drops staff.roles", MULTI_ID, [
        ...TWO_ADMIN_SETUP,
        ...toOverrideStatements({ employeeId: MULTI_ID, effect: "remove", codes: ["staff.view"] }),
      ]),
      toIdCase("grants and removals follow sort_order", CASHIER_ID, [
        ...toOverrideStatements({ employeeId: CASHIER_ID, effect: "grant", codes: ["staff.settings", "reports.view", "sales.view"] }),
        ...toOverrideStatements({ employeeId: CASHIER_ID, effect: "remove", codes: ["receivables.collect", "inventory.logs", "sales.counter"] }),
      ]),
      toIdCase("inactive employee", WASHER_ID, [toActiveStatement({ actorId: WASHER_ID, isActive: false })]),
      toIdCase("no permissions", WASHER_ID, toOverrideStatements({ employeeId: WASHER_ID, effect: "remove", codes: ["inventory.logs"] })),
      toIdCase("unknown employee", UNKNOWN_ID),
      toIdCase("null id", null),
    ],
  },
  set_employee_access: {
    ...rpcContract.set_employee_access,
    cases: [
      toBodyCase("same role and no overrides", CASHIER_ID, toAccess(CASHIER_ROLE_ID, CASHIER_CODES)),
      toBodyCase("new role", WASHER_ID, toAccess(HELPER_ROLE_ID, ["inventory.logs"])),
      toBodyCase("grants and removals together", CASHIER_ID, toAccess(CASHIER_ROLE_ID, ["sales.counter", "reports.view"])),
      toBodyCase("the implied code is left out of the set", WASHER_ID, toAccess(WASHER_ROLE_ID, ["sales.manage", "inventory.logs"])),
      toBodyCase("duplicate codes", WASHER_ID, toAccess(WASHER_ROLE_ID, ["reports.view", "inventory.logs", "reports.view"])),
      toBodyCase("an empty set removes everything the role gives", CASHIER_ID, toAccess(CASHIER_ROLE_ID, [])),
      toBodyCase("old overrides are replaced", MULTI_ID, toAccess(CASHIER_ROLE_ID, [...CASHIER_CODES, "reports.view"]), [
        ...toOverrideStatements({ employeeId: MULTI_ID, effect: "remove", codes: ["sales.counter"] }),
      ]),
      toBodyCase(
        "nothing changes",
        WASHER_ID,
        toAccess(WASHER_ROLE_ID, ["inventory.logs", "reports.view"]),
        toOverrideStatements({ employeeId: WASHER_ID, effect: "grant", codes: ["reports.view"] })
      ),
      toBodyCase("own access", OWNER_ID, toAccess(OWNER_ROLE_ID, ["staff.roles", "sales.view"])),
      toBodyCase("inactive employee", WASHER_ID, toAccess(HELPER_ROLE_ID, ["inventory.logs"]), [toActiveStatement({ actorId: WASHER_ID, isActive: false })]),
      toBodyCase("body that is not an object", WASHER_ID, "access"),
      toBodyCase("null body", WASHER_ID, null),
      toBodyCase("missing role", WASHER_ID, { permissions: [] }),
      toBodyCase("role that is not an id", WASHER_ID, { roleId: "washer", permissions: [] }),
      toBodyCase("missing permissions", WASHER_ID, { roleId: WASHER_ROLE_ID }),
      toBodyCase("permissions that are not a list", WASHER_ID, { roleId: WASHER_ROLE_ID, permissions: "reports.view" }),
      toBodyCase("permission that is not a text", WASHER_ID, { roleId: WASHER_ROLE_ID, permissions: [5] }),
      toBodyCase("unknown permission", WASHER_ID, toAccess(WASHER_ROLE_ID, ["sales.fly"])),
      toBodyCase("unknown role", WASHER_ID, toAccess(UNKNOWN_ROLE_ID, ["inventory.logs"])),
      toBodyCase("bad body is named before an unknown role", WASHER_ID, { roleId: UNKNOWN_ROLE_ID, permissions: "none" }),
      toBodyCase("unknown id with a bad body is not found", UNKNOWN_ID, { roleId: "washer" }),
      toBodyCase("null id with a bad body is not found", null, "access"),
      toBodyCase("last admin moves to another role", OWNER_ID, toAccess(WASHER_ROLE_ID, ["inventory.logs"])),
      toBodyCase("last admin keeps the role but loses every permission", OWNER_ID, toAccess(OWNER_ROLE_ID, [])),
      toBodyCase("an inactive admin does not count", OWNER_ID, toAccess(WASHER_ROLE_ID, ["inventory.logs"]), INACTIVE_ADMIN_SETUP),
      toBodyCase("an admin without staff.view does not count", OWNER_ID, toAccess(FIRST_ADMIN_ROLE_ID, ["staff.view"]), [
        ...TWO_ADMIN_SETUP,
        ...toOverrideStatements({ employeeId: MULTI_ID, effect: "remove", codes: ["staff.view"] }),
      ]),
      toBodyCase("another admin remains", OWNER_ID, toAccess(FIRST_ADMIN_ROLE_ID, ["staff.view"]), TWO_ADMIN_SETUP),
      toBodyCase("the only admin keeps the role that manages roles", OWNER_ID, toAccess(FIRST_ADMIN_ROLE_ID, ["staff.roles"]), FIRST_ADMIN_SETUP),
    ],
    races: [
      {
        name: "two admins move each other",
        setup: TWO_ADMIN_SETUP,
        first: toAccessCall({ actorId: OWNER_ID, employeeId: MULTI_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
        second: toAccessCall({ actorId: MULTI_ID, employeeId: OWNER_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
      },
      {
        name: "an admin is moved while taking staff.roles from the other role",
        setup: TWO_ADMIN_SETUP,
        first: toAccessCall({ actorId: OWNER_ID, employeeId: MULTI_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
        second: toRoleUpdateCall({ actorId: MULTI_ID, roleId: FIRST_ADMIN_ROLE_ID, body: { permissions: ["staff.view"] } }),
      },
      {
        name: "two admins move each other while a third stays",
        setup: [...TWO_ADMIN_SETUP, toAssignStatement({ employeeId: CASHIER_ID, roleId: FIRST_ADMIN_ROLE_ID })],
        first: toAccessCall({ actorId: OWNER_ID, employeeId: MULTI_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
        second: toAccessCall({ actorId: MULTI_ID, employeeId: OWNER_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
      },
      {
        name: "the role loses a permission before its codes are read",
        setup: toRoleStatements({ id: CUSTOM_ROLE_ID, name: "Analyst", codes: ["reports.view", "inventory.logs"] }),
        first: toRoleUpdateCall({ actorId: OWNER_ID, roleId: CUSTOM_ROLE_ID, body: { permissions: ["inventory.logs"] } }),
        second: toAccessCall({ actorId: OWNER_ID, employeeId: WASHER_ID, roleId: CUSTOM_ROLE_ID, permissions: ["reports.view", "inventory.logs"] }),
      },
      ASSIGN_BEFORE_DELETE_RACE,
    ],
  },
};

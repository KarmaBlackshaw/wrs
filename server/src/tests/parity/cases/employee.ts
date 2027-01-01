import { rpcContract } from "@wrs/contract/rpc/index";
import { toActiveStatement } from "../build/toActiveStatement.ts";
import { OWNER_ID } from "../constants/employees.ts";
import type { TCasesByFunction, TJson, TJsonObject, TRaceCall } from "../types.ts";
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
  SECOND_ADMIN_ROLE_ID,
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

const CASE_PASSWORD = "parity-case-pass";
const OTHER_PASSWORD = "parity-other-pass";
const EXACT_EIGHT_PASSWORD = "eight888";

const BASE_CREATE: TJsonObject = {
  firstName: "New",
  lastName: "Hire",
  phone: "09171234567",
  username: "newhire",
  password: CASE_PASSWORD,
  roleId: WASHER_ROLE_ID,
  hireDate: "2026-01-05",
};

const toCreateCase = (name: string, body: TJson, setup?: readonly string[]) => ({ name, args: { body }, setup, ...AS_OWNER });

const TWO_MANAGER_ADMIN_SETUP = [
  ...TWO_ADMIN_SETUP,
  ...toOverrideStatements({ employeeId: OWNER_ID, effect: "grant", codes: ["staff.manage"] }),
  ...toOverrideStatements({ employeeId: MULTI_ID, effect: "grant", codes: ["staff.manage"] }),
];

const toDeactivateCall = ({ actorId, employeeId }: { actorId: string; employeeId: string }): TRaceCall => ({
  fn: "update_employee",
  args: { id: employeeId, body: { active: false } },
  actorId,
  workspace: "owner",
});

const DETAIL_PLAN_LOW_ID = "00000000-0000-4000-a100-000000000001";
const DETAIL_PLAN_HIGH_ID = "00000000-0000-4000-a100-000000000002";
const ABSENCE_LOW_ID = "00000000-0000-4000-a200-000000000001";
const ABSENCE_HIGH_ID = "00000000-0000-4000-a200-000000000002";
const ABSENCE_EXTRA_ID = "00000000-0000-4000-a200-000000000003";
const ABSENCE_FOURTH_ID = "00000000-0000-4000-a200-000000000004";
const ABSENCE_FIFTH_ID = "00000000-0000-4000-a200-000000000005";
const ABSENCE_SIXTH_ID = "00000000-0000-4000-a200-000000000006";
const ABSENCE_OTHER_ID = "00000000-0000-4000-a200-000000000007";

const CLEAR_WASHER_DETAIL = [
  `delete from public.pay_plans where employee_id = '${WASHER_ID}'`,
  `delete from public.absences where employee_id = '${WASHER_ID}'`,
];

const toDetailPlanStatement = ({
  id,
  effectiveFrom,
  effectiveTo = null,
  restWeekday = null,
  ptoDaysOverride = null,
}: {
  id: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  restWeekday?: number | null;
  ptoDaysOverride?: number | null;
}) =>
  `insert into public.pay_plans (id, created_at, updated_at, employee_id, frequency, rate_basis, base_rate, rest_weekday, pto_days_override, effective_from, effective_to)
    values ('${id}', '${SETUP_TIME}', '${SETUP_TIME}', '${WASHER_ID}', 'weekly', 'per_day', 40000, ${restWeekday ?? "null"}, ${ptoDaysOverride ?? "null"}, '${effectiveFrom}', ${effectiveTo ? `'${effectiveTo}'` : "null"})`;

const toAbsenceStatement = ({
  id,
  employeeId = WASHER_ID,
  from,
  to,
  createdBy = OWNER_ID,
}: {
  id: string;
  employeeId?: string;
  from: string;
  to: string;
  createdBy?: string;
}) =>
  `insert into public.absences (id, created_at, updated_at, employee_id, "from", "to", created_by)
    values ('${id}', '${SETUP_TIME}', '${SETUP_TIME}', '${employeeId}', '${from}', '${to}', '${createdBy}')`;

const toHireDateStatement = (hireDate: string) => `update public.employees set hire_date = '${hireDate}' where id = '${WASHER_ID}'`;

const toGetCase = (name: string, id: string | null, options?: { now?: string; setup?: readonly string[] }) => ({
  name,
  args: { id },
  ...AS_OWNER,
  ...options,
});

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
  create_employee: {
    ...rpcContract.create_employee,
    cases: [
      toCreateCase("valid employee", BASE_CREATE),
      toCreateCase("firstName at limit", { ...BASE_CREATE, firstName: "a".repeat(255) }),
      toCreateCase("firstName above limit", { ...BASE_CREATE, firstName: "a".repeat(256) }),
      toCreateCase("lastName at limit", { ...BASE_CREATE, lastName: "b".repeat(255) }),
      toCreateCase("lastName above limit", { ...BASE_CREATE, lastName: "b".repeat(256) }),
      toCreateCase("phone at limit", { ...BASE_CREATE, phone: "1".repeat(32) }),
      toCreateCase("phone above limit", { ...BASE_CREATE, phone: "1".repeat(33) }),
      toCreateCase("username at limit", { ...BASE_CREATE, username: "u".repeat(64) }),
      toCreateCase("username above limit", { ...BASE_CREATE, username: "u".repeat(65) }),
      toCreateCase("phone absent", {
        firstName: "New",
        lastName: "Hire",
        username: "nophone",
        password: CASE_PASSWORD,
        roleId: WASHER_ROLE_ID,
        hireDate: "2026-01-05",
      }),
      toCreateCase("phone empty string becomes null", { ...BASE_CREATE, phone: "" }),
      toCreateCase("phone spaces only becomes null", { ...BASE_CREATE, phone: "   " }),
      toCreateCase("characters outside the basic plane at name and username limits", {
        ...BASE_CREATE,
        firstName: "😀".repeat(255),
        lastName: "😀".repeat(255),
        username: "😀".repeat(64),
      }),
      toCreateCase("a taken username in another letter case", { ...BASE_CREATE, username: "CASHIER" }),
      toCreateCase("unknown role", { ...BASE_CREATE, roleId: UNKNOWN_ROLE_ID }),
      toCreateCase("several faults at once", { ...BASE_CREATE, firstName: "", password: "short", hireDate: "not-a-date" }),
      toCreateCase("year zero hireDate", { ...BASE_CREATE, hireDate: "0000-01-01" }),
      toCreateCase("password at minimum length", { ...BASE_CREATE, password: EXACT_EIGHT_PASSWORD }),
      toCreateCase("password below minimum length", { ...BASE_CREATE, password: "seven77" }),
    ],
    races: [
      {
        name: "two new employees with the same username",
        first: { fn: "create_employee", args: { body: BASE_CREATE }, ...AS_OWNER },
        second: { fn: "create_employee", args: { body: { ...BASE_CREATE, username: "NewHire" } }, ...AS_OWNER },
      },
    ],
  },
  update_employee: {
    ...rpcContract.update_employee,
    cases: [
      toBodyCase("empty patch keeps updatedAt", WASHER_ID, {}),
      toBodyCase("same values keep updatedAt", WASHER_ID, { firstName: "Juan", lastName: "Cruz", phone: "09170001111", active: true, hireDate: "2025-01-15" }, [
        `update public.employees set first_name = 'Juan', last_name = 'Cruz', phone = '09170001111', active = true, hire_date = '2025-01-15' where id = '${WASHER_ID}'`,
      ]),
      toBodyCase("firstName alone", WASHER_ID, { firstName: "Updated" }),
      toBodyCase("lastName alone", WASHER_ID, { lastName: "Surname" }),
      toBodyCase("phone alone", WASHER_ID, { phone: "09180002222" }),
      toBodyCase("active alone", WASHER_ID, { active: false }),
      toBodyCase("hireDate alone", WASHER_ID, { hireDate: "2025-06-01" }),
      toBodyCase("phone empty string clears phone", WASHER_ID, { phone: "" }),
      toBodyCase("phone spaces only clears phone", WASHER_ID, { phone: "   " }),
      toBodyCase("phone absent keeps existing phone", WASHER_ID, { firstName: "Kept" }),
      toBodyCase("roleId valid is refused", WASHER_ID, { roleId: WASHER_ROLE_ID }),
      toBodyCase("roleId null is refused", WASHER_ID, { roleId: null }),
      toBodyCase("firstName null is refused", WASHER_ID, { firstName: null }),
      toBodyCase("lastName null is refused", WASHER_ID, { lastName: null }),
      toBodyCase("phone null is refused", WASHER_ID, { phone: null }),
      toBodyCase("active null is refused", WASHER_ID, { active: null }),
      toBodyCase("hireDate null is refused", WASHER_ID, { hireDate: null }),
      toBodyCase("firstName at limit", WASHER_ID, { firstName: "a".repeat(255) }),
      toBodyCase("firstName above limit", WASHER_ID, { firstName: "a".repeat(256) }),
      toBodyCase("year zero hireDate", WASHER_ID, { hireDate: "0000-01-01" }),
      toBodyCase("unknown employee with bad body reports validation", UNKNOWN_ID, { firstName: "" }),
      toBodyCase("unknown employee", UNKNOWN_ID, { firstName: "Ghost" }),
      toBodyCase("null id", null, { firstName: "Ghost" }),
      toBodyCase("last admin cannot be deactivated", OWNER_ID, { active: false }),
      toBodyCase("inactive second admin does not count", OWNER_ID, { active: false }, INACTIVE_ADMIN_SETUP),
      toBodyCase("deactivate one of two admins", MULTI_ID, { active: false }, TWO_MANAGER_ADMIN_SETUP),
      toBodyCase("reactivate an inactive employee", WASHER_ID, { active: true }, [toActiveStatement({ actorId: WASHER_ID, isActive: false })]),
    ],
    races: [
      {
        name: "two admins deactivate each other",
        setup: TWO_MANAGER_ADMIN_SETUP,
        first: toDeactivateCall({ actorId: OWNER_ID, employeeId: MULTI_ID }),
        second: toDeactivateCall({ actorId: MULTI_ID, employeeId: OWNER_ID }),
      },
      {
        name: "deactivation before moving the remaining admin",
        setup: TWO_MANAGER_ADMIN_SETUP,
        first: toDeactivateCall({ actorId: OWNER_ID, employeeId: MULTI_ID }),
        second: toAccessCall({ actorId: MULTI_ID, employeeId: OWNER_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
      },
      {
        name: "moving an admin before deactivating the remaining admin",
        setup: TWO_MANAGER_ADMIN_SETUP,
        first: toAccessCall({ actorId: OWNER_ID, employeeId: MULTI_ID, roleId: WASHER_ROLE_ID, permissions: ["inventory.logs"] }),
        second: toDeactivateCall({ actorId: MULTI_ID, employeeId: OWNER_ID }),
      },
      {
        name: "deactivation before emptying the remaining admin's role",
        setup: TWO_MANAGER_ADMIN_SETUP,
        first: toDeactivateCall({ actorId: OWNER_ID, employeeId: MULTI_ID }),
        second: toRoleUpdateCall({ actorId: MULTI_ID, roleId: FIRST_ADMIN_ROLE_ID, body: { permissions: ["staff.view"] } }),
      },
      {
        name: "emptying an admin's role before deactivating the remaining admin",
        setup: TWO_MANAGER_ADMIN_SETUP,
        first: toRoleUpdateCall({ actorId: OWNER_ID, roleId: SECOND_ADMIN_ROLE_ID, body: { permissions: ["staff.view"] } }),
        second: toDeactivateCall({ actorId: MULTI_ID, employeeId: OWNER_ID }),
      },
    ],
  },
  set_employee_password: {
    ...rpcContract.set_employee_password,
    cases: [
      toBodyCase("valid password change", WASHER_ID, { password: CASE_PASSWORD }),
      toBodyCase("unknown employee", UNKNOWN_ID, { password: CASE_PASSWORD }),
      toBodyCase("null id", null, { password: CASE_PASSWORD }),
      toBodyCase("unknown employee with short password reports validation", UNKNOWN_ID, { password: "short" }),
      toBodyCase("exact minimum length", WASHER_ID, { password: EXACT_EIGHT_PASSWORD }),
      toBodyCase("eight spaces are kept as given", WASHER_ID, { password: "        " }),
    ],
    races: [
      {
        name: "two password changes for one employee",
        first: { fn: "set_employee_password", args: { id: WASHER_ID, body: { password: CASE_PASSWORD } }, ...AS_OWNER },
        second: { fn: "set_employee_password", args: { id: WASHER_ID, body: { password: OTHER_PASSWORD } }, ...AS_OWNER },
      },
    ],
  },
  get_employee: {
    ...rpcContract.get_employee,
    races: [],
    cases: [
      toGetCase("unknown employee", UNKNOWN_ID),
      toGetCase("null id", null),
      toGetCase("missing pto setting answers setting not set", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, "delete from public.settings where key = 'pto.daysPerYear'"],
      }),
      toGetCase("current plan on its first day", WASHER_ID, {
        now: "2026-06-01T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-06-01", effectiveTo: "2026-06-10" })],
      }),
      toGetCase("current plan on its last day", WASHER_ID, {
        now: "2026-06-10T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-06-01", effectiveTo: "2026-06-10" })],
      }),
      toGetCase("one day before current plan has no current plan", WASHER_ID, {
        now: "2026-05-31T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-06-01", effectiveTo: "2026-06-10" })],
      }),
      toGetCase("one day after current plan has no current plan", WASHER_ID, {
        now: "2026-06-11T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-06-01", effectiveTo: "2026-06-10" })],
      }),
      toGetCase("no plans at all", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: CLEAR_WASHER_DETAIL,
      }),
      toGetCase("two plans with same start tie by id", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toDetailPlanStatement({ id: DETAIL_PLAN_HIGH_ID, effectiveFrom: "2026-06-01", restWeekday: 0 }),
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-06-01", restWeekday: 1 }),
        ],
      }),
      toGetCase("absence with rest day set excludes the rest weekday", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-01-01", restWeekday: 0 }),
          toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2026-06-01", to: "2026-06-07" }),
        ],
      }),
      toGetCase("absence with null rest day counts every day", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-01-01", restWeekday: null }),
          toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2026-06-01", to: "2026-06-07" }),
        ],
      }),
      toGetCase("absence with no plan counts every day", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2026-06-01", to: "2026-06-07" })],
      }),
      toGetCase("absence crossing two plans with different rest days", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-06-01", effectiveTo: "2026-06-03", restWeekday: 1 }),
          toDetailPlanStatement({ id: DETAIL_PLAN_HIGH_ID, effectiveFrom: "2026-06-04", restWeekday: 5 }),
          toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2026-06-01", to: "2026-06-07" }),
        ],
      }),
      toGetCase("hired year before gets full allowance", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toHireDateStatement("2025-12-31")],
      }),
      toGetCase("hired in January gets full allowance", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toHireDateStatement("2026-01-31")],
      }),
      toGetCase("hired in February floors prorated allowance", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toHireDateStatement("2026-02-10")],
      }),
      toGetCase("hired in December gets one month prorated", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toHireDateStatement("2026-12-01"),
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-01-01", ptoDaysOverride: 12 }),
        ],
      }),
      toGetCase("hired year after gets zero allowance", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toHireDateStatement("2027-01-01")],
      }),
      toGetCase("zero pto override counts instead of the setting", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          "delete from public.settings where key = 'pto.daysPerYear'",
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2026-01-01", ptoDaysOverride: 0 }),
        ],
      }),
      toGetCase("used days clip to year bounds and ignore other employees", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toHireDateStatement("2025-01-01"),
          toDetailPlanStatement({ id: DETAIL_PLAN_LOW_ID, effectiveFrom: "2025-01-01", ptoDaysOverride: 20 }),
          toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2025-12-20", to: "2025-12-31" }),
          toAbsenceStatement({ id: ABSENCE_HIGH_ID, from: "2025-12-30", to: "2026-01-02" }),
          toAbsenceStatement({ id: ABSENCE_EXTRA_ID, from: "2026-03-01", to: "2026-03-01" }),
          toAbsenceStatement({ id: ABSENCE_FOURTH_ID, from: "2026-04-01", to: "2026-04-03" }),
          toAbsenceStatement({ id: ABSENCE_FIFTH_ID, from: "2026-12-30", to: "2027-01-02" }),
          toAbsenceStatement({ id: ABSENCE_SIXTH_ID, from: "2027-01-01", to: "2027-01-03" }),
          toAbsenceStatement({ id: ABSENCE_OTHER_ID, employeeId: CASHIER_ID, from: "2026-05-01", to: "2026-05-05" }),
        ],
      }),
      toGetCase("absences that only touch the first and last day of the year count one day each", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2025-12-28", to: "2026-01-01" }),
          toAbsenceStatement({ id: ABSENCE_HIGH_ID, from: "2026-12-31", to: "2027-01-03" }),
        ],
      }),
      toGetCase("30 December reads setting at now", WASHER_ID, {
        now: "2026-12-30T08:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toHireDateStatement("2025-01-01"),
          "insert into public.settings (key, value, effective_from) values ('pto.daysPerYear', '9'::jsonb, '2026-12-30T16:00:00.000Z'::timestamptz)",
          "insert into public.settings (key, value, effective_from) values ('pto.daysPerYear', '12'::jsonb, '2026-12-31T04:00:00.000Z'::timestamptz)",
        ],
      }),
      toGetCase("31 December reads setting at Manila start of 31 December", WASHER_ID, {
        now: "2026-12-31T08:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toHireDateStatement("2025-01-01"),
          "insert into public.settings (key, value, effective_from) values ('pto.daysPerYear', '9'::jsonb, '2026-12-30T16:00:00.000Z'::timestamptz)",
          "insert into public.settings (key, value, effective_from) values ('pto.daysPerYear', '12'::jsonb, '2026-12-31T04:00:00.000Z'::timestamptz)",
        ],
      }),
      toGetCase("two absences with same from tie by id", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [
          ...CLEAR_WASHER_DETAIL,
          toAbsenceStatement({ id: ABSENCE_HIGH_ID, from: "2026-06-01", to: "2026-06-02", createdBy: OWNER_ID }),
          toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2026-06-01", to: "2026-06-03", createdBy: CASHIER_ID }),
        ],
      }),
      toGetCase("more used than allowed clamps remaining to zero", WASHER_ID, {
        now: "2026-06-15T04:00:00.000Z",
        setup: [...CLEAR_WASHER_DETAIL, toHireDateStatement("2025-01-01"), toAbsenceStatement({ id: ABSENCE_LOW_ID, from: "2026-06-01", to: "2026-06-10" })],
      }),
    ],
  },
};

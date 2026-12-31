import { rpcContract, type TPortedRpcName } from "@wrs/contract/rpc/index";
import { createEmployee } from "../domain/employee/createEmployee.ts";
import { getEmployee } from "../domain/employee/getEmployee.ts";
import { getEmployeeAccess } from "../domain/employee/getEmployeeAccess.ts";
import { listEmployeeOptions } from "../domain/employee/listEmployeeOptions.ts";
import { listEmployees } from "../domain/employee/listEmployees.ts";
import { setEmployeeAccess } from "../domain/employee/setEmployeeAccess.ts";
import { setEmployeePassword } from "../domain/employee/setEmployeePassword.ts";
import { updateEmployee } from "../domain/employee/updateEmployee.ts";
import { defineLateBodyRpc } from "./defineLateBodyRpc.ts";
import { defineRpc, type TRpcEntry } from "./defineRpc.ts";

export const employeeRpc = {
  list_employees: defineRpc(rpcContract.list_employees, {
    access: { kind: "anyOf", permissions: ["staff.view"] },
    handle: listEmployees,
  }),
  list_employee_options: defineRpc(rpcContract.list_employee_options, {
    access: { kind: "anyOf", permissions: ["staff.view", "sales.view", "sales.customers_view", "trips.view", "trips.dispatch"] },
    handle: listEmployeeOptions,
  }),
  get_employee: defineRpc(rpcContract.get_employee, {
    access: { kind: "anyOf", permissions: ["staff.view"] },
    handle: getEmployee,
  }),
  create_employee: defineRpc(rpcContract.create_employee, {
    access: { kind: "allOf", permissions: ["staff.manage", "staff.roles"] },
    handle: createEmployee,
  }),
  update_employee: defineRpc(rpcContract.update_employee, {
    access: { kind: "anyOf", permissions: ["staff.manage"] },
    handle: updateEmployee,
  }),
  set_employee_password: defineRpc(rpcContract.set_employee_password, {
    access: { kind: "anyOf", permissions: ["staff.manage"] },
    handle: setEmployeePassword,
  }),
  get_employee_access: defineRpc(rpcContract.get_employee_access, {
    access: { kind: "anyOf", permissions: ["staff.view"] },
    handle: getEmployeeAccess,
  }),
  set_employee_access: defineLateBodyRpc(rpcContract.set_employee_access, {
    access: { kind: "anyOf", permissions: ["staff.roles"] },
    handle: setEmployeeAccess,
  }),
} satisfies Partial<Record<TPortedRpcName, TRpcEntry>>;

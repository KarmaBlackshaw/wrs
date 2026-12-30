import type {
  TEmployeeAccessBody,
  TEmployeeCreate,
  TEmployeeListQuery,
  TEmployeeOptionsQuery,
  TEmployeePasswordBody,
  TEmployeeUpdate,
  TPayPlanCreate,
} from "@wrs/contract/employee";

import { callRpc } from "@/lib/api/callRpc";

export function listEmployees(query: TEmployeeListQuery, signal?: AbortSignal) {
  return callRpc("list_employees", { query }, { signal });
}

export function listEmployeeOptions(query: TEmployeeOptionsQuery, signal?: AbortSignal) {
  return callRpc("list_employee_options", { query }, { signal });
}

export function getEmployee(id: string, signal?: AbortSignal) {
  return callRpc("get_employee", { id }, { signal });
}

export function createEmployee(body: TEmployeeCreate) {
  return callRpc("create_employee", { body });
}

export function updateEmployee({ id, body }: { id: string; body: TEmployeeUpdate }) {
  return callRpc("update_employee", { id, body });
}

export function setEmployeePassword({ id, body }: { id: string; body: TEmployeePasswordBody }) {
  return callRpc("set_employee_password", { id, body });
}

export function createPayPlan({ employeeId, body }: { employeeId: string; body: TPayPlanCreate }) {
  return callRpc("create_pay_plan", { employee_id: employeeId, body });
}

export function getEmployeeAccess(id: string, signal?: AbortSignal) {
  return callRpc("get_employee_access", { id }, { signal });
}

export function setEmployeeAccess(id: string, body: TEmployeeAccessBody) {
  return callRpc("set_employee_access", { id, body });
}

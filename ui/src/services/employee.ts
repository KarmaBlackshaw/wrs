import type {
  TEmployeeAccessBody,
  TEmployeeCreate,
  TEmployeeListQuery,
  TEmployeeOptionsQuery,
  TEmployeePasswordBody,
  TEmployeeUpdate,
  TPayPlanCreate,
} from "@wrs/contract/employee";

import { supabase, unwrap } from "@/lib/supabase";

export function listEmployees(query: TEmployeeListQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_employees", { query }), signal);
}

export function listEmployeeOptions(query: TEmployeeOptionsQuery, signal?: AbortSignal) {
  return unwrap(supabase.rpc("list_employee_options", { query }), signal);
}

export function getEmployee(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_employee", { id }), signal);
}

export function createEmployee(body: TEmployeeCreate) {
  return unwrap(supabase.rpc("create_employee", { body }));
}

export function updateEmployee({ id, body }: { id: string; body: TEmployeeUpdate }) {
  return unwrap(supabase.rpc("update_employee", { id, body }));
}

export function setEmployeePassword({ id, body }: { id: string; body: TEmployeePasswordBody }) {
  return unwrap(supabase.rpc("set_employee_password", { id, body }));
}

export function createPayPlan({ employeeId, body }: { employeeId: string; body: TPayPlanCreate }) {
  return unwrap(supabase.rpc("create_pay_plan", { employee_id: employeeId, body }));
}

export function getEmployeeAccess(id: string, signal?: AbortSignal) {
  return unwrap(supabase.rpc("get_employee_access", { id }), signal);
}

export function setEmployeeAccess(id: string, body: TEmployeeAccessBody) {
  return unwrap(supabase.rpc("set_employee_access", { id, body }));
}

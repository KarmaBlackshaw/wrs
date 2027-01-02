import type { TPermission } from "@wrs/contract/permission";
import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import { expect, it } from "vitest";
import { rpcRegistry } from "../../../rpc/index.ts";

it.each<[TPortedRpcName, TPermission[]]>([
  ["list_pay_runs", ["payroll.view"]],
  ["get_pay_run", ["payroll.view"]],
  ["create_pay_run", ["payroll.manage"]],
  ["recompute_pay_run", ["payroll.manage"]],
  ["finalize_pay_run", ["payroll.manage"]],
  ["add_pay_adjustment", ["payroll.manage"]],
  ["update_pay_line_days", ["payroll.manage"]],
  ["exclude_pay_run_shortage", ["payroll.manage"]],
  ["dismiss_pay_run_shortage", ["payroll.manage"]],
])("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});

it.each(["get_my_payslip", "get_me_summary"] as const)("%s is open to every active employee, and to nobody else", (fn) => {
  expect(rpcRegistry[fn].access).toMatchObject({ kind: "activeEmployee" });
});

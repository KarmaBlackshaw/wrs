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
])("%s allows exactly the permissions of the old gate", (fn, permissions) => {
  expect(rpcRegistry[fn].access).toEqual({ kind: "anyOf", permissions });
});

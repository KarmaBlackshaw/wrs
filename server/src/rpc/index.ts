import type { TPortedRpcName } from "@wrs/contract/rpc/index";
import type { TRpcName } from "@wrs/contract/rpc/kinds";
import { containerTypeRpc } from "./containerType.ts";
import type { TRpcEntry } from "./defineRpc.ts";
import { employeeRpc } from "./employee.ts";
import { identityRpc } from "./identity.ts";
import { payPlanRpc } from "./payPlan.ts";
import { productRpc } from "./product.ts";
import { receiptOptionRpc } from "./receiptOption.ts";
import { roleRpc } from "./role.ts";
import { settingRpc } from "./setting.ts";

export type TRpcRegistry = Partial<Record<TRpcName, TRpcEntry>>;

export const rpcRegistry: Record<TPortedRpcName, TRpcEntry> = {
  ...identityRpc,
  ...employeeRpc,
  ...payPlanRpc,
  ...receiptOptionRpc,
  ...roleRpc,
  ...settingRpc,
  ...containerTypeRpc,
  ...productRpc,
};

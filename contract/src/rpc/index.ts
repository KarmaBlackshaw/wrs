import type { z } from "zod";
import { containerTypeRpc } from "./containerType.ts";
import { employeeRpc } from "./employee.ts";
import { identityRpc } from "./identity.ts";
import type { TRpcName } from "./kinds.ts";
import { payPlanRpc } from "./payPlan.ts";
import { productRpc } from "./product.ts";
import { receiptOptionRpc } from "./receiptOption.ts";
import { roleRpc } from "./role.ts";
import { settingRpc } from "./setting.ts";

export const rpcContract = {
  ...identityRpc,
  ...employeeRpc,
  ...payPlanRpc,
  ...receiptOptionRpc,
  ...roleRpc,
  ...settingRpc,
  ...containerTypeRpc,
  ...productRpc,
} satisfies Partial<Record<TRpcName, { args: z.ZodType; result: z.ZodType }>>;

export type TPortedRpcName = keyof typeof rpcContract;
export type TRpcInput<N extends TPortedRpcName> = z.input<(typeof rpcContract)[N]["args"]>;
export type TRpcResult<N extends TPortedRpcName> = z.output<(typeof rpcContract)[N]["result"]>;
